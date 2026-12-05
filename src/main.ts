import './style.css';
import { CARDS, PB_LABEL, card, specKey } from './engine/cards';
import { Sim, ioNote } from './engine/sim';
import { circuitOf, refFill, verifyFill } from './engine/verify';
import { verifyWiring } from './engine/verifyWiring';
import { POWER_TERMINAL_TEXT, WiringSim, circuitOfWires, cloneWires, firstWrongWire, isPowerScrew, type Wire } from './engine/wiring';
import { isGroup, type Inputs, type OutputId, type SlotFill } from './engine/types';
import { LEVELS } from './levels/levels';
import type { LevelDef } from './levels/types';
import { renderDiagram } from './ui/diagram';
import { cardSVG } from './ui/symbols';
import { renderWiring } from './ui/wiringDiagram';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- progress
const KEY = 'umc-printfixer';
interface Saved {
  v: 1;
  solved: number[];
  idx: number;
}
function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw);
      if (j && j.v === 1 && Array.isArray(j.solved) && typeof j.idx === 'number') return j;
    }
  } catch {
    /* ignore */
  }
  return { v: 1, solved: [], idx: 0 };
}
function save() {
  const s: Saved = { v: 1, solved: [...S.solved], idx: S.idx };
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
}

// ---------------------------------------------------------------- state
type PlaySim = Sim | WiringSim;

const S = {
  idx: 0,
  solved: new Set<number>(),
  level: LEVELS[0] as LevelDef,
  slotCard: {} as Record<string, string | null>, // movable slot -> card instance id
  order: [] as string[], // bin display order (all movable card instances)
  sel: null as string | null,
  hint: 0,
  flash: null as string | null,
  sim: null as unknown as PlaySim,
  /** Ladder reference, kept in step with the I/O when the player is on a wiring diagram. */
  refSim: null as Sim | null,
  held: new Set<string>(),
  /** 'wiring' is the connection diagram; 'ladder' is the correct elementary print. */
  view: 'wiring' as 'wiring' | 'ladder',
  wires: [] as Wire[],
  selWire: null as string | null,
  /** null = not adding; '' = waiting for the first screw; otherwise the first screw's id. */
  addFrom: null as string | null,
  wireSeq: 1,
};

const cloneIn = (i: Inputs): Inputs => ({ ...i, pb: { ...i.pb }, ol: { ...i.ol } });
const isWiring = () => !!S.level.wiring;

const unlocked = (i: number) => i === 0 || S.solved.has(LEVELS[i - 1].id);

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
  S.view = 'wiring';
  S.selWire = null;
  S.addFrom = null;
  S.wireSeq = 1;
  S.wires = S.level.wiring ? cloneWires(S.level.wiring.startWires) : [];
  hideHint();
  rebuildSim();
  buildWO();
  buildIO();
  renderAll();
  say(
    isWiring()
      ? `Work order ${S.level.id}: ${S.level.title}. Drag a wire end onto another terminal.`
      : `Work order ${S.level.id}: ${S.level.title}. Drag symbols from the Parts Bin onto the dashed slots.`,
  );
  save();
}

function rebuildSim(keep?: Inputs) {
  if (S.level.wiring) {
    S.sim = new WiringSim(circuitOfWires(S.level.wiring, S.wires, S.level.timerPreset));
    S.refSim = new Sim(circuitOf(S.level, refFill(S.level)));
    if (keep) {
      S.sim.inputs = cloneIn(keep);
      S.refSim.inputs = cloneIn(keep);
      S.sim.refresh();
      S.refSim.refresh();
    }
  } else {
    S.sim = new Sim(circuitOf(S.level, fillOf()));
    S.refSim = null;
  }
  if (!keep) S.held.clear();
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

function termName(id: string): string {
  for (const d of S.level.wiring?.devices ?? []) {
    const t = d.terms.find((x) => x.id === id);
    if (t) return t.name;
  }
  return id;
}

function renderPrint() {
  const wiring = S.level.wiring;
  $('view-toggle').hidden = !wiring;
  document.querySelector('.workspace')?.classList.toggle('wiring', !!wiring);
  if (wiring && S.view === 'wiring') {
    const r = renderWiring({
      spec: wiring,
      wires: S.wires,
      sim: S.sim as WiringSim,
      selected: S.selWire,
      flash: S.flash,
    });
    const paper = $('paper');
    paper.innerHTML = r.svg;
    const svg = paper.querySelector('svg') as SVGSVGElement;
    svg.style.width = '100%';
    svg.style.height = 'auto';
    svg.style.maxHeight = '100%';
    $('print-title').textContent = 'Wiring diagram';
    $('print-note').textContent = 'Drag a wire end onto a screw · numbers match the ladder · gray wires are locked';
    $('view-wire').classList.add('on');
    $('view-ladder').classList.remove('on');
    return;
  }
  const ladderSim: Sim = wiring ? S.refSim! : (S.sim as Sim);
  const movable = new Set(Object.entries(S.slotCard).filter(([, v]) => v).map(([k]) => k));
  const r = renderDiagram({
    level: S.level,
    circuit: ladderSim.circuit,
    inp: ladderSim.inputs,
    coils: ladderSim.coils,
    outputs: ladderSim.outputs,
    movable,
    flashSlot: wiring ? null : S.flash,
    selectedSlot: wiring ? null : selectedSlot(),
  });
  const paper = $('paper');
  paper.innerHTML = r.svg;
  const svg = paper.querySelector('svg') as SVGSVGElement;
  svg.style.maxWidth = `${Math.round(r.width * 1.4)}px`;
  svg.style.maxHeight = `${Math.round(r.height * 1.4)}px`;
  // dense prints scale down only so far; below this the panel scrolls vertically instead
  svg.style.minHeight = `${Math.round(r.height * 0.6)}px`;
  const rungCount = S.level.rungs.reduce((a, item) => a + (isGroup(item) ? item.rungs.length : 1), 0);
  $('print-title').textContent = wiring ? 'Reference ladder' : 'Elementary diagram';
  $('print-note').textContent = wiring
    ? 'Correct elementary diagram · these wire numbers are the ones on the wiring diagram'
    : `${rungCount} rung${rungCount > 1 ? 's' : ''} · control circuit between L1 and L2`;
  $('view-wire').classList.remove('on');
  $('view-ladder').classList.add('on');
}

function renderBin() {
  const help = $('wire-help');
  const wiring = !!S.level.wiring;
  help.hidden = !wiring;
  $('bin-title').textContent = wiring ? 'Wiring' : 'Parts Bin';
  $('bin-note').textContent = wiring
    ? 'drag either end of a numbered wire · Add wire lands a new conductor on two screws'
    : 'drag a symbol onto a dashed slot · drag it back here to remove · or tap a symbol, then tap a slot';
  if (wiring) {
    const sel = S.wires.find((w) => w.id === S.selWire);
    const where = sel ? `${termName(sel.a)} → ${termName(sel.b)}` : 'nothing selected';
    $('wire-help-text').textContent = sel
      ? `Wire ${sel.num}${sel.locked ? ' (locked)' : ''}: ${where}`
      : 'Drag a numbered wire’s end onto another screw. Gray wires feed the motor and stay put.';
    ($('btn-add-wire') as HTMLButtonElement).classList.toggle('on', S.addFrom !== null);
    ($('btn-del-wire') as HTMLButtonElement).disabled = !sel || !!sel.locked;
    return;
  }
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
  if (isWiring()) {
    const n = S.wires.filter((w) => !w.locked).length;
    $('sb-slots').textContent = `Control wires: ${n}`;
    return;
  }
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
  h += `<h2>${esc(L.title)} ${solved ? '<span class="solved">✓ SOLVED</span>' : ''}</h2>`;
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
  if (L.note) h += `<div class="disclosure">${esc(L.note)}</div>`;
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
  S.refSim?.apply(a);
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

// ---------------------------------------------------------------- wiring diagram edits
interface WireDrag {
  id: string;
  end: 'a' | 'b';
}
let wireDrag: WireDrag | null = null;

function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

function paperSVG(): SVGSVGElement | null {
  return $('paper').querySelector('svg');
}

function wiringDown(e: PointerEvent): boolean {
  const t = e.target as Element;
  const end = t.closest('[data-wend]') as SVGElement | null;
  const wireEl = t.closest('[data-wire]') as SVGElement | null;
  const term = t.closest('[data-term]') as SVGElement | null;
  if (S.addFrom !== null) {
    if (!term) return false;
    e.preventDefault();
    const id = term.dataset.term!;
    if (S.level.wiring && isPowerScrew(S.level.wiring, id)) {
      say(POWER_TERMINAL_TEXT, true);
      return true;
    }
    if (S.addFrom === '') {
      S.addFrom = id;
      say(`New wire starts at ${termName(id)}. Click the screw for the other end.`);
      return true;
    }
    if (S.addFrom === id) {
      say('Pick a different screw for the other end.', true);
      return true;
    }
    const used = S.wires.map((w) => Number(w.num)).filter((n) => Number.isFinite(n));
    const num = String(Math.max(0, ...used) + 1);
    const wid = `add${S.wireSeq++}`;
    S.wires = [...S.wires, { id: wid, a: S.addFrom, b: id, num }];
    S.addFrom = null;
    S.selWire = wid;
    const keep = cloneIn(S.sim.inputs);
    rebuildSim(keep);
    renderAll();
    say(`Added wire ${num}, from ${termName(S.wires.find((w) => w.id === wid)!.a)} to ${termName(id)}.`);
    return true;
  }
  if (end) {
    const id = end.dataset.wend!;
    const w = S.wires.find((x) => x.id === id);
    if (!w || w.locked) {
      say('That conductor is part of the motor circuit. It stays put.', true);
      return true;
    }
    e.preventDefault();
    wireDrag = { id, end: end.dataset.end as 'a' | 'b' };
    const svg = paperSVG();
    svg?.classList.add('dragging');
    svg?.setPointerCapture(e.pointerId);
    document.querySelectorAll(`[data-wire="${id}"]`).forEach((n) => n.classList.add('dragging'));
    return true;
  }
  if (wireEl?.dataset.wire) {
    const id = wireEl.dataset.wire;
    const w = S.wires.find((x) => x.id === id);
    if (!w) return false;
    S.selWire = id;
    S.sel = null;
    renderAll();
    say(w.locked ? `${w.num === 'line' ? 'Motor lead' : 'Wire ' + w.num} is locked.` : `Wire ${w.num} selected. Drag either blue end onto a screw, or remove it.`);
    return true;
  }
  return false;
}

function moveWire(e: PointerEvent) {
  if (!wireDrag) return;
  const svg = paperSVG();
  if (!svg) return;
  const w = S.wires.find((x) => x.id === wireDrag!.id);
  if (!w) return;
  const fixedId = wireDrag.end === 'a' ? w.b : w.a;
  const fixed = svg.querySelector(`[data-term="${CSS.escape(fixedId)}"] .screw`) as SVGCircleElement | null;
  const p = svgPoint(svg, e.clientX, e.clientY);
  const rubber = svg.querySelector('#wire-rubber');
  if (fixed && rubber) rubber.setAttribute('d', `M${fixed.cx.baseVal.value} ${fixed.cy.baseVal.value} L${p.x} ${p.y}`);
  svg.querySelectorAll('.screwg.over').forEach((n) => n.classList.remove('over'));
  const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-term]');
  hit?.classList.add('over');
}

function dropWire(e: PointerEvent) {
  const drag = wireDrag;
  wireDrag = null;
  const svg = paperSVG();
  svg?.classList.remove('dragging');
  svg?.querySelector('#wire-rubber')?.setAttribute('d', '');
  if (!drag) return;
  const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-term]') as SVGElement | null;
  const w = S.wires.find((x) => x.id === drag.id);
  if (!w) return;
  if (!hit) {
    renderAll();
    say('Drop the end on a terminal screw.');
    return;
  }
  const to = hit.dataset.term!;
  if (S.level.wiring && isPowerScrew(S.level.wiring, to)) {
    renderAll();
    say(POWER_TERMINAL_TEXT, true);
    return;
  }
  const other = drag.end === 'a' ? w.b : w.a;
  if (to === other) {
    renderAll();
    say('A wire has to land on two different screws.', true);
    return;
  }
  if (to === w[drag.end]) {
    renderAll();
    say('That end is already on that screw.');
    return;
  }
  S.wires = S.wires.map((x) => (x.id === w.id ? { ...x, [drag.end]: to } : x));
  S.selWire = null;
  const keep = cloneIn(S.sim.inputs);
  rebuildSim(keep);
  renderAll();
  say(`Landed wire ${w.num} on ${termName(to)}.`);
}

function removeSelectedWire() {
  const w = S.wires.find((x) => x.id === S.selWire);
  if (!w) return say('Select a wire first.', true);
  if (w.locked) return say('That wire is locked.', true);
  S.wires = S.wires.filter((x) => x.id !== w.id);
  S.selWire = null;
  rebuildSim(cloneIn(S.sim.inputs));
  renderAll();
  say(`Removed wire ${w.num}.`);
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
  if (e.button !== 0 || (e.target as Element).closest('.toolbar, #io, .wire-help, button')) return;
  if (isWiring() && S.view === 'wiring' && wiringDown(e)) return;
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
  if (wireDrag) {
    moveWire(e);
    return;
  }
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
window.addEventListener('pointerup', (e) => {
  if (wireDrag) {
    dropWire(e);
    return;
  }
  endPress(e, false);
});
window.addEventListener('pointercancel', () => {
  if (wireDrag) {
    wireDrag = null;
    renderAll();
    return;
  }
  endPress(null, true);
});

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
  if ((e.key === 'Delete' || e.key === 'Backspace') && isWiring() && S.selWire && !(e.target as Element).closest('input, textarea')) {
    e.preventDefault();
    removeSelectedWire();
    return;
  }
  if (e.key !== 'Escape') return;
  if (S.addFrom !== null) {
    S.addFrom = null;
    renderAll();
    say('Add wire cancelled.');
    return;
  }
  if (!$('modal').hidden) closeModal();
  else if (S.sel || S.selWire) {
    S.sel = null;
    S.selWire = null;
    renderAll();
  }
});

// ---------------------------------------------------------------- hints
function hideHint() {
  $('hintbar').hidden = true;
  S.flash = null;
}

function showWireHint() {
  const spec = S.level.wiring!;
  S.hint = Math.min(3, S.hint + 1);
  const wrong = firstWrongWire(S.wires, spec.refWires);
  S.flash = null;
  let text: string;
  if (!wrong) {
    text = 'Nothing here disagrees with the reference landing. Press Verify. Any wiring that behaves the same way will pass.';
  } else if (S.hint === 1) text = S.level.hints[0];
  else if (S.hint === 2) {
    text = S.level.hints[1];
    S.flash = wrong;
  } else {
    text = spec.fixHint;
    S.flash = wrong;
  }
  const bar = $('hintbar');
  bar.hidden = false;
  bar.innerHTML = `<b>Hint ${S.hint}/3</b>${esc(text)}`;
  renderPrint();
}

function showHint() {
  if (isWiring()) {
    showWireHint();
    return;
  }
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
});

function dlg(title: string, body: string, foot: string, kind = '') {
  return `<div class="dlg-title ${kind}"><span>${esc(title)}</span><button class="dlg-x" data-act="close" aria-label="Close">×</button></div><div class="dlg-body">${body}</div><div class="dlg-foot">${foot}</div>`;
}

function showLevels() {
  const body = `<div class="lvl-list" style="grid-template-rows:repeat(${Math.ceil(LEVELS.length / 2)},auto)">${LEVELS.map((l, i) => {
    const ok = unlocked(i);
    return `<button class="lvl${i === S.idx ? ' cur' : ''}" data-act="goto" data-i="${i}" ${ok ? '' : 'disabled'}><span class="no">#${l.id}</span><span class="t">${esc(l.title)}</span><span class="k${l.kind === 'practice' ? ' p' : ''}">${l.kind}</span><span class="ck">${S.solved.has(l.id) ? '✓' : ok ? '' : '🔒'}</span></button>`;
  }).join('')}</div>`;
  openModal(dlg('Work Orders', body, `<button class="btn" data-act="close" data-autofocus>Close</button>`), true);
}

const REF_EXTRA: { minLevel: number; key: string; meaning: string }[] = [
  { minLevel: 7, key: 'PL2_STOPPED', meaning: 'Second pilot light (red). Same symbol as PL1; the tag and label say what it reports.' },
  { minLevel: 21, key: 'PL3_FWD', meaning: 'Pilot light with an amber lens. Same lamp symbol; the tag and label say what it reports.' },
];

function showReference() {
  const items: { key: string; meaning: string }[] = [];
  for (const l of LEVELS.filter((x) => x.id <= S.level.id)) for (const n of l.newSyms ?? []) items.push(n);
  for (const x of REF_EXTRA) if (S.level.id >= x.minLevel) items.push(x);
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
  const r = L.wiring ? verifyWiring(L, S.wires) : verifyFill(L, fillOf());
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
$('view-wire').addEventListener('click', () => {
  S.view = 'wiring';
  renderAll();
});
$('view-ladder').addEventListener('click', () => {
  S.view = 'ladder';
  renderAll();
});
$('btn-add-wire').addEventListener('click', () => {
  S.addFrom = S.addFrom === null ? '' : null;
  renderBin();
  say(S.addFrom === null ? 'Add wire cancelled.' : 'Click the first screw, then the second.');
});
$('btn-del-wire').addEventListener('click', removeSelectedWire);

// ---------------------------------------------------------------- boot
{
  const saved = loadSaved();
  S.solved = new Set(saved.solved.filter((n) => LEVELS.some((l) => l.id === n)));
  let i = Math.max(0, Math.min(LEVELS.length - 1, saved.idx));
  while (i > 0 && !unlocked(i)) i--;
  loadLevel(i);
}
