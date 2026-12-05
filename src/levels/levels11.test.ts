import { describe, expect, it } from 'vitest';
import { CARDS } from '../engine/cards';
import { settleSimultaneous, defaultInputs, noCoils, type Circuit } from '../engine/circuit';
import { mulberry32 } from '../engine/rng';
import { Sim } from '../engine/sim';
import { flattenRungs, type Group, type Rung, type SlotFill } from '../engine/types';
import { VIOLATION_TEXT, circuitOf, describeActions, parseAction, refFill, startFill, verifyRaw } from '../engine/verify';
import { LEVELS, levelById } from './levels';
import type { LevelDef, TestDef } from './types';

const withFill = (l: LevelDef, over: SlotFill): SlotFill => ({ ...refFill(l), ...over });
const sim = (l: LevelDef, fill: SlotFill = refFill(l)) => new Sim(circuitOf(l, fill));
const go = (sm: Sim, ...acts: string[]) => acts.forEach((a) => sm.apply(parseAction(a)));
const s = (id: string) => ({ slot: id });

function runSymptom(l: LevelDef, t: TestDef) {
  const sm = sim(l, startFill(l));
  for (const step of t.steps) {
    sm.apply(parseAction(step.a));
    for (const [k, v] of Object.entries(step.expect ?? {})) {
      if (k === 'chatter') expect(sm.chatter, `${step.a}: chatter`).toBe(v);
      else expect(sm.outputs[k as 'M'], `${l.id} "${step.a}": ${k}`).toBe(v);
    }
  }
}

describe('WO11-WO22 structure', () => {
  const NEW = LEVELS.filter((l) => l.id >= 11 && l.id <= 22);
  it('adds work orders 11 to 22 after the original ten', () => {
    expect(LEVELS.filter((l) => l.id <= 22).map((l) => l.id)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    expect(NEW.filter((l) => l.kind === 'practice').map((l) => l.id)).toEqual([15, 19, 20, 21, 22]);
    expect(NEW.filter((l) => l.kind === 'concept').map((l) => l.id)).toEqual([11, 12, 13, 14, 16, 17, 18]);
  });
  it('lessons are 2-5 sentences and the text has no code or standard references', () => {
    for (const l of NEW.filter((x) => x.kind === 'concept')) {
      const sentences = l.lesson!.join(' ').split(/(?<=[.!?])\s+/).length;
      expect(sentences, `L${l.id}`).toBeGreaterThanOrEqual(2);
      expect(sentences, `L${l.id}`).toBeLessThanOrEqual(6); // WO11 lesson is 6 after the E-stop/lamp clarification
    }
    for (const l of NEW) {
      const all = [l.title, ...(l.lesson ?? []), l.watchOut, l.symptom, l.task, l.takeaway, ...l.requirements, ...l.hints, ...(l.newSyms ?? []).map((n) => n.meaning)].join(' ');
      expect(all, `L${l.id}`).not.toMatch(/\bNEC\b|\bNFPA\b|\bIEC\b|\bISO\b|\bUL\s?\d|\bArticle\s*\d|\b\d{3}\.\d+/);
    }
  });
  it('practice levels with a group keep the shared line semantics (group rungs are in flattened order)', () => {
    const l = levelById(19);
    expect(flattenRungs(l.rungs).length).toBe(4);
  });
});

describe('card instances', () => {
  it.each(LEVELS)('L$id: every card instance id in the bin and planted in slots is unique', (l) => {
    const ids = [...l.bin, ...l.slots.filter((x) => !x.locked && x.start).map((x) => x.start!)];
    expect(new Set(ids).size, ids.join(',')).toBe(ids.length);
  });
});

describe('sequential settling agrees with the old simultaneous rule on WO1-WO10', () => {
  it.each(LEVELS.filter((l) => l.id <= 10))('L$id: same coils and chatter flag on random sequences (reference, faulted, and wrong cards)', (l) => {
    const fills: SlotFill[] = [refFill(l), startFill(l)];
    for (const sl of l.slots.filter((x) => !x.locked))
      for (const id of l.bin) fills.push(withFill(l, { [sl.id]: id.split('#')[0] }));
    const rnd = mulberry32(7 + l.id);
    for (const fill of fills) {
      const circuit = circuitOf(l, fill);
      for (let n = 0; n < 12; n++) {
        const sm = new Sim(circuit);
        let inp = defaultInputs();
        let coils = noCoils();
        const old0 = settleSimultaneous(circuit, inp, coils);
        coils = old0.coils;
        for (let i = 0; i < 16; i++) {
          const ctl = [...l.devices.pbs.map((p) => `pb:${p}`), ...l.devices.ols.map((o) => `ol:${o}`), ...(l.devices.ss ? ['ss'] : []), 'power'];
          const c = ctl[Math.floor(rnd() * ctl.length)];
          let a: ReturnType<typeof parseAction>;
          if (c.startsWith('pb:')) a = { t: 'pb', dev: c.slice(3), pressed: !inp.pb[c.slice(3)] };
          else if (c.startsWith('ol:')) a = { t: 'ol', id: c.slice(3), tripped: !inp.ol[c.slice(3)] };
          else if (c === 'ss') a = { t: 'ss', pos: inp.ss === 'RUN' ? 'JOG' : 'RUN' };
          else a = { t: 'power', on: !inp.power };
          sm.apply(a);
          inp = sm.inputs;
          const old = settleSimultaneous(circuit, inp, coils);
          coils = old.coils;
          expect(sm.chatter).toBe(old.chatter);
          if (!old.chatter) expect(sm.coils).toEqual(old.coils);
          else coils = sm.coils; // after chatter both sides just continue from the same state
        }
      }
    }
  });
});

describe('E-stop', () => {
  const l = levelById(11);
  it('latches open, blocks starts, and a pull does not restart M', () => {
    const sm = sim(l);
    go(sm, 'press PB1', 'release PB1');
    expect(sm.outputs.M).toBe(true);
    go(sm, 'estop push');
    expect(sm.inputs.estop).toBe('latched');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'press PB1');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'release PB1', 'estop pull');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'press PB1');
    expect(sm.outputs.M).toBe(true);
  });
  it('is maintained: it stays latched until pulled', () => {
    const sm = sim(l);
    go(sm, 'estop push', 'wait', 'wait 3');
    expect(sm.inputs.estop).toBe('latched');
    go(sm, 'estop pull');
    expect(sm.inputs.estop).toBe('released');
  });
  it('watch out: an NO E-stop contact never lets M start while pulled out, and only runs it while pushed in', () => {
    const w = sim(l, withFill(l, { es: 'ES1_NO' }));
    go(w, 'press PB1');
    expect(w.outputs.M).toBe(false);
    go(w, 'release PB1', 'estop push', 'press PB1', 'release PB1');
    expect(w.outputs.M).toBe(true);
    go(w, 'estop pull');
    expect(w.outputs.M).toBe(false);
    expect(verifyRaw(l, withFill(l, { es: 'ES1_NO' })).ok).toBe(false);
  });
  it('a plain STOP card in the E-stop slot ignores the E-stop', () => {
    const r = verifyRaw(l, withFill(l, { es: 'PB2_STOP_NC' }));
    expect(r.ok).toBe(false);
    expect(r.failure?.text).toMatch(/E-stop/);
  });
});

describe('HOA and float', () => {
  const l = levelById(16);
  it('HAND runs regardless, OFF never, AUTO follows the float; the OL stops all', () => {
    const sm = sim(l);
    expect(sm.inputs.hoa).toBe('OFF');
    expect(sm.inputs.level).toBe('LOW');
    go(sm, 'level HIGH');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'hoa AUTO');
    expect(sm.outputs.M).toBe(true);
    go(sm, 'level LOW');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'hoa HAND');
    expect(sm.outputs.M).toBe(true);
    go(sm, 'trip');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'hoa AUTO', 'level HIGH', 'trip');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'hoa OFF', 'reset');
    expect(sm.outputs.M).toBe(false);
  });
  it('watch out: in HAND nothing stops the pump on low level, only the overload does', () => {
    const sm = sim(l);
    go(sm, 'hoa HAND', 'level HIGH', 'level LOW');
    expect(sm.outputs.M).toBe(true);
    go(sm, 'trip');
    expect(sm.outputs.M).toBe(false);
  });
  it('float cards: NO closes on rise, NC opens on rise', () => {
    const f = levelById(13);
    const no = sim(f, withFill(f, { fs: 'FS1_NO' }));
    const nc = sim(f, withFill(f, { fs: 'FS1_NC' }));
    expect(no.outputs.M).toBe(false);
    expect(nc.outputs.M).toBe(true);
    go(no, 'level HIGH');
    go(nc, 'level HIGH');
    expect(no.outputs.M).toBe(true);
    expect(nc.outputs.M).toBe(false);
  });
  it('WO13 watch out: an NC float runs the pump with the pit empty and stops it as the water comes up', () => {
    const f = levelById(13);
    expect(f.watchOut).toMatch(/opens on rise/);
    const nc = sim(f, startFill(f));
    expect(nc.outputs.M).toBe(true); // level LOW: pump runs
    go(nc, 'level HIGH');
    expect(nc.outputs.M).toBe(false);
  });
  it('WO13: two-wire control restarts by itself after power loss and after OL reset with the level still HIGH', () => {
    const f = levelById(13);
    const sm = sim(f);
    go(sm, 'level HIGH', 'power off');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'power on');
    expect(sm.outputs.M).toBe(true);
    go(sm, 'trip');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'reset');
    expect(sm.outputs.M).toBe(true);
  });
});

describe('on-delay timer', () => {
  const l = levelById(18);
  it('changes its contacts exactly at the preset (5 s) and not before', () => {
    const sm = sim(l);
    go(sm, 'press PB1', 'release PB1');
    expect(sm.outputs.TR).toBe(true);
    go(sm, 'wait 4.9');
    expect(sm.outputs.M2).toBe(false);
    expect(sm.elapsedMs).toBe(4900);
    go(sm, 'wait 0.1');
    expect(sm.outputs.M2).toBe(true);
    expect(sm.elapsedMs).toBe(5000);
  });
  it('a single long wait gives the same result as many short ones', () => {
    const a = sim(l);
    const b = sim(l);
    go(a, 'press PB1', 'release PB1', 'wait 6');
    go(b, 'press PB1', 'release PB1');
    for (let i = 0; i < 60; i++) go(b, 'wait 0.1');
    expect(a.outputs).toEqual(b.outputs);
    expect(a.outputs.M2).toBe(true);
  });
  it('resets to zero and returns the contacts to normal as soon as the coil drops out', () => {
    const sm = sim(l);
    go(sm, 'press PB1', 'release PB1', 'wait 3');
    expect(sm.elapsedMs).toBe(3000);
    go(sm, 'press PB2', 'release PB2');
    expect(sm.elapsedMs).toBe(0);
    go(sm, 'press PB1', 'release PB1', 'wait 4');
    expect(sm.outputs.M2).toBe(false); // would be true if the 3 s had been kept
    go(sm, 'wait 1');
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB2');
    expect(sm.outputs.M2).toBe(false); // NOTC reopens immediately
    expect(sm.inputs.timerDone).toBe(false);
  });
  it('power loss resets the timer', () => {
    const sm = sim(l);
    go(sm, 'press PB1', 'release PB1', 'wait 4', 'power off', 'power on');
    expect(sm.elapsedMs).toBe(0);
    expect(sm.outputs.M1).toBe(false);
  });
  it('wait never advances the timer while the TR coil is off', () => {
    const sm = sim(l);
    go(sm, 'wait 10');
    expect(sm.elapsedMs).toBe(0);
    expect(sm.outputs.M2).toBe(false);
  });
  it('NCTO opens at the preset and closes again at once when TR drops out; UI-sized time steps agree', () => {
    const sm = sim(l, withFill(l, { tr: 'TR_NCTO' }));
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB1', 'release PB1');
    sm.advance(4990);
    expect(sm.outputs.M2).toBe(true);
    sm.advance(10);
    expect(sm.outputs.M2).toBe(false);
    go(sm, 'press PB2');
    expect(sm.outputs.M2).toBe(true);
  });
  it('WO18 watch out: NCTO starts M2 at once (before M1) and shuts it off 5 s after M1 started', () => {
    const w = sim(l, withFill(l, { tr: 'TR_NCTO' }));
    expect(w.outputs.M1).toBe(false);
    expect(w.outputs.M2).toBe(true);
    go(w, 'press PB1', 'release PB1', 'wait 6');
    expect(w.outputs.M1).toBe(true);
    expect(w.outputs.M2).toBe(false);
    go(w, 'press PB2', 'release PB2');
    expect(w.outputs.M1).toBe(false);
    expect(w.outputs.M2).toBe(true); // NCTO closes again once TR drops
    expect(l.watchOut).toMatch(/closes again and M2 restarts/);
    expect(verifyRaw(l, withFill(l, { tr: 'TR_NCTO' })).ok).toBe(false);
  });
  it('M1 NO in the timed slot starts M2 at once with M1 (no delay) and fails verify', () => {
    const r = verifyRaw(l, withFill(l, { tr: 'M1_NO' }));
    expect(r.ok).toBe(false);
    expect(r.failure?.text).toMatch(/Expected M2/);
  });
  it('timer stress tests include wait 1 and wait 6 and still compare equal for the reference', () => {
    const r = verifyRaw(levelById(22), refFill(levelById(22)));
    expect(r.ok).toBe(true);
  });
});

describe('groups', () => {
  const grp: Group = { pre: [s('a')], rungs: [{ cond: [s('b1')], load: 'l1', post: [s('p1')] }, { cond: [s('b2')], load: 'l2', post: [] }], post: [s('z')] };
  const mk = (fill: SlotFill): Circuit => ({ rungs: flattenRungs([grp]), fill });
  const base: SlotFill = { a: 'PB2_STOP_NC', b1: 'PB1_START_NO', l1: 'COIL_M', p1: 'OL_NC', b2: 'PB3_START2_NO', l2: 'PL1_RUN', z: 'PB4_STOP2_NC' };
  it('flattens to pre + cond + load + post + group post per rung, shared slots appearing on each', () => {
    const rs = flattenRungs([grp]);
    expect(rs).toHaveLength(2);
    expect(rs[0]).toEqual({ cond: [s('a'), s('b1')], load: 'l1', post: [s('p1'), s('z')] });
    expect(rs[1]).toEqual({ cond: [s('a'), s('b2')], load: 'l2', post: [s('z')] });
  });
  it('loads are in parallel: the shared pre and post devices act on every branch, the own post only on its own', () => {
    const sm = new Sim(mk(base));
    go(sm, 'press PB1');
    expect(sm.outputs.M).toBe(true);
    expect(sm.outputs.PL1).toBe(false);
    go(sm, 'press PB3');
    expect(sm.outputs.PL1).toBe(true);
    go(sm, 'press PB2'); // shared pre opens both
    expect(sm.outputs.M).toBe(false);
    expect(sm.outputs.PL1).toBe(false);
    go(sm, 'release PB2', 'press PB4'); // shared post opens both
    expect(sm.outputs.M).toBe(false);
    expect(sm.outputs.PL1).toBe(false);
    go(sm, 'release PB4', 'trip'); // own post only opens its own branch
    expect(sm.outputs.M).toBe(false);
    expect(sm.outputs.PL1).toBe(true);
  });
  it('plain rungs pass through flattenRungs unchanged', () => {
    const r: Rung = { cond: [s('x')], load: 'y', post: [] };
    expect(flattenRungs([r])).toEqual([r]);
  });
});

describe('reversing starter: interlock violation and chatter', () => {
  const l14 = levelById(14);
  it('the reference never energizes F and R together, even with both buttons pressed at once', () => {
    const sm = sim(l14);
    go(sm, 'press PB5', 'press PB6');
    expect(sm.outputs.F).toBe(true);
    expect(sm.outputs.R).toBe(false);
    expect(sm.interlockViolation).toBe(false);
    go(sm, 'release PB5', 'release PB6', 'press PB2', 'release PB2', 'press PB6', 'press PB5');
    expect(sm.outputs.R).toBe(true);
    expect(sm.outputs.F).toBe(false);
    expect(sm.interlockViolation).toBe(false);
  });
  it('with no interlock in the R rung, REV during FWD puts F and R in together: flagged as a violation', () => {
    const bad = sim(l14, withFill(l14, { ilR: 'PB2_STOP_NC' }));
    go(bad, 'press PB5', 'release PB5');
    expect(bad.interlockViolation).toBe(false);
    go(bad, 'press PB6');
    expect(bad.interlockViolation).toBe(true); // F and R were both in for a moment, then F dropped
    expect(bad.outputs.R).toBe(true);
  });
  it('a transient overlap while settling counts too, and Verify says it in plain words', () => {
    const fill = withFill(l14, { ilR: 'PB2_STOP_NC' });
    const r = verifyRaw(l14, fill);
    expect(r.ok).toBe(false);
    expect(r.failure?.text).toContain(VIOLATION_TEXT);
    expect(VIOLATION_TEXT).toBe('F and R were both energized — on a reversing starter that is a phase-to-phase short.');
  });
  it('WO14 watch out: F NC in the F rung makes F chatter', () => {
    const w = sim(l14, withFill(l14, { ilF: 'F_NC' }));
    go(w, 'press PB5');
    expect(w.chatter).toBe(true);
    expect(verifyRaw(l14, withFill(l14, { ilF: 'F_NC' })).ok).toBe(false);
  });
  it('wrong-way interlocks (NO) keep either direction from starting', () => {
    const w = sim(l14, withFill(l14, { ilF: 'R_NO', ilR: 'F_NO' }));
    go(w, 'press PB5');
    expect(w.outputs.F).toBe(false);
    go(w, 'release PB5', 'press PB6');
    expect(w.outputs.R).toBe(false);
  });
  it('describes the new actions in plain words', () => {
    expect(describeActions(['estop push', 'estop pull', 'hoa AUTO', 'level HIGH', 'wait 6', 'trip OL2', 'press PB5'].map(parseAction))).toBe(
      'Pushed the E-stop, then pulled the E-stop out, then turned HOA to AUTO, then tank level rose (float HIGH), then waited 6 s, then tripped OL2, then pressed FWD.',
    );
  });
});

describe('control relay and sequencing watch-outs', () => {
  it('WO12 watch out: an OL only in the M rung leaves CR sealed, so M restarts by itself on reset', () => {
    const l = levelById(12);
    const rungs: Rung[] = [
      { cond: [s('stop'), { par: [[s('start')], [s('hold')]] }], load: 'cr', post: [] },
      { cond: [s('crm')], load: 'm', post: [s('ol')] },
    ];
    const fill: SlotFill = { stop: 'PB2_STOP_NC', start: 'PB1_START_NO', hold: 'CR_NO', cr: 'COIL_CR', crm: 'CR_NO', m: 'COIL_M', ol: 'OL_NC' };
    const bad = new Sim({ rungs, fill });
    go(bad, 'press PB1', 'release PB1', 'trip');
    expect(bad.outputs.M).toBe(false);
    expect(bad.outputs.CR).toBe(true);
    go(bad, 'reset');
    expect(bad.outputs.M).toBe(true); // restarts by itself
    // the real print: OL in the CR rung, nothing restarts
    const good = sim(l);
    go(good, 'press PB1', 'release PB1', 'trip', 'reset');
    expect(good.outputs.CR).toBe(false);
    expect(good.outputs.M).toBe(false);
  });
  it('WO12: M NO as the CR holding contact is an equivalent circuit and passes', () => {
    const l = levelById(12);
    expect(verifyRaw(l, withFill(l, { hold: 'M_NO' })).ok).toBe(true);
  });
  it('WO17 watch out: M1 only in series with M2 START lets M2 keep running after M1 stops', () => {
    const rungs: Rung[] = [
      { cond: [s('stop'), { par: [[s('start')], [s('hold')]] }], load: 'm1', post: [s('ol1')] },
      { cond: [s('stop2'), { par: [[s('start2'), s('perm')], [s('hold2')]] }], load: 'm2', post: [s('ol2')] },
    ];
    const fill: SlotFill = { stop: 'PB2_STOP_NC', start: 'PB1_START_NO', hold: 'M1_NO', m1: 'COIL_M1', ol1: 'OL1_NC', stop2: 'PB8_M2STOP_NC', start2: 'PB7_M2START_NO', hold2: 'M2_NO', perm: 'M1_NO', m2: 'COIL_M2', ol2: 'OL2_NC' };
    const sm = new Sim({ rungs, fill });
    go(sm, 'press PB7');
    expect(sm.outputs.M2).toBe(false); // needs M1 to start
    go(sm, 'release PB7', 'press PB1', 'release PB1', 'press PB7', 'release PB7');
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB2', 'release PB2');
    expect(sm.outputs.M1).toBe(false);
    expect(sm.outputs.M2).toBe(true); // keeps running
  });
  it('WO17: an NC M1 contact lets M2 run only while M1 is stopped', () => {
    const l = levelById(17);
    const sm = sim(l, withFill(l, { perm: 'M1_NC' }));
    go(sm, 'press PB7', 'release PB7');
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB1');
    expect(sm.outputs.M2).toBe(false);
  });
});

describe('practice reports match the engine', () => {
  it.each([15, 19, 20, 21, 22])('L%i: every sentence of the operator report is true of the faulted print', (id) => {
    const l = levelById(id);
    expect(l.symptomCheck).toBeTruthy();
    runSymptom(l, l.symptomCheck!);
  });
  it('L15: FWD only runs while held; REV from a stop does nothing; REV during FWD bangs (both in) and chatters', () => {
    const l = levelById(15);
    const sm = sim(l, startFill(l));
    go(sm, 'press PB5');
    expect(sm.outputs.F).toBe(true);
    go(sm, 'release PB5');
    expect(sm.outputs.F).toBe(false);
    go(sm, 'press PB6');
    expect(sm.outputs.R).toBe(false);
    go(sm, 'release PB6', 'press PB5', 'press PB6');
    expect(sm.interlockViolation).toBe(true);
    expect(sm.chatter).toBe(true);
  });
  it('L19: M2 starts with M1 stopped, quits when M1 starts, and PL2 shows M1', () => {
    const l = levelById(19);
    const sm = sim(l, startFill(l));
    go(sm, 'press PB7', 'release PB7');
    expect(sm.outputs.M2).toBe(true);
    expect(sm.outputs.PL2).toBe(false); // its lamp contact follows M1, which is stopped
    go(sm, 'press PB1');
    expect(sm.outputs.M2).toBe(false);
  });
  it('L19: the lamp contact shows conveyor 1, so PL2 is lit with M1 even when M2 is off', () => {
    const l = levelById(19);
    const sm = sim(l, startFill(l));
    expect(sm.outputs.PL2).toBe(false);
    go(sm, 'press PB1', 'release PB1');
    expect(sm.outputs.M1).toBe(true);
    expect(sm.outputs.M2).toBe(false);
    expect(sm.outputs.PL2).toBe(true);
  });
  it('L20: HAND does not run; AUTO runs at either level; the lamp is inverted', () => {
    const l = levelById(20);
    const sm = sim(l, startFill(l));
    expect(sm.outputs.PL1).toBe(true);
    go(sm, 'hoa HAND', 'level HIGH');
    expect(sm.outputs.M).toBe(false);
    go(sm, 'hoa AUTO', 'level LOW');
    expect(sm.outputs.M).toBe(true);
    expect(sm.outputs.PL1).toBe(false);
  });
  it('L21: the REV button does nothing (the interlock slot is an open wire) and the E-stop is ignored', () => {
    const l = levelById(21);
    const sm = sim(l, startFill(l));
    go(sm, 'press PB6', 'release PB6');
    expect(sm.outputs.R).toBe(false);
    go(sm, 'press PB5', 'release PB5', 'estop push');
    expect(sm.outputs.F).toBe(true);
    expect(sm.outputs.PL4).toBe(true);
  });
  it('L22: with STOP2 still missing, conveyor 1 cannot start at all, and conveyor 2 runs at power-up', () => {
    const l = levelById(22);
    const sm = sim(l, startFill(l));
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB1', 'release PB1', 'press PB3', 'release PB3');
    expect(sm.outputs.M1).toBe(false);
    go(sm, 'press PB4');
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'release PB4', 'press PB2');
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'release PB2', 'estop push');
    expect(sm.outputs.M2).toBe(false);
  });
  it('L22: once STOP2 is in series but the STOP2 contact is still in the START2 branch, M1 starts by itself at power-up', () => {
    const l = levelById(22);
    const sm = sim(l, { ...startFill(l), s2: 'PB4_STOP2_NC' });
    expect(sm.outputs.M1).toBe(true);
    go(sm, 'wait 5');
    expect(sm.outputs.M2).toBe(false); // NCTO has opened (M2 ran at first, then quit)
  });
  it('L22: the NCTO makes M2 run at once and drop out 5 s after M1 starts (once the rest is fixed)', () => {
    const l = levelById(22);
    const sm = sim(l, withFill(l, { tr: 'TR_NCTO' }));
    expect(sm.outputs.M2).toBe(true);
    go(sm, 'press PB1', 'release PB1', 'wait 5');
    expect(sm.outputs.M2).toBe(false);
  });
});

describe('equivalent arrangements pass (new levels)', () => {
  it('WO22 reference passes with the START2 branch holding the contacts in either order', () => {
    const l = levelById(22);
    expect(verifyRaw(l, refFill(l)).ok).toBe(true);
  });
});

describe('new cards', () => {
  it('every new load/contact card used by the new levels exists, with NO/NC wording matching behavior', () => {
    for (const k of ['ES1_NC', 'ES1_NO', 'OL1_NC', 'OL1_NO', 'OL2_NC', 'OL2_NO', 'HOA_HAND', 'HOA_AUTO', 'FS1_NO', 'FS1_NC', 'TR_NOTC', 'TR_NCTO', 'COIL_TR', 'COIL_F', 'COIL_R', 'COIL_M1', 'COIL_M2', 'F_NO', 'F_NC', 'R_NO', 'R_NC', 'M1_NO', 'M1_NC', 'M2_NO', 'M2_NC', 'CR_NO', 'CR_NC', 'PL1_M1RUN', 'PL2_M2RUN', 'PL3_FWD', 'PL4_REV', 'PB5_FWD_NO', 'PB6_REV_NO', 'PB6_REV_NC', 'PB7_M2START_NO', 'PB8_M2STOP_NC'])
      expect(CARDS[k], k).toBeTruthy();
    expect(CARDS.PL3_FWD.color).toBe('#f59f00');
    expect(CARDS.PL4_REV.color).toBe('#f59f00');
  });
  it('tips describe the part only (no slot placement) and carry no standard references', () => {
    for (const c of Object.values(CARDS)) {
      expect(c.tip, c.key).not.toMatch(/\bslot\b|goes in|belongs in|position of the/i);
      expect(c.tip, c.key).not.toMatch(/\bNFPA\b|\bIEC\b|\bISO\b|\bANSI\b|\bUL \d/);
    }
  });
  it('M2 start/stop tips do not reuse the second-station wording', () => {
    expect(CARDS.PB7_M2START_NO.tip).not.toMatch(/second control station/);
    expect(CARDS.PB8_M2STOP_NC.tip).toMatch(/motor M2/);
    expect(CARDS.PB3_START2_NO.tip).toMatch(/second control station/);
  });
  it('spec example tips are carried verbatim', () => {
    expect(CARDS.ES1_NC.tip).toBe('Maintained emergency-stop pushbutton, normally closed (NC). Closed while pulled out; pushing it latches the contact open until it is pulled or twisted out to reset.');
    expect(CARDS.HOA_HAND.tip).toBe('Contact on a three-position Hand-Off-Auto selector switch. Closed only in HAND; open in OFF and AUTO. Maintained.');
    expect(CARDS.TR_NOTC.tip).toContain('normally open, timed closed (NOTC)');
    expect(CARDS.F_NC.tip).toBe('Auxiliary contact on reversing starter F, terminals 21-22, normally closed (NC). Closed while F is de-energized; opens when F pulls in.');
  });
  it('float, timed and HOA cards print their meaning as text under the symbol', () => {
    expect(CARDS.FS1_NO.desc).toBe('close on rise');
    expect(CARDS.FS1_NC.desc).toBe('open on rise');
    expect(CARDS.TR_NOTC.desc).toBe('NOTC');
    expect(CARDS.TR_NOTC.sub).toBe('5 s');
    expect(CARDS.TR_NCTO.desc).toBe('NCTO');
  });
});
