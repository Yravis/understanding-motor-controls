import type { LevelDef, Step, TestDef } from '../levels/types';
import { CARDS, OUTPUT_LABEL, PB_LABEL, specKey } from './cards';
import { OUTPUT_IDS, type Circuit } from './circuit';
import { mulberry32 } from './rng';
import { SHORT_TEXT, Sim, type Action } from './sim';
import { flattenRungs, type HoaPos, type OutputId, type Outputs, type SlotFill } from './types';

const OUTPUTS: OutputId[] = OUTPUT_IDS;
const isLight = (o: OutputId) => o.startsWith('PL');

export const VIOLATION_TEXT = 'F and R were both energized — on a reversing starter that is a phase-to-phase short.';

/** Re-export so wiring verify and tests share the one sentence. */
export { SHORT_TEXT };

/** Plain-words label per output for this level (lamp labels come from the level's own lamp cards). */
export type Labels = Record<string, string>;
export function labelsFor(level: LevelDef): Labels {
  const out: Labels = { ...OUTPUT_LABEL };
  for (const s of level.slots) {
    const c = CARDS[specKey(s.ref)];
    if (c.src.type === 'light') out[c.src.light] = `${c.tag} ${c.desc}`;
  }
  return out;
}

// ---------- building circuits from a level ----------
export function refFill(level: LevelDef): SlotFill {
  return Object.fromEntries(level.slots.map((s) => [s.id, s.ref]));
}

/** The starting (faulted) state: locked slots hold ref, planted slots hold the wrong card, others are empty. */
export function startFill(level: LevelDef): SlotFill {
  return Object.fromEntries(
    level.slots.map((s) => [s.id, s.locked ? s.ref : s.start ? specKey(s.start) : null]),
  );
}

export function circuitOf(level: LevelDef, fill: SlotFill): Circuit {
  return { rungs: flattenRungs(level.rungs), fill, preset: level.timerPreset };
}

// ---------- plain-words descriptions ----------
export function parseAction(a: string): Action {
  const [w, arg] = a.split(' ');
  switch (w) {
    case 'press':
      return { t: 'pb', dev: arg, pressed: true };
    case 'release':
      return { t: 'pb', dev: arg, pressed: false };
    case 'trip':
      return { t: 'ol', tripped: true, id: arg ?? 'OL' };
    case 'reset':
      return { t: 'ol', tripped: false, id: arg ?? 'OL' };
    case 'power':
      return { t: 'power', on: arg === 'on' };
    case 'ss':
      return { t: 'ss', pos: arg as 'RUN' | 'JOG' };
    case 'estop':
      return { t: 'estop', latched: arg === 'push' };
    case 'hoa':
      return { t: 'hoa', pos: arg as HoaPos };
    case 'level':
      return { t: 'level', v: arg as 'LOW' | 'HIGH' };
    default:
      return arg ? { t: 'wait', secs: Number(arg) } : { t: 'wait' };
  }
}

function phraseOne(a: Action): string {
  switch (a.t) {
    case 'pb':
      return `${a.pressed ? 'pressed' : 'released'} ${PB_LABEL[a.dev] ?? a.dev}`;
    case 'ol': {
      const id = a.id ?? 'OL';
      if (id === 'OL') return a.tripped ? 'tripped the overload' : 'reset the overload';
      return `${a.tripped ? 'tripped' : 'reset'} ${id}`;
    }
    case 'ss':
      return `turned SS1 to ${a.pos}`;
    case 'estop':
      return a.latched ? 'pushed the E-stop' : 'pulled the E-stop out';
    case 'hoa':
      return `turned HOA to ${a.pos}`;
    case 'level':
      return a.v === 'HIGH' ? 'tank level rose (float HIGH)' : 'tank level fell (float LOW)';
    case 'power':
      return a.on ? 'turned control power back on' : 'turned control power off';
    case 'wait':
      return a.secs ? `waited ${a.secs} s` : '';
  }
}

export function describeActions(actions: Action[]): string {
  const parts: string[] = [];
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (a.t === 'wait' && !a.secs) continue;
    const prev = actions[i - 1];
    if (a.t === 'pb' && !a.pressed && prev && prev.t === 'pb' && prev.pressed && prev.dev === a.dev) {
      parts[parts.length - 1] += ', released it';
      continue;
    }
    parts.push(phraseOne(a));
  }
  if (!parts.length) return 'Powered up with nothing pressed.';
  const text = parts.join(', then ').replace(/, then released it/g, ', released it');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

const stateWord = (o: OutputId, on: boolean) =>
  on ? (isLight(o) ? 'lit' : 'energized') : isLight(o) ? 'off' : 'de-energized';

// ---------- scripted tests ----------
export interface Failure {
  kind: 'empty' | 'test' | 'stress';
  title: string;
  /** plain-words description */
  text: string;
}

/** Ladder sim or wiring sim: enough to replay a test and compare behavior. */
export interface BehaviorProbe {
  outputs: Outputs;
  chatter: boolean;
  interlockViolation: boolean;
  shorted: boolean;
  apply(a: Action): void;
}

export function runProbe(make: () => BehaviorProbe, t: TestDef, labels: Labels = OUTPUT_LABEL): Failure | null {
  const sim = make();
  const done: Action[] = [];
  let prev = { ...sim.outputs };
  for (const step of t.steps) {
    const act = parseAction(step.a);
    done.push(act);
    sim.apply(act);
    const f = checkStep(sim, step, prev, done, t.name, labels);
    if (f) return f;
    prev = { ...sim.outputs };
  }
  return null;
}

export function runTest(circuit: Circuit, t: TestDef, labels: Labels = OUTPUT_LABEL): Failure | null {
  return runProbe(() => new Sim(circuit), t, labels);
}

function checkStep(
  sim: BehaviorProbe,
  step: Step,
  prev: Record<OutputId, boolean>,
  done: Action[],
  name: string,
  labels: Labels,
): Failure | null {
  const exp = step.expect;
  if (sim.shorted) return { kind: 'test', title: name, text: `${describeActions(done)} ${SHORT_TEXT}` };
  if (sim.interlockViolation) return { kind: 'test', title: name, text: `${describeActions(done)} ${VIOLATION_TEXT}` };
  if (!exp) return null;
  const lead = describeActions(done);
  if (sim.chatter && exp.chatter !== true) {
    return {
      kind: 'test',
      title: name,
      text: `${lead} The relay chattered: the coil pulls in, its own contact opens and drops it out, over and over (the circuit oscillates).`,
    };
  }
  if (exp.chatter === true && !sim.chatter) {
    return { kind: 'test', title: name, text: `${lead} Expected the starter to chatter, but the circuit was stable.` };
  }
  const keys = (Object.keys(exp) as (keyof typeof exp)[]).filter((k): k is OutputId => k !== 'chatter');
  for (const k of keys) {
    const want = exp[k] as boolean;
    const got = sim.outputs[k];
    if (want === got) continue;
    const label = labels[k];
    const expectedText =
      k === keys[0] && step.why && step.why.startsWith('to ')
        ? `Expected ${label} ${step.why}.`
        : `Expected ${label} to be ${stateWord(k, want)}.`;
    let gotText: string;
    if (step.a === 'wait') gotText = `${label} was ${stateWord(k, got)}.`;
    else if (want && !got) gotText = prev[k] ? `${label} dropped out.` : `${label} stayed off.`;
    else gotText = prev[k] ? `${label} stayed on.` : `${label} came on.`;
    return { kind: 'test', title: name, text: `${lead} ${expectedText} ${gotText}` };
  }
  return null;
}

// ---------- stress test (differential, seeded) ----------
export const STRESS_SEQS = 150;
export const STRESS_LEN = 20;
const STRESS_SEED = 1995;

// (the first controls keep their original order so older levels draw the same random sequences)
function controls(level: LevelDef): string[] {
  const d = level.devices;
  const c: string[] = d.pbs.map((p) => `pb:${p}`);
  for (const id of d.ols) c.push(`ol:${id}`);
  if (d.ss) c.push('ss');
  c.push('power');
  if (d.estop) c.push('estop');
  if (d.hoa) c.push('hoa');
  if (d.float) c.push('float');
  if (d.timer) c.push('wait1', 'wait6');
  return c;
}

const HOA_POS: HoaPos[] = ['HAND', 'OFF', 'AUTO'];

function genSequence(level: LevelDef, rnd: () => number, len: number): Action[] {
  const ctl = controls(level);
  const state: Record<string, boolean> = {};
  let hoa: HoaPos = 'OFF';
  const acts: Action[] = [];
  for (let i = 0; i < len; i++) {
    const c = ctl[Math.floor(rnd() * ctl.length)];
    if (c === 'wait1' || c === 'wait6') {
      acts.push({ t: 'wait', secs: c === 'wait1' ? 1 : 6 });
      continue;
    }
    if (c === 'hoa') {
      const others = HOA_POS.filter((p) => p !== hoa);
      hoa = others[Math.floor(rnd() * others.length)];
      acts.push({ t: 'hoa', pos: hoa });
      continue;
    }
    const cur = state[c] ?? (c === 'power');
    state[c] = !cur;
    const v = state[c];
    if (c.startsWith('ol:')) acts.push({ t: 'ol', tripped: v, id: c.slice(3) });
    else if (c === 'ss') acts.push({ t: 'ss', pos: v ? 'JOG' : 'RUN' });
    else if (c === 'power') acts.push({ t: 'power', on: v });
    else if (c === 'estop') acts.push({ t: 'estop', latched: v });
    else if (c === 'float') acts.push({ t: 'level', v: v ? 'HIGH' : 'LOW' });
    else acts.push({ t: 'pb', dev: c.slice(3), pressed: v });
  }
  return acts;
}

interface Mismatch {
  index: number;
  chatter: boolean;
  violation?: boolean;
  short?: boolean;
  out?: OutputId;
  want?: boolean;
  got?: boolean;
}

function firstMismatch(makePlayer: () => BehaviorProbe, makeRef: () => BehaviorProbe, seq: Action[]): Mismatch | null {
  const p = makePlayer();
  const r = makeRef();
  for (let i = 0; i < seq.length; i++) {
    p.apply(seq[i]);
    r.apply(seq[i]);
    if (p.shorted && !r.shorted) return { index: i, chatter: false, short: true };
    if (p.interlockViolation && !r.interlockViolation) return { index: i, chatter: false, violation: true };
    if (p.chatter) return { index: i, chatter: true };
    for (const o of OUTPUTS) {
      if (p.outputs[o] !== r.outputs[o]) return { index: i, chatter: false, out: o, want: r.outputs[o], got: p.outputs[o] };
    }
  }
  return null;
}

function shrink(makePlayer: () => BehaviorProbe, makeRef: () => BehaviorProbe, seq: Action[]): Action[] {
  let cur = seq.slice(0, (firstMismatch(makePlayer, makeRef, seq)?.index ?? seq.length - 1) + 1);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < cur.length; i++) {
      const trial = cur.slice(0, i).concat(cur.slice(i + 1));
      const m = firstMismatch(makePlayer, makeRef, trial);
      if (m) {
        cur = trial.slice(0, m.index + 1);
        changed = true;
        i--;
      }
    }
  }
  return cur;
}

/** Seeded stress test against any two sims that share this level's I/O devices. */
export function stressProbes(level: LevelDef, makePlayer: () => BehaviorProbe, makeRef: () => BehaviorProbe): Failure | null {
  const rnd = mulberry32(STRESS_SEED);
  for (let n = 0; n < STRESS_SEQS; n++) {
    const seq = genSequence(level, rnd, STRESS_LEN);
    if (!firstMismatch(makePlayer, makeRef, seq)) continue;
    const small = shrink(makePlayer, makeRef, seq);
    const m = firstMismatch(makePlayer, makeRef, small)!;
    const lead = describeActions(small);
    let text: string;
    const labels = labelsFor(level);
    if (m.short) {
      text = `${lead} ${SHORT_TEXT}`;
    } else if (m.violation) {
      text = `${lead} ${VIOLATION_TEXT}`;
    } else if (m.chatter) {
      text = `${lead} The relay chattered (the circuit oscillates) where the reference circuit is steady.`;
    } else {
      const label = labels[m.out!];
      text = `${lead} Expected ${label} to be ${stateWord(m.out!, m.want!)}. ${label} was ${stateWord(m.out!, m.got!)}.`;
    }
    return { kind: 'stress', title: 'Stress test', text };
  }
  return null;
}

export function stressTest(level: LevelDef, player: Circuit, ref: Circuit): Failure | null {
  return stressProbes(level, () => new Sim(player), () => new Sim(ref));
}

// ---------- full verify ----------
export interface VerifyResult {
  ok: boolean;
  passed: number;
  total: number;
  stressPassed: boolean;
  failure?: Failure;
}

export function verifyFill(level: LevelDef, fill: SlotFill): VerifyResult {
  const total = level.tests.length;
  const empties = level.slots.filter((s) => !fill[s.id]).length;
  if (empties) {
    return {
      ok: false,
      passed: 0,
      total,
      stressPassed: false,
      failure: {
        kind: 'empty',
        title: 'Empty slots',
        text: `${empties} slot${empties > 1 ? 's are' : ' is'} still empty. Fill every slot before you verify.`,
      },
    };
  }
  const player = circuitOf(level, fill);
  let passed = 0;
  for (const t of level.tests) {
    const f = runTest(player, t, labelsFor(level));
    if (f) return { ok: false, passed, total, stressPassed: false, failure: f };
    passed++;
  }
  const f = stressTest(level, player, circuitOf(level, refFill(level)));
  if (f) return { ok: false, passed, total, stressPassed: false, failure: f };
  return { ok: true, passed, total, stressPassed: true };
}

/** Same as verifyFill but without the empty-slot guard (empty = open circuit); used by tests. */
export function verifyRaw(level: LevelDef, fill: SlotFill): VerifyResult {
  const filled: SlotFill = { ...fill };
  const player = circuitOf(level, filled);
  let passed = 0;
  for (const t of level.tests) {
    const f = runTest(player, t, labelsFor(level));
    if (f) return { ok: false, passed, total: level.tests.length, stressPassed: false, failure: f };
    passed++;
  }
  const f = stressTest(level, player, circuitOf(level, refFill(level)));
  if (f) return { ok: false, passed, total: level.tests.length, stressPassed: false, failure: f };
  return { ok: true, passed, total: level.tests.length, stressPassed: true };
}

