// DOM-free types for the motor-control circuit model.

export type PbId = string; // PB1..PB8
export type CoilId = 'M' | 'CR' | 'F' | 'R' | 'M1' | 'M2' | 'TR';
export type LightId = 'PL1' | 'PL2' | 'PL3' | 'PL4';
export type HoaPos = 'HAND' | 'OFF' | 'AUTO';
export type TankLevel = 'LOW' | 'HIGH';
export type EstopState = 'released' | 'latched';
export type OutputId = CoilId | LightId;
export type Form = 'NO' | 'NC';

/** What a card *is* electrically. */
export type CardSource =
  | { type: 'pb'; dev: PbId; form: Form }
  | { type: 'ol'; form: Form; id?: string } // NC = 95-96, NO = 97-98; id defaults to 'OL'
  | { type: 'estop'; form: Form } // maintained push-pull E-stop ES1
  | { type: 'hoa'; pos: 'HAND' | 'AUTO' } // closed only in `pos`
  | { type: 'float'; form: Form } // NO = closes on rise (closed when HIGH), NC = opens on rise (closed when LOW)
  | { type: 'timed'; kind: 'NOTC' | 'NCTO' } // contacts of on-delay timer TR
  | { type: 'aux'; coil: CoilId; form: Form } // M 13-14 (NO) / 21-22 (NC)
  | { type: 'ss'; pos: 'RUN' | 'JOG' } // closed only while selector is in `pos`
  | { type: 'coil'; coil: CoilId }
  | { type: 'light'; light: LightId };

export type SymbolKind =
  | 'contactNO'
  | 'contactNC'
  | 'pbNO'
  | 'pbNC'
  | 'selector'
  | 'estopNC'
  | 'estopNO'
  | 'hoa'
  | 'floatNO'
  | 'floatNC'
  | 'timedNO'
  | 'timedNC'
  | 'coil'
  | 'light';

export interface CardSpec {
  key: string;
  role: 'contact' | 'load';
  src: CardSource;
  sym: SymbolKind;
  /** tag drawn above the symbol, e.g. "PB2" */
  tag: string;
  /** description drawn under the symbol, e.g. "STOP" */
  desc: string;
  /** extra short line (terminal numbers etc.) */
  sub?: string;
  /** lamp colour for lights */
  color?: string;
  /** long name for hints/messages */
  name: string;
  /** hover/focus tooltip body (does not reveal slot placement) */
  tip: string;
}

/** Circuit tree. Series = array of nodes, Par = parallel branches (each a series array). */
export type Node = { slot: string } | { par: Node[][] };

export interface Rung {
  cond: Node[]; // series nodes between L1 and the load
  load: string; // load slot id
  post: Node[]; // series nodes after the load, before L2 (e.g. OL 95-96)
}

/**
 * A group of rungs that share lines. Each inner rung's path is
 * pre -> its cond -> its load -> its own post -> group post (loads in parallel between the common nodes).
 */
export interface Group {
  pre: Node[];
  rungs: Rung[];
  post: Node[];
}
export type RungItem = Rung | Group;
export const isGroup = (x: RungItem): x is Group => 'rungs' in x;

/** Electrical flattening: a group rung becomes one plain rung (shared slots simply appear on each). */
export function flattenRungs(items: RungItem[]): Rung[] {
  const out: Rung[] = [];
  for (const it of items) {
    if (isGroup(it)) {
      for (const r of it.rungs) out.push({ cond: [...it.pre, ...r.cond], load: r.load, post: [...r.post, ...it.post] });
    } else out.push(it);
  }
  return out;
}

export interface SlotDef {
  id: string;
  role: 'contact' | 'load';
  /** card key that the reference solution uses here */
  ref: string;
  /** locked slots always hold `ref`, can't be changed */
  locked?: boolean;
  /** instance id (card key or key#n) pre-placed in this slot (planted wrong card) */
  start?: string;
  /** short human position hint, e.g. "STOP position" */
  label: string;
}

export type SlotFill = Record<string, string | null>; // slot id -> card key (spec key)

export interface Inputs {
  power: boolean;
  pb: Record<string, boolean>; // pressed?
  /** tripped state per overload id ('OL', 'OL1', 'OL2') */
  ol: Record<string, boolean>;
  ss: 'RUN' | 'JOG';
  estop: EstopState;
  hoa: HoaPos;
  level: TankLevel;
  /** on-delay timer TR has timed out (only meaningful while the TR coil is energized) */
  timerDone: boolean;
}

export type Outputs = Record<OutputId, boolean>;
