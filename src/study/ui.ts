// Study overlay: deck list, flashcards, multiple choice, type it, name the symbol, symbol gallery.
import { CARD_BY_ID, DECKS, DECK_BY_ID, MODE_LABEL, backText, modeCards, symbolLabel, type Deck, type Mode } from './decks';
import { answer, boxCounts, newSched, nextCard, type Boxes, type Sched } from './leitner';
import { isCorrectAnswer } from './match';
import { buildQuestion, shuffle, type Direction, type Question } from './quiz';
import { loadStudy, saveStudy, type StudyProgress } from './storage';
import type { Card } from './unit2';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TITLE = 'Chapter 1 › Unit 2 · Definitions, Abbreviations, and Symbols';

let root: HTMLElement;
let onClose: () => void = () => {};
let progress: StudyProgress;

type DirChoice = 'mixed' | 'term-to-meaning' | 'meaning-to-term';
interface Flash { kind: 'flash'; deck: Deck; ids: string[]; boxes: Boxes; sched: Sched; cur: string; flipped: boolean; n: number }
interface Quiz {
  kind: 'quiz';
  mode: 'mc' | 'type' | 'name';
  deck: Deck;
  order: Card[];
  i: number;
  q: Question | null;
  picked: number | null;
  typed: string | null;
  ok: boolean | null;
  right: number;
  dir: DirChoice;
}
type View = { kind: 'decks' } | { kind: 'gallery' } | Flash | Quiz;
let view: View = { kind: 'decks' };

function persist() {
  saveStudy(localStorage, progress);
}
function see(id: string) {
  if (!progress.seen[id]) {
    progress.seen[id] = true;
    persist();
  }
}

// ---------------------------------------------------------------- public
export function openStudy(back: () => void) {
  root = document.getElementById('study')!;
  onClose = back;
  progress = loadStudy(localStorage);
  view = { kind: 'decks' };
  root.hidden = false;
  render();
}
function close() {
  root.hidden = true;
  root.innerHTML = '';
  onClose();
}

// ---------------------------------------------------------------- render
function frame(sub: string, body: string, backLabel: string): string {
  return (
    `<div class="study-bar"><button class="btn" data-act="back">◀ ${esc(backLabel)}</button>` +
    `<div class="study-bar-t"><span class="study-bar-top">Study</span><span class="study-bar-sub">${esc(sub)}</span></div></div>` +
    `<div class="study-body">${body}</div>`
  );
}

function render() {
  if (view.kind === 'decks') root.innerHTML = frame(TITLE, decksHTML(), 'Work Orders');
  else if (view.kind === 'gallery') root.innerHTML = frame('Symbol gallery · Tables 1A, 1B, 1C', galleryHTML(), 'Decks');
  else if (view.kind === 'flash') root.innerHTML = frame(`${view.deck.title} · Flashcards`, flashHTML(view), 'Decks');
  else root.innerHTML = frame(`${view.deck.title} · ${MODE_LABEL[view.mode]}`, quizHTML(view), 'Decks');
  if (view.kind === 'quiz' && view.mode === 'type' && view.ok === null) root.querySelector<HTMLInputElement>('#type-in')?.focus();
  root.querySelector<HTMLElement>('[data-autofocus]')?.focus();
}

function decksHTML(): string {
  const cards = DECKS.map((d) => {
    const ids = d.cards.map((c) => c.id);
    const b5 = ids.filter((id) => progress.boxes[id] === 5).length;
    const seen = ids.filter((id) => progress.seen[id]).length;
    const counts = boxCounts(ids, progress.boxes);
    const bar = counts.map((n, i) => `<span class="bx b${i + 1}" style="flex:${n}" title="Box ${i + 1}: ${n}"></span>`).join('');
    const modes = d.modes
      .map((m) => `<button class="btn mode" data-act="start" data-deck="${d.id}" data-mode="${m}">${MODE_LABEL[m]}</button>`)
      .join('');
    const note =
      d.id === 'all'
        ? `<div class="deck-note">Multiple choice uses definitions and abbreviations; Type it uses only abbreviation cards; Name the symbol uses only symbol cards.</div>`
        : '';
    return (
      `<div class="deck${d.id === 'all' ? ' all' : ''}"><div class="deck-h"><h3>${esc(d.title)}</h3><span class="deck-n">${d.cards.length} cards</span></div>` +
      `<div class="deck-p"><b>${b5} / ${d.cards.length}</b> in box 5 · ${seen} seen</div>` +
      `<div class="boxbar" aria-label="Cards per Leitner box">${bar}</div>` +
      `<div class="deck-modes">${modes}</div>${note}</div>`
    );
  }).join('');
  return (
    `<p class="study-intro">Pick a deck and a mode. Flashcards use five Leitner boxes: <b>Got it</b> moves a card up a box, <b>Missed</b> sends it back to box 1.</p>` +
    `<div class="deck-grid">${cards}</div>` +
    `<div class="gal-link"><button class="btn mode" data-act="gallery">Symbol gallery (all 51 symbols)</button></div>`
  );
}

function galleryHTML(): string {
  const tables: [string, string][] = [
    ['sym-1a', 'Table 1A · Pushbuttons, selector switches, wiring, and connections'],
    ['sym-1b', 'Table 1B · Supplementary contacts'],
    ['sym-1c', 'Table 1C · Contacts, timed contacts, overloads, transformers, inductors, coils, pilot lights'],
  ];
  return tables
    .map(([id, title]) => {
      const cells = DECK_BY_ID[id].cards
        .map((c, i, all) => {
          const head = i === 0 || all[i - 1].group !== c.group ? `<div class="gal-grp">${esc(c.group ?? '')}${c.group === 'Pilot light' ? ' <i>(color indicated by letter)</i>' : ''}</div>` : '';
          const wide = (c.svg ?? '').match(/viewBox="[\d.]+ [\d.]+ (\d+)/)?.[1];
          return `${head}<figure class="gal-c${wide && +wide >= 280 ? ' wide' : ''}">${c.svg}<figcaption>${esc(symbolLabel(c))}</figcaption></figure>`;
        })
        .join('');
      return `<h3 class="gal-h">${esc(title)}</h3><div class="gal">${cells}</div>`;
    })
    .join('');
}

const cardFront = (c: Card) => (c.kind === 'sym' ? `<div class="fc-sym">${c.svg}</div>` : `<div class="fc-txt${c.kind === 'abbr' ? ' abbr' : ''}">${esc(c.front)}</div>`);

function flashHTML(f: Flash): string {
  const c = CARD_BY_ID[f.cur];
  const box = f.boxes[f.cur] ?? 1;
  const counts = boxCounts(f.ids, f.boxes);
  const stats = counts.map((n, i) => `<span class="bs"><i class="bx b${i + 1}"></i>Box ${i + 1}: ${n}</span>`).join('');
  const back = f.flipped ? `<div class="fc-back">${esc(backText(c))}</div>` : '';
  return (
    `<div class="fc-stats">${stats}</div>` +
    `<div class="fc${f.flipped ? ' flipped' : ''}"><div class="fc-box">Box ${box}${f.boxes[f.cur] ? '' : ' · new'}</div>${cardFront(c)}${back}</div>` +
    `<div class="fc-btns">` +
    (f.flipped
      ? `<button class="btn miss" data-act="miss">✗ Missed</button><button class="btn got" data-act="got" data-autofocus>✓ Got it</button>`
      : `<button class="btn big" data-act="flip" data-autofocus>Flip</button>`) +
    `</div><div class="study-hint">Cards answered this session: ${f.n} · ← missed · → got it (after flipping)</div>`
  );
}

function quizHTML(z: Quiz): string {
  const total = z.order.length;
  if (z.i >= total) {
    return `<div class="q-done"><h2>Round complete</h2><p>${z.right} / ${total} correct.</p><div class="fc-btns"><button class="btn big" data-act="again" data-autofocus>Another round</button><button class="btn big" data-act="back">Back to decks</button></div></div>`;
  }
  const prog = `<div class="q-prog">Question ${z.i + 1} of ${total} · ${z.right} correct</div>`;
  const dirBar =
    z.mode === 'mc'
      ? `<div class="seg dirs">${(['mixed', 'term-to-meaning', 'meaning-to-term'] as DirChoice[])
          .map((d) => `<button class="${z.dir === d ? 'on' : ''}" data-act="dir" data-dir="${d}">${d === 'mixed' ? 'Both directions' : d === 'term-to-meaning' ? 'Term → meaning' : 'Meaning → term'}</button>`)
          .join('')}</div>`
      : '';
  const answered = z.ok !== null;
  const next = answered ? `<div class="fc-btns"><button class="btn big" data-act="qnext" data-autofocus>Next ▶</button></div>` : '';

  if (z.mode === 'type') {
    const c = z.order[z.i];
    const fb = answered
      ? `<div class="fb ${z.ok ? 'ok' : 'bad'}">${z.ok ? '✓ Correct' : '✗ Not quite'}<div class="fb-ans">${esc(c.front)} = <b>${esc(c.back)}</b></div></div>`
      : '';
    return (
      `${prog}<div class="q"><div class="q-lab">What does this abbreviation stand for?</div><div class="q-big">${esc(c.front)}</div>` +
      `<form class="type-form" data-form="type"><input id="type-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type what it stands for" value="${esc(z.typed ?? '')}" ${answered ? 'disabled' : ''}/>` +
      (answered ? '' : `<button class="btn big" type="submit">Check</button>`) +
      `</form>${fb}</div>${next}<div class="study-hint">Case, punctuation, extra spaces, and “&” for “and” are ignored.</div>`
    );
  }

  const q = z.q!;
  const lab =
    q.direction === 'term-to-meaning'
      ? z.mode === 'mc' && q.card.kind === 'abbr' ? 'What does this abbreviation stand for?' : 'What does this term mean?'
      : q.direction === 'meaning-to-term'
        ? q.card.kind === 'abbr' ? 'Which abbreviation stands for this?' : 'Which term matches this meaning?'
        : 'Name this symbol';
  const stem =
    q.direction === 'symbol-to-name'
      ? `<div class="q-sym">${q.card.svg}</div>`
      : `<div class="${q.direction === 'meaning-to-term' ? 'q-meaning' : 'q-big'}">${esc(q.prompt)}</div>`;
  const choices = q.choices
    .map((t, i) => {
      let cls = 'ch';
      if (answered) cls += i === q.correct ? ' right' : i === z.picked ? ' wrong' : '';
      return `<button class="${cls}" data-act="pick" data-i="${i}" ${answered ? 'disabled' : ''}><span class="ch-k">${i + 1}</span><span>${esc(t)}</span></button>`;
    })
    .join('');
  const fb = answered ? `<div class="fb ${z.ok ? 'ok' : 'bad'}">${z.ok ? '✓ Correct' : '✗ Incorrect'}<div class="fb-ans">Answer: <b>${esc(q.choices[q.correct])}</b></div></div>` : '';
  return `${prog}${dirBar}<div class="q"><div class="q-lab">${lab}</div>${stem}<div class="chs${q.direction === 'symbol-to-name' ? ' two' : ''}">${choices}</div>${fb}</div>${next}`;
}

// ---------------------------------------------------------------- sessions
function startFlash(deck: Deck) {
  const ids = modeCards(deck, 'flash').map((c) => c.id);
  const boxes = { ...progress.boxes };
  const sched = newSched();
  const cur = nextCard(ids, boxes, sched);
  see(cur);
  view = { kind: 'flash', deck, ids, boxes, sched, cur, flipped: false, n: 0 };
}

function startQuiz(deck: Deck, mode: 'mc' | 'type' | 'name', dir: DirChoice = 'mixed') {
  const order = shuffle(modeCards(deck, mode), Math.random);
  view = { kind: 'quiz', mode, deck, order, i: 0, q: null, picked: null, typed: null, ok: null, right: 0, dir };
  loadQuestion(view);
}

function loadQuestion(z: Quiz) {
  z.picked = null;
  z.typed = null;
  z.ok = null;
  if (z.i >= z.order.length) return;
  const c = z.order[z.i];
  see(c.id);
  if (z.mode === 'type') return void (z.q = null);
  const d: Direction =
    z.mode === 'name' ? 'symbol-to-name' : z.dir === 'mixed' ? (Math.random() < 0.5 ? 'term-to-meaning' : 'meaning-to-term') : z.dir;
  z.q = buildQuestion(c, d, Math.random);
}

function grade(f: Flash, gotIt: boolean) {
  const r = answer(f.boxes, f.sched, f.cur, gotIt);
  f.boxes = r.boxes;
  f.sched = r.sched;
  progress.boxes = { ...progress.boxes, [f.cur]: r.boxes[f.cur] };
  progress.seen[f.cur] = true;
  persist();
  f.n++;
  f.cur = nextCard(f.ids, f.boxes, f.sched);
  see(f.cur);
  f.flipped = false;
}

// ---------------------------------------------------------------- events
function onAct(act: string, el: HTMLElement) {
  if (act === 'back') {
    if (view.kind === 'decks') return close();
    view = { kind: 'decks' };
  } else if (act === 'gallery') view = { kind: 'gallery' };
  else if (act === 'start') {
    const deck = DECK_BY_ID[el.dataset.deck!];
    const mode = el.dataset.mode as Mode;
    if (mode === 'flash') startFlash(deck);
    else startQuiz(deck, mode);
  } else if (view.kind === 'flash') {
    if (act === 'flip') view.flipped = true;
    else if (act === 'got') grade(view, true);
    else if (act === 'miss') grade(view, false);
  } else if (view.kind === 'quiz') {
    const z = view;
    if (act === 'pick' && z.ok === null && z.q) {
      z.picked = Number(el.dataset.i);
      z.ok = z.picked === z.q.correct;
      if (z.ok) z.right++;
    } else if (act === 'qnext') {
      z.i++;
      loadQuestion(z);
    } else if (act === 'again') startQuiz(z.deck, z.mode, z.dir);
    else if (act === 'dir') {
      z.dir = el.dataset.dir as DirChoice;
      if (z.ok === null) loadQuestion(z);
    }
  }
  render();
}

function onSubmitType(z: Quiz) {
  const input = root.querySelector<HTMLInputElement>('#type-in');
  if (!input || z.ok !== null) return;
  const c = z.order[z.i];
  z.typed = input.value;
  z.ok = isCorrectAnswer(c.front, c.back, input.value);
  if (z.ok) z.right++;
  render();
}

export function initStudy() {
  root = document.getElementById('study')!;
  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (el && !(el as HTMLButtonElement).disabled) onAct(el.dataset.act!, el);
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    if (view.kind === 'quiz') onSubmitType(view);
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (root.hidden) return;
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        return onAct('back', root);
      }
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      // Enter/space already press the focused Flip / Got it / Next button
      if (view.kind === 'flash' && view.flipped) {
        if (e.key === 'ArrowRight') onAct('got', root);
        else if (e.key === 'ArrowLeft') onAct('miss', root);
      } else if (view.kind === 'quiz' && view.mode !== 'type' && view.ok === null) {
        const n = Number(e.key);
        if (n >= 1 && n <= 4) {
          const b = document.createElement('button');
          b.dataset.i = String(n - 1);
          onAct('pick', b);
        }
      }
    },
    true,
  );
}
