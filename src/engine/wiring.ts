// Terminal / netlist model for connection (wiring) diagrams.
// DOM-free. A future "wire it yourself" level is a WiringSpec with mode 'build'
// and only the locked power wires in startWires — no control wires yet.
import { COIL_IDS, LIGHT_IDS, noCoils, noOutputs, type CoilState } from './circuit';
import { STEP_MS, type Action } from './sim';
import type { CoilId, Form, Inputs, OutputId, Outputs } from './types';
import { defaultInputs } from './circuit';

/** Same cap as the ladder settle in circuit.ts. */
const MAX_ITER = 20;

export type Side = 'n' | 's' | 'e' | 'w';

/**
 * A contact inside a device. `power` is a contactor pole: closed while its coil is in.
 * The other kinds match the ladder cards so the two sims agree on the same I/O.
 */
export type WContact =
  | { type: 'pb'; dev: string; form: Form }
  | { type: 'aux'; coil: CoilId; form: Form }
  | { type: 'ol'; id?: string; form: Form }
  | { type: 'ss'; pos: 'RUN' | 'JOG' }
  | { type: 'estop'; form: Form }
  | { type: 'hoa'; pos: 'HAND' | 'AUTO' }
  | { type: 'float'; form: Form }
  | { type: 'timed'; kind: 'NOTC' | 'NCTO' }
  | { type: 'power'; coil: CoilId };

/** Two terminals of one device. A load is a coil or lamp; a contact is everything else. */
export interface WElement {
  a: string;
  b: string;
  contact?: WContact;
  load?: OutputId;
}

export interface Wire {
  id: string;
  a: string;
  b: string;
  /** Ladder wire number ("1", "2"…) or "L2" for the unnumbered control return. Power wires use "line". */
  num: string;
  /** Power-circuit conductors the player does not move on a fix-the-wiring level. */
  locked?: boolean;
}

export interface WiringCircuit {
  /** Control-source terminal that is the ladder's L1 rail. */
  hot: string;
  /** Control-source terminal that is the ladder's L2 rail. */
  common: string;
  preset?: number;
  elements: WElement[];
  wires: Wire[];
}

export interface TermGeom {
  /** Full id, e.g. "M.A1". */
  id: string;
  label: string;
  /** Position inside the device box. */
  x: number;
  y: number;
  side: Side;
  /** Hover name, e.g. "M coil terminal A1". */
  name: string;
}

export type DevKind = 'source' | 'station' | 'starter' | 'ol' | 'lamp' | 'motor' | 'selector' | 'line';

export interface DevGeom {
  id: string;
  kind: DevKind;
  name: string;
  sub?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  terms: TermGeom[];
  elements: WElement[];
  /** Pilot-light lens color. */
  color?: string;
}

/** First unlocked wire whose two ends are not a reference wire. Null when the drawing matches. */
export function firstWrongWire(wires: Wire[], ref: Wire[]): string | null {
  const key = (w: Wire) => [w.a, w.b].sort().join('~');
  const bag = new Map<string, number>();
  for (const w of ref) bag.set(key(w), (bag.get(key(w)) ?? 0) + 1);
  for (const w of wires) {
    if (w.locked) continue;
    const k = key(w);
    const n = bag.get(k) ?? 0;
    if (!n) return w.id;
    bag.set(k, n - 1);
  }
  return null;
}

/** One end of one wire, moved onto `to`. */
export interface WireMove {
  id: string;
  end: 'a' | 'b';
  to: string;
}

/**
 * Everything a wiring level needs besides the ladder reference.
 * `mode: 'build'` (not used yet) starts from `startWires` with the control wires absent.
 */
export interface WiringSpec {
  mode: 'fix' | 'build';
  hot: string;
  common: string;
  board: { w: number; h: number };
  devices: DevGeom[];
  refWires: Wire[];
  startWires: Wire[];
  /** The repair this work order is written around. Behavior-equivalent landings also pass Verify. */
  fix: WireMove[];
  fixHint: string;
}

export function cloneWires(wires: Wire[]): Wire[] {
  return wires.map((w) => ({ ...w }));
}

export function applyMoves(wires: Wire[], moves: WireMove[]): Wire[] {
  const next = cloneWires(wires);
  for (const m of moves) {
    const w = next.find((x) => x.id === m.id);
    if (!w) throw new Error(`no wire ${m.id}`);
    if (w.locked) throw new Error(`wire ${m.id} is locked`);
    w[m.end] = m.to;
  }
  return next;
}

export function circuitOfWires(spec: Pick<WiringSpec, 'hot' | 'common' | 'devices'>, wires: Wire[], preset?: number): WiringCircuit {
  return {
    hot: spec.hot,
    common: spec.common,
    preset,
    elements: spec.devices.flatMap((d) => d.elements),
    wires,
  };
}

export function terminalsOf(spec: Pick<WiringSpec, 'devices'>): string[] {
  return spec.devices.flatMap((d) => d.terms.map((t) => t.id));
}

/** Plain words when a control conductor is landed on the motor power circuit. */
export const POWER_TERMINAL_TEXT = "Control wires don't land on the starter's motor power terminals.";

const POWER_LOCAL = new Set(['L1', 'L2', 'L3', 'T1', 'T2', 'T3']);

/** Starter line/load screws and motor T screws. Locked motor leads may use them; control wires may not. */
export function isPowerScrew(spec: Pick<WiringSpec, 'devices'>, termId: string): boolean {
  for (const d of spec.devices) {
    if (!d.terms.some((t) => t.id === termId)) continue;
    if (d.kind === 'motor') return true;
    if (d.kind === 'starter') {
      const local = termId.startsWith(`${d.id}.`) ? termId.slice(d.id.length + 1) : termId;
      return POWER_LOCAL.has(local);
    }
  }
  return false;
}

export function controlOnPowerScrew(spec: Pick<WiringSpec, 'devices'>, wires: Wire[]): boolean {
  return wires.some((w) => !w.locked && (isPowerScrew(spec, w.a) || isPowerScrew(spec, w.b)));
}

const isCoil = (o: OutputId): o is CoilId => (COIL_IDS as string[]).includes(o);
const isLamp = (o: OutputId) => (LIGHT_IDS as string[]).includes(o);

/** Closed metal? Keep this in step with `contactClosed` in circuit.ts. */
export function contactIsClosed(c: WContact, inp: Inputs, coils: CoilState): boolean {
  switch (c.type) {
    case 'pb': {
      const pressed = !!inp.pb[c.dev];
      return c.form === 'NO' ? pressed : !pressed;
    }
    case 'ol': {
      const tripped = !!inp.ol[c.id ?? 'OL'];
      return c.form === 'NC' ? !tripped : tripped;
    }
    case 'aux':
      return c.form === 'NO' ? coils[c.coil] : !coils[c.coil];
    case 'ss':
      return inp.ss === c.pos;
    case 'estop':
      return c.form === 'NC' ? inp.estop === 'released' : inp.estop === 'latched';
    case 'hoa':
      return inp.hoa === c.pos;
    case 'float':
      return c.form === 'NO' ? inp.level === 'HIGH' : inp.level === 'LOW';
    case 'timed': {
      const done = coils.TR && inp.timerDone;
      return c.kind === 'NOTC' ? done : !done;
    }
    case 'power':
      return coils[c.coil];
  }
}

class UF {
  private p = new Map<string, string>();
  add(x: string) {
    if (!this.p.has(x)) this.p.set(x, x);
  }
  find(x: string): string {
    this.add(x);
    let r = x;
    while (this.p.get(r) !== r) r = this.p.get(r)!;
    let c = x;
    while (c !== r) {
      const n = this.p.get(c)!;
      this.p.set(c, r);
      c = n;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.p.set(ra, rb);
  }
}

interface EvalOpt {
  /** Treat this coil's NO auxiliary contacts as open (seal-in test). */
  openAux?: CoilId;
}

interface Eval {
  shorted: boolean;
  coilsOn: CoilState;
  outputs: Outputs;
  root: Map<string, string>;
  hotRoot: string;
  commonRoot: string;
  /** Hot net actually reaches a coil or lamp that is on. */
  hotFeeds: boolean;
  comFeeds: boolean;
}

const coilKey = (c: CoilState) => COIL_IDS.map((k) => (c[k] ? '1' : '0')).join('');

const SEALABLE: CoilId[] = ['M', 'CR', 'F', 'R', 'M1', 'M2'];

/**
 * Nodes are sets of terminals tied by wires and by closed device internals.
 * A coil or lamp is energized only when one terminal sits on control L1 and the
 * other on control L2 through metal (wires and closed contacts) — not through
 * another load. Two loads in series therefore stay off. A metal path from L1 to
 * L2 with no load is a dead short: every load is forced off.
 * Coils update one at a time, in COIL_IDS order, the same sequential rule as the ladder.
 */
export class WiringSim {
  inputs: Inputs = defaultInputs();
  coils: CoilState = noCoils();
  outputs: Outputs = noOutputs();
  chatter = false;
  interlockViolation = false;
  shorted = false;
  elapsedMs = 0;

  /** The settled net itself has L1 tied to L2 (wire color). `shorted` also remembers a short seen mid-settle. */
  private bolted = false;
  private root = new Map<string, string>();
  private hotRoot = '';
  private commonRoot = '';
  private hotFeeds = false;
  private comFeeds = false;
  private readonly coilOrder: CoilId[];

  constructor(public circuit: WiringCircuit) {
    const present = new Set<CoilId>();
    for (const e of circuit.elements) if (e.load && isCoil(e.load)) present.add(e.load);
    this.coilOrder = COIL_IDS.filter((c) => present.has(c));
    this.refresh();
  }

  get presetMs(): number {
    return Math.round((this.circuit.preset ?? 5) * 1000);
  }

  refresh() {
    this.chatter = false;
    this.interlockViolation = false;
    this.shorted = false;
    this.settleOnce();
    if (!this.coils.TR) this.resetTimer();
  }

  /** 'live' current path, 'short' bolted fault, or idle. */
  wireLook(w: Wire): 'live' | 'short' | 'idle' {
    const r = this.root.get(w.a);
    if (!r) return 'idle';
    if (this.bolted && r === this.hotRoot) return 'short';
    if (!this.inputs.power) return 'idle';
    if (r === this.hotRoot && this.hotFeeds) return 'live';
    if (r === this.commonRoot && this.comFeeds) return 'live';
    return 'idle';
  }

  /** Coils held in only by their own NO auxiliary contact. */
  sealedList(): string[] {
    const out: string[] = [];
    for (const c of SEALABLE) {
      if (!this.coils[c]) continue;
      const ev = this.evaluate(this.coils, { openAux: c });
      if (!ev.shorted && !ev.coilsOn[c]) out.push(c);
    }
    return out;
  }

  private resetTimer() {
    this.elapsedMs = 0;
    if (this.inputs.timerDone) this.inputs = { ...this.inputs, timerDone: false };
  }

  advance(ms: number) {
    let chatter = false;
    let viol = false;
    let shorted = false;
    let left = ms;
    while (left > 0) {
      const dt = Math.min(STEP_MS, left);
      left -= dt;
      if (this.coils.TR && !this.inputs.timerDone) {
        this.elapsedMs += dt;
        if (this.elapsedMs >= this.presetMs) this.inputs = { ...this.inputs, timerDone: true };
      }
      this.refresh();
      chatter = chatter || this.chatter;
      viol = viol || this.interlockViolation;
      shorted = shorted || this.shorted;
    }
    this.chatter = chatter;
    this.interlockViolation = viol;
    this.shorted = shorted;
  }

  apply(a: Action) {
    switch (a.t) {
      case 'pb':
        this.inputs = { ...this.inputs, pb: { ...this.inputs.pb, [a.dev]: a.pressed } };
        break;
      case 'ol':
        this.inputs = { ...this.inputs, ol: { ...this.inputs.ol, [a.id ?? 'OL']: a.tripped } };
        break;
      case 'ss':
        this.inputs = { ...this.inputs, ss: a.pos };
        break;
      case 'estop':
        this.inputs = { ...this.inputs, estop: a.latched ? 'latched' : 'released' };
        break;
      case 'hoa':
        this.inputs = { ...this.inputs, hoa: a.pos };
        break;
      case 'level':
        this.inputs = { ...this.inputs, level: a.v };
        break;
      case 'power':
        this.inputs = { ...this.inputs, power: a.on };
        break;
      case 'wait':
        if (a.secs && a.secs > 0) {
          this.advance(Math.round(a.secs * 1000));
          return;
        }
        break;
    }
    this.refresh();
  }

  private evaluate(coils: CoilState, opt: EvalOpt = {}): Eval {
    const uf = new UF();
    const { hot, common, elements, wires } = this.circuit;
    uf.add(hot);
    uf.add(common);
    for (const w of wires) uf.union(w.a, w.b);
    for (const e of elements) {
      uf.add(e.a);
      uf.add(e.b);
      if (!e.contact) continue;
      if (opt.openAux && e.contact.type === 'aux' && e.contact.coil === opt.openAux && e.contact.form === 'NO') continue;
      // Power poles (L1-T1 and the others) are the motor circuit. They are not
      // control contacts, and a control wire must not be able to use them as one.
      if (e.contact.type === 'power') continue;
      if (contactIsClosed(e.contact, this.inputs, coils)) uf.union(e.a, e.b);
    }
    const hotRoot = uf.find(hot);
    const commonRoot = uf.find(common);
    const shorted = hotRoot === commonRoot;
    const coilsOn = noCoils();
    const outputs = noOutputs();
    const root = new Map<string, string>();
    const mark = (id: string) => {
      if (!root.has(id)) root.set(id, uf.find(id));
    };
    mark(hot);
    mark(common);
    for (const w of wires) {
      mark(w.a);
      mark(w.b);
    }
    for (const e of elements) {
      mark(e.a);
      mark(e.b);
    }
    let hotFeeds = false;
    let comFeeds = false;
    if (!shorted && this.inputs.power) {
      for (const e of elements) {
        if (!e.load) continue;
        const a = uf.find(e.a);
        const b = uf.find(e.b);
        const on = (a === hotRoot && b === commonRoot) || (b === hotRoot && a === commonRoot);
        if (!on) continue;
        if (isCoil(e.load)) coilsOn[e.load] = true;
        else if (isLamp(e.load)) outputs[e.load] = true;
        if (a === hotRoot || b === hotRoot) hotFeeds = true;
        if (a === commonRoot || b === commonRoot) comFeeds = true;
      }
    }
    for (const c of COIL_IDS) outputs[c] = coilsOn[c];
    return { shorted, coilsOn, outputs, root, hotRoot, commonRoot, hotFeeds, comFeeds };
  }

  private settleOnce() {
    let coils = { ...this.coils };
    const seen = new Set<string>();
    let chatter = false;
    let violation = !!(coils.F && coils.R);
    let shorted = false;
    let pass = 0;
    for (; pass < MAX_ITER; pass++) {
      const before = coilKey(coils);
      for (const c of this.coilOrder) {
        const ev = this.evaluate(coils);
        if (ev.shorted) shorted = true;
        const on = ev.shorted ? false : ev.coilsOn[c];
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
    const ev = this.evaluate(coils);
    if (ev.shorted) shorted = true;
    // A bolted short collapses control voltage, so no coil or lamp stays in.
    if (ev.shorted) {
      this.coils = noCoils();
      this.outputs = noOutputs();
    } else {
      // Coil outputs are the memory the sequential pass stopped on. Re-deriving them
      // would disagree during chatter (the next contact state already wants the opposite).
      this.coils = coils;
      this.outputs = ev.outputs;
      for (const c of COIL_IDS) this.outputs[c] = coils[c];
    }
    this.shorted = shorted;
    this.bolted = ev.shorted;
    this.chatter = chatter;
    this.interlockViolation = violation;
    this.root = ev.root;
    this.hotRoot = ev.hotRoot;
    this.commonRoot = ev.commonRoot;
    this.hotFeeds = !ev.shorted && ev.hotFeeds;
    this.comFeeds = !ev.shorted && ev.comFeeds;
  }
}
