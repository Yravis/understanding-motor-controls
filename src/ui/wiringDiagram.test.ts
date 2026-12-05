import { describe, expect, it } from 'vitest';
import { applyMoves } from '../engine/wiring';
import { WIRING_LEVELS } from '../levels/wiringLevels';
import { glyphBoxes, screwLabelBoxes, starterInterior, wiringLayout, type TextBox } from './wiringDiagram';

function overlap(a: TextBox, b: TextBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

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

  it('each auxiliary symbol is centered between its own two screws', () => {
    for (const l of WIRING_LEVELS) {
      for (const d of l.wiring!.devices) {
        if (d.kind !== 'starter') continue;
        for (const aux of starterInterior(d).aux) {
          const ya = d.terms.find((t) => t.id === aux.a)!.y;
          const yb = d.terms.find((t) => t.id === aux.b)!.y;
          const lo = Math.min(ya, yb) - 4;
          const hi = Math.max(ya, yb) + 4;
          expect(aux.y, `WO${l.id} ${aux.a}/${aux.b} at ${aux.y}, screws ${ya} and ${yb}`).toBeGreaterThanOrEqual(lo);
          expect(aux.y, `WO${l.id} ${aux.a}/${aux.b}`).toBeLessThanOrEqual(hi);
        }
      }
    }
  });

  it.each(states)('WO$id $name: wires stay out of device boxes except the landing stub', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const w of layout.wires) {
      const land = layout.screws.filter((s) => s.id === w.a || s.id === w.b);
      for (let i = 0; i < w.pts.length - 1; i++) {
        const p = w.pts[i];
        const q = w.pts[i + 1];
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        const steps = Math.max(1, Math.ceil(len / 2));
        for (let s = 0; s <= steps; s++) {
          const x = p.x + ((q.x - p.x) * s) / steps;
          const y = p.y + ((q.y - p.y) * s) / steps;
          if (land.some((l) => Math.hypot(l.x - x, l.y - y) <= 19)) continue;
          for (const b of layout.boxes) {
            const inside = x > b.x && y > b.y && x < b.x + b.w && y < b.y + b.h;
            expect(inside, `wire ${w.id} (${w.num}) enters a device at ${x.toFixed(0)},${y.toFixed(0)}`).toBe(false);
          }
        }
      }
    }
  });

  it.each(states)('WO$id $name: wire numbers stay off glyphs and out of device boxes', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const glyphs = glyphBoxes(spec.devices);
    for (const lab of layout.labels) {
      const w = Math.max(10, lab.num.length * 7.2);
      const r = { x: lab.x - w / 2, y: lab.y - 11, w, h: 14 };
      for (const b of layout.boxes) {
        const hit = r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
        expect(hit, `wire ${lab.num} label sits inside a device`).toBe(false);
      }
      for (const g of glyphs) {
        const hit = r.x < g.x + g.w && r.x + r.w > g.x && r.y < g.y + g.h && r.y + r.h > g.y;
        expect(hit, `wire ${lab.num} label covers a glyph`).toBe(false);
      }
    }
  });

  it.each(states)('WO$id $name: each wire-end handle is closer to its own screw than to any other', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const h of layout.handles) {
      const own = layout.screws.find((s) => s.id === h.term)!;
      const dOwn = Math.hypot(own.x - h.x, own.y - h.y);
      for (const s of layout.screws) {
        if (s.id === h.term) continue;
        const d = Math.hypot(s.x - h.x, s.y - h.y);
        expect(d, `handle ${h.id} on ${h.term} is ${d.toFixed(1)} px from ${s.id} and ${dOwn.toFixed(1)} from its own`).toBeGreaterThan(dOwn);
      }
    }
  });

  it('starter text does not cover a screw label', () => {
    for (const l of WIRING_LEVELS) {
      const labels = screwLabelBoxes(l.wiring!.devices);
      for (const d of l.wiring!.devices) {
        if (d.kind !== 'starter') continue;
        for (const text of starterInterior(d).texts) {
          for (const lab of labels) {
            expect(overlap(text, lab), `WO${l.id} "${text.text}" covers "${lab.text}"`).toBe(false);
          }
        }
      }
    }
  });
});
