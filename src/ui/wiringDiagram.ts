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

function stub(t: AbsTerm, len: number): { x: number; y: number } {
  if (t.side === 'n') return { x: t.x, y: t.y - len };
  if (t.side === 's') return { x: t.x, y: t.y + len };
  if (t.side === 'e') return { x: t.x + len, y: t.y };
  return { x: t.x - len, y: t.y };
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

/** Orthogonal route. Crossings are not connections; wires meet only at screws. */
function route(a: AbsTerm, b: AbsTerm, lane: number): { x: number; y: number }[] {
  const A = stub(a, 14);
  const B = stub(b, 14);
  const horiz = (s: Side) => s === 'e' || s === 'w';
  let pts: { x: number; y: number }[];
  if (horiz(a.side) && horiz(b.side)) {
    const x = (A.x + B.x) / 2 + lane;
    pts = [a, A, { x, y: A.y }, { x, y: B.y }, B, b];
  } else if (!horiz(a.side) && !horiz(b.side)) {
    if (Math.abs(a.x - b.x) < 8) pts = [a, b];
    else {
      const y = (A.y + B.y) / 2 + lane;
      pts = [a, A, { x: A.x, y }, { x: B.x, y }, B, b];
    }
  } else {
    pts = [a, A, { x: horiz(a.side) ? B.x : A.x, y: horiz(a.side) ? A.y : B.y }, B, b];
  }
  return simplify(pts.map((p) => ({ x: p.x, y: p.y })));
}

function dOf(pts: { x: number; y: number }[]): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('');
}

function labelAt(pts: { x: number; y: number }[]): { x: number; y: number; anchor: 'middle' | 'start' | 'end' } {
  let best = 0;
  let bi = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (len > best) {
      best = len;
      bi = i;
    }
  }
  const p = pts[bi];
  const q = pts[bi + 1];
  const horiz = Math.abs(q.y - p.y) < 0.5;
  return {
    x: (p.x + q.x) / 2,
    y: horiz ? (p.y + q.y) / 2 - 7 : (p.y + q.y) / 2,
    anchor: horiz ? 'middle' : 'start',
  };
}

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

export function renderWiring(v: WiringView): { svg: string; width: number; height: number } {
  const { spec, sim } = v;
  const terms = absTerms(spec);
  const look = new Map(v.wires.map((w) => [w.id, sim.wireLook(w)]));

  // Lane offsets so parallel runs in one gutter don't pile up.
  const groups = new Map<string, Wire[]>();
  for (const w of v.wires) {
    const a = terms.get(w.a);
    const b = terms.get(w.b);
    if (!a || !b) continue;
    const horiz = (s: Side) => s === 'e' || s === 'w';
    const key = horiz(a.side) && horiz(b.side) ? `h${Math.round((a.y + b.y) / 80)}` : `v${Math.round((a.x + b.x) / 80)}`;
    const list = groups.get(key) ?? [];
    list.push(w);
    groups.set(key, list);
  }
  const laneOf = new Map<string, number>();
  for (const list of groups.values()) {
    list.forEach((w, i) => laneOf.set(w.id, (i - (list.length - 1) / 2) * 10));
  }

  const wires: string[] = [];
  const handles: string[] = [];
  // Which wire ends share a screw, so the grab points fan out.
  const atTerm = new Map<string, { id: string; end: 'a' | 'b' }[]>();
  for (const w of v.wires) {
    if (w.locked) continue;
    for (const end of ['a', 'b'] as const) {
      const list = atTerm.get(w[end]) ?? [];
      list.push({ id: w.id, end });
      atTerm.set(w[end], list);
    }
  }

  const labelSpots: { x: number; y: number }[] = [];
  const nudge = (x: number, y: number) => {
    let xx = x;
    let yy = y;
    for (let n = 0; n < 8; n++) {
      if (!labelSpots.some((p) => Math.abs(p.x - xx) < 22 && Math.abs(p.y - yy) < 14)) break;
      xx += 18;
      yy -= 2;
    }
    labelSpots.push({ x: xx, y: yy });
    return { x: xx, y: yy };
  };

  v.wires.forEach((w) => {
    const a = terms.get(w.a);
    const b = terms.get(w.b);
    if (!a || !b) return;
    const pts = route(a, b, laneOf.get(w.id) ?? 0);
    const cls = ['wire', look.get(w.id) === 'live' ? 'live' : '', look.get(w.id) === 'short' ? 'short' : '', w.locked ? 'locked' : '', v.selected === w.id ? 'picked' : '', v.flash === w.id ? 'flash' : '']
      .filter(Boolean)
      .join(' ');
    wires.push(`<path d="${dOf(pts)}" class="wirehit" data-wire="${w.id}"/>`);
    wires.push(`<path d="${dOf(pts)}" class="${cls}" data-wire="${w.id}"/>`);
    if (w.num !== 'line') {
      const lab = labelAt(pts);
      const at = nudge(lab.x, lab.y);
      const on = look.get(w.id) === 'live';
      wires.push(
        `<text x="${f(at.x)}" y="${f(at.y)}" class="wn${on ? ' live' : ''}" text-anchor="${lab.anchor}">${esc(w.num)}</text>`,
      );
    }
    if (!w.locked) {
      for (const end of ['a', 'b'] as const) {
        const t = end === 'a' ? a : b;
        const mates = atTerm.get(w[end]) ?? [];
        const i = mates.findIndex((m) => m.id === w.id && m.end === end);
        const spread = (i - (mates.length - 1) / 2) * 12;
        const p = stub(t, 16);
        const x = t.side === 'n' || t.side === 's' ? p.x + spread : p.x;
        const y = t.side === 'e' || t.side === 'w' ? p.y + spread : p.y;
        handles.push(
          `<circle class="wend" data-wend="${w.id}" data-end="${end}" cx="${f(x)}" cy="${f(y)}" r="7"><title>Wire ${esc(w.num)} end. Drag onto a terminal.</title></circle>`,
        );
      }
    }
  });

  const devs = spec.devices.map((d) => deviceSVG(d, sim)).join('');
  const screws = [...terms.values()]
    .map((t) => {
      // Side-screw names sit inside the device so they don't cover the wire handles.
      const anchor = t.side === 'e' ? 'end' : t.side === 'w' ? 'start' : 'middle';
      const lx = t.side === 'e' ? t.x - 9 : t.side === 'w' ? t.x + 9 : t.x;
      const ly = t.side === 'n' ? t.y - 11 : t.side === 's' ? t.y + 15 : t.y + 4;
      return (
        `<g class="screwg" data-term="${t.id}">` +
        `<circle class="termhit" cx="${f(t.x)}" cy="${f(t.y)}" r="12"/>` +
        `<circle class="screw" cx="${f(t.x)}" cy="${f(t.y)}" r="5"/>` +
        `<text x="${f(lx)}" y="${f(ly)}" class="termlab" text-anchor="${anchor}">${esc(t.label)}</text>` +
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

/** Coil, auxiliaries, overload, and a note for the power poles — screws stay on the rim. */
function starterLegend(d: DevGeom, sim: WiringSim): string {
  const parts: string[] = [];
  let y = 52;
  for (const e of d.elements) {
    if (!e.load || String(e.load).startsWith('PL')) continue;
    const on = sim.outputs[e.load];
    parts.push(
      `<g transform="translate(72 ${y})"><circle r="15" class="coilfill${on ? ' on' : ''}"/><text y="5" class="coiltag" text-anchor="middle">${esc(String(e.load))}</text></g>`,
    );
    y += 40;
  }
  for (const e of d.elements) {
    if (e.contact?.type !== 'aux' && e.contact?.type !== 'ol') continue;
    const c = e.contact;
    const closed = contactIsClosed(c, sim.inputs, sim.coils);
    const form = c.type === 'ol' ? c.form : c.form;
    const ta = d.terms.find((t) => t.id === e.a);
    const tb = d.terms.find((t) => t.id === e.b);
    const tag =
      c.type === 'ol'
        ? `OL ${c.form === 'NC' ? '95-96' : '97-98'}`
        : `${c.coil} ${ta && tb ? pairTag(ta, tb, c.form === 'NO' ? '13-14' : '21-22') : ''}`;
    parts.push(
      `<g transform="translate(28 ${y})">${miniContact(form, closed)}<text x="34" y="4" class="devsub">${esc(tag)}</text></g>`,
    );
    y += 32;
  }
  const coil = d.elements.find((e) => e.contact?.type === 'power');
  if (coil?.contact?.type === 'power') {
    const on = sim.outputs[coil.contact.coil];
    parts.push(
      `<text x="14" y="${f(d.h - 16)}" class="devsub${on ? ' hot' : ''}">Poles ${on ? 'closed' : 'open'} with ${esc(coil.contact.coil)}</text>`,
    );
  }
  return parts.join('');
}

function motorLegend(d: DevGeom): string {
  const cx = d.w / 2;
  const cy = d.h / 2 + 6;
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="16" class="coilfill"/><text x="${f(cx)}" y="${f(cy + 5)}" class="coiltag" text-anchor="middle">M</text>`;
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
