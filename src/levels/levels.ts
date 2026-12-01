import { CARDS } from '../engine/cards';
import type { Node, Rung, SlotDef } from '../engine/types';
import type { LevelDef, Step, TestDef } from './types';

// ---------- small authoring helpers ----------
const s = (id: string): Node => ({ slot: id });
const par = (...branches: Node[][]): Node => ({ par: branches });

const lock = (id: string, ref: string, label: string): SlotDef => ({
  id,
  ref,
  locked: true,
  label,
  role: CARDS[ref].role,
});
const empty = (id: string, ref: string, label: string): SlotDef => ({
  id,
  ref,
  label,
  role: CARDS[ref].role,
});
const plant = (id: string, ref: string, start: string, label: string): SlotDef => ({
  id,
  ref,
  start,
  label,
  role: CARDS[ref].role,
});

type Exp = NonNullable<Step['expect']>;
const st = (a: string, expect?: Exp, why?: string): Step => ({ a, expect, why });
const test = (name: string, ...steps: Step[]): TestDef => ({ name, steps });

const REST = (exp: Exp = { M: false }) =>
  test('At rest', st('wait', exp, 'to be de-energized with nothing pressed'));

// ---------- reusable tests ----------
const sealTests: TestDef[] = [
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

const olTests: TestDef[] = [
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

// ---------- the shared three-wire motor rung (WO#4 onward) ----------
const motorRung = (): Rung => ({
  cond: [s('stop'), par([s('start')], [s('hold')])],
  load: 'm',
  post: [s('ol')],
});
const runLightRung = (): Rung => ({ cond: [s('aux')], load: 'pl1', post: [] });

export const LEVELS: LevelDef[] = [
  // ======================= 1 =======================
  {
    id: 1,
    title: 'Push to Run',
    kind: 'concept',
    topic: 'Reading a print · NO pushbutton · coil',
    lesson: [
      'An elementary (ladder) diagram shows how the control circuit works, not where the parts sit in the panel. Current flows from the left rail (L1) through the closed devices on a rung to the load, and on to the right rail (L2). A load energizes only when that path is complete.',
      'Control devices go on the left and the load (here the coil of motor starter M) goes on the right, next to L2. A normally open (NO) pushbutton is open at rest and closes only while pressed: "normal" means at rest, not energized. On prints where control power comes from a control transformer, the rails are often marked X1 and X2.',
    ],
    newSyms: [
      { key: 'PB1_START_NO', meaning: 'NO pushbutton. Open at rest; the bar drops onto the terminals only while pressed.' },
      { key: 'COIL_M', meaning: 'Coil of motor starter M. Current through it pulls the starter in and the motor runs.' },
    ],
    watchOut: 'An NC button here would run M all the time and stop it only while someone pressed the button.',
    requirements: ['M is energized only while START is held.'],
    task: 'Drag the right START button into the empty slot. Then hold START in the I/O panel and watch the current path light up. When it behaves, press Verify.',
    rungs: [{ cond: [s('start')], load: 'm', post: [] }],
    slots: [empty('start', 'PB1_START_NO', 'START pushbutton'), lock('m', 'COIL_M', 'M coil')],
    bin: ['PB1_START_NC', 'PB1_START_NO'],
    devices: { pbs: ['PB1'], ol: false, ss: false },
    tests: [
      REST(),
      test(
        'Hold START',
        st('press PB1', { M: true }, 'to be energized while START is held'),
        st('release PB1', { M: false }, 'to drop out when START is released'),
      ),
    ],
    takeaway: 'A load energizes only when a complete path of closed contacts links L1 to L2. An NO button closes only while it is pressed.',
    hints: [
      'Think about the button at rest. What state must it be in so M stays off until someone presses it?',
      'The START slot needs a button that is open at rest. Look at which bar is touching the terminals.',
    ],
  },

  // ======================= 2 =======================
  {
    id: 2,
    title: 'Stop Is Normally Closed',
    kind: 'concept',
    topic: 'NC pushbutton · series = all must be closed',
    lesson: [
      'Devices in series must all be closed for current to flow; any one of them opening stops it. A normally closed (NC) pushbutton passes current at rest and opens when pressed, which is why STOP buttons are NC.',
      'That is also fail-safe: if a stop wire breaks or comes loose, the circuit opens and the motor stops, instead of becoming a motor nobody can stop.',
    ],
    newSyms: [
      { key: 'PB2_STOP_NC', meaning: 'NC pushbutton. Closed at rest; pressing it opens the path.' },
    ],
    watchOut: 'An NO STOP in series means you would have to hold STOP down just to run.',
    requirements: ['M runs while START is held.', 'Pressing STOP drops M out even with START held.'],
    task: 'STOP was drawn with the wrong button. Swap in the right one, then test with START and STOP in the I/O panel.',
    rungs: [{ cond: [s('stop'), s('start')], load: 'm', post: [] }],
    slots: [
      plant('stop', 'PB2_STOP_NC', 'PB2_STOP_NO', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('m', 'COIL_M', 'M coil'),
    ],
    bin: ['PB2_STOP_NC', 'PB1_START_NC'],
    devices: { pbs: ['PB1', 'PB2'], ol: false, ss: false },
    tests: [
      REST(),
      test(
        'START runs',
        st('press PB1', { M: true }, 'to be energized while START is held'),
        st('release PB1', { M: false }, 'to drop out when START is released'),
      ),
      test(
        'STOP stops',
        st('press PB1', { M: true }),
        st('press PB2', { M: false }, 'to drop out when STOP is pressed with START still held'),
        st('release PB2', { M: true }, 'to run again once STOP is released (START is still held)'),
        st('release PB1', { M: false }),
      ),
    ],
    takeaway: 'Series devices must all be closed. STOP is NC so that any break in the stop circuit stops the motor.',
    hints: [
      'Check the STOP slot. Should STOP be open or closed when nobody is touching it?',
      'The button in the STOP slot is the wrong form. Swap it for the one with the bar touching the terminals.',
    ],
  },

  // ======================= 3 =======================
  {
    id: 3,
    title: 'Seal It In',
    kind: 'concept',
    topic: 'Holding contact · parallel branch · three-wire control',
    lesson: [
      'Paths in parallel give current another way through: either one closed is enough. An auxiliary contact on the M starter (terminals 13-14) closes when M pulls in. Wired across START, it holds M in after you let go.',
      'This is three-wire control, and it gives low-voltage protection: if power drops, M drops out and will not restart by itself when power returns. Two-wire control (a maintained switch or float) would restart automatically.',
    ],
    newSyms: [
      { key: 'M_NO', meaning: 'Auxiliary contact of starter M, 13-14, NO. Closes whenever the M coil is energized.' },
    ],
    watchOut: 'An NC M contact across START is closed at rest, so the coil pulls in by itself; then the contact opens and drops it out again. The starter chatters and never holds.',
    requirements: [
      'Press and release START: M stays energized.',
      'STOP drops M out.',
      'After a loss of control power, M stays off until START is pressed again.',
    ],
    task: 'Put the holding contact in the empty slot, in parallel with START. Press and release START, then cut control power and bring it back.',
    rungs: [{ cond: [s('stop'), par([s('start')], [s('hold')])], load: 'm', post: [] }],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      empty('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
    ],
    bin: ['M_NC', 'PB1_START_NO#2', 'M_NO', 'PB2_STOP_NC#2'],
    devices: { pbs: ['PB1', 'PB2'], ol: false, ss: false },
    tests: [REST(), ...sealTests],
    takeaway: 'An M auxiliary contact (13-14) in parallel with START seals M in. Three-wire control also drops out on power loss and will not restart by itself.',
    hints: [
      'What has to change state at the instant M pulls in, so it can keep M energized by itself?',
      'The empty slot is in parallel with START. It needs a contact that follows the M coil.',
    ],
  },

  // ======================= 4 =======================
  {
    id: 4,
    title: 'Overload Protection',
    kind: 'concept',
    topic: 'Overload relay contact 95-96',
    lesson: [
      'The overload relay (OL) senses motor current. If the motor draws too much current for too long, the relay trips and opens its NC control contact (95-96). That de-energizes the coil and stops the motor.',
      'The OL contact is usually drawn to the right of the coil, next to L2, and it is NC so the circuit is fail-safe. Many overload relays also have an NO contact (97-98) that closes on trip, used for an alarm or light.',
    ],
    newSyms: [
      { key: 'OL_NC', meaning: 'Overload contact 95-96, NC. Opens when the overload trips; stays open until reset.' },
      { key: 'OL_NO', meaning: 'Overload contact 97-98, NO. Closes on trip. For an alarm or light, not for the motor circuit.' },
    ],
    watchOut: 'With 97-98 in series, the motor could not run at all until the overload had already tripped.',
    requirements: [
      'Everything from the last print still works.',
      'Tripping the OL drops M out, and M cannot be restarted until the OL is reset.',
      'After the OL is reset, M stays off until START is pressed.',
    ],
    task: 'Place the right overload contact in the empty slot beside L2. Then use Trip OL and Reset OL in the I/O panel.',
    rungs: [motorRung()],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      empty('ol', 'OL_NC', 'overload contact'),
    ],
    bin: ['OL_NO', 'M_NC', 'OL_NC'],
    devices: { pbs: ['PB1', 'PB2'], ol: true, ss: false },
    tests: [REST(), ...sealTests, ...olTests],
    takeaway: 'The OL contact (95-96) is NC and sits in series with the coil. A trip opens it, and it stays open until the relay is reset.',
    hints: [
      'Which contact must be closed during normal running, and open only when the relay trips?',
      'The empty slot is in series with the coil. It needs the OL contact that is closed at rest.',
    ],
  },

  // ======================= 5 =======================
  {
    id: 5,
    title: "Won't Stay Running",
    kind: 'practice',
    symptom:
      'Pressing START does nothing. The tech who wired it says he "had to hold STOP to get it to do anything, and then it buzzed."',
    requirements: [
      'START starts M and it seals in.',
      'STOP drops M out.',
      'Tripping the OL drops M out and blocks a restart until reset.',
      'Control power loss: M stays off until START is pressed.',
    ],
    task: 'Find what is drawn wrong, fix the print, then Verify.',
    rungs: [motorRung()],
    slots: [
      plant('stop', 'PB2_STOP_NC', 'PB2_STOP_NO', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      plant('hold', 'M_NO', 'M_NC', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
    ],
    bin: ['PB2_STOP_NC', 'M_NO', 'OL_NO', 'PB1_START_NC'],
    devices: { pbs: ['PB1', 'PB2'], ol: true, ss: false },
    tests: [REST(), ...sealTests, ...olTests],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('press PB1', { M: false }, 'to stay off (START does nothing)'),
        st('release PB1'),
        st('press PB2', { chatter: true, M: false }),
        st('release PB2', { chatter: false, M: false }),
      ],
    },
    takeaway: 'Check each device against its job: STOP is NC in series, the holding contact is an NO M contact in parallel with START.',
    hints: [
      'Two symbols are wrong. One is on the STOP side, one is across START. Compare each one to its job.',
      'Start with the STOP slot: at rest, it must pass current. Then the contact across START must close when M pulls in, not open.',
    ],
  },

  // ======================= 6 =======================
  {
    id: 6,
    title: 'Run Light',
    kind: 'concept',
    topic: 'Pilot light as a load on its own rung',
    lesson: [
      'A pilot light is a load, just like a coil, so it gets its own rung with its own path to L2. An NO auxiliary contact of M closes when M pulls in, so the light shows the starter is energized.',
      'Loads are connected in parallel (separate rungs), never in series. Two loads in series would split the voltage and neither would work right. Note that the light proves the starter coil pulled in, not that the motor is actually turning.',
    ],
    newSyms: [
      { key: 'PL1_RUN', meaning: 'Pilot light (a lamp with rays). A load: lit when current flows through it.' },
    ],
    watchOut: 'An NC M contact would light the RUN lamp while the motor is stopped.',
    requirements: ['PL1 RUN is lit whenever M is energized, and off otherwise.'],
    task: 'Build rung 2: a contact slot and a load slot. Run the motor from the I/O panel and watch the lamp.',
    rungs: [motorRung(), { cond: [s('c2')], load: 'pl1', post: [] }],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      empty('c2', 'M_NO', 'rung 2 contact'),
      empty('pl1', 'PL1_RUN', 'rung 2 lamp'),
    ],
    bin: ['M_NC', 'COIL_CR', 'PL1_RUN', 'M_NO', 'OL_NO'],
    devices: { pbs: ['PB1', 'PB2'], ol: true, ss: false },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'Lamp follows M',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1', { M: true, PL1: true }),
        st('press PB2', { M: false, PL1: false }),
      ),
      test(
        'Overload',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1'),
        st('trip', { M: false, PL1: false }),
      ),
      test(
        'Power loss',
        st('press PB1', { PL1: true }),
        st('release PB1'),
        st('power off', { M: false, PL1: false }),
        st('power on', { M: false, PL1: false }),
      ),
      ...sealTests,
    ],
    takeaway: 'A pilot light is a load on its own rung, driven by an NO M auxiliary contact. Loads go in parallel, never in series.',
    hints: [
      'Rung 2 needs a contact that closes when M pulls in, and a load that shows it.',
      'Put the M contact that closes with the coil on the left, and the RUN pilot light next to L2.',
    ],
  },

  // ======================= 7 =======================
  {
    id: 7,
    title: 'Stopped Light Too',
    kind: 'practice',
    symptom:
      'Panel has RUN and STOPPED lights. They are backwards: STOPPED is on while it runs, and RUN is on when it is off.',
    requirements: [
      'PL1 RUN is lit when M is energized.',
      'PL2 STOPPED is lit when M is de-energized and control power is on.',
      'The motor circuit on rung 1 is fine.',
    ],
    task: 'Fix the light rungs, then Verify.',
    rungs: [
      motorRung(),
      { cond: [s('c_run')], load: 'pl1', post: [] },
      { cond: [s('c_stop')], load: 'pl2', post: [] },
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      plant('c_run', 'M_NO', 'M_NC', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
      plant('c_stop', 'M_NC', 'M_NO', 'STOPPED lamp contact'),
      lock('pl2', 'PL2_STOPPED', 'STOPPED lamp'),
    ],
    bin: ['M_NO', 'M_NC', 'OL_NO'],
    devices: { pbs: ['PB1', 'PB2'], ol: true, ss: false },
    tests: [
      REST({ M: false, PL1: false, PL2: true }),
      test(
        'Running',
        st('press PB1', { M: true, PL1: true, PL2: false }),
        st('release PB1', { M: true, PL1: true, PL2: false }),
        st('press PB2', { M: false, PL1: false, PL2: true }),
      ),
      test(
        'No control power',
        st('power off', { PL1: false, PL2: false }),
      ),
      test(
        'Overload',
        st('press PB1', { M: true }),
        st('release PB1'),
        st('trip', { M: false, PL1: false, PL2: true }),
      ),
      ...sealTests,
    ],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M: false, PL1: true, PL2: false }),
        st('press PB1', { M: true, PL1: false, PL2: true }),
      ],
    },
    takeaway: 'An NO M contact shows "running", an NC M contact shows "stopped". Swap them and the lamps read backwards.',
    hints: [
      'Look at each lamp rung. Which contact form closes when M is energized, and which when it is not?',
      'Each lamp has the contact meant for the other one. They can be swapped by dragging one onto the other.',
    ],
  },

  // ======================= 8 =======================
  {
    id: 8,
    title: 'Second Station',
    kind: 'concept',
    topic: 'Several stations: STOPs in series, STARTs in parallel',
    lesson: [
      'A second control station is just more series and parallel. Every STOP goes in series, so any one of them breaks the circuit. Every START goes in parallel with the first START and the holding contact, so any one of them can energize M.',
    ],
    newSyms: [
      { key: 'PB3_START2_NO', meaning: 'Second START: NO, wired in parallel with START and the holding contact.' },
      { key: 'PB4_STOP2_NC', meaning: 'Second STOP: NC, wired in series with STOP.' },
    ],
    watchOut: 'A STOP in parallel cannot stop anything. Current just goes around it.',
    requirements: [
      'Either START starts M, and M seals in.',
      'Either STOP stops M.',
      'The overload still trips M.',
    ],
    task: 'STOP2 got drawn in the wrong place, and the series slot after STOP is empty. Move STOP2 where it belongs and place START2.',
    rungs: [
      {
        cond: [s('stop'), s('stopA'), par([s('start')], [s('startB')], [s('hold')])],
        load: 'm',
        post: [s('ol')],
      },
      runLightRung(),
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      empty('stopA', 'PB4_STOP2_NC', 'series slot after STOP'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      plant('startB', 'PB3_START2_NO', 'PB4_STOP2_NC', 'parallel branch slot'),
      lock('hold', 'M_NO', 'holding contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['PB3_START2_NC', 'PB3_START2_NO', 'PB4_STOP2_NO'],
    devices: { pbs: ['PB1', 'PB2', 'PB3', 'PB4'], ol: true, ss: false },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'START at station 1',
        st('press PB1', { M: true }),
        st('release PB1', { M: true }, 'to stay energized (sealed in)'),
        st('press PB4', { M: false }, 'to drop out when STOP2 is pressed'),
        st('release PB4', { M: false }, 'to stay off until a START is pressed'),
      ),
      test(
        'START2 at station 2',
        st('press PB3', { M: true }, 'to energize when START2 is pressed'),
        st('release PB3', { M: true }, 'to stay energized (sealed in)'),
        st('press PB2', { M: false }, 'to drop out when STOP is pressed'),
        st('release PB2', { M: false }, 'to stay off until a START is pressed'),
      ),
      test(
        'STOP2 beats START',
        st('press PB4'),
        st('press PB1', { M: false }, 'to stay off while STOP2 is held'),
        st('press PB3', { M: false }, 'to stay off while STOP2 is held'),
      ),
      test(
        'Overload',
        st('press PB3', { M: true }),
        st('release PB3', { M: true }),
        st('trip', { M: false, PL1: false }),
        st('press PB1', { M: false }, 'to stay off with the overload tripped'),
      ),
    ],
    takeaway: 'STOPs in series, STARTs in parallel. Any STOP breaks the path; any START (or the holding contact) completes it.',
    hints: [
      'There are two jobs: where does the second STOP belong, and what goes where it used to be?',
      'STOP2 goes in series with STOP (the empty slot after it). The branch it left needs the second START, NO.',
    ],
  },

  // ======================= 9 =======================
  {
    id: 9,
    title: 'Jog',
    kind: 'concept',
    topic: 'Selector switch · jogging',
    lesson: [
      'Jogging (inching) means running the motor only while the button is held, for positioning. One simple way is a selector switch contact in series with the holding contact. In RUN it is closed and M seals in. In JOG it is open, the holding path is broken, and START works like a jog button.',
      'A selector switch is maintained: it stays where you turn it.',
    ],
    newSyms: [
      { key: 'SS1_RUN', meaning: 'Selector contact closed in RUN (open in JOG). The X in the little table marks the closed position.' },
      { key: 'SS1_JOG', meaning: 'Selector contact closed in JOG (open in RUN).' },
    ],
    watchOut: 'A contact closed in JOG would seal M in during JOG, and in RUN the motor would only run while START is held. That is backwards.',
    requirements: [
      'In RUN, START seals M in.',
      'In JOG, M runs only while START is held.',
      'STOP and the overload still work in both positions.',
    ],
    task: 'Add the selector contact in series with the holding contact. Try both positions of SS1 in the I/O panel.',
    rungs: [
      {
        cond: [s('stop'), par([s('start')], [s('hold'), s('ss')])],
        load: 'm',
        post: [s('ol')],
      },
      runLightRung(),
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      empty('ss', 'SS1_RUN', 'selector contact'),
      lock('m', 'COIL_M', 'M coil'),
      lock('ol', 'OL_NC', 'overload contact'),
      lock('aux', 'M_NO', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['SS1_JOG', 'M_NC', 'SS1_RUN', 'PB1_START_NO#2'],
    devices: { pbs: ['PB1', 'PB2'], ol: true, ss: true },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'RUN seals in',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1', { M: true, PL1: true }, 'to stay energized (sealed in) in RUN'),
        st('press PB2', { M: false, PL1: false }, 'to drop out when STOP is pressed'),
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
    takeaway: 'A selector contact in series with the holding contact turns sealing off in JOG. START then acts as a jog button.',
    hints: [
      'The holding contact must work in RUN and be broken in JOG. What goes in series with it?',
      'The new slot is in the holding branch, right after the M contact. It must be closed in RUN.',
    ],
  },

  // ======================= 10 =======================
  {
    id: 10,
    title: 'Pump Station Callback',
    kind: 'practice',
    symptom:
      'Two-station pump with jog and a RUN light. Since the last repair it will not start from either station, and the RUN light is on while the pump is off.',
    requirements: [
      'Either START starts the pump, and in RUN it seals in.',
      'In JOG the pump runs only while a START is held.',
      'Either STOP and the overload stop it.',
      'PL1 RUN is lit only while M is energized.',
    ],
    task: 'Three things were changed or mis-drawn during the repair. Find them, fix the print, then Verify.',
    rungs: [
      {
        cond: [s('stop'), s('stop2'), par([s('start')], [s('start2')], [s('hold'), s('ss')])],
        load: 'm',
        post: [s('ol')],
      },
      { cond: [s('c2')], load: 'pl1', post: [] },
    ],
    slots: [
      lock('stop', 'PB2_STOP_NC', 'STOP pushbutton'),
      lock('stop2', 'PB4_STOP2_NC', 'STOP2 pushbutton'),
      lock('start', 'PB1_START_NO', 'START pushbutton'),
      lock('start2', 'PB3_START2_NO', 'START2 pushbutton'),
      lock('hold', 'M_NO', 'holding contact'),
      plant('ss', 'SS1_RUN', 'SS1_JOG', 'selector contact'),
      lock('m', 'COIL_M', 'M coil'),
      plant('ol', 'OL_NC', 'OL_NO', 'overload contact'),
      plant('c2', 'M_NO', 'M_NC', 'RUN lamp contact'),
      lock('pl1', 'PL1_RUN', 'RUN lamp'),
    ],
    bin: ['OL_NC', 'SS1_RUN', 'M_NO', 'PB3_START2_NC', 'COIL_CR'],
    devices: { pbs: ['PB1', 'PB2', 'PB3', 'PB4'], ol: true, ss: true },
    tests: [
      REST({ M: false, PL1: false }),
      test(
        'START at station 1',
        st('press PB1', { M: true, PL1: true }),
        st('release PB1', { M: true, PL1: true }, 'to stay energized (sealed in) in RUN'),
        st('press PB4', { M: false, PL1: false }, 'to drop out when STOP2 is pressed'),
      ),
      test(
        'START2 at station 2',
        st('press PB3', { M: true, PL1: true }),
        st('release PB3', { M: true }, 'to stay energized (sealed in) in RUN'),
        st('press PB2', { M: false, PL1: false }, 'to drop out when STOP is pressed'),
      ),
      test(
        'JOG from either station',
        st('ss JOG'),
        st('press PB1', { M: true }, 'to run while START is held in JOG'),
        st('release PB1', { M: false }, 'to drop out when START is released in JOG'),
        st('press PB3', { M: true }, 'to run while START2 is held in JOG'),
        st('release PB3', { M: false }, 'to drop out when START2 is released in JOG'),
      ),
      test(
        'Overload',
        st('press PB1', { M: true }),
        st('release PB1', { M: true }),
        st('trip', { M: false, PL1: false }),
        st('press PB3', { M: false }, 'to stay off with the overload tripped'),
        st('release PB3'),
        st('reset', { M: false }, 'to stay off after reset'),
      ),
      test(
        'Power loss',
        st('press PB1', { M: true }),
        st('release PB1'),
        st('power off', { M: false, PL1: false }),
        st('power on', { M: false, PL1: false }, 'to stay off when power returns'),
      ),
    ],
    symptomCheck: {
      name: 'Reported symptom',
      steps: [
        st('wait', { M: false, PL1: true }, 'RUN light on, pump off'),
        st('press PB1', { M: false }, 'to stay off (START does nothing)'),
        st('release PB1'),
        st('press PB3', { M: false }, 'to stay off (START2 does nothing)'),
      ],
    },
    takeaway: 'Faults hide in three places: the series chain, the holding branch and the lamp rung. Check each device against its job.',
    hints: [
      'There are three wrong symbols: one in the series path to the coil, one in the holding branch, one on the lamp rung.',
      'The pump cannot start at all, so look at what is in series with the coil first. Then the selector, then the lamp contact.',
    ],
  },
];

export function levelById(id: number): LevelDef {
  const l = LEVELS.find((x) => x.id === id);
  if (!l) throw new Error(`no level ${id}`);
  return l;
}
