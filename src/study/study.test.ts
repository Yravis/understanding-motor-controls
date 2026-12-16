import { describe, expect, it } from 'vitest';
import { CARDS } from './unit2';
import { DECKS, DECK_BY_ID, DUPLICATE_SYMBOL_NAMES, modeCards, symbolLabel } from './decks';
import { GAP, answer, boxOf, newSched, nextCard, type Boxes } from './leitner';
import { acceptedAnswers, isCorrectAnswer, normalize } from './match';
import { buildQuestion, mulberry32 } from './quiz';
import { STUDY_KEY, emptyProgress, loadStudy, parseStudy, saveStudy } from './storage';

describe('decks', () => {
  it('has the exact deck sizes', () => {
    const n = (id: string) => DECK_BY_ID[id].cards.length;
    expect([n('def-af'), n('def-go'), n('def-pz'), n('abbr'), n('sym-1a'), n('sym-1b'), n('sym-1c')]).toEqual([38, 38, 43, 95, 19, 12, 20]);
    expect(n('all')).toBe(265);
    expect(CARDS.length).toBe(265);
    expect(DECKS.length).toBe(8);
  });
  it('has unique ids', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
  });
  it('gives every symbol card an SVG', () => {
    const syms = CARDS.filter((c) => c.kind === 'sym');
    expect(syms.length).toBe(51);
    for (const c of syms) expect(c.svg, c.id).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
  it('keeps stable id formats', () => {
    expect(CARDS[0].id).toBe('def-af-01');
    expect(CARDS.find((c) => c.front === 'ac')!.id).toBe('abbr-04');
    expect(CARDS.find((c) => c.deck === 'sym-1a')!.id).toBe('sym-1a-01');
  });
  it('restricts modes by card kind', () => {
    expect(modeCards(DECK_BY_ID.all, 'type').every((c) => c.kind === 'abbr')).toBe(true);
    expect(modeCards(DECK_BY_ID.all, 'type').length).toBe(95);
    expect(modeCards(DECK_BY_ID.all, 'name').length).toBe(51);
    expect(DECK_BY_ID.abbr.modes).toContain('type');
    expect(DECK_BY_ID['def-af'].modes).not.toContain('type');
  });
  it('disambiguates repeated symbol names with their category', () => {
    expect(DUPLICATE_SYMBOL_NAMES.sort()).toEqual(['Air Core', 'Iron Core']);
    const labels = CARDS.filter((c) => c.kind === 'sym').map(symbolLabel);
    expect(new Set(labels).size).toBe(51);
    expect(labels).toContain('Iron Core (Transformer)');
    expect(labels).toContain('Iron Core (Inductor)');
    expect(labels).toContain('Air Core (Inductor)');
  });
});

describe('Leitner', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  it('starts new cards in box 1', () => {
    expect(boxOf({}, 'a')).toBe(1);
  });
  it('got it moves up one box, capped at 5', () => {
    let boxes: Boxes = {};
    let s = newSched();
    const seq: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = answer(boxes, s, 'a', true);
      boxes = r.boxes;
      s = r.sched;
      seq.push(boxes.a);
    }
    expect(seq).toEqual([2, 3, 4, 5, 5, 5]);
  });
  it('a miss sends the card back to box 1', () => {
    const r = answer({ a: 4 }, newSched(), 'a', false);
    expect(r.boxes.a).toBe(1);
  });
  it('a missed card comes back soon', () => {
    let boxes: Boxes = {};
    let s = newSched();
    // learn everything once, then miss "a"
    const first = nextCard(ids, boxes, s);
    expect(first).toBe('a');
    let r = answer(boxes, s, 'a', false);
    boxes = r.boxes;
    s = r.sched;
    let gap = 0;
    for (;;) {
      const c = nextCard(ids, boxes, s);
      if (c === 'a') break;
      r = answer(boxes, s, c, true);
      boxes = r.boxes;
      s = r.sched;
      gap++;
      expect(gap).toBeLessThan(10);
    }
    expect(gap).toBeLessThanOrEqual(GAP[1]);
  });
  it('lower boxes are served before higher ones when due', () => {
    const s = { ...newSched(), turn: 100 };
    expect(nextCard(['a', 'b', 'c'], { a: 5, b: 3, c: 2 }, s)).toBe('c');
  });
  it('box 5 cards are rare while lower-box cards are due', () => {
    expect(GAP[5]).toBeGreaterThan(GAP[4]);
    expect(GAP[1]).toBeLessThan(GAP[2]);
    const many = Array.from({ length: 12 }, (_, i) => `c${i}`);
    // c0 reaches box 5; every other card is always missed
    let boxes: Boxes = {};
    let s = newSched();
    for (let i = 0; i < 4; i++) {
      const r = answer(boxes, s, 'c0', true);
      boxes = r.boxes;
      s = r.sched;
    }
    expect(boxes.c0).toBe(5);
    const shown: string[] = [];
    for (let i = 0; i < 40; i++) {
      const c = nextCard(many, boxes, s);
      shown.push(c);
      const r = answer(boxes, s, c, false);
      boxes = r.boxes;
      s = r.sched;
    }
    expect(shown).not.toContain('c0');
  });
  it('is deterministic and never repeats the same card back-to-back', () => {
    const run = () => {
      let boxes: Boxes = {};
      let s = newSched();
      const out: string[] = [];
      for (let i = 0; i < 30; i++) {
        const c = nextCard(ids, boxes, s);
        out.push(c);
        const r = answer(boxes, s, c, i % 3 !== 0);
        boxes = r.boxes;
        s = r.sched;
      }
      return out;
    };
    const a = run();
    expect(run()).toEqual(a);
    for (let i = 1; i < a.length; i++) expect(a[i]).not.toBe(a[i - 1]);
  });
});

describe('answer matching', () => {
  const abbr = (a: string) => CARDS.find((c) => c.kind === 'abbr' && c.front === a)!;
  const ok = (a: string, input: string) => isCorrectAnswer(a, abbr(a).back, input);
  it('ignores case, punctuation and spacing', () => {
    expect(ok('FLC', 'full-load current')).toBe(true);
    expect(ok('FLC', '  FULL   LOAD  current ')).toBe(true);
    expect(ok('FLC', 'Full load current.')).toBe(true);
    expect(ok('DPDT', 'double pole double throw')).toBe(true);
    expect(ok('DPDT', 'double-pole, double-throw')).toBe(true);
  });
  it('rejects wrong or empty answers', () => {
    expect(ok('FLC', 'full load voltage')).toBe(false);
    expect(ok('FLC', '')).toBe(false);
    expect(ok('FLC', '   ')).toBe(false);
  });
  it('treats & as and', () => {
    expect(isCorrectAnswer('X', 'Salt and pepper', 'salt & pepper')).toBe(true);
    expect(isCorrectAnswer('X', 'Salt & pepper', 'Salt and pepper')).toBe(true);
    expect(normalize('A&B')).toBe('a and b');
  });
  it('accepts either meaning or both for S', () => {
    for (const good of ['slow', 'Switch', 'slow or switch', 'Slow, switch', 'slow, or switch', 'SLOW & SWITCH']) expect(ok('S', good), good).toBe(true);
    for (const bad of ['fast', 'slow or fast', 'sw', '']) expect(ok('S', bad), bad).toBe(false);
  });
  it('accepts either meaning or both for M', () => {
    for (const good of ['main line', 'Motor', 'main line or motor', 'Main Line, Motor', 'Main Line or Motor']) expect(ok('M', good), good).toBe(true);
    for (const bad of ['main', 'line', 'motors', 'main line or generator']) expect(ok('M', bad), bad).toBe(false);
  });
  it('accepts the answer with or without a parenthetical part', () => {
    expect(ok('LT', 'Lamp (Light)')).toBe(true);
    expect(ok('LT', 'lamp light')).toBe(true);
    expect(ok('LT', 'lamp')).toBe(true);
    expect(ok('PL', 'Pilot light')).toBe(true);
    expect(ok('PL', 'pilot light (indicator light)')).toBe(true);
    expect(acceptedAnswers('OT', 'One time (nontime)')).toContain('One time');
  });
  it('accepts every printed answer for every abbreviation card', () => {
    for (const c of CARDS.filter((x) => x.kind === 'abbr')) expect(isCorrectAnswer(c.front, c.back, c.back), c.id).toBe(true);
  });
});

describe('multiple choice', () => {
  it('builds 4 distinct choices from the same card kind', () => {
    const rng = mulberry32(7);
    for (const card of CARDS) {
      const dirs = card.kind === 'sym' ? (['symbol-to-name'] as const) : (['term-to-meaning', 'meaning-to-term'] as const);
      for (const d of dirs) {
        const q = buildQuestion(card, d, rng);
        expect(q.choices.length, card.id).toBe(4);
        expect(new Set(q.choices.map((x) => x.toLowerCase())).size, card.id).toBe(4);
        expect(q.choices[q.correct]).toBe(d === 'meaning-to-term' ? (card.kind === 'sym' ? symbolLabel(card) : card.front) : d === 'term-to-meaning' ? card.back : symbolLabel(card));
      }
    }
  });
  it('draws distractors only from the same card kind', () => {
    const rng = mulberry32(3);
    const abbrBacks = new Set(CARDS.filter((c) => c.kind === 'abbr').map((c) => c.back));
    const defBacks = new Set(CARDS.filter((c) => c.kind === 'def').map((c) => c.back));
    for (const c of CARDS.filter((x) => x.kind === 'abbr').slice(0, 20)) {
      for (const t of buildQuestion(c, 'term-to-meaning', rng).choices) expect(abbrBacks.has(t)).toBe(true);
    }
    for (const c of CARDS.filter((x) => x.kind === 'def').slice(0, 20)) {
      for (const t of buildQuestion(c, 'term-to-meaning', rng).choices) expect(defBacks.has(t)).toBe(true);
    }
    const symLabels = new Set(CARDS.filter((c) => c.kind === 'sym').map(symbolLabel));
    for (const c of CARDS.filter((x) => x.kind === 'sym')) {
      for (const t of buildQuestion(c, 'symbol-to-name', rng).choices) expect(symLabels.has(t)).toBe(true);
    }
  });
  it('is reproducible for a given seed', () => {
    const c = CARDS[10];
    expect(buildQuestion(c, 'term-to-meaning', mulberry32(1))).toEqual(buildQuestion(c, 'term-to-meaning', mulberry32(1)));
  });
});

describe('progress storage', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  it('uses the umc-study key and never touches umc-printfixer', () => {
    expect(STUDY_KEY).toBe('umc-study');
    const touched: string[] = [];
    const store = {
      getItem: (k: string) => (touched.push(`get:${k}`), null),
      setItem: (k: string, _v: string) => void touched.push(`set:${k}`),
    };
    loadStudy(store);
    saveStudy(store, emptyProgress());
    expect(touched).toEqual(['get:umc-study', 'set:umc-study']);
  });
  it('round-trips progress', () => {
    const s = memory();
    const p = emptyProgress();
    p.boxes['abbr-01'] = 3;
    p.seen['abbr-01'] = true;
    p.seen['abbr-02'] = true;
    saveStudy(s, p);
    expect(JSON.parse(s.m.get('umc-study')!).v).toBe(1);
    expect(loadStudy(s)).toEqual(p);
    expect([...s.m.keys()]).toEqual(['umc-study']);
  });
  it('falls back to empty progress on garbage', () => {
    for (const raw of [null, '', 'not json', '{', '[]', '"x"', '123', '{"v":2}', '{"v":1,"boxes":5}']) expect(parseStudy(raw)).toEqual(emptyProgress());
  });
  it('drops invalid box values', () => {
    const p = parseStudy(JSON.stringify({ v: 1, boxes: { a: 9, b: 0, c: 'x', d: 2.5, e: 4 }, seen: { z: true, y: 1 } }));
    expect(p.boxes).toEqual({ e: 4 });
    expect(p.seen).toEqual({ z: true, e: true });
  });
});

// Optional: compare against the approved card list when the notes folder is present locally.
// (node:fs is reached through process.getBuiltinModule so the app's tsconfig needs no node types)
type Fs = { existsSync(p: string): boolean; readFileSync(p: string, enc: string): string };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): unknown } }).process.getBuiltinModule('node:fs') as Fs;
const existsSync = fs.existsSync;
const readFileSync = fs.readFileSync;
const CARDS_MD = '/workspace/understanding-motor-controls-notes/unit2-cards/cards.md';
describe.skipIf(!existsSync(CARDS_MD))('card text matches cards.md', () => {
  const md = existsSync(CARDS_MD) ? readFileSync(CARDS_MD, 'utf8') : '';
  it('definitions match exactly', () => {
    const rows = [...md.matchAll(/^\d+\. \*\*(.+?)\*\* — (.+)$/gm)].map((m) => [m[1], m[2].replace(/\*/g, '')]);
    const defs = CARDS.filter((c) => c.kind === 'def').map((c) => [c.front, c.back]);
    for (const d of defs) expect(rows.some((r) => r[0] === d[0] && r[1] === d[1]), d[0]).toBe(true);
    expect(defs.length).toBe(119);
  });
  it('abbreviations match exactly', () => {
    const rows = [...md.matchAll(/^\| \d+ \| (.+?) \| (.+?) \|/gm)].map((m) => [m[1], m[2]]);
    const abbr = CARDS.filter((c) => c.kind === 'abbr').map((c) => [c.front, c.back]);
    expect(abbr).toEqual(rows);
  });
});
