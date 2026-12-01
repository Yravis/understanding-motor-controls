import { card } from './cards';
import type { CardSpec, CoilId, Inputs, LightId, Node, Outputs, OutputId, Rung, SlotFill } from './types';

export interface Circuit {
  /** plain rungs, top to bottom (groups are flattened by flattenRungs) */
  rungs: Rung[];
  /** on-delay timer preset in seconds (default 5) */
  preset?: number;
  /** slot id -> card spec key (or null = empty slot, which is an open circuit) */
  fill: SlotFill;
}

export type CoilState = Record<CoilId, boolean>;

export function defaultInputs(): Inputs {
  return { power: true, pb: {}, ol: {}, ss: 'RUN', estop: 'released', hoa: 'OFF', level: 'LOW', timerDone: false };
}

export const COIL_IDS: CoilId[] = ['M', 'CR', 'F', 'R', 'M1', 'M2', 'TR'];
export const LIGHT_IDS: LightId[] = ['PL1', 'PL2', 'PL3', 'PL4'];
export const OUTPUT_IDS: OutputId[] = [...COIL_IDS, ...LIGHT_IDS];

export function noCoils(): CoilState {
  return { M: false, CR: false, F: false, R: false, M1: false, M2: false, TR: false };
}

export function noOutputs(): Outputs {
  return Object.fromEntries(OUTPUT_IDS.map((o) => [o, false])) as Outputs;
}

/** Timed contacts have changed state only while TR is energized and has timed out. */
export const timedOut = (inp: Inputs, coils: CoilState) => coils.TR && inp.timerDone;

/** Is a contact card closed given the current field-device and coil states? */
export function contactClosed(spec: CardSpec, inp: Inputs, coils: CoilState): boolean {
  const s = spec.src;
  switch (s.type) {
    case 'pb': {
      const pressed = !!inp.pb[s.dev];
      return s.form === 'NO' ? pressed : !pressed;
    }
    case 'ol': {
      const tripped = !!inp.ol[s.id ?? 'OL'];
      return s.form === 'NC' ? !tripped : tripped;
    }
    case 'aux':
      return s.form === 'NO' ? coils[s.coil] : !coils[s.coil];
    case 'ss':
      return inp.ss === s.pos;
    case 'estop':
      return s.form === 'NC' ? inp.estop === 'released' : inp.estop === 'latched';
    case 'hoa':
      return inp.hoa === s.pos;
    case 'float':
      return s.form === 'NO' ? inp.level === 'HIGH' : inp.level === 'LOW';
    case 'timed':
      return s.kind === 'NOTC' ? timedOut(inp, coils) : !timedOut(inp, coils);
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

const MAX_ITER = 20;

export interface Settled {
  coils: CoilState;
  outputs: Outputs;
  chatter: boolean;
  /** F and R were both energized at some moment while settling (line-to-line short on a reversing starter) */
  interlockViolation: boolean;
  iterations: number;
}

export function outputsFor(circuit: Circuit, inp: Inputs, coils: CoilState): Outputs {
  const out = noOutputs();
  for (const c of COIL_IDS) out[c] = coils[c];
  const ctx = { circuit, inp, coils };
  for (const r of circuit.rungs) {
    const spec = loadSpec(r, circuit);
    if (spec && spec.src.type === 'light' && rungConducts(r, ctx)) out[spec.src.light] = true;
  }
  return out;
}

const coilKey = (c: CoilState) => COIL_IDS.map((k) => (c[k] ? '1' : '0')).join('');

/**
 * Sequential relay settling: walk the rungs top to bottom and update each coil immediately (a
 * deterministic stand-in for relays racing each other), repeating passes until a full pass
 * changes nothing. A state that comes round again without being stable is relay chatter.
 * If F and R are ever both energized, that is flagged as an interlock violation.
 */
export function settle(circuit: Circuit, inp: Inputs, start: CoilState): Settled {
  let coils = { ...start };
  const seen = new Set<string>();
  let chatter = false;
  let violation = coils.F && coils.R;
  let pass = 0;
  for (; pass < MAX_ITER; pass++) {
    const before = coilKey(coils);
    for (const r of circuit.rungs) {
      const spec = loadSpec(r, circuit);
      if (!spec || spec.src.type !== 'coil') continue;
      const c = spec.src.coil;
      const ctx = { circuit, inp, coils };
      // a coil is energized if any rung that drives it conducts
      let on = false;
      for (const r2 of circuit.rungs) {
        const s2 = loadSpec(r2, circuit);
        if (s2 && s2.src.type === 'coil' && s2.src.coil === c && rungConducts(r2, ctx)) {
          on = true;
          break;
        }
      }
      if (on !== coils[c]) {
        coils = { ...coils, [c]: on };
        if (coils.F && coils.R) violation = true;
      }
    }
    const after = coilKey(coils);
    if (after === before) break;
    seen.add(before);
    if (seen.has(after)) {
      chatter = true;
      break;
    }
  }
  if (pass >= MAX_ITER) chatter = true;
  return { coils, outputs: outputsFor(circuit, inp, coils), chatter, interlockViolation: violation, iterations: pass };
}

/** The original simultaneous-update settling, kept so tests can prove the sequential rule agrees on WO1-WO10. */
export function settleSimultaneous(circuit: Circuit, inp: Inputs, start: CoilState): { coils: CoilState; chatter: boolean } {
  let coils = { ...start };
  const seen = new Set<string>();
  let chatter = false;
  let i = 0;
  for (; i < MAX_ITER; i++) {
    const next = noCoils();
    const ctx = { circuit, inp, coils };
    for (const r of circuit.rungs) {
      const spec = loadSpec(r, circuit);
      if (spec && spec.src.type === 'coil' && rungConducts(r, ctx)) next[spec.src.coil] = true;
    }
    const kn = coilKey(next);
    const kc = coilKey(coils);
    if (kn === kc) break;
    if (seen.has(kc)) {
      chatter = true;
      break;
    }
    seen.add(kc);
    coils = next;
  }
  if (i >= MAX_ITER) chatter = true;
  return { coils, chatter };
}
