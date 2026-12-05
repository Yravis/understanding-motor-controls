// Work orders 23–27: fix the wiring. Concepts are only ones already taught on WO1–WO22.
// A later "wire it yourself" level can reuse these devices with mode: 'build' and no control wires.
import type { CoilId, Form } from '../engine/types';
import type { DevGeom, Side, TermGeom, WElement, Wire, WiringSpec } from '../engine/wiring';
import { REST, lock, olTests, par, s, sealTests, st, test } from './helpers';
import { reversingTests } from './levels11';
import type { LevelDef } from './types';

const term = (id: string, label: string, x: number, y: number, side: Side, name: string): TermGeom => ({ id, label, x, y, side, name });
const wire = (id: string, a: string, b: string, num: string, locked = false): Wire => ({ id, a, b, num, ...(locked ? { locked } : {}) });

function cp(x: number, y: number): DevGeom {
  return {
    id: 'CP',
    kind: 'source',
    name: 'CONTROL POWER',
    sub: 'ladder rails L1 · L2',
    x,
    y,
    w: 190,
    h: 76,
    terms: [
      term('CP.L1', 'L1', 48, 76, 's', 'Control L1, the ladder left rail'),
      term('CP.L2', 'L2', 140, 76, 's', 'Control L2, the ladder right rail'),
    ],
    elements: [],
  };
}

function station(
  id: string,
  name: string,
  x: number,
  y: number,
  buttons: { dev: string; form: Form; a: string; b: string; y: number }[],
): DevGeom {
  // Drop the buttons below the title so the plunger does not cross the subtitle.
  const placed = buttons.map((b) => ({ ...b, y: b.y + 18 }));
  const h = Math.max(...placed.map((b) => b.y + 36)) + 36;
  return {
    id,
    kind: 'station',
    name,
    sub: 'remote pushbuttons',
    x,
    y,
    w: 230,
    h,
    terms: placed.flatMap((b) => [
      term(
        `${id}.${b.a}`,
        'a',
        230,
        b.y,
        'e',
        b.form === 'NC' ? `${b.dev} NC screw, line side` : `${b.dev} NO screw`,
      ),
      term(
        `${id}.${b.b}`,
        'b',
        230,
        b.y + 36,
        'e',
        b.form === 'NC' ? `${b.dev} NC screw, load side` : `${b.dev} NO other screw`,
      ),
    ]),
    elements: placed.map((b) => ({
      a: `${id}.${b.a}`,
      b: `${id}.${b.b}`,
      contact: { type: 'pb' as const, dev: b.dev, form: b.form },
    })),
  };
}

function motorAt(x: number, y: number, w: number): DevGeom {
  return {
    id: 'MOT',
    kind: 'motor',
    name: 'MOTOR',
    sub: 'T leads',
    x,
    y,
    w,
    h: 70,
    terms: [
      // The starter already prints T1–T3 on the leads above. A second set here stacked on those.
      term('MOT.T1', '', w * 0.2, 0, 'n', 'Motor T1'),
      term('MOT.T2', '', w * 0.5, 0, 'n', 'Motor T2'),
      term('MOT.T3', '', w * 0.8, 0, 'n', 'Motor T3'),
    ],
    elements: [],
  };
}

interface AuxRow {
  a: string;
  b: string;
  form: Form;
  y: number;
}

/** Contactor box. Control screws are on the west edge, facing the pushbutton duct. Power screws are top and bottom. */
function starter(o: {
  id: string;
  coil: CoilId;
  name: string;
  sub: string;
  x: number;
  y: number;
  w: number;
  h: number;
  aux: AuxRow[];
  ol?: boolean;
  olY?: number;
  /** 'e' puts T1 T2 T3 on the right, so motor leads don't have to drop through another device. */
  loadSide?: 's' | 'e';
}): DevGeom {
  const id = o.id;
  const terms: TermGeom[] = [
    term(`${id}.L1`, 'L1', o.w * 0.2, 0, 'n', `${o.coil} line L1`),
    term(`${id}.L2`, 'L2', o.w * 0.5, 0, 'n', `${o.coil} line L2`),
    term(`${id}.L3`, 'L3', o.w * 0.8, 0, 'n', `${o.coil} line L3`),
    ...(o.loadSide === 'e'
      ? [
          term(`${id}.T1`, 'T1', o.w, Math.round(o.h * 0.42), 'e', `${o.coil} load T1`),
          term(`${id}.T2`, 'T2', o.w, Math.round(o.h * 0.62), 'e', `${o.coil} load T2`),
          term(`${id}.T3`, 'T3', o.w, Math.round(o.h * 0.82), 'e', `${o.coil} load T3`),
        ]
      : [
          term(`${id}.T1`, 'T1', o.w * 0.2, o.h, 's', `${o.coil} load T1`),
          term(`${id}.T2`, 'T2', o.w * 0.5, o.h, 's', `${o.coil} load T2`),
          term(`${id}.T3`, 'T3', o.w * 0.8, o.h, 's', `${o.coil} load T3`),
        ]),
    term(`${id}.A1`, 'A1', 0, 64, 'w', `${o.coil} coil A1`),
    term(`${id}.A2`, 'A2', 0, 100, 'w', `${o.coil} coil A2`),
  ];
  const elements: WElement[] = [
    { a: `${id}.L1`, b: `${id}.T1`, contact: { type: 'power', coil: o.coil } },
    { a: `${id}.L2`, b: `${id}.T2`, contact: { type: 'power', coil: o.coil } },
    { a: `${id}.L3`, b: `${id}.T3`, contact: { type: 'power', coil: o.coil } },
    { a: `${id}.A1`, b: `${id}.A2`, load: o.coil },
  ];
  for (const aux of o.aux) {
    terms.push(term(`${id}.${aux.a}`, aux.a, 0, aux.y, 'w', `${o.coil} auxiliary ${aux.a}`));
    terms.push(term(`${id}.${aux.b}`, aux.b, 0, aux.y + 32, 'w', `${o.coil} auxiliary ${aux.b}`));
    elements.push({
      a: `${id}.${aux.a}`,
      b: `${id}.${aux.b}`,
      contact: { type: 'aux', coil: o.coil, form: aux.form },
    });
  }
  if (o.ol) {
    const y = o.olY ?? o.h - 70;
    terms.push(term(`${id}.95`, '95', 0, y, 'w', 'Overload 95'));
    terms.push(term(`${id}.96`, '96', 0, y + 32, 'w', 'Overload 96, return toward control L2'));
    elements.push({ a: `${id}.95`, b: `${id}.96`, contact: { type: 'ol', form: 'NC' } });
  }
  return { id, kind: 'starter', name: o.name, sub: o.sub, x: o.x, y: o.y, w: o.w, h: o.h, terms, elements };
}

function powerLeads(id: string): Wire[] {
  return [
    wire(`${id}t1`, `${id}.T1`, 'MOT.T1', 'line', true),
    wire(`${id}t2`, `${id}.T2`, 'MOT.T2', 'line', true),
    wire(`${id}t3`, `${id}.T3`, 'MOT.T3', 'line', true),
  ];
}

const threeWire = (holdA: string): Wire[] => [
  wire('w1', 'CP.L1', 'S1.PB2A', '1'),
  wire('w2', 'S1.PB2B', 'S1.PB1A', '2'),
  wire('w2b', holdA, 'M.13', '2'),
  wire('w3', 'S1.PB1B', 'M.A1', '3'),
  wire('w3b', 'M.14', 'M.A1', '3'),
  wire('w4', 'M.A2', 'M.95', '4'),
  wire('wL', 'M.96', 'CP.L2', 'L2'),
  ...powerLeads('M'),
];

function spec(partial: Omit<WiringSpec, 'hot' | 'common' | 'mode'> & { mode?: 'fix' | 'build' }): WiringSpec {
  return { mode: partial.mode ?? 'fix', hot: 'CP.L1', common: 'CP.L2', ...partial };
}

const board23 = { w: 860, h: 560 };

function layout23(extra: DevGeom[] = []): DevGeom[] {
  return [
    cp(300, 8),
    station('S1', 'STATION 1', 16, 100, [
      { dev: 'PB2', form: 'NC', a: 'PB2A', b: 'PB2B', y: 48 },
      { dev: 'PB1', form: 'NO', a: 'PB1A', b: 'PB1B', y: 130 },
    ]),
    starter({
      id: 'M',
      coil: 'M',
      name: 'STARTER M',
      sub: 'contactor and overload',
      x: 530,
      y: 70,
      w: 300,
      h: 360,
      aux: [{ a: '13', b: '14', form: 'NO', y: 150 }],
      ol: true,
      olY: 250,
    }),
    motorAt(530, 460, 300),
    ...extra,
  ];
}

const motorSlots = [
  lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
  lock('start', 'PB1_START_NO', 'START pushbutton'),
  lock('hold', 'M_NO', 'holding contact'),
  lock('m', 'COIL_M', 'M coil'),
  lock('ol', 'OL_NC', 'overload contact'),
];

export const WIRING_LEVELS: LevelDef[] = [
  {
    id: 23,
    title: 'Wiring Diagram',
    kind: 'concept',
    topic: 'Wiring diagram · wire numbers · three-wire control',
    lesson: [
      'A ladder diagram shows how the control circuit works, from the left rail to the right rail. A wiring diagram shows the same circuit the way you land it: each device where it mounts, and a conductor from one terminal screw to another. The wire number is what ties the two drawings together. Every conductor numbered 2 here is the same point as wire 2 on the ladder. Wires connect only where they share a screw. A line crossing another line on the drawing is not a joint.',
      'Control L1 and control L2 are the ladder rails. They are not the starter line terminals L1, L2, and L3, which bring motor power in. STOP is a normally closed pushbutton. START is normally open. Holding contact 13-14 is normally open and closes when the coil pulls in; it belongs in parallel with START, on the load side of STOP. The coil is A1 to A2. Overload contact 95-96 is normally closed, in series with the coil. The wire from 96 back to control L2 is the return. The ladder draws that return as the right rail and does not give it a rung number. Gray wires are the motor leads. They are locked.',
    ],
    newSyms: [
      { key: 'PB2_STOP_NC', meaning: 'NC block in the station. Wire 1 on one screw, wire 2 on the other. Pressing STOP opens it.' },
      { key: 'M_NO', meaning: 'Auxiliary 13-14, NO. From wire 2 to wire 3, on the load side of STOP. Not across STOP.' },
      { key: 'COIL_M', meaning: 'Coil A1-A2. A1 is wire 3. A2 goes to overload 95 (wire 4).' },
      { key: 'OL_NC', meaning: 'Overload 95-96, NC, in series with the coil. 96 returns to control L2.' },
    ],
    watchOut: 'If terminal 13 is landed on the line side of STOP (wire 1), the holding contact bypasses STOP. The motor starts and seals, and STOP does not drop it out.',
    requirements: [
      'Press and release START: M stays energized.',
      'STOP drops M out, even if START is still held.',
      'Tripping the overload drops M, and M stays off until START is pressed after a reset.',
      'After a loss of control power, M stays off until START is pressed again.',
    ],
    task: 'Terminal 13 is landed on the wrong side of STOP. Drag that wire end to the screw the ladder calls wire 2. The Ladder button shows the correct elementary diagram. Then press Verify.',
    rungs: [{ cond: [s('stop'), par([s('start')], [s('hold')])], load: 'm', post: [s('ol')] }],
    slots: motorSlots,
    bin: [],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL'], ss: false },
    tests: [REST(), ...sealTests, ...olTests],
    takeaway: 'Wire numbers are the same points on both drawings. The holding contact has to be on the load side of every STOP, or STOP cannot open the seal.',
    hints: [
      'STOP has to be able to open the holding path. Which screw of the STOP block is terminal 13 tied to?',
      'Wire 2 is the load-side screw of STOP, the same point as one side of START. Terminal 13 belongs on that screw.',
    ],
    wiring: spec({
      board: board23,
      devices: layout23(),
      refWires: threeWire('S1.PB2B'),
      startWires: threeWire('S1.PB2A'),
      fix: [{ id: 'w2b', end: 'a', to: 'S1.PB2B' }],
      fixHint: 'Move the wire on terminal 13 from the line side of STOP (wire 1) to the load side of STOP (wire 2).',
    }),
  },

  {
    id: 24,
    title: 'Run Light on the Wrong Contact',
    kind: 'practice',
    symptom: 'The RUN light is on whenever the motor is stopped, and it goes out as soon as the motor runs. START, STOP, and the overload all work.',
    requirements: [
      'PL1 RUN is lit whenever M is energized, and off otherwise.',
      'START seals M in. STOP drops it out.',
      'Tripping the overload drops M and the light.',
      'After a loss of control power, M stays off until START is pressed again.',
    ],
    task: 'The RUN lamp is landed on auxiliary 21-22, which is closed while the coil is out. Move those two lamp wires onto the added normally open auxiliary 23-24 (ladder wire 1 to wire 5). Leave holding contact 13-14 where it is. On the ladder, both M contacts are drawn alike; 13-14 is the holding contact and 23-24 is the lamp contact.',
    rungs: [
      { cond: [s('stop'), par([s('start')], [s('hold')])], load: 'm', post: [s('ol')] },
      { cond: [s('c2')], load: 'pl1', post: [] },
    ],
    slots: [...motorSlots, lock('c2', 'M_NO', 'RUN lamp contact'), lock('pl1', 'PL1_RUN', 'RUN lamp')],
    bin: [],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL'], ss: false },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'Lamp follows M',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1', { M: true, PL1: true }, 'to stay lit while M is sealed in'),
        st('press PB2', { M: false, PL1: false }, 'to go out when STOP drops M'),
      ),
      test(
        'Overload',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1'),
        st('trip', { M: false, PL1: false }, 'to go out when the overload trips'),
      ),
      test(
        'Power loss',
        st('press PB1', { PL1: true }),
        st('release PB1'),
        st('power off', { M: false, PL1: false }),
        st('power on', { M: false, PL1: false }, 'to stay off when power returns'),
      ),
      ...sealTests,
    ],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M: false, PL1: true }, 'RUN light on while the motor is stopped'),
        st('press PB1', { M: true, PL1: false }, 'RUN light out while the motor runs'),
        st('release PB1', { M: true, PL1: false }),
        st('press PB2', { M: false, PL1: true }, 'RUN light back on when the motor stops'),
      ],
    },
    takeaway: 'A RUN lamp follows a normally open auxiliary of the starter. Landed on 21-22, it shows the opposite.',
    hints: [
      'The motor circuit is fine. The lamp is on while the coil is out, so it is in series with a contact that is closed at rest.',
      '21-22 opens when M pulls in. Move the lamp wires to 23-24, the normally open auxiliary.',
    ],
    wiring: spec({
      board: { w: 880, h: 620 },
      devices: [
        cp(300, 8),
        station('S1', 'STATION 1', 16, 96, [
          { dev: 'PB2', form: 'NC', a: 'PB2A', b: 'PB2B', y: 44 },
          { dev: 'PB1', form: 'NO', a: 'PB1A', b: 'PB1B', y: 122 },
        ]),
        {
          id: 'PL',
          kind: 'lamp',
          name: 'PL1 RUN',
          sub: 'pilot light',
          color: '#1f9d55',
          x: 16,
          y: 324,
          w: 230,
          h: 110,
          terms: [
            term('PL.A', 'A', 230, 40, 'e', 'PL1 one terminal'),
            term('PL.B', 'B', 230, 78, 'e', 'PL1 other terminal, toward control L2'),
          ],
          elements: [{ a: 'PL.A', b: 'PL.B', load: 'PL1' }],
        },
        starter({
          id: 'M',
          coil: 'M',
          name: 'STARTER M',
          sub: 'contactor and overload',
          x: 540,
          y: 60,
          w: 310,
          h: 460,
          aux: [
            { a: '13', b: '14', form: 'NO', y: 140 },
            { a: '23', b: '24', form: 'NO', y: 230 },
            { a: '21', b: '22', form: 'NC', y: 310 },
          ],
          ol: true,
          olY: 390,
        }),
        motorAt(540, 540, 310),
      ],
      refWires: [
        ...threeWire('S1.PB2B'),
        wire('wP1', 'CP.L1', 'M.23', '1'),
        wire('wP5', 'M.24', 'PL.A', '5'),
        wire('wPL', 'PL.B', 'CP.L2', 'L2'),
      ],
      startWires: [
        ...threeWire('S1.PB2B'),
        wire('wP1', 'CP.L1', 'M.21', '1'),
        wire('wP5', 'M.22', 'PL.A', '5'),
        wire('wPL', 'PL.B', 'CP.L2', 'L2'),
      ],
      fix: [
        { id: 'wP1', end: 'b', to: 'M.23' },
        { id: 'wP5', end: 'a', to: 'M.24' },
      ],
      fixHint: 'Move the wire on 21 to 23, and the wire on 22 to 24, so the lamp is on the normally open auxiliary.',
    }),
  },

  {
    id: 25,
    title: 'Station 2 Stop Does Nothing',
    kind: 'practice',
    symptom:
      'START at either station works, and the motor stays running when you let go. STOP at station 1 works. STOP at station 2 does nothing — the motor keeps right on running.',
    requirements: [
      'Either START starts M, and M seals in.',
      'Either STOP drops M out.',
      'Holding either STOP keeps M from starting.',
      'The overload still drops M, and power loss does not let it restart by itself.',
    ],
    task: 'STOP at station 2 is jumped out of the circuit. A wire that should land on one screw of that NC block lands on the other screw instead, so current walks around the button. Move that end so station 2 STOP is in series with station 1 STOP, the way the ladder shows (wire 2 into the block, wire 3 out).',
    rungs: [
      {
        cond: [s('stop'), s('stop2'), par([s('start')], [s('start2')], [s('hold')])],
        load: 'm',
        post: [s('ol')],
      },
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('stop2', 'PB4_STOP2_NC', 'STOP2 pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('start2', 'PB3_START2_NO', 'START2 pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: [],
    devices: { pbs: ['PB1', 'PB2', 'PB3', 'PB4'], ols: ['OL'], ss: false },
    tests: [
      REST(),
      ...sealTests,
      test(
        'START2 and STOP2',
        st('press PB3', { M: true }, 'to energize when START2 is pressed'),
        st('release PB3', { M: true }, 'to stay energized (sealed in)'),
        st('press PB4', { M: false }, 'to drop out when STOP2 is pressed'),
        st('release PB4', { M: false }, 'to stay off until a START is pressed'),
      ),
      test(
        'STOP2 beats either START',
        st('press PB4'),
        st('press PB1', { M: false }, 'to stay off while STOP2 is held'),
        st('press PB3', { M: false }, 'to stay off while STOP2 is held'),
      ),
      ...olTests,
    ],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB1', { M: true }),
        st('release PB1', { M: true }, 'to stay energized (sealed in)'),
        st('press PB4', { M: true }, 'to keep running: STOP2 does nothing'),
        st('release PB4', { M: true }),
        st('press PB3', { M: true }),
        st('release PB3', { M: true }),
        st('press PB2', { M: false }, 'to drop out when station 1 STOP is pressed'),
      ],
    },
    takeaway: 'A wire on the wrong screw of a STOP block, so wires 2 and 3 share one screw, takes that button out of the circuit.',
    hints: [
      'Station 1 is fine, and both START buttons work. Only station 2 STOP has no effect, which means current has a way around that block.',
      'The conductor numbered 2 should land on one screw of STOP2, and wire 3 should leave from the other screw. Right now wire 2 lands on the wire-3 screw.',
    ],
    wiring: spec({
      board: { w: 880, h: 640 },
      devices: [
        cp(310, 8),
        station('S1', 'STATION 1', 16, 96, [
          { dev: 'PB2', form: 'NC', a: 'PB2A', b: 'PB2B', y: 40 },
          { dev: 'PB1', form: 'NO', a: 'PB1A', b: 'PB1B', y: 118 },
        ]),
        station('S2', 'STATION 2', 16, 330, [
          { dev: 'PB4', form: 'NC', a: 'PB4A', b: 'PB4B', y: 40 },
          { dev: 'PB3', form: 'NO', a: 'PB3A', b: 'PB3B', y: 118 },
        ]),
        starter({
          id: 'M',
          coil: 'M',
          name: 'STARTER M',
          sub: 'contactor and overload',
          x: 540,
          y: 90,
          w: 310,
          h: 420,
          aux: [{ a: '13', b: '14', form: 'NO', y: 150 }],
          ol: true,
          olY: 310,
        }),
        motorAt(540, 540, 310),
      ],
      refWires: [
        wire('w1', 'CP.L1', 'S1.PB2A', '1'),
        wire('w2', 'S1.PB2B', 'S2.PB4A', '2'),
        wire('w3a', 'S2.PB4B', 'S1.PB1A', '3'),
        wire('w3b', 'S2.PB4B', 'S2.PB3A', '3'),
        wire('w3c', 'S2.PB4B', 'M.13', '3'),
        wire('w4a', 'S1.PB1B', 'M.A1', '4'),
        wire('w4b', 'S2.PB3B', 'M.A1', '4'),
        wire('w4c', 'M.14', 'M.A1', '4'),
        wire('w5', 'M.A2', 'M.95', '5'),
        wire('wL', 'M.96', 'CP.L2', 'L2'),
        ...powerLeads('M'),
      ],
      startWires: [
        wire('w1', 'CP.L1', 'S1.PB2A', '1'),
        // Wire 2 landed on the load-side screw, so STOP2 is shorted out.
        wire('w2', 'S1.PB2B', 'S2.PB4B', '2'),
        wire('w3a', 'S2.PB4B', 'S1.PB1A', '3'),
        wire('w3b', 'S2.PB4B', 'S2.PB3A', '3'),
        wire('w3c', 'S2.PB4B', 'M.13', '3'),
        wire('w4a', 'S1.PB1B', 'M.A1', '4'),
        wire('w4b', 'S2.PB3B', 'M.A1', '4'),
        wire('w4c', 'M.14', 'M.A1', '4'),
        wire('w5', 'M.A2', 'M.95', '5'),
        wire('wL', 'M.96', 'CP.L2', 'L2'),
        ...powerLeads('M'),
      ],
      fix: [{ id: 'w2', end: 'b', to: 'S2.PB4A' }],
      fixHint: 'Move the wire numbered 2 from the load-side screw of station 2 STOP onto the other screw of that block.',
    }),
  },

  {
    id: 26,
    title: 'Starts by Itself in RUN',
    kind: 'practice',
    symptom:
      'Turn the selector to RUN and the motor starts, with nobody pressing START. In JOG it is right: the motor runs only while START is held.',
    requirements: [
      'In RUN, START seals M in.',
      'In JOG, M runs only while START is held.',
      'STOP and the overload work in both positions.',
      'With nothing pressed and SS1 in RUN, M stays off.',
    ],
    task: 'The RUN contact of SS1 is tied straight from wire 2 to wire 3, so in RUN it seals the coil by itself. That contact belongs in series with holding contact 13-14 (ladder wire 5 between them). Move the wire that should land on terminal 13 back onto 13.',
    rungs: [
      {
        cond: [s('stop'), par([s('start')], [s('hold'), s('ss')])],
        load: 'm',
        post: [s('ol')],
      },
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('ss', 'SS1_RUN', 'selector contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: [],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL'], ss: true },
    tests: [
      REST(),
      test(
        'RUN seals in',
        st('press PB1', { M: true }),
        st('release PB1', { M: true }, 'to stay energized (sealed in) in RUN'),
        st('press PB2', { M: false }, 'to drop out when STOP is pressed'),
      ),
      test(
        'JOG does not seal',
        st('ss JOG'),
        st('press PB1', { M: true }, 'to energize while START is held in JOG'),
        st('release PB1', { M: false }, 'to drop out when START is released in JOG'),
      ),
      test(
        'STOP in JOG',
        st('ss JOG'),
        st('press PB1', { M: true }),
        st('press PB2', { M: false }, 'to drop out when STOP is pressed in JOG'),
      ),
      test(
        'Overload in both positions',
        st('press PB1', { M: true }),
        st('release PB1', { M: true }),
        st('trip', { M: false }, 'to drop out when the overload trips in RUN'),
        st('reset', { M: false }),
        st('ss JOG'),
        st('press PB1', { M: true }),
        st('trip', { M: false }, 'to drop out when the overload trips in JOG'),
      ),
      ...sealTests,
    ],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M: true }, 'to be energized in RUN with nothing pressed'),
        st('ss JOG', { M: false }, 'to drop out when SS1 is turned to JOG'),
        st('press PB1', { M: true }, 'to run while START is held in JOG'),
        st('release PB1', { M: false }, 'to drop out when START is released in JOG'),
      ],
    },
    takeaway: 'The RUN contact goes in series with the holding contact. Tied straight across, it is a maintained seal and the motor starts by itself in RUN.',
    hints: [
      'In RUN the coil has a path with no pushbutton in it. In JOG that path is open. What is closed only in RUN?',
      'SS1 should sit between terminal 14 and wire 3. The wire numbered 2 that is on SS1 belongs on terminal 13.',
    ],
    wiring: spec({
      board: { w: 880, h: 640 },
      devices: [
        cp(300, 8),
        station('S1', 'STATION 1', 16, 96, [
          { dev: 'PB2', form: 'NC', a: 'PB2A', b: 'PB2B', y: 44 },
          { dev: 'PB1', form: 'NO', a: 'PB1A', b: 'PB1B', y: 122 },
        ]),
        {
          id: 'SS',
          kind: 'selector',
          name: 'SS1',
          sub: 'maintained RUN / JOG',
          x: 16,
          y: 310,
          w: 230,
          h: 120,
          terms: [
            term('SS.A', 'A', 230, 48, 'e', 'SS1 RUN contact, one screw'),
            term('SS.B', 'B', 230, 88, 'e', 'SS1 RUN contact, other screw'),
          ],
          elements: [{ a: 'SS.A', b: 'SS.B', contact: { type: 'ss', pos: 'RUN' } }],
        },
        starter({
          id: 'M',
          coil: 'M',
          name: 'STARTER M',
          sub: 'contactor and overload',
          x: 540,
          y: 70,
          w: 310,
          h: 440,
          aux: [{ a: '13', b: '14', form: 'NO', y: 150 }],
          ol: true,
          olY: 330,
        }),
        motorAt(540, 540, 310),
      ],
      refWires: [
        wire('w1', 'CP.L1', 'S1.PB2A', '1'),
        wire('w2', 'S1.PB2B', 'S1.PB1A', '2'),
        wire('w2b', 'S1.PB2B', 'M.13', '2'),
        wire('w3', 'S1.PB1B', 'M.A1', '3'),
        wire('w5', 'M.14', 'SS.A', '5'),
        wire('w3b', 'SS.B', 'M.A1', '3'),
        wire('w4', 'M.A2', 'M.95', '4'),
        wire('wL', 'M.96', 'CP.L2', 'L2'),
        ...powerLeads('M'),
      ],
      startWires: [
        wire('w1', 'CP.L1', 'S1.PB2A', '1'),
        wire('w2', 'S1.PB2B', 'S1.PB1A', '2'),
        // Wire 2 that should land on 13 is landed on SS1, so the RUN contact itself seals.
        wire('w2b', 'S1.PB2B', 'SS.A', '2'),
        wire('w3', 'S1.PB1B', 'M.A1', '3'),
        wire('w5', 'M.14', 'SS.A', '5'),
        wire('w3b', 'SS.B', 'M.A1', '3'),
        wire('w4', 'M.A2', 'M.95', '4'),
        wire('wL', 'M.96', 'CP.L2', 'L2'),
        ...powerLeads('M'),
      ],
      fix: [{ id: 'w2b', end: 'b', to: 'M.13' }],
      fixHint: 'Move the wire numbered 2 that is on SS1 over to terminal 13, so 13-14 and the RUN contact are in series.',
    }),
  },

  {
    id: 27,
    title: 'Both Contactors Pull In',
    kind: 'practice',
    symptom:
      "If I press REV while the motor is running forward, there's a loud bang and the breaker trips. Same thing if I press FWD while it's running in reverse. The overload did not trip.",
    note: "The sim doesn't model the mechanical interlock or the breaker. On a real starter the mechanical interlock would block the second contactor, and a short would trip the breaker.",
    requirements: [
      'FWD starts and seals in F. REV starts and seals in R.',
      'Pressing the other direction while running does nothing. Press STOP first.',
      'F and R are never energized together, even for a moment.',
      'STOP and the overload drop either direction.',
    ],
    task: "The electrical interlocks are jumped. F auxiliary 21-22 (NC) must be in series with the R coil, and R auxiliary 21-22 (NC) must be in series with the F coil. Each of those wires is landed on the 21 screw instead of the 22 screw, so the contact is shorted. Move them to 22. The gray motor leads are locked; R's motor leads swap two phases (T1 and T3). Leave them.",
    rungs: [
      {
        pre: [s('stop')],
        rungs: [
          { cond: [par([s('fwd')], [s('holdF')]), s('ilF')], load: 'mF', post: [] },
          { cond: [par([s('rev')], [s('holdR')]), s('ilR')], load: 'mR', post: [] },
        ],
        post: [s('ol')],
      },
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('fwd', 'PB5_FWD_NO', 'FWD pushbutton'),
      lock('holdF', 'F_NO', 'F holding contact'),
      lock('ilF', 'R_NC', 'F rung interlock'),
      lock('mF', 'COIL_F', 'F coil'),
      lock('rev', 'PB6_REV_NO', 'REV pushbutton'),
      lock('holdR', 'R_NO', 'R holding contact'),
      lock('ilR', 'F_NC', 'R rung interlock'),
      lock('mR', 'COIL_R', 'R coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: [],
    devices: { pbs: ['PB2', 'PB5', 'PB6'], ols: ['OL'], ss: false },
    tests: reversingTests(false, false),
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB5', { F: true, R: false }),
        st('release PB5', { F: true, R: false }, 'to stay energized (sealed in)'),
        st('press PB6', { F: true, R: true }, 'F and R both energized'),
        st('release PB6'),
        st('press PB2', { F: false, R: false }),
        st('release PB2', { F: false, R: false }),
        st('press PB6', { R: true, F: false }),
        st('release PB6', { R: true, F: false }, 'to stay energized (sealed in)'),
        st('press PB5', { F: true, R: true }, 'F and R both energized'),
      ],
    },
    takeaway: 'Each NC interlock has to be in series with the other coil. A wire from 21 to the coil skips the contact, and both contactors can close.',
    hints: [
      'Forward by itself is fine. The trouble starts when the other direction is asked for. The interlock is supposed to hold that coil out.',
      'Look at 21 and 22 on each contactor. The wire to the other coil should leave 22, not 21.',
    ],
    wiring: spec({
      board: { w: 920, h: 640 },
      devices: [
        cp(270, 8),
        station('S1', 'STATION', 16, 96, [
          { dev: 'PB2', form: 'NC', a: 'PB2A', b: 'PB2B', y: 36 },
          { dev: 'PB5', form: 'NO', a: 'PB5A', b: 'PB5B', y: 114 },
          { dev: 'PB6', form: 'NO', a: 'PB6A', b: 'PB6B', y: 192 },
        ]),
        {
          id: 'OL',
          kind: 'ol',
          name: 'OVERLOAD',
          sub: '95-96 NC, both coils',
          x: 16,
          y: 400,
          w: 230,
          h: 100,
          terms: [
            term('OL.95', '95', 230, 36, 'e', 'Overload 95, both coil returns'),
            term('OL.96', '96', 230, 72, 'e', 'Overload 96, to control L2'),
          ],
          elements: [{ a: 'OL.95', b: 'OL.96', contact: { type: 'ol', form: 'NC' } }],
        },
        starter({
          id: 'F',
          coil: 'F',
          name: 'FORWARD F',
          sub: 'contactor',
          x: 470,
          y: 70,
          w: 200,
          h: 250,
          aux: [
            { a: '13', b: '14', form: 'NO', y: 130 },
            { a: '21', b: '22', form: 'NC', y: 194 },
          ],
          loadSide: 'e',
        }),
        starter({
          id: 'R',
          coil: 'R',
          name: 'REVERSE R',
          sub: 'swaps two phases',
          x: 470,
          y: 340,
          w: 200,
          h: 250,
          aux: [
            { a: '13', b: '14', form: 'NO', y: 130 },
            { a: '21', b: '22', form: 'NC', y: 194 },
          ],
          loadSide: 'e',
        }),
        {
          id: 'MOT',
          kind: 'motor',
          name: 'MOTOR',
          sub: 'T leads',
          x: 756,
          y: 150,
          w: 150,
          h: 360,
          terms: [
            term('MOT.T1', 'T1', 0, 70, 'w', 'Motor T1'),
            term('MOT.T2', 'T2', 0, 180, 'w', 'Motor T2'),
            term('MOT.T3', 'T3', 0, 290, 'w', 'Motor T3'),
          ],
          elements: [],
        },
      ],
      refWires: frWires(false),
      startWires: frWires(true),
      fix: [
        { id: 'w4', end: 'a', to: 'R.22' },
        { id: 'w6', end: 'a', to: 'F.22' },
      ],
      fixHint: 'Move the F-coil wire from R terminal 21 to R terminal 22, and the R-coil wire from F terminal 21 to F terminal 22.',
    }),
  },
];

/** Reversing control wires. `bypassed` lands each interlock wire on 21 instead of 22. */
function frWires(bypassed: boolean): Wire[] {
  return [
    wire('w1', 'CP.L1', 'S1.PB2A', '1'),
    wire('w2a', 'S1.PB2B', 'S1.PB5A', '2'),
    wire('w2b', 'S1.PB2B', 'F.13', '2'),
    wire('w2c', 'S1.PB2B', 'S1.PB6A', '2'),
    wire('w2d', 'S1.PB2B', 'R.13', '2'),
    wire('w3a', 'S1.PB5B', 'R.21', '3'),
    wire('w3b', 'F.14', 'R.21', '3'),
    wire('w4', bypassed ? 'R.21' : 'R.22', 'F.A1', '4'),
    wire('w5a', 'S1.PB6B', 'F.21', '5'),
    wire('w5b', 'R.14', 'F.21', '5'),
    wire('w6', bypassed ? 'F.21' : 'F.22', 'R.A1', '6'),
    wire('w7a', 'F.A2', 'OL.95', '7'),
    wire('w7b', 'R.A2', 'OL.95', '7'),
    wire('wL', 'OL.96', 'CP.L2', 'L2'),
    // F straight through. R swaps the two outside motor leads.
    wire('ft1', 'F.T1', 'MOT.T1', 'line', true),
    wire('ft2', 'F.T2', 'MOT.T2', 'line', true),
    wire('ft3', 'F.T3', 'MOT.T3', 'line', true),
    wire('rt1', 'R.T1', 'MOT.T3', 'line', true),
    wire('rt2', 'R.T2', 'MOT.T2', 'line', true),
    wire('rt3', 'R.T3', 'MOT.T1', 'line', true),
  ];
}
