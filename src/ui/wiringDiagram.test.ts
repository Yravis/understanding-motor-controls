import { describe, expect, it } from 'vitest';
import { applyMoves } from '../engine/wiring';
import { WIRING_LEVELS } from '../levels/wiringLevels';
import { glyphBoxes, minParallelSeparation, minTeeClearance, screwLabelBoxes, smallestHandleBox, starterInterior, wiringLayout, type TextBox } from './wiringDiagram';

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

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segSegDist(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number {
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);
  const proper = ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
  if (proper) return 0;
  const colinear = Math.abs(o1) < 1e-6 && Math.abs(o2) < 1e-6 && Math.abs(o3) < 1e-6 && Math.abs(o4) < 1e-6;
  if (colinear) {
    const horiz = Math.abs(ay - by) <= Math.abs(ax - bx);
    const a0 = horiz ? Math.min(ax, bx) : Math.min(ay, by);
    const a1 = horiz ? Math.max(ax, bx) : Math.max(ay, by);
    const b0 = horiz ? Math.min(cx, dx) : Math.min(cy, dy);
    const b1 = horiz ? Math.max(cx, dx) : Math.max(cy, dy);
    if (a0 <= b1 && b0 <= a1) return 0;
  }
  return Math.min(segDist(ax, ay, cx, cy, dx, dy), segDist(bx, by, cx, cy, dx, dy), segDist(cx, cy, ax, ay, bx, by), segDist(dx, dy, ax, ay, bx, by));
}

function polySegDist(pts: { x: number; y: number }[], s: { x1: number; y1: number; x2: number; y2: number }): number {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segSegDist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, s.x1, s.y1, s.x2, s.y2));
  return m;
}

function stubSegments(spec: (typeof WIRING_LEVELS)[number]['wiring'], wires: { a: string; b: string }[]) {
  const out: { term: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  const seen = new Set<string>();
  for (const w of wires) {
    for (const end of [w.a, w.b]) {
      if (seen.has(end)) continue;
      seen.add(end);
      for (const d of spec!.devices) {
        const t = d.terms.find((term) => term.id === end);
        if (!t) continue;
        const x = d.x + t.x;
        const y = d.y + t.y;
        const tip =
          t.side === 'n' ? { x, y: y - 18 } : t.side === 's' ? { x, y: y + 18 } : t.side === 'e' ? { x: x + 18, y } : { x: x - 18, y };
        out.push({ term: end, x1: x, y1: y, x2: tip.x, y2: tip.y });
      }
    }
  }
  return out;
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

  it.each(states)('WO$id $name: wires stay 9 px clear of foreign handles and stubs', ({ id, name, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const stubs = stubSegments(spec, wires);
    let minHandle = Infinity;
    let minStub = Infinity;
    let handleWhere = '';
    let stubWhere = '';
    for (const w of layout.wires) {
      const own = new Set([w.a, w.b]);
      for (const h of layout.handles) {
        if (own.has(h.term)) continue;
        const edge = polyDist(h.x, h.y, w.pts) - 7;
        if (edge < minHandle) {
          minHandle = edge;
          handleWhere = `${w.id} vs ${h.term}`;
        }
      }
      for (const s of stubs) {
        if (own.has(s.term)) continue;
        const d = polySegDist(w.pts, s);
        if (d < minStub) {
          minStub = d;
          stubWhere = `${w.id} vs ${s.term}`;
        }
      }
    }
    expect(minHandle, `WO${id} ${name} handle-edge ${minHandle.toFixed(1)} (${handleWhere})`).toBeGreaterThanOrEqual(9);
    expect(minStub, `WO${id} ${name} stub ${minStub.toFixed(1)} (${stubWhere})`).toBeGreaterThanOrEqual(9);
  });

  it.each(states)('WO$id $name: a wire does not run along a screw row it does not land on', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const w of layout.wires) {
      const own = new Set([w.a, w.b]);
      for (let i = 0; i < w.pts.length - 1; i++) {
        const p = w.pts[i];
        const q = w.pts[i + 1];
        if (Math.abs(p.y - q.y) > 1) continue;
        const y = (p.y + q.y) / 2;
        const x0 = Math.min(p.x, q.x);
        const x1 = Math.max(p.x, q.x);
        for (const s of layout.screws) {
          if (own.has(s.id)) continue;
          if (Math.abs(s.y - y) > 12) continue;
          const xDist = s.x < x0 ? x0 - s.x : s.x > x1 ? s.x - x1 : 0;
          expect(xDist, `wire ${w.id} (${w.num}) runs at y=${y.toFixed(0)} within ${xDist.toFixed(0)} px of ${s.id}`).toBeGreaterThan(40);
        }
      }
    }
  });

  it.each(states)('WO$id $name: wire numbers stay off handles, stubs, and each other', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const stubs = stubSegments(spec, wires);
    const placed: { id: string; x: number; y: number; w: number; h: number }[] = [];
    for (const lab of layout.labels) {
      const own = layout.wires.find((w) => w.id === lab.id)!;
      const ownTerms = new Set([own.a, own.b]);
      for (const h of layout.handles) {
        const edge = Math.hypot(h.x - lab.x, h.y - lab.y) - 7;
        expect(edge, `wire ${lab.num} label is ${edge.toFixed(1)} px from a handle on ${h.term}`).toBeGreaterThanOrEqual(9);
      }
      for (const s of stubs) {
        if (ownTerms.has(s.term)) continue;
        const d = segDist(lab.x, lab.y, s.x1, s.y1, s.x2, s.y2);
        expect(d, `wire ${lab.num} label is ${d.toFixed(1)} px from the ${s.term} stub`).toBeGreaterThanOrEqual(9);
      }
      for (const p of placed) {
        const d = Math.hypot(p.x - lab.x, p.y - lab.y);
        expect(d, `wire ${lab.num} label is ${d.toFixed(1)} px from wire ${p.id}`).toBeGreaterThanOrEqual(18);
      }
      placed.push({ id: lab.id, x: lab.x, y: lab.y, w: 0, h: 0 });
    }
  });

  it.each(states)('WO$id $name: parallel conductors keep their own lane', ({ id, name, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const sep = minParallelSeparation(layout.wires, layout.screws);
    expect(sep, `WO${id} ${name} parallel separation ${Number.isFinite(sep) ? sep.toFixed(1) : 'none'} px`).toBeGreaterThanOrEqual(10);
  });

  it.each(states)('WO$id $name: bends and crossings stay a lane away from other conductors', ({ id, name, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const gap = minTeeClearance(layout.wires, layout.screws);
    expect(gap, `WO${id} ${name} tee clearance ${Number.isFinite(gap) ? gap.toFixed(1) : 'none'} px`).toBeGreaterThanOrEqual(10);
  });

  it.each(states)('WO$id $name: wires do not box in a handle stack', ({ id, name, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    const box = smallestHandleBox(layout.wires, layout.handles);
    expect(box, `WO${id} ${name} encloses handles in a ${box ? `${box.w.toFixed(0)}x${box.h.toFixed(0)}` : ''} box`).toBeNull();
  });

  it.each(states)('WO$id $name: wire numbers stay 6 px off other conductors', ({ id, wires }) => {
    const spec = WIRING_LEVELS.find((l) => l.id === id)!.wiring!;
    const layout = wiringLayout(spec, wires);
    for (const lab of layout.labels) {
      let near = Infinity;
      let which = '';
      for (const w of layout.wires) {
        if (w.id === lab.id) continue;
        const d = polyDist(lab.x, lab.y, w.pts);
        if (d < near) {
          near = d;
          which = w.id;
        }
      }
      expect(near, `WO${id} wire ${lab.num} is ${near.toFixed(1)} px from ${which}`).toBeGreaterThanOrEqual(6);
    }
  });

  it('aligned screws closer than two stubs are one straight lead', () => {
    const opposite = (a: string, b: string) =>
      (a === 'n' && b === 's') || (a === 's' && b === 'n') || (a === 'e' && b === 'w') || (a === 'w' && b === 'e');
    for (const l of WIRING_LEVELS) {
      const spec = l.wiring!;
      const located = new Map<string, { x: number; y: number; side: string }>();
      for (const d of spec.devices) for (const t of d.terms) located.set(t.id, { x: d.x + t.x, y: d.y + t.y, side: t.side });
      for (const wires of [spec.startWires, spec.refWires, applyMoves(spec.startWires, spec.fix)]) {
        const layout = wiringLayout(spec, wires);
        for (const w of layout.wires) {
          const a = located.get(w.a);
          const b = located.get(w.b);
          if (!a || !b || !opposite(a.side, b.side)) continue;
          const aligned = a.side === 'n' || a.side === 's' ? Math.abs(a.x - b.x) < 2 : Math.abs(a.y - b.y) < 2;
          const gap = Math.hypot(a.x - b.x, a.y - b.y);
          if (!aligned || gap >= 36) continue;
          expect(w.pts.length, `WO${l.id} ${w.id} jogs across a ${gap.toFixed(0)} px gap`).toBe(2);
        }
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
