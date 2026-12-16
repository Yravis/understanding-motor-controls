// Hand-drawn ladder-diagram symbols for the Unit 2 symbol tables (Tables 1A, 1B, 1C).
// Plain line drawings: black strokes, open circles for terminals, dashed lines for mechanical links.
// Styling comes from the `.sy` rules in style.css. Ids match src/study/unit2.ts.

const P = (d: string, cls = '') => `<path d="${d}"${cls ? ` class="${cls}"` : ''}/>`;
const D = (d: string) => P(d, 'd'); // dashed
const C = (x: number, y: number) => `<circle class="t" cx="${x}" cy="${y}" r="5"/>`;
const T = (x: number, y: number, s: string, anchor = 'middle', cls = '') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ''}>${s}</text>`;
/** viewBox is (x0, y0, w, h); x0/y0 crop empty margins. */
const svg = (w: number, h: number, inner: string, x0 = 0, y0 = 0) => `<svg class="sy" viewBox="${x0} ${y0} ${w} ${h}" aria-hidden="true">${inner}</svg>`;

/** Line with a filled arrowhead at (x2, y2). */
function arrow(x1: number, y1: number, x2: number, y2: number): string {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const L = 10;
  const W = 4.5;
  const bx = x2 - Math.cos(a) * L;
  const by = y2 - Math.sin(a) * L;
  const px = -Math.sin(a) * W;
  const py = Math.cos(a) * W;
  const f = (n: number) => n.toFixed(1);
  return (
    P(`M${x1} ${y1}L${f(bx)} ${f(by)}`) +
    `<path class="f" d="M${x2} ${y2}L${f(bx + px)} ${f(by + py)}L${f(bx - px)} ${f(by - py)}Z"/>`
  );
}

/** Pilot-lamp circle with a letter and short rays at the given angles (degrees, 0 = right). */
function lamp(x: number, y: number, letter: string, angles: number[]): string {
  const r = 14;
  const rays = angles
    .map((deg) => {
      const a = (deg * Math.PI) / 180;
      const p = (k: number) => `${(x + Math.cos(a) * k).toFixed(1)} ${(y - Math.sin(a) * k).toFixed(1)}`;
      return `M${p(r + 3)}L${p(r + 11)}`;
    })
    .join('');
  return `<circle class="lp" cx="${x}" cy="${y}" r="${r}"/>${P(rays)}${T(x, y + 5, letter, 'middle', 'lt')}`;
}

/** Small contact-position table. cells[0] is the header row; cells[r][0] is the row label. */
function table(x: number, y: number, colW: number[], rowH: number, cells: string[][]): string {
  const w = colW.reduce((a, b) => a + b, 0);
  const h = rowH * cells.length;
  let out = `<rect class="tb" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  for (let r = 1; r < cells.length; r++) out += P(`M${x} ${y + r * rowH}H${x + w}`, 'g');
  let cx = x;
  for (let c = 0; c < colW.length; c++) {
    if (c > 0) out += P(`M${cx} ${y}V${y + h}`, 'g');
    for (let r = 0; r < cells.length; r++) {
      const s = cells[r][c];
      if (s) out += T(cx + colW[c] / 2, y + r * rowH + rowH / 2 + 5, s, 'middle', r === 0 || c === 0 ? 'tl' : 'tv');
    }
    cx += colW[c];
  }
  return out;
}

// ---------------------------------------------------------------- wires, shared bits
const cross = (dot: boolean) =>
  svg(140, 120, P('M25 60H115') + P('M70 20V100') + (dot ? '<circle class="f" cx="70" cy="60" r="5.5"/>' : ''));

/** two stacked contacts joined by a dashed vertical line */
function stack(one: (dy: number) => string, dy: number, linkX: number, linkY: number): string {
  return one(0) + one(dy) + D(`M${linkX} ${linkY}V${linkY + dy}`);
}

// ---- Table 1B single contacts (dy shifts the whole contact down)
const noSingle = (dy: number, lead: boolean) =>
  (lead ? P(`M15 ${50 + dy}H45`) : '') + C(50, 50 + dy) + C(135, 50 + dy) + P(`M54 ${53 + dy}L148 ${72 + dy}`);
const noDouble = (dy: number) => C(55, 60 + dy) + C(145, 60 + dy) + P(`M50 ${46 + dy}H150`);
const ncSingle = (dy: number) => C(50, 64 + dy) + C(135, 42 + dy) + P(`M54 ${62 + dy}L131 ${46 + dy}`);
const ncDouble = (dy: number) => C(55, 55 + dy) + C(145, 55 + dy) + P(`M55 ${60 + dy}H145`);
const dtSingle = (dy: number) =>
  C(50, 60 + dy) + C(135, 35 + dy) + C(135, 85 + dy) + P(`M54 ${58 + dy}L131 ${39 + dy}`);
const dtDouble = (dy: number) =>
  C(55, 35 + dy) + C(145, 35 + dy) + P(`M55 ${40 + dy}H145`) + C(55, 85 + dy) + C(145, 85 + dy);

// ---- instant contacts
const instant = (nc: boolean, label: string) =>
  svg(
    150,
    120,
    P('M70 10V45M50 45H90M50 70H90M70 70V110') + (nc ? P('M44 80L96 36') : '') + T(108, 62, label, 'start', 'lb'),
  );

// ---- timed contacts
const retardLegs = (x: number, y: number) => P(`M${x} ${y}V${y + 24}M${x} ${y + 24}L${x - 14} ${y + 42}M${x} ${y + 24}L${x + 14} ${y + 42}`);
const retardArrow = (x: number, y: number) => P(`M${x} ${y}V${y + 42}M${x - 9} ${y + 30}L${x} ${y + 42}L${x + 9} ${y + 30}`);
const timed = (nc: boolean, arrowHead: boolean, word: string) => {
  const bar = nc ? P('M64 58L136 44') : P('M64 52L148 70');
  const stemY = nc ? 51 : 61;
  return svg(
    200,
    160,
    C(60, nc ? 60 : 50) +
      C(140, nc ? 40 : 50) +
      bar +
      (arrowHead ? retardArrow(100, stemY) : retardLegs(100, stemY)) +
      T(100, 138, 'retarded after', 'middle', 'sm') +
      T(100, 154, 'coil is', 'middle', 'sm') +
      T(100, 172, word, 'middle', 'lb'),
    0,
    26,
  );
};

// ---- coil rows
/** n humps (bulging up unless down=true) starting at x0, baseline y, radius 10 */
function humps(x0: number, y: number, n: number, down = false, r = 10): string {
  let d = `M${x0} ${y}`;
  for (let i = 0; i < n; i++) d += `a${r} ${r} 0 0 ${down ? 0 : 1} ${2 * r} 0`;
  return P(d);
}
const trans = (core: boolean) =>
  svg(
    140,
    120,
    P('M10 40H30M110 40H130M10 80H30M110 80H130') +
      humps(30, 40, 4) +
      humps(30, 80, 4, true) +
      (core ? P('M25 56H115M25 64H115') : ''),
  );
const ind = (core: boolean) =>
  svg(140, 100, P('M10 60H30M110 60H130') + humps(30, 60, 4) + (core ? P('M26 44H114') : ''));

const SELECTOR_NOTE = (x: number, y: number) => T(x, y, 'I = contact closed', 'start', 'sm');

export const SYMBOL_SVG: Record<string, string> = {
  // ================================================================ Table 1A
  // Pushbuttons, momentary
  'sym-1a-01': svg(160, 120, C(50, 70) + C(110, 70) + P('M44 56H116M80 56V34M66 34H94') + T(80, 90, 'NO', 'middle', 'lb')),
  'sym-1a-02': svg(160, 120, C(50, 62) + C(110, 62) + P('M50 67H110M80 67V44M66 44H94') + T(80, 96, 'NC', 'middle', 'lb')),
  'sym-1a-03': svg(
    160,
    130,
    C(50, 40) + C(110, 40) + P('M50 45H110M80 45V22M66 22H94') + C(50, 90) + C(110, 90),
  ),
  'sym-1a-04': svg(160, 120, C(50, 75) + C(110, 75) + P('M50 80H110M80 80V52M58 52A22 18 0 0 1 102 52Z')),
  'sym-1a-05': svg(160, 130, C(50, 35) + C(110, 35) + P('M50 30H110M80 30V100')),
  // Pushbuttons, maintained
  'sym-1a-06': svg(
    240,
    175,
    C(40, 80) +
      C(90, 80) +
      P('M40 85H90M65 85V60M54 60H76') +
      C(150, 40) +
      C(200, 40) +
      P('M144 26H206M175 26V8M164 8H186') +
      D('M65 85V125M175 26V125M65 125H175') +
      D('M155 145L175 125L195 145'),
  ),
  'sym-1a-07': svg(
    240,
    180,
    C(50, 36) +
      C(120, 36) +
      P('M50 41H120M85 41V16M74 16H96') +
      C(50, 84) +
      C(120, 84) +
      P('M85 76V92') +
      D('M85 92V130') +
      D('M70 150L85 130L100 150') +
      D('M38 124L56 132') +
      D('M114 132L134 124') +
      P('M170 52V76M158 64H182') +
      D('M170 96V132L156 140'),
  ),
  // Illuminated
  'sym-1a-08': svg(
    140,
    140,
    P('M60 30H106M134 30H180') +
      lamp(120, 30, 'R', [45, 135, 225, 315, 90]) +
      P('M120 44V78') +
      C(90, 73) +
      C(150, 73) +
      P('M90 78H150') +
      C(90, 125) +
      C(150, 125),
    50,
    4,
  ),
  // Selector switches
  'sym-1a-09': svg(
    300,
    200,
    C(60, 78) +
      C(120, 78) +
      P('M60 83H120') +
      P('M90 83V62') + arrow(90, 62, 66, 40) +
      T(54, 34, 'J', 'middle', 'lb') +
      T(112, 44, 'K', 'middle', 'lb') +
      T(90, 102, 'A1', 'middle', 'lb') +
      C(60, 140) +
      C(120, 140) +
      T(90, 164, 'A2', 'middle', 'lb') +
      table(170, 40, [44, 40, 40], 28, [['', 'J', 'K'], ['A1', 'I', ''], ['A2', '', 'I']]) +
      SELECTOR_NOTE(170, 150),
  ),
  'sym-1a-10': svg(
    300,
    210,
    C(60, 90) +
      C(120, 90) +
      P('M60 95H120') +
      arrow(90, 95, 90, 40) +
      T(66, 54, 'J', 'middle', 'lb') +
      T(90, 26, 'K', 'middle', 'lb') +
      T(114, 54, 'L', 'middle', 'lb') +
      T(90, 114, 'A1', 'middle', 'lb') +
      C(60, 150) +
      C(120, 150) +
      T(90, 174, 'A2', 'middle', 'lb') +
      table(170, 40, [44, 38, 38, 38], 28, [['', 'J', 'K', 'L'], ['A1', 'I', '', ''], ['A2', '', '', 'I']]) +
      SELECTOR_NOTE(170, 176),
  ),
  'sym-1a-11': svg(
    400,
    215,
    C(60, 80) +
      C(120, 80) +
      P('M60 85H120') +
      P('M90 85V64') + arrow(90, 64, 66, 42) +
      T(54, 36, 'A', 'middle', 'lb') +
      T(126, 40, 'B', 'middle', 'lb') +
      T(60, 104, '1', 'middle', 'lb') +
      T(120, 104, '2', 'middle', 'lb') +
      C(60, 150) +
      C(120, 150) +
      T(60, 174, '3', 'middle', 'lb') +
      T(120, 174, '4', 'middle', 'lb') +
      table(170, 30, [134, 48, 48], 28, [['', '1-2', '3-4'], ['A – Free', 'I', ''], ['A – Depressed', '', 'I'], ['B – Free', '', 'I'], ['B – Depressed', '', 'I']]) +
      SELECTOR_NOTE(170, 196),
  ),
  // Wiring
  'sym-1a-12': cross(false),
  'sym-1a-13': cross(true),
  'sym-1a-14': svg(140, 120, P('M20 60H120', 'thick')),
  'sym-1a-15': svg(140, 120, P('M20 60H120', 'thin')),
  'sym-1a-16': svg(60, 40, C(70, 60), 40, 40),
  'sym-1a-17': svg(140, 120, P('M70 20V58M38 58H102M50 72H90M62 86H78')),
  // Connections
  'sym-1a-18': svg(140, 120, D('M15 60H125')),
  'sym-1a-19': svg(140, 120, D('M15 50H125') + D('M50 90L70 50L90 90')),

  // ================================================================ Table 1B
  'sym-1b-01': svg(190, 105, noSingle(0, true)),
  'sym-1b-02': svg(200, 100, noDouble(0)),
  'sym-1b-03': svg(190, 100, ncSingle(0)),
  'sym-1b-04': svg(200, 100, ncDouble(0)),
  'sym-1b-05': svg(190, 130, dtSingle(0)),
  'sym-1b-06': svg(200, 130, dtDouble(0)),
  'sym-1b-07': svg(190, 160, stack((dy) => noSingle(dy, false), 55, 100, 62)),
  'sym-1b-08': svg(200, 160, stack(noDouble, 55, 100, 46)),
  'sym-1b-09': svg(190, 155, stack(ncSingle, 55, 92, 54)),
  'sym-1b-10': svg(200, 155, stack(ncDouble, 55, 100, 60)),
  'sym-1b-11': svg(190, 215, stack(dtSingle, 95, 92, 49)),
  'sym-1b-12': svg(200, 215, stack(dtDouble, 95, 100, 40)),

  // ================================================================ Table 1C
  'sym-1c-01': instant(false, 'NO'),
  'sym-1c-02': instant(true, 'NC'),
  'sym-1c-03': timed(false, false, 'Energized'),
  'sym-1c-04': timed(true, false, 'Energized'),
  'sym-1c-05': timed(false, true, 'De-energized'),
  'sym-1c-06': timed(true, true, 'De-energized'),
  // Overload relays: heater element on the left, NC contact (drawn as two bars + slash) on the right
  'sym-1c-07': svg(
    200,
    160,
    P('M60 10V38C84 38 84 60 60 60C36 60 36 82 60 82V150') + P('M140 10V50M124 50H156M124 70H156M140 70V150') + P('M118 78L162 42'),
  ),
  'sym-1c-08': svg(
    200,
    160,
    P('M60 10V50L34 70L60 90V150') + P('M140 10V50M124 50H156M124 70H156M140 70V150') + P('M118 78L162 42'),
  ),
  // Transformers
  'sym-1c-09': trans(true),
  'sym-1c-10': trans(false),
  'sym-1c-11': svg(140, 110, P('M10 40H30M110 40H130') + humps(30, 40, 4) + P('M70 40V96')),
  'sym-1c-12': svg(140, 100, P('M10 60H44M84 60H130') + humps(44, 60, 2)),
  'sym-1c-13': svg(
    150,
    130,
    P('M10 40H25M125 40H140') +
      humps(25, 40, 2) +
      P('M65 40A10 13 0 0 1 85 40') +
      P('M70 18L80 30M80 18L70 30') +
      humps(85, 40, 2) +
      P('M20 64H130') +
      P('M30 90H45M105 90H120') +
      humps(45, 90, 3, true),
  ),
  // Inductors
  'sym-1c-14': ind(true),
  'sym-1c-15': ind(false),
  // Coils
  'sym-1c-16': svg(140, 120, P('M15 60H52M88 60H125') + '<circle class="cl" cx="70" cy="60" r="18"/>'),
  'sym-1c-17': svg(150, 120, P('M10 60H45L53 38L67 82L81 38L95 82L103 60H140')),
  // Pilot lights
  'sym-1c-18': svg(
    215,
    120,
    C(60, 72) +
      C(130, 72) +
      P('M25 72H55') +
      P('M60 77H130') +
      D('M95 77V30H225V100') +
      P('M135 72H170V84') +
      lamp(170, 98, 'A', [45, 0, -45]) +
      P('M170 112V130H135') +
      C(60, 130) +
      C(130, 130),
    18,
    22,
  ),
  'sym-1c-19': svg(
    180,
    115,
    P('M20 110H45') +
      C(50, 110) +
      P('M54 106L97 70') +
      lamp(110, 58, 'R', [45, 135, 225, 315, 0]) +
      P('M124 58H175') +
      C(180, 58) +
      P('M20 140H45') +
      C(50, 140),
    12,
    34,
  ),
  'sym-1c-20': svg(160, 120, P('M15 60H66M94 60H145') + lamp(80, 60, 'G', [45, 135, 225, 315])),
};
