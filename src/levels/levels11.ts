// Work orders 11-22 (set 1 continued): E-stop, control relay, two-wire, reversing, HOA, sequencing, timers.
import type { Group, Node, Rung, SlotDef } from '../engine/types';
import type { LevelDef, TestDef } from './types';
import { REST, empty, lock, olTests, par, plant, s, sealTests, st, test } from './helpers';

const rung = (cond: Node[], load: string, post: Node[] = []): Rung => ({ cond, load, post });

// ---------- shared tests ----------
const estopTests: TestDef[] = [
  test(
    'E-stop drops a running motor',
    st('press PB1', { M: true, PL1: true }),
    st('release PB1', { M: true, PL1: true }, 'to stay energized (sealed in)'),
    st('estop push', { M: false, PL1: false }, 'to drop out when the E-stop is pushed'),
    st('estop pull', { M: false, PL1: false }, 'to stay off after the E-stop is pulled out (START must be pressed)'),
    st('press PB1', { M: true, PL1: true }, 'to start again from START'),
    st('release PB1', { M: true }, 'to stay energized (sealed in)'),
  ),
  test(
    'No start while the E-stop is latched',
    st('estop push'),
    st('press PB1', { M: false }, 'to stay off while the E-stop is latched'),
    st('release PB1', { M: false }),
    st('estop pull', { M: false }, 'to stay off after the E-stop is pulled out (START must be pressed)'),
    st('press PB1', { M: true }, 'to start once the E-stop is out'),
  ),
];

/** Reversing starter tests (WO14, WO15, WO21). `extra` adds lamp expectations. */
export function reversingTests(lamps: boolean, estop: boolean): TestDef[] {
  const fwd = (on: boolean) => (lamps ? { F: on, PL3: on } : { F: on });
  const rev = (on: boolean) => (lamps ? { R: on, PL4: on } : { R: on });
  const tests: TestDef[] = [
    test(
      'FWD seals in F',
      st('press PB5', { ...fwd(true), R: false }, 'to energize when FWD is pressed'),
      st('release PB5', { ...fwd(true), R: false }, 'to stay energized (sealed in)'),
      st('press PB2', { ...fwd(false), R: false }, 'to drop out when STOP is pressed'),
      st('release PB2', { F: false, R: false }, 'to stay off until a direction button is pressed'),
    ),
    test(
      'REV seals in R',
      st('press PB6', { ...rev(true), F: false }, 'to energize when REV is pressed'),
      st('release PB6', { ...rev(true), F: false }, 'to stay energized (sealed in)'),
      st('press PB2', { ...rev(false), F: false }, 'to drop out when STOP is pressed'),
      st('release PB2', { F: false, R: false }, 'to stay off until a direction button is pressed'),
    ),
    test(
      'REV is ignored while F runs (STOP first)',
      st('press PB5', { F: true }),
      st('release PB5', { F: true }, 'to stay energized (sealed in)'),
      st('press PB6', { F: true, R: false }, 'to ignore REV while F is running (press STOP first)'),
      st('release PB6', { F: true, R: false }, 'to keep running forward'),
      st('press PB2', { F: false, R: false }),
      st('release PB2', { F: false, R: false }),
      st('press PB6', { R: true, F: false }, 'to start in reverse after STOP'),
    ),
    test(
      'FWD is ignored while R runs (STOP first)',
      st('press PB6', { R: true }),
      st('release PB6', { R: true }, 'to stay energized (sealed in)'),
      st('press PB5', { R: true, F: false }, 'to ignore FWD while R is running (press STOP first)'),
      st('release PB5', { R: true, F: false }, 'to keep running in reverse'),
    ),
    test(
      'STOP beats a direction button',
      st('press PB5', { F: true }),
      st('press PB2', { F: false }, 'to drop out when STOP is pressed with FWD still held'),
      st('release PB5', { F: false }, 'to stay off'),
    ),
    test(
      'Overload drops either direction',
      st('press PB5', { F: true }),
      st('release PB5', { F: true }),
      st('trip', { F: false, R: false }, 'to drop out when the overload trips'),
      st('press PB6', { R: false }, 'to stay off while the overload is tripped'),
      st('release PB6'),
      st('reset', { F: false, R: false }, 'to stay off after the overload is reset'),
      st('press PB6', { R: true }, 'to run in reverse after reset'),
      st('release PB6', { R: true }),
      st('trip', { F: false, R: false }, 'to drop out when the overload trips in reverse'),
    ),
    test(
      'Power loss',
      st('press PB5', { F: true }),
      st('release PB5'),
      st('power off', { F: false, R: false }),
      st('power on', { F: false, R: false }, 'to stay off when power returns'),
    ),
    test(
      'REV pressed while already running forward',
      st('press PB5', { F: true }),
      st('press PB6', { F: true, R: false }, 'to stay energized (the electrical interlock holds R out while F is already in; press STOP first)'),
    ),
  ];
  if (estop)
    tests.push(
      test(
        'E-stop',
        st('press PB5', { F: true }),
        st('release PB5', { F: true }),
        st('estop push', { F: false, R: false }, 'to drop out when the E-stop is pushed'),
        st('estop pull', { F: false, R: false }, 'to stay off after the E-stop is pulled out'),
        st('press PB6', { R: true }, 'to run in reverse once started again'),
        st('estop push', { F: false, R: false }, 'to drop out when the E-stop is pushed in reverse'),
        st('press PB5', { F: false }, 'to stay off while the E-stop is latched'),
      ),
    );
  if (lamps)
    tests.push(
      test(
        'Direction lamps',
        st('press PB5', { F: true, PL3: true, PL4: false }),
        st('release PB5', { F: true, PL3: true, PL4: false }),
        st('press PB2', { F: false, PL3: false, PL4: false }),
        st('release PB2'),
        st('press PB6', { R: true, PL3: false, PL4: true }),
      ),
    );
  return tests;
}

/** Float / HOA pump tests (WO16, WO20). */
const hoaTests: TestDef[] = [
  REST({ M: false, PL1: false }),
  test(
    'OFF never runs the pump',
    st('level HIGH', { M: false, PL1: false }, 'to stay de-energized with HOA in OFF'),
    st('level LOW', { M: false }),
  ),
  test(
    'HAND runs it regardless of level',
    st('hoa HAND', { M: true, PL1: true }, 'to energize in HAND even with the tank level low'),
    st('level HIGH', { M: true }),
    st('level LOW', { M: true }, 'to keep running in HAND with the tank level low'),
    st('hoa OFF', { M: false, PL1: false }, 'to drop out when HOA goes to OFF'),
  ),
  test(
    'AUTO follows the float',
    st('hoa AUTO', { M: false }, 'to stay de-energized in AUTO with the tank level low'),
    st('level HIGH', { M: true, PL1: true }, 'to energize when the float says HIGH'),
    st('level LOW', { M: false, PL1: false }, 'to drop out when the float says LOW'),
  ),
  test(
    'Overload in every position',
    st('hoa HAND', { M: true }),
    st('trip', { M: false, PL1: false }, 'to drop out when the overload trips in HAND'),
    st('hoa AUTO', { M: false }),
    st('level HIGH', { M: false }, 'to stay off with the overload tripped'),
    st('reset', { M: true }, 'to start again by itself after reset (the float still says HIGH)'),
    st('trip', { M: false }, 'to drop out when the overload trips in AUTO'),
  ),
  test(
    'Power loss',
    st('hoa HAND', { M: true }),
    st('power off', { M: false, PL1: false }),
    st('power on', { M: true }, 'to restart by itself when power returns (two-wire control)'),
  ),
];

/** Two-motor sequence tests (WO17, WO19). */
function sequenceTests(lamps: boolean, estop: boolean): TestDef[] {
  const L = (m1: boolean, m2: boolean) => (lamps ? { PL1: m1, PL2: m2 } : {});
  const t: TestDef[] = [
    REST({ M1: false, M2: false, ...L(false, false) }),
    test(
      'M2 cannot start by itself',
      st('press PB7', { M1: false, M2: false }, 'to stay off while M1 is stopped'),
      st('release PB7', { M2: false }),
    ),
    test(
      'M1 first, then M2',
      st('press PB1', { M1: true, M2: false, ...L(true, false) }, 'to energize while START is held'),
      st('release PB1', { M1: true, M2: false }, 'to stay energized (sealed in)'),
      st('press PB7', { M1: true, M2: true, ...L(true, true) }, 'to energize now that M1 is running'),
      st('release PB7', { M1: true, M2: true }, 'to stay energized (sealed in)'),
    ),
    test(
      'STOP on M1 stops both',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('press PB7', { M2: true }),
      st('release PB7', { M2: true }),
      st('press PB2', { M1: false, M2: false, ...L(false, false) }, 'to drop out when M1 is stopped (M2 depends on M1)'),
      st('release PB2', { M1: false, M2: false }),
      st('press PB7', { M2: false }, 'to stay off while M1 is stopped'),
    ),
    test(
      'OL1 trip stops both',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('press PB7', { M2: true }),
      st('release PB7'),
      st('trip OL1', { M1: false, M2: false }, 'to drop out when OL1 trips (M2 depends on M1)'),
      st('reset OL1', { M1: false, M2: false }, 'to stay off after OL1 is reset'),
    ),
    test(
      'M2 STOP and OL2 stop only M2',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('press PB7', { M2: true }),
      st('release PB7', { M2: true }),
      st('press PB8', { M1: true, M2: false }, 'to drop out when the M2 STOP is pressed (M1 keeps running)'),
      st('release PB8', { M1: true, M2: false }),
      st('press PB7', { M2: true }),
      st('release PB7', { M2: true }),
      st('trip OL2', { M1: true, M2: false }, 'to drop out when OL2 trips (M1 keeps running)'),
      st('reset OL2', { M1: true, M2: false }, 'to stay off after OL2 is reset'),
    ),
    test(
      'Power loss',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('press PB7', { M2: true }),
      st('release PB7'),
      st('power off', { M1: false, M2: false, ...L(false, false) }),
      st('power on', { M1: false, M2: false }, 'to stay off when power returns'),
    ),
  ];
  if (estop)
    t.push(
      test(
        'E-stop',
        st('press PB1', { M1: true }),
        st('release PB1'),
        st('press PB7', { M2: true }),
        st('release PB7'),
        st('estop push', { M1: false, M2: false, ...L(false, false) }, 'to drop out when the E-stop is pushed'),
        st('estop pull', { M1: false, M2: false }, 'to stay off after the E-stop is pulled out'),
        st('press PB7', { M2: false }, 'to stay off while M1 is stopped'),
      ),
    );
  return t;
}

// ---------- the circuits ----------
const reversingGroup = (pre: Node[]): Group => ({
  pre,
  rungs: [
    rung([par([s('fwd')], [s('holdF')]), s('ilF')], 'mF'),
    rung([par([s('rev')], [s('holdR')]), s('ilR')], 'mR'),
  ],
  post: [s('ol')],
});

const pumpRungs = (): Rung[] => [
  rung([par([s('hand')], [s('auto'), s('fs')])], 'm', [s('ol')]),
  rung([s('aux')], 'pl1'),
];
const pumpSlots = (hand: SlotDef, fs: SlotDef, auto: SlotDef, aux: SlotDef) => [
  hand,
  auto,
  fs,
  lock('m', 'COIL_M', 'M coil'),
  lock('ol', 'OL_NC', 'overload contact'),
  aux,
  lock('pl1', 'PL1_RUN', 'RUN lamp'),
];

const m1Rung = () => rung([s('stop'), par([s('start')], [s('hold')])], 'm1', [s('ol1')]);
const m2Rung = () => rung([s('stop2'), par([s('start2')], [s('hold2')]), s('perm')], 'm2', [s('ol2')]);
const twoMotorSlots = (permSlot: SlotDef) => [
  lock('stop', 'PB2_STOP_NC', 'M1 STOP pushbutton'),
  lock('start', 'PB1_START_NO', 'M1 START pushbutton'),
  lock('hold', 'M1_NO', 'M1 holding contact'),
  lock('m1', 'COIL_M1', 'M1 coil'),
  lock('ol1', 'OL1_NC', 'M1 overload contact'),
  lock('stop2', 'PB8_M2STOP_NC', 'M2 STOP pushbutton'),
  lock('start2', 'PB7_M2START_NO', 'M2 START pushbutton'),
  lock('hold2', 'M2_NO', 'M2 holding contact'),
  permSlot,
  lock('m2', 'COIL_M2', 'M2 coil'),
  lock('ol2', 'OL2_NC', 'M2 overload contact'),
];

/** WO22 / WO18 timer tests. */
const timerRunTests = (lamps: boolean, stations: boolean, estop: boolean): TestDef[] => {
  const L = (a: boolean, b: boolean) => (lamps ? { PL1: a, PL2: b } : {});
  const t: TestDef[] = [
    REST({ M1: false, TR: false, M2: false, ...L(false, false) }),
    test(
      'M2 starts 5 s after M1',
      st('press PB1', { M1: true, TR: true, M2: false, ...L(true, false) }, 'to energize while START is held'),
      st('release PB1', { M1: true, TR: true, M2: false }, 'to stay energized (sealed in)'),
      st('wait 4.9', { M1: true, M2: false }, 'to still be de-energized 4.9 s after M1 started'),
      st('wait 0.1', { M1: true, TR: true, M2: true, ...L(true, true) }, 'to energize 5 s after M1 started'),
    ),
    test(
      'STOP drops both and the timer starts over',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('wait 6', { M2: true }),
      st('press PB2', { M1: false, TR: false, M2: false, ...L(false, false) }, 'to drop out when STOP is pressed'),
      st('release PB2', { M1: false, M2: false }),
      st('press PB1', { M1: true, M2: false }, 'to stay off: the timer starts over'),
      st('release PB1'),
      st('wait 4', { M2: false }, 'to still be de-energized 4 s after M1 restarted'),
      st('wait 1', { M2: true }, 'to energize 5 s after M1 restarted'),
    ),
    test(
      'OL1 trip drops both',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('wait 6', { M2: true }),
      st('trip OL1', { M1: false, TR: false, M2: false }, 'to drop out when OL1 trips'),
      st('reset OL1', { M1: false, M2: false }, 'to stay off after OL1 is reset'),
    ),
    test(
      'OL2 trip drops only M2',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('wait 6', { M2: true }),
      st('trip OL2', { M1: true, TR: true, M2: false }, 'to drop out when OL2 trips (M1 keeps running)'),
      st('reset OL2', { M1: true, M2: true }, 'to run again after OL2 is reset (the timer has already timed out)'),
    ),
    test(
      'Power loss',
      st('press PB1', { M1: true }),
      st('release PB1'),
      st('wait 6', { M2: true }),
      st('power off', { M1: false, TR: false, M2: false, ...L(false, false) }),
      st('power on', { M1: false, M2: false }, 'to stay off when power returns'),
    ),
  ];
  if (stations)
    t.push(
      test(
        'START2 at station 2',
        st('press PB3', { M1: true }, 'to energize when START2 is pressed'),
        st('release PB3', { M1: true }, 'to stay energized (sealed in)'),
        st('wait 5', { M2: true }),
        st('press PB4', { M1: false, M2: false }, 'to drop out when STOP2 is pressed'),
      ),
      test(
        'STOP2 beats both STARTs',
        st('press PB4'),
        st('press PB1', { M1: false }, 'to stay off while STOP2 is held'),
        st('press PB3', { M1: false }, 'to stay off while STOP2 is held'),
      ),
    );
  if (estop)
    t.push(
      test(
        'E-stop drops both',
        st('press PB1', { M1: true }),
        st('release PB1'),
        st('wait 6', { M2: true }),
        st('estop push', { M1: false, TR: false, M2: false, ...L(false, false) }, 'to drop out when the E-stop is pushed'),
        st('estop pull', { M1: false, M2: false }, 'to stay off after the E-stop is pulled out'),
      ),
    );
  return t;
};

export const NEW_LEVELS: LevelDef[] = [
  // ======================= 11 =======================
  {
    id: 11,
    title: 'Emergency Stop',
    kind: 'concept',
    topic: 'Maintained E-stop, NC, in series with the starter coil',
    lesson: [
      'An emergency stop is a red mushroom-head pushbutton with an NC contact. Unlike STOP, it is maintained: once pushed it latches open until someone pulls or twists it out. It sits in series with the starter coil so it can always drop the motor. A RUN lamp on its own L1–L2 rung is not in the E-stop path; it goes dark because the coil drops.',
      'Because this is three-wire control, resetting the E-stop does not restart the motor: someone has to press START. (On real machines E-stops are often wired through a safety relay; this print shows the basic series connection.)',
    ],
    newSyms: [{ key: 'ES1_NC', meaning: 'E-stop contact, NC. Mushroom head. Closed while pulled out; pushing latches it open until it is pulled or twisted out.' }],
    watchOut:
      'An NO contact in that slot would be open while the E-stop is pulled out, so the motor could not start at all. It would only run while the E-stop was pushed in, which is backwards.',
    requirements: [
      'START, STOP and the overload work as before.',
      'Pushing the E-stop drops M, and M cannot be started while it is latched.',
      'Pulling the E-stop out does not restart M. START must be pressed.',
    ],
    task: 'Put the E-stop contact in the empty slot at the left end of the rung. Then push the E-stop in the I/O panel, try START, and pull it out.',
    rungs: [rung([s('es'), s('stop'), par([s('start')], [s('hold')])], 'm', [s('ol')]), rung([s('aux')], 'pl1')],
    slots: [
      empty('es', 'ES1_NC', 'E-stop contact'),
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['ES1_NC', 'ES1_NO', 'PB2_STOP_NC'],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL'], ss: false, estop: true },
    tests: [REST({ M: false, PL1: false }), ...sealTests, ...olTests, ...estopTests],
    takeaway: 'The E-stop is NC and maintained, in series in the motor\'s control circuit. Pulling it out only re-arms the circuit; START still has to be pressed.',
    hints: [
      'Which contact must pass current in normal running, and be forced open when someone slams the button?',
      'The empty slot is in series with STOP. It needs the E-stop contact that is closed while the button is pulled out.',
    ],
  },

  // ======================= 12 =======================
  {
    id: 12,
    title: 'Control Relay',
    kind: 'concept',
    topic: 'Control relay CR · one command, other circuits',
    lesson: [
      'A control relay is a small relay whose contacts switch other control circuits, not motor power. Here the START/STOP station seals in CR, and a CR contact picks up the starter M.',
      'Shops use a CR when one command has to switch more circuits than the starter has spare contacts, or to keep the pushbutton circuit separate from the starter. The OL contact is in the CR rung so an overload drops the seal.',
    ],
    newSyms: [
      { key: 'COIL_CR', meaning: 'Coil of control relay CR. It switches control circuits, not motor power.' },
      { key: 'CR_NO', meaning: 'CR contact, NO. Closes when the CR coil is energized.' },
    ],
    watchOut:
      'If the OL only opened the M rung, CR would stay sealed in and M would restart by itself the moment the OL was reset.',
    requirements: [
      'START seals in CR, and CR picks up M.',
      'STOP and the overload drop CR and M.',
      'After a loss of power or an OL reset, nothing restarts by itself.',
    ],
    task: 'Two contacts are missing or wrong: the holding contact across START, and the contact that picks up M. Both follow CR.',
    rungs: [
      rung([s('stop'), par([s('start')], [s('hold')])], 'cr', [s('ol')]),
      rung([s('crm')], 'm'),
      rung([s('aux')], 'pl1'),
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      empty('hold', 'CR_NO', 'holding contact'),
      lock('cr', 'COIL_CR', 'CR coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      plant('crm', 'CR_NO', 'CR_NC', 'CR contact for M'),
      lock('m', 'COIL_M', 'M coil'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['CR_NO', 'CR_NO#2', 'M_NC'],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL'], ss: false },
    tests: [
      REST({ CR: false, M: false, PL1: false }),
      test(
        'START seals in CR and CR picks up M',
        st('press PB1', { CR: true, M: true, PL1: true }, 'to energize while START is held'),
        st('release PB1', { CR: true, M: true }, 'to stay energized (sealed in)'),
        st('press PB2', { CR: false, M: false, PL1: false }, 'to drop out when STOP is pressed'),
        st('release PB2', { CR: false, M: false }, 'to stay off until START is pressed again'),
      ),
      test(
        'STOP beats START',
        st('press PB1', { CR: true, M: true }),
        st('press PB2', { CR: false, M: false }, 'to drop out when STOP is pressed with START still held'),
        st('release PB1', { CR: false, M: false }, 'to stay off'),
      ),
      test(
        'Overload drops CR and M',
        st('press PB1', { CR: true, M: true }),
        st('release PB1', { CR: true, M: true }),
        st('trip', { CR: false, M: false }, 'to drop out when the overload trips'),
        st('press PB1', { CR: false, M: false }, 'to stay off while the overload is tripped'),
        st('release PB1'),
        st('reset', { CR: false, M: false }, 'to stay off after the overload is reset (START must be pressed)'),
        st('press PB1', { CR: true, M: true }, 'to start again after reset'),
      ),
      test(
        'Power loss',
        st('press PB1', { CR: true, M: true }),
        st('release PB1'),
        st('power off', { CR: false, M: false, PL1: false }),
        st('power on', { CR: false, M: false }, 'to stay off when power returns (it must not restart by itself)'),
      ),
    ],
    takeaway: 'A control relay is sealed in by the pushbutton circuit, and its contacts do the work: here, picking up M. Put the OL where it can drop the seal.',
    hints: [
      'Both empty or wrong contacts must close when the CR coil pulls in, and open when it drops out.',
      'The holding contact across START and the contact in the M rung are both CR contacts that are open at rest.',
    ],
  },

  // ======================= 13 =======================
  {
    id: 13,
    title: 'Float Switch',
    kind: 'concept',
    topic: 'Two-wire (maintained) control',
    lesson: [
      'Two-wire control uses a maintained pilot device (a float, pressure switch or thermostat) instead of pushbuttons. While its contact is closed the starter runs; when it opens the starter stops. No holding contact is needed.',
      'After a power loss it restarts by itself as soon as power returns if the contact is still closed. That is low-voltage release, not low-voltage protection, and it is what you want on a sump pump.',
    ],
    newSyms: [
      { key: 'FS1_NO', meaning: 'Float switch, NO: closes on rise. The text under the symbol always says which way it works.' },
      { key: 'FS1_NC', meaning: 'Float switch, NC: opens on rise (closed when the level is low).' },
    ],
    watchOut: 'A float that opens on rise would run the pump with the pit empty and stop it as the water comes up.',
    requirements: [
      'The pump runs when the tank level is HIGH and stops when it is LOW.',
      'A tripped overload stops it.',
      'If control power comes back with the level still HIGH, the pump restarts by itself. That is expected for two-wire control.',
    ],
    task: 'This sump pump print has the float drawn backwards. Put the right float contact in the slot, then change the tank level in the I/O panel.',
    rungs: [rung([s('fs')], 'm', [s('ol')]), rung([s('aux')], 'pl1')],
    slots: [
      plant('fs', 'FS1_NO', 'FS1_NC', 'float switch'),
      lock('m', 'COIL_M', 'M coil (pump)'),
      lock('ol', 'OL_NC', 'overload contact'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['FS1_NO', 'M_NO'],
    devices: { pbs: [], ols: ['OL'], ss: false, float: true },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'Pump follows the float',
        st('level HIGH', { M: true, PL1: true }, 'to energize when the level is high'),
        st('level LOW', { M: false, PL1: false }, 'to drop out when the level is low'),
        st('level HIGH', { M: true }, 'to energize again when the level rises again'),
      ),
      test(
        'Overload',
        st('level HIGH', { M: true }),
        st('trip', { M: false, PL1: false }, 'to drop out when the overload trips'),
        st('level LOW', { M: false }),
        st('level HIGH', { M: false }, 'to stay off while the overload is tripped'),
        st('reset', { M: true }, 'to run again after the overload is reset (the level is still high)'),
      ),
      test(
        'Power loss',
        st('level HIGH', { M: true }),
        st('power off', { M: false, PL1: false }),
        st('power on', { M: true, PL1: true }, 'to restart by itself when power returns (two-wire control, level still high)'),
      ),
    ],
    takeaway: 'Two-wire control: a maintained contact runs the starter directly. There is no seal-in, so the starter restarts by itself when power returns.',
    hints: [
      'Think about what the float contact does as the water rises. Which way must it act for the pump to run at high level?',
      'The float in the slot is the wrong way round. Swap it for the one that closes on rise.',
    ],
  },

  // ======================= 14 =======================
  {
    id: 14,
    title: 'Forward and Reverse',
    kind: 'concept',
    topic: 'Reversing starter · two coils · electrical interlock',
    lesson: [
      'To reverse a three-phase motor, the reversing starter swaps two of the line leads, so F and R must never be closed at the same time. That would put a phase-to-phase short across the line.',
      'The electrical interlock is an NC auxiliary contact of each starter wired in series with the other starter\'s coil: when F is in, R\'s rung is held open, and vice versa. Reversing starters also have a mechanical interlock between the two contactors. With this circuit you press STOP before changing direction.',
    ],
    newSyms: [
      { key: 'COIL_F', meaning: 'Coil of the forward contactor F. R is drawn the same way for reverse.' },
      { key: 'F_NC', meaning: 'F auxiliary contact 21-22, NC. Opens when F pulls in. R has the same kind of contact.' },
      { key: 'PB5_FWD_NO', meaning: 'FWD pushbutton, NO. REV looks the same.' },
    ],
    watchOut:
      'An interlock contact from the coil\'s own starter (F NC in the F rung) would make that starter chatter: F pulls in, its own NC contact opens, and F drops out again.',
    requirements: [
      'FWD starts and seals in F. REV starts and seals in R.',
      'Pressing the other direction while running does nothing. Press STOP first.',
      'F and R are never energized together.',
      'STOP and the overload drop either direction.',
    ],
    task: 'STOP and the overload are shared by both rungs. Add the two interlock contacts, one in each rung, then try FWD and REV in the I/O panel.',
    rungs: [reversingGroup([s('stop')])],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('fwd', 'PB5_FWD_NO', 'FWD pushbutton'),
      lock('holdF', 'F_NO', 'F holding contact'),
      empty('ilF', 'R_NC', 'F rung interlock'),
      lock('mF', 'COIL_F', 'F coil'),
      lock('rev', 'PB6_REV_NO', 'REV pushbutton'),
      lock('holdR', 'R_NO', 'R holding contact'),
      empty('ilR', 'F_NC', 'R rung interlock'),
      lock('mR', 'COIL_R', 'R coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: ['R_NC', 'F_NC', 'R_NO', 'F_NO'],
    devices: { pbs: ['PB2', 'PB5', 'PB6'], ols: ['OL'], ss: false },
    tests: reversingTests(false, false),
    takeaway: 'Each starter\'s NC contact sits in series with the other starter\'s coil. With one direction in, the other direction\'s rung is held open.',
    hints: [
      'Each rung needs a contact that opens when the OTHER starter pulls in. Which starter\'s contact goes where?',
      'The F rung needs an NC contact that follows R, and the R rung needs an NC contact that follows F.',
    ],
  },

  // ======================= 15 =======================
  {
    id: 15,
    title: 'Reverse Callback',
    kind: 'practice',
    symptom:
      'FWD only runs while I hold it. REV does nothing from a stop. If I hit REV while I\'m holding FWD, the starter bangs and chatters.',
    requirements: [
      'FWD starts and seals in F. REV starts and seals in R.',
      'Pressing the other direction while running does nothing. Press STOP first.',
      'F and R are never energized together.',
      'STOP and the overload drop either direction.',
    ],
    task: 'Find what is drawn wrong in the reversing circuit, fix the print, then Verify.',
    rungs: [reversingGroup([s('stop')])],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('fwd', 'PB5_FWD_NO', 'FWD pushbutton'),
      plant('holdF', 'F_NO', 'R_NO', 'F holding contact'),
      lock('ilF', 'R_NC', 'F rung interlock'),
      lock('mF', 'COIL_F', 'F coil'),
      lock('rev', 'PB6_REV_NO', 'REV pushbutton'),
      lock('holdR', 'R_NO', 'R holding contact'),
      plant('ilR', 'F_NC', 'F_NO#2', 'R rung interlock'),
      lock('mR', 'COIL_R', 'R coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: ['F_NO', 'F_NC', 'R_NC', 'PB6_REV_NC'],
    devices: { pbs: ['PB2', 'PB5', 'PB6'], ols: ['OL'], ss: false },
    tests: reversingTests(false, false),
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB5', { F: true, R: false }),
        st('release PB5', { F: false, R: false }, 'F drops out (it does not seal in)'),
        st('press PB6', { F: false, R: false }, 'REV does nothing from a stop'),
        st('release PB6'),
        st('press PB5', { F: true }),
        st('press PB6', { chatter: true }, 'the starter chatters'),
      ],
    },
    takeaway: 'Check each contact against its job: a holding contact follows its own coil, and an interlock contact is NC and follows the other starter.',
    hints: [
      'Two contacts are wrong. One is a holding contact that follows the wrong starter. One is an interlock with the wrong form.',
      'F needs its own NO contact across FWD. The R rung needs an NC contact that follows F.',
    ],
  },

  // ======================= 16 =======================
  {
    id: 16,
    title: 'Hand-Off-Auto',
    kind: 'concept',
    topic: 'HOA selector switch',
    lesson: [
      'A Hand-Off-Auto selector is a three-position maintained switch. In HAND it runs the load directly. In OFF nothing runs. In AUTO it hands control to an automatic pilot device, here the float.',
      'The X marks in the little table under the symbol show which position closes each contact.',
    ],
    newSyms: [
      { key: 'HOA_HAND', meaning: 'HOA contact closed only in HAND. The X under H marks it.' },
      { key: 'HOA_AUTO', meaning: 'HOA contact closed only in AUTO. The X under A marks it.' },
    ],
    watchOut:
      'HAND bypasses the float, so in HAND nothing stops the pump on low level. Only the overload still protects the motor. Someone has to watch it.',
    requirements: [
      'HAND runs the pump regardless of level.',
      'OFF never runs it.',
      'AUTO runs it when the float says HIGH.',
      'The overload trips it in every position.',
    ],
    task: 'Place the HAND and AUTO contacts. HAND stands alone; AUTO is in series with the float. Then try all three HOA positions and both tank levels.',
    rungs: pumpRungs(),
    slots: pumpSlots(
      empty('hand', 'HOA_HAND', 'HAND contact'),
      lock('fs', 'FS1_NO', 'float switch'),
      empty('auto', 'HOA_AUTO', 'AUTO contact'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
    ),
    bin: ['HOA_HAND', 'HOA_AUTO', 'FS1_NC', 'M_NO'],
    devices: { pbs: [], ols: ['OL'], ss: false, hoa: true, float: true },
    tests: hoaTests,
    takeaway: 'HAND is a direct path, AUTO is in series with the automatic device, and OFF opens both.',
    hints: [
      'One branch should run the pump with no other conditions. The other should need the float too.',
      'The branch that has the float in it takes the AUTO contact. The lone branch takes HAND.',
    ],
  },

  // ======================= 17 =======================
  {
    id: 17,
    title: 'Sequence Start',
    kind: 'concept',
    topic: 'Permissive contact between two motors',
    lesson: [
      'Conveyors and feeders are often started in sequence so material is not dumped onto a stopped belt. A permissive is a contact that must be closed before a rung can work. Here it is an NO auxiliary contact of M1 in series in the M2 rung.',
      'Because it sits outside the START/holding branch, losing M1 also drops M2.',
    ],
    newSyms: [
      { key: 'M1_NO', meaning: 'Auxiliary contact of starter M1, NO. Closes while M1 is energized.' },
      { key: 'OL1_NC', meaning: 'Overload contact 95-96 of OL1, NC. Each motor has its own overload relay.' },
      { key: 'PB7_M2START_NO', meaning: 'START pushbutton for motor M2, NO.' },
    ],
    watchOut:
      'If the M1 contact were only in series with M2 START, M2 would need M1 to start but would keep running after M1 stopped.',
    requirements: [
      'M2 cannot start unless M1 is running.',
      'If M1 stops (STOP or an OL1 trip), M2 stops too.',
      'M2\'s own STOP and OL2 stop only M2.',
    ],
    task: 'Add the permissive contact to the M2 rung, in series with the whole START/holding branch.',
    rungs: [m1Rung(), m2Rung()],
    slots: twoMotorSlots(empty('perm', 'M1_NO', 'permissive contact')),
    bin: ['M1_NO', 'M1_NC', 'M2_NO'],
    devices: { pbs: ['PB1', 'PB2', 'PB7', 'PB8'], ols: ['OL1', 'OL2'], ss: false },
    tests: sequenceTests(false, false),
    takeaway: 'A permissive is an NO contact of the first motor in series in the second rung, outside its holding branch.',
    hints: [
      'The empty slot is in series in the M2 rung. Which motor must be running before M2 may run?',
      'It is an NO auxiliary contact that follows M1.',
    ],
  },

  // ======================= 18 =======================
  {
    id: 18,
    title: 'Time Delay',
    kind: 'concept',
    topic: 'On-delay timer TR · timed contacts',
    lesson: [
      'An on-delay timer (time delay on energization) starts timing when its coil is energized. When the preset runs out, its timed contacts change: NOTC (normally open, timed closed) closes and NCTO (normally closed, timed open) opens.',
      'When the coil drops out they go back right away and the time resets. Here TR follows M1, and its NOTC contact starts M2 five seconds later. Arc symbols for timed contacts vary between drawings, so go by the NOTC / NCTO text.',
    ],
    newSyms: [
      { key: 'COIL_TR', meaning: 'Coil of on-delay timer TR, preset 5 s.' },
      { key: 'TR_NOTC', meaning: 'Timed contact, NOTC: normally open, timed closed. The arc marks it as timed; the text is what counts.' },
      { key: 'TR_NCTO', meaning: 'Timed contact, NCTO: normally closed, timed open.' },
    ],
    watchOut:
      'The NCTO contact there would start M2 immediately (even before M1) and shut it off five seconds after M1 started. When M1 and TR drop out, that contact closes again and M2 restarts.',
    requirements: [
      'START runs M1. M2 starts 5 s after M1.',
      'STOP drops both, and TR resets.',
      'An OL1 trip drops both. An OL2 trip drops only M2.',
    ],
    task: 'Put the right TR contact in the M2 rung. Run M1 from the I/O panel and watch the TR readout count to 5.',
    timerPreset: 5,
    rungs: [
      rung([s('stop'), par([s('start')], [s('hold')])], 'm1', [s('ol1')]),
      rung([s('aux')], 'trc'),
      rung([s('tr')], 'm2', [s('ol2')]),
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M1_NO', 'holding contact'),
      lock('m1', 'COIL_M1', 'M1 coil'),
      lock('ol1', 'OL1_NC', 'M1 overload contact'),
      lock('aux', 'M1_NO', 'timer rung contact'),
      lock('trc', 'COIL_TR', 'TR coil'),
      empty('tr', 'TR_NOTC', 'timed contact'),
      lock('m2', 'COIL_M2', 'M2 coil'),
      lock('ol2', 'OL2_NC', 'M2 overload contact'),
    ],
    bin: ['TR_NOTC', 'TR_NCTO', 'M1_NO'],
    devices: { pbs: ['PB1', 'PB2'], ols: ['OL1', 'OL2'], ss: false, timer: true },
    tests: timerRunTests(false, false, false),
    takeaway: 'An on-delay timer\'s NOTC contact closes only after its coil has been energized for the full preset, and resets the moment the coil drops.',
    hints: [
      'M2 must wait. Which contact is open at first and closes only after the delay?',
      'The M2 rung needs the timed contact that is normally open and closes after TR times out (NOTC).',
    ],
  },

  // ======================= 19 =======================
  {
    id: 19,
    title: 'Conveyor Line Callback',
    kind: 'practice',
    symptom:
      'Conveyor 2 starts fine with conveyor 1 stopped, and it quits as soon as conveyor 1 starts. The M2 RUN light comes on with conveyor 1 even when conveyor 2 is off.',
    requirements: [
      'M2 cannot start unless M1 is running, and stops when M1 stops.',
      'The E-stop drops both and neither restarts when it is pulled out.',
      'STOP and OL1 act on M1 (and so on M2). The M2 STOP and OL2 stop only M2.',
      'PL1 lights with M1 and PL2 lights with M2.',
    ],
    task: 'Two things were mis-drawn. Find them, fix the print, then Verify.',
    rungs: [
      { pre: [s('es')], rungs: [m1Rung(), m2Rung()], post: [] } as Group,
      rung([s('l1')], 'pl1'),
      rung([s('pl2c')], 'pl2'),
    ],
    slots: [
      lock('es', 'ES1_NC', 'E-stop contact'),
      ...twoMotorSlots(plant('perm', 'M1_NO', 'M1_NC', 'permissive contact')),
      lock('l1', 'M1_NO', 'M1 RUN lamp contact'),
      lock('pl1', 'PL1_M1RUN', 'M1 RUN lamp'),
      plant('pl2c', 'M2_NO', 'M1_NO#2', 'M2 RUN lamp contact'),
      lock('pl2', 'PL2_M2RUN', 'M2 RUN lamp'),
    ],
    bin: ['M1_NO', 'M2_NO', 'M2_NC', 'ES1_NO'],
    devices: { pbs: ['PB1', 'PB2', 'PB7', 'PB8'], ols: ['OL1', 'OL2'], ss: false, estop: true },
    tests: sequenceTests(true, true),
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB7', { M1: false, M2: true }, 'conveyor 2 starts with conveyor 1 stopped'),
        st('release PB7', { M2: true }),
        st('press PB1', { M1: true, M2: false }, 'conveyor 2 quits as soon as conveyor 1 starts'),
        st('release PB1', { M1: true, M2: false, PL2: true }, 'PL2 lit with M2 off'),
      ],
    },
    takeaway: 'A permissive needs an NO contact of the motor it depends on, and each lamp follows its own motor.',
    hints: [
      'Compare the contact in the M2 rung that checks M1, and the contact feeding the M2 RUN lamp, with what each should follow.',
      'The permissive must close when M1 runs. The M2 lamp must follow M2, not M1.',
    ],
  },

  // ======================= 20 =======================
  {
    id: 20,
    title: 'Sump Pump in Hand',
    kind: 'practice',
    symptom:
      'In HAND the pump won\'t run. In AUTO it runs all the time, even with the pit empty. The RUN light is on whenever the pump is off.',
    requirements: [
      'HAND runs the pump regardless of level.',
      'OFF never runs it.',
      'AUTO runs it when the float says HIGH.',
      'The overload trips it in every position.',
      'The RUN light is lit only while the pump is running.',
    ],
    task: 'Three things were mis-drawn. Find them, fix the print, then Verify.',
    rungs: pumpRungs(),
    slots: pumpSlots(
      plant('hand', 'HOA_HAND', 'HOA_AUTO', 'HAND contact'),
      plant('fs', 'FS1_NO', 'FS1_NC', 'float switch'),
      lock('auto', 'HOA_AUTO', 'AUTO contact'),
      plant('aux', 'M_NO', 'M_NC', 'RUN lamp contact'),
    ),
    bin: ['HOA_HAND', 'FS1_NO', 'M_NO', 'OL_NO'],
    devices: { pbs: [], ols: ['OL'], ss: false, hoa: true, float: true },
    tests: hoaTests,
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M: false, PL1: true }, 'RUN light on with the pump off'),
        st('hoa HAND', { M: false }, 'the pump does not run in HAND'),
        st('hoa AUTO', { M: true, PL1: false }, 'the pump runs in AUTO with the pit empty'),
        st('level HIGH', { M: true }),
        st('level LOW', { M: true }, 'the pump keeps running with the pit empty'),
      ],
    },
    takeaway: 'Check the HAND and AUTO contacts, the float direction, and the lamp contact one at a time against what each should do.',
    hints: [
      'There are three wrong symbols: one HOA contact, the float, and the lamp contact.',
      'HAND needs the HAND contact. The float must close on rise. The lamp contact must close when M pulls in.',
    ],
  },

  // ======================= 21 =======================
  {
    id: 21,
    title: 'Reversing Conveyor',
    kind: 'practice',
    symptom:
      'The E-stop doesn\'t stop the conveyor, only STOP works. The REV button does nothing, and the REV light comes on while it runs forward. There is an empty spot in the reverse rung where the interlock should be.',
    requirements: [
      'FWD starts and seals in F. REV starts and seals in R. The other direction is ignored while running.',
      'F and R are never energized together.',
      'The E-stop, STOP and the overload drop either direction. Pulling the E-stop out does not restart it.',
      'PL3 FWD lights with F and PL4 REV lights with R.',
    ],
    task: 'Find what is missing or drawn wrong, fix the print, then Verify.',
    rungs: [
      reversingGroup([s('es'), s('stop')]),
      rung([s('auxF')], 'pl3'),
      rung([s('pl4c')], 'pl4'),
    ],
    slots: [
      plant('es', 'ES1_NC', 'PB2_STOP_NC', 'E-stop contact'),
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('fwd', 'PB5_FWD_NO', 'FWD pushbutton'),
      lock('holdF', 'F_NO', 'F holding contact'),
      lock('ilF', 'R_NC', 'F rung interlock'),
      lock('mF', 'COIL_F', 'F coil'),
      lock('rev', 'PB6_REV_NO', 'REV pushbutton'),
      lock('holdR', 'R_NO', 'R holding contact'),
      empty('ilR', 'F_NC', 'R rung interlock'),
      lock('mR', 'COIL_R', 'R coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      lock('auxF', 'F_NO', 'FWD lamp contact'),
      lock('pl3', 'PL3_FWD', 'FWD lamp'),
      plant('pl4c', 'R_NO', 'F_NO#2', 'REV lamp contact'),
      lock('pl4', 'PL4_REV', 'REV lamp'),
    ],
    bin: ['ES1_NC', 'F_NC', 'R_NO', 'R_NC', 'F_NO'],
    devices: { pbs: ['PB2', 'PB5', 'PB6'], ols: ['OL'], ss: false, estop: true },
    tests: reversingTests(true, true),
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB5', { F: true, PL3: true, PL4: true }, 'running forward with the REV light on'),
        st('release PB5', { F: true }),
        st('estop push', { F: true }, 'the E-stop does not stop it'),
        st('press PB2', { F: false }, 'STOP does'),
        st('release PB2'),
        st('press PB6', { R: false, F: false }, 'REV does nothing'),
      ],
    },
    takeaway: 'The E-stop belongs in the shared series line, each interlock follows the other starter, and each lamp follows its own contactor.',
    hints: [
      'Three places: the E-stop slot holds a STOP button, the reverse rung has an empty interlock, and one lamp contact follows the wrong starter.',
      'The shared line needs the E-stop contact. The R rung needs an NC contact that follows F. The REV lamp needs an NO contact that follows R.',
    ],
  },

  // ======================= 22 =======================
  {
    id: 22,
    title: 'Timed Start, Two Stations',
    kind: 'practice',
    symptom:
      'Conveyor 1 will not start from anything I press. Conveyor 2 runs by itself as soon as control power comes on, and only the E-stop will stop it. Pulling the E-stop out starts conveyor 2 again. STOP2 doesn\'t do anything.',
    requirements: [
      'Either START starts M1 and it seals in. Either STOP (and the E-stop, and OL1) stops it.',
      'M2 starts 5 s after M1 and stops with it.',
      'OL2 drops only M2. The E-stop drops everything and nothing restarts when it is pulled out.',
      'PL1 lights with M1 and PL2 lights with M2.',
    ],
    task: 'Several things were mis-drawn or left out. Find them, fix the print, then Verify.',
    timerPreset: 5,
    rungs: [
      {
        pre: [s('es')],
        rungs: [
          rung([s('stop'), s('s2'), par([s('start')], [s('st2')], [s('hold')])], 'm1', [s('ol1')]),
          rung([s('aux')], 'trc'),
          rung([s('tr')], 'm2', [s('ol2')]),
        ],
        post: [],
      } as Group,
      rung([s('l1')], 'pl1'),
      rung([s('l2')], 'pl2'),
    ],
    slots: [
      lock('es', 'ES1_NC', 'E-stop contact'),
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      empty('s2', 'PB4_STOP2_NC', 'STOP2 position'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      plant('st2', 'PB3_START2_NO', 'PB4_STOP2_NC', 'START2 position'),
      lock('hold', 'M1_NO', 'M1 holding contact'),
      lock('m1', 'COIL_M1', 'M1 coil'),
      lock('ol1', 'OL1_NC', 'M1 overload contact'),
      lock('aux', 'M1_NO', 'timer rung contact'),
      lock('trc', 'COIL_TR', 'TR coil'),
      plant('tr', 'TR_NOTC', 'TR_NCTO', 'timed contact'),
      lock('m2', 'COIL_M2', 'M2 coil'),
      lock('ol2', 'OL2_NC', 'M2 overload contact'),
      lock('l1', 'M1_NO', 'M1 RUN lamp contact'),
      lock('pl1', 'PL1_M1RUN', 'M1 RUN lamp'),
      lock('l2', 'M2_NO', 'M2 RUN lamp contact'),
      lock('pl2', 'PL2_M2RUN', 'M2 RUN lamp'),
    ],
    bin: ['PB3_START2_NO', 'PB4_STOP2_NO', 'TR_NOTC', 'M2_NC'],
    devices: { pbs: ['PB1', 'PB2', 'PB3', 'PB4'], ols: ['OL1', 'OL2'], ss: false, estop: true, timer: true },
    tests: timerRunTests(true, true, true),
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M1: false, M2: true }, 'conveyor 2 runs as soon as control power is on'),
        st('press PB1', { M1: false }, 'START does nothing'),
        st('release PB1'),
        st('press PB3', { M1: false }, 'START2 does nothing'),
        st('release PB3'),
        st('press PB4', { M2: true }, 'STOP2 does nothing'),
        st('release PB4'),
        st('press PB2', { M2: true }, 'STOP does not stop conveyor 2'),
        st('release PB2'),
        st('estop push', { M2: false }, 'the E-stop stops it'),
        st('estop pull', { M1: false, M2: true }, 'pulling the E-stop out starts conveyor 2 again'),
      ],
    },
    takeaway: 'Check every position against its job: STOP2 in series, START2 in parallel, and a timed contact that closes after the delay.',
    hints: [
      'Look for a series position that is empty, a parallel branch holding a contact that is closed at rest, and a timed contact of the wrong kind.',
      'STOP2 (NC) belongs in series after STOP. START2 (NO) goes in the parallel branch. The M2 rung needs NOTC.',
    ],
  },
];
