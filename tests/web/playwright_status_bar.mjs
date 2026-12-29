#!/usr/bin/env node
// Uji Playwright Fase 9 Bagian B (status-bar-jujur):
// - tiap segmen status bar tidak terpotong / tidak memakai ellipsis aktif
//   (scrollWidth <= clientWidth per elemen) pada 1280x800, 900x1200, 390x800;
// - nilai penting (manifold, tris, volume, bahan, mode) terbaca + tooltip;
// - label dimensi tidak terpotong, tidak menutupi model;
// - tombol utama tidak terpotong dan tidak menutupi model.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS, { recursive: true });
const log = (...a) => console.log('ui-status-bar:', ...a);
const fail = (msg) => { throw new Error(msg); };

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-status-bar: Playwright tidak terpasang; uji dilewati.');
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
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const b = document.body.dataset;
      return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature &&
        document.getElementById('build-info') && document.getElementById('build-info').dataset.rebuildMs;
    }, null, { timeout: 300000 });

    const status = await page.evaluate(() => {
      const sb = document.querySelector('.statusbar');
      const terlihat = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
      };
      const keluar = [];
      const potong = [];
      const ellipsisAktif = [];
      const rBar = sb.getBoundingClientRect();
      const semua = [sb, ...sb.querySelectorAll('*')];
      for (const el of semua) {
        if (!terlihat(el)) continue;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const nama = el.id || `${el.tagName}.${String(el.className || '').slice(0, 40)}`;
        if (r.left < rBar.left - 1 || r.right > rBar.right + 1 || r.left < -1 || r.right > window.innerWidth + 1 ||
            r.top < rBar.top - 1 || r.bottom > rBar.bottom + 1) {
          keluar.push({ nama, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) });
        }
        if (el.scrollWidth > el.clientWidth + 1) {
          potong.push({ nama, sw: el.scrollWidth, cw: el.clientWidth, teks: (el.textContent || '').trim().slice(0, 50) });
        }
        if (s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
          ellipsisAktif.push({ nama, sw: el.scrollWidth, cw: el.clientWidth });
        }
      }
      const penting = {};
      for (const id of ['status', 'status-tris', 'volume', 'status-bahan', 'status-mode']) {
        const el = document.getElementById(id);
        const r = el ? el.getBoundingClientRect() : null;
        penting[id] = {
          teks: el ? (el.textContent || '').trim() : '',
          title: el ? (el.getAttribute('title') || '') : '',
          terlihat: terlihat(el),
          potong: el ? el.scrollWidth > el.clientWidth + 1 : true,
          diBar: !!(r && r.left >= rBar.left - 1 && r.right <= rBar.right + 1 && r.top >= rBar.top - 1 && r.bottom <= rBar.bottom + 1),
          diLayar: !!(r && r.left >= -1 && r.right <= window.innerWidth + 1),
        };
      }
      const titleLain = {};
      for (const id of ['hud-thickness', 'build-info', 'hud-dimensi']) {
        const el = document.getElementById(id);
        titleLain[id] = el ? (el.getAttribute('title') || '') : '';
      }
      const warn = sb.querySelector('.status-warning');
      const warnSpan = warn ? warn.querySelector('span') : null;
      return {
        keluar, potong, ellipsisAktif, penting, titleLain,
        scrollWidth: sb.scrollWidth, clientWidth: sb.clientWidth,
        tinggi: rBar.height,
        dalamLayar: rBar.left >= -1 && rBar.right <= window.innerWidth + 1 && rBar.bottom <= window.innerHeight + 1,
        peringatan: {
          terlihat: !!(warn && terlihat(warn)),
          teks: warnSpan ? (warnSpan.textContent || '').trim() : '',
          title: warnSpan ? (warnSpan.getAttribute('title') || '') : '',
          potong: warnSpan ? warnSpan.scrollWidth > warnSpan.clientWidth + 1 : false,
        },
      };
    });
    if (status.scrollWidth > status.clientWidth + 1) fail(`status bar overflow horizontal di ${size.nama}: ${status.scrollWidth} > ${status.clientWidth}`);
    if (status.keluar.length) fail(`elemen status bar keluar batas di ${size.nama}: ${JSON.stringify(status.keluar.slice(0, 5))}`);
    if (status.potong.length) fail(`teks status bar terpotong di ${size.nama}: ${JSON.stringify(status.potong.slice(0, 5))}`);
    if (status.ellipsisAktif.length) fail(`ellipsis aktif di status bar ${size.nama}: ${JSON.stringify(status.ellipsisAktif.slice(0, 5))}`);
    if (!status.dalamLayar) fail(`status bar keluar layar di ${size.nama}`);
    for (const [id, v] of Object.entries(status.penting)) {
      if (!v.terlihat || !v.teks || v.potong || !v.diBar || !v.diLayar) {
        fail(`nilai penting ${id} tidak terbaca di ${size.nama}: ${JSON.stringify(v)}`);
      }
    }
    if (!/manifold/i.test(status.penting.status.teks)) fail(`status manifold tidak terbaca: ${status.penting.status.teks}`);
    for (const [id, v] of Object.entries(status.titleLain)) {
      if (id !== 'hud-dimensi' && !v) fail(`tooltip ${id} kosong di ${size.nama}`);
    }
    if (!status.peringatan.terlihat || !/Pratinjau kasar/.test(status.peringatan.teks)) {
      fail(`peringatan pratinjau kasar tidak tampil di ${size.nama}: ${JSON.stringify(status.peringatan)}`);
    }
    if (!/W_FITUR_HALUS/.test(status.peringatan.title)) fail(`tooltip peringatan tidak memuat kode lengkap di ${size.nama}: ${status.peringatan.title}`);
    if (status.peringatan.potong) fail(`teks peringatan terpotong di ${size.nama}`);

    const labelDanTombol = await page.evaluate(() => {
      const terlihat = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
      };
      window.__flowform.perbaruiLabelDimensi();
      const vp = document.getElementById('viewport').getBoundingClientRect();
      const model = window.__flowform.infoModelLayar();
      const labels = window.__flowform.infoLabelDimensi();
      const masalahLabel = [];
      const batas = window.innerWidth >= 1200 ? 110 : (window.innerWidth >= 850 ? 85 : 70);
      for (const l of labels) {
        if (!/^[PLT] /.test(l.teks || '')) masalahLabel.push({ alasan: 'teks label', l });
        if (l.lebarPx > batas) masalahLabel.push({ alasan: 'terlalu besar', teks: l.teks, lebar: l.lebarPx });
        if (l.kiri < vp.left - 2 || l.kanan > vp.right + 2 || l.atas < vp.top - 2 || l.bawah > vp.bottom + 2) {
          masalahLabel.push({ alasan: 'keluar viewport', teks: l.teks });
        }
        if (model) {
          const a = l.lebarPx * l.tinggiPx;
          const tumpang = (() => {
            const w = Math.min(l.kanan, model.kanan) - Math.max(l.kiri, model.kiri);
            const h = Math.min(l.bawah, model.bawah) - Math.max(l.atas, model.atas);
            return w > 0 && h > 0 ? w * h : 0;
          })();
          if (tumpang > a * 0.02) masalahLabel.push({ alasan: 'menutupi model', teks: l.teks, persen: Math.round(tumpang / a * 100) });
        }
      }
      for (let i = 0; i < labels.length; i++) {
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i], b = labels[j];
          const w = Math.min(a.kanan, b.kanan) - Math.max(a.kiri, b.kiri);
          const h = Math.min(a.bawah, b.bawah) - Math.max(a.atas, b.atas);
          if (w > 1 && h > 1) {
            const kecil = Math.min(a.lebarPx * a.tinggiPx, b.lebarPx * b.tinggiPx);
            if (w * h > kecil * 0.1) masalahLabel.push({ alasan: 'label tumpang tindih', a: a.teks, b: b.teks });
          }
        }
      }
      const tombol = [];
      const masalahTombol = [];
      const sel = '#btn-generate, #btn-export, #reset-semua, .view-btn, .mode-btn, .mobile-tab, .doc-tab, .btn-small';
      for (const el of document.querySelectorAll(sel)) {
        if (!terlihat(el)) continue;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        const teks = (el.innerText || '').trim();
        const nama = el.id || `${el.tagName}.${String(el.className || '').slice(0, 32)}`;
        const info = {
          nama, teks,
          sw: el.scrollWidth, cw: el.clientWidth,
          textOverflow: s.textOverflow,
        };
        tombol.push(info);
        if (r.left < -1 || r.right > window.innerWidth + 1 || r.top < -1 || r.bottom > window.innerHeight + 1) {
          masalahTombol.push({ ...info, alasan: 'keluar viewport' });
        }
        if (teks && el.scrollWidth > el.clientWidth + 1) masalahTombol.push({ ...info, alasan: 'teks terpotong' });
        if (teks && s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) masalahTombol.push({ ...info, alasan: 'ellipsis aktif' });
        for (const d of el.querySelectorAll('*')) {
          if (!terlihat(d)) continue;
          const dt = (d.textContent || '').trim();
          if (dt && d.children.length === 0 && d.scrollWidth > d.clientWidth + 1) {
            masalahTombol.push({ nama, alasan: 'teks anak terpotong', teks: dt.slice(0, 40), sw: d.scrollWidth, cw: d.clientWidth });
          }
        }
        if (model) {
          const w = Math.min(r.right, model.kanan) - Math.max(r.left, model.kiri);
          const h = Math.min(r.bottom, model.bawah) - Math.max(r.top, model.atas);
          const tumpang = w > 0 && h > 0 ? w * h : 0;
          if (tumpang > r.width * r.height * 0.05) {
            masalahTombol.push({ ...info, alasan: 'menutupi model', persen: Math.round(tumpang / (r.width * r.height) * 100) });
          }
        }
      }
      return { labels, masalahLabel, tombol, masalahTombol };
    });
    if (labelDanTombol.labels.length !== 3) fail(`jumlah label dimensi ${labelDanTombol.labels.length} != 3 di ${size.nama}`);
    if (labelDanTombol.masalahLabel.length) fail(`masalah label dimensi di ${size.nama}: ${JSON.stringify(labelDanTombol.masalahLabel.slice(0, 4))}`);
    if (labelDanTombol.masalahTombol.length) fail(`masalah tombol utama di ${size.nama}: ${JSON.stringify(labelDanTombol.masalahTombol.slice(0, 4))}`);
    if (consoleErrors.length) fail(`galat konsol di ${size.nama}: ${consoleErrors.join(' | ')}`);

    await page.screenshot({ path: path.join(SCREENS, `statusbar-${size.nama}.png`), fullPage: true });
    hasil.ukuran.push({
      nama: size.nama, width: size.width, height: size.height,
      statusTinggi: +status.tinggi.toFixed(1),
      statusPenting: status.penting,
      peringatan: status.peringatan,
      labelPx: labelDanTombol.labels.map((l) => ({ teks: l.teks, lebar: +l.lebarPx.toFixed(1), tinggi: +l.tinggiPx.toFixed(1) })),
      tombolDiperiksa: labelDanTombol.tombol.length,
    });
    log(`${size.nama} OK: status ${status.tinggi.toFixed(1)}px, ${status.penting.status.teks}, peringatan "${status.peringatan.teks}", ${labelDanTombol.tombol.length} tombol`);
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
  fs.writeFileSync(path.join(SCREENS, 'hasil-status-bar.json'), JSON.stringify(hasil, null, 2) + '\n');
  log('SEMUA LULUS; artefak di docs/screens/');
} catch (e) {
  hasil.galat = String(e && e.stack ? e.stack : e);
  try { fs.writeFileSync(path.join(SCREENS, 'hasil-status-bar.json'), JSON.stringify(hasil, null, 2) + '\n'); } catch (_) { /* abaikan */ }
  console.error('ui-status-bar: GAGAL:', e);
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
