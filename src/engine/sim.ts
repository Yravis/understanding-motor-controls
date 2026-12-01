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

/** A live circuit: field-device inputs plus relay memory (coil states) and the on-delay timer. */
export class Sim {
  inputs: Inputs = defaultInputs();
  coils: CoilState = noCoils();
  outputs: Outputs = noOutputs();
  chatter = false;
  interlockViolation = false;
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
