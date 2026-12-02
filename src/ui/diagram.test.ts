import { describe, expect, it } from 'vitest';
import { Sim } from '../engine/sim';
import { circuitOf, parseAction, refFill, startFill } from '../engine/verify';
import { levelById } from '../levels/levels';
import { renderDiagram } from './diagram';

type Seg = { x1: number; y1: number; x2: number; y2: number };
function wires(id: number, fill: 'start' | 'ref', acts: string[] = []) {
  const l = levelById(id);
  const sm = new Sim(circuitOf(l, fill === 'start' ? startFill(l) : refFill(l)));
  acts.forEach((a) => sm.apply(parseAction(a)));
  const { svg } = renderDiagram({ level: l, circuit: sm.circuit, inp: sm.inputs, coils: sm.coils, outputs: sm.outputs, movable: new Set() });
  const get = (cls: string): Seg[] => {
    const m = svg.match(new RegExp(`<path d="([^"]*)" class="${cls}"/>`));
    if (!m) return [];
    return [...m[1].matchAll(/M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)/g)].map((x) => ({ x1: +x[1], y1: +x[2], x2: +x[3], y2: +x[4] }));
  };
  return { sm, live: get('w live'), dim: get('w') };
}
const horiz = (s: Seg[]) => s.filter((g) => g.y1 === g.y2);

describe('group wire highlighting', () => {
  it('faulted WO22: M2 path live, M1 rung return to L2 not live, left bus through ES1 live', () => {
    const { sm, live, dim } = wires(22, 'start');
    expect(sm.outputs.M1).toBe(false);
    expect(sm.outputs.M2).toBe(true);
    const all = [...live, ...dim];
    const xR = Math.max(...all.map((g) => g.x2));
    const ends = (s: Seg[]) => horiz(s).filter((g) => g.x2 === xR).map((g) => g.y1);
    const top = Math.min(...all.map((g) => g.y1));
    const m2Row = Math.max(...ends(live).filter((y) => y < Math.max(...all.map((g) => g.y1)) - 200));
    expect(ends(live)).toContain(m2Row);
    expect(ends(dim)).toContain(top); // M1 rung return after OL1 is dead
    expect(ends(live)).not.toContain(top);
    // the left bus through the E-stop feeds M2, so it stays live
    expect(horiz(live).some((g) => g.y1 === top && g.x1 < 100)).toBe(true);
    // no live right-hand vertical in a group without a shared return
    expect(live.filter((g) => g.x1 === g.x2 && g.x1 > xR - 100).length).toBe(0);
  });

  it('WO14 with only R running: R path and the shared OL are live; F return into the junction is not', () => {
    const { sm, live, dim } = wires(14, 'ref', ['press PB6']);
    expect(sm.outputs.R).toBe(true);
    expect(sm.outputs.F).toBe(false);
    const all = [...live, ...dim];
    const top = Math.min(...all.map((g) => g.y1));
    const xR = Math.max(...all.map((g) => g.x2));
    // common return node = x of the right-most live vertical
    const j2 = Math.max(...live.filter((g) => g.x1 === g.x2).map((g) => g.x1));
    const intoJ2 = (g: Seg) => g.y1 === top && g.y2 === top && g.x2 === j2;
    expect(dim.some(intoJ2)).toBe(true);
    expect(live.some(intoJ2)).toBe(false);
    // shared post (OL) wires on the top row: live out to L2
    expect(live.some((g) => g.y1 === top && g.y2 === top && g.x1 === j2)).toBe(true);
    expect(live.some((g) => g.y1 === top && g.y2 === top && g.x2 === xR)).toBe(true);
    // the R rung's own return into the node is live
    expect(live.some((g) => g.y1 === g.y2 && g.y1 > top && g.x2 === j2)).toBe(true);
  });
});
