// Screenshots of the chapter/unit level list. Usage: node scripts/shoot-chapters.mjs [outDir]
// Requires `npm run build` first (serves dist/ through vite preview).
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? '/workspace/understanding-motor-controls-notes/textbook-chapters';
const PORT = 4174;
const BASE = `http://localhost:${PORT}/understanding-motor-controls/`;
mkdirSync(OUT, { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch {}
  await sleep(250);
}
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--no-sandbox', '--disable-gpu'] });

async function open(save) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s) => { localStorage.clear(); if (s) localStorage.setItem('umc-printfixer', JSON.stringify(s)); }, save);
  await page.reload({ waitUntil: 'networkidle0' });
  return page;
}
async function levels(page, name) {
  await page.click('#btn-levels');
  await sleep(300);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  // full height of the scrollable modal body
  const h = await page.evaluate(() => { const b = document.querySelector('#modal .dlg-body'); return b ? b.scrollHeight : 0; });
  console.log(name, 'body scrollHeight', h);
  await page.evaluate(() => {
    const d = document.querySelector('#modal .dlg'); const b = document.querySelector('#modal .dlg-body');
    for (const el of [d, b]) if (el) { el.style.maxHeight = 'none'; el.style.height = 'auto'; el.style.overflow = 'visible'; }
  });
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewport({ width: 1280, height: Math.max(800, Math.min(full + 40, 6000)) });
  await sleep(200);
  await page.screenshot({ path: `${OUT}/${name}-full.png` });
  await page.setViewport({ width: 1280, height: 800 });
}

const fresh = await open(null);
await levels(fresh, 'level-select');
await fresh.close();

const mig = await open({ v: 1, solved: [1, 2, 3, 4, 5, 6, 7], idx: 7 });
console.log('migrated WO:', await mig.$eval('#sb-wo', (e) => e.textContent));
console.log('saved after boot:', await mig.evaluate(() => localStorage.getItem('umc-printfixer')));
await mig.screenshot({ path: `${OUT}/level-reading-note.png` });
await levels(mig, 'level-select-migrated');
await mig.close();
await browser.close();
server.kill();
