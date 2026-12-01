import { defaultInputs, noCoils, settle, type Circuit, type CoilState } from './circuit';
import type { Inputs, Outputs } from './types';

export type Action =
  | { t: 'pb'; dev: string; pressed: boolean }
  | { t: 'ol'; tripped: boolean }
  | { t: 'ss'; pos: 'RUN' | 'JOG' }
  | { t: 'power'; on: boolean }
  | { t: 'wait' };

/** A live circuit: field-device inputs plus relay memory (coil states). */
export class Sim {
  inputs: Inputs = defaultInputs();
  coils: CoilState = noCoils();
  outputs: Outputs = { M: false, CR: false, PL1: false, PL2: false };
  chatter = false;

  constructor(public circuit: Circuit) {
    this.refresh();
  }

  refresh() {
    const s = settle(this.circuit, this.inputs, this.coils);
    this.coils = s.coils;
    this.outputs = s.outputs;
    this.chatter = s.chatter;
  }

  apply(a: Action) {
    switch (a.t) {
      case 'pb':
        this.inputs = { ...this.inputs, pb: { ...this.inputs.pb, [a.dev]: a.pressed } };
        break;
      case 'ol':
        this.inputs = { ...this.inputs, olTripped: a.tripped };
        break;
      case 'ss':
        this.inputs = { ...this.inputs, ss: a.pos };
        break;
      case 'power':
        this.inputs = { ...this.inputs, power: a.on };
        break;
      case 'wait':
        break;
    }
    this.refresh();
  }
}
