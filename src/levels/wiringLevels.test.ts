import { describe, expect, it } from 'vitest';
import { Sim } from '../engine/sim';
import { POWER_TERMINAL_TEXT, applyMoves, circuitOfWires, firstWrongWire, terminalsOf, WiringSim, type Wire } from '../engine/wiring';
import { circuitOf, parseAction, refFill, stressProbes } from '../engine/verify';
import { verifyWiring } from '../engine/verifyWiring';
import { renderDiagram } from '../ui/diagram';
import { LEVELS, levelById } from './levels';
import type { LevelDef } from './types';

const WIRING = LEVELS.filter((l) => l.wiring);

function ladderNumbers(l: LevelDef): string[] {
  const sm = new Sim(circuitOf(l, refFill(l)));
  const { svg } = renderDiagram({
    level: l,
    circuit: sm.circuit,
    inp: sm.inputs,
    coils: sm.coils,
    outputs: sm.outputs,
    movable: new Set(),
  });
  return [...svg.matchAll(/class="wn(?: live)?"[^>]*>([^<]+)</g)].map((m) => m[1]);
}

describe('wiring work orders', () => {
  it('continues after WO22 as 23–27 and leaves the ladder orders in place', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(WIRING.map((l) => l.id)).toEqual([23, 24, 25, 26, 27]);
    expect(WIRING.map((l) => l.kind)).toEqual(['concept', 'practice', 'practice', 'practice', 'practice']);
    for (const l of WIRING) expect(l.wiring?.mode).toBe('fix');
  });

  it('concept text has a lesson and a watch-out, and no standard numbers were invented', () => {
    const l = levelById(23);
    expect(l.lesson?.length).toBeGreaterThan(0);
    expect(l.watchOut).toBeTruthy();
    for (const w of WIRING) {
      const all = [w.title, ...(w.lesson ?? []), w.watchOut, w.note, w.symptom, w.task, w.takeaway, ...w.requirements, ...w.hints, w.wiring?.fixHint]
        .filter(Boolean)
        .join(' ');
      expect(all, `WO${w.id}`).not.toMatch(/\bNEC\b|\bNFPA\b|\bIEC\b|\bISO\b|\bUL\s?\d|\bArticle\s*\d|\b\d{3}\.\d+/);
    }
  });

  it('control wire numbers are the ladder wire numbers, plus the unnumbered L2 return', () => {
    for (const l of WIRING) {
      const ladder = new Set(ladderNumbers(l));
      const nums = new Set(l.wiring!.refWires.map((w) => w.num).filter((n) => n !== 'line' && n !== 'L2'));
      expect([...nums].sort(), `WO${l.id}`).toEqual([...ladder].sort());
    }
  });

  it('reference wiring matches the ladder on every scripted step and the stress test', () => {
    for (const l of WIRING) {
      const makeL = () => new Sim(circuitOf(l, refFill(l)));
      const makeW = () => new WiringSim(circuitOfWires(l.wiring!, l.wiring!.refWires, l.timerPreset));
      for (const t of l.tests) {
        const a = makeL();
        const b = makeW();
        for (const step of t.steps) {
          const act = parseAction(step.a);
          a.apply(act);
          b.apply(act);
          expect(b.shorted, `WO${l.id} ${t.name} ${step.a}`).toBe(false);
          expect(b.chatter, `WO${l.id} ${t.name} ${step.a}`).toBe(a.chatter);
          expect(b.interlockViolation, `WO${l.id} ${t.name} ${step.a}`).toBe(a.interlockViolation);
          expect(b.outputs, `WO${l.id} ${t.name} ${step.a}`).toEqual(a.outputs);
        }
      }
      const stress = stressProbes(l, makeW, makeL);
      expect(stress?.text, `WO${l.id}`).toBeUndefined();
    }
  });

  it('faulted wiring fails Verify, the reference passes, and the intended fix passes', () => {
    for (const l of WIRING) {
      const spec = l.wiring!;
      const bad = verifyWiring(l, spec.startWires);
      expect(bad.ok, `WO${l.id} fault should fail: ${bad.failure?.text}`).toBe(false);
      const ref = verifyWiring(l, spec.refWires);
      expect(ref.failure?.text, `WO${l.id} reference`).toBeUndefined();
      expect(ref.ok, `WO${l.id} reference`).toBe(true);
      const fixed = verifyWiring(l, applyMoves(spec.startWires, spec.fix));
      expect(fixed.failure?.text, `WO${l.id} intended fix`).toBeUndefined();
      expect(fixed.ok, `WO${l.id} intended fix`).toBe(true);
      expect(firstWrongWire(spec.startWires, spec.refWires), `WO${l.id}`).toBeTruthy();
      expect(firstWrongWire(spec.refWires, spec.refWires)).toBeNull();
    }
  }, 60_000);

  it('a one-wire repair is accepted, and landing that end on the other screws is not a free pass', () => {
    for (const l of WIRING.filter((x) => x.wiring!.fix.length === 1)) {
      const spec = l.wiring!;
      const move = spec.fix[0];
      const passing: string[] = [];
      for (const to of terminalsOf(spec)) {
        if (to === spec.startWires.find((w) => w.id === move.id)![move.end]) continue;
        const wires = applyMoves(spec.startWires, [{ ...move, to }]);
        if (wires.find((w) => w.id === move.id)!.a === wires.find((w) => w.id === move.id)!.b) continue;
        if (verifyWiring(l, wires).ok) passing.push(to);
      }
      expect(passing, `WO${l.id}`).toContain(move.to);
      // Equivalent screws on the same correct net may also pass. A wrong circuit should not.
      expect(passing.length, `WO${l.id} ${passing.join(', ')}`).toBeLessThanOrEqual(6);
    }
  }, 120_000);

  it('each operator report matches the faulted wiring', () => {
    for (const l of WIRING.filter((x) => x.kind === 'practice')) {
      expect(l.symptom, `WO${l.id}`).toBeTruthy();
      expect(l.symptomCheck, `WO${l.id}`).toBeTruthy();
      const sim = new WiringSim(circuitOfWires(l.wiring!, l.wiring!.startWires));
      for (const step of l.symptomCheck!.steps) {
        sim.apply(parseAction(step.a));
        for (const [k, v] of Object.entries(step.expect ?? {})) {
          if (k === 'chatter') expect(sim.chatter, `WO${l.id} ${step.a}`).toBe(v);
          else expect(sim.outputs[k as 'M'], `WO${l.id} ${step.a} ${k}`).toBe(v);
        }
      }
    }
    const spec = levelById(27).wiring!;
    const run = (first: string, second: string) => {
      const sim = new WiringSim(circuitOfWires(spec, spec.startWires));
      sim.apply(parseAction(`press ${first}`));
      sim.apply(parseAction(`release ${first}`));
      sim.apply(parseAction(`press ${second}`));
      expect(sim.outputs.F, `${first} then ${second}`).toBe(true);
      expect(sim.outputs.R, `${first} then ${second}`).toBe(true);
      expect(sim.interlockViolation, `${first} then ${second}`).toBe(true);
      expect(sim.chatter, `${first} then ${second}`).toBe(false);
    };
    run('PB5', 'PB6');
    run('PB6', 'PB5');
  });

  it('refuses a control wire landed on a motor power screw', () => {
    const land = (wires: Wire[], from: string, to: string) =>
      wires.map((w) => (w.locked ? w : w.a === from ? { ...w, a: to } : w.b === from ? { ...w, b: to } : w));
    const expectPower = (id: number, wires: Wire[]) => {
      const r = verifyWiring(levelById(id), wires);
      expect(r.ok, `WO${id}`).toBe(false);
      expect(r.failure?.text, `WO${id}`).toBe(POWER_TERMINAL_TEXT);
    };
    const wo23 = levelById(23).wiring!.refWires;
    expectPower(23, land(land(wo23, 'M.13', 'M.L1'), 'M.14', 'M.T1'));
    expectPower(23, land(land(wo23, 'M.13', 'M.L2'), 'M.14', 'M.T2'));
    expectPower(23, land(land(wo23, 'M.13', 'M.L1'), 'M.14', 'MOT.T1'));
    const wo24 = levelById(24).wiring!.refWires;
    expectPower(24, land(land(wo24, 'M.23', 'M.L1'), 'M.24', 'M.T1'));
    expectPower(24, land(land(wo24, 'M.23', 'M.L3'), 'M.24', 'M.T3'));
    const wo26 = levelById(26).wiring!.refWires;
    expectPower(26, land(land(wo26, 'M.13', 'M.L1'), 'M.14', 'M.T1'));
  });
});
