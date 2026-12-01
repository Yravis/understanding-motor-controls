import type { CardSpec, CoilId, Form, LightId, PbId } from './types';

const specs: CardSpec[] = [];
function add(c: CardSpec) {
  specs.push(c);
}

const PB_TIP: Record<Form, string> = {
  NO: 'Momentary pushbutton, normally open (NO). Open at rest; closes only while the button is held, then springs back open.',
  NC: 'Momentary pushbutton, normally closed (NC). Closed at rest; opens only while the button is held, then springs back closed.',
};

const PB_SUFFIX: Record<string, string> = {
  PB3: ' Labeled for a second control station.',
  PB4: ' Labeled for a second control station.',
  PB5: ' Labeled FWD (forward).',
  PB6: ' Labeled REV (reverse).',
  PB7: ' Labeled as the start button for motor M2.',
  PB8: ' Labeled as the stop button for motor M2.',
};

function pb(dev: PbId, label: string, form: Form) {
  add({
    key: `${dev}_${label.replace(/\s/g, '')}_${form}`,
    role: 'contact',
    src: { type: 'pb', dev, form },
    sym: form === 'NO' ? 'pbNO' : 'pbNC',
    tag: dev,
    desc: label,
    sub: form,
    name: `${dev} ${label} (${form})`,
    tip: PB_TIP[form] + (PB_SUFFIX[dev] ?? ''),
  });
}
pb('PB1', 'START', 'NO');
pb('PB1', 'START', 'NC');
pb('PB2', 'STOP', 'NC');
pb('PB2', 'STOP', 'NO');
pb('PB3', 'START2', 'NO');
pb('PB3', 'START2', 'NC');
pb('PB4', 'STOP2', 'NC');
pb('PB4', 'STOP2', 'NO');
pb('PB5', 'FWD', 'NO');
pb('PB5', 'FWD', 'NC');
pb('PB6', 'REV', 'NO');
pb('PB6', 'REV', 'NC');
pb('PB7', 'M2 START', 'NO');
pb('PB7', 'M2 START', 'NC');
pb('PB8', 'M2 STOP', 'NC');
pb('PB8', 'M2 STOP', 'NO');

add({ key: 'M_NO', role: 'contact', src: { type: 'aux', coil: 'M', form: 'NO' }, sym: 'contactNO', tag: 'M', desc: 'AUX', sub: '13-14', name: 'M auxiliary contact 13-14 (NO)', tip: 'Auxiliary contact on motor starter M, terminals 13-14, normally open (NO). Open while the M coil is de-energized; closes when M pulls in. It follows the M coil, not a button.' });
add({ key: 'M_NC', role: 'contact', src: { type: 'aux', coil: 'M', form: 'NC' }, sym: 'contactNC', tag: 'M', desc: 'AUX', sub: '21-22', name: 'M auxiliary contact 21-22 (NC)', tip: 'Auxiliary contact on motor starter M, terminals 21-22, normally closed (NC). Closed while the M coil is de-energized; opens when M pulls in. It follows the M coil, not a button.' });
add({ key: 'OL_NC', role: 'contact', src: { type: 'ol', form: 'NC' }, sym: 'contactNC', tag: 'OL', desc: 'OVERLOAD', sub: '95-96', name: 'OL contact 95-96 (NC)', tip: 'Overload relay control contact, terminals 95-96, normally closed (NC). Closed in normal operation; opens when the overload relay trips on too much motor current for too long, and stays open until the OL is reset.' });
add({ key: 'OL_NO', role: 'contact', src: { type: 'ol', form: 'NO' }, sym: 'contactNO', tag: 'OL', desc: 'ALARM', sub: '97-98', name: 'OL contact 97-98 (NO)', tip: 'Overload relay alarm contact, terminals 97-98, normally open (NO). Open in normal operation; closes when the overload relay trips. Usually used for an alarm or trip light.' });
add({ key: 'SS1_RUN', role: 'contact', src: { type: 'ss', pos: 'RUN' }, sym: 'selector', tag: 'SS1', desc: 'RUN', sub: 'closed in RUN', name: 'SS1 selector contact (closed in RUN)', tip: 'Contact on the two-position RUN/JOG selector switch SS1. Closed with SS1 in RUN, open in JOG. A selector switch is maintained: it stays where you turn it.' });
add({ key: 'SS1_JOG', role: 'contact', src: { type: 'ss', pos: 'JOG' }, sym: 'selector', tag: 'SS1', desc: 'JOG', sub: 'closed in JOG', name: 'SS1 selector contact (closed in JOG)', tip: 'Contact on the two-position RUN/JOG selector switch SS1. Closed with SS1 in JOG, open in RUN. A selector switch is maintained: it stays where you turn it.' });
add({ key: 'COIL_M', role: 'load', src: { type: 'coil', coil: 'M' }, sym: 'coil', tag: 'M', desc: 'MOTOR STARTER', name: 'M coil (motor starter)', tip: 'Load: the operating coil of motor starter M. When its rung has a complete path from L1 to L2 it energizes, pulls in the starter to run the motor, and switches every contact tagged M.' });
add({ key: 'COIL_CR', role: 'load', src: { type: 'coil', coil: 'CR' }, sym: 'coil', tag: 'CR', desc: 'CONTROL RELAY', name: 'CR coil (control relay)', tip: 'Load: the coil of control relay CR. When its rung has a complete path from L1 to L2 it energizes and switches every contact tagged CR. A control relay switches control circuits, not motor power.' });
add({ key: 'PL1_RUN', role: 'load', src: { type: 'light', light: 'PL1' }, sym: 'light', tag: 'PL1', desc: 'RUN', color: '#1f9d55', name: 'PL1 RUN pilot light (green)', tip: 'Load: pilot light labeled RUN (green lens). Lights when its rung has a complete path from L1 to L2.' });
add({ key: 'PL2_STOPPED', role: 'load', src: { type: 'light', light: 'PL2' }, sym: 'light', tag: 'PL2', desc: 'STOPPED', color: '#d93025', name: 'PL2 STOPPED pilot light (red)', tip: 'Load: pilot light labeled STOPPED (red lens). Lights when its rung has a complete path from L1 to L2.' });

// ---------- auxiliary contacts of the other starters / relays ----------
function auxPair(coil: CoilId, what: string, cr = false) {
  const lead = cr ? `Contact of control relay ${coil}` : `Auxiliary contact on ${what} ${coil}`;
  const nt = cr ? '' : ', terminals ';
  add({ key: `${coil}_NO`, role: 'contact', src: { type: 'aux', coil, form: 'NO' }, sym: 'contactNO', tag: coil, desc: cr ? 'CONTACT' : 'AUX', sub: cr ? 'NO' : '13-14', name: cr ? `${coil} contact (NO)` : `${coil} auxiliary contact 13-14 (NO)`, tip: `${lead}${nt}${cr ? '' : '13-14'}, normally open (NO). Open while the ${coil} coil is de-energized; closes when ${coil} pulls in.` });
  add({ key: `${coil}_NC`, role: 'contact', src: { type: 'aux', coil, form: 'NC' }, sym: 'contactNC', tag: coil, desc: cr ? 'CONTACT' : 'AUX', sub: cr ? 'NC' : '21-22', name: cr ? `${coil} contact (NC)` : `${coil} auxiliary contact 21-22 (NC)`, tip: `${lead}${nt}${cr ? '' : '21-22'}, normally closed (NC). Closed while the ${coil} coil is de-energized; opens when ${coil} pulls in.` });
}
auxPair('CR', 'control relay', true);
auxPair('F', 'reversing starter');
auxPair('R', 'reversing starter');
auxPair('M1', 'motor starter');
auxPair('M2', 'motor starter');

// ---------- overloads 1 and 2 ----------
for (const id of ['OL1', 'OL2']) {
  const motor = id === 'OL1' ? 'M1' : 'M2';
  add({ key: `${id}_NC`, role: 'contact', src: { type: 'ol', id, form: 'NC' }, sym: 'contactNC', tag: id, desc: 'OVERLOAD', sub: '95-96', name: `${id} contact 95-96 (NC)`, tip: `Control contact of overload relay ${id} (the one on motor ${motor}), terminals 95-96, normally closed (NC). Closed in normal operation; opens when ${id} trips on too much motor current for too long, and stays open until ${id} is reset.` });
  add({ key: `${id}_NO`, role: 'contact', src: { type: 'ol', id, form: 'NO' }, sym: 'contactNO', tag: id, desc: 'ALARM', sub: '97-98', name: `${id} contact 97-98 (NO)`, tip: `Alarm contact of overload relay ${id} (the one on motor ${motor}), terminals 97-98, normally open (NO). Open in normal operation; closes when ${id} trips. Usually used for an alarm or trip light.` });
}

// ---------- emergency stop, HOA, float, timer ----------
add({ key: 'ES1_NC', role: 'contact', src: { type: 'estop', form: 'NC' }, sym: 'estopNC', tag: 'ES1', desc: 'E-STOP', sub: 'NC', name: 'ES1 E-STOP (NC)', tip: 'Maintained emergency-stop pushbutton, normally closed (NC). Closed while pulled out; pushing it latches the contact open until it is pulled or twisted out to reset.' });
add({ key: 'ES1_NO', role: 'contact', src: { type: 'estop', form: 'NO' }, sym: 'estopNO', tag: 'ES1', desc: 'E-STOP', sub: 'NO', name: 'ES1 E-STOP (NO)', tip: 'Maintained emergency-stop pushbutton, normally open (NO). Open while pulled out; pushing it latches the contact closed until it is pulled or twisted out to reset.' });
add({ key: 'HOA_HAND', role: 'contact', src: { type: 'hoa', pos: 'HAND' }, sym: 'hoa', tag: 'HOA', desc: 'HAND', sub: 'closed in HAND', name: 'HOA HAND contact', tip: 'Contact on a three-position Hand-Off-Auto selector switch. Closed only in HAND; open in OFF and AUTO. Maintained.' });
add({ key: 'HOA_AUTO', role: 'contact', src: { type: 'hoa', pos: 'AUTO' }, sym: 'hoa', tag: 'HOA', desc: 'AUTO', sub: 'closed in AUTO', name: 'HOA AUTO contact', tip: 'Contact on a three-position Hand-Off-Auto selector switch. Closed only in AUTO; open in HAND and OFF. Maintained.' });
add({ key: 'FS1_NO', role: 'contact', src: { type: 'float', form: 'NO' }, sym: 'floatNO', tag: 'FS1', desc: 'close on rise', sub: 'FLOAT', name: 'FS1 float switch (NO, closes on rise)', tip: 'Float switch, normally open (NO), closes on rising level. Closed when the liquid level is high; opens when it falls. Its own differential sets the on and off levels.' });
add({ key: 'FS1_NC', role: 'contact', src: { type: 'float', form: 'NC' }, sym: 'floatNC', tag: 'FS1', desc: 'open on rise', sub: 'FLOAT', name: 'FS1 float switch (NC, opens on rise)', tip: 'Float switch, normally closed (NC), opens on rising level. Closed when the liquid level is low; opens when it rises. Its own differential sets the on and off levels.' });
add({ key: 'TR_NOTC', role: 'contact', src: { type: 'timed', kind: 'NOTC' }, sym: 'timedNO', tag: 'TR', desc: 'NOTC', sub: '5 s', name: 'TR timed contact (NOTC, 5 s)', tip: 'Timed contact of on-delay timer TR, normally open, timed closed (NOTC). Closes when TR has been energized for its preset time; opens immediately when TR drops out.' });
add({ key: 'TR_NCTO', role: 'contact', src: { type: 'timed', kind: 'NCTO' }, sym: 'timedNC', tag: 'TR', desc: 'NCTO', sub: '5 s', name: 'TR timed contact (NCTO, 5 s)', tip: 'Timed contact of on-delay timer TR, normally closed, timed open (NCTO). Opens when TR has been energized for its preset time; closes immediately when TR drops out.' });

// ---------- more coils and lights ----------
add({ key: 'COIL_F', role: 'load', src: { type: 'coil', coil: 'F' }, sym: 'coil', tag: 'F', desc: 'FORWARD', name: 'F coil (forward starter)', tip: 'Load: the operating coil of the forward contactor F on a reversing starter. When its rung has a complete path from L1 to L2 it energizes, closes the forward power contacts, and switches every contact tagged F.' });
add({ key: 'COIL_R', role: 'load', src: { type: 'coil', coil: 'R' }, sym: 'coil', tag: 'R', desc: 'REVERSE', name: 'R coil (reverse starter)', tip: 'Load: the operating coil of the reverse contactor R on a reversing starter. When its rung has a complete path from L1 to L2 it energizes, closes the reverse power contacts (two lines swapped), and switches every contact tagged R.' });
add({ key: 'COIL_M1', role: 'load', src: { type: 'coil', coil: 'M1' }, sym: 'coil', tag: 'M1', desc: 'STARTER M1', name: 'M1 coil (motor starter)', tip: 'Load: the operating coil of motor starter M1. When its rung has a complete path from L1 to L2 it energizes, pulls in the starter to run motor 1, and switches every contact tagged M1.' });
add({ key: 'COIL_M2', role: 'load', src: { type: 'coil', coil: 'M2' }, sym: 'coil', tag: 'M2', desc: 'STARTER M2', name: 'M2 coil (motor starter)', tip: 'Load: the operating coil of motor starter M2. When its rung has a complete path from L1 to L2 it energizes, pulls in the starter to run motor 2, and switches every contact tagged M2.' });
add({ key: 'COIL_TR', role: 'load', src: { type: 'coil', coil: 'TR' }, sym: 'coil', tag: 'TR', desc: 'ON-DELAY 5 s', name: 'TR coil (on-delay timer, 5 s)', tip: 'Load: the coil of on-delay timer TR (time delay on energization), preset 5 seconds. While its rung has a complete path from L1 to L2 it times; when the preset runs out its timed contacts change state. When it drops out they return to normal at once and the timing resets.' });
function lamp(light: LightId, label: string, color: string, colorName: string, key: string) {
  add({ key, role: 'load', src: { type: 'light', light }, sym: 'light', tag: light, desc: label, color, name: `${light} ${label} pilot light (${colorName})`, tip: `Load: pilot light labeled ${label} (${colorName} lens). Lights when its rung has a complete path from L1 to L2.` });
}
lamp('PL1', 'M1 RUN', '#1f9d55', 'green', 'PL1_M1RUN');
lamp('PL2', 'M2 RUN', '#1f9d55', 'green', 'PL2_M2RUN');
lamp('PL3', 'FWD', '#f59f00', 'amber', 'PL3_FWD');
lamp('PL4', 'REV', '#f59f00', 'amber', 'PL4_REV');

export const CARDS: Record<string, CardSpec> = Object.fromEntries(specs.map((s) => [s.key, s]));

/** Instance ids look like "KEY" or "KEY#2" (duplicate physical cards). */
export function specKey(instanceId: string): string {
  const i = instanceId.indexOf('#');
  return i < 0 ? instanceId : instanceId.slice(0, i);
}

export function card(key: string): CardSpec {
  const c = CARDS[specKey(key)];
  if (!c) throw new Error(`unknown card ${key}`);
  return c;
}

export const PB_LABEL: Record<string, string> = {
  PB1: 'START',
  PB2: 'STOP',
  PB3: 'START2',
  PB4: 'STOP2',
  PB5: 'FWD',
  PB6: 'REV',
  PB7: 'M2 START',
  PB8: 'M2 STOP',
};

export const OUTPUT_LABEL: Record<string, string> = {
  M: 'M',
  CR: 'CR',
  F: 'F',
  R: 'R',
  M1: 'M1',
  M2: 'M2',
  TR: 'TR',
  PL1: 'PL1 RUN',
  PL2: 'PL2 STOPPED',
  PL3: 'PL3 FWD',
  PL4: 'PL4 REV',
};
