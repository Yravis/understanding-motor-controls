import type { WiringSpec } from '../engine/wiring';
import type { Node, OutputId, RungItem, SlotDef } from '../engine/types';

export interface Step {
  /**
   * 'press PB1' | 'release PB1' | 'trip' | 'reset' (OL) | 'trip OL2' | 'reset OL2' | 'power off' | 'power on'
   * | 'ss JOG' | 'ss RUN' | 'estop push' | 'estop pull' | 'hoa HAND|OFF|AUTO' | 'level HIGH|LOW' | 'wait' | 'wait 6'
   */
  a: string;
  expect?: Partial<Record<OutputId, boolean>> & { chatter?: boolean };
  /** completes "Expected M ..." e.g. "to stay energized (sealed in)" */
  why?: string;
}

export interface TestDef {
  name: string;
  steps: Step[];
}

export interface LevelDef {
  id: number;
  title: string;
  kind: 'concept' | 'practice';
  /** concept badge text: what's new on this print */
  topic?: string;
  lesson?: string[];
  newSyms?: { key: string; meaning: string }[];
  watchOut?: string;
  symptom?: string;
  requirements: string[];
  task: string;
  /** rungs top to bottom; a Group shares lines across several rungs */
  rungs: RungItem[];
  /** on-delay timer preset in seconds (default 5) */
  timerPreset?: number;
  slots: SlotDef[];
  /** instance ids in the parts bin at the start */
  bin: string[];
  devices: {
    pbs: string[];
    /** overload relay ids present on the I/O panel: 'OL', 'OL1', 'OL2' */
    ols: string[];
    ss: boolean;
    estop?: boolean;
    hoa?: boolean;
    float?: boolean;
    timer?: boolean;
  };
  tests: TestDef[];
  /** observed-behaviour check for practice symptoms (run on the faulted starting circuit) */
  symptomCheck?: TestDef;
  takeaway: string;
  /** Extra note under the lesson or the operator report (wiring levels). */
  note?: string;
  /** [vague, closer] — the third hint is generated from the reference card or the wiring fix */
  hints: [string, string];
  /**
   * Connection diagram for a "fix the wiring" work order.
   * `mode: 'build'` is reserved for a later "wire it yourself" level (devices mounted, control wires absent).
   */
  wiring?: WiringSpec;
}

export type { Node };
