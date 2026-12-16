import './style.css';
import { CARDS, PB_LABEL, card, specKey } from './engine/cards';
import { Sim, ioNote } from './engine/sim';
import { circuitOf, verifyFill } from './engine/verify';
import { isGroup, type OutputId, type SlotFill } from './engine/types';
import { LEVELS } from './levels/levels';
import { PLAY_IDS, buildSections, playEntry, unitLabel } from './levels/book';
import { bootPosition, isUnlocked, parseProgress } from './levels/progress';
import type { Progress } from './levels/progress';
import type { LevelDef } from './levels/types';
import { renderDiagram } from './ui/diagram';
import { cardSVG } from './ui/symbols';
import { initStudy, openStudy } from './study/ui';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- progress
const KEY = 'umc-printfixer';
let grand: number[] = []; // grandfathered unlocked ids (see progress.ts)
function save() {
  const s: Progress = { v: 2, solved: [...S.solved], levelId: S.level.id, unlocked: grand };
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
}

// ---------------------------------------------------------------- state
const S = {
  idx: 0,
  solved: new Set<number>(),
  level: LEVELS[0] as LevelDef,
  slotCard: {} as Record<string, string | null>, // movable slot -> card instance id
  order: [] as string[], // bin display order (all movable card instances)
  sel: null as string | null,
  hint: 0,
  flash: null as string | null,
  sim: null as unknown as Sim,
  held: new Set<string>(),
};

const unlocked = (i: number) => isUnlocked(PLAY_IDS, i, S.solved, new Set(grand));

function fillOf(): SlotFill {
  const f: SlotFill = {};
  for (const s of S.level.slots) f[s.id] = s.locked ? s.ref : S.slotCard[s.id] ? specKey(S.slotCard[s.id]!) : null;
  return f;
}
const placedSet = () => new Set(Object.values(S.slotCard).filter(Boolean) as string[]);
const slotDef = (id: string) => S.level.slots.find((s) => s.id === id)!;

function loadLevel(i: number) {
  S.idx = Math.max(0, Math.min(LEVELS.length - 1, i));
  S.level = LEVELS[S.idx];
  S.slotCard = {};
  for (const s of S.level.slots) if (!s.locked) S.slotCard[s.id] = s.start ?? null;
  S.order = [...S.level.bin, ...S.level.slots.filter((s) => !s.locked && s.start).map((s) => s.start!)];
  S.sel = null;
  S.hint = 0;
  S.flash = null;
  S.held.clear();
  hideHint();
  rebuildSim();
  buildWO();
  buildIO();
  renderAll();
  say(`Work order ${S.level.id}: ${S.level.title}. Drag symbols from the Parts Bin onto the dashed slots.`);
  save();
}

function rebuildSim() {
  S.sim = new Sim(circuitOf(S.level, fillOf()));
  S.held.clear();
}

// ---------------------------------------------------------------- status
function say(msg: string, err = false) {
  const el = $('sb-msg');
  el.textContent = msg;
  el.classList.toggle('err', err);
}

// ---------------------------------------------------------------- rendering
function renderAll() {
  renderPrint();
  renderBin();
  renderStatus();
  syncIO();
  renderToolbar();
}

function selectedSlot(): string | null {
  if (!S.sel) return null;
  for (const [k, v] of Object.entries(S.slotCard)) if (v === S.sel) return k;
  return null;
}

function renderPrint() {
  const movable = new Set(Object.entries(S.slotCard).filter(([, v]) => v).map(([k]) => k));
  const r = renderDiagram({
    level: S.level,
    circuit: S.sim.circuit,
    inp: S.sim.inputs,
    coils: S.sim.coils,
    outputs: S.sim.outputs,
    movable,
    flashSlot: S.flash,
    selectedSlot: selectedSlot(),
  });
  const paper = $('paper');
  paper.innerHTML = r.svg;
  const svg = paper.querySelector('svg') as SVGSVGElement;
  svg.style.maxWidth = `${Math.round(r.width * 1.4)}px`;
  svg.style.maxHeight = `${Math.round(r.height * 1.4)}px`;
  // dense prints scale down only so far; below this the panel scrolls vertically instead
  svg.style.minHeight = `${Math.round(r.height * 0.6)}px`;
  const rungCount = S.level.rungs.reduce((a, r) => a + (isGroup(r) ? r.rungs.length : 1), 0);
  $('print-note').textContent = `${rungCount} rung${rungCount > 1 ? 's' : ''} · control circuit between L1 and L2`;
}

function renderBin() {
  const placed = placedSet();
  const items = S.order.filter((id) => !placed.has(id));
  const bin = $('bin');
  bin.innerHTML = items.length
    ? items
        .map(
          (id, i) =>
            `<div class="card${S.sel === id ? ' sel' : ''}" data-card="${id}" tabindex="0" role="button" aria-label="${esc(card(id).name)}" aria-describedby="tipd-${i}">${cardSVG(card(id))}<span class="sr-only" id="tipd-${i}">${esc(card(id).tip)}</span></div>`,
        )
        .join('')
    : `<div class="hint-empty">Bin is empty. Drag a placed symbol back here to remove it.</div>`;
}

// ---------------------------------------------------------------- parts-bin tooltip
const tipEl = document.createElement('div');
tipEl.id = 'bin-tip';
tipEl.hidden = true;
tipEl.setAttribute('aria-hidden', 'true');
document.body.appendChild(tipEl);
let tipTimer = 0;
let tipFor: HTMLElement | null = null;

function hideTip() {
  clearTimeout(tipTimer);
  tipFor = null;
  tipEl.hidden = true;
}

function showTip(el: HTMLElement) {
  if (!el.isConnected || press?.started) return;
  const c = card(el.dataset.card!);
  tipEl.innerHTML = `<strong>${esc(c.name)}</strong><span>${esc(c.tip)}</span>`;
  tipEl.hidden = false;
  tipFor = el;
  const r = el.getBoundingClientRect();
  const w = tipEl.offsetWidth;
  const h = tipEl.offsetHeight;
  const gap = 10;
  const m = 8;
  let top = r.top - gap - h;
  if (top < m) top = r.bottom + gap; // flip below only if no room above
  const left = Math.max(m, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - m));
  tipEl.style.left = `${left}px`;
  tipEl.style.top = `${Math.max(m, top)}px`;
}

function armTip(el: HTMLElement, delay: number) {
  hideTip();
  tipTimer = window.setTimeout(() => showTip(el), delay);
}

const binCardOf = (t: EventTarget | null) => (t as Element | null)?.closest?.('#bin .card[data-card]') as HTMLElement | null;
$('bin').addEventListener('pointerover', (e) => {
  const el = binCardOf(e.target);
  if (!el || e.pointerType === 'touch' || press) return;
  if (el === tipFor || binCardOf(e.relatedTarget) === el) return;
  armTip(el, 250);
});
$('bin').addEventListener('pointerout', (e) => {
  const el = binCardOf(e.target);
  if (el && binCardOf(e.relatedTarget) !== el) hideTip();
});
$('bin').addEventListener('focusin', (e) => {
  const el = binCardOf(e.target);
  if (el) armTip(el, 0);
});
$('bin').addEventListener('focusout', hideTip);
window.addEventListener('pointerdown', hideTip, true);
window.addEventListener('scroll', hideTip, true);
window.addEventListener('resize', hideTip);
new MutationObserver(() => {
  if (tipFor && !tipFor.isConnected) hideTip();
}).observe($('bin'), { childList: true });

function renderStatus() {
  $('sb-wo').textContent = `WORK ORDER #${String(S.level.id).padStart(4, '0')}${S.solved.has(S.level.id) ? ' ✓' : ''}`;
  const f = fillOf();
  const n = S.level.slots.filter((s) => f[s.id]).length;
  $('sb-slots').textContent = `Slots filled: ${n}/${S.level.slots.length}`;
}

function renderToolbar() {
  ($('btn-prev') as HTMLButtonElement).disabled = S.idx === 0;
  ($('btn-next') as HTMLButtonElement).disabled = S.idx >= LEVELS.length - 1 || !unlocked(S.idx + 1);
}

// ---------------------------------------------------------------- work order panel
function buildWO() {
  const L = S.level;
  const solved = S.solved.has(L.id);
  let h = `<div class="wo-head">Work order #${String(L.id).padStart(4, '0')}</div>`;
  h += `<div class="wo-where">${esc(unitLabel(L.id))}</div>`;
  h += `<h2>${esc(L.title)} ${solved ? '<span class="solved">✓ SOLVED</span>' : ''}</h2>`;
  h += `<div class="wo-read">${esc(playEntry(L.id).note)}</div>`;
  if (L.kind === 'concept') {
    h += `<div class="badge new">NEW ON THIS PRINT · ${esc(L.topic ?? '')}</div>`;
    h += (L.lesson ?? []).map((p) => `<p>${esc(p)}</p>`).join('');
    h += `<h3>New symbols</h3>`;
    h += (L.newSyms ?? [])
      .map((n) => `<div class="symrow"><div class="card">${cardSVG(CARDS[n.key])}</div><div class="meaning"><b>${esc(CARDS[n.key].name)}</b><br>${esc(n.meaning)}</div></div>`)
      .join('');
    h += `<div class="watch"><b>Watch out:</b> ${esc(L.watchOut ?? '')}</div>`;
  } else {
    h += `<div class="badge practice">PRACTICE</div>`;
    h += `<div class="report">${esc(L.symptom ?? '')}</div>`;
  }
  h += `<h3>Requirements</h3><ul>${L.requirements.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
  const wo = $('wo');
  wo.innerHTML = h;
  wo.scrollTop = 0;
  $('wo-task').innerHTML = `<div class="task"><b>Your task:</b> ${esc(L.task)}</div>`;
}

// ---------------------------------------------------------------- I/O panel
interface MotorRef {
  kind: 'M' | 'M1' | 'M2' | 'FR';
  fan: HTMLElement;
  text: HTMLElement;
}
interface IORefs {
  pwr: HTMLElement;
  pbs: Record<string, HTMLElement>;
  ols: Record<string, { btn: HTMLElement; state: HTMLElement }>;
  ss?: HTMLElement;
  estop?: { btn: HTMLElement; pull: HTMLElement; state: HTMLElement };
  hoa?: HTMLElement;
  lvl?: HTMLElement;
  timer?: HTMLElement;
  leds: Record<string, HTMLElement>;
  motors: MotorRef[];
  note: HTMLElement;
  outs: string;
}
let IO: IORefs;

const OUT_ORDER: OutputId[] = ['M', 'CR', 'F', 'R', 'M1', 'M2', 'TR', 'PL1', 'PL2', 'PL3', 'PL4'];
const isCoilOut = (o: string) => !o.startsWith('PL');

/** Label and colour for an output indicator, taken from the level's own load card for it. */
function outInfo(o: OutputId): { label: string; color: string } {
  if (isCoilOut(o)) return { label: o === 'TR' ? 'TR timer' : `${o} coil`, color: '#f59f00' };
  for (const s of S.level.slots) {
    if (s.role !== 'load') continue;
    const c = card(s.ref);
    if (c.src.type === 'light' && c.src.light === o) return { label: `${c.tag} ${c.desc}`, color: c.color ?? '#1f9d55' };
  }
  return { label: o, color: '#1f9d55' };
}

function shownOutputs(): OutputId[] {
  const set = new Set<OutputId>();
  const fill = fillOf();
  for (const s of S.level.slots) {
    if (s.role !== 'load') continue;
    for (const key of [s.ref, fill[s.id]]) {
      if (!key) continue;
      const src = card(key).src;
      if (src.type === 'coil') set.add(src.coil);
      if (src.type === 'light') set.add(src.light);
    }
  }
  return OUT_ORDER.filter((o) => set.has(o));
}

const MOTOR_ICON = `<svg class="fan" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 12V3M12 12l7.8 4.5M12 12l-7.8 4.5" stroke-linecap="round"/></svg>`;

function buildIO() {
  const L = S.level;
  const D = L.devices;
  const outs = shownOutputs();
  let h = `<div class="io-row"><span class="io-label">Control power</span><button class="sw on" id="io-pwr" role="switch" aria-checked="true" aria-label="Control power"></button><span id="io-pwr-t" class="pwr-t">ON</span>`;
  if (D.ss)
    h += `<span class="io-label ss-label">SS1</span><div class="seg" id="io-ss"><button data-ss="RUN" class="on">RUN</button><button data-ss="JOG">JOG</button></div>`;
  h += `</div>`;
  if (D.pbs.length)
    h += `<div class="io-row"><span class="io-label">Pushbuttons</span><div class="pbs">${D.pbs
      .map((p) => `<button class="io-btn" data-pb="${p}">${PB_LABEL[p]} <small>${p}</small></button>`)
      .join('')}</div></div>`;
  if (D.estop)
    h += `<div class="io-row"><span class="io-label">E-stop</span><button class="io-btn estop" id="io-estop" aria-label="E-stop ES1, push to latch">E-STOP</button><button class="io-btn" id="io-pull" disabled>Pull to reset</button><span id="io-estop-t" class="ol-t">Released</span></div>`;
  if (D.hoa)
    h += `<div class="io-row"><span class="io-label">HOA</span><div class="seg" id="io-hoa"><button data-hoa="HAND">HAND</button><button data-hoa="OFF" class="on">OFF</button><button data-hoa="AUTO">AUTO</button></div></div>`;
  if (D.float)
    h += `<div class="io-row"><span class="io-label">Tank level</span><div class="seg" id="io-lvl"><button data-lvl="LOW" class="on">LOW</button><button data-lvl="HIGH">HIGH</button></div><span class="ol-t">float FS1</span></div>`;
  if (D.ols.length === 1)
    h += `<div class="io-row"><span class="io-label">Overload</span><button class="io-btn" data-ol="${D.ols[0]}">Trip OL</button><span data-olt="${D.ols[0]}" class="ol-t">OK · 95-96 closed</span></div>`;
  else if (D.ols.length > 1)
    h += `<div class="io-row"><span class="io-label">Overloads</span>${D.ols
      .map((id) => `<span class="olpair"><button class="io-btn" data-ol="${id}">Trip ${id}</button><span data-olt="${id}" class="ol-t">OK</span></span>`)
      .join('')}</div>`;
  if (D.timer) h += `<div class="io-row"><span class="io-label">Timer</span><span id="io-timer" class="timer-t">TR idle</span></div>`;
  const motors: { kind: MotorRef['kind']; id: string }[] = [];
  if (outs.includes('M')) motors.push({ kind: 'M', id: 'io-m-M' });
  if (outs.includes('M1')) motors.push({ kind: 'M1', id: 'io-m-M1' });
  if (outs.includes('M2')) motors.push({ kind: 'M2', id: 'io-m-M2' });
  if (outs.includes('F') || outs.includes('R')) motors.push({ kind: 'FR', id: 'io-m-FR' });
  h += `<div class="io-row"><span class="io-label">Outputs</span><div class="outs">${outs
    .map((o) => `<div class="out"><span class="led" data-led="${o}" style="--c:${outInfo(o).color}"></span>${outInfo(o).label}</div>`)
    .join('')}${motors
    .map((m) => `<div class="out motor" id="${m.id}">${MOTOR_ICON}<span data-motor>Motor stopped</span></div>`)
    .join('')}</div></div>`;
  h += `<div class="ionote" id="io-note"></div>`;
  const io = $('io');
  io.innerHTML = h;
  const q = <T extends HTMLElement = HTMLElement>(sel: string) => io.querySelector<T>(sel) ?? undefined;
  IO = {
    pwr: $('io-pwr'),
    pbs: Object.fromEntries([...io.querySelectorAll<HTMLElement>('[data-pb]')].map((b) => [b.dataset.pb!, b])),
    ols: Object.fromEntries(
      [...io.querySelectorAll<HTMLElement>('[data-ol]')].map((b) => [b.dataset.ol!, { btn: b, state: io.querySelector<HTMLElement>(`[data-olt="${b.dataset.ol}"]`)! }]),
    ),
    ss: q('#io-ss'),
    estop: D.estop ? { btn: $('io-estop'), pull: $('io-pull'), state: $('io-estop-t') } : undefined,
    hoa: q('#io-hoa'),
    lvl: q('#io-lvl'),
    timer: q('#io-timer'),
    leds: Object.fromEntries([...io.querySelectorAll<HTMLElement>('[data-led]')].map((b) => [b.dataset.led!, b])),
    motors: motors.map((m) => {
      const el = $(m.id);
      return { kind: m.kind, fan: el.querySelector<HTMLElement>('.fan')!, text: el.querySelector<HTMLElement>('[data-motor]')! };
    }),
    note: $('io-note'),
    outs: outs.join(','),
  };
  wireIO();
}

function applyInput(a: Parameters<Sim['apply']>[0]) {
  S.sim.apply(a);
  renderPrint();
  syncIO();
}

function wireIO() {
  IO.pwr.addEventListener('click', () => applyInput({ t: 'power', on: !S.sim.inputs.power }));
  for (const [dev, el] of Object.entries(IO.pbs)) {
    let down = false;
    const press = () => {
      if (down) return;
      down = true;
      S.held.add(dev);
      applyInput({ t: 'pb', dev, pressed: true });
    };
    const rel = () => {
      if (!down) return;
      down = false;
      S.held.delete(dev);
      applyInput({ t: 'pb', dev, pressed: false });
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      press();
    });
    el.addEventListener('pointerup', rel);
    el.addEventListener('pointercancel', rel);
    el.addEventListener('lostpointercapture', rel);
    el.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault();
        press();
      }
    });
    el.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') rel();
    });
    el.addEventListener('blur', rel);
  }
  for (const [id, o] of Object.entries(IO.ols))
    o.btn.addEventListener('click', () => applyInput({ t: 'ol', id, tripped: !S.sim.inputs.ol[id] }));
  IO.ss?.querySelectorAll<HTMLElement>('[data-ss]').forEach((b) =>
    b.addEventListener('click', () => applyInput({ t: 'ss', pos: b.dataset.ss as 'RUN' | 'JOG' })),
  );
  IO.hoa?.querySelectorAll<HTMLElement>('[data-hoa]').forEach((b) =>
    b.addEventListener('click', () => applyInput({ t: 'hoa', pos: b.dataset.hoa as 'HAND' | 'OFF' | 'AUTO' })),
  );
  IO.lvl?.querySelectorAll<HTMLElement>('[data-lvl]').forEach((b) =>
    b.addEventListener('click', () => applyInput({ t: 'level', v: b.dataset.lvl as 'LOW' | 'HIGH' })),
  );
  IO.estop?.btn.addEventListener('click', () => applyInput({ t: 'estop', latched: true }));
  IO.estop?.pull.addEventListener('click', () => applyInput({ t: 'estop', latched: false }));
}

const fmtS = (ms: number) => (ms / 1000).toFixed(1);

function syncTimer() {
  if (!IO?.timer) return;
  const sim = S.sim;
  const preset = sim.presetMs;
  let txt: string;
  if (!sim.coils.TR) txt = `TR idle · preset ${fmtS(preset)} s`;
  else if (sim.inputs.timerDone) txt = `TR ${fmtS(preset)} / ${fmtS(preset)} s · timed out`;
  else txt = `TR ${fmtS(Math.min(sim.elapsedMs, preset))} / ${fmtS(preset)} s`;
  IO.timer.textContent = txt;
  IO.timer.classList.toggle('on', sim.coils.TR);
}

function syncIO() {
  if (!IO) return;
  // output set can change when the player places a different load card
  if (shownOutputs().join(',') !== IO.outs) {
    buildIO();
  }
  const { inputs, outputs, chatter } = S.sim;
  IO.pwr.classList.toggle('on', inputs.power);
  IO.pwr.setAttribute('aria-checked', String(inputs.power));
  $('io-pwr-t').textContent = inputs.power ? 'ON' : 'OFF';
  for (const [dev, el] of Object.entries(IO.pbs)) el.classList.toggle('down', !!inputs.pb[dev]);
  const single = Object.keys(IO.ols).length === 1;
  for (const [id, o] of Object.entries(IO.ols)) {
    const tripped = !!inputs.ol[id];
    o.btn.textContent = `${tripped ? 'Reset' : 'Trip'} ${single ? 'OL' : id}`;
    o.btn.classList.toggle('down', tripped);
    o.state.textContent = tripped ? (single ? 'TRIPPED · 95-96 open, 97-98 closed' : 'TRIPPED') : single ? 'OK · 95-96 closed' : 'OK';
    o.state.style.color = tripped ? '#b42318' : '';
  }
  IO.ss?.querySelectorAll<HTMLElement>('[data-ss]').forEach((b) => b.classList.toggle('on', b.dataset.ss === inputs.ss));
  IO.hoa?.querySelectorAll<HTMLElement>('[data-hoa]').forEach((b) => b.classList.toggle('on', b.dataset.hoa === inputs.hoa));
  IO.lvl?.querySelectorAll<HTMLElement>('[data-lvl]').forEach((b) => b.classList.toggle('on', b.dataset.lvl === inputs.level));
  if (IO.estop) {
    const latched = inputs.estop === 'latched';
    IO.estop.btn.classList.toggle('latched', latched);
    IO.estop.btn.textContent = latched ? 'LATCHED' : 'E-STOP';
    (IO.estop.pull as HTMLButtonElement).disabled = !latched;
    IO.estop.state.textContent = latched ? 'LATCHED' : 'Released';
    IO.estop.state.style.color = latched ? '#b42318' : '';
  }
  for (const [o, el] of Object.entries(IO.leds)) {
    el.classList.toggle('on', outputs[o as OutputId]);
    el.classList.toggle('chat', chatter && isCoilOut(o));
  }
  for (const m of IO.motors) {
    if (m.kind === 'FR') {
      const f = outputs.F;
      const r = outputs.R;
      m.fan.classList.toggle('on', f || r);
      m.fan.classList.toggle('rev', r && !f);
      m.text.textContent = f && r ? 'Motor: F and R both in!' : f ? 'Motor forward' : r ? 'Motor reverse' : 'Motor stopped';
      m.text.style.color = f && r ? '#b42318' : '';
    } else {
      const coil = m.kind;
      m.fan.classList.toggle('on', outputs[coil]);
      m.text.textContent = `Motor ${m.kind} ${outputs[coil] ? 'running' : 'stopped'}`;
    }
  }
  syncTimer();
  const { note, warn } = ioNote(S.sim);
  IO.note.textContent = note;
  IO.note.classList.toggle('warn', warn);
}

// real-time clock for the on-delay timer (the simulation itself is deterministic; this only feeds it time)
{
  let last = Date.now();
  window.setInterval(() => {
    const now = Date.now();
    const dt = Math.min(now - last, 1000);
    last = now;
    if (!IO || !S.level.devices.timer || !S.sim.coils.TR || S.sim.inputs.timerDone) return;
    const before = JSON.stringify([S.sim.outputs, S.sim.inputs.timerDone]);
    S.sim.advance(dt);
    if (JSON.stringify([S.sim.outputs, S.sim.inputs.timerDone]) !== before) {
      renderPrint();
      syncIO();
    } else syncTimer();
  }, 50);
}

// ---------------------------------------------------------------- placing cards
function reject(msg: string, slotId?: string) {
  say(msg, true);
  if (slotId) {
    const g = document.querySelector(`[data-slot="${slotId}"]`);
    g?.classList.remove('reject');
    void (g as SVGElement | null)?.getBoundingClientRect();
    g?.classList.add('reject');
  }
}

function placeCard(inst: string, from: string, slotId: string) {
  const def = slotDef(slotId);
  const spec = card(inst);
  if (def.locked) return reject('That symbol is part of the print. It is locked and cannot be moved or replaced.', slotId);
  if (spec.role !== def.role)
    return reject(`${spec.tag} is a ${spec.role}, but this position needs a ${def.role}. A ${def.role === 'load' ? 'load goes at the right end of its rung' : 'contact goes on the left of the load'}.`, slotId);
  if (from === slotId) return;
  const occ = S.slotCard[slotId];
  S.slotCard[slotId] = inst;
  if (from !== 'bin') S.slotCard[from] = occ && card(occ).role === slotDef(from).role ? occ : null;
  S.sel = null;
  after(occ ? `Swapped in ${spec.name}.` : `Placed ${spec.name}.`);
}

function removeCard(from: string) {
  if (from === 'bin') return;
  S.slotCard[from] = null;
  S.sel = null;
  after('Removed from the print. Back in the Parts Bin.');
}

function after(msg: string) {
  rebuildSim();
  hideHint();
  renderAll();
  say(msg);
}

// ---------------------------------------------------------------- pointer handling (drag, click-to-select)
interface Press {
  inst: string | null;
  from: string; // 'bin' | slot id | 'bin-area'
  x: number;
  y: number;
  started: boolean;
  ghost?: HTMLElement;
}
let press: Press | null = null;

function hitAt(x: number, y: number): { slot?: string; bin?: boolean } {
  const el = document.elementFromPoint(x, y);
  if (!el) return {};
  const slot = el.closest('[data-slot]') as HTMLElement | null;
  if (slot) return { slot: slot.dataset.slot };
  if (el.closest('#bin')) return { bin: true };
  return {};
}

function clearOver() {
  document.querySelectorAll('.slot.over, .slot.bad').forEach((e) => e.classList.remove('over', 'bad'));
  $('bin').classList.remove('over');
}

$('app').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || (e.target as Element).closest('.toolbar, #io')) return;
  const t = e.target as Element;
  const cardEl = t.closest('#bin .card[data-card]') as HTMLElement | null;
  const slotEl = t.closest('[data-slot]') as HTMLElement | null;
  if (cardEl) press = { inst: cardEl.dataset.card!, from: 'bin', x: e.clientX, y: e.clientY, started: false };
  else if (slotEl) {
    const id = slotEl.dataset.slot!;
    press = { inst: S.slotCard[id] ?? null, from: id, x: e.clientX, y: e.clientY, started: false };
  } else if (t.closest('#bin')) press = { inst: null, from: 'bin-area', x: e.clientX, y: e.clientY, started: false };
  if (press && press.inst) e.preventDefault();
});

window.addEventListener('pointermove', (e) => {
  if (!press) return;
  if (!press.started) {
    if (!press.inst || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
    press.started = true;
    const g = document.createElement('div');
    g.className = 'card ghost';
    g.innerHTML = cardSVG(card(press.inst));
    document.body.appendChild(g);
    press.ghost = g;
    document.querySelector(`#bin [data-card="${press.inst}"]`)?.classList.add('drag-origin');
    document.querySelector(`[data-slot="${press.from}"]`)?.classList.add('drag-origin');
    say('Drop it on a dashed slot, or back in the Parts Bin to remove it.');
  }
  press.ghost!.style.left = `${e.clientX}px`;
  press.ghost!.style.top = `${e.clientY}px`;
  clearOver();
  const h = hitAt(e.clientX, e.clientY);
  if (h.slot) {
    const def = slotDef(h.slot);
    const ok = !def.locked && card(press.inst!).role === def.role;
    document.querySelector(`[data-slot="${h.slot}"]`)?.classList.add(ok ? 'over' : 'bad');
  } else if (h.bin && press.from !== 'bin') $('bin').classList.add('over');
});

function endPress(e: PointerEvent | null, cancelled: boolean) {
  const p = press;
  press = null;
  if (!p) return;
  clearOver();
  p.ghost?.remove();
  document.querySelectorAll('.drag-origin').forEach((n) => n.classList.remove('drag-origin'));
  if (!e || cancelled) return;
  const h = hitAt(e.clientX, e.clientY);
  if (p.started && p.inst) {
    if (h.slot) placeCard(p.inst, p.from, h.slot);
    else if (h.bin) removeCard(p.from);
    return;
  }
  // plain click: tap-to-select, then tap-to-place
  clickAt(p, h);
}
window.addEventListener('pointerup', (e) => endPress(e, false));
window.addEventListener('pointercancel', () => endPress(null, true));

function clickAt(p: Press, h: { slot?: string; bin?: boolean }) {
  if (S.sel) {
    if (h.slot) {
      const from = selectedSlot() ?? 'bin';
      return placeCard(S.sel, from, h.slot);
    }
    if (h.bin) {
      if (p.inst === S.sel) {
        S.sel = null;
        renderAll();
        return say('Selection cleared.');
      }
      if (p.inst && p.from === 'bin') {
        S.sel = p.inst;
        renderAll();
        return say(`${card(p.inst).name}: ${card(p.inst).tip} Tap a slot to place it.`);
      }
      const from = selectedSlot();
      if (from) return removeCard(from);
      S.sel = null;
      return renderAll();
    }
    S.sel = null;
    return renderAll();
  }
  if (p.inst) {
    S.sel = p.inst;
    renderAll();
    say(`${card(p.inst).name}: ${card(p.inst).tip} Tap a slot to place it.`);
  } else if (h.slot && slotDef(h.slot).locked) {
    say('That symbol is part of the print. It is locked.');
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('modal').hidden) closeModal();
  else if (S.sel) {
    S.sel = null;
    renderAll();
  }
});

// ---------------------------------------------------------------- hints
function hideHint() {
  $('hintbar').hidden = true;
  S.flash = null;
}

function showHint() {
  S.hint = Math.min(3, S.hint + 1);
  const L = S.level;
  const fill = fillOf();
  const wrong = L.slots.find((s) => !s.locked && fill[s.id] !== s.ref);
  let text: string;
  S.flash = null;
  if (!wrong) {
    text = 'Every movable slot already matches the textbook print. Press Verify to check the behavior.';
  } else if (S.hint === 1) {
    text = L.hints[0];
  } else if (S.hint === 2) {
    text = L.hints[1];
    S.flash = wrong.id;
  } else {
    const have = fill[wrong.id] ? ` Take out ${card(fill[wrong.id]!).name}, then` : '';
    text = `${have ? have.trim() + ' put in' : 'Put'} ${card(wrong.ref).name} in the ${wrong.label} slot.`;
    S.flash = wrong.id;
  }
  const bar = $('hintbar');
  bar.hidden = false;
  bar.innerHTML = `<b>Hint ${S.hint}/3</b>${esc(text)}`;
  renderPrint();
}

// ---------------------------------------------------------------- dialogs
function openModal(html: string, wide = false) {
  const m = $('modal');
  m.innerHTML = `<div class="dlg${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  m.querySelector<HTMLElement>('[data-autofocus]')?.focus();
}
function closeModal() {
  $('modal').hidden = true;
  $('modal').innerHTML = '';
}
$('modal').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t === $('modal')) return closeModal();
  const act = t.closest('[data-act]') as HTMLElement | null;
  if (!act) return;
  const a = act.dataset.act!;
  closeModal();
  if (a === 'next') loadLevel(S.idx + 1);
  else if (a === 'levels') showLevels();
  else if (a === 'goto') loadLevel(Number(act.dataset.i));
  else if (a === 'hint') showHint();
  else if (a === 'study') openStudy(showLevels);
});
initStudy();

function dlg(title: string, body: string, foot: string, kind = '') {
  return `<div class="dlg-title ${kind}"><span>${esc(title)}</span><button class="dlg-x" data-act="close" aria-label="Close">×</button></div><div class="dlg-body">${body}</div><div class="dlg-foot">${foot}</div>`;
}

function lvlBtn(id: number) {
  const i = PLAY_IDS.indexOf(id);
  const l = LEVELS[i];
  const e = playEntry(id);
  const ok = unlocked(i);
  return `<button class="lvl${i === S.idx ? ' cur' : ''}" data-act="goto" data-i="${i}" ${ok ? '' : 'disabled'}><span class="no">#${l.id}</span><span class="t">${esc(l.title)}</span><span class="k${l.kind === 'practice' ? ' p' : ''}">${l.kind}</span><span class="ck">${S.solved.has(l.id) ? '✓' : ok ? '' : '🔒'}</span><span class="rd">${esc(e.note)}${e.placement ? `<br><i>${esc(e.placement)}</i>` : ''}</span></button>`;
}

function showLevels() {
  let body = '<div class="lvl-list">';
  let chap = '';
  for (const sec of buildSections()) {
    if (sec.chapter.key !== chap) {
      chap = sec.chapter.key;
      body += `<h3 class="lvl-ch">${esc(sec.chapter.label)} · ${esc(sec.chapter.title)}</h3>`;
    }
    const empty = !sec.ids.length;
    const head = sec.callback
      ? 'Chapter 2 callback'
      : sec.chapter.key === 'annexB'
        ? `${sec.unit!.title} (p. ${sec.unit!.page})`
        : `Unit ${sec.unit!.num} · ${sec.unit!.title}${sec.continued ? ' (continued)' : ''}`;
    const study =
      sec.chapter.key === 'ch1' && sec.unit?.num === 2
        ? `<button class="study-entry" data-act="study"><b>📚 Study</b><span>Flashcards, quizzes, and a symbol gallery for Unit 2: definitions, abbreviations, and symbols (265 cards)</span></button>`
        : '';
    body += `<div class="lvl-unit${empty ? ' empty' : ''}"><h4>${esc(head)}${empty ? '<span class="none">No levels yet</span>' : ''}</h4>${study}${sec.ids.map(lvlBtn).join('')}</div>`;
  }
  body += '</div>';
  openModal(
    dlg('Work Orders', body, `<button class="btn primary" data-act="study">📚 Study</button><button class="btn" data-act="close" data-autofocus>Close</button>`),
    true,
  );
}

const REF_EXTRA: { minLevel: number /* level id; compared by play position */; key: string; meaning: string }[] = [
  { minLevel: 7, key: 'PL2_STOPPED', meaning: 'Second pilot light (red). Same symbol as PL1; the tag and label say what it reports.' },
  { minLevel: 21, key: 'PL3_FWD', meaning: 'Pilot light with an amber lens. Same lamp symbol; the tag and label say what it reports.' },
];

function showReference() {
  const items: { key: string; meaning: string }[] = [];
  for (const l of LEVELS.slice(0, S.idx + 1)) for (const n of l.newSyms ?? []) items.push(n);
  for (const x of REF_EXTRA) if (S.idx >= PLAY_IDS.indexOf(x.minLevel)) items.push(x);
  const body =
    items.length === 0
      ? '<p>Symbols will be listed here as they are introduced.</p>'
      : `<div class="refgrid">${items
          .map((n) => `<div class="symrow"><div class="card">${cardSVG(CARDS[n.key])}</div><div class="meaning"><b>${esc(CARDS[n.key].name)}</b>${esc(n.meaning)}</div></div>`)
          .join('')}</div>`;
  openModal(
    dlg('Symbol reference', `<p class="dlg-meta">Symbols introduced so far</p>${body}`, `<button class="btn" data-act="close" data-autofocus>Close</button>`),
    true,
  );
}

function verify() {
  const L = S.level;
  const r = verifyFill(L, fillOf());
  if (r.failure?.kind === 'empty') {
    say(r.failure.text, true);
    openModal(dlg('Not finished', `<p>${esc(r.failure.text)}</p>`, `<button class="btn primary" data-act="close" data-autofocus>OK</button>`, 'bad'));
    return;
  }
  if (r.ok) {
    S.solved.add(L.id);
    save();
    buildWO();
    renderStatus();
    renderToolbar();
    const last = S.idx >= LEVELS.length - 1;
    say(`Work order ${L.id} complete.`);
    openModal(
      dlg(
        'Verified',
        `<div class="dlg-meta">Tests passed ${r.passed}/${r.total} · stress test passed</div><p><b>${last ? 'That was the last work order in this set.' : 'Work order complete!'}</b></p><p>${esc(L.takeaway)}</p>`,
        last
          ? `<button class="btn" data-act="close">Stay Here</button><button class="btn primary" data-act="levels" data-autofocus>Back to Levels</button>`
          : `<button class="btn" data-act="close">Stay Here</button><button class="btn primary" data-act="next" data-autofocus>Next Work Order ▶</button>`,
        'ok',
      ),
    );
  } else {
    const f = r.failure!;
    say(`Verify failed: ${f.text}`, true);
    openModal(
      dlg(
        f.kind === 'stress' ? 'Almost: stress test failed' : 'Not quite',
        `<div class="dlg-meta">Tests passed ${r.passed}/${r.total}${f.kind === 'stress' ? ' · stress test failed' : ''}</div>` +
          (f.kind === 'stress' ? `<p>It passes the scripted tests, but this shorter sequence breaks it:</p>` : '') +
          `<div class="dlg-quote">${esc(f.text)}</div>`,
        `<button class="btn" data-act="hint">Hint</button><button class="btn primary" data-act="close" data-autofocus>Keep Fixing</button>`,
        'bad',
      ),
    );
  }
}

// ---------------------------------------------------------------- toolbar
$('btn-prev').addEventListener('click', () => loadLevel(S.idx - 1));
$('btn-next').addEventListener('click', () => unlocked(S.idx + 1) && loadLevel(S.idx + 1));
$('btn-levels').addEventListener('click', showLevels);
$('btn-reset').addEventListener('click', () => loadLevel(S.idx));
$('btn-hint').addEventListener('click', showHint);
$('btn-ref').addEventListener('click', showReference);
$('btn-verify').addEventListener('click', verify);

// ---------------------------------------------------------------- boot
{
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* ignore */
  }
  const saved = parseProgress(raw, [...PLAY_IDS].sort((x, y) => x - y), PLAY_IDS[0]);
  S.solved = new Set(saved.solved);
  grand = saved.unlocked;
  loadLevel(bootPosition(PLAY_IDS, saved));
}
