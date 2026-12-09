// Saved progress (localStorage key 'umc-printfixer'). Pure functions so they can be unit-tested.
//   v1: { v:1, solved: ids, idx: array index in the old (by-id) order }
//   v2: { v:2, solved: ids, levelId, unlocked: grandfathered ids }

export interface Progress {
  v: 2;
  solved: number[];
  levelId: number;
  /** ids unlocked by an older save's rule; independent of play order */
  unlocked: number[];
}

const nums = (a: unknown): a is number[] => Array.isArray(a) && a.every((n) => Number.isInteger(n));

export function freshProgress(firstId: number): Progress {
  return { v: 2, solved: [], levelId: firstId, unlocked: [] };
}

/** Parse a stored value (any version, or garbage). `allIds` = every level id, ascending. */
export function parseProgress(raw: string | null, allIds: number[], firstId: number): Progress {
  try {
    const j = raw ? JSON.parse(raw) : null;
    if (j && j.v === 2 && nums(j.solved) && nums(j.unlocked) && Number.isInteger(j.levelId)) {
      return {
        v: 2,
        solved: j.solved.filter((n: number) => allIds.includes(n)),
        levelId: j.levelId,
        unlocked: j.unlocked.filter((n: number) => allIds.includes(n)),
      };
    }
    if (j && j.v === 1 && nums(j.solved) && Number.isInteger(j.idx)) {
      const solved: number[] = j.solved.filter((n: number) => allIds.includes(n));
      const last = allIds[allIds.length - 1];
      // exactly what the old rule unlocked: level 1, and the level after each solved one
      const unlocked = [allIds[0], ...solved.filter((n) => n < last).map((n) => n + 1)];
      return { v: 2, solved, levelId: j.idx + 1, unlocked: [...new Set(unlocked)] };
    }
  } catch {
    /* fall through */
  }
  return freshProgress(firstId);
}

/** Position `pos` in play order is open if first, previous solved, or grandfathered. */
export function isUnlocked(playIds: number[], pos: number, solved: ReadonlySet<number>, grand: ReadonlySet<number>): boolean {
  return pos === 0 || solved.has(playIds[pos - 1]) || grand.has(playIds[pos]);
}

/** Position to boot into: the saved level, or the nearest earlier unlocked one. */
export function bootPosition(playIds: number[], p: Progress): number {
  const solved = new Set(p.solved);
  const grand = new Set(p.unlocked);
  let i = playIds.indexOf(p.levelId);
  if (i < 0) i = 0;
  while (i > 0 && !isUnlocked(playIds, i, solved, grand)) i--;
  return i;
}
