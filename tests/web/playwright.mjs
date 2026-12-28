#!/usr/bin/env node
// Uji browser headless Fase 2 (Playwright/Chromium).
// Memuat contoh botol pada 4 ukuran layar (1280x800, 2800x1840, 800x1280,
// 390x844), memeriksa overflow horizontal & teks terpotong tanpa tooltip,
// menggeser slider radius_badan, memastikan berkas + mesh + metrik berubah,
// metrik cocok dengan `bin/flowform ukur`, tanpa galat konsol, dan menyimpan
// tangkapan layar ke docs/screens/ (diunggah sebagai artefak CI).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
const DESAIN = path.join(ROOT, 'examples', 'botol.alir');
const UKURAN = [
  { nama: 'desktop-1280x800', width: 1280, height: 800 },
  { nama: 'tablet-lanskap-2800x1840', width: 2800, height: 1840 },
  { nama: 'tablet-portrait-800x1280', width: 800, height: 1280 },
  { nama: 'ponsel-390x844', width: 390, height: 844 },
];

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

const log = (...a) => console.log('ui-playwright:', ...a);
const fail = (msg) => { throw new Error(msg); };
const asli = fs.readFileSync(DESAIN, 'utf8');
fs.mkdirSync(SCREENS, { recursive: true });
const hasil = { waktu: new Date().toISOString(), ukuran: [] };
let server = null;
let browser = null;

function tulisHasil() {
  fs.writeFileSync(path.join(SCREENS, 'hasil-ui.json'), JSON.stringify(hasil, null, 2) + '\n');
}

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

async function periksaTataLetak(page) {
  return page.evaluate(() => {
    const terlihat = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
    };
    const keluar = [];
    const selektor = 'button, input, select, .topbar, .workspace, .viewport-panel, .panel, .section, .section-head, .param-row, .param-head, .param-controls, .hud, .view-bar, .viewport-toolbar, .mobile-tabs, .viewport-footer, .toast';
    for (const el of document.querySelectorAll(selektor)) {
      if (!terlihat(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > window.innerWidth + 1) {
        keluar.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 60), left: Math.round(r.left), right: Math.round(r.right) });
      }
    }
    const terpotong = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!terlihat(el)) continue;
      if (el.children.length > 0) continue;
      const teks = (el.textContent || '').trim();
      if (!teks) continue;
      const s = getComputedStyle(el);
      const memotong = s.overflow === 'hidden' || s.overflowX === 'hidden' || s.textOverflow === 'ellipsis';
      if (memotong && el.scrollWidth > el.clientWidth + 1) {
        const punyaTooltip = el.hasAttribute('title') || el.closest('[title]') || el.getAttribute('aria-label');
        if (!punyaTooltip) {
          terpotong.push({ tag: el.tagName, cls: String(el.className).slice(0, 50), teks: teks.slice(0, 50), sw: el.scrollWidth, cw: el.clientWidth });
        }
      }
    }
    const de = document.documentElement;
    return {
      scrollWidth: de.scrollWidth,
      clientWidth: de.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
      keluar,
      terpotong,
    };
  });
}

async function ujiSatuUkuran(size, indeks) {
  log(`--- ${size.nama} (${size.width}x${size.height}) ---`);
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  let hasilUkuran = { nama: size.nama, width: size.width, height: size.height, consoleErrors };
  let fokusPertama = null;
  try {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const b = document.body.dataset;
      return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature &&
        document.getElementById('build-info') && document.getElementById('build-info').dataset.rebuildMs;
    });

    // Aksesibilitas: semua tombol punya aria-label; tidak ada teks terpotong tanpa tooltip
    const a11y = await page.evaluate(() => {
      const tanpaLabel = [];
      for (const b of document.querySelectorAll('button')) {
        const label = (b.getAttribute('aria-label') || '').trim();
        if (!label) tanpaLabel.push(b.id || (b.textContent || '').trim().slice(0, 40));
      }
      return { tanpaLabel };
    });
    hasilUkuran.a11y = a11y;
    if (a11y.tanpaLabel.length) fail(`tombol tanpa aria-label di ${size.nama}: ${JSON.stringify(a11y.tanpaLabel.slice(0, 8))}`);

    if (indeks === 0) {
      await page.keyboard.press('Tab');
      const fokus = await page.evaluate(() => {
        const el = document.activeElement;
        const s = getComputedStyle(el);
        return {
          tag: el ? el.tagName : '',
          id: el && el.id ? el.id : '',
          focusVisible: !!(el && el.matches && el.matches(':focus-visible')),
          outlineStyle: s.outlineStyle,
          outlineWidth: s.outlineWidth,
          boxShadow: s.boxShadow,
        };
      });
      fokusPertama = fokus;
      const adaGaris = fokus.focusVisible && ((fokus.outlineStyle !== 'none' && parseFloat(fokus.outlineWidth) > 0) || fokus.boxShadow !== 'none');
      if (!adaGaris) fail('fokus keyboard pertama tidak terlihat: ' + JSON.stringify(fokus));
    }

    const layout = await periksaTataLetak(page);
    hasilUkuran.layout = layout;
    if (layout.scrollWidth > layout.clientWidth + 1 || layout.bodyScrollWidth > layout.innerWidth + 1) {
      fail(`overflow horizontal di ${size.nama}: scrollWidth=${layout.scrollWidth} body=${layout.bodyScrollWidth} client=${layout.clientWidth}`);
    }
    if (layout.keluar.length) fail(`elemen keluar viewport di ${size.nama}: ${JSON.stringify(layout.keluar.slice(0, 5))}`);
    if (layout.terpotong.length) fail(`teks terpotong tanpa tooltip di ${size.nama}: ${JSON.stringify(layout.terpotong.slice(0, 5))}`);

    const awal = await page.evaluate(() => ({
      volume: document.body.dataset.volumeMm3,
      massa: document.body.dataset.massaG,
      segitiga: document.body.dataset.segitiga,
      sig: document.body.dataset.meshSignature,
      rebuildMs: Number(document.getElementById('build-info').dataset.rebuildMs || 0),
      radius: Number(document.getElementById('param-radius_badan').value),
      canvas: !!document.querySelector('#viewport canvas'),
      panelTabs: getComputedStyle(document.querySelector('.mobile-tabs')).display !== 'none',
      rightPanel: getComputedStyle(document.getElementById('panel-right')).display !== 'none',
      leftPanel: getComputedStyle(document.getElementById('panel-left')).display !== 'none',
    }));
    if (!awal.canvas) fail(`kanvas WebGL tidak ada di ${size.nama}`);
    if (!(awal.rebuildMs > 0)) fail(`waktu bangun tidak tercatat di ${size.nama}`);
    if (size.width <= 699 && !awal.panelTabs) fail('tab panel ponsel tidak tampil pada ukuran ponsel');
    if (size.width <= 699 && (!awal.rightPanel || awal.leftPanel)) fail('panel ponsel seharusnya menampilkan tab aktif saja');
    await page.screenshot({ path: path.join(SCREENS, `${size.nama}-awal.png`), fullPage: true });

    // geser slider radius_badan (input + change seperti seret lalu lepas)
    const nilaiBaru = 37.5 + indeks * 1.0;
    await page.locator('#param-radius_badan').scrollIntoViewIfNeeded();
    await page.locator('#param-radius_badan').evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, nilaiBaru);
    await page.waitForFunction(({ volLama, sigLama, target }) => {
      const b = document.body.dataset;
      const el = document.getElementById('param-radius_badan');
      return b.sibuk === '0' && b.volumeMm3 !== volLama && b.meshSignature !== sigLama &&
        el && Math.abs(Number(el.value) - target) < 1e-6;
    }, { volLama: awal.volume, sigLama: awal.sig, target: nilaiBaru });

    const teks = fs.readFileSync(DESAIN, 'utf8');
    if (!teks.includes(`state radius_badan: float = ${nilaiBaru};`)) {
      fail(`berkas tidak memuat state radius_badan: float = ${nilaiBaru}; (${size.nama})`);
    }
    const sesudah = await page.evaluate(() => ({
      volume: document.body.dataset.volumeMm3,
      massa: document.body.dataset.massaG,
      segitiga: document.body.dataset.segitiga,
      sig: document.body.dataset.meshSignature,
      volumeUi: document.getElementById('volume').dataset.nilai,
      massaUi: document.getElementById('massa').dataset.nilai,
      rebuildMs: Number(document.getElementById('build-info').dataset.rebuildMs || 0),
      waktuBangun: document.getElementById('build-info').dataset.waktuBangun,
      status: document.getElementById('status').textContent,
    }));
    if (!(Number(sesudah.volume) > Number(awal.volume))) fail(`volume tidak berubah di ${size.nama}`);

    const cli = JSON.parse(execFileSync(path.join(ROOT, 'bin', 'flowform'),
      ['ukur', 'examples/botol.alir', '--resolusi', '64'],
      { cwd: ROOT, encoding: 'utf8', env: process.env, timeout: 300000 }).trim());
    if (!cli.ok) fail('bin/flowform ukur gagal: ' + JSON.stringify(cli).slice(0, 200));
    if (Math.abs(Number(sesudah.volume) - cli.metrik.volume_mm3) > 1e-6) fail(`volume UI != CLI di ${size.nama}`);
    if (Math.abs(Number(sesudah.massa) - cli.metrik.massa_g) > 1e-6) fail(`massa UI != CLI di ${size.nama}`);
    if (Number(sesudah.segitiga) !== cli.mesh.segitiga) fail(`segitiga UI != CLI di ${size.nama}`);

    const layout2 = await periksaTataLetak(page);
    if (layout2.scrollWidth > layout2.clientWidth + 1 || layout2.bodyScrollWidth > layout2.innerWidth + 1) {
      fail(`overflow horizontal setelah slider di ${size.nama}: ${JSON.stringify(layout2)}`);
    }
    if (layout2.keluar.length) fail(`elemen keluar viewport setelah slider di ${size.nama}: ${JSON.stringify(layout2.keluar.slice(0, 5))}`);
    if (layout2.terpotong.length) fail(`teks terpotong tanpa tooltip setelah slider di ${size.nama}: ${JSON.stringify(layout2.terpotong.slice(0, 5))}`);

    await page.screenshot({ path: path.join(SCREENS, `${size.nama}-setelah-slider.png`), fullPage: true });
    if (consoleErrors.length) fail(`galat konsol di ${size.nama}: ${consoleErrors.join(' | ')}`);

    hasilUkuran = {
      ...hasilUkuran,
      awal: {
        volume: awal.volume, massa: awal.massa, segitiga: awal.segitiga, sig: awal.sig,
        rebuildMs: awal.rebuildMs, radius: awal.radius, panelTabs: awal.panelTabs,
        rightPanel: awal.rightPanel, leftPanel: awal.leftPanel,
      },
      sesudah: { ...sesudah, nilaiBaru },
      cli: { volume_mm3: cli.metrik.volume_mm3, massa_g: cli.metrik.massa_g, segitiga: cli.mesh.segitiga },
      layout: layout2,
      a11y,
      fokusPertama,
      consoleErrors,
    };
    hasil.ukuran.push(hasilUkuran);
    log(`${size.nama} OK: volume ${awal.volume} -> ${sesudah.volume}, rebuild ${awal.rebuildMs} ms, tabs=${awal.panelTabs}`);
  } finally {
    fs.writeFileSync(DESAIN, asli);
    await context.close().catch(() => {});
  }
}

let base = '';
try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
  });
  let serr = '';
  server.stderr.on('data', (d) => { serr += d.toString(); });
  server.on('exit', (c) => { if (c !== 0 && c !== null) console.error('server exit', c, serr.slice(0, 500)); });
  base = await tungguBaris(server.stdout);
  hasil.url = base;
  log('server', base);

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ],
  });

  for (let i = 0; i < UKURAN.length; i++) {
    await ujiSatuUkuran(UKURAN[i], i);
  }
  tulisHasil();
  log('SEMUA LULUS; artefak di docs/screens/');
} catch (e) {
  hasil.galat = String(e && e.stack ? e.stack : e);
  try { tulisHasil(); } catch (_) { /* abaikan */ }
  console.error('ui-playwright: GAGAL:', e);
  process.exitCode = 1;
} finally {
  try { fs.writeFileSync(DESAIN, asli); } catch (_) { /* abaikan */ }
  if (browser) await browser.close().catch(() => {});
  if (server && server.exitCode === null) {
    const selesai = new Promise((r) => server.once('exit', r));
    server.kill('SIGTERM');
    await Promise.race([selesai, new Promise((r) => setTimeout(r, 1500))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
}
