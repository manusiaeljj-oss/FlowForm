#!/usr/bin/env node
// Uji Playwright Fase 9 A: pastikan web memakai normal gradien SDF dari
// /api/normal (bukan computeVertexNormals) dan ambil tangkapan layar iso
// botol pada 64^3, 96^3, 128^3 (desktop 1280x800) ke docs/screens/.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS, { recursive: true });
const log = (...a) => console.log('ui-botol-res:', ...a);
const fail = (msg) => { throw new Error(msg); };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-botol-res: Playwright tidak terpasang; uji dilewati.');
  if (process.env.UI_REQUIRE_PLAYWRIGHT === '1') process.exit(1);
  process.exit(0);
}

function tungguUrl(stream, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('timeout menunggu FLOWFORM_URL')), timeoutMs);
    stream.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/FLOWFORM_URL=(http:\/\/127\.0\.0\.1:\d+\/)/);
      if (m) { clearTimeout(t); resolve(m[1].replace(/\/$/, '')); }
    });
  });
}

let server = null, browser = null;
try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
  });
  const base = await tungguUrl(server.stdout);
  log('server', base);
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature;
  }, null, { timeout: 300000 });

  const hasil = [];
  for (const res of [64, 96, 128]) {
    if (res !== 64) {
      await page.waitForFunction(() => window.__flowform && window.__flowform.state && window.__flowform.state.sibuk === false, null, { timeout: 60000 });
      const volLama = await page.evaluate(() => document.body.dataset.volumeMm3);
      await page.selectOption('#resolusi', String(res));
      try {
        await page.waitForFunction(({ r, v }) => {
          const b = document.body.dataset;
          return b.sibuk === '0' && b.resolusi === String(r) && b.volumeMm3 && b.volumeMm3 !== v;
        }, { r: res, v: volLama }, { timeout: 120000 });
      } catch (e) {
        const dbg = await page.evaluate(() => ({
          dataset: { ...document.body.dataset },
          sibuk: window.__flowform && window.__flowform.state ? window.__flowform.state.sibuk : null,
          select: document.getElementById('resolusi') ? document.getElementById('resolusi').value : null,
          toast: document.getElementById('toast-stack') ? document.getElementById('toast-stack').textContent : '',
          buildInfo: document.getElementById('build-info') ? document.getElementById('build-info').textContent : '',
        })).catch(() => null);
        console.error('ui-botol-res: diagnosa', res, JSON.stringify({ dbg, errors }));
        throw e;
      }
    }
    const info = await page.evaluate(() => ({
      normalSumber: document.body.dataset.normalSumber || '',
      segitiga: Number(document.body.dataset.segitiga || 0),
      volume: Number(document.body.dataset.volumeMm3 || 0),
      resolusi: document.body.dataset.resolusi,
    }));
    if (info.normalSumber !== 'sdf') fail(`normal web bukan gradien SDF di ${res}^3: ${info.normalSumber}`);
    if (info.resolusi !== String(res)) fail(`resolusi UI salah: ${info.resolusi} != ${res}`);
    await page.click('#view-iso');
    await page.waitForTimeout(700);
    const nama = `botol-${res}-iso-1280x800.png`;
    await page.screenshot({ path: path.join(SCREENS, nama), fullPage: true });
    hasil.push({ resolusi: res, ...info, berkas: nama });
    log(`${res}^3 OK: ${info.segitiga} segitiga, volume ${Math.round(info.volume)}, normal ${info.normalSumber}`);
  }
  if (errors.length) fail('galat konsol: ' + errors.join(' | '));
  fs.writeFileSync(path.join(SCREENS, 'hasil-botol-resolusi.json'), JSON.stringify(hasil, null, 2) + '\n');
  await context.close();
  log('SEMUA LULUS');
} catch (e) {
  console.error('ui-botol-res: GAGAL:', e && e.stack ? e.stack : e, 'errors=', JSON.stringify(errors));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server && server.exitCode === null) {
    const selesai = new Promise((r) => server.once('exit', r));
    server.kill('SIGTERM');
    await Promise.race([selesai, new Promise((r) => setTimeout(r, 1500))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
}
