import { describe, expect, it } from 'vitest';
import { levelById } from '../levels/levels';
import { circuitOf, parseAction, refFill, startFill } from './verify';
import { Sim, ioNote, sealedCoils } from './sim';
import type { SlotFill } from './types';

const mk = (id: number, fill: 'start' | 'ref' | SlotFill, ...acts: string[]) => {
  const l = levelById(id);
  const f = fill === 'start' ? startFill(l) : fill === 'ref' ? refFill(l) : fill;
  const sm = new Sim(circuitOf(l, f));
  acts.forEach((a) => sm.apply(parseAction(a)));
  return sm;
};
const SEAL = /Sealed in/;

describe('I/O seal-in note', () => {
  it('faulted WO12 at rest: M on via planted CR NC, CR off, no seal note', () => {
    const sm = mk(12, 'start');
    expect(sm.outputs.M).toBe(true);
    expect(sm.outputs.CR).toBe(false);
    expect(sealedCoils(sm)).toEqual([]);
    expect(ioNote(sm).note).not.toMatch(SEAL);
  });
  it('reference WO12 after START: CR sealed by its own NO contact', () => {
    const sm = mk(12, 'ref', 'press PB1', 'release PB1');
    expect(sealedCoils(sm)).toContain('CR');
    expect(ioNote(sm).note).toMatch(SEAL);
  });
  it.each([3, 4])('reference WO%i after START: M sealed', (id) => {
    const sm = mk(id, 'ref', 'press PB1', 'release PB1');
    expect(sm.outputs.M).toBe(true);
    expect(sealedCoils(sm)).toContain('M');
    expect(ioNote(sm).note).toMatch(SEAL);
  });
  it('no seal note while a pushbutton is held', () => {
    expect(ioNote(mk(4, 'ref', 'press PB1')).note).not.toMatch(SEAL);
  });
  it('opening only the lamp-rung M NO (WO8 aux) leaves M on and still sealed by the hold contact', () => {
    const ref = refFill(levelById(8));
    expect(ref.aux).toBe('M_NO');
    const sm = mk(8, { ...ref, aux: null }, 'press PB1', 'release PB1');
    expect(sm.outputs.M).toBe(true);
    expect(sealedCoils(sm)).toEqual(['M']);
    expect(ioNote(sm).note).toMatch(SEAL);
  });
  it('float / HOA / planted NC of another coil do not read as a seal-in', () => {
    for (const id of [13, 16, 20]) {
      const sm = mk(id, 'start');
      expect(ioNote(sm).note, `L${id} start`).not.toMatch(SEAL);
      const r = mk(id, 'ref');
      expect(ioNote(r).note, `L${id} ref rest`).not.toMatch(SEAL);
      const hi = mk(id, 'ref', 'level HIGH');
      expect(ioNote(hi).note, `L${id} ref HIGH`).not.toMatch(SEAL);
    }
  });
  it('WO18 and WO22 starting states (M2 on from the planted NCTO) are not seal-ins', () => {
    for (const id of [18, 22]) expect(ioNote(mk(id, 'start')).note, `L${id}`).not.toMatch(SEAL);
  });
  it('a real seal on a timer level (WO18 reference after START) is reported', () => {
    const sm = mk(18, 'ref', 'press PB1', 'release PB1');
    expect(sm.outputs.M1).toBe(true);
    expect(ioNote(sm).note).toMatch(SEAL);
  });
  it('warnings still win', () => {
    const sm = mk(4, 'ref', 'press PB1', 'release PB1');
    sm.apply({ t: 'power', on: false });
    expect(ioNote(sm).note).toMatch(/Control power is off/);
  });
});
