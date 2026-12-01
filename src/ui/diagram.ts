import { card } from '../engine/cards';
import { contactClosed, type Circuit } from '../engine/circuit';
import type { Inputs, Node, Rung } from '../engine/types';
import type { LevelDef } from '../levels/types';
import { CELL_W, symbolSVG } from './symbols';
import type { CoilState } from '../engine/circuit';

const GAP = 40; // wire length between elements
const PADIN = 20; // wire inside a parallel group before/after the branch contents
const ROWH = 116; // vertical pitch per row
const LM = 66; // left rail x
const TOP = 46; // room for rail labels
const RUNG_GAP = 4;
const HIT_TOP = -48;
const HIT_H = 112;

export interface RenderOpts {
  level: LevelDef;
  circuit: Circuit;
  inp: Inputs;
  coils: CoilState;
  outputs: Record<string, boolean>;
  /** slot id -> is the card in it movable (placed by player) */
  movable: Set<string>;
  flashSlot?: string | null;
  selectedSlot?: string | null;
}

export interface Rendered {
  svg: string;
  width: number;
  height: number;
}

// ----- geometry -----
function nodeW(n: Node): number {
  if ('slot' in n) return CELL_W;
  return 2 * PADIN + Math.max(...n.par.map(seriesW));
}
function seriesW(list: Node[]): number {
  return list.reduce((a, n) => a + nodeW(n), 0) + GAP * (list.length - 1);
}
function nodeRows(n: Node): number {
  if ('slot' in n) return 1;
  return n.par.reduce((a, b) => a + seriesRows(b), 0);
}
function seriesRows(list: Node[]): number {
  return Math.max(...list.map(nodeRows));
}
const f = (n: number) => +n.toFixed(1);

export function renderDiagram(o: RenderOpts): Rendered {

  const closedNode = (n: Node): boolean => {
    if ('slot' in n) {
      const key = o.circuit.fill[n.slot];
      if (!key) return false;
      const spec = card(key);
      return spec.role === 'load' ? true : contactClosed(spec, o.inp, o.coils);
    }
    return n.par.some((b) => b.every(closedNode));
  };

  const rungItems = (r: Rung): Node[] => [...r.cond, { slot: r.load }, ...r.post];
  const widths = o.level.rungs.map((r) => GAP + seriesW(rungItems(r)) + GAP);
  const chainW = Math.max(...widths);
  const xR = LM + chainW;
  const totalW = xR + 30;

  const dim: string[] = [];
  const lit: string[] = [];
  const back: string[] = [];
  const front: string[] = [];
  const text: string[] = [];
  const dots: string[] = [];

  let nextNum = 2;
  const line = (x1: number, y1: number, x2: number, y2: number, on: boolean) =>
    (on ? lit : dim).push(`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`);
  const num = (x: number, y: number, n: number | string, on: boolean) =>
    text.push(`<text x="${f(x)}" y="${f(y - 6)}" class="wn${on ? ' live' : ''}" text-anchor="middle">${n}</text>`);
  const dot = (x: number, y: number, on: boolean) =>
    dots.push(`<circle cx="${f(x)}" cy="${f(y)}" r="3" class="jd${on ? ' live' : ''}"/>`);

  function slotSVG(id: string, x: number, y: number, on: boolean) {
    const key = o.circuit.fill[id];
    const def = o.level.slots.find((s) => s.id === id)!;
    const mov = o.movable.has(id);
    const cls = ['slot', mov ? 'movable' : '', def.locked ? 'locked' : '', o.flashSlot === id ? 'flash' : '', o.selectedSlot === id ? 'picked' : '']
      .filter(Boolean)
      .join(' ');
    let inner: string;
    if (!key) {
      inner =
        `<path d="M0 0H8M82 0H90" class="${on ? 'live' : ''}"/>` +
        `<rect x="8" y="-28" width="74" height="56" rx="4" class="emptybox"/>` +
        `<text x="45" y="9" class="qmark" text-anchor="middle">?</text>` +
        `<text x="45" y="40" class="desc empty" text-anchor="middle">${def.role === 'load' ? 'LOAD' : 'CONTACT'}</text>`;
    } else {
      const spec = card(key);
      const out = spec.src.type === 'coil' ? o.outputs[spec.src.coil] : spec.src.type === 'light' ? o.outputs[spec.src.light] : false;
      const ssClosed = spec.src.type === 'ss' ? contactClosed(spec, o.inp, o.coils) : undefined;
      inner =
        (mov ? `<rect x="0" y="-46" width="${CELL_W}" height="110" rx="6" class="cardbg"/>` : '') +
        symbolSVG(spec, { lit: on, energized: out, ssClosed });
    }
    front.push(
      `<g class="${cls}" data-slot="${id}" transform="translate(${f(x)} ${f(y)})">` +
        `<rect x="-2" y="${HIT_TOP}" width="${CELL_W + 4}" height="${HIT_H}" rx="6" class="hit"/>` +
        inner +
        `</g>`,
    );
  }

  /**
   * Lay out a series list starting at x (left edge of first element), row-center y.
   * `nums[i]` = wire number on the wire entering element i (undefined = unnumbered).
   * leftIn: left end is connected back to L1; rightOut: right end is connected on to L2.
   * Returns x of the right edge.
   */
  function series(list: Node[], x: number, y: number, leftIn: boolean, rightOut: boolean, nums: (number | undefined)[]): number {
    const closed = list.map(closedNode);
    const all = closed.every(Boolean);
    const segOn = leftIn && rightOut && all;
    let cx = x;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const w = nodeW(n);
      const before = closed.slice(0, i).every(Boolean);
      const after = closed.slice(i + 1).every(Boolean);
      if ('slot' in n) {
        slotSVG(n.slot, cx, y, segOn);
      } else {
        par(n, cx, y, leftIn && before, rightOut && after);
      }
      cx += w;
      if (i < list.length - 1) {
        line(cx, y, cx + GAP, y, segOn);
        const label = nums[i + 1];
        if (label !== undefined) num(cx + GAP / 2, y, label, segOn);
        cx += GAP;
      }
    }
    return cx;
  }

  function par(n: { par: Node[][] }, x: number, y: number, leftIn: boolean, rightOut: boolean) {
    const W = nodeW(n);
    const xr = x + W;
    // main-line junction dots
    let rowOffset = 0;
    const branchYs: number[] = [];
    const branchOn: boolean[] = [];
    const internalNums: (number | undefined)[][] = [];
    for (const b of n.par) {
      branchYs.push(y + rowOffset * ROWH);
      rowOffset += seriesRows(b);
      internalNums.push([undefined, ...b.slice(1).map(() => nextNum++)]);
    }
    n.par.forEach((b, bi) => {
      const by = branchYs[bi];
      const on = leftIn && rightOut && b.every(closedNode);
      branchOn.push(on);
      const bw = seriesW(b);
      // wire from left bar into the branch and from branch to right bar
      line(x, by, x + PADIN, by, on);
      series(b, x + PADIN, by, leftIn, rightOut, internalNums[bi]);
      line(x + PADIN + bw, by, xr, by, on);
      if (bi > 0) {
        line(x, y, x, by, on);
        line(xr, y, xr, by, on);
        dot(x, by, on);
        dot(xr, by, on);
      }
    });
    if (n.par.length > 1) {
      dot(x, y, branchOn.some(Boolean));
      dot(xr, y, branchOn.some(Boolean));
    }
  }

  // ----- rungs -----
  let y0 = TOP;
  const rungInfo: { y: number; h: number }[] = [];
  o.level.rungs.forEach((r, ri) => {
    const items = rungItems(r);
    const rows = seriesRows(items);
    const h = rows * ROWH;
    const cy = y0 + 52; // row-center (leave room for the tag above)
    const w = seriesW(items);
    const xStart = xR - GAP - w;
    const closedAll = items.every(closedNode);
    const on = o.inp.power && closedAll;
    // main-chain wire numbers: first = 1 (L1 node), then one per gap between top-level elements
    const nums: (number | undefined)[] = [1];
    for (let i = 1; i < items.length; i++) nums.push(nextNum++);
    // wire from left rail to first element (carries wire number 1)
    line(LM, cy, xStart, cy, on);
    num(xStart - GAP / 2, cy, 1, on);
    dot(LM, cy, on);
    series(items, xStart, cy, o.inp.power, true, nums);
    line(xStart + w, cy, xR, cy, on);
    dot(xR, cy, on);
    // rung number
    text.push(`<text x="${LM - 50}" y="${f(cy + 4)}" class="rungno" text-anchor="middle">${ri + 1}</text>`);
    rungInfo.push({ y: y0, h });
    y0 += h + RUNG_GAP;
  });

  const height = y0 + 18;
  // rails
  const railOn = o.inp.power;
  const rails =
    `<path d="M${LM} 30V${f(height - 14)}" class="rail${railOn ? '' : ' dead'}"/>` +
    `<path d="M${xR} 30V${f(height - 14)}" class="rail${railOn ? '' : ' dead'}"/>` +
    `<text x="${LM}" y="20" class="raillabel" text-anchor="middle">L1</text>` +
    `<text x="${xR}" y="20" class="raillabel" text-anchor="middle">L2</text>`;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(totalW)} ${f(height)}" class="print" role="img" aria-label="Elementary diagram">` +
    rails +
    back.join('') +
    `<path d="${dim.join('')}" class="w"/>` +
    `<path d="${lit.join('')}" class="w live"/>` +
    dots.join('') +
    front.join('') +
    text.join('') +
    `</svg>`;
  return { svg, width: totalW, height };
}
