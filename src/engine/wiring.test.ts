import { describe, expect, it } from 'vitest';
import { Sim } from './sim';
import type { Circuit } from './circuit';
import { WiringSim, type WElement, type Wire, type WiringCircuit } from './wiring';

const w = (id: string, a: string, b: string, num: string, locked = false): Wire => ({ id, a, b, num, locked });

const threeEls: WElement[] = [
  { a: 'STA.PB2A', b: 'STA.PB2B', contact: { type: 'pb', dev: 'PB2', form: 'NC' } },
  { a: 'STA.PB1A', b: 'STA.PB1B', contact: { type: 'pb', dev: 'PB1', form: 'NO' } },
  { a: 'M.13', b: 'M.14', contact: { type: 'aux', coil: 'M', form: 'NO' } },
  { a: 'M.21', b: 'M.22', contact: { type: 'aux', coil: 'M', form: 'NC' } },
  { a: 'M.A1', b: 'M.A2', load: 'M' },
  { a: 'M.95', b: 'M.96', contact: { type: 'ol', form: 'NC' } },
  { a: 'M.L1', b: 'M.T1', contact: { type: 'power', coil: 'M' } },
  { a: 'PL.A', b: 'PL.B', load: 'PL1' },
  { a: 'M.23', b: 'M.24', contact: { type: 'aux', coil: 'M', form: 'NO' } },
];

/** Classic three-wire: STOP, START || 13-14, coil, OL 95-96. */
const good: Wire[] = [
  w('1', 'CP.L1', 'STA.PB2A', '1'),
  w('2', 'STA.PB2B', 'STA.PB1A', '2'),
  w('2b', 'STA.PB2B', 'M.13', '2'),
  w('3', 'STA.PB1B', 'M.A1', '3'),
  w('3b', 'M.14', 'M.A1', '3'),
  w('4', 'M.A2', 'M.95', '4'),
  w('L', 'M.96', 'CP.L2', 'L2'),
];

function net(wires: Wire[], extra: WElement[] = []): WiringCircuit {
  return { hot: 'CP.L1', common: 'CP.L2', elements: [...threeEls, ...extra], wires };
}

const ladder: Circuit = {
  rungs: [{ cond: [{ slot: 'stop' }, { par: [[{ slot: 'start' }], [{ slot: 'hold' }]] }], load: 'm', post: [{ slot: 'ol' }] }],
  fill: { stop: 'PB2_STOP_NC', start: 'PB1_START_NO', hold: 'M_NO', m: 'COIL_M', ol: 'OL_NC' },
};

describe('netlist three-wire', () => {
  it('seals in, stops, and matches the ladder sim', () => {
    const wire = new WiringSim(net(good));
    const lad = new Sim(ladder);
    expect(wire.outputs.M).toBe(false);
    expect(wire.shorted).toBe(false);
    const acts = [
      { t: 'pb' as const, dev: 'PB1', pressed: true },
      { t: 'pb' as const, dev: 'PB1', pressed: false },
      { t: 'pb' as const, dev: 'PB2', pressed: true },
      { t: 'pb' as const, dev: 'PB1', pressed: true },
      { t: 'pb' as const, dev: 'PB2', pressed: false },
      { t: 'pb' as const, dev: 'PB1', pressed: false },
      { t: 'power' as const, on: false },
      { t: 'power' as const, on: true },
      { t: 'pb' as const, dev: 'PB1', pressed: true },
      { t: 'pb' as const, dev: 'PB1', pressed: false },
      { t: 'ol' as const, tripped: true },
      { t: 'pb' as const, dev: 'PB1', pressed: true },
      { t: 'ol' as const, tripped: false },
      { t: 'pb' as const, dev: 'PB1', pressed: false },
    ];
    for (const a of acts) {
      wire.apply(a);
      lad.apply(a);
      expect(wire.outputs.M, JSON.stringify(a)).toBe(lad.outputs.M);
      expect(wire.chatter).toBe(false);
      expect(wire.shorted).toBe(false);
    }
    expect(wire.outputs.M).toBe(true);
    expect(wire.sealedList()).toEqual(['M']);
  });

  it('does not light the hot net until a load is actually energized', () => {
    const sim = new WiringSim(net(good));
    expect(sim.wireLook(good[0])).toBe('idle');
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.wireLook(good[0])).toBe('live');
    expect(sim.wireLook(good[4])).toBe('live'); // 14 to A1
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.M).toBe(true);
    expect(sim.wireLook(good[0])).toBe('live');
  });

  it('holding contact landed on the line side of STOP ignores STOP', () => {
    // 2b was PB2B—13 (wire 2). Land 13 on PB2A (wire 1) so 13-14 bridges around STOP.
    const wires = good.map((x) => (x.id === '2b' ? { ...x, a: 'M.13', b: 'STA.PB2A' } : { ...x }));
    const sim = new WiringSim(net(wires));
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.M).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    expect(sim.outputs.M).toBe(true);
    sim.apply({ t: 'ol', tripped: true });
    expect(sim.outputs.M).toBe(false);
  });

  it('an NC auxiliary used as the holding contact chatters', () => {
    const wires = [
      w('1', 'CP.L1', 'STA.PB2A', '1'),
      w('2', 'STA.PB2B', 'STA.PB1A', '2'),
      w('2b', 'STA.PB2B', 'M.21', '2'),
      w('3', 'STA.PB1B', 'M.A1', '3'),
      w('3b', 'M.22', 'M.A1', '3'),
      w('4', 'M.A2', 'M.95', '4'),
      w('L', 'M.96', 'CP.L2', 'L2'),
    ];
    const sim = new WiringSim(net(wires));
    expect(sim.chatter).toBe(true);
    expect(sim.outputs.M).toBe(false);
  });
});

describe('dead short', () => {
  it('a wire from control L1 to control L2 is a dead short and no coil pulls in', () => {
    const sim = new WiringSim(net([...good, w('s', 'CP.L1', 'CP.L2', 'X')]));
    expect(sim.shorted).toBe(true);
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.shorted).toBe(true);
    expect(sim.outputs.M).toBe(false);
    expect(sim.wireLook(good[0])).toBe('short');
  });

  it('a short only while STOP is released (NC path) clears when STOP is held', () => {
    // L1 — STOP — L2, no load. Closed at rest.
    const sim = new WiringSim(
      net([w('1', 'CP.L1', 'STA.PB2A', '1'), w('2', 'STA.PB2B', 'CP.L2', '2')]),
    );
    expect(sim.shorted).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    expect(sim.shorted).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: false });
    expect(sim.shorted).toBe(true);
  });

  it('a coil across L1 and L2 is a load, not a short', () => {
    const sim = new WiringSim(net([w('a', 'CP.L1', 'M.A1', '1'), w('b', 'M.A2', 'CP.L2', 'L2')]));
    expect(sim.shorted).toBe(false);
    expect(sim.outputs.M).toBe(true);
  });

  it('two loads in series stay off and are not called a short', () => {
    const sim = new WiringSim(
      net([w('a', 'CP.L1', 'M.A1', '1'), w('b', 'M.A2', 'PL.A', '2'), w('c', 'PL.B', 'CP.L2', 'L2')]),
    );
    expect(sim.shorted).toBe(false);
    expect(sim.outputs.M).toBe(false);
    expect(sim.outputs.PL1).toBe(false);
  });
});

describe('pilot lamp and selector', () => {
  it('a NO auxiliary lights the lamp only while M is in', () => {
    const wires = [
      ...good,
      w('p1', 'CP.L1', 'M.23', '1'),
      w('p5', 'M.24', 'PL.A', '5'),
      w('pL', 'PL.B', 'CP.L2', 'L2'),
    ];
    const sim = new WiringSim(net(wires));
    expect(sim.outputs.PL1).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
    expect(sim.outputs.PL1).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.PL1).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    expect(sim.outputs.M).toBe(false);
    expect(sim.outputs.PL1).toBe(false);
  });

  it('the lamp on the NC auxiliary is on when M is off', () => {
    const wires = [
      ...good,
      w('p1', 'CP.L1', 'M.21', '1'),
      w('p5', 'M.22', 'PL.A', '5'),
      w('pL', 'PL.B', 'CP.L2', 'L2'),
    ];
    const sim = new WiringSim(net(wires));
    expect(sim.outputs.M).toBe(false);
    expect(sim.outputs.PL1).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
    expect(sim.outputs.PL1).toBe(false);
  });

  it('RUN contact in series with the holding contact jogs', () => {
    const els: WElement[] = [{ a: 'SS.A', b: 'SS.B', contact: { type: 'ss', pos: 'RUN' } }];
    // 13 — wire 5 — SS — wire 3, instead of 13-14 straight across.
    const wires = [
      w('1', 'CP.L1', 'STA.PB2A', '1'),
      w('2', 'STA.PB2B', 'STA.PB1A', '2'),
      w('2b', 'STA.PB2B', 'M.13', '2'),
      w('3', 'STA.PB1B', 'M.A1', '3'),
      w('5', 'M.14', 'SS.A', '5'),
      w('3b', 'SS.B', 'M.A1', '3'),
      w('4', 'M.A2', 'M.95', '4'),
      w('L', 'M.96', 'CP.L2', 'L2'),
    ];
    const sim = new WiringSim(net(wires, els));
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.M).toBe(true);
    sim.apply({ t: 'ss', pos: 'JOG' });
    expect(sim.outputs.M).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: true });
    expect(sim.outputs.M).toBe(true);
    sim.apply({ t: 'pb', dev: 'PB1', pressed: false });
    expect(sim.outputs.M).toBe(false);
  });
});

describe('reversing interlock', () => {
  const els: WElement[] = [
    { a: 'STA.PB2A', b: 'STA.PB2B', contact: { type: 'pb', dev: 'PB2', form: 'NC' } },
    { a: 'STA.PB5A', b: 'STA.PB5B', contact: { type: 'pb', dev: 'PB5', form: 'NO' } },
    { a: 'STA.PB6A', b: 'STA.PB6B', contact: { type: 'pb', dev: 'PB6', form: 'NO' } },
    { a: 'F.13', b: 'F.14', contact: { type: 'aux', coil: 'F', form: 'NO' } },
    { a: 'F.21', b: 'F.22', contact: { type: 'aux', coil: 'F', form: 'NC' } },
    { a: 'F.A1', b: 'F.A2', load: 'F' },
    { a: 'R.13', b: 'R.14', contact: { type: 'aux', coil: 'R', form: 'NO' } },
    { a: 'R.21', b: 'R.22', contact: { type: 'aux', coil: 'R', form: 'NC' } },
    { a: 'R.A1', b: 'R.A2', load: 'R' },
    { a: 'OL.95', b: 'OL.96', contact: { type: 'ol', form: 'NC' } },
  ];
  // Wire numbers follow the ladder group: 2 after STOP, 3 into R's NC, 4 to F coil,
  // 5 into F's NC, 6 to R coil, 7 both coils to the OL.
  const ref: Wire[] = [
    w('1', 'CP.L1', 'STA.PB2A', '1'),
    w('2a', 'STA.PB2B', 'STA.PB5A', '2'),
    w('2b', 'STA.PB2B', 'F.13', '2'),
    w('2c', 'STA.PB2B', 'STA.PB6A', '2'),
    w('2d', 'STA.PB2B', 'R.13', '2'),
    w('3a', 'STA.PB5B', 'R.21', '3'),
    w('3b', 'F.14', 'R.21', '3'),
    w('4', 'R.22', 'F.A1', '4'),
    w('5a', 'STA.PB6B', 'F.21', '5'),
    w('5b', 'R.14', 'F.21', '5'),
    w('6', 'F.22', 'R.A1', '6'),
    w('7a', 'F.A2', 'OL.95', '7'),
    w('7b', 'R.A2', 'OL.95', '7'),
    w('L', 'OL.96', 'CP.L2', 'L2'),
  ];
  const circuit = (wires: Wire[]): WiringCircuit => ({ hot: 'CP.L1', common: 'CP.L2', elements: els, wires });

  it('one direction seals, the other stays out, and both buttons do not overlap', () => {
    const sim = new WiringSim(circuit(ref));
    sim.apply({ t: 'pb', dev: 'PB5', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB5', pressed: false });
    expect(sim.outputs.F).toBe(true);
    expect(sim.outputs.R).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB6', pressed: true });
    expect(sim.outputs.F).toBe(true);
    expect(sim.outputs.R).toBe(false);
    expect(sim.interlockViolation).toBe(false);
    expect(sim.chatter).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB6', pressed: false });
    sim.apply({ t: 'pb', dev: 'PB2', pressed: true });
    expect(sim.outputs.F).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB2', pressed: false });
    sim.apply({ t: 'pb', dev: 'PB6', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB6', pressed: false });
    expect(sim.outputs.R).toBe(true);
    expect(sim.outputs.F).toBe(false);
  });

  it('bypassing both NC interlocks leaves F and R in together', () => {
    const bad = ref.map((x) => {
      if (x.id === '4') return { ...x, a: 'R.21' }; // was R.22 — R's NC is jumped
      if (x.id === '6') return { ...x, a: 'F.21' }; // was F.22 — F's NC is jumped
      return x;
    });
    const sim = new WiringSim(circuit(bad));
    sim.apply({ t: 'pb', dev: 'PB5', pressed: true });
    sim.apply({ t: 'pb', dev: 'PB5', pressed: false });
    expect(sim.outputs.F).toBe(true);
    expect(sim.outputs.R).toBe(false);
    sim.apply({ t: 'pb', dev: 'PB6', pressed: true });
    expect(sim.outputs.F).toBe(true);
    expect(sim.outputs.R).toBe(true);
    expect(sim.interlockViolation).toBe(true);
    expect(sim.chatter).toBe(false);
  });
});
