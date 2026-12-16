// Forgiving answer matching for the "Type it" mode.

/** Lowercase, "&" → "and", punctuation → space, collapse spaces. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Abbreviations whose printed meaning is two alternatives; either one (or both) is accepted. */
const TWO_MEANINGS: Record<string, string[]> = {
  S: ['Slow', 'Switch'],
  M: ['Main Line', 'Motor'],
};

/** Every answer accepted for an abbreviation card (not yet normalized). */
export function acceptedAnswers(abbr: string, meaning: string): string[] {
  const out = [meaning];
  const noParen = meaning.replace(/\s*\([^)]*\)/g, '').trim();
  if (noParen && noParen !== meaning) out.push(noParen);
  const two = TWO_MEANINGS[abbr];
  if (two) out.push(...two, two.join(' or '), two.join(', '), two.join(' and '));
  return out;
}

export function isCorrectAnswer(abbr: string, meaning: string, input: string): boolean {
  const got = normalize(input);
  if (!got) return false;
  return acceptedAnswers(abbr, meaning).some((a) => normalize(a) === got);
}
