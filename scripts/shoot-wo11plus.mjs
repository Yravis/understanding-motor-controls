// Screenshots + headless UI solve of work orders 11-22. Usage: node scripts/shoot-wo11plus.mjs [outDir]
// Requires `npm run build` first (serves dist/ through vite preview).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/workspace/understanding-motor-controls-notes/screenshots-printfixer';
const PORT = 4174;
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

const SLUG = {
  11: 'emergency-stop', 12: 'control-relay', 13: 'float-switch', 14: 'forward-reverse', 15: 'reverse-callback',
  16: 'hand-off-auto', 17: 'sequence-start', 18: 'time-delay', 19: 'conveyor-line-callback', 20: 'sump-pump-in-hand',
  21: 'reversing-conveyor', 22: 'timed-start-two-stations',
};
// reference answers: [slot, card instance in the bin] pairs, or ['move', fromSlot, toSlot]
const ANSWERS = {
  11: [['es', 'ES1_NC']],
  12: [['hold', 'CR_NO'], ['crm', 'CR_NO#2']],
  13: [['fs', 'FS1_NO']],
  14: [['ilF', 'R_NC'], ['ilR', 'F_NC']],
  15: [['holdF', 'F_NO'], ['ilR', 'F_NC']],
  16: [['hand', 'HOA_HAND'], ['auto', 'HOA_AUTO']],
  17: [['perm', 'M1_NO']],
  18: [['tr', 'TR_NOTC']],
  19: [['perm', 'M1_NO'], ['pl2c', 'M2_NO']],
  20: [['hand', 'HOA_HAND'], ['fs', 'FS1_NO'], ['aux', 'M_NO']],
  21: [['es', 'ES1_NC'], ['ilR', 'F_NC'], ['pl4c', 'R_NO']],
  22: [['move', 'st2', 's2'], ['st2', 'PB3_START2_NO'], ['tr', 'TR_NOTC']],
};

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
const center = (page, sel) => page.$eval(sel, (el) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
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
async function holdBtn(page, sel, ms) {
  const a = await center(page, sel);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await sleep(ms);
  return async () => { await page.mouse.up(); await sleep(60); };
}
const tap = async (page, sel) => { await page.click(sel); await sleep(40); };
const led = (page, o) => page.$eval(`[data-led="${o}"]`, (e) => e.classList.contains('on'));
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const overflowing = (page) => page.evaluate(() => {
  const bad = [];
  for (const sel of ['.wo-panel', '.io-panel', '.bin-panel', '.print-panel', '.col-side']) {
    const el = document.querySelector(sel);
    if (el && el.scrollWidth > el.clientWidth + 1) bad.push(`${sel} scrollW ${el.scrollWidth}>${el.clientWidth}`);
  }
  const io = document.querySelector('#io');
  if (io && io.scrollHeight > io.clientHeight + 1) bad.push(`#io scrollH ${io.scrollHeight}>${io.clientHeight}`);
  const sidebar = document.querySelector('.col-side').getBoundingClientRect();
  const paper = document.querySelector('.paper svg').getBoundingClientRect();
  const wo = document.querySelector('.wo');
  return { bad, woScroll: wo.scrollHeight - wo.clientHeight, woH: wo.clientHeight, ioH: io.getBoundingClientRect().height, svgH: Math.round(paper.height), svgW: Math.round(paper.width), sideBottom: Math.round(sidebar.bottom), vh: innerHeight };
});

async function applyAnswers(page, lv) {
  for (const a of ANSWERS[lv]) {
    if (a[0] === 'move') { await drag(page, `[data-slot="${a[1]}"]`, `[data-slot="${a[2]}"]`); continue; }
    const [slot, key] = a;
    await tap(page, `#bin [data-card="${key}"]`);
    await tap(page, `[data-slot="${slot}"]`);
  }
}

try {
  // ---------- screenshots of every new WO (starting state), both sizes
  for (const [w, h] of [[1440, 900], [1280, 800]]) {
    const sfx = w === 1440 ? '' : `-${w}x${h}`;
    for (let lv = 11; lv <= 22; lv++) {
      const page = await open(w, h, lv, lv - 1);
      await sleep(100);
      await shot(page, `wo${lv}-${SLUG[lv]}${sfx}`);
      const o = await overflowing(page);
      console.log(`[${w}x${h}] WO${lv}`, JSON.stringify(o));
      check(o.bad.length === 0, `[${w}x${h}] WO${lv} no horizontal/IO overflow`);
      check(o.sideBottom <= o.vh, `[${w}x${h}] WO${lv} side column fits in the window`);
      await page.close();
    }
    // levels dialog
    const page = await open(w, h, 22, 21);
    await tap(page, '#btn-levels');
    await sleep(120);
    const n = await page.$$eval('.lvl', (e) => e.length);
    const dlgFits = await page.$eval('.dlg', (e) => ({ sh: e.scrollHeight, ch: e.clientHeight, body: e.querySelector('.dlg-body').scrollHeight - e.querySelector('.dlg-body').clientHeight }));
    check(n === 22, `[${w}x${h}] levels dialog lists 22`);
    check(dlgFits.body <= 1, `[${w}x${h}] levels dialog fits without scrolling (${JSON.stringify(dlgFits)})`);
    await shot(page, w === 1440 ? 'levels-22' : `levels-22${sfx}`);
    await page.close();
  }

  // ---------- live states
  {
    let page = await open(1440, 900, 11, 10);
    await tapSolve(page, 11);
    await tap(page, '#io-estop');
    await shot(page, 'live-wo11-estop-latched');
    await page.close();

    page = await open(1440, 900, 14, 13);
    await tapSolve(page, 14);
    const up = await holdBtn(page, '[data-pb="PB5"]', 150);
    await up();
    check(await led(page, 'F') && !(await led(page, 'R')), 'WO14 FWD seals in F');
    await holdBtn(page, '[data-pb="PB6"]', 150).then((u) => u());
    check(await led(page, 'F') && !(await led(page, 'R')), 'WO14 REV ignored while F runs');
    await shot(page, 'live-wo14-forward');
    await page.close();

    page = await open(1440, 900, 18, 17);
    await tapSolve(page, 18);
    await holdBtn(page, '[data-pb="PB1"]', 150).then((u) => u());
    await sleep(2200);
    const t1 = await page.$eval('#io-timer', (e) => e.textContent);
    check(/TR [12]\.\d \/ 5\.0 s/.test(t1) && !(await led(page, 'M2')), `WO18 timer counting in real time: "${t1}"`);
    await shot(page, 'live-wo18-timing');
    await sleep(3400);
    const t2 = await page.$eval('#io-timer', (e) => e.textContent);
    check(/timed out/.test(t2) && (await led(page, 'M2')), `WO18 M2 on after the preset: "${t2}"`);
    await shot(page, 'live-wo18-timed-out');
    await page.close();
  }

  async function tapSolve(page, lv) { await applyAnswers(page, lv); }

  // ---------- solve every new level through the UI, in order, starting from a fresh WO11
  {
    const page = await open(1440, 900, 11, 10);
    for (let lv = 11; lv <= 22; lv++) {
      await applyAnswers(page, lv);
      await tap(page, '#btn-verify');
      const ok = await page.waitForSelector('.dlg-title.ok', { timeout: 5000 }).then(() => true, () => false);
      if (!ok) {
        const t = await page.$eval('.dlg', (e) => e.textContent).catch(() => '?');
        check(false, `WO${lv} solves via UI: ${t}`);
        await shot(page, `zz-fail-wo${lv}`);
        break;
      }
      check(true, `WO${lv} solves via UI (tap-select + drag)`);
      if (lv < 22) { await tap(page, '[data-act="next"]'); await sleep(60); }
      else { await shot(page, 'wo22-verified'); }
    }
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('umc-printfixer')));
    check(saved.v === 1 && saved.solved.includes(22) && saved.solved.length >= 22, 'progress saved for all 22');
    await page.close();
  }
  // existing progress survives: solved 1-10 only, idx 9 -> WO11 unlocked and WO12 locked
  {
    const page = await open(1440, 900, 11, 10);
    await tap(page, '#btn-levels');
    const states = await page.$$eval('.lvl', (e) => e.map((b) => b.disabled));
    check(states.slice(0, 11).every((d) => !d) && states[11] === true, 'WO11 unlocked by an existing WO10 solve, WO12 still locked');
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'no console errors');
process.exit(errors.length || failed ? 1 : 0);
