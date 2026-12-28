#!/usr/bin/env node
// Uji browser Playwright Fase 4–7 (nyata, di CI): Graf Node, mode
// Fisika/Artistik, tabel periodik 118 unsur, partikel start/stop, plugin
// komunitas (toggle + persist reload + tolak path berbahaya), dan tombol
// Rekam nonaktif dengan pesan jelas saat MediaRecorder tidak tersedia.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const log = (...a) => console.log('ui-fase47:', ...a);

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-fase47: Playwright tidak terpasang; uji browser Fase 4–7 dilewati.');
  if (process.env.UI_REQUIRE_PLAYWRIGHT === '1') {
    console.error('ui-fase47: UI_REQUIRE_PLAYWRIGHT=1 tetapi modul playwright tidak ditemukan');
    process.exit(1);
  }
  process.exit(0);
}

const assert = (kond, pesan) => {
  if (!kond) throw new Error('GAGAL: ' + pesan);
  log('OK  ' + pesan);
};
const tunggu = (fn, ms, label) => new Promise((resolve, reject) => {
  const t0 = Date.now();
  const cek = async () => {
    try {
      const v = await fn();
      if (v) return resolve(v);
      if (Date.now() - t0 > ms) return reject(new Error('timeout menunggu ' + label));
      setTimeout(cek, 60);
    } catch (e) {
      if (Date.now() - t0 > ms) return reject(e);
      setTimeout(cek, 100);
    }
  };
  cek();
});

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

function pantauError(page, errors) {
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
}

async function tungguSiap(page) {
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain && b.meshSignature && b.volumeMm3;
  }, null, { timeout: 300000 });
}

let server = null;
let browser = null;
try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serr = '';
  server.stderr.on('data', (d) => { serr += d.toString(); });
  const base = await tungguBaris(server.stdout);
  log('server', base);

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ],
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  const errors = [];
  pantauError(page, errors);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await tungguSiap(page);
  await page.waitForFunction(() => window.__flowform && window.__flowform.plugin && window.__flowform.plugin.registry,
    null, { timeout: 30000 });

  // ---------- Graf Node: buat node, sambungkan, bypass, generate .alir ----------
  await page.click('#tab-graf');
  await page.waitForSelector('#pane-graf:not([hidden])');
  await page.click('#btn-buka-graf');
  await page.waitForSelector('#graph-editor:not(.hidden)');
  assert(await page.locator('#graph-canvas .gnode').count() === 3, 'graf awal 3 simpul');
  await page.click('[data-add="box"]');
  await page.waitForFunction(() => document.querySelectorAll('#graph-canvas .gnode').length === 4);
  assert(await page.locator('#graph-canvas .gnode[data-node-id="n4"]').count() === 1, 'tombol + Kotak membuat simpul n4');
  await page.click('#graph-delete');
  await page.waitForFunction(() => document.querySelectorAll('#graph-canvas .gnode').length === 3);
  await page.click('[data-add="geser"]');
  await page.waitForFunction(() => !!document.querySelector('#graph-canvas .gnode[data-node-id="n5"]'));
  await page.click('#graph-link');
  await page.waitForFunction(() => document.getElementById('graph-link').getAttribute('aria-pressed') === 'true');
  await page.locator('#graph-canvas .gnode[data-node-id="n1"]').click({ position: { x: 75, y: 34 } });
  await page.locator('#graph-canvas .gnode[data-node-id="n5"]').click({ position: { x: 75, y: 34 } });
  await page.waitForFunction(() => window.__flowform.graf.edges.length === 3);
  assert(await page.evaluate(() => window.__flowform.graf.edges.some((e) => e.from === 'n1' && e.to === 'n5')), 'simpul n1 tersambung ke n5');
  await page.click('#graph-generate');
  const kodeTersambung = await page.locator('#graph-code').innerText();
  assert(kodeTersambung.includes('ff_sdf_geser(') && kodeTersambung.includes('state n_n5_dx: float = 0.00;') && !kodeTersambung.includes('# ERROR'),
    'generate .alir memuat node geser + parameter + tanpa ERROR');
  await page.click('#graph-link');
  await page.locator('#graph-canvas .gnode[data-node-id="n5"]').click({ position: { x: 75, y: 34 } });
  await page.waitForFunction(() => window.__flowform.graf.selected === 'n5');
  await page.click('#graph-bypass');
  await page.waitForFunction(() => window.__flowform.graf.nodes.find((n) => n.id === 'n5').bypass === true);
  await page.click('#graph-generate');
  const kodeBypass = await page.locator('#graph-code').innerText();
  assert(kodeBypass.includes('# bypass n5 (geser)') && kodeBypass.includes('ff_bentuk(n_n1);') && !kodeBypass.includes('# ERROR'),
    'bypass n5 melewati node dan generate .alir valid');
  assert(!(await page.locator('#graph-download').isDisabled()), 'tombol Unduh .alir aktif setelah generate valid');
  await page.click('#graph-close');
  await page.waitForFunction(() => document.getElementById('graph-editor').classList.contains('hidden'));

  // ---------- Toggle Fisika / Artistik ----------
  await page.click('#mode-switch [data-mode="artistik"]');
  await page.waitForFunction(() => window.__flowform.state.mode === 'artistik' && document.body.dataset.mode === 'artistik');
  assert((await page.locator('#status-mode').innerText()).trim() === 'Artistik', 'mode Artistik aktif + status bar');
  assert(await page.locator('#mode-switch [data-mode="artistik"]').getAttribute('aria-pressed') === 'true', 'tombol Artistik aria-pressed=true');
  await page.click('#mode-switch [data-mode="fisika"]');
  await page.waitForFunction(() => window.__flowform.state.mode === 'fisika' && document.body.dataset.mode === 'fisika');
  assert((await page.locator('#status-mode').innerText()).trim() === 'Fisika', 'kembali ke mode Fisika');

  // ---------- Tabel periodik: 118 unsur + klik detail ----------
  await page.click('#tab-unsur');
  await page.waitForSelector('#pane-unsur:not([hidden])');
  assert((await page.locator('#unsur-count').innerText()).trim() === '118', 'penghitung unsur 118');
  await page.click('#btn-buka-unsur');
  await page.waitForSelector('#unsur-modal:not(.hidden)');
  assert(await page.locator('#ptable .ptile').count() === 118, 'tabel periodik merender tepat 118 tile');
  await page.locator('#ptable .ptile[data-nomor="26"]').click();
  await page.waitForFunction(() => /Iron/.test(document.getElementById('unsur-detail').textContent || ''));
  const detailFe = await page.locator('#unsur-detail').innerText();
  assert(/Z = 26/.test(detailFe) && /Fe/.test(detailFe), 'klik Fe (26) menampilkan detail Z = 26');
  await page.locator('#ptable .ptile[data-nomor="118"]').click();
  await page.waitForFunction(() => /Oganesson/.test(document.getElementById('unsur-detail').textContent || ''));
  assert(/Z = 118/.test(await page.locator('#unsur-detail').innerText()), 'klik Og (118) menampilkan detail');
  await page.click('#unsur-close');
  await page.waitForFunction(() => document.getElementById('unsur-modal').classList.contains('hidden'));

  // ---------- Partikel: start / stop tanpa galat konsol ----------
  await page.click('#tab-sim');
  await page.waitForSelector('#pane-sim:not([hidden])');
  await page.click('#btn-sim-toggle');
  await page.waitForFunction(() => window.__flowform.sim.aktif === true && window.__flowform.sim.points && window.__flowform.sim.points.visible);
  assert((await page.locator('#sim-status').innerText()).trim() === 'Aktif', 'partikel berjalan (status Aktif)');
  await page.waitForTimeout(500);
  await page.click('#btn-sim-toggle');
  await page.waitForFunction(() => window.__flowform.sim.aktif === false);
  assert((await page.locator('#sim-status').innerText()).trim() !== 'Aktif', 'partikel berhenti (status tidak Aktif)');

  // ---------- Plugin komunitas: toggle, persist reload, path berbahaya ditolak ----------
  await page.click('#tab-komunitas');
  await page.waitForSelector('#pane-komunitas:not([hidden])');
  await page.waitForFunction(() => document.querySelectorAll('#plugin-list .plugin-item').length === 4);
  const itemVortex = page.locator('#plugin-list .plugin-item', { hasText: 'Simulasi Vortex' });
  await itemVortex.locator('.plugin-toggle').click();
  await page.waitForFunction(() => window.__flowform.plugin.aktif['simulasi-vortex'] === true);
  const tersimpan = await page.evaluate(() => JSON.parse(localStorage.getItem('flowform.plugins.v1') || 'null'));
  assert(tersimpan && tersimpan['simulasi-vortex'] === true, 'toggle plugin tersimpan di localStorage');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await tungguSiap(page);
  await page.waitForFunction(() => window.__flowform && window.__flowform.plugin && window.__flowform.plugin.registry, null, { timeout: 30000 });
  await page.waitForFunction(() => window.__flowform.plugin.aktif['simulasi-vortex'] === true, null, { timeout: 30000 });
  await page.click('#tab-komunitas');
  await page.waitForSelector('#pane-komunitas:not([hidden])');
  const itemVortexSetelah = page.locator('#plugin-list .plugin-item', { hasText: 'Simulasi Vortex' });
  assert((await itemVortexSetelah.getAttribute('class') || '').includes('on'), 'status plugin aktif bertahan setelah reload');
  assert(await itemVortexSetelah.locator('.plugin-toggle').getAttribute('aria-checked') === 'true', 'switch plugin tetap aria-checked=true setelah reload');

  // Mutasi registry di halaman uji: path berbahaya harus ditolak sebelum import().
  await page.evaluate(() => {
    const p = window.__flowform.plugin.registry.plugin.find((x) => x.id === 'referensi-wadah');
    p.berkas = '../jahat.js';
  });
  const itemWadah = page.locator('#plugin-list .plugin-item', { hasText: 'Referensi Wadah' });
  await itemWadah.locator('.plugin-toggle').click();
  await page.waitForFunction(() => /jalur berkas plugin tidak diizinkan/.test(document.getElementById('toast-stack').textContent || ''), null, { timeout: 10000 });
  const tolak = await page.evaluate(() => {
    const p = window.__flowform.plugin;
    return { aktif: p.aktif['referensi-wadah'], modul: !!p.modul['referensi-wadah'] };
  });
  assert(tolak.aktif !== true && tolak.modul === false, 'path plugin berbahaya ditolak, plugin tidak aktif');
  // ---------- BYOK: default sessionStorage, opt-in permanen eksplisit ----------
  await page.click('#tab-chat');
  await page.waitForSelector('#pane-chat:not([hidden])');
  assert(await page.locator('#chat-config').evaluate((el) => el.classList.contains('hidden')), 'panel provider tersembunyi default');
  await page.click('#chat-config-toggle');
  await page.fill('#chat-endpoint', 'http://127.0.0.1:9/v1');
  await page.fill('#chat-model', 'model-uji');
  await page.fill('#chat-api-key', 'sk-uji-sesi-123');
  await page.click('#chat-simpan');
  await page.waitForFunction(() => window.__flowform.chat.tersimpan === true);
  const byokDefault = await page.evaluate(() => ({
    lokal: localStorage.getItem('flowform.byok.v1'),
    sesi: JSON.parse(sessionStorage.getItem('flowform.byok.v1') || 'null'),
    permanen: window.__flowform.chat.simpanPermanen,
    status: document.getElementById('chat-status').textContent,
    teks: document.body.innerText,
  }));
  assert(byokDefault.lokal === null && byokDefault.permanen === false, 'default BYOK tidak menulis key ke localStorage');
  assert(byokDefault.sesi && byokDefault.sesi.apiKey === 'sk-uji-sesi-123', 'default BYOK menyimpan key di sessionStorage');
  assert(byokDefault.status === 'BYOK siap' && !byokDefault.teks.includes('sk-uji-sesi-123'), 'status BYOK siap tanpa membocorkan key ke teks/DOM');

  await page.click('#chat-config-toggle');
  await page.check('#chat-simpan-permanen');
  await page.click('#chat-simpan');
  await page.waitForFunction(() => window.__flowform.chat.simpanPermanen === true);
  const byokPermanen = await page.evaluate(() => ({
    lokal: JSON.parse(localStorage.getItem('flowform.byok.v1') || 'null'),
    sesi: sessionStorage.getItem('flowform.byok.v1'),
    info: document.getElementById('chat-config-info').textContent,
  }));
  assert(byokPermanen.lokal && byokPermanen.lokal.permanen === true && byokPermanen.lokal.apiKey === 'sk-uji-sesi-123',
    'opsi permanen eksplisit menulis key ke localStorage dengan flag permanen');
  assert(byokPermanen.sesi === null && /Peringatan|plugin komunitas/.test(byokPermanen.info), 'peringatan jelas + tidak ada salinan sessionStorage saat permanen');
  await page.click('#chat-config-toggle');
  await page.click('#chat-hapus-kunci');
  const byokHapus = await page.evaluate(() => ({
    lokal: localStorage.getItem('flowform.byok.v1'),
    sesi: sessionStorage.getItem('flowform.byok.v1'),
    key: window.__flowform.chat.apiKey,
  }));
  assert(byokHapus.lokal === null && byokHapus.sesi === null && byokHapus.key === '', 'Hapus kunci membersihkan sessionStorage + localStorage');

  assert(errors.length === 0, 'tanpa galat konsol pada seluruh alur utama: ' + errors.join(' | '));
  await context.close();

  // ---------- Tombol Rekam nonaktif + pesan jelas saat MediaRecorder tidak ada ----------
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page2 = await ctx2.newPage();
  page2.setDefaultTimeout(300000);
  const errors2 = [];
  pantauError(page2, errors2);
  await page2.addInitScript(() => {
    try { delete window.MediaRecorder; } catch (_) { /* abaikan */ }
    try { Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true }); } catch (_) { /* abaikan */ }
  });
  await page2.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await tungguSiap(page2);
  await page2.click('#tab-sim');
  await page2.waitForSelector('#pane-sim:not([hidden])');
  assert(await page2.locator('#btn-sim-record').isDisabled(), 'tombol Rekam nonaktif saat MediaRecorder tidak tersedia');
  const infoRekam = await page2.locator('#sim-video-info').innerText();
  assert(/MediaRecorder/.test(infoRekam) && /tidak tersedia|memerlukan/.test(infoRekam), 'pesan tombol Rekam jelas saat MediaRecorder tidak ada');
  assert(errors2.length === 0, 'tanpa galat konsol pada skenario MediaRecorder tidak ada: ' + errors2.join(' | '));
  await ctx2.close();

  log('SEMUA LULUS: graf node, mode, periodik, partikel, plugin, rekam');
} catch (e) {
  console.error('ui-fase47: GAGAL:', e && e.stack ? e.stack : e);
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
