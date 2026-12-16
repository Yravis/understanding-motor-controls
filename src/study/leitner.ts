// Leitner spaced repetition, 5 boxes. Pure and deterministic (no randomness, no clock).

export const MAX_BOX = 5;
export type Boxes = Record<string, number>;

/** How many cards later a card is due again, by box it just landed in. Lower boxes come back sooner. */
export const GAP: readonly number[] = [0, 3, 6, 12, 24, 48];

export interface Sched {
  /** number of answers given this session */
  turn: number;
  /** card id → turn at which it is next due (unseen cards are due at 0) */
  due: Record<string, number>;
  /** cards missed this session and not yet answered correctly */
  missed: Record<string, true>;
  last: string | null;
}

export const newSched = (): Sched => ({ turn: 0, due: {}, missed: {}, last: null });

/** New cards start in box 1. */
export const boxOf = (boxes: Boxes, id: string): number => boxes[id] ?? 1;

export const promote = (box: number): number => Math.min(MAX_BOX, box + 1);

/** Record an answer: "got it" moves up one box (cap 5); a miss goes back to box 1 and returns soon. */
export function answer(boxes: Boxes, sched: Sched, id: string, gotIt: boolean): { boxes: Boxes; sched: Sched } {
  const box = gotIt ? promote(boxOf(boxes, id)) : 1;
  const turn = sched.turn + 1;
  const missed = { ...sched.missed };
  if (gotIt) delete missed[id];
  else missed[id] = true;
  return {
    boxes: { ...boxes, [id]: box },
    sched: { turn, due: { ...sched.due, [id]: turn + GAP[box] }, missed, last: id },
  };
}

/**
 * Pick the next card from `ids` (deck order). Priority: a missed card that is due again, then
 * the due card in the lowest box (earliest due, then deck order), else whichever is due soonest.
 * The card just shown is skipped unless it is the only one.
 */
export function nextCard(ids: string[], boxes: Boxes, sched: Sched): string {
  const pool = ids.length > 1 && sched.last ? ids.filter((i) => i !== sched.last) : ids;
  const dueAt = (id: string) => sched.due[id] ?? 0;
  const isDue = (id: string) => dueAt(id) <= sched.turn;
  const better = (a: string, b: string, key: (id: string) => number[]) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i];
    return false; // earlier in deck order wins ties
  };
  const pick = (cands: string[], key: (id: string) => number[]) =>
    cands.reduce((best, c) => (better(c, best, key) ? c : best));

  const missedDue = pool.filter((i) => sched.missed[i] && isDue(i));
  if (missedDue.length) return pick(missedDue, (i) => [dueAt(i)]);
  const due = pool.filter(isDue);
  if (due.length) return pick(due, (i) => [boxOf(boxes, i), dueAt(i)]);
  return pick(pool, (i) => [dueAt(i), boxOf(boxes, i)]);
}

export function boxCounts(ids: string[], boxes: Boxes): number[] {
  const out = [0, 0, 0, 0, 0];
  for (const id of ids) out[boxOf(boxes, id) - 1]++;
  return out;
}
