import type { Node, OutputId, PbId, Rung, SlotDef } from '../engine/types';

export interface Step {
  /** 'press PB1' | 'release PB1' | 'trip' | 'reset' | 'power off' | 'power on' | 'ss JOG' | 'ss RUN' | 'wait' */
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
  rungs: Rung[];
  slots: SlotDef[];
  /** instance ids in the parts bin at the start */
  bin: string[];
  devices: { pbs: PbId[]; ol: boolean; ss: boolean };
  tests: TestDef[];
  /** observed-behaviour check for practice symptoms (run on the faulted starting circuit) */
  symptomCheck?: TestDef;
  takeaway: string;
  /** [vague, closer] — the third hint is generated from the reference card */
  hints: [string, string];
}

export type { Node };
