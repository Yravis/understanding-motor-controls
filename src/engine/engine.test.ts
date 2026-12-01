import { describe, expect, it } from 'vitest';
import { settle, defaultInputs, noCoils, type Circuit } from './circuit';
import { Sim } from './sim';
import type { Rung } from './types';
import { verifyRaw, describeActions, parseAction } from './verify';
import { levelById } from '../levels/levels';

const s = (id: string) => ({ slot: id });
const threeWire: Rung[] = [
  { cond: [s('stop'), { par: [[s('start')], [s('hold')]] }], load: 'm', post: [s('ol')] },
];
const fill = { stop: 'PB2_STOP_NC', start: 'PB1_START_NO', hold: 'M_NO', m: 'COIL_M', ol: 'OL_NC' };
const mk = (f: Record<string, string | null> = fill): Circuit => ({ rungs: threeWire, fill: f });

describe('engine', () => {
  it('seals in and drops out', () => {
    const sim = new Sim(mk());
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.M).toBe(true); // sealed in by its own contact
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: false });
    expect(sim.outputs.M).toBe(false);
  });

  it('low-voltage protection: no restart after power loss', () => {
    const sim = new Sim(mk());
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    sim.apply({ t: 'power', on: false });
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'power', on: true });
    expect(sim.outputs.M).toBe(false);
  });

  it('overload trip drops M, reset does not restart', () => {
    const sim = new Sim(mk());
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    sim.apply({ t: 'ol', tripped: true });
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'ol', tripped: false });
    expect(sim.outputs.M).toBe(false);
  });

  it('detects relay chatter (NC own contact in series with coil)', () => {
    const sim = new Sim(mk({ ...fill, hold: 'M_NC' }));
    expect(sim.chatter).toBe(true);
    const r = settle(mk({ ...fill, hold: 'M_NC' }), defaultInputs(), noCoils());
    expect(r.chatter).toBe(true);
  });

  it('empty slot is an open circuit', () => {
    const sim = new Sim(mk({ ...fill, stop: null }));
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(false);
  });

  it('describes sequences in plain words', () => {
    expect(describeActions(['press PB1', 'release PB1', 'trip'].map(parseAction))).toBe(
      'Pressed START, released it, then tripped the overload.',
    );
  });
});

describe('verify', () => {
  const l4 = levelById(4);
  it('passes the reference and fails a wrong card with a plain-words message', () => {
    const ref = Object.fromEntries(l4.slots.map((x) => [x.id, x.ref]));
    expect(verifyRaw(l4, ref).ok).toBe(true);
    const bad = verifyRaw(l4, { ...ref, hold: 'PB1_START_NO' });
    expect(bad.ok).toBe(false);
    expect(bad.failure?.text).toMatch(/Pressed START, released it\. Expected M to stay energized \(sealed in\)\. M dropped out\./);
  });
});
