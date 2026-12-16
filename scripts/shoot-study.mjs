// Screenshots of the Study section. Usage: node scripts/shoot-study.mjs [outDir]
// Requires `npm run build` first (serves dist/ through vite preview).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/workspace/understanding-motor-controls-notes/unit2-study';
const PORT = 4175;
const BASE = `http://localhost:${PORT}/understanding-motor-controls/`;
mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch {}
  await sleep(250);
}
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(BASE, { waitUntil: 'networkidle0' });

// seed some progress
const boxes = {};
const seen = {};
for (let i = 1; i <= 38; i++) { const id = `def-af-${String(i).padStart(2, '0')}`; seen[id] = true; boxes[id] = 1 + (i % 5); }
for (let i = 1; i <= 95; i++) { const id = `abbr-${String(i).padStart(2, '0')}`; if (i <= 60) { seen[id] = true; boxes[id] = i % 3 === 0 ? 5 : 1 + (i % 4); } }
for (let i = 1; i <= 19; i++) { const id = `sym-1a-${String(i).padStart(2, '0')}`; seen[id] = true; boxes[id] = i <= 9 ? 5 : 2; }
await page.evaluate((s) => { localStorage.clear(); localStorage.setItem('umc-study', JSON.stringify(s)); }, { v: 1, boxes, seen });
await page.reload({ waitUntil: 'networkidle0' });

const shot = async (name) => { await sleep(200); await page.screenshot({ path: `${OUT}/${name}.png` }); };
const overflow = async (tag) => console.log(tag, 'h-overflow:', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#study *')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.getBoundingClientRect().right > innerWidth + 1)));
const click = async (sel) => { await page.click(sel); await sleep(150); };
const start = (deck, mode) => `button[data-act=start][data-deck="${deck}"][data-mode="${mode}"]`;

await click('#btn-levels');
await sleep(200);
// scroll the modal so the Unit 2 Study entry is visible
await page.evaluate(() => document.querySelector('.study-entry')?.scrollIntoView({ block: 'center' }));
await shot('01-level-select-study-entry');
await click('.study-entry');
await shot('02-deck-list');
await overflow('decks');
await page.evaluate(() => { document.querySelector('.study-body').scrollTop = 99999; });
await shot('02b-deck-list-scrolled');
await page.evaluate(() => { document.querySelector('.study-body').scrollTop = 0; });

// flashcards
await click(start('def-af', 'flash'));
await shot('03-flashcard-front');
await click('[data-act=flip]');
await shot('04-flashcard-back');
await overflow('flash');
await click('[data-act=back]');
await click(start('sym-1a', 'flash'));
await click('[data-act=flip]');
await shot('04b-flashcard-symbol-back');
await click('[data-act=back]');

// multiple choice, both directions
await click(start('abbr', 'mc'));
await click('[data-act=dir][data-dir=term-to-meaning]');
await click('[data-act=pick][data-i="1"]');
await shot('05-mc-term-to-meaning');
await click('[data-act=back]');
await click(start('def-go', 'mc'));
await click('[data-act=dir][data-dir=meaning-to-term]');
await click('[data-act=pick][data-i="2"]');
await shot('06-mc-meaning-to-term');
await overflow('mc');
await click('[data-act=back]');

// type it
await click(start('abbr', 'type'));
await page.type('#type-in', 'wrong answer & stuff');
await page.keyboard.press('Enter');
await shot('07-type-it-after-answer');
await click('[data-act=back]');

// name the symbol
await click(start('sym-1c', 'name'));
await click('[data-act=pick][data-i="0"]');
await shot('08-name-the-symbol-feedback');
await overflow('name');
await click('[data-act=back]');

// gallery, scrolled in steps
await click('[data-act=gallery]');
await sleep(300);
const total = await page.evaluate(() => { const b = document.querySelector('.study-body'); return [b.scrollHeight, b.clientHeight]; });
console.log('gallery height', total);
let n = 0;
for (let y = 0; y < total[0]; y += total[1] - 60) {
  await page.evaluate((yy) => { document.querySelector('.study-body').scrollTop = yy; }, y);
  await shot(`09-gallery-${String(++n).padStart(2, '0')}`);
}
await overflow('gallery');
await click('[data-act=back]');
await click('[data-act=back]');
console.log('after back, modal visible:', await page.evaluate(() => !document.getElementById('modal').hidden), 'study hidden:', await page.evaluate(() => document.getElementById('study').hidden));
console.log('printfixer key untouched:', await page.evaluate(() => localStorage.getItem('umc-printfixer')));
await browser.close();
server.kill();
