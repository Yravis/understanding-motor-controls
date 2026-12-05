import { describe, expect, it } from 'vitest';
import { applyMoves } from '../engine/wiring';
import { WIRING_LEVELS } from '../levels/wiringLevels';
import { wiringLayout } from './wiringDiagram';

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function polyDist(px: number, py: number, pts: { x: number; y: number }[]): number {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segDist(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y));
  return m;
}

describe('wiring geometry', () => {
  const states = WIRING_LEVELS.flatMap((l) => {
    const spec = l.wiring!;
    return [
      { id: l.id, name: 'faulted', wires: spec.startWires },
      { id: l.id, name: 'reference', wires: spec.refWires },
      { id: l.id, name: 'intended fix', wires: applyMoves(spec.startWires, spec.fix) },
    ];
  });

  it.each(states)('WO$id $name: every wire stays 9 px from screws it does not land on', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const w of layout.wires) {
      const own = new Set([w.a, w.b]);
      for (const s of layout.screws) {
        if (own.has(s.id)) continue;
        const d = polyDist(s.x, s.y, w.pts);
        expect(d, `wire ${w.id} (${w.num}) passes ${d.toFixed(1)} px from ${s.id}`).toBeGreaterThanOrEqual(9);
      }
    }
  });

  it.each(states)('WO$id $name: each wire number sits on its own wire, not on another wire or a screw', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const lab of layout.labels) {
      const own = layout.wires.find((w) => w.id === lab.id)!;
      const dOwn = polyDist(lab.x, lab.y, own.pts);
      expect(dOwn, `wire ${lab.id} label is ${dOwn.toFixed(1)} px off its wire`).toBeLessThanOrEqual(12);
      for (const other of layout.wires) {
        if (other.id === lab.id) continue;
        const d = polyDist(lab.x, lab.y, other.pts);
        expect(d, `wire ${lab.num} label is closer to wire ${other.id} than to its own`).toBeGreaterThan(dOwn);
      }
      for (const s of layout.screws) {
        const d = Math.hypot(s.x - lab.x, s.y - lab.y);
        expect(d, `wire ${lab.num} label is closer to ${s.id} than to its own wire`).toBeGreaterThan(dOwn);
      }
    }
  });
});
