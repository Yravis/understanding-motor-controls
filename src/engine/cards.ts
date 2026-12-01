import type { CardSpec, Form, PbId } from './types';

const specs: CardSpec[] = [];
function add(c: CardSpec) {
  specs.push(c);
}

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

add({ key: 'M_NO', role: 'contact', src: { type: 'aux', coil: 'M', form: 'NO' }, sym: 'contactNO', tag: 'M', desc: 'AUX', sub: '13-14', name: 'M auxiliary contact 13-14 (NO)' });
add({ key: 'M_NC', role: 'contact', src: { type: 'aux', coil: 'M', form: 'NC' }, sym: 'contactNC', tag: 'M', desc: 'AUX', sub: '21-22', name: 'M auxiliary contact 21-22 (NC)' });
add({ key: 'OL_NC', role: 'contact', src: { type: 'ol', form: 'NC' }, sym: 'contactNC', tag: 'OL', desc: 'OVERLOAD', sub: '95-96', name: 'OL contact 95-96 (NC)' });
add({ key: 'OL_NO', role: 'contact', src: { type: 'ol', form: 'NO' }, sym: 'contactNO', tag: 'OL', desc: 'ALARM', sub: '97-98', name: 'OL contact 97-98 (NO)' });
add({ key: 'SS1_RUN', role: 'contact', src: { type: 'ss', pos: 'RUN' }, sym: 'selector', tag: 'SS1', desc: 'RUN', sub: 'closed in RUN', name: 'SS1 selector contact (closed in RUN)' });
add({ key: 'SS1_JOG', role: 'contact', src: { type: 'ss', pos: 'JOG' }, sym: 'selector', tag: 'SS1', desc: 'JOG', sub: 'closed in JOG', name: 'SS1 selector contact (closed in JOG)' });
add({ key: 'COIL_M', role: 'load', src: { type: 'coil', coil: 'M' }, sym: 'coil', tag: 'M', desc: 'MOTOR STARTER', name: 'M coil (motor starter)' });
add({ key: 'COIL_CR', role: 'load', src: { type: 'coil', coil: 'CR' }, sym: 'coil', tag: 'CR', desc: 'CONTROL RELAY', name: 'CR coil (control relay)' });
add({ key: 'PL1_RUN', role: 'load', src: { type: 'light', light: 'PL1' }, sym: 'light', tag: 'PL1', desc: 'RUN', color: '#1f9d55', name: 'PL1 RUN pilot light (green)' });
add({ key: 'PL2_STOPPED', role: 'load', src: { type: 'light', light: 'PL2' }, sym: 'light', tag: 'PL2', desc: 'STOPPED', color: '#d93025', name: 'PL2 STOPPED pilot light (red)' });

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
};

export const OUTPUT_LABEL: Record<string, string> = {
  M: 'M',
  CR: 'CR',
  PL1: 'PL1 RUN',
  PL2: 'PL2 STOPPED',
};
