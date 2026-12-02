// Screenshots for the Print Fixer re-review fixes. Usage: node scripts/shoot-fixes.mjs [outDir]  (needs `npm run build`)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/workspace/understanding-motor-controls-notes/screenshots-printfixer';
const PORT = 4175;
const BASE = `http://localhost:${PORT}/understanding-motor-controls/`;
mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--no-sandbox', '--disable-gpu'] });

async function open(level) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  const solved = Array.from({ length: level - 1 }, (_, i) => i + 1);
  await page.evaluate((s, idx) => localStorage.setItem('umc-printfixer', JSON.stringify({ v: 1, solved: s, idx })), solved, level - 1);
  await page.reload({ waitUntil: 'networkidle0' });
  return page;
}
async function tap(page, sel, holdMs = 80) {
  const b = await page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(b.x, b.y); await page.mouse.down(); await sleep(holdMs); await page.mouse.up(); await sleep(150);
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const text = (page, sel) => page.$eval(sel, (e) => e.textContent);

try {
  let p = await open(22); await sleep(300);
  await shot(p, 'fix-wo22-highlight'); await shot(p, 'fix-wo22-report'); console.log('wo22 report:', (await text(p, '#wo')).slice(0, 400)); await p.close();

  p = await open(12); await sleep(300);
  await shot(p, 'fix-wo12-seal-note'); console.log('wo12 note:', JSON.stringify(await text(p, '#io-note'))); await p.close();

  p = await open(4); await sleep(300);
  await tap(p, '[data-pb="PB1"]'); await shot(p, 'fix-wo4-motor-label');
  console.log('wo4 io:', (await p.$$eval('.io-row, .motor, [class*=motor]', (e) => e.map((x) => x.textContent))).join(' | ').slice(0, 300)); await p.close();

  p = await open(14); await sleep(300);
  await tap(p, '[data-card="R_NC"]'); await tap(p, '[data-slot="ilF"]');
  await tap(p, '[data-card="F_NC"]'); await tap(p, '[data-slot="ilR"]');
  await tap(p, '[data-pb="PB6"]', 300); await tap(p, '[data-pb="PB6"]'); await shot(p, 'fix-wo14-highlight'); await p.close();

  p = await open(11); await sleep(300);
  await shot(p, 'fix-wo11-lesson'); console.log('wo11:', (await text(p, '#wo')).slice(0, 900)); await p.close();

  p = await open(18); await sleep(300);
  await p.evaluate(() => document.querySelector('.watch')?.scrollIntoView({ block: 'center' })); await sleep(150);
  await shot(p, 'fix-wo18-watchout'); console.log('wo18 watch:', await text(p, '.watch')); await p.close();
} finally { await browser.close(); server.kill(); }
