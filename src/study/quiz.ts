// Multiple-choice question building. Distractors come from the same kind of card
// (definitions from definitions, abbreviations from abbreviations, symbols from symbols).
import { CARDS, type Card } from './unit2';
import { backText, symbolLabel } from './decks';
import { normalize } from './match';

export type Rng = () => number;

/** Small seeded generator so questions are reproducible in tests. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: T[], rng: Rng): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type Direction = 'term-to-meaning' | 'meaning-to-term' | 'symbol-to-name';

export interface Question {
  card: Card;
  direction: Direction;
  /** text prompt (empty for symbol questions, which show the drawing) */
  prompt: string;
  choices: string[];
  correct: number;
}

const termText = (c: Card) => (c.kind === 'sym' ? symbolLabel(c) : c.front);

/** Text of a card as an answer choice for the given direction. */
function choiceText(c: Card, d: Direction): string {
  if (d === 'term-to-meaning') return backText(c);
  if (d === 'meaning-to-term') return termText(c);
  return symbolLabel(c);
}

export function buildQuestion(card: Card, direction: Direction, rng: Rng, pool: Card[] = CARDS): Question {
  const correctText = choiceText(card, direction);
  const seen = new Set([normalize(correctText)]);
  const picks: string[] = [];
  for (const c of shuffle(pool, rng)) {
    if (c.kind !== card.kind || c.id === card.id) continue;
    const t = choiceText(c, direction);
    const n = normalize(t);
    if (seen.has(n)) continue;
    seen.add(n);
    picks.push(t);
    if (picks.length === 3) break;
  }
  const choices = shuffle([correctText, ...picks], rng);
  const prompt =
    direction === 'term-to-meaning' ? card.front : direction === 'meaning-to-term' ? backText(card) : '';
  return { card, direction, prompt, choices, correct: choices.indexOf(correctText) };
}
