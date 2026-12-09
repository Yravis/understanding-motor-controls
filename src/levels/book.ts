// Book structure of Mike Holt's "Understanding Basic Motor Controls": only unit titles,
// section numbers and page numbers are used here. No book text or figures.

export interface BookUnit {
  /** unit number; null for the unnumbered Annex B "Article 430" row */
  num: number | null;
  title: string;
  /** page where the unit starts */
  page: number;
}
export interface BookChapter {
  key: string;
  label: string;
  title: string;
  units: BookUnit[];
}

export const CHAPTERS: BookChapter[] = [
  {
    key: 'ch1',
    label: 'Chapter 1',
    title: 'Introduction to Motor Controls',
    units: [
      { num: 1, title: 'Basic Principles of Motor Controls', page: 3 },
      { num: 2, title: 'Definitions, Abbreviations, and Symbols', page: 11 },
      { num: 3, title: 'Common Control Equipment, Devices, and Symbols', page: 23 },
    ],
  },
  {
    key: 'ch2',
    label: 'Chapter 2',
    title: 'Motor Controls and Schematics',
    units: [
      { num: 4, title: 'Components of Control Circuit Schematics', page: 45 },
      { num: 5, title: 'Magnetic Control', page: 53 },
      { num: 6, title: 'Magnetic Motor Starters', page: 69 },
      { num: 7, title: 'Basic Control Circuits', page: 81 },
      { num: 8, title: 'Overcurrent Protection for Control Circuits', page: 99 },
      { num: 9, title: 'Indicator (Pilot) Lights and Illuminated Pushbuttons', page: 107 },
      { num: 10, title: 'Selector Switches and Truth Tables', page: 117 },
    ],
  },
  {
    key: 'ch3',
    label: 'Chapter 3',
    title: 'Reversing Controls',
    units: [
      { num: 11, title: 'Reversing Controls for Three-Phase Motors', page: 127 },
      { num: 12, title: 'Reversing Controls with Indicator (Pilot) Lights for Three-Phase Motors', page: 141 },
      { num: 13, title: 'Reversing Controls with Limit Switches for Three-Phase Motors', page: 147 },
      { num: 14, title: 'Reversing Single-Phase Motors', page: 157 },
    ],
  },
  {
    key: 'ch4',
    label: 'Chapter 4',
    title: 'Controls for Multiple Motors',
    units: [
      { num: 15, title: 'Sequencing Control', page: 167 },
      { num: 16, title: 'Master Stop Function', page: 177 },
    ],
  },
  {
    key: 'annexA',
    label: 'Annex A',
    title: 'Miscellaneous Requirements',
    units: [
      { num: 17, title: 'Motor and Controller Disconnecting Means in Schematics', page: 183 },
      { num: 18, title: 'Miscellaneous Motor Control Circuits', page: 191 },
      { num: 19, title: 'Motor Winding Connections', page: 199 },
      { num: 20, title: 'Miscellaneous Control and Signaling Circuits', page: 209 },
    ],
  },
  {
    key: 'annexB',
    label: 'Annex B',
    title: 'Article 430',
    units: [{ num: null, title: 'Article 430', page: 215 }],
  },
];

export interface PlayEntry {
  id: number;
  chapter: string;
  /** unit number, or 'callback' for the Chapter 2 callback section */
  unit: number | 'callback';
  /** reading note shown in the level list and on the work order */
  note: string;
  /** small note shown under the level in the list (only where a level is out of book order) */
  placement?: string;
}

/** The play order. LEVELS (levels.ts) is built from this table. */
export const PLAY: PlayEntry[] = [
  { id: 1, chapter: 'ch2', unit: 4, note: 'Read: Unit 4, 4.1 (p. 45)' },
  { id: 2, chapter: 'ch2', unit: 4, note: 'Read: Unit 4 (p. 45)' },
  { id: 3, chapter: 'ch2', unit: 7, note: 'Read: Unit 7, 7.2 (p. 84)', placement: 'placed before Unit 6: the overload levels use seal-in' },
  { id: 4, chapter: 'ch2', unit: 6, note: 'Read: Unit 6 (p. 69)' },
  { id: 5, chapter: 'ch2', unit: 6, note: 'Read: Unit 6 (p. 69)' },
  // L6 (Run Light) introduces the PL1 lamp used by L13 and L8; see REPORT.md.
  { id: 6, chapter: 'ch2', unit: 9, note: 'Read: Unit 9, 9.1 (p. 107)' },
  { id: 13, chapter: 'ch2', unit: 7, note: 'Read: Unit 7, 7.1 (p. 81); also 3.4 (p. 26)' },
  { id: 8, chapter: 'ch2', unit: 7, note: 'Read: Unit 7, 7.4 (p. 89)' },
  { id: 7, chapter: 'ch2', unit: 9, note: 'Read: Unit 9, 9.1 (p. 107)' },
  { id: 9, chapter: 'ch2', unit: 10, note: 'Read: Unit 10, 10.2 (p. 117); also 18.3 (p. 195)' },
  { id: 16, chapter: 'ch2', unit: 10, note: 'Read: Unit 10, 10.3 (p. 117)' },
  { id: 20, chapter: 'ch2', unit: 10, note: 'Read: Unit 10 (p. 117)' },
  { id: 10, chapter: 'ch2', unit: 'callback', note: 'Read: Chapter 2, Units 4-10 (p. 45)' },
  { id: 14, chapter: 'ch3', unit: 11, note: 'Read: Unit 11, 11.2 (p. 129), 11.4 (p. 130)' },
  { id: 15, chapter: 'ch3', unit: 11, note: 'Read: Unit 11 (p. 127)' },
  { id: 17, chapter: 'ch4', unit: 15, note: 'Read: Unit 15, 15.1 (p. 167), 15.2 (p. 170)' },
  { id: 18, chapter: 'ch4', unit: 15, note: 'Read: Unit 15 (p. 167); also 3.14 (p. 35)' },
  // L11 (Emergency Stop) introduces the E-stop used by L22 and L19; see REPORT.md.
  { id: 11, chapter: 'ch4', unit: 16, note: 'Read: Unit 16, 16.1 (p. 177)' },
  { id: 22, chapter: 'ch4', unit: 15, note: 'Read: Unit 15 (p. 167)' },
  { id: 19, chapter: 'ch4', unit: 15, note: 'Read: Unit 15 (p. 167)' },
  { id: 21, chapter: 'ch4', unit: 16, note: 'Read: Unit 16, 16.1 (p. 177); also 11.2 (p. 129)' },
  { id: 12, chapter: 'annexA', unit: 18, note: 'Read: Unit 18, 18.2 (p. 193); also 3.2 (p. 25)' },
];

export interface BookSection {
  chapter: BookChapter;
  /** unit this section belongs to (null for the callback section) */
  unit: BookUnit | null;
  callback: boolean;
  /** second or later appearance of the same unit */
  continued: boolean;
  /** level ids in play order; empty = a unit with no levels yet */
  ids: number[];
}

/** Group the play order into chapter -> sections, inserting empty units next to their neighbours. */
export function buildSections(play: PlayEntry[] = PLAY): BookSection[] {
  const out: BookSection[] = [];
  for (const ch of CHAPTERS) {
    const secs: BookSection[] = [];
    const seen = new Set<number>();
    for (const e of play.filter((p) => p.chapter === ch.key)) {
      const last = secs[secs.length - 1];
      const same = last && (e.unit === 'callback' ? last.callback : !last.callback && last.unit?.num === e.unit);
      if (same) {
        last.ids.push(e.id);
        continue;
      }
      const unit = e.unit === 'callback' ? null : ch.units.find((u) => u.num === e.unit)!;
      const continued = unit?.num != null && seen.has(unit.num);
      if (unit?.num != null) seen.add(unit.num);
      secs.push({ chapter: ch, unit, callback: e.unit === 'callback', continued, ids: [e.id] });
    }
    const withLevels = new Set(secs.map((s) => s.unit?.num));
    for (const u of ch.units) {
      if (withLevels.has(u.num)) continue;
      // after the last level-section whose unit number is smaller, else at the chapter start
      let at = 0;
      secs.forEach((s, i) => {
        if (s.ids.length && s.unit?.num != null && u.num != null && s.unit.num < u.num) at = i + 1;
      });
      // keep unit order among empty units that landed on the same spot
      while (at < secs.length && !secs[at].ids.length && (secs[at].unit?.num ?? 0) < (u.num ?? 0)) at++;
      secs.splice(at, 0, { chapter: ch, unit: u, callback: false, continued: false, ids: [] });
    }
    out.push(...secs);
  }
  return out;
}

export const PLAY_IDS = PLAY.map((p) => p.id);
export const playEntry = (id: number): PlayEntry => PLAY.find((p) => p.id === id)!;
export function unitLabel(id: number): string {
  const e = playEntry(id);
  const ch = CHAPTERS.find((c) => c.key === e.chapter)!;
  return e.unit === 'callback' ? `${ch.label} callback` : `${ch.label} · Unit ${e.unit}`;
}
