import { card } from './cards';
import type { CardSpec, CoilId, Inputs, Node, Outputs, OutputId, Rung, SlotFill } from './types';

export interface Circuit {
  rungs: Rung[];
  /** slot id -> card spec key (or null = empty slot, which is an open circuit) */
  fill: SlotFill;
}

export type CoilState = Record<CoilId, boolean>;

export function defaultInputs(): Inputs {
  return { power: true, pb: {}, olTripped: false, ss: 'RUN' };
}

export function noCoils(): CoilState {
  return { M: false, CR: false };
}

/** Is a contact card closed given the current field-device and coil states? */
export function contactClosed(spec: CardSpec, inp: Inputs, coils: CoilState): boolean {
  const s = spec.src;
  switch (s.type) {
    case 'pb': {
      const pressed = !!inp.pb[s.dev];
      return s.form === 'NO' ? pressed : !pressed;
    }
    case 'ol':
      return s.form === 'NC' ? !inp.olTripped : inp.olTripped;
    case 'aux':
      return s.form === 'NO' ? coils[s.coil] : !coils[s.coil];
    case 'ss':
      return inp.ss === s.pos;
    default:
      return false; // loads are not contacts
  }
}

export interface Ctx {
  circuit: Circuit;
  inp: Inputs;
  coils: CoilState;
}

export function slotClosed(slot: string, ctx: Ctx): boolean {
  const key = ctx.circuit.fill[slot];
  if (!key) return false; // empty slot = broken wire
  const spec = card(key);
  if (spec.role !== 'contact') return false;
  return contactClosed(spec, ctx.inp, ctx.coils);
}

/** Does this node, taken as a two-terminal element, pass current? */
export function nodeConducts(n: Node, ctx: Ctx): boolean {
  if ('slot' in n) return slotClosed(n.slot, ctx);
  return n.par.some((branch) => seriesConducts(branch, ctx));
}

export function seriesConducts(list: Node[], ctx: Ctx): boolean {
  return list.every((n) => nodeConducts(n, ctx));
}

/** A load slot only "conducts" if it holds a load card (an open coil winding would break the circuit). */
export function loadSpec(rung: Rung, circuit: Circuit): CardSpec | null {
  const key = circuit.fill[rung.load];
  if (!key) return null;
  const c = card(key);
  return c.role === 'load' ? c : null;
}

export function rungConducts(rung: Rung, ctx: Ctx): boolean {
  if (!ctx.inp.power) return false;
  if (!loadSpec(rung, ctx.circuit)) return false;
  return seriesConducts(rung.cond, ctx) && seriesConducts(rung.post, ctx);
}

export function outputOf(spec: CardSpec): OutputId {
  if (spec.src.type === 'coil') return spec.src.coil;
  if (spec.src.type === 'light') return spec.src.light;
  throw new Error('not a load');
}

function evalCoils(circuit: Circuit, inp: Inputs, coils: CoilState): CoilState {
  const next = noCoils();
  const ctx = { circuit, inp, coils };
  for (const r of circuit.rungs) {
    const spec = loadSpec(r, circuit);
    if (spec && spec.src.type === 'coil' && rungConducts(r, ctx)) next[spec.src.coil] = true;
  }
  return next;
}

const MAX_ITER = 20;

export interface Settled {
  coils: CoilState;
  outputs: Outputs;
  chatter: boolean;
  iterations: number;
}

export function outputsFor(circuit: Circuit, inp: Inputs, coils: CoilState): Outputs {
  const out: Outputs = { M: coils.M, CR: coils.CR, PL1: false, PL2: false };
  const ctx = { circuit, inp, coils };
  for (const r of circuit.rungs) {
    const spec = loadSpec(r, circuit);
    if (spec && spec.src.type === 'light' && rungConducts(r, ctx)) out[spec.src.light] = true;
  }
  return out;
}

/**
 * Relay settling: recompute coil states from contact states, update the contacts, repeat
 * until nothing changes. A state that repeats without being stable is relay chatter.
 */
export function settle(circuit: Circuit, inp: Inputs, start: CoilState): Settled {
  let coils = { ...start };
  const seen = new Set<string>();
  let chatter = false;
  let i = 0;
  for (; i < MAX_ITER; i++) {
    const next = evalCoils(circuit, inp, coils);
    if (next.M === coils.M && next.CR === coils.CR) break;
    const k = `${coils.M}${coils.CR}`;
    if (seen.has(k)) {
      chatter = true;
      break;
    }
    seen.add(k);
    coils = next;
  }
  if (i >= MAX_ITER) chatter = true;
  return { coils, outputs: outputsFor(circuit, inp, coils), chatter, iterations: i };
}
