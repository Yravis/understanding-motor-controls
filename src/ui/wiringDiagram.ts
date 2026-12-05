// Original connection-diagram drawing. Wires join only at terminal screws.
import { PB_LABEL } from '../engine/cards';
import { contactIsClosed, type DevGeom, type Side, type TermGeom, type WElement, type Wire, type WiringSpec } from '../engine/wiring';
import type { WiringSim } from '../engine/wiring';

export interface WiringView {
  spec: WiringSpec;
  wires: Wire[];
  sim: WiringSim;
  selected?: string | null;
  flash?: string | null;
}

const f = (n: number) => +n.toFixed(1);

interface AbsTerm {
  id: string;
  label: string;
  name: string;
  x: number;
  y: number;
  side: Side;
}

function absTerms(spec: WiringSpec): Map<string, AbsTerm> {
  const m = new Map<string, AbsTerm>();
  for (const d of spec.devices) {
    for (const t of d.terms) {
      m.set(t.id, { id: t.id, label: t.label, name: t.name, x: d.x + t.x, y: d.y + t.y, side: t.side });
    }
  }
  return m;
}

const STUB = 18;
/** Trunks stay this far from a screw center. The geometry test requires 9. */
const CLEAR = 12;

function stub(t: AbsTerm, len: number): { x: number; y: number } {
  if (t.side === 'n') return { x: t.x, y: t.y - len };
  if (t.side === 's') return { x: t.x, y: t.y + len };
  if (t.side === 'e') return { x: t.x + len, y: t.y };
  return { x: t.x - len, y: t.y };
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

function foreignClearance(pts: { x: number; y: number }[], screws: { id: string; x: number; y: number }[], own: Set<string>): number {
  let m = Infinity;
  for (const s of screws) {
    if (own.has(s.id)) continue;
    m = Math.min(m, polyDist(s.x, s.y, pts));
  }
  return m;
}

function simplify(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.x - p.x) < 0.5 && Math.abs(prev.y - p.y) < 0.5) continue;
    const a = out[out.length - 2];
    if (a && prev) {
      const colX = Math.abs(a.x - prev.x) < 0.5 && Math.abs(prev.x - p.x) < 0.5;
      const colY = Math.abs(a.y - prev.y) < 0.5 && Math.abs(prev.y - p.y) < 0.5;
      if (colX || colY) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

const horizExit = (s: Side) => s === 'e' || s === 'w';

/** Trunk coordinates that leave a screw column instead of running along it. */
function trunkValues(a: AbsTerm, b: AbsTerm, along: 'x' | 'y'): number[] {
  const A = stub(a, STUB);
  const B = stub(b, STUB);
  const av = along === 'x' ? A.x : A.y;
  const bv = along === 'x' ? B.x : B.y;
  const out: number[] = [];
  const same = along === 'x' ? horizExit(a.side) && a.side === b.side : !horizExit(a.side) && a.side === b.side;
  if (same) {
    const sign = a.side === 'w' || a.side === 'n' ? -1 : 1;
    const edge = sign < 0 ? Math.min(av, bv) : Math.max(av, bv);
    for (let i = 0; i < 10; i++) out.push(edge + sign * (8 + i * 14));
  } else {
    const lo = Math.min(av, bv);
    const hi = Math.max(av, bv);
    const span = Math.max(hi - lo, 1);
    for (let i = 0; i < 8; i++) out.push(lo + ((i + 0.5) * span) / 8);
    for (let i = 1; i <= 5; i++) {
      out.push(lo - i * 14);
      out.push(hi + i * 14);
    }
  }
  return out;
}

/** Longest stretch of this path that is not running along a wire already drawn. A crossing is only one point. */
function longestClearRun(pts: { x: number; y: number }[], others: { x: number; y: number }[][]): number {
  if (!others.length || pts.length < 2) return Infinity;
  const ends = [pts[0], pts[pts.length - 1]];
  let best = 0;
  let run = 0;
  let prev: { x: number; y: number } | null = null;
  const near = (x: number, y: number) => others.some((o) => polyDist(x, y, o) < 8);
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i];
    const bx = pts[i + 1];
    const len = Math.hypot(bx.x - ax.x, bx.y - ax.y);
    const steps = Math.max(1, Math.ceil(len / 4));
    for (let s = 0; s <= steps; s++) {
      const x = ax.x + ((bx.x - ax.x) * s) / steps;
      const y = ax.y + ((bx.y - ax.y) * s) / steps;
      const atEnd = ends.some((e) => Math.hypot(e.x - x, e.y - y) < STUB);
      const here = { x, y };
      if (!atEnd && !near(x, y)) {
        if (prev) run += Math.hypot(x - prev.x, y - prev.y);
        best = Math.max(best, run);
      } else run = 0;
      prev = here;
    }
  }
  return best;
}

function route(
  a: AbsTerm,
  b: AbsTerm,
  lane: number,
  screws: { id: string; x: number; y: number }[],
  prior: { x: number; y: number }[][],
): { x: number; y: number }[] {
  const own = new Set([a.id, b.id]);
  const A = stub(a, STUB);
  const B = stub(b, STUB);
  const candidates: { x: number; y: number }[][] = [];
  const consider = (pts: { x: number; y: number }[]) => candidates.push(simplify(pts));

  if (!horizExit(a.side) && !horizExit(b.side) && Math.abs(a.x - b.x) < 2) consider([a, b]);
  if (horizExit(a.side) && horizExit(b.side)) {
    for (const x of trunkValues(a, b, 'x')) consider([a, A, { x, y: A.y }, { x, y: B.y }, B, b]);
  } else if (!horizExit(a.side) && !horizExit(b.side)) {
    for (const y of trunkValues(a, b, 'y')) consider([a, A, { x: A.x, y }, { x: B.x, y }, B, b]);
  } else {
    consider([a, A, { x: horizExit(a.side) ? B.x : A.x, y: horizExit(a.side) ? A.y : B.y }, B, b]);
    consider([a, A, { x: horizExit(a.side) ? A.x : B.x, y: horizExit(a.side) ? B.y : A.y }, B, b]);
    for (const d of [20, 36, 52, 70]) {
      const sy = a.side === 'n' ? -1 : 1;
      const sx = a.side === 'w' ? -1 : 1;
      consider([
        a,
        A,
        { x: A.x + (horizExit(a.side) ? sx * d : 0), y: A.y + (horizExit(a.side) ? 0 : sy * d) },
        { x: B.x, y: A.y + (horizExit(a.side) ? 0 : sy * d) },
        B,
        b,
      ]);
      consider([a, A, { x: A.x, y: A.y + sy * d }, { x: B.x, y: A.y + sy * d }, B, b]);
    }
  }

  const ranked = candidates
    .map((pts) => ({ pts, c: foreignClearance(pts, screws, own), sep: longestClearRun(pts, prior) }))
    .filter((r) => r.pts.length >= 2);
  const ok = ranked.filter((r) => r.c >= CLEAR && r.sep >= 24);
  const pool = (ok.length ? ok : ranked.filter((r) => r.c >= CLEAR)).slice().sort((p, q) => q.sep - p.sep || q.c - p.c);
  const usable = pool.length ? pool : ranked;
  if (!usable.length) return simplify([a, A, B, b]);
  return usable[Math.min(lane, usable.length - 1)].pts;
}

/**
 * Label sits a few px off a segment of its own wire, on the side that is still
 * closer to that wire than to any other wire or screw. Shared runs are skipped
 * so the number stays on the conductor it names.
 */
function labelOnSegment(
  pts: { x: number; y: number }[],
  screws: { x: number; y: number }[],
  others: { x: number; y: number }[][],
): { x: number; y: number } {
  const cands: { x: number; y: number; len: number; clearance: number }[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < 8) continue;
    const horiz = Math.abs(q.y - p.y) < Math.abs(q.x - p.x);
    const normals = horiz
      ? [
          { x: 0, y: -4 },
          { x: 0, y: 4 },
        ]
      : [
          { x: 4, y: 0 },
          { x: -4, y: 0 },
        ];
    for (const t of [0.5, 0.32, 0.68]) {
      const x = p.x + (q.x - p.x) * t;
      const y = p.y + (q.y - p.y) * t;
      for (const n of normals) {
        const lx = x + n.x;
        const ly = y + n.y;
        const own = polyDist(lx, ly, pts);
        const wireD = others.reduce((m, o) => Math.min(m, polyDist(lx, ly, o)), Infinity);
        const screwD = screws.reduce((m, s) => Math.min(m, Math.hypot(s.x - lx, s.y - ly)), Infinity);
        const clearance = Math.min(wireD, screwD);
        if (own <= 12 && own < clearance) cands.push({ x: lx, y: ly, len, clearance });
      }
    }
  }
  cands.sort((a, b) => b.len - a.len || b.clearance - a.clearance);
  if (cands.length) return cands[0];
  let bi = 0;
  let best = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (len > best) {
      best = len;
      bi = i;
    }
  }
  const p = pts[bi];
  const q = pts[bi + 1];
  return { x: (p.x + q.x) / 2 + (Math.abs(q.x - p.x) >= Math.abs(q.y - p.y) ? 0 : 4), y: (p.y + q.y) / 2 + (Math.abs(q.y - p.y) > Math.abs(q.x - p.x) ? 0 : -4) };
}

function dOf(pts: { x: number; y: number }[]): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('');
}

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export interface WireLayout {
  id: string;
  num: string;
  a: string;
  b: string;
  pts: { x: number; y: number }[];
}
export interface WiringLayout {
  wires: WireLayout[];
  labels: { id: string; num: string; x: number; y: number }[];
  screws: { id: string; x: number; y: number }[];
}

/** Geometry of one drawing. Tests use this; the SVG is drawn from the same paths. */
export function wiringLayout(spec: WiringSpec, wires: Wire[]): WiringLayout {
  const terms = absTerms(spec);
  const screws = [...terms.values()].map((t) => ({ id: t.id, x: t.x, y: t.y }));
  const groups = new Map<string, Wire[]>();
  for (const w of wires) {
    const a = terms.get(w.a);
    const b = terms.get(w.b);
    if (!a || !b) continue;
    const key =
      horizExit(a.side) && horizExit(b.side)
        ? `h${a.side === b.side ? a.side : 'g'}${Math.round((a.y + b.y) / 40)}`
        : `v${Math.round((a.x + b.x) / 40)}`;
    const list = groups.get(key) ?? [];
    list.push(w);
    groups.set(key, list);
  }
  const laneOf = new Map<string, number>();
  for (const list of groups.values()) list.forEach((w, i) => laneOf.set(w.id, i));

  const laid: WireLayout[] = [];
  for (const w of wires) {
    const a = terms.get(w.a);
    const b = terms.get(w.b);
    if (!a || !b) continue;
    const pts = route(a, b, laneOf.get(w.id) ?? 0, screws, laid.map((p) => p.pts));
    laid.push({ id: w.id, num: w.num, a: w.a, b: w.b, pts });
  }
  const labels = laid
    .filter((w) => w.num !== 'line')
    .map((w) => {
      const others = laid.filter((o) => o.id !== w.id).map((o) => o.pts);
      const at = labelOnSegment(w.pts, screws, others);
      return { id: w.id, num: w.num, x: at.x, y: at.y };
    });
  return { wires: laid, labels, screws };
}

export function renderWiring(v: WiringView): { svg: string; width: number; height: number } {
  const { spec, sim } = v;
  const terms = absTerms(spec);
  const look = new Map(v.wires.map((w) => [w.id, sim.wireLook(w)]));
  const layout = wiringLayout(spec, v.wires);

  const wires: string[] = [];
  const handles: string[] = [];
  const atTerm = new Map<string, { id: string; end: 'a' | 'b' }[]>();
  for (const w of v.wires) {
    if (w.locked) continue;
    for (const end of ['a', 'b'] as const) {
      const list = atTerm.get(w[end]) ?? [];
      list.push({ id: w.id, end });
      atTerm.set(w[end], list);
    }
  }

  for (const w of layout.wires) {
    const cls = ['wire', look.get(w.id) === 'live' ? 'live' : '', look.get(w.id) === 'short' ? 'short' : '', v.wires.find((x) => x.id === w.id)?.locked ? 'locked' : '', v.selected === w.id ? 'picked' : '', v.flash === w.id ? 'flash' : '']
      .filter(Boolean)
      .join(' ');
    wires.push(`<path d="${dOf(w.pts)}" class="wirehit" data-wire="${w.id}"/>`);
    wires.push(`<path d="${dOf(w.pts)}" class="${cls}" data-wire="${w.id}"/>`);
  }
  for (const lab of layout.labels) {
    const on = look.get(lab.id) === 'live';
    wires.push(`<text x="${f(lab.x)}" y="${f(lab.y)}" class="wn${on ? ' live' : ''}" text-anchor="middle">${esc(lab.num)}</text>`);
  }
  for (const w of v.wires) {
    if (w.locked) continue;
    for (const end of ['a', 'b'] as const) {
      const t = terms.get(w[end]);
      if (!t) continue;
      const mates = atTerm.get(w[end]) ?? [];
      const i = mates.findIndex((m) => m.id === w.id && m.end === end);
      const p = stub(t, STUB + 2);
      // Several ends on one screw: fan them along the device edge so each circle can be grabbed.
      const spread = (i - (mates.length - 1) / 2) * 16;
      if (t.side === 'e' || t.side === 'w') p.y += spread;
      else p.x += spread;
      handles.push(
        `<circle class="wend" data-wend="${w.id}" data-end="${end}" cx="${f(p.x)}" cy="${f(p.y)}" r="7"><title>Wire ${esc(w.num)} end. Drag onto a terminal.</title></circle>`,
      );
    }
  }

  const devs = spec.devices.map((d) => deviceSVG(d, sim)).join('');
  const screws = [...terms.values()]
    .map((t) => {
      // Side-screw names sit inside the device. Bottom T labels sit beside the lead, not on it.
      const anchor = t.side === 'e' || t.side === 's' ? 'end' : t.side === 'w' ? 'start' : 'middle';
      const lx = t.side === 'e' ? t.x - 9 : t.side === 'w' ? t.x + 9 : t.side === 's' ? t.x - 8 : t.x;
      const ly = t.side === 'n' ? t.y - 11 : t.side === 's' ? t.y + 4 : t.y + 4;
      const lab = t.label ? `<text x="${f(lx)}" y="${f(ly)}" class="termlab" text-anchor="${anchor}">${esc(t.label)}</text>` : '';
      return (
        `<g class="screwg" data-term="${t.id}">` +
        `<circle class="termhit" cx="${f(t.x)}" cy="${f(t.y)}" r="12"/>` +
        `<circle class="screw" cx="${f(t.x)}" cy="${f(t.y)}" r="5"/>` +
        lab +
        `<title>${esc(t.name)}</title></g>`
      );
    })
    .join('');

  const { w: width, h: height } = spec.board;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="print wiring" role="img" aria-label="Wiring diagram">` +
    devs +
    wires.join('') +
    screws +
    handles.join('') +
    `<path id="wire-rubber" class="wire rubber"/>` +
    `</svg>`;
  return { svg, width, height };
}

function deviceSVG(d: DevGeom, sim: WiringSim): string {
  const title = `<text x="${f(d.w / 2)}" y="16" class="devtitle" text-anchor="middle">${esc(d.name)}</text>`;
  const sub = d.sub ? `<text x="${f(d.w / 2)}" y="30" class="devsub" text-anchor="middle">${esc(d.sub)}</text>` : '';
  const local = new Map(d.terms.map((t) => [t.id, t]));
  let glyphs = '';
  if (d.kind === 'starter') glyphs = starterLegend(d, sim);
  else if (d.kind === 'motor') glyphs = motorLegend(d);
  else if (d.kind === 'source') glyphs = `<text x="${f(d.w / 2)}" y="${f(d.h - 14)}" class="devsub" text-anchor="middle">not the motor line</text>`;
  else glyphs = d.elements.map((e) => glyph(d, e, local, sim)).join('');
  return `<g class="dev" transform="translate(${f(d.x)} ${f(d.y)})"><rect class="devbox" width="${f(d.w)}" height="${f(d.h)}" rx="6"/>${title}${sub}${glyphs}</g>`;
}

/** Contact symbol origin. The glyph is centered on this x; its tag starts 32 px to the right. */
const SYM_X = 58;

function elementCenterY(d: DevGeom, e: WElement): number {
  const ta = d.terms.find((t) => t.id === e.a);
  const tb = d.terms.find((t) => t.id === e.b);
  if (!ta || !tb) return 52;
  return (ta.y + tb.y) / 2;
}

function contactTag(d: DevGeom, e: WElement): string {
  const c = e.contact;
  if (!c) return '';
  if (c.type === 'ol') return `OL ${c.form === 'NC' ? '95-96' : '97-98'}`;
  if (c.type !== 'aux') return '';
  const ta = d.terms.find((t) => t.id === e.a);
  const tb = d.terms.find((t) => t.id === e.b);
  return `${c.coil} ${ta && tb ? pairTag(ta, tb, c.form === 'NO' ? '13-14' : '21-22') : ''}`;
}

export interface TextBox {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

function textBox(x: number, baseline: number, text: string, anchor: 'start' | 'middle' | 'end', charW: number): TextBox {
  const w = Math.max(6, text.length * charW);
  const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { x: left, y: baseline - 9, w, h: 12, text };
}

/** Where a screw's printed name sits. Shared by the SVG and the overlap test. */
export function screwLabelBoxes(devices: DevGeom[]): TextBox[] {
  const boxes: TextBox[] = [];
  for (const d of devices) {
    for (const t of d.terms) {
      if (!t.label) continue;
      const ax = d.x + t.x;
      const ay = d.y + t.y;
      const anchor = t.side === 'e' || t.side === 's' ? 'end' : t.side === 'w' ? 'start' : 'middle';
      const lx = t.side === 'e' ? ax - 9 : t.side === 'w' ? ax + 9 : t.side === 's' ? ax - 8 : ax;
      const ly = t.side === 'n' ? ay - 11 : ay + 4;
      boxes.push(textBox(lx, ly, t.label, anchor, 6.6));
    }
  }
  return boxes;
}

export interface AuxMark {
  a: string;
  b: string;
  /** Vertical center, in device coordinates. */
  y: number;
}

/** Aux / OL symbol centers and the text drawn inside a starter. Positions do not depend on coil state. */
export function starterInterior(d: DevGeom): { aux: AuxMark[]; texts: TextBox[] } {
  const aux: AuxMark[] = [];
  const texts: TextBox[] = [];
  const coilEl = d.elements.find((e) => e.load && !String(e.load).startsWith('PL'));
  const coilY = coilEl ? elementCenterY(d, coilEl) : 52;
  if (coilEl?.load) texts.push(textBox(d.x + SYM_X, d.y + coilY + 4, String(coilEl.load), 'middle', 8));
  for (const e of d.elements) {
    if (e.contact?.type !== 'aux' && e.contact?.type !== 'ol') continue;
    const y = elementCenterY(d, e);
    aux.push({ a: e.a, b: e.b, y });
    const tag = contactTag(d, e);
    if (tag) texts.push(textBox(d.x + SYM_X + 32, d.y + y + 4, tag, 'start', 6.1));
  }
  const power = d.elements.find((e) => e.contact?.type === 'power');
  if (power?.contact?.type === 'power') {
    // The longer of the two notes, so both open and closed states stay clear of the labels.
    const note = `Poles closed (${power.contact.coil} on)`;
    texts.push(textBox(d.x + SYM_X + 24, d.y + coilY + 4, note, 'start', 6.1));
  }
  return { aux, texts };
}

/** Coil between A1 and A2; each auxiliary and the overload beside their own screws. */
function starterLegend(d: DevGeom, sim: WiringSim): string {
  const parts: string[] = [];
  const coilEl = d.elements.find((e) => e.load && !String(e.load).startsWith('PL'));
  if (coilEl?.load) {
    const y = elementCenterY(d, coilEl);
    const on = sim.outputs[coilEl.load];
    parts.push(
      `<g transform="translate(${SYM_X} ${f(y)})"><circle r="12" class="coilfill${on ? ' on' : ''}"/><text y="4" class="coiltag" text-anchor="middle">${esc(String(coilEl.load))}</text></g>`,
    );
  }
  for (const e of d.elements) {
    if (e.contact?.type !== 'aux' && e.contact?.type !== 'ol') continue;
    const c = e.contact;
    const y = elementCenterY(d, e);
    const closed = contactIsClosed(c, sim.inputs, sim.coils);
    const form = c.type === 'ol' ? c.form : c.form;
    const tag = contactTag(d, e);
    parts.push(
      `<g transform="translate(${SYM_X} ${f(y)})" data-aux="${e.a}">${miniContact(form, closed)}<text x="32" y="4" class="devsub">${esc(tag)}</text></g>`,
    );
  }
  const power = d.elements.find((e) => e.contact?.type === 'power');
  if (power?.contact?.type === 'power' && coilEl) {
    const on = sim.outputs[power.contact.coil];
    const y = elementCenterY(d, coilEl);
    parts.push(
      `<text x="${SYM_X + 24}" y="${f(y + 4)}" class="devsub${on ? ' hot' : ''}">Poles ${on ? 'closed' : 'open'} (${esc(power.contact.coil)} ${on ? 'on' : 'off'})</text>`,
    );
  }
  return parts.join('');
}

function motorLegend(d: DevGeom): string {
  const cx = d.w / 2;
  const r = d.h > 100 ? 16 : 12;
  const cy = d.h > 100 ? d.h / 2 + 8 : d.h - r - 8;
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" class="coilfill"/><text x="${f(cx)}" y="${f(cy + 5)}" class="coiltag" text-anchor="middle">M</text>`;
}

function glyph(d: DevGeom, e: WElement, local: Map<string, TermGeom>, sim: WiringSim): string {
  const ta = local.get(e.a);
  const tb = local.get(e.b);
  if (!ta || !tb) return '';
  // Power poles are drawn as a row under the line screws, not as field wires.
  if (e.contact?.type === 'power') return pole(ta, e.contact.coil, sim);
  const closed = e.contact ? contactIsClosed(e.contact, sim.inputs, sim.coils) : false;
  const mid = inward(ta, tb);
  if (e.load === 'PL1' || e.load === 'PL2' || e.load === 'PL3' || e.load === 'PL4') {
    const on = sim.outputs[e.load];
    const color = d.color ?? '#1f9d55';
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})" style="--lamp:${color}">` +
      `<circle r="16" class="lamp${on ? ' on' : ''}"/>` +
      `<path d="M-22 -8l-8 -8M22 -8l8 -8M-22 8l-8 8M22 8l8 8" class="rays${on ? ' on' : ''}"/>` +
      `<text y="4" class="coiltag" text-anchor="middle">${e.load === 'PL1' ? 'PL' : esc(e.load)}</text></g>`
    );
  }
  if (e.load) {
    const on = sim.outputs[e.load];
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})">` +
      `<circle r="18" class="coilfill${on ? ' on' : ''}"/>` +
      `<text y="5" class="coiltag" text-anchor="middle">${esc(e.load)}</text></g>`
    );
  }
  if (!e.contact) return '';
  if (e.contact.type === 'pb') {
    const label = PB_LABEL[e.contact.dev] ?? e.contact.dev;
    const pressed = !!sim.inputs.pb[e.contact.dev];
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})">` +
      miniContact(e.contact.form, closed) +
      `<path d="M-16 ${pressed ? -18 : -26}h32" class="plunger"/>` +
      `<path d="M0 ${pressed ? -18 : -26}v-10M-8 ${pressed ? -28 : -36}h16"/>` +
      `<text y="28" class="devsub" text-anchor="middle">${esc(label)} ${e.contact.form}</text></g>`
    );
  }
  if (e.contact.type === 'ss') {
    const run = sim.inputs.ss === 'RUN';
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})">` +
      miniContact('NO', closed) +
      `<text y="-24" class="devsub" text-anchor="middle">SS1 ${run ? 'RUN' : 'JOG'}</text>` +
      `<text y="28" class="devsub" text-anchor="middle">closed in RUN</text></g>`
    );
  }
  if (e.contact.type === 'ol') {
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})">` +
      miniContact(e.contact.form, closed) +
      `<text y="28" class="devsub" text-anchor="middle">OL ${e.contact.form === 'NC' ? '95-96' : '97-98'}</text></g>`
    );
  }
  if (e.contact.type === 'aux') {
    const tag = e.contact.form === 'NO' ? pairTag(ta, tb, '13-14') : pairTag(ta, tb, '21-22');
    return (
      `<g transform="translate(${f(mid.x)} ${f(mid.y)})">` +
      miniContact(e.contact.form, closed) +
      `<text y="28" class="devsub" text-anchor="middle">${esc(e.contact.coil)} ${tag}</text></g>`
    );
  }
  return '';
}

function pairTag(a: TermGeom, b: TermGeom, fallback: string): string {
  const labels = [a.label, b.label].sort();
  if (labels.join('-') === '13-14' || labels.join('-') === '23-24' || labels.join('-') === '21-22') return labels.join('-');
  return fallback;
}

/** Small contact at the origin, wire horizontal. */
function miniContact(form: 'NO' | 'NC', closed: boolean): string {
  const bar = closed ? `<path d="M-12 0H12"/>` : `<path d="M-12 -9H12"/>`;
  const slash = form === 'NC' ? `<path d="M-8 8L8 -10"/>` : '';
  return `<path d="M-26 0H-14M14 0H26M-14 -8V8M14 -8V8"/>${bar}${slash}`;
}

function pole(t: TermGeom, coil: string, sim: WiringSim): string {
  const on = !!sim.outputs[coil as 'M'];
  // A short contact drawn just inside the line screw.
  const y = t.side === 'n' ? t.y + 22 : t.y;
  const x = t.x;
  return (
    `<g transform="translate(${f(x)} ${f(y)})" class="${on ? 'pole on' : 'pole'}">` +
    `<path d="M0 -8V-3M0 3V8"/>` +
    (on ? `<path d="M0 -3V3"/>` : `<path d="M0 -3l6 -6"/>`) +
    `</g>`
  );
}

function inward(a: TermGeom, b: TermGeom): { x: number; y: number } {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (a.side !== b.side) return { x: mx, y: my };
  const d = 78;
  if (a.side === 's') return { x: mx, y: my - d };
  if (a.side === 'n') return { x: mx, y: my + d };
  if (a.side === 'e') return { x: mx - d, y: my };
  return { x: mx + d, y: my };
}
