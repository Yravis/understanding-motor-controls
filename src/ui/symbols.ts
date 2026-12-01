import type { CardSpec } from '../engine/types';

/**
 * Original schematic symbols drawn in code. Local coordinates: the symbol cell is 90 wide,
 * the wire runs along y = 0 from x = 0 to x = 90. Tag sits above, description and terminal
 * numbers sit below.
 */
export const CELL_W = 90;
export const CELL_TOP = -48;
export const CELL_BOTTOM = 62;

export interface SymState {
  /** this symbol is on a conducting path */
  lit?: boolean;
  /** load is energized (coil pulled in / lamp lit) */
  energized?: boolean;
  /** selector / HOA contact currently closed? (draws the lever) */
  ssClosed?: boolean;
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function body(spec: CardSpec, st: SymState): string {
  switch (spec.sym) {
    case 'contactNO':
      return `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14"/>`;
    case 'contactNC':
      return `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14M32 12L58 -12"/>`;
    case 'pbNO':
      // two terminals on the line, bridging bar ABOVE them (open), T-shaped plunger on top
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="M24 -11H66M45 -11V-25M35 -25H55"/>`
      );
    case 'pbNC':
      // bridging bar BELOW the terminals, touching them (closed), T-shaped plunger on top
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="M30 4V11H60V4M45 11V-25M35 -25H55"/>`
      );
    case 'selector': {
      const jog = spec.src.type === 'ss' && spec.src.pos === 'JOG';
      const closed = st.ssClosed ?? !jog;
      const lever = closed ? 'M33 0L57 0' : 'M33 -2L55 -17';
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="${lever}" class="lever"/>` +
        // contact chart: X under the position where this contact is closed
        `<text x="30" y="19" class="mini" text-anchor="middle">RUN</text>` +
        `<text x="60" y="19" class="mini" text-anchor="middle">JOG</text>` +
        `<text x="${jog ? 60 : 30}" y="28" class="xmark" text-anchor="middle">X</text>`
      );
    }
    case 'estopNC':
      // closed: bridging bar below the terminals; mushroom (half-round) head on the stem
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="M30 4V11H60V4M45 11V-14M31 -14A14 13 0 0 1 59 -14Z"/>`
      );
    case 'estopNO':
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="M24 -8H66M45 -8V-14M31 -14A14 13 0 0 1 59 -14Z"/>`
      );
    case 'hoa': {
      const auto = spec.src.type === 'hoa' && spec.src.pos === 'AUTO';
      const closed = st.ssClosed ?? true;
      const lever = closed ? 'M33 0L57 0' : 'M33 -2L55 -17';
      return (
        `<path d="M0 0H26M64 0H90"/>` +
        `<circle cx="30" cy="0" r="4" class="term"/><circle cx="60" cy="0" r="4" class="term"/>` +
        `<path d="${lever}" class="lever"/>` +
        // 3-column position table: H O A, X under the position where this contact is closed
        `<text x="20" y="19" class="mini" text-anchor="middle">H</text>` +
        `<text x="45" y="19" class="mini" text-anchor="middle">O</text>` +
        `<text x="70" y="19" class="mini" text-anchor="middle">A</text>` +
        `<text x="${auto ? 70 : 20}" y="28" class="xmark" text-anchor="middle">X</text>`
      );
    }
    case 'floatNO':
    case 'floatNC': {
      const nc = spec.sym === 'floatNC';
      return (
        (nc
          ? `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14M32 12L58 -12"/>`
          : `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14"/>`) +
        // float ball hanging on a stem below the contact
        `<path d="M45 14V18"/><circle cx="45" cy="23" r="5" class="floatball"/><path d="M29 23H37M53 23H61" class="water"/>`
      );
    }
    case 'timedNO':
    case 'timedNC': {
      const nc = spec.sym === 'timedNC';
      // contact bars plus a small timing arc ("umbrella") hanging off the moving blade
      return (
        (nc
          ? `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14M32 12L58 -12"/>`
          : `<path d="M0 0H38M52 0H90M38 -14V14M52 -14V14"/>`) +
        `<path d="M45 15V19M33 27A12 10 0 0 1 57 27"/>`
      );
    }
    case 'coil': {
      const fill = st.energized ? ' class="coilfill on"' : ' class="coilfill"';
      return (
        `<path d="M0 0H28M62 0H90"/>` +
        `<circle cx="45" cy="0" r="17"${fill}/>` +
        `<text x="45" y="5" class="coiltag" text-anchor="middle">${esc(spec.tag)}</text>`
      );
    }
    case 'light': {
      const color = spec.color ?? '#1f9d55';
      const rays = [270, 90, 45, 135, 225, 315]
        .map((a) => {
          const r = (a * Math.PI) / 180;
          const x1 = 45 + Math.cos(r) * 20;
          const y1 = Math.sin(r) * 20;
          const x2 = 45 + Math.cos(r) * 26;
          const y2 = Math.sin(r) * 26;
          return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
        })
        .join('');
      const on = st.energized;
      return (
        `<path d="M0 0H30M60 0H90"/>` +
        `<circle cx="45" cy="0" r="15" class="lamp${on ? ' on' : ''}" style="--lamp:${color}"/>` +
        `<path d="${rays}" class="${on ? 'rays on' : 'rays'}" style="--lamp:${color}"/>` +
        `<path d="M39.5 -5.5L50.5 5.5M50.5 -5.5L39.5 5.5" class="lampx"/>`
      );
    }
  }
}

const tall = (spec: CardSpec) => ['selector', 'hoa', 'floatNO', 'floatNC', 'timedNO', 'timedNC'].includes(spec.sym);

/** Symbol + tag above + description/terminal numbers below. */
export function symbolSVG(spec: CardSpec, st: SymState = {}): string {
  return (
    `<g class="sym${st.lit ? ' live' : ''}">` +
    body(spec, st) +
    `<text x="45" y="-33" class="tag" text-anchor="middle">${esc(spec.tag)}</text>` +
    `<text x="45" y="${tall(spec) ? 41 : 36}" class="desc" text-anchor="middle">${esc(spec.desc)}</text>` +
    (spec.sub ? `<text x="45" y="${tall(spec) ? 53 : 48}" class="sub" text-anchor="middle">${esc(spec.sub)}</text>` : '') +
    `</g>`
  );
}

/** Standalone little SVG for cards in the bin, lesson, reference. */
export function cardSVG(spec: CardSpec): string {
  return `<svg class="cardsvg" viewBox="-4 ${CELL_TOP} ${CELL_W + 8} ${CELL_BOTTOM - CELL_TOP + 4}" aria-hidden="true">${symbolSVG(spec)}</svg>`;
}
