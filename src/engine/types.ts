// DOM-free types for the motor-control circuit model.

export type PbId = 'PB1' | 'PB2' | 'PB3' | 'PB4';
export type CoilId = 'M' | 'CR';
export type LightId = 'PL1' | 'PL2';
export type OutputId = CoilId | LightId;
export type Form = 'NO' | 'NC';

/** What a card *is* electrically. */
export type CardSource =
  | { type: 'pb'; dev: PbId; form: Form }
  | { type: 'ol'; form: Form } // NC = 95-96, NO = 97-98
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
  olTripped: boolean;
  ss: 'RUN' | 'JOG';
}

export type Outputs = Record<OutputId, boolean>;
