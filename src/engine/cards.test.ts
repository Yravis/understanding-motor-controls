import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';

describe('card tooltips', () => {
  const all = Object.values(CARDS);
  it('every card has a non-empty tip', () => {
    for (const c of all) expect(c.tip.trim().length, c.key).toBeGreaterThan(20);
  });
  it('NO/NC wording matches the card form', () => {
    for (const c of all) {
      const form = 'form' in c.src ? c.src.form : null;
      if (form === 'NO') {
        expect(c.tip, c.key).toContain('normally open (NO)');
        expect(c.tip, c.key).not.toContain('normally closed (NC)');
      } else if (form === 'NC') {
        expect(c.tip, c.key).toContain('normally closed (NC)');
        expect(c.tip, c.key).not.toContain('normally open (NO)');
      }
    }
  });
  it('no tip carries an NEC-style article reference', () => {
    for (const c of all) {
      expect(c.tip, c.key).not.toMatch(/\bNEC\b|\bArticle\s*\d|\b\d{3}\.\d+/i);
    }
  });
});
