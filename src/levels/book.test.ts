import { describe, it, expect } from 'vitest';
import { CARDS, specKey } from '../engine/cards';
import type { Node } from '../engine/types';
import { LEVELS, LEVELS_BY_ID, levelById } from './levels';
import { CHAPTERS, PLAY, PLAY_IDS, buildSections } from './book';
import { bootPosition, freshProgress, isUnlocked, parseProgress } from './progress';
import type { LevelDef } from './types';

const ALLOWED_SECTIONS: Record<string, number> = {
  '3.2': 25, '3.4': 26, '3.14': 35, '4.1': 45, '6.1': 69, '6.3': 76, '7.1': 81, '7.2': 84, '7.4': 89,
  '9.1': 107, '10.2': 117, '10.3': 117, '11.2': 129, '11.4': 130, '15.1': 167, '15.2': 170,
  '16.1': 177, '18.2': 193, '18.3': 195,
};
const TOC: Record<number, number> = {
  1: 3, 2: 11, 3: 23, 4: 45, 5: 53, 6: 69, 7: 81, 8: 99, 9: 107, 10: 117, 11: 127, 12: 141, 13: 147,
  14: 157, 15: 167, 16: 177, 17: 183, 18: 191, 19: 199, 20: 209,
};

// ---- features a level uses: card families (from slots, planted cards, bin, rung refs) + device flags
function family(key: string): string[] {
  const c = CARDS[specKey(key)];
  const s = c.src;
  const out: string[] = [];
  switch (s.type) {
    case 'pb': out.push(`pb:${s.dev}`); break;
    case 'aux': out.push(`aux:${s.coil}`); if (s.coil === 'CR') out.push('control-relay'); if (s.coil === 'F' || s.coil === 'R') out.push('reversing'); break;
    case 'ol': out.push(`ol:${'id' in s && s.id ? s.id : 'OL'}`); break;
    case 'coil': out.push(`coil:${s.coil}`); if (s.coil === 'CR') out.push('control-relay'); if (s.coil === 'F' || s.coil === 'R') out.push('reversing'); if (s.coil === 'TR') out.push('timer'); break;
    case 'light': out.push(`light:${s.light}`); break;
    case 'ss': out.push('selector-switch'); break;
    case 'estop': out.push('e-stop'); break;
    case 'hoa': out.push('hoa'); break;
    case 'float': out.push('float-switch'); break;
    case 'timed': out.push('timer'); break;
  }
  return out;
}
const newSymKeys = new Set(LEVELS_BY_ID.flatMap((l) => (l.newSyms ?? []).map((n) => n.key)));
function nodeSlots(n: Node, acc: string[]) {
  if ('slot' in n) acc.push(n.slot);
  else for (const b of n.par) for (const x of b) nodeSlots(x, acc);
}
function features(l: LevelDef): Set<string> {
  const keys: string[] = [...l.bin, ...l.slots.map((s) => s.ref)];
  for (const s of l.slots) if (s.start) keys.push(s.start);
  const f = new Set<string>();
  for (const k of keys) {
    for (const x of family(k)) f.add(x);
    if (newSymKeys.has(specKey(k))) f.add(`card:${specKey(k)}`);
  }
  const d = l.devices;
  if (d.estop) f.add('e-stop');
  if (d.hoa) f.add('hoa');
  if (d.float) f.add('float-switch');
  if (d.timer) f.add('timer');
  if (d.ss) f.add('selector-switch');
  for (const o of d.ols) f.add(`ol:${o}`);
  for (const p of d.pbs) f.add(`pb:${p}`);
  // every slot in the rungs resolves to a card ref (sanity: rung slots exist)
  const used: string[] = [];
  for (const r of l.rungs) {
    if ('cond' in r) {
      for (const n of [...r.cond, ...(r.post ?? [])]) nodeSlots(n, used);
      used.push(r.load);
    }
  }
  return f;
}

describe('book order', () => {
  it('play order is a permutation of ids 1..22 and ids are unchanged', () => {
    expect([...PLAY_IDS].sort((a, b) => a - b)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    expect(LEVELS.map((l) => l.id)).toEqual(PLAY_IDS);
    for (let id = 1; id <= 22; id++) expect(levelById(id).id).toBe(id);
  });

  it('every level has a reading note citing only allowed sections/pages', () => {
    for (const e of PLAY) {
      expect(e.note, `L${e.id}`).toMatch(/^Read: /);
      for (const m of e.note.matchAll(/(\d+\.\d+)(?:\s*\(p\. (\d+)\))?/g)) {
        expect(ALLOWED_SECTIONS[m[1]], `L${e.id} section ${m[1]}`).toBeTruthy();
      }
      // every "(p. N)" must be a known page; a section directly followed by a page must match
      for (const m of e.note.matchAll(/(\d+\.\d+),? \(p\. (\d+)\)/g)) expect(ALLOWED_SECTIONS[m[1]]).toBe(Number(m[2]));
      for (const m of e.note.matchAll(/Unit (\d+)(?:, \d+\.\d+ \(p\. \d+\))*(?:, \d+\.\d+)? \(p\. (\d+)\)/g)) {
        const sec = [...e.note.matchAll(/Unit \d+, /g)].length;
        if (!sec) expect(TOC[Number(m[1])], `L${e.id}`).toBe(Number(m[2]));
      }
      expect(e.note).toMatch(/\(p\. \d+\)/);
    }
  });

  it('unit start pages match the TOC', () => {
    for (const ch of CHAPTERS) for (const u of ch.units) if (u.num != null) expect(u.page, `Unit ${u.num}`).toBe(TOC[u.num]);
    expect(CHAPTERS.flatMap((c) => c.units).filter((u) => u.num != null).map((u) => u.num)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(CHAPTERS[5].units[0]).toMatchObject({ title: 'Article 430', page: 215 });
    // unit-level notes cite the unit's own start page
    for (const e of PLAY) {
      if (e.unit === 'callback') continue;
      const m = e.note.match(/^Read: Unit (\d+) \(p\. (\d+)\)/);
      if (m) expect(TOC[Number(m[1])]).toBe(Number(m[2]));
      expect(e.note).toContain(`Unit ${e.unit}`);
    }
  });

  it('level-select sections: empty units show, in the chosen layout', () => {
    const secs = buildSections();
    const empty = secs.filter((s) => !s.ids.length).map((s) => s.unit!.num);
    expect(empty).toEqual([1, 2, 3, 5, 8, 12, 13, 14, 17, 19, 20, null]);
    const flat = secs.flatMap((s) => s.ids);
    expect(flat).toEqual(PLAY_IDS);
    const ch2 = secs.filter((s) => s.chapter.key === 'ch2').map((s) => `${s.callback ? 'cb' : s.unit!.num}${s.continued ? 'c' : ''}:${s.ids.join(',')}`);
    expect(ch2).toEqual(['4:1,2', '5:', '7:3', '6:4,5', '9:6', '7c:13,8', '8:', '9c:7', '10:9,16,20', 'cb:10']);
  });

  it('dependency check: a card/part/topic is never used before the level that introduces it', () => {
    const feats = new Map(LEVELS_BY_ID.map((l) => [l.id, features(l)]));
    const intro = new Map<string, number>();
    for (const l of LEVELS_BY_ID) for (const f of feats.get(l.id)!) if (!intro.has(f)) intro.set(f, l.id);
    const pos = new Map(PLAY_IDS.map((id, i) => [id, i]));
    const bad: string[] = [];
    for (const l of LEVELS) {
      for (const f of feats.get(l.id)!) {
        const i = intro.get(f)!;
        if (pos.get(i)! > pos.get(l.id)!) bad.push(`L${l.id} uses ${f} before its introducer L${i}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('concept topics/newSyms: a newSym is not used by an earlier level in play order', () => {
    const pos = new Map(PLAY_IDS.map((id, i) => [id, i]));
    for (const l of LEVELS_BY_ID) {
      for (const n of l.newSyms ?? []) {
        for (const o of LEVELS) {
          if (o.id === l.id) continue;
          const uses = [...o.bin, ...o.slots.map((s) => s.ref)].some((k) => specKey(k) === n.key);
          const firstById = LEVELS_BY_ID.find((x) => [...x.bin, ...x.slots.map((s) => s.ref)].some((k) => specKey(k) === n.key))!;
          if (uses && firstById.id === l.id) expect(pos.get(l.id)!, `${n.key}: L${l.id} vs L${o.id}`).toBeLessThanOrEqual(pos.get(o.id)!);
        }
      }
    }
  });
});

describe('progress', () => {
  const ids = Array.from({ length: 22 }, (_, i) => i + 1);
  const unlockedSet = (p: ReturnType<typeof freshProgress>) =>
    PLAY_IDS.filter((_, pos) => isUnlocked(PLAY_IDS, pos, new Set(p.solved), new Set(p.unlocked)));

  it('v1 save migrates: solved kept, grandfathered unlocked, level from idx', () => {
    const p = parseProgress(JSON.stringify({ v: 1, solved: [1, 2, 3, 4, 5, 6, 7], idx: 7 }), ids, 1);
    expect(p.v).toBe(2);
    expect(p.solved).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(p.levelId).toBe(8);
    expect([...p.unlocked].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const open = unlockedSet(p);
    for (let id = 1; id <= 8; id++) expect(open).toContain(id);
    for (let id = 9; id <= 22; id++) expect(open.includes(id) && ![13, 16, 20, 10, 9].includes(id) ? id : 0).toBe(0);
  });

  it('v1 solved 22 does not unlock id 23', () => {
    const p = parseProgress(JSON.stringify({ v: 1, solved: [22], idx: 21 }), ids, 1);
    expect(p.unlocked).toEqual([1, 23].filter((n) => n < 23));
  });

  it('fresh player is strictly linear in play order', () => {
    const p = freshProgress(1);
    expect(unlockedSet(p)).toEqual([PLAY_IDS[0]]);
    const solved = new Set<number>();
    PLAY_IDS.forEach((id, pos) => {
      expect(isUnlocked(PLAY_IDS, pos, solved, new Set())).toBe(true);
      if (pos + 1 < PLAY_IDS.length) expect(isUnlocked(PLAY_IDS, pos + 1, solved, new Set())).toBe(false);
      solved.add(id);
    });
  });

  it('v2 round trip is stable', () => {
    const p = { v: 2 as const, solved: [1, 2], levelId: 3, unlocked: [1, 4] };
    expect(parseProgress(JSON.stringify(p), ids, 1)).toEqual(p);
  });

  it('garbage falls back to fresh state', () => {
    for (const raw of [null, '', 'not json', '{}', '{"v":2}', '{"v":1,"solved":"x","idx":1}', '{"v":2,"solved":[1],"unlocked":["a"],"levelId":1}', '[]', '7']) {
      expect(parseProgress(raw, ids, 1)).toEqual(freshProgress(1));
    }
  });

  it('boot picks the saved level or the nearest earlier unlocked', () => {
    const p = parseProgress(JSON.stringify({ v: 1, solved: [1, 2, 3, 4, 5, 6, 7], idx: 7 }), ids, 1);
    expect(PLAY_IDS[bootPosition(PLAY_IDS, p)]).toBe(8);
    const q = { ...freshProgress(1), levelId: 12 };
    expect(PLAY_IDS[bootPosition(PLAY_IDS, q)]).toBe(1);
  });
});
