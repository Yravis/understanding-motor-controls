import { CARDS } from '../engine/cards';
import type { Node, SlotDef } from '../engine/types';
import type { Step, TestDef } from './types';

// ---------- small authoring helpers ----------
export const s = (id: string): Node => ({ slot: id });
export const par = (...branches: Node[][]): Node => ({ par: branches });

export const lock = (id: string, ref: string, label: string): SlotDef => ({
  id,
  ref,
  locked: true,
  label,
  role: CARDS[ref].role,
});
export const empty = (id: string, ref: string, label: string): SlotDef => ({
  id,
  ref,
  label,
  role: CARDS[ref].role,
});
export const plant = (id: string, ref: string, start: string, label: string): SlotDef => ({
  id,
  ref,
  start,
  label,
  role: CARDS[ref].role,
});

export type Exp = NonNullable<Step['expect']>;
export const st = (a: string, expect?: Exp, why?: string): Step => ({ a, expect, why });
export const test = (name: string, ...steps: Step[]): TestDef => ({ name, steps });

export const REST = (exp: Exp = { M: false }) =>
  test('At rest', st('wait', exp, 'to be de-energized with nothing pressed'));

// ---------- reusable tests ----------
export const sealTests: TestDef[] = [
  test(
    'Seal-in',
    st('press PB1', { M: true }, 'to energize while START is held'),
    st('release PB1', { M: true }, 'to stay energized (sealed in)'),
    st('press PB2', { M: false }, 'to drop out when STOP is pressed'),
    st('release PB2', { M: false }, 'to stay off until START is pressed again'),
  ),
  test(
    'STOP beats START',
    st('press PB1', { M: true }),
    st('press PB2', { M: false }, 'to drop out when STOP is pressed with START still held'),
    st('release PB1', { M: false }, 'to stay off'),
    st('release PB2', { M: false }, 'to stay off until START is pressed again'),
  ),
  test(
    'Low-voltage protection',
    st('press PB1', { M: true }),
    st('release PB1', { M: true }, 'to stay energized (sealed in)'),
    st('power off', { M: false }, 'to drop out when control power is lost'),
    st('power on', { M: false }, 'to stay off when power returns (it must not restart by itself)'),
    st('press PB1', { M: true }, 'to start again from START'),
  ),
];

export const olTests: TestDef[] = [
  test(
    'Overload trips a running motor',
    st('press PB1', { M: true }),
    st('release PB1', { M: true }, 'to stay energized (sealed in)'),
    st('trip', { M: false }, 'to drop out when the overload trips'),
    st('press PB1', { M: false }, 'to stay off while the overload is tripped'),
    st('release PB1', { M: false }, 'to stay off'),
    st('reset', { M: false }, 'to stay off after the overload is reset (START must be pressed)'),
    st('press PB1', { M: true }, 'to start again after reset'),
    st('release PB1', { M: true }, 'to stay energized (sealed in)'),
  ),
  test(
    'Tripped overload blocks a start',
    st('trip'),
    st('press PB1', { M: false }, 'to stay off with the overload tripped'),
  ),
];

