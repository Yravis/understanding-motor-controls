import type { LevelDef, Step, TestDef } from '../levels/types';
import { OUTPUT_LABEL, PB_LABEL, specKey } from './cards';
import type { Circuit } from './circuit';
import { mulberry32 } from './rng';
import { Sim, type Action } from './sim';
import type { OutputId, SlotFill } from './types';

const OUTPUTS: OutputId[] = ['M', 'CR', 'PL1', 'PL2'];
const isLight = (o: OutputId) => o === 'PL1' || o === 'PL2';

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
  return { rungs: level.rungs, fill };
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
      return { t: 'ol', tripped: true };
    case 'reset':
      return { t: 'ol', tripped: false };
    case 'power':
      return { t: 'power', on: arg === 'on' };
    case 'ss':
      return { t: 'ss', pos: arg as 'RUN' | 'JOG' };
    default:
      return { t: 'wait' };
  }
}

function phraseOne(a: Action): string {
  switch (a.t) {
    case 'pb':
      return `${a.pressed ? 'pressed' : 'released'} ${PB_LABEL[a.dev] ?? a.dev}`;
    case 'ol':
      return a.tripped ? 'tripped the overload' : 'reset the overload';
    case 'ss':
      return `turned SS1 to ${a.pos}`;
    case 'power':
      return a.on ? 'turned control power back on' : 'turned control power off';
    default:
      return '';
  }
}

export function describeActions(actions: Action[]): string {
  const parts: string[] = [];
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (a.t === 'wait') continue;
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

export function runTest(circuit: Circuit, t: TestDef): Failure | null {
  const sim = new Sim(circuit);
  const done: Action[] = [];
  let prev = { ...sim.outputs };
  for (const step of t.steps) {
    const act = parseAction(step.a);
    done.push(act);
    sim.apply(act);
    const f = checkStep(sim, step, prev, done, t.name);
    if (f) return f;
    prev = { ...sim.outputs };
  }
  return null;
}

function checkStep(
  sim: Sim,
  step: Step,
  prev: Record<OutputId, boolean>,
  done: Action[],
  name: string,
): Failure | null {
  const exp = step.expect;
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
    const label = OUTPUT_LABEL[k];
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

function controls(level: LevelDef): string[] {
  const c: string[] = level.devices.pbs.map((p) => `pb:${p}`);
  if (level.devices.ol) c.push('ol');
  if (level.devices.ss) c.push('ss');
  c.push('power');
  return c;
}

function genSequence(level: LevelDef, rnd: () => number, len: number): Action[] {
  const ctl = controls(level);
  const state: Record<string, boolean> = {};
  const acts: Action[] = [];
  for (let i = 0; i < len; i++) {
    const c = ctl[Math.floor(rnd() * ctl.length)];
    const cur = state[c] ?? (c === 'power');
    state[c] = !cur;
    const v = state[c];
    if (c === 'ol') acts.push({ t: 'ol', tripped: v });
    else if (c === 'ss') acts.push({ t: 'ss', pos: v ? 'JOG' : 'RUN' });
    else if (c === 'power') acts.push({ t: 'power', on: v });
    else acts.push({ t: 'pb', dev: c.slice(3), pressed: v });
  }
  return acts;
}

interface Mismatch {
  index: number;
  chatter: boolean;
  out?: OutputId;
  want?: boolean;
  got?: boolean;
}

function firstMismatch(player: Circuit, ref: Circuit, seq: Action[]): Mismatch | null {
  const p = new Sim(player);
  const r = new Sim(ref);
  for (let i = 0; i < seq.length; i++) {
    p.apply(seq[i]);
    r.apply(seq[i]);
    if (p.chatter) return { index: i, chatter: true };
    for (const o of OUTPUTS) {
      if (p.outputs[o] !== r.outputs[o]) return { index: i, chatter: false, out: o, want: r.outputs[o], got: p.outputs[o] };
    }
  }
  return null;
}

function shrink(player: Circuit, ref: Circuit, seq: Action[]): Action[] {
  let cur = seq.slice(0, (firstMismatch(player, ref, seq)?.index ?? seq.length - 1) + 1);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < cur.length; i++) {
      const trial = cur.slice(0, i).concat(cur.slice(i + 1));
      const m = firstMismatch(player, ref, trial);
      if (m) {
        cur = trial.slice(0, m.index + 1);
        changed = true;
        i--;
      }
    }
  }
  return cur;
}

export function stressTest(level: LevelDef, player: Circuit, ref: Circuit): Failure | null {
  const rnd = mulberry32(STRESS_SEED);
  for (let n = 0; n < STRESS_SEQS; n++) {
    const seq = genSequence(level, rnd, STRESS_LEN);
    if (!firstMismatch(player, ref, seq)) continue;
    const small = shrink(player, ref, seq);
    const m = firstMismatch(player, ref, small)!;
    const lead = describeActions(small);
    let text: string;
    if (m.chatter) {
      text = `${lead} The relay chattered (the circuit oscillates) where the reference circuit is steady.`;
    } else {
      const label = OUTPUT_LABEL[m.out!];
      text = `${lead} Expected ${label} to be ${stateWord(m.out!, m.want!)}. ${label} was ${stateWord(m.out!, m.got!)}.`;
    }
    return { kind: 'stress', title: 'Stress test', text };
  }
  return null;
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
    const f = runTest(player, t);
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
    const f = runTest(player, t);
    if (f) return { ok: false, passed, total: level.tests.length, stressPassed: false, failure: f };
    passed++;
  }
  const f = stressTest(level, player, circuitOf(level, refFill(level)));
  if (f) return { ok: false, passed, total: level.tests.length, stressPassed: false, failure: f };
  return { ok: true, passed, total: level.tests.length, stressPassed: true };
}

