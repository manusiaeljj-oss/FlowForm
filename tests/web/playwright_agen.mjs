#!/usr/bin/env node
// Uji Playwright Fase 3: panel Aktivitas Agen, deteksi tulis agen via MCP,
// tanda parameter "diubah oleh agen", tombol Urungkan, konfirmasi Pasang.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS, { recursive: true });
const log = (...a) => console.log('ui-agen:', ...a);

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-agen: Playwright tidak terpasang; uji dilewati.');
  if (process.env.UI_REQUIRE_PLAYWRIGHT === '1') process.exit(1);
  process.exit(0);
}

const tmp = path.join(ROOT, '.flowform', `ui-agen-proyek-${process.pid}`);
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(path.join(tmp, 'lib'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'examples'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'lib', 'ff_alir.alir'), path.join(tmp, 'lib', 'ff_alir.alir'));
for (const f of ['botol.alir', 'braket.alir']) {
  fs.copyFileSync(path.join(ROOT, 'examples', f), path.join(tmp, 'examples', f));
}
const berkas = path.join(tmp, 'examples', 'botol.alir');
const asli = fs.readFileSync(berkas, 'utf8');

function tungguUrl(stream, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('timeout FLOWFORM_URL')), timeoutMs);
    stream.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/FLOWFORM_URL=(http:\/\/127\.0\.0\.1:\d+\/)/);
      if (m) { clearTimeout(t); resolve(m[1].replace(/\/$/, '')); }
    });
  });
}

let server = null, browser = null;
try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', tmp, '--web', path.join(ROOT, 'web'), '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = await tungguUrl(server.stdout);
  log('server', base);

  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature;
  });

  // panel agen di ribbon
  await page.click('#tab-agen');
  await page.waitForSelector('#pane-agen:not([hidden])');
  await page.waitForFunction(() => !/Memeriksa/.test(document.getElementById('agen-status').textContent || ''));
  const statusTxt = await page.locator('#agen-status').innerText();
  if (!/OpenCode/.test(statusTxt) || !/MCP terdaftar/.test(statusTxt)) {
    throw new Error('status agen tidak lengkap: ' + statusTxt);
  }
  // Pasang: dry-run menampilkan ringkasan, batal tidak menulis
  await page.click('#agen-pasang-opencode');
  await page.waitForSelector('#agen-konfirmasi:not(.hidden)');
  const ringkas = await page.locator('#agen-ringkasan').innerText();
  if (!ringkas.trim()) throw new Error('ringkasan pemasangan kosong');
  if (fs.existsSync(path.join(tmp, 'opencode.jsonc'))) throw new Error('dry-run menulis opencode.jsonc');
  await page.click('#agen-batal');
  await page.waitForFunction(() => document.getElementById('agen-konfirmasi').classList.contains('hidden'));

  // cek overflow lebar 1000
  const overflow1000 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  if (overflow1000) throw new Error('overflow horizontal di lebar 1000');

  // agen menulis @param lewat klien MCP tiruan
  const tulis = spawnSync('python3', [path.join(ROOT, 'tests', 'mcp', 'tulis_lewat_mcp.py'),
    '--proyek', tmp, '--berkas', 'examples/botol.alir', '--param', 'radius_badan', '--nilai', '40.0'],
    { cwd: ROOT, encoding: 'utf8' });
  if (tulis.status !== 0) throw new Error('tulis_lewat_mcp gagal: ' + tulis.stdout + tulis.stderr);

  // UI memuat ulang otomatis, menandai parameter, menampilkan aktivitas
  await page.waitForSelector('.param-row[data-nama="radius_badan"].diubah-agen', { timeout: 180000 });
  await page.waitForSelector('#btn-urungkan-inspector:visible');
  await page.waitForFunction(() => /atur_param/.test(document.getElementById('agen-aktivitas').textContent || ''));
  const nilaiBaru = await page.inputValue('#nilai-radius_badan');
  if (!/^40([,.]0)?$/.test(nilaiBaru.trim())) throw new Error('nilai radius_badan tidak berubah: ' + nilaiBaru);
  await page.screenshot({ path: path.join(SCREENS, 'agen-1000-diubah.png'), fullPage: true });

  // Urungkan memulihkan berkas & tanda
  await page.evaluate(() => document.getElementById('btn-urungkan-inspector').click());
  await page.waitForFunction(() => !document.querySelector('.param-row.diubah-agen'), null, { timeout: 180000 });
  await page.waitForFunction(() => /36,5/.test(document.getElementById('nilai-radius_badan').value), null, { timeout: 180000 });
  const pulih = fs.readFileSync(berkas, 'utf8');
  if (pulih !== asli) throw new Error('berkas tidak pulih persis setelah Urungkan');
  try {
    await page.waitForFunction(() => document.getElementById('agen-banner').classList.contains('hidden'), null, { timeout: 20000 });
  } catch (e) {
    const dbg = await page.evaluate(() => ({
      cls: document.getElementById('agen-banner').className,
      teks: document.getElementById('agen-banner-teks').textContent,
      agen: window.__flowform && window.__flowform.state ? window.__flowform.state.agen : null,
      sibuk: window.__flowform && window.__flowform.state ? window.__flowform.state.sibuk : null,
      mtime: window.__flowform && window.__flowform.state ? window.__flowform.state.mtime : null,
    }));
    throw new Error('banner agen masih tampil setelah Urungkan: ' + JSON.stringify(dbg));
  }

  // lebar 1440
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  if (overflow1440) throw new Error('overflow horizontal di lebar 1440');
  const status1440 = await page.locator('#agen-status').innerText();
  if (!/OpenCode/.test(status1440)) throw new Error('panel agen hilang di 1440');
  await page.screenshot({ path: path.join(SCREENS, 'agen-1440.png'), fullPage: true });

  if (errors.length) throw new Error('galat konsol: ' + errors.join(' | '));
  log('SEMUA LULUS (1000 & 1440): panel agen, aktivitas, tanda agen, Urungkan');
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}
