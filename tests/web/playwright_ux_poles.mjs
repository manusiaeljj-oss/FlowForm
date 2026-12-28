#!/usr/bin/env node
// Uji Playwright Fase 8 Bagian B (ux-poles):
// B1 label dimensi T/L/P lebih kecil, skala dengan viewport, tidak menutupi model.
// B2 status bar tidak terpotong; manifold, tris, volume, bahan, mode terbaca.
// B3 indikator "Membangun mesh 64³…" (spinner + skeleton) tampil di viewport saat membangun.
// Ukuran: 1280x800, 900x1200, 390x800.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS, { recursive: true });
const log = (...a) => console.log('ui-ux-poles:', ...a);
const fail = (msg) => { throw new Error(msg); };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-ux-poles: Playwright tidak terpasang; uji dilewati.');
  if (process.env.UI_REQUIRE_PLAYWRIGHT === '1') process.exit(1);
  process.exit(0);
}

const UKURAN = [
  { nama: 'desktop-1280x800', width: 1280, height: 800 },
  { nama: 'tablet-900x1200', width: 900, height: 1200 },
  { nama: 'ponsel-390x800', width: 390, height: 800 },
];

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

function areaIntersect(a, b) {
  const w = Math.min(a.kanan, b.kanan) - Math.max(a.kiri, b.kiri);
  const h = Math.min(a.bawah, b.bawah) - Math.max(a.atas, b.atas);
  return w > 0 && h > 0 ? w * h : 0;
}

async function ujiUkuran(browser, base, size, hasil) {
  log(`--- ${size.nama} (${size.width}x${size.height}) ---`);
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  try {
    // Perlambat /api/bangun sedikit agar indikator membangun mesh pasti teramati.
    await page.route('**/api/bangun', async (route) => {
      await new Promise((r) => setTimeout(r, 900));
      await route.continue();
    });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });

    // B3: indikator muncul di viewport dengan teks yang diminta.
    await page.waitForSelector('#viewport-loading:not([hidden])', { state: 'visible', timeout: 15000 });
    const indikator = await page.evaluate(() => {
      const el = document.getElementById('viewport-loading');
      const t = document.getElementById('viewport-loading-title');
      const sp = el && el.querySelector('.viewport-spinner');
      const sk = el && el.querySelectorAll('.viewport-skeleton i');
      const r = el ? el.getBoundingClientRect() : null;
      return {
        teks: t ? t.textContent.trim() : '',
        spinner: !!sp,
        animasi: sp ? getComputedStyle(sp).animationName : '',
        skeleton: sk ? sk.length : 0,
        terlihat: !!(el && !el.hidden && r && r.width > 0 && r.height > 0),
        diViewport: !!(r && r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1),
      };
    });
    if (!indikator.terlihat) fail(`indikator membangun mesh tidak terlihat di ${size.nama}`);
    if (!/^Membangun mesh 64³…$/.test(indikator.teks)) fail(`teks indikator salah di ${size.nama}: "${indikator.teks}"`);
    if (!indikator.spinner || indikator.animasi === 'none') fail(`spinner tidak beranimasi di ${size.nama}: ${JSON.stringify(indikator)}`);
    if (indikator.skeleton < 1) fail(`skeleton tidak ada di ${size.nama}`);
    if (!indikator.diViewport) fail(`indikator keluar viewport di ${size.nama}`);

    await page.waitForFunction(() => {
      const b = document.body.dataset;
      return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature &&
        document.getElementById('build-info') && document.getElementById('build-info').dataset.rebuildMs;
    }, null, { timeout: 300000 });
    await page.waitForFunction(() => document.getElementById('viewport-loading').hidden, null, { timeout: 15000 });

    // B1: label dimensi T/L/P
    const labels = await page.evaluate(() => {
      window.__flowform.perbaruiLabelDimensi();
      const vp = document.getElementById('viewport').getBoundingClientRect();
      return {
        vp: { kiri: vp.left, kanan: vp.right, atas: vp.top, bawah: vp.bottom, lebar: vp.width, tinggi: vp.height },
        labels: window.__flowform.infoLabelDimensi(),
        model: window.__flowform.infoModelLayar(),
      };
    });
    log(`${size.nama} label mentah: ${JSON.stringify(labels.labels.map((l) => ({ t: l.teks, w: +l.lebarPx.toFixed(1), s: +l.skalaX.toFixed(2), d: +l.jarak.toFixed(1), wpp: +l.worldPerPx.toFixed(4), dbg: l.dbg, sp: l.isSprite, a: l.hasAnchor, o: l.hasOffset })))} vp=${Math.round(labels.vp.lebar)}x${Math.round(labels.vp.tinggi)}`);
    if (labels.labels.length !== 3) fail(`jumlah label dimensi ${labels.labels.length} != 3 di ${size.nama}`);
    const batasLebar = size.width >= 1200 ? 110 : (size.width >= 850 ? 85 : 70);
    for (const l of labels.labels) {
      if (!/^[PLT] /.test(l.teks)) fail(`label dimensi tidak dikenal: ${l.teks}`);
      if (l.lebarPx > batasLebar) fail(`label ${l.teks} terlalu besar di ${size.nama}: ${l.lebarPx.toFixed(1)}px > ${batasLebar}px`);
      if (l.kiri < labels.vp.kiri - 2 || l.kanan > labels.vp.kanan + 2 || l.atas < labels.vp.atas - 2 || l.bawah > labels.vp.bawah + 2) {
        fail(`label ${l.teks} keluar viewport di ${size.nama}: ${JSON.stringify(l)}`);
      }
      if (labels.model) {
        const aL = l.lebarPx * l.tinggiPx;
        const tumpang = areaIntersect(l, labels.model);
        if (tumpang > aL * 0.25) {
          fail(`label ${l.teks} menutupi model di ${size.nama}: ${Math.round((tumpang / aL) * 100)}% area label`);
        }
      }
    }
    const lebarLabel = labels.labels[0].lebarPx;

    // B2: status bar tidak terpotong dan nilai penting terbaca
    const status = await page.evaluate(() => {
      const sb = document.querySelector('.statusbar');
      const terlihat = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
      };
      const potong = [];
      const cek = (el, nama) => {
        if (!terlihat(el)) { potong.push({ nama, alasan: 'tidak terlihat' }); return; }
        if (el.scrollWidth > el.clientWidth + 1) potong.push({ nama, sw: el.scrollWidth, cw: el.clientWidth, teks: (el.textContent || '').slice(0, 40) });
      };
      cek(sb, 'statusbar');
      for (const el of sb.querySelectorAll('.status-item, .status-item > span, .status-item > strong')) {
        if (!terlihat(el)) continue;
        if (el.children.length === 0 || el.classList.contains('status-item') || el.classList.contains('hud-status')) {
          cek(el, el.id || el.className || el.tagName);
        }
      }
      const penting = {};
      for (const id of ['status', 'status-tris', 'volume', 'status-bahan', 'status-mode']) {
        const el = document.getElementById(id);
        const r = el ? el.getBoundingClientRect() : null;
        const sr = sb.getBoundingClientRect();
        penting[id] = {
          teks: el ? (el.textContent || '').trim() : '',
          terlihat: terlihat(el),
          potong: el ? el.scrollWidth > el.clientWidth + 1 : true,
          diBar: !!(r && r.left >= sr.left - 1 && r.right <= sr.right + 1 && r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1),
          diLayar: !!(r && r.left >= -1 && r.right <= window.innerWidth + 1),
        };
      }
      const r = sb.getBoundingClientRect();
      return {
        potong, penting,
        scrollWidth: sb.scrollWidth, clientWidth: sb.clientWidth,
        tinggi: r.height,
        dalamLayar: r.left >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1,
      };
    });
    if (status.scrollWidth > status.clientWidth + 1) fail(`status bar overflow horizontal di ${size.nama}: ${status.scrollWidth} > ${status.clientWidth}`);
    if (status.potong.length) fail(`teks status bar terpotong di ${size.nama}: ${JSON.stringify(status.potong.slice(0, 5))}`);
    if (!status.dalamLayar) fail(`status bar keluar layar di ${size.nama}`);
    for (const [id, v] of Object.entries(status.penting)) {
      if (!v.terlihat || !v.teks || v.potong || !v.diBar || !v.diLayar) {
        fail(`nilai penting ${id} tidak terbaca di ${size.nama}: ${JSON.stringify(v)}`);
      }
    }
    if (!/manifold/i.test(status.penting.status.teks)) fail(`status manifold tidak terbaca: ${status.penting.status.teks}`);

    // Cek tidak ada elemen keluar viewport & overflow horizontal halaman.
    const layout = await page.evaluate(() => {
      const terlihat = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
      };
      const keluar = [];
      const selektor = 'button, input, select, .topbar, .workspace, .viewport-panel, .panel, .section, .section-head, .param-row, .param-head, .param-controls, .view-bar, .viewport-toolbar, .mobile-tabs, .viewport-footer, .toast, .viewport-loading-card';
      for (const el of document.querySelectorAll(selektor)) {
        if (!terlihat(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > window.innerWidth + 1) {
          keluar.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 60), left: Math.round(r.left), right: Math.round(r.right) });
        }
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
        keluar,
      };
    });
    if (layout.scrollWidth > layout.clientWidth + 1 || layout.bodyScrollWidth > layout.innerWidth + 1) {
      fail(`overflow horizontal di ${size.nama}: ${JSON.stringify(layout)}`);
    }
    if (layout.keluar.length) fail(`elemen keluar viewport di ${size.nama}: ${JSON.stringify(layout.keluar.slice(0, 5))}`);
    if (consoleErrors.length) fail(`galat konsol di ${size.nama}: ${consoleErrors.join(' | ')}`);

    await page.screenshot({ path: path.join(SCREENS, `ux-${size.nama}.png`), fullPage: true });
    hasil.ukuran.push({
      nama: size.nama, width: size.width, height: size.height,
      labelPx: labels.labels.map((l) => ({ teks: l.teks, lebar: +l.lebarPx.toFixed(1), tinggi: +l.tinggiPx.toFixed(1) })),
      lebarLabel: +lebarLabel.toFixed(1),
      statusTinggi: +status.tinggi.toFixed(1),
      statusPenting: status.penting,
      indikator,
    });
    log(`${size.nama} OK: label ${lebarLabel.toFixed(1)}px, status ${status.tinggi.toFixed(1)}px, indikator "${indikator.teks}"`);
  } finally {
    await context.close().catch(() => {});
  }
}

let server = null, browser = null;
const hasil = { waktu: new Date().toISOString(), ukuran: [] };
try {
  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
  });
  let serr = '';
  server.stderr.on('data', (d) => { serr += d.toString(); });
  server.on('exit', (c) => { if (c !== 0 && c !== null) console.error('server exit', c, serr.slice(0, 500)); });
  const base = await tungguUrl(server.stdout);
  log('server', base);

  browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--ignore-gpu-blocklist',
      '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ],
  });
  for (const size of UKURAN) await ujiUkuran(browser, base, size, hasil);

  // B1 skala dengan viewport: label desktop > tablet > ponsel
  const [d, t, p] = hasil.ukuran;
  if (!(d.lebarLabel > t.lebarLabel + 5 && t.lebarLabel > p.lebarLabel + 2)) {
    fail(`label tidak mengecil mengikuti viewport: desktop=${d.lebarLabel} tablet=${t.lebarLabel} ponsel=${p.lebarLabel}`);
  }
  fs.writeFileSync(path.join(SCREENS, 'hasil-ux-poles.json'), JSON.stringify(hasil, null, 2) + '\n');
  log('SEMUA LULUS; artefak di docs/screens/');
} catch (e) {
  hasil.galat = String(e && e.stack ? e.stack : e);
  try { fs.writeFileSync(path.join(SCREENS, 'hasil-ux-poles.json'), JSON.stringify(hasil, null, 2) + '\n'); } catch (_) { /* abaikan */ }
  console.error('ui-ux-poles: GAGAL:', e);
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
