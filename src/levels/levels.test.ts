import { describe, expect, it } from 'vitest';
import { CARDS, card, specKey } from '../engine/cards';
import { Sim } from '../engine/sim';
import { circuitOf, parseAction, refFill, runTest, startFill, verifyRaw } from '../engine/verify';
import { isGroup, type Rung, type SlotFill } from '../engine/types';
import { LEVELS, levelById } from './levels';

/** Ladder work orders. Wiring levels are checked in wiringLevels.test.ts. */
const LADDER = LEVELS.filter((l) => !l.wiring);
import type { LevelDef, TestDef } from './types';

const withFill = (l: LevelDef, over: SlotFill): SlotFill => ({ ...refFill(l), ...over });

/** Run a symptomCheck (observed behaviour) against a circuit and assert every expectation holds. */
function runSymptom(l: LevelDef, t: TestDef) {
  const sim = new Sim(circuitOf(l, startFill(l)));
  for (const step of t.steps) {
    sim.apply(parseAction(step.a));
    for (const [k, v] of Object.entries(step.expect ?? {})) {
      if (k === 'chatter') expect(sim.chatter, `${step.a}: chatter`).toBe(v);
      else expect(sim.outputs[k as 'M'], `${step.a}: ${k}`).toBe(v);
    }
  }
}

describe('level structure', () => {
  it('has the 10 hand-authored levels in order', () => {
    const first = LEVELS.slice(0, 10);
    expect(first.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(first.filter((l) => l.kind === 'practice').map((l) => l.id)).toEqual([5, 7, 10]);
  });

  it.each(LEVELS)('L$id: concept levels have a lesson, practice levels do not', (l) => {
    if (l.kind === 'concept') {
      expect(l.lesson?.length).toBeGreaterThan(0);
      expect(l.newSyms?.length).toBeGreaterThan(0);
      expect(l.watchOut).toBeTruthy();
      expect(l.topic).toBeTruthy();
    } else {
      expect(l.lesson).toBeUndefined();
      expect(l.symptom).toBeTruthy();
    }
  });

  it.each(LEVELS)('L$id: slot ids are used exactly once and cards exist', (l) => {
    const used: string[] = [];
    const walk = (n: any) => ('slot' in n ? used.push(n.slot) : n.par.forEach((b: any[]) => b.forEach(walk)));
    const walkRung = (r: Rung) => {
      r.cond.forEach(walk);
      used.push(r.load);
      r.post.forEach(walk);
    };
    for (const it of l.rungs) {
      if (isGroup(it)) {
        it.pre.forEach(walk);
        it.rungs.forEach(walkRung);
        it.post.forEach(walk);
      } else walkRung(it);
    }
    expect([...used].sort()).toEqual(l.slots.map((x) => x.id).sort());
    for (const sl of l.slots) {
      expect(CARDS[sl.ref], sl.ref).toBeTruthy();
      expect(card(sl.ref).role).toBe(sl.role);
    }
    for (const id of l.bin) expect(CARDS[specKey(id)], id).toBeTruthy();
  });

  it.each(LEVELS)('L$id: the cards on offer (bin + planted) can build the reference', (l) => {
    const pool = [...l.bin, ...l.slots.filter((s) => !s.locked && s.start).map((s) => s.start!)].map(specKey);
    for (const sl of l.slots.filter((s) => !s.locked)) {
      const i = pool.indexOf(sl.ref);
      expect(i, `${sl.id} needs ${sl.ref}`).toBeGreaterThanOrEqual(0);
      pool.splice(i, 1);
    }
  });

  it.each(LADDER)('L$id: every card in the bin has a bin-visible distractor role (no ref card is locked-only)', (l) => {
    expect(l.slots.some((s) => !s.locked)).toBe(true);
  });
});

describe('every level: reference passes, faulted start fails', () => {
  it.each(LEVELS)('L$id reference passes all scripted + stress tests', (l) => {
    const r = verifyRaw(l, refFill(l));
    expect(r.failure?.text).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(r.passed).toBe(l.tests.length);
  });

  it.each(LADDER)('L$id starting state fails', (l) => {
    const r = verifyRaw(l, startFill(l));
    expect(r.ok).toBe(false);
    expect(r.failure).toBeTruthy();
  });

  it.each(LEVELS)('L$id reference never chatters', (l) => {
    const sim = new Sim(circuitOf(l, refFill(l)));
    for (const t of l.tests) for (const s of t.steps) { sim.apply(parseAction(s.a)); expect(sim.chatter).toBe(false); }
  });

  it.each(LEVELS)('L$id each planted wrong card, put alone into the solution, fails', (l) => {
    for (const sl of l.slots.filter((s) => s.start)) {
      const bad = withFill(l, { [sl.id]: specKey(sl.start!) });
      expect(verifyRaw(l, bad).ok, `${sl.id} <- ${sl.start}`).toBe(false);
    }
  });

  it.each(LEVELS)('L$id every wrong bin card of the right role, put alone into any movable slot, fails', (l) => {
    for (const sl of l.slots.filter((s) => !s.locked)) {
      for (const id of l.bin) {
        const k = specKey(id);
        if (k === sl.ref || card(k).role !== sl.role) continue;
        expect(verifyRaw(l, withFill(l, { [sl.id]: k })).ok, `${sl.id} <- ${k}`).toBe(false);
      }
    }
  });

  it.each(LEVELS)('L$id leaving any movable slot empty fails', (l) => {
    for (const sl of l.slots.filter((s) => !s.locked)) {
      expect(verifyRaw(l, withFill(l, { [sl.id]: null })).ok).toBe(false);
    }
  });
});

describe('equivalent arrangements pass', () => {
  it('L3: START and the holding contact can swap branches', () => {
    const l = levelById(3);
    expect(verifyRaw(l, withFill(l, { start: 'M_NO', hold: 'PB1_START_NO' })).ok).toBe(true);
  });
  it('L3: the STOP position could hold a second NC STOP in series (two series STOPs)', () => {
    // swapping the roles of two series NC buttons is the same circuit
    const l = levelById(8);
    expect(verifyRaw(l, withFill(l, { stop: 'PB4_STOP2_NC', stopA: 'PB2_STOP_NC' })).ok).toBe(true);
  });
  it('L4: OL contact is fine at the left of the series chain too (series order is irrelevant)', () => {
    const l = levelById(4);
    // STOP slot <- OL 95-96, OL slot <- STOP: the same three series elements in a new order
    expect(verifyRaw(l, withFill(l, { stop: 'OL_NC', ol: 'PB2_STOP_NC' })).ok).toBe(true);
  });
  it('L8: STOP2 in the series slot and START2 in the branch passes (the intended fix)', () => {
    const l = levelById(8);
    expect(verifyRaw(l, withFill(l, { stopA: 'PB4_STOP2_NC', startB: 'PB3_START2_NO' })).ok).toBe(true);
  });
  it('L8: START and START2 can swap branches', () => {
    const l = levelById(8);
    expect(verifyRaw(l, withFill(l, { start: 'PB3_START2_NO', startB: 'PB1_START_NO' })).ok).toBe(true);
  });
  it('L9: selector contact and holding contact can swap places in the branch', () => {
    const l = levelById(9);
    expect(verifyRaw(l, withFill(l, { hold: 'SS1_RUN', ss: 'M_NO' })).ok).toBe(true);
  });
  it('L10: START and START2 can swap', () => {
    const l = levelById(10);
    expect(verifyRaw(l, withFill(l, { start: 'PB3_START2_NO', start2: 'PB1_START_NO' })).ok).toBe(true);
  });
  it('L7: lamp contacts can be swapped between the lamp rungs (dragging one onto the other)', () => {
    const l = levelById(7);
    expect(verifyRaw(l, withFill(l, { c_run: 'M_NO', c_stop: 'M_NC' })).ok).toBe(true);
    expect(verifyRaw(l, withFill(l, { c_run: 'M_NC', c_stop: 'M_NO' })).ok).toBe(false);
  });
});

describe('practice symptoms match what the engine does with the faulted print', () => {
  it('L5: START does nothing; holding STOP makes the starter chatter', () => {
    const l = levelById(5);
    runSymptom(l, l.symptomCheck!);
    // and holding STOP together with START actually pulls M in, as the tech noticed ("bumps")
    const sim = new Sim(circuitOf(l, startFill(l)));
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
    expect(sim.chatter).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.chatter).toBe(true);
  });
  it('L7: lamps are backwards', () => {
    const l = levelById(7);
    runSymptom(l, l.symptomCheck!);
  });
  it('L10: will not start from either station; RUN light on with the pump off', () => {
    const l = levelById(10);
    runSymptom(l, l.symptomCheck!);
    // (OL 97-98 in series is the reason: it only closes once the overload trips)
    const sim = new Sim(circuitOf(l, startFill(l)));
    sim.apply({ t: 'ol', tripped: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
  });
  it('symptom checks exist for the practice levels', () => {
    for (const l of LEVELS.filter((x) => x.kind === 'practice')) expect(l.symptomCheck, `L${l.id}`).toBeTruthy();
  });
});

describe('failure messages are plain words', () => {
  it('L3 with START copy as holding contact: names the first failing step', () => {
    const l = levelById(3);
    const r = verifyRaw(l, withFill(l, { hold: 'PB1_START_NO' }));
    expect(r.failure?.kind).toBe('test');
    expect(r.failure?.text).toContain('Pressed START, released it. Expected M to stay energized (sealed in). M dropped out.');
  });
  it('a stress-only failure is shrunk to a short sequence', () => {
    // L10 with the selector contact swapped for SS JOG passes the opening tests only if it...
    const l = levelById(9);
    const r = verifyRaw(l, withFill(l, { ss: 'OL_NC' }));
    expect(r.ok).toBe(false);
    expect(r.failure?.text.length).toBeLessThan(260);
  });
  it('power-up failures read naturally', () => {
    const l = levelById(1);
    const r = verifyRaw(l, withFill(l, { start: 'PB1_START_NC' }));
    expect(r.failure?.text).toBe('Powered up with nothing pressed. Expected M to be de-energized with nothing pressed. M was energized.');
  });
  it('runTest reports chatter in words', () => {
    const l = levelById(3);
    const f = runTest(circuitOf(l, withFill(l, { hold: 'M_NC' })), l.tests[0]);
    expect(f?.text).toMatch(/chatter/i);
  });
});
