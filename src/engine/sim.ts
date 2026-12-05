import { card } from './cards';
import { defaultInputs, noCoils, noOutputs, settle, type Circuit, type CoilState } from './circuit';
import type { HoaPos, Inputs, Outputs, TankLevel } from './types';

export type Action =
  | { t: 'pb'; dev: string; pressed: boolean }
  | { t: 'ol'; tripped: boolean; id?: string }
  | { t: 'ss'; pos: 'RUN' | 'JOG' }
  | { t: 'estop'; latched: boolean }
  | { t: 'hoa'; pos: HoaPos }
  | { t: 'level'; v: TankLevel }
  | { t: 'power'; on: boolean }
  /** no secs: just re-settle. secs: advance simulated time (timers) */
  | { t: 'wait'; secs?: number };

/** Simulated timer step. Timed contacts change at the first step boundary at or after the preset. */
export const STEP_MS = 100;

/** Plain-words line for a control-power dead short (L1 tied to L2 with no coil or lamp). */
export const SHORT_TEXT =
  'Dead short: control L1 is connected to control L2 with no coil or lamp in the path. That would blow the control fuse.';

/** A live circuit: field-device inputs plus relay memory (coil states) and the on-delay timer. */
export class Sim {
  inputs: Inputs = defaultInputs();
  coils: CoilState = noCoils();
  outputs: Outputs = noOutputs();
  chatter = false;
  interlockViolation = false;
  /** Ladder circuits have no separate wire net, so a bolted control short cannot show up here. */
  shorted = false;
  /** milliseconds TR has been energized (0 whenever TR is de-energized) */
  elapsedMs = 0;

  constructor(public circuit: Circuit) {
    this.refresh();
  }

  get presetMs(): number {
    return Math.round((this.circuit.preset ?? 5) * 1000);
  }

  /** Settle once. Chatter / violation flags describe this settle only. */
  refresh() {
    this.chatter = false;
    this.interlockViolation = false;
    this.settleOnce();
    if (!this.coils.TR) this.resetTimer();
  }

  private settleOnce() {
    const s = settle(this.circuit, this.inputs, this.coils);
    this.coils = s.coils;
    this.outputs = s.outputs;
    this.chatter = this.chatter || s.chatter;
    this.interlockViolation = this.interlockViolation || s.interlockViolation;
  }

  private resetTimer() {
    this.elapsedMs = 0;
    if (this.inputs.timerDone) this.inputs = { ...this.inputs, timerDone: false };
  }

  /**
   * Advance simulated time. Split into small steps so a timed contact changes at the right moment
   * (and everything downstream of it settles before time moves on). Flags accumulate over the span.
   */
  advance(ms: number) {
    let chatter = false;
    let viol = false;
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
    }
    this.chatter = chatter;
    this.interlockViolation = viol;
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
}

const SEALABLE = ['M', 'CR', 'F', 'R', 'M1', 'M2'] as const;

/**
 * Coils that are energized only because their own NO auxiliary contact(s) are carrying them:
 * open every NO aux slot of that coil, re-settle, and see whether the coil drops.
 */
export function sealedCoils(sim: Sim): string[] {
  const out: string[] = [];
  for (const c of SEALABLE) {
    if (!sim.coils[c]) continue;
    const fill = { ...sim.circuit.fill };
    let any = false;
    for (const [slot, key] of Object.entries(fill)) {
      const src = key ? card(key).src : null;
      if (src?.type === 'aux' && src.coil === c && src.form === 'NO') {
        fill[slot] = null;
        any = true;
      }
    }
    if (!any) continue;
    const s = settle({ ...sim.circuit, fill }, sim.inputs, sim.coils);
    if (!s.coils[c]) out.push(c);
  }
  return out;
}

/** Anything the I/O note can read. Wiring sims supply `sealedList` because they have no ladder slots. */
export interface NoteSim {
  shorted?: boolean;
  interlockViolation: boolean;
  chatter: boolean;
  inputs: Inputs;
  coils: CoilState;
  /** wiring diagrams report seal-in themselves; ladder sims leave this unset */
  sealedList?: () => string[];
}

/** The I/O panel's one-line status note (warnings win over the seal-in note). */
export function ioNote(sim: NoteSim): { note: string; warn: boolean } {
  if (sim.shorted) return { note: SHORT_TEXT, warn: true };
  if (sim.interlockViolation)
    return { note: 'F and R were both energized: on a reversing starter that is a phase-to-phase short.', warn: true };
  if (sim.chatter)
    return { note: 'Relay chatter: the coil pulls in, its own contact changes and drops it out, over and over.', warn: true };
  const anyPb = Object.values(sim.inputs.pb).some(Boolean);
  const sealed = sim.sealedList ? sim.sealedList() : sealedCoils(sim as Sim);
  if (!anyPb && sealed.length) return { note: "Sealed in: the coil's own contact is carrying it.", warn: false };
  if (!sim.inputs.power) return { note: 'Control power is off. Every coil drops out and any seal-in is lost.', warn: false };
  return { note: '', warn: false };
}
