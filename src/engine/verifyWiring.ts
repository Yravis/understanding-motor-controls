// Behavior verify for a wiring diagram. Electrically equivalent landings pass,
// because the comparison is the same scripted tests + seeded stress test as the ladder.
import type { LevelDef } from '../levels/types';
import { POWER_TERMINAL_TEXT, circuitOfWires, controlOnPowerScrew, WiringSim, type Wire } from './wiring';
import { labelsFor, runProbe, stressProbes, type VerifyResult } from './verify';

export function verifyWiring(level: LevelDef, wires: Wire[]): VerifyResult {
  const spec = level.wiring;
  if (!spec) throw new Error(`level ${level.id} has no wiring diagram`);
  const total = level.tests.length;
  if (controlOnPowerScrew(spec, wires)) {
    return {
      ok: false,
      passed: 0,
      total,
      stressPassed: false,
      failure: { kind: 'test', title: 'Power terminals', text: POWER_TERMINAL_TEXT },
    };
  }
  const labels = labelsFor(level);
  const makePlayer = () => new WiringSim(circuitOfWires(spec, wires, level.timerPreset));
  const makeRef = () => new WiringSim(circuitOfWires(spec, spec.refWires, level.timerPreset));
  let passed = 0;
  for (const t of level.tests) {
    const f = runProbe(makePlayer, t, labels);
    if (f) return { ok: false, passed, total, stressPassed: false, failure: f };
    passed++;
  }
  const f = stressProbes(level, makePlayer, makeRef);
  if (f) return { ok: false, passed, total, stressPassed: false, failure: f };
  return { ok: true, passed, total, stressPassed: true };
}
