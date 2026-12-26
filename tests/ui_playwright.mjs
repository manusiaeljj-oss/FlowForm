#!/usr/bin/env node
// Uji browser headless Fase 2 (Playwright/Chromium bila tersedia).
// Skenario: muat UI → botol termuat (metrik+mesh) → pilih braket → ubah slider
// panjang → nilai di berkas berubah → mesh & metrik berubah dan cocok dengan
// `bin/flowform ukur` → ekspor STL → tangkapan layar ke artifacts/ui/.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = path.join(ROOT, 'artifacts', 'ui');
const DESAIN_BRAket = path.join(ROOT, 'examples', 'braket.alir');

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-playwright: Playwright tidak terpasang; uji browser dilewati.');
  if (process.env.UI_REQUIRE_PLAYWRIGHT === '1') {
    console.error('ui-playwright: UI_REQUIRE_PLAYWRIGHT=1 tetapi modul playwright tidak ditemukan');
    process.exit(1);
  }
  process.exit(0);
}

function log(...a) { console.log('ui-playwright:', ...a); }
function fail(msg) { throw new Error(msg); }

fs.mkdirSync(ART, { recursive: true });
const asliBraket = fs.readFileSync(DESAIN_BRAket, 'utf8');
const hasil = { waktu: new Date().toISOString() };

let server = null;
let browser = null;
let restore = true;

function tungguBaris(stream, timeoutMs = 15000) {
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

try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
  });
  let serr = '';
  server.stderr.on('data', (d) => { serr += d.toString(); });
  server.on('exit', (c) => { if (c !== 0 && c !== null) console.error('server exit', c, serr.slice(0, 500)); });
  const base = await tungguBaris(server.stdout);
  hasil.url = base;
  log('server', base);

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(240000);
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });

  // 1) muat awal: botol 64^3 (default)
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature;
  });
  const awal = await page.evaluate(() => ({
    desain: document.body.dataset.desain,
    resolusi: document.body.dataset.resolusi,
    volume: document.body.dataset.volumeMm3,
    massa: document.body.dataset.massaG,
    segitiga: document.body.dataset.segitiga,
    sig: document.body.dataset.meshSignature,
    rebuildMs: Number(document.getElementById('build-info').dataset.rebuildMs || 0),
    params: document.querySelectorAll('#params .param-row').length,
    skills: document.querySelectorAll('#skill-list li').length,
    materials: document.querySelectorAll('#material-list li').length,
    canvas: !!document.querySelector('#viewport canvas'),
    judul: document.title,
  }));
  hasil.awal = awal;
  if (awal.desain !== 'examples/botol.alir') fail('desain awal bukan botol');
  if (!(awal.params >= 5)) fail('slider parameter botol tidak dirender');
  if (!(awal.skills >= 3)) fail('daftar skill tidak dirender');
  if (!(awal.materials >= 8)) fail('daftar bahan tidak dirender');
  if (!awal.canvas) fail('viewport three.js kanvas tidak ada');
  if (!awal.rebuildMs || awal.rebuildMs <= 0) fail('waktu bangun ulang botol tidak tercatat');
  await page.screenshot({ path: path.join(ART, 'ui-botol.png'), fullPage: true });
  log('awal botol OK; rebuildMs=', awal.rebuildMs);

  // 2) pilih braket dari pohon kode
  await page.click('#code-tree button[data-path="examples/braket.alir"]');
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain === 'examples/braket.alir' && b.volumeMm3 && b.meshSignature;
  });
  await page.waitForFunction((sigLama) => document.body.dataset.meshSignature !== sigLama, awal.sig);
  // perkecil resolusi ke 32 untuk uji cepat (mesh sudah ter-cache binernya)
  await page.selectOption('#resolusi', '32');
  await page.waitForFunction(() => document.body.dataset.sibuk === '0' && document.body.dataset.resolusi === '32');

  const sebelum = await page.evaluate(() => ({
    volume: document.body.dataset.volumeMm3,
    massa: document.body.dataset.massaG,
    segitiga: document.body.dataset.segitiga,
    sig: document.body.dataset.meshSignature,
    panjang: Number(document.getElementById('param-panjang').value),
    fileNilai: null,
  }));
  if (Math.abs(sebelum.panjang - 80) > 1e-9) fail(`nilai awal panjang ${sebelum.panjang} != 80`);
  if (!fs.readFileSync(DESAIN_BRAket, 'utf8').includes('state panjang: float = 80.0;')) fail('nilai awal di berkas bukan 80.0');
  log('braket 32^3 termuat; volume=', sebelum.volume);

  // 3) geser slider panjang 80 -> 95 (input + change seperti seret lalu lepas)
  const t0 = Date.now();
  restore = true;
  await page.locator('#param-panjang').evaluate((el) => {
    el.value = '95';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(({ volLama, sigLama }) => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.volumeMm3 !== volLama && b.meshSignature !== sigLama &&
      b.desain === 'examples/braket.alir';
  }, { volLama: sebelum.volume, sigLama: sebelum.sig });
  const wallMs = Date.now() - t0;

  const teksBerkas = fs.readFileSync(DESAIN_BRAket, 'utf8');
  if (!teksBerkas.includes('state panjang: float = 95.0;')) fail('berkas tidak memuat state panjang: float = 95.0;');
  const sesudah = await page.evaluate(() => ({
    volume: document.body.dataset.volumeMm3,
    massa: document.body.dataset.massaG,
    segitiga: document.body.dataset.segitiga,
    sig: document.body.dataset.meshSignature,
    rebuildMs: Number(document.getElementById('build-info').dataset.rebuildMs || 0),
    warning: document.body.dataset.peringatan,
    volumeUi: document.getElementById('volume').dataset.nilai,
    massaUi: document.getElementById('massa').dataset.nilai,
    status: document.getElementById('status').textContent,
  }));
  if (!(Number(sesudah.volume) > Number(sebelum.volume))) fail('volume tidak berubah setelah slider');
  if (sesudah.sig === sebelum.sig) fail('mesh tidak berubah setelah slider');
  log('slider OK; volume', sebelum.volume, '->', sesudah.volume, 'wallMs=', wallMs);

  // 4) metrik UI == `bin/flowform ukur` (desain & resolusi sama)
  const cliTeks = execFileSync(path.join(ROOT, 'bin', 'flowform'), ['ukur', 'examples/braket.alir', '--resolusi', '32'], {
    cwd: ROOT, encoding: 'utf8', env: process.env, timeout: 300000,
  });
  const cli = JSON.parse(cliTeks.trim());
  if (!cli.ok) fail('bin/flowform ukur gagal: ' + cliTeks.slice(0, 200));
  const bedaVol = Math.abs(Number(sesudah.volume) - cli.metrik.volume_mm3);
  const bedaMassa = Math.abs(Number(sesudah.massa) - cli.metrik.massa_g);
  if (bedaVol > 1e-6) fail(`volume UI ${sesudah.volume} != CLI ${cli.metrik.volume_mm3}`);
  if (bedaMassa > 1e-6) fail(`massa UI ${sesudah.massa} != CLI ${cli.metrik.massa_g}`);
  if (Number(sesudah.segitiga) !== cli.mesh.segitiga) fail('jumlah segitiga UI != CLI');
  log('metrik UI == CLI OK');

  // 5) tombol Export STL berfungsi dan tautan unduh muncul
  await page.click('#btn-export');
  await page.waitForFunction(() => document.body.dataset.eksporFormat === 'stl' && !document.getElementById('download-link').classList.contains('hidden'));
  const ekspor = await page.evaluate(() => ({
    format: document.body.dataset.eksporFormat,
    byte: Number(document.body.dataset.eksporByte || 0),
    href: document.getElementById('download-link').getAttribute('href'),
    info: document.getElementById('export-info').textContent,
  }));
  if (!(ekspor.byte > 84)) fail('ekspor STL dari UI tidak menghasilkan byte');
  if (ekspor.href !== '/api/unduh?format=stl') fail('href unduh salah: ' + ekspor.href);
  log('ekspor UI OK', ekspor.byte, 'byte');

  // 6) tangkapan layar akhir + artefak data
  await page.screenshot({ path: path.join(ART, 'ui-braket.png'), fullPage: true });
  hasil.sebelum = sebelum;
  hasil.sesudah = sesudah;
  hasil.wallMs = wallMs;
  hasil.cli = { volume_mm3: cli.metrik.volume_mm3, massa_g: cli.metrik.massa_g, segitiga: cli.mesh.segitiga };
  hasil.ekspor = ekspor;
  hasil.consoleErrors = consoleErrors;
  tulisHasil(hasil);

  if (consoleErrors.length) fail('ada error konsol halaman: ' + consoleErrors.join(' | '));
  log('SEMUA LULUS; artefak di artifacts/ui/');
} catch (e) {
  hasil.galat = String(e && e.stack ? e.stack : e);
  try { tulisHasil(hasil); } catch (_) { /* abaikan */ }
  console.error('ui-playwright: GAGAL:', e);
  process.exitCode = 1;
} finally {
  if (restore) {
    try { fs.writeFileSync(DESAIN_BRAket, asliBraket); } catch (e) { console.error('gagal memulihkan braket:', e); }
  }
  if (browser) await browser.close().catch(() => {});
  if (server && server.exitCode === null) {
    const selesai = new Promise((r) => server.once('exit', r));
    server.kill('SIGTERM');
    await Promise.race([selesai, new Promise((r) => setTimeout(r, 1500))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
}

function tulisHasil(obj) {
  fs.writeFileSync(path.join(ART, 'hasil-ui.json'), JSON.stringify(obj, null, 2) + '\n');
}
