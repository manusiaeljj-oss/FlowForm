#!/usr/bin/env node
// Uji Playwright Fase 8 Bagian C: chat BYOK streaming SSE + fallback non-stream,
// tombol Berhenti (AbortController), whitelist aksi, JSON aksi terpotong, dan
// API key tidak bocor ke DOM/log. Memakai server provider tiruan lokal (tanpa jaringan nyata).
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCREENS = path.join(ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS, { recursive: true });
const log = (...a) => console.log('ui-chat-stream:', ...a);
const fail = (msg) => { throw new Error(msg); };
const KUNCI = 'sk-rahasia-stream-987';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  console.log('ui-chat-stream: Playwright tidak terpasang; uji dilewati.');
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

const permintaan = [];
const terbuka = new Set();

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
}

function kirimSse(res, potongan) {
  cors(res);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  for (const p of potongan) {
    if (p.jeda) continue;
    res.write(`data: ${typeof p === 'string' ? p : JSON.stringify(p)}\n\n`);
  }
}

function delta(teks) {
  return { choices: [{ delta: { content: teks } }] };
}

const mock = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    cors(res);
    res.writeHead(204);
    res.end();
    return;
  }
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  let raw = '';
  req.on('data', (d) => { raw += d.toString(); });
  req.on('end', () => {
    let body = null;
    try { body = JSON.parse(raw); } catch (_) { body = null; }
    const skenario = pathname.split('/')[1] || '';
    permintaan.push({ skenario, stream: !!(body && body.stream), auth: req.headers.authorization || '', body });
    if (pathname.endsWith('/chat/completions')) {
      if (skenario === 'stream-normal') {
        cors(res);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify(delta('Halo '))}\n\n`);
        setTimeout(() => {
          res.write(`data: ${JSON.stringify(delta('dari '))}\n\n`);
          res.write(`data: ${JSON.stringify(delta('stream SSE.'))}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        }, 60);
        return;
      }
      if (skenario === 'stream-action') {
        const isi = 'Mengganti mode tampilan.\n\n```json\n{"actions":[{"type":"set_mode","value":"artistik"},{"type":"shell","value":"rm -rf /"}]}\n```\n';
        cors(res);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify(delta(isi))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      if (skenario === 'stream-putus') {
        const isi = 'Sebagian jawaban. ```json\n{"actions":[{"type":"set_mode","value":"artistik"}]}\n```\n';
        cors(res);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify(delta(isi))}\n\n`);
        // Tutup koneksi tanpa [DONE]: putus di tengah stream.
        setTimeout(() => res.end(), 50);
        return;
      }
      if (skenario === 'stream-abort') {
        cors(res);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify(delta('Mulai...'))}\n\n`);
        terbuka.add(res);
        const timer = setTimeout(() => { if (!res.writableEnded) res.end(); }, 8000);
        res.on('close', () => { clearTimeout(timer); terbuka.delete(res); });
        return;
      }
      if (skenario === 'fallback-json') {
        cors(res);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'Jawaban non-stream.' } }] }));
        return;
      }
      if (skenario === 'fallback-400') {
        if (body && body.stream) {
          cors(res);
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'stream tidak didukung' } }));
          return;
        }
        cors(res);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'Fallback non-stream berhasil.' } }] }));
        return;
      }
      if (skenario === 'stream-json-potong') {
        const isi = 'Mengubah mode... ```json\n{"actions":[{"type":"set_mode","value":"artistik"}]';
        cors(res);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(`data: ${JSON.stringify(delta(isi))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      if (skenario === 'error-bocor') {
        cors(res);
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `kunci ${KUNCI} tidak valid` } }));
        return;
      }
      cors(res);
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'skenario tidak dikenal' } }));
      return;
    }
    cors(res);
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'path tidak dikenal' } }));
  });
});

async function aturEndpoint(page, port, skenario) {
  const box = page.locator('#chat-config');
  if (await box.evaluate((el) => el.classList.contains('hidden'))) await page.click('#chat-config-toggle');
  await page.fill('#chat-endpoint', `http://127.0.0.1:${port}/${skenario}`);
  await page.fill('#chat-model', 'mock-model');
  await page.fill('#chat-api-key', KUNCI);
  await page.click('#chat-simpan');
  await page.waitForFunction(() => window.__flowform.chat.tersimpan === true);
  if (!(await box.evaluate((el) => el.classList.contains('hidden')))) {
    await page.click('#chat-config-toggle');
  }
}

async function bersihkan(page) {
  await page.click('#chat-bersihkan');
  await page.waitForFunction(() => window.__flowform.chat.pesan.length === 0);
}

async function kirim(page, teks) {
  const sebelum = await page.evaluate(() => window.__flowform.chat.pesan.filter((m) => !m.loading && m.role !== 'user').length);
  await page.fill('#chat-input', teks);
  await page.click('#chat-kirim');
  await page.waitForFunction((n) => {
    const c = window.__flowform.chat;
    const selesai = c.pesan.filter((m) => !m.loading && m.role !== 'user');
    return !c.sibuk && selesai.length > n;
  }, sebelum, { timeout: 30000 });
  return page.evaluate(() => {
    const c = window.__flowform.chat;
    const semua = c.pesan.filter((m) => m.role !== 'user');
    const m = semua[semua.length - 1];
    return {
      role: m.role, isi: m.isi || '', aksi: m.aksi || [],
      badges: Array.from(document.querySelectorAll('#chat-messages .chat-msg:last-child .chat-action-badge')).map((b) => b.textContent),
      tombolLabel: document.getElementById('chat-kirim').getAttribute('aria-label'),
      mode: document.getElementById('status-mode').textContent.trim(),
    };
  });
}

let server = null, browser = null;
const consoleLogs = [];
const consoleErrors = [];
try {
  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const mockPort = mock.address().port;
  log('mock provider', mockPort);

  server = spawn(path.join(ROOT, 'build', 'flowformd'), ['--root', ROOT, '--port', '0'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
  });
  const base = await tungguUrl(server.stdout);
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
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => {
    consoleLogs.push(m.text());
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const b = document.body.dataset;
    return b.sibuk === '0' && b.desain === 'examples/botol.alir' && b.volumeMm3 && b.meshSignature && window.__flowform;
  }, null, { timeout: 300000 });
  await page.click('#tab-chat');
  await page.waitForSelector('#pane-chat:not([hidden])');
  await page.waitForFunction(() => window.__flowform && window.__flowform.chat);

  // 1) Stream SSE normal
  await aturEndpoint(page, mockPort, 'stream-normal');
  const r1 = await kirim(page, 'tes stream normal');
  if (!r1.isi.includes('Halo dari stream SSE.')) fail('stream normal tidak menampilkan teks lengkap: ' + r1.isi);
  if (r1.role !== 'assistant' || r1.aksi.length) fail('stream normal seharusnya assistant tanpa aksi: ' + JSON.stringify(r1));
  const p1 = permintaan.filter((x) => x.skenario === 'stream-normal');
  if (!p1.length || p1[0].stream !== true) fail('permintaan stream normal tidak memakai stream:true');
  if (p1[0].auth !== `Bearer ${KUNCI}`) fail('Authorization header tidak dikirim ke provider');
  log('stream normal OK');

  // 2) Aksi whitelist lewat stream (set_mode ok, shell ditolak)
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'stream-action');
  const r2 = await kirim(page, 'ganti ke artistik');
  if (!r2.isi.includes('Mengganti mode tampilan.')) fail('teks penjelasan aksi hilang: ' + r2.isi);
  if (r2.aksi.length !== 2 || r2.aksi[0].ok !== true || r2.aksi[1].ok !== false) fail('aksi whitelist tidak sesuai: ' + JSON.stringify(r2.aksi));
  if (!/tidak didukung/.test(r2.aksi[1].teks)) fail('aksi shell seharusnya ditolak: ' + r2.aksi[1].teks);
  if (r2.mode !== 'Artistik') fail('set_mode artistik tidak diterapkan: ' + r2.mode);
  if (r2.badges.length !== 2 || !r2.badges.some((b) => /tidak didukung/.test(b))) fail('badge aksi tidak tampil: ' + JSON.stringify(r2.badges));
  await page.click('#mode-switch [data-mode="fisika"]');
  await page.waitForFunction(() => document.getElementById('status-mode').textContent.trim() === 'Fisika');
  log('stream aksi whitelist OK');

  // 3) Putus di tengah stream: teks parsial dipertahankan, aksi TIDAK dijalankan
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'stream-putus');
  const r3 = await kirim(page, 'putus di tengah');
  if (!r3.isi.includes('Sebagian jawaban.')) fail('teks parsial hilang saat putus: ' + r3.isi);
  if (!/Koneksi terputus sebelum jawaban selesai/.test(r3.isi)) fail('catatan putus koneksi tidak ada: ' + r3.isi);
  if (r3.mode !== 'Fisika') fail('aksi dari stream putus tidak boleh dijalankan: ' + r3.mode);
  if (r3.aksi.length !== 0) fail('aksi stream putus seharusnya tidak dieksekusi');
  if (r3.tombolLabel !== 'Kirim pesan') fail('tombol kirim tidak pulih setelah putus: ' + r3.tombolLabel);
  log('stream putus di tengah OK');

  // 4) Abort lewat tombol Berhenti (AbortController)
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'stream-abort');
  await page.fill('#chat-input', 'abort stream');
  await page.click('#chat-kirim');
  await page.waitForFunction(() => {
    const m = document.querySelector('#chat-messages .chat-msg.assistant .chat-msg-body');
    return m && /Mulai\.\.\./.test(m.textContent || '');
  }, null, { timeout: 15000 });
  const labelSaatStream = await page.locator('#chat-kirim').getAttribute('aria-label');
  if (labelSaatStream !== 'Hentikan permintaan') fail('tombol tidak berubah jadi Hentikan permintaan saat streaming: ' + labelSaatStream);
  await page.click('#chat-kirim');
  await page.waitForFunction(() => {
    const c = window.__flowform.chat;
    return !c.sibuk && c.pesan.some((m) => m.role === 'error' && /dibatalkan/i.test(m.isi || ''));
  }, null, { timeout: 15000 });
  const r4 = await page.evaluate(() => {
    const c = window.__flowform.chat;
    const m = c.pesan.filter((x) => x.role !== 'user').pop();
    return {
      isi: m.isi, role: m.role,
      tombolLabel: document.getElementById('chat-kirim').getAttribute('aria-label'),
      sibuk: c.sibuk,
    };
  });
  if (!/dibatalkan/i.test(r4.isi)) fail('pesan abort tidak muncul: ' + r4.isi);
  if (r4.sibuk || r4.tombolLabel !== 'Kirim pesan') fail('status tombol tidak pulih setelah abort: ' + JSON.stringify(r4));
  log('abort streaming OK');

  // 5) Fallback non-stream saat provider mengabaikan stream:true (respons JSON)
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'fallback-json');
  const sebelumJson = permintaan.filter((x) => x.skenario === 'fallback-json').length;
  const r5 = await kirim(page, 'fallback json');
  if (r5.isi !== 'Jawaban non-stream.') fail('fallback JSON gagal: ' + r5.isi);
  const pJson = permintaan.filter((x) => x.skenario === 'fallback-json');
  if (pJson.length !== sebelumJson + 1 || pJson[pJson.length - 1].stream !== true) fail('fallback JSON seharusnya satu permintaan stream:true');
  log('fallback JSON OK');

  // 6) Fallback non-stream saat provider menolak stream (HTTP 400)
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'fallback-400');
  const r6 = await kirim(page, 'fallback 400');
  if (r6.isi !== 'Fallback non-stream berhasil.') fail('fallback 400 gagal: ' + r6.isi);
  const p400 = permintaan.filter((x) => x.skenario === 'fallback-400');
  if (p400.length !== 2 || p400[0].stream !== true || p400[1].stream !== false) {
    fail('fallback 400 seharusnya stream:true lalu stream:false: ' + JSON.stringify(p400.map((x) => x.stream)));
  }
  log('fallback 400 OK');

  // 7) JSON aksi terpotong: tidak dieksekusi, tidak crash
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'stream-json-potong');
  const r7 = await kirim(page, 'json terpotong');
  if (!r7.isi.includes('Mengubah mode...')) fail('teks dengan JSON terpotong hilang: ' + r7.isi);
  if (r7.aksi.length !== 0 || r7.mode !== 'Fisika') fail('JSON aksi terpotong tidak boleh dieksekusi: ' + JSON.stringify(r7));
  if (r7.badges.length !== 0) fail('badge aksi tidak boleh muncul untuk JSON terpotong');
  log('JSON aksi terpotong OK');

  // 8) Pesan galat provider yang memuat kunci harus disamarkan
  await bersihkan(page);
  await aturEndpoint(page, mockPort, 'error-bocor');
  const r8 = await kirim(page, 'galat bocor');
  if (r8.isi.includes(KUNCI)) fail('API key bocor di pesan galat provider');
  if (!r8.isi.includes('[kunci disembunyikan]')) fail('kunci di pesan galat tidak disamarkan: ' + r8.isi);
  log('sanitasi galat provider OK');

  // 9) API key tidak pernah muncul di DOM atau log konsol
  const bocor = await page.evaluate((kunci) => {
    const teks = document.body.innerText || '';
    const html = document.documentElement.outerHTML || '';
    const judul = Array.from(document.querySelectorAll('[title]')).map((e) => e.getAttribute('title') || '').join('\n');
    return { diTeks: teks.includes(kunci), diHtml: html.includes(kunci), diTitle: judul.includes(kunci) };
  }, KUNCI);
  if (bocor.diTeks || bocor.diHtml || bocor.diTitle) fail('API key muncul di DOM: ' + JSON.stringify(bocor));
  if (consoleLogs.some((x) => x.includes(KUNCI))) fail('API key muncul di log konsol');
  const galatJaringan = consoleErrors.filter((x) => !/net::ERR|Failed to load resource/i.test(x));
  if (galatJaringan.length) fail('galat konsol: ' + galatJaringan.join(' | '));
  log('API key tidak bocor di DOM/log OK');

  await page.screenshot({ path: path.join(SCREENS, 'chat-streaming.png'), fullPage: true });
  await context.close();
  log('SEMUA LULUS: chat streaming SSE, fallback, abort, whitelist, sanitasi kunci');
} catch (e) {
  console.error('ui-chat-stream: GAGAL:', e && e.stack ? e.stack : e);
  process.exitCode = 1;
} finally {
  for (const res of terbuka) { try { res.destroy(); } catch (_) { /* abaikan */ } }
  if (browser) await browser.close().catch(() => {});
  if (server && server.exitCode === null) {
    const selesai = new Promise((r) => server.once('exit', r));
    server.kill('SIGTERM');
    await Promise.race([selesai, new Promise((r) => setTimeout(r, 1500))]);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  try { mock.close(); } catch (_) { /* abaikan */ }
}
