import { CARDS, type Card, type CardKind, type DeckId } from './unit2';

export type Mode = 'flash' | 'mc' | 'type' | 'name';

export interface Deck {
  id: string;
  title: string;
  cards: Card[];
  modes: Mode[];
}

export const MODE_LABEL: Record<Mode, string> = {
  flash: 'Flashcards',
  mc: 'Multiple choice',
  type: 'Type it',
  name: 'Name the symbol',
};

export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

const of = (d: DeckId) => CARDS.filter((c) => c.deck === d);

export const DECKS: Deck[] = [
  { id: 'def-af', title: 'Definitions A–F', cards: of('def-af'), modes: ['flash', 'mc'] },
  { id: 'def-go', title: 'Definitions G–O', cards: of('def-go'), modes: ['flash', 'mc'] },
  { id: 'def-pz', title: 'Definitions P–Z', cards: of('def-pz'), modes: ['flash', 'mc'] },
  { id: 'abbr', title: 'Abbreviations', cards: of('abbr'), modes: ['flash', 'mc', 'type'] },
  { id: 'sym-1a', title: 'Symbols, Table 1A', cards: of('sym-1a'), modes: ['flash', 'name'] },
  { id: 'sym-1b', title: 'Symbols, Table 1B', cards: of('sym-1b'), modes: ['flash', 'name'] },
  { id: 'sym-1c', title: 'Symbols, Table 1C', cards: of('sym-1c'), modes: ['flash', 'name'] },
  { id: 'all', title: 'Unit 2 — All', cards: CARDS, modes: ['flash', 'mc', 'type', 'name'] },
];

export const DECK_BY_ID: Record<string, Deck> = Object.fromEntries(DECKS.map((d) => [d.id, d]));

/** Which cards a mode uses from a deck (Type it: abbreviations only; Name the symbol: symbols only). */
export function modeCards(deck: Deck, mode: Mode): Card[] {
  const kinds: CardKind[] =
    mode === 'type' ? ['abbr'] : mode === 'name' ? ['sym'] : mode === 'mc' ? ['def', 'abbr'] : ['def', 'abbr', 'sym'];
  return deck.cards.filter((c) => kinds.includes(c.kind));
}

const nameCount: Record<string, number> = {};
for (const c of CARDS) if (c.kind === 'sym') nameCount[c.front] = (nameCount[c.front] ?? 0) + 1;

/** Printed symbol names that appear on more than one symbol card (these get a category suffix). */
export const DUPLICATE_SYMBOL_NAMES: string[] = Object.keys(nameCount).filter((n) => nameCount[n] > 1);

/** Text shown for a card's name: symbols with a repeated name get their category, e.g. "Iron Core (Inductor)". */
export function symbolLabel(c: Card): string {
  return c.kind === 'sym' && nameCount[c.front] > 1 ? `${c.front} (${c.group})` : c.front;
}

/** Front/back as shown in flashcards and quizzes. */
export function backText(c: Card): string {
  return c.kind === 'sym' ? symbolLabel(c) : c.back;
}
