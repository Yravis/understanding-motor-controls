// Headless screenshots + a scripted play-through. Usage: node scripts/shoot.mjs [outDir]
// Requires `npm run build` first (serves dist/ through vite preview).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/workspace/understanding-motor-controls-notes/screenshots-printfixer';
const PORT = 4173;
const BASE = `http://localhost:${PORT}/understanding-motor-controls/`;
mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch {}
  await sleep(250);
}

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  ignoreDefaultArgs: ['--hide-scrollbars'],
  args: ['--no-sandbox', '--disable-gpu'],
});
const errors = [];
let failed = false;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failed = true; };

async function open(w, h, level, solvedUpTo) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`[${w}x${h} L${level}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${w}x${h} L${level}] pageerror: ${e.message}`));
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  const solved = Array.from({ length: solvedUpTo }, (_, i) => i + 1);
  await page.evaluate((s, idx) => localStorage.setItem('umc-printfixer', JSON.stringify({ v: 1, solved: s, idx })), solved, level - 1);
  await page.reload({ waitUntil: 'networkidle0' });
  return page;
}

async function center(page, sel) {
  const r = await page.$eval(sel, (el) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  return r;
}
async function drag(page, from, to) {
  const a = await center(page, from);
  const b = await center(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await sleep(80);
}
async function hold(page, sel, ms = 200) {
  const a = await center(page, sel);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await sleep(ms);
  return async () => { await page.mouse.up(); await sleep(60); };
}
const led = (page, o) => page.$eval(`[data-led="${o}"]`, (e) => e.classList.contains('on'));
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

try {
  for (const [w, h] of [[1440, 900], [1280, 800]]) {
    const sfx = w === 1440 ? '' : `-${w}x${h}`;

    // ---- L1: empty, then drag, START in I/O panel, verify
    let page = await open(w, h, 1, 0);
    await shot(page, `01-l1-empty${sfx}`);
    // wrong role: drop nothing here. Drag the NO START card into the slot with real pointer events.
    const cards = await page.$$eval('#bin .card', (els) => els.map((e) => e.dataset.card));
    check(cards.includes('PB1_START_NO'), `[${w}] bin has START NO`);
    await drag(page, '#bin [data-card="PB1_START_NO"]', '[data-slot="start"]');
    const placed = await page.$eval('[data-slot="start"]', (e) => e.classList.contains('movable'));
    check(placed, `[${w}] card placed into slot by pointer drag`);
    check((await page.$eval('#sb-slots', (e) => e.textContent)).includes('2/2'), `[${w}] slots 2/2`);
    const up = await hold(page, '[data-pb="PB1"]');
    check(await led(page, 'M'), `[${w}] holding START energizes M`);
    await shot(page, `02-l1-start-held${sfx}`);
    await up();
    check(!(await led(page, 'M')), `[${w}] releasing START drops M`);
    // reject test: dragging a placed contact onto the (locked) coil
    await drag(page, '[data-slot="start"]', '[data-slot="m"]');
    check((await page.$eval('#sb-msg', (e) => e.textContent)).includes('locked'), `[${w}] locked slot rejects`);
    await page.click('#btn-verify');
    await page.waitForSelector('.dlg-title.ok');
    const txt = await page.$eval('.dlg', (e) => e.textContent);
    check(/Tests passed 2\/2 · stress test passed/.test(txt) && txt.includes('Next Work Order'), `[${w}] verified dialog: ${txt.replace(/\s+/g, ' ').slice(0, 120)}`);
    await shot(page, `03-l1-verified${sfx}`);
    await page.click('[data-act="close"]');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('umc-printfixer')));
    check(saved.v === 1 && saved.solved.includes(1), `[${w}] progress saved`);
    // wrong card -> verify fails with plain words
    await page.click('#btn-reset');
    await drag(page, '#bin [data-card="PB1_START_NC"]', '[data-slot="start"]');
    await page.click('#btn-verify');
    await page.waitForSelector('.dlg-title.bad');
    check((await page.$eval('.dlg-quote', (e) => e.textContent)).length > 20, `[${w}] failure dialog shows words`);
    await shot(page, `04-l1-failed${sfx}`);
    await page.close();

    // ---- other levels
    const plan = [[3, '05-l3-lesson'], [5, '06-l5-practice'], [8, '07-l8'], [10, '08-l10']];
    for (const [lv, name] of plan) {
      page = await open(w, h, lv, lv - 1);
      await shot(page, `${name}${sfx}`);
      await page.close();
    }
    // L3 solved and live: seal-in with current path lit
    page = await open(w, h, 3, 2);
    await drag(page, '#bin [data-card="M_NO"]', '[data-slot="hold"]');
    let rel = await hold(page, '[data-pb="PB1"]');
    await rel();
    check(await led(page, 'M'), `[${w}] L3 sealed in after release`);
    await shot(page, `12-l3-sealed${sfx}`);
    await page.click('[data-pb="PB2"]', { delay: 50 }).catch(() => {});
    await page.close();

    // L9 (selector) and L7 (two lamp rungs), hint, reference, levels dialogs
    page = await open(w, h, 9, 8);
    await shot(page, `13-l9-jog${sfx}`);
    await page.click('#btn-hint'); await page.click('#btn-hint'); await page.click('#btn-hint');
    await shot(page, `14-l9-hint3${sfx}`);
    await page.click('#btn-ref'); await sleep(100);
    await shot(page, `15-reference${sfx}`);
    await page.keyboard.press('Escape');
    await page.click('#btn-levels'); await sleep(100);
    await shot(page, `16-levels${sfx}`);
    await page.close();
    page = await open(w, h, 7, 6);
    await shot(page, `17-l7${sfx}`);
    await page.close();
  }

  // ---- full solve of every level by clicking (tap-to-select/place) with the reference answer: proves the UI path
  const page = await open(1440, 900, 1, 0);
  const answers = {
    1: { start: 'PB1_START_NO' },
    2: { stop: 'PB2_STOP_NC' },
    3: { hold: 'M_NO' },
    4: { ol: 'OL_NC' },
    5: { stop: 'PB2_STOP_NC', hold: 'M_NO' },
    6: { c2: 'M_NO', pl1: 'PL1_RUN' },
    7: { c_run: 'M_NO', c_stop: 'M_NC' },
    8: {},
    9: { ss: 'SS1_RUN' },
    10: { ss: 'SS1_RUN', ol: 'OL_NC', c2: 'M_NO' },
  };
  for (let lv = 1; lv <= 10; lv++) {
    for (const [slot, key] of Object.entries(answers[lv])) {
      // tap-to-select from the bin (or from another slot), then tap the slot
      const inBin = await page.$(`#bin [data-card="${key}"]`);
      let sel = inBin ? `#bin [data-card="${key}"]` : null;
      if (!sel) {
        // card is currently sitting in another slot (planted) -> find that slot
        const s = await page.evaluate((k) => [...document.querySelectorAll('.slot.movable')].filter((g) => !g.dataset.slot.startsWith('__')).map((g) => g.dataset.slot), key);
        void s;
      }
      if (sel) { await page.click(sel); await page.click(`[data-slot="${slot}"]`); await sleep(40); }
    }
    // planted-card moves that need slot-to-slot drags
    // (L7: the bin cards are distinct instances now, so the two taps above already place the right contacts)
    if (lv === 8) { /* STOP2 planted in startB goes to stopA, START2 from bin to startB */
      await drag(page, '[data-slot="startB"]', '[data-slot="stopA"]');
      await page.click('#bin [data-card="PB3_START2_NO"]'); await page.click('[data-slot="startB"]'); await sleep(40);
    }
    await page.click('#btn-verify');
    const ok = await page.waitForSelector('.dlg-title.ok', { timeout: 5000 }).then(() => true, () => false);
    if (!ok) {
      const t = await page.$eval('.dlg', (e) => e.textContent).catch(() => '?');
      check(false, `L${lv} solves via UI: ${t}`);
      await shot(page, `zz-fail-l${lv}`);
      break;
    }
    check(true, `L${lv} solves via UI`);
    if (lv < 10) { await page.click('[data-act="next"]'); await sleep(60); } else { await page.click('[data-act="close"]'); await page.click('#btn-levels'); await sleep(80); await shot(page, '18-all-solved-levels'); }
  }
  await page.close();
} finally {
  await browser.close();
  server.kill();
}
console.log(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'no console errors');
process.exit(errors.length || failed ? 1 : 0);
