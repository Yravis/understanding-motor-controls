// Study progress persistence. Uses its own key; never touches the Print Fixer save ("umc-printfixer").
import { MAX_BOX, type Boxes } from './leitner';

export const STUDY_KEY = 'umc-study';

export interface StudyProgress {
  v: 1;
  /** card id → Leitner box (1–5) for cards answered in flashcards */
  boxes: Boxes;
  /** card ids shown in any mode */
  seen: Record<string, true>;
}

export const emptyProgress = (): StudyProgress => ({ v: 1, boxes: {}, seen: {} });

/** Parse stored text; corrupt or unexpected data falls back to empty progress. */
export function parseStudy(raw: string | null | undefined): StudyProgress {
  if (!raw) return emptyProgress();
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== 'object' || (o as { v?: unknown }).v !== 1) return emptyProgress();
    const rec = o as { boxes?: unknown; seen?: unknown };
    const out = emptyProgress();
    if (rec.boxes && typeof rec.boxes === 'object' && !Array.isArray(rec.boxes)) {
      for (const [k, v] of Object.entries(rec.boxes)) {
        if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_BOX) out.boxes[k] = v;
      }
    }
    if (rec.seen && typeof rec.seen === 'object' && !Array.isArray(rec.seen)) {
      for (const [k, v] of Object.entries(rec.seen)) if (v === true) out.seen[k] = true;
    }
    for (const k of Object.keys(out.boxes)) out.seen[k] = true;
    return out;
  } catch {
    return emptyProgress();
  }
}

export const serializeStudy = (p: StudyProgress): string => JSON.stringify(p);

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadStudy(store: Store): StudyProgress {
  try {
    return parseStudy(store.getItem(STUDY_KEY));
  } catch {
    return emptyProgress();
  }
}

export function saveStudy(store: Store, p: StudyProgress): void {
  try {
    store.setItem(STUDY_KEY, serializeStudy(p));
  } catch {
    /* storage unavailable: progress just isn't kept */
  }
}
