# Understanding Motor Controls — Print Fixer

A browser puzzle game for learning to read and fix motor-control elementary (ladder) diagrams.
Each work order gives you a "print" with an empty slot or a wrong symbol in it. Drag the right
symbols in from the Parts Bin, try the circuit on the I/O panel (hold START, trip the overload,
cut control power…), then press **Verify**.

Play it: https://yravis.github.io/understanding-motor-controls/

## How to play

- **Drag** a symbol from the Parts Bin onto a dashed slot. Drag a placed symbol back to the bin to
  remove it; drop it on another slot to swap. Or **tap** a symbol, then tap a slot.
- Locked (solid) symbols are part of the print and can't be moved. Loads (coils, lamps) only fit
  load slots and contacts only fit contact slots.
- The **I/O Panel** works at any time: control power, pushbuttons (press and hold), overload
  trip/reset, the RUN/JOG selector, and indicators for every coil and lamp. Orange wires show the
  current path.
- **Verify** runs scripted tests plus a seeded stress test that compares your circuit to the
  reference circuit after every action. Any circuit that behaves correctly passes, even if it isn't
  drawn exactly like the textbook one. Failures are explained in plain words.
- **Hint** gives three levels: vague, closer (the slot flashes), then the answer.
- 22 work orders: concept levels teach one idea with a short lesson; practice levels give you a
  field complaint and no lesson. The levels are organized by the chapters and units of Mike
  Holt's *Understanding Basic Motor Controls* (unit titles, section numbers and page numbers only;
  no book text or figures). Units without levels yet show as "No levels yet". Each work order
  has a "Read: Unit N, section (p. X)" note pointing to where the topic is in the book. A level
  unlocks when the previous one in play order is solved. Progress is stored in your browser
  (`localStorage`); saves from the older by-number order are migrated automatically.
  The book data and play order live in `src/levels/book.ts`.

## Run locally

```sh
npm install
npm run dev        # http://localhost:5173/understanding-motor-controls/
npm test           # vitest: engine, verify and every level
npm run build      # type-check + production build into dist/
npm run shoot      # headless screenshots + scripted play-through (needs a prior build and /usr/bin/google-chrome)
node scripts/shoot-wo11plus.mjs   # screenshots + headless UI solve of WO11-WO22 (writes to ../understanding-motor-controls-notes/screenshots-printfixer)
```

## Notes

All diagrams and symbols are original drawings generated in code (SVG). No images, diagrams or
artwork were copied from textbooks, manufacturers or the internet. The symbols follow common
NEMA-style ladder conventions, but the game is a learning aid: always follow your site's prints
and your local code and procedures.
