// Flowform UI Fase 2 — vanilla JS + three.js lokal (MIT).
// Tanpa logika domain: seluruh mesh & metrik berasal dari /api/bangun (CLI inti Alir).
import * as THREE from './vendor/three.module.min.js';
import {
  parseSTL,
  bangunGridTumbukan,
  buatTumbukan,
  acakPartikel as acakPartikelInti,
  langkahPartikel,
} from './sim-inti.js';

const $ = (id) => document.getElementById(id);

const app = {
  desain: null,
  daftarDesain: [],
  params: [],
  sumber: '',
  mtime: 0,
  ukuran: 0,
  hash: '',
  agen: { pasangTarget: null, diubah: null, parameterBerubah: [], timerStatus: null, timerAktivitas: null },
  lastRebuildMs: 0,
  sibuk: false,
  antre: null,
  timer: null,
  dragging: false,
  meshSig: '',
  lastJson: null,
  fitDesain: null,
  autoRotate: false,
  wireframe: false,
  wireframeDiingat: false,
  edges: false,
  awal: {},
  peringatanServer: '',
  peringatanVoxel: '',
  waktuBangunTerakhir: null,
  mode: 'fisika',
  materials: [],
};

const LAYOUT_KEY = 'flowform.layout.v1';
const AWAL_KEY = 'flowform.awal.v1';
const MODE_KEY = 'flowform.mode.v1';
const PLUGIN_KEY = 'flowform.plugins.v1';
const layout = { leftW: 246, rightW: 304, leftCollapsed: false, rightCollapsed: false };

// ---------- util ----------
function pastikanOk(j) {
  if (j && j.ok === true) return j;
  const g = (j && j.galat) || {};
  const err = new Error(g.pesan || 'Terjadi galat tidak dikenal');
  err.kode = g.kode || 'E_GALAT';
  err.pesan = g.pesan || err.message;
  err.saran = g.saran || '';
  throw err;
}

async function ambilJson(url, opsi) {
  let r;
  try {
    r = await fetch(url, Object.assign({ cache: 'no-store' }, opsi || {}));
  } catch (e) {
    const err = new Error('Tidak dapat menghubungi server lokal');
    err.kode = 'E_JARINGAN';
    err.pesan = String(e && e.message ? e.message : e);
    err.saran = 'Pastikan flowformd masih berjalan.';
    throw err;
  }
  let j;
  try {
    j = await r.json();
  } catch (e) {
    const err = new Error(`Respons bukan JSON (HTTP ${r.status})`);
    err.kode = 'E_HTTP';
    err.pesan = err.message;
    err.saran = 'Periksa log server lokal.';
    throw err;
  }
  return j;
}

function tokenServer() {
  const m = document.querySelector('meta[name="flowform-token"]');
  return m ? String(m.getAttribute('content') || '') : '';
}

const apiGet = (url) => ambilJson(url);
const apiPost = (url, body) => ambilJson(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Flowform-Token': tokenServer() },
  body: JSON.stringify(body),
});

function angkaFormat(v, digit = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('id-ID', { minimumFractionDigits: digit, maximumFractionDigits: digit });
}

function teksNilai(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return String(Number(n.toFixed(4)));
}

function namaBerkas(p) {
  if (!p) return '—';
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(i + 1) : p;
}

function formatDurasi(ms) {
  if (!Number.isFinite(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} dtk`;
  return `${Math.round(ms)} ms`;
}

function buatIkon(nama) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${nama}`);
  svg.appendChild(use);
  return svg;
}

// ---------- penyimpanan lokal & tata letak panel ----------
function bacaPenyimpanan(kunci) {
  try {
    const mentah = window.localStorage.getItem(kunci);
    return mentah ? JSON.parse(mentah) : null;
  } catch (_) {
    return null;
  }
}
function tulisPenyimpanan(kunci, nilai) {
  try {
    window.localStorage.setItem(kunci, JSON.stringify(nilai));
  } catch (_) { /* localStorage tidak tersedia/diblokir */ }
}
function bacaPenyimpananSesi(kunci) {
  try {
    const mentah = window.sessionStorage.getItem(kunci);
    return mentah ? JSON.parse(mentah) : null;
  } catch (_) {
    return null;
  }
}
function tulisPenyimpananSesi(kunci, nilai) {
  try {
    window.sessionStorage.setItem(kunci, JSON.stringify(nilai));
  } catch (_) { /* sessionStorage tidak tersedia/diblokir */ }
}
function hapusPenyimpananSesi(kunci) {
  try { window.sessionStorage.removeItem(kunci); } catch (_) { /* abaikan */ }
}
function jepit(nilai, min, maks) {
  return Math.min(maks, Math.max(min, Number(nilai)));
}
function terapkanTataLetak() {
  const ws = document.querySelector('.workspace');
  if (!ws) return;
  ws.style.setProperty('--left-w', `${layout.leftW}px`);
  ws.style.setProperty('--right-w', `${layout.rightW}px`);
  ws.classList.toggle('left-collapsed', layout.leftCollapsed);
  ws.classList.toggle('right-collapsed', layout.rightCollapsed);
  const tl = $('toggle-left');
  const tr = $('toggle-right');
  if (tl) {
    tl.setAttribute('aria-expanded', String(!layout.leftCollapsed));
    tl.setAttribute('aria-label', layout.leftCollapsed ? 'Tampilkan sidebar kiri' : 'Lipat sidebar kiri');
    tl.title = layout.leftCollapsed ? 'Tampilkan sidebar kiri ([)' : 'Lipat sidebar kiri ([)';
  }
  if (tr) {
    tr.setAttribute('aria-expanded', String(!layout.rightCollapsed));
    tr.setAttribute('aria-label', layout.rightCollapsed ? 'Tampilkan inspector kanan' : 'Lipat inspector kanan');
    tr.title = layout.rightCollapsed ? 'Tampilkan inspector kanan (])' : 'Lipat inspector kanan (])';
  }
  const rl = $('resizer-left');
  const rr = $('resizer-right');
  if (rl) rl.setAttribute('aria-valuenow', String(layout.leftW));
  if (rr) rr.setAttribute('aria-valuenow', String(layout.rightW));
}
function simpanTataLetak() {
  tulisPenyimpanan(LAYOUT_KEY, layout);
}
function togglePanel(sisi) {
  if (sisi === 'kiri') layout.leftCollapsed = !layout.leftCollapsed;
  else layout.rightCollapsed = !layout.rightCollapsed;
  terapkanTataLetak();
  simpanTataLetak();
}
function pasangResizer(id, sisi, prop, min, maks) {
  const el = $(id);
  if (!el) return;
  let mulaiX = 0;
  let mulaiW = 0;
  let aktif = false;
  el.addEventListener('pointerdown', (e) => {
    if (window.matchMedia('(max-width: 1099px)').matches) return;
    if (sisi === 'kiri' && layout.leftCollapsed) togglePanel('kiri');
    if (sisi === 'kanan' && layout.rightCollapsed) togglePanel('kanan');
    aktif = true;
    mulaiX = e.clientX;
    mulaiW = layout[prop];
    el.classList.add('dragging');
    document.body.classList.add('resizing');
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!aktif) return;
    const dx = e.clientX - mulaiX;
    const baru = sisi === 'kiri' ? mulaiW + dx : mulaiW - dx;
    layout[prop] = Math.round(jepit(baru, min, maks));
    terapkanTataLetak();
  });
  const lepas = (e) => {
    if (!aktif) return;
    aktif = false;
    el.classList.remove('dragging');
    document.body.classList.remove('resizing');
    try { el.releasePointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    simpanTataLetak();
  };
  el.addEventListener('pointerup', lepas);
  el.addEventListener('pointercancel', lepas);
  el.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const langkah = e.shiftKey ? 32 : 16;
    let v = layout[prop];
    if (e.key === 'ArrowLeft') v += sisi === 'kiri' ? -langkah : langkah;
    else if (e.key === 'ArrowRight') v += sisi === 'kiri' ? langkah : -langkah;
    else if (e.key === 'Home') v = min;
    else v = maks;
    if ((sisi === 'kiri' && layout.leftCollapsed) || (sisi === 'kanan' && layout.rightCollapsed)) togglePanel(sisi);
    layout[prop] = Math.round(jepit(v, min, maks));
    terapkanTataLetak();
    simpanTataLetak();
  });
}
function pasangTataLetak() {
  layout.leftW = 230;
  layout.rightW = 260;
  const simpanan = bacaPenyimpanan(LAYOUT_KEY) || {};
  if (Number.isFinite(simpanan.leftW)) layout.leftW = Math.round(jepit(simpanan.leftW, 180, 360));
  if (Number.isFinite(simpanan.rightW)) layout.rightW = Math.round(jepit(simpanan.rightW, 220, 420));
  layout.leftCollapsed = !!simpanan.leftCollapsed;
  layout.rightCollapsed = !!simpanan.rightCollapsed;
  terapkanTataLetak();
  const tl = $('toggle-left');
  const tr = $('toggle-right');
  if (tl) tl.addEventListener('click', () => togglePanel('kiri'));
  if (tr) tr.addEventListener('click', () => togglePanel('kanan'));
  pasangResizer('resizer-left', 'kiri', 'leftW', 180, 360);
  pasangResizer('resizer-right', 'kanan', 'rightW', 220, 420);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
    if (e.key === '[') { e.preventDefault(); togglePanel('kiri'); }
    else if (e.key === ']') { e.preventDefault(); togglePanel('kanan'); }
  });
}

// ---------- status / galat ----------
function showBusy(on, text, judul) {
  const info = $('build-info');
  document.body.dataset.sibuk = on ? '1' : '0';
  const overlay = $('viewport-loading');
  const judulTeks = String(judul || '');
  const deskTeks = String(text || '');
  if (overlay) {
    const t = $('viewport-loading-title');
    const sub = $('viewport-loading-sub');
    if (on) {
      const res = Number($('resolusi') && $('resolusi').value) || 64;
      const membangunMesh = !judulTeks || /memuat|membangun|generate|reset|graf|ulang|menerapkan/i.test(`${judulTeks} ${deskTeks}`);
      if (t) t.textContent = membangunMesh ? `Membangun mesh ${res}³…` : (deskTeks || `${judulTeks || 'Memproses'}…`);
      if (sub) sub.textContent = membangunMesh
        ? (deskTeks || judulTeks || 'Menyiapkan geometri, normal, dan metrik')
        : (judulTeks || 'Menyiapkan berkas');
      overlay.hidden = false;
      document.body.dataset.membangun = '1';
    } else {
      overlay.hidden = true;
      document.body.dataset.membangun = '0';
    }
  }
  if (!info) return;
  if (on) {
    if (!info.classList.contains('is-loading')) info.dataset.sebelumSibuk = info.textContent || '';
    info.classList.add('is-loading');
    info.textContent = text || (judul ? `${judul}…` : 'Membangun mesh…');
    info.title = text || judul || 'Membangun mesh…';
  } else {
    info.classList.remove('is-loading');
    if (!info.textContent || info.textContent.includes('Membangun') || info.textContent.includes('Memuat') || info.textContent.includes('Membaca')) {
      info.textContent = info.dataset.sebelumSibuk || 'Siap';
    }
  }
}
function durasiMs(nama, cadangan) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(nama).trim();
    if (v.endsWith('ms')) return parseFloat(v);
    if (v.endsWith('s')) return parseFloat(v) * 1000;
  } catch (_) { /* abaikan */ }
  return cadangan;
}
function tutupToast(toast) {
  if (!toast || toast.classList.contains('is-closing')) return;
  toast.classList.add('is-closing');
  toast.classList.remove('is-open');
  setTimeout(() => toast.remove(), durasiMs('--toast-close', 250));
}
function showToast({ kode, pesan, saran, jenis = 'error', durasi = 9000 }) {
  const stack = $('toast-stack');
  if (!stack) return;
  const toast = document.createElement('div');
  toast.className = 'toast t-toast' + (jenis === 'warn' ? ' toast-warn' : '');
  toast.setAttribute('role', 'alert');
  toast.appendChild(buatIkon(jenis === 'warn' ? 'i-warn' : 'i-warn'));
  const isi = document.createElement('div');
  isi.className = 'toast-isi';
  const k = document.createElement('strong');
  k.className = 'toast-kode';
  k.textContent = kode || 'E_GALAT';
  const p = document.createElement('span');
  p.className = 'toast-pesan';
  p.textContent = pesan || 'Terjadi galat tidak dikenal.';
  isi.append(k, p);
  if (saran) {
    const sg = document.createElement('small');
    sg.className = 'toast-saran';
    sg.textContent = 'Saran: ' + saran;
    isi.appendChild(sg);
  }
  const tutupBtn = document.createElement('button');
  tutupBtn.type = 'button';
  tutupBtn.className = 'toast-tutup';
  tutupBtn.setAttribute('aria-label', 'Tutup notifikasi');
  tutupBtn.title = 'Tutup notifikasi';
  tutupBtn.appendChild(buatIkon('i-x'));
  toast.append(isi, tutupBtn);
  stack.appendChild(toast);
  while (stack.children.length > 4) stack.firstElementChild.remove();
  requestAnimationFrame(() => {
    void toast.offsetWidth;
    toast.classList.add('is-open');
  });
  let pewaktu = setTimeout(() => tutupToast(toast), durasi);
  tutupBtn.addEventListener('click', () => { clearTimeout(pewaktu); tutupToast(toast); });
}
function showError(err) {
  showToast({
    kode: err && err.kode ? err.kode : 'E_GALAT',
    pesan: err && err.pesan ? err.pesan : String(err),
    saran: err && err.saran ? err.saran : '',
    jenis: 'error',
  });
}
function clearError() {
  const stack = $('toast-stack');
  if (stack) stack.querySelectorAll('.toast').forEach((t) => t.remove());
}
function renderPeringatanHud() {
  const el = $('hud-peringatan');
  if (!el) return;
  const baris = [app.peringatanServer, app.peringatanVoxel].filter((x) => x && x.trim());
  el.innerHTML = '';
  if (!baris.length) {
    el.classList.add('hidden');
    el.removeAttribute('title');
    return;
  }
  el.title = baris.join(' · ');
  for (const teks of baris) {
    const span = document.createElement('span');
    let ringkas = teks;
    if (/W_PEGANGAN_TIPIS/.test(teks)) ringkas = 'Pegangan tipis';
    else if (/W_FITUR_HALUS/.test(teks)) ringkas = 'Pratinjau kasar';
    else if (/2× voxel/.test(teks)) ringkas = 'Tebal < 2× voxel';
    else if (/dinding tipis/i.test(teks)) ringkas = 'Dinding tipis';
    else if (ringkas.length > 30) ringkas = `${ringkas.slice(0, 28)}…`;
    span.textContent = ringkas;
    span.title = teks;
    el.appendChild(span);
  }
  el.classList.remove('hidden');
}
function showWarning(text) {
  app.peringatanServer = text || '';
  renderPeringatanHud();
}

// ---------- three.js viewport ----------
let renderer = null, scene = null, camera = null, meshObj = null, edgeObj = null;
let gridObj = null, shadowPlane = null, rulerGroup = null, dimGroup = null, keyLight = null, rimLight = null, fillLight = null;
let orbit = { target: new THREE.Vector3(0, 0, 0), radius: 140, radiusTarget: 140, theta: 0.78, phi: 1.13, velTheta: 0, velPhi: 0 };
let drag = null;
let pointers = new Map();
let pinch = null;
let tween = null;
let meshInfo = null;
const gizmoEls = {};

const WARNA = {
  gridMayor: 0x353942,
  gridMinor: 0x24272E,
  latar: 0x16171A,
  material: 0xDCE8F2,
};

// Material CAD per bahan (default PET: biru-es halus, licin, berdimensi)
const MATERIAL_3D = {
  PET: { color: 0xDCE8F2, roughness: 0.22, metalness: 0.05, clearcoat: 0.80, clearcoatRoughness: 0.12, envMapIntensity: 1.0 },
  ABS: { color: 0xD8D6D0, roughness: 0.36, metalness: 0.04, clearcoat: 0.35, clearcoatRoughness: 0.28, envMapIntensity: 0.8 },
  PLA: { color: 0xA8C7A8, roughness: 0.34, metalness: 0.03, clearcoat: 0.40, clearcoatRoughness: 0.25, envMapIntensity: 0.8 },
  PETG: { color: 0xA8C8CC, roughness: 0.28, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.9 },
  aluminium: { color: 0xD6D9DE, roughness: 0.24, metalness: 0.85, clearcoat: 0.25, clearcoatRoughness: 0.2, envMapIntensity: 1.0 },
  baja: { color: 0x9AA0A8, roughness: 0.30, metalness: 0.90, clearcoat: 0.20, clearcoatRoughness: 0.22, envMapIntensity: 1.0 },
  titanium: { color: 0xB8BCC4, roughness: 0.27, metalness: 0.85, clearcoat: 0.25, clearcoatRoughness: 0.2, envMapIntensity: 1.0 },
  air: { color: 0x8FB4D8, roughness: 0.10, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.0 },
  kaca: { color: 0xC9DDE8, roughness: 0.08, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.0 },
};

// Clay matte netral untuk mode Artistik (menggantikan material pelangi/iridesen).
const CLAY_3D = { color: 0x9CA3AF, roughness: 0.86, metalness: 0.0, clearcoat: 0.05, clearcoatRoughness: 0.85, envMapIntensity: 0.4 };

// Mode Fisika = PBR jujur sesuai bahan; Artistik = clay matte netral + gaya pusaran.
function terapkanSpecMaterial(mat, namaBahan) {
  if (!mat) return;
  const spec = MATERIAL_3D[namaBahan] || MATERIAL_3D.PET;
  if (app.mode === 'artistik') {
    mat.color.setHex(CLAY_3D.color);
    mat.roughness = CLAY_3D.roughness;
    mat.metalness = CLAY_3D.metalness;
    mat.clearcoat = CLAY_3D.clearcoat;
    mat.clearcoatRoughness = CLAY_3D.clearcoatRoughness;
    mat.envMapIntensity = CLAY_3D.envMapIntensity;
    if ('iridescence' in mat) mat.iridescence = 0;
    if ('sheen' in mat) mat.sheen = 0;
    if (mat.emissive && mat.emissive.setHex) {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 1;
    }
  } else {
    mat.color.setHex(spec.color);
    mat.roughness = spec.roughness;
    mat.metalness = spec.metalness;
    mat.clearcoat = spec.clearcoat;
    mat.clearcoatRoughness = spec.clearcoatRoughness;
    mat.envMapIntensity = spec.envMapIntensity;
    if ('iridescence' in mat) mat.iridescence = 0;
    if ('sheen' in mat) mat.sheen = 0;
    if (mat.emissive && mat.emissive.setHex) {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 1;
    }
  }
  mat.needsUpdate = true;
}
function terapkanPencahayaanMode() {
  const art = app.mode === 'artistik';
  if (keyLight) {
    keyLight.color.setHex(0xFFFFFF);
    keyLight.intensity = art ? 2.05 : 2.2;
  }
  if (fillLight) {
    fillLight.color.setHex(0xDCE4F0);
    fillLight.intensity = art ? 0.35 : 0.55;
  }
  if (rimLight) {
    rimLight.color.setHex(0xFFFFFF);
    rimLight.intensity = art ? 1.9 : 1.5;
  }
  if (scene && 'environmentIntensity' in scene) scene.environmentIntensity = art ? 0.45 : 0.9;
}

// Simulasi partikel VFX (real-time, tumbukan permukaan mesh via spatial hash).
const SIM_STANDAR = {
  id: 'standar',
  nama: 'Partikel Standar',
  deskripsi: 'Partikel real-time: gravitasi, attractor, tumbukan permukaan mesh (segitiga), lantai, dan busur listrik.',
  defaults: { gravity: -1.1, attractor: 1.8, count: 500 },
  params: [],
  arcs: false,
  warna: [[1.0, 0.68, 0.32], [0.49, 0.77, 1.0], [0.96, 0.96, 0.98]],
};
const SIM = {
  aktif: false,
  tampil: false,
  points: null,
  arcsLine: null,
  positions: null,
  velocities: null,
  colors: null,
  count: 500,
  gravity: -1.1,
  attractor: 1.8,
  bbox: null,
  center: [0, 0, 0],
  floorY: 0,
  maxDim: 1,
  mesh: null,
  grid: null,
  tumbukan: null,
  radius: 1,
  stamp: null,
  stampVal: 1,
  modeId: 'standar',
  params: {},
  waktu: 0,
  gayaTotal: 0,
  rekaman: null,
  lastBlobUrl: null,
  arcFrame: -1,
};

// Registry plugin komunitas (dimuat dari ./data.json → registry, modul ES lokal).
const PLUGIN = {
  registry: null,
  aktif: {},
  modul: {},
  efek: [],
  simulasi: [],
  referensi: [],
  galat: {},
  memuat: {},
};

// Registry modul Alir murni dari GET /api/modul (ADR 0005).
const MODUL_MURNI = { data: null, galat: '' };

// Filter panel Community plugins gaya Obsidian.
const KOMUNITAS = { cari: '', filter: 'semua', pilSiap: false };

// BYOK / Asisten AI: konfigurasi provider disimpan lokal di peramban.
const BYOK_KEY = 'flowform.byok.v1';
const CHAT = {
  endpoint: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: '',
  konteks: true,
  simpanPermanen: false,
  tersimpan: false,
  pesan: [],
  sibuk: false,
  abort: null,
};

// Data unsur periodik (118 unsur, PubChem / NIH, domain publik).
const UNSUR = { data: [], meta: null, peta: new Map(), terpilih: null, siap: false };

const KELAS_UNSUR = {
  'alkali metal': 'alkali',
  'alkaline earth metal': 'alkaline',
  'transition metal': 'transition',
  'post-transition metal': 'post',
  'metalloid': 'metalloid',
  'nonmetal': 'nonmetal',
  'halogen': 'halogen',
  'noble gas': 'noble',
  'lanthanide': 'lanthanide',
  'actinide': 'actinide',
};

function langkahPenggaris(panjang) {
  const kandidat = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  const target = Math.max(0.5, panjang / 8);
  for (const k of kandidat) if (k >= target) return k;
  return kandidat[kandidat.length - 1];
}

function bulatkanPersegi(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function buatSpriteTeks(teks) {
  const kanvas = document.createElement('canvas');
  const W = 512, H = 132;
  kanvas.width = W;
  kanvas.height = H;
  const ctx = kanvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.font = '600 60px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lebar = Math.min(W - 24, ctx.measureText(teks).width + 56);
  const x0 = (W - lebar) / 2;
  bulatkanPersegi(ctx, x0, 10, lebar, 112, 2);
  // Gelap semi-transparan #16181D alpha 180/255, garis tepi tipis #2D3139.
  ctx.fillStyle = 'rgba(22, 24, 29, 0.706)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2D3139';
  ctx.stroke();
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText(teks, W / 2, H / 2 + 2);
  const tex = new THREE.CanvasTexture(kanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.renderOrder = 30;
  sp.userData.aspect = W / H;
  sp.userData.teks = teks;
  return sp;
}

function disposeObjek(obj) {
  if (!obj) return;
  if (obj.parent) obj.parent.remove(obj);
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}

function buatKanvasPenggaris(panjang, langkah) {
  const W = 1024, H = 92;
  const kanvas = document.createElement('canvas');
  kanvas.width = W;
  kanvas.height = H;
  const ctx = kanvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const x0 = 30, x1 = W - 30;
  const yGaris = H - 34;
  ctx.strokeStyle = 'rgba(163, 168, 176, 0.55)';
  ctx.fillStyle = 'rgba(230, 232, 235, 0.90)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, yGaris);
  ctx.lineTo(x1, yGaris);
  ctx.stroke();
  ctx.font = '600 22px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const jumlah = Math.floor(panjang / langkah + 1e-9);
  const skalaX = (x1 - x0) / Math.max(panjang, 1e-9);
  // tick minor
  ctx.strokeStyle = 'rgba(143, 148, 157, 0.35)';
  ctx.lineWidth = 1.5;
  const sub = langkah / 5;
  const jumlahSub = Math.floor(panjang / sub + 1e-9);
  for (let i = 0; i <= jumlahSub; i++) {
    const x = x0 + i * sub * skalaX;
    const besar = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x, yGaris);
    ctx.lineTo(x, yGaris - (besar ? 14 : 7));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(201, 205, 211, 0.70)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= jumlah; i++) {
    const x = x0 + i * langkah * skalaX;
    ctx.beginPath();
    ctx.moveTo(x, yGaris);
    ctx.lineTo(x, yGaris - 24);
    ctx.stroke();
    const nilai = i * langkah;
    const teks = Number.isInteger(nilai) ? String(nilai) : nilai.toFixed(1);
    if (i === 0) ctx.textAlign = 'left';
    else if (i === jumlah) ctx.textAlign = 'right';
    else ctx.textAlign = 'center';
    ctx.fillText(teks, x, 8);
  }
  ctx.textAlign = 'right';
  ctx.font = '600 18px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  ctx.fillStyle = 'rgba(163, 168, 176, 0.80)';
  ctx.fillText('mm', x1, yGaris + 8);
  const tex = new THREE.CanvasTexture(kanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const geo = new THREE.PlaneGeometry(panjang, panjang * (H / W));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

function buatPenggaris(bbox, maxDim, groundY) {
  const ex = Math.max(bbox.max[0] - bbox.min[0], 1e-6);
  const ez = Math.max(bbox.max[2] - bbox.min[2], 1e-6);
  const group = new THREE.Group();
  const rx = buatKanvasPenggaris(ex, langkahPenggaris(ex));
  rx.position.set((bbox.min[0] + bbox.max[0]) / 2, groundY + maxDim * 0.014, bbox.max[2] + maxDim * 0.17);
  group.add(rx);
  const rz = buatKanvasPenggaris(ez, langkahPenggaris(ez));
  const gz = new THREE.Group();
  gz.rotation.y = Math.PI / 2;
  gz.position.set(bbox.min[0] - maxDim * 0.17, groundY + maxDim * 0.014, (bbox.min[2] + bbox.max[2]) / 2);
  gz.add(rz);
  group.add(gz);
  return group;
}

function buatDimensi(bbox, maxDim, groundY) {
  const group = new THREE.Group();
  const off = maxDim * 0.08;
  const warnaGaris = 0x9A9FA8;
  const dash = Math.max(maxDim * 0.018, 0.4);
  const matGaris = new THREE.LineDashedMaterial({ color: warnaGaris, dashSize: dash, gapSize: dash * 0.7, transparent: true, opacity: 0.72, depthTest: false });
  const tambahGaris = (a, b) => {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, matGaris);
    line.computeLineDistances();
    line.renderOrder = 25;
    group.add(line);
  };
  const P = bbox.max[0] - bbox.min[0];
  const L = bbox.max[2] - bbox.min[2];
  const T = bbox.max[1] - bbox.min[1];
  const y0 = groundY + maxDim * 0.02;

  // Panjang (sumbu X) di depan objek
  const zP = bbox.max[2] + off;
  tambahGaris(new THREE.Vector3(bbox.min[0], y0, zP), new THREE.Vector3(bbox.max[0], y0, zP));
  const spP = buatSpriteTeks(`P ${angkaFormat(P, 1)} mm`);
  const lebarP = maxDim * 0.36;
  spP.scale.set(lebarP, lebarP / spP.userData.aspect, 1);
  // Label berjangkar di sudut proyeksi bounding box + offset layar 7px keluar.
  spP.userData.anchor = new THREE.Vector3(bbox.max[0], y0, bbox.max[2]);
  spP.userData.offsetPx = { x: 7, y: 7 };
  spP.userData.peran = 'P';
  spP.position.copy(spP.userData.anchor);
  group.add(spP);

  // Lebar (sumbu Z) di sisi kanan objek
  const xL = bbox.max[0] + off;
  tambahGaris(new THREE.Vector3(xL, y0, bbox.min[2]), new THREE.Vector3(xL, y0, bbox.max[2]));
  const spL = buatSpriteTeks(`L ${angkaFormat(L, 1)} mm`);
  const lebarL = maxDim * 0.34;
  spL.scale.set(lebarL, lebarL / spL.userData.aspect, 1);
  spL.userData.anchor = new THREE.Vector3(bbox.max[0], y0, bbox.min[2]);
  spL.userData.offsetPx = { x: 7, y: 7 };
  spL.userData.peran = 'L';
  spL.position.copy(spL.userData.anchor);
  group.add(spL);

  // Tinggi (sumbu Y) di sisi kiri-depan objek
  const xT = bbox.min[0] - off;
  const zT = bbox.max[2] + off * 0.4;
  tambahGaris(new THREE.Vector3(xT, bbox.min[1], zT), new THREE.Vector3(xT, bbox.max[1], zT));
  const spT = buatSpriteTeks(`T ${angkaFormat(T, 1)} mm`);
  const lebarT = maxDim * 0.34;
  spT.scale.set(lebarT, lebarT / spT.userData.aspect, 1);
  spT.userData.anchor = new THREE.Vector3(bbox.min[0], bbox.max[1], bbox.max[2]);
  spT.userData.offsetPx = { x: -7, y: -7 };
  spT.userData.peran = 'T';
  spT.position.copy(spT.userData.anchor);
  group.add(spT);
  return group;
}

// Proyeksikan ulang jangkar label dimensi tiap frame: sudut bbox + offset 7px
// layar (keluar dari objek) agar kotak label tidak menabrak garis tepi 3D.
function kotakModelLayar() {
  const vp = $('viewport');
  if (!vp || !camera || !meshInfo || !meshInfo.bbox) return null;
  const w = vp.clientWidth || 800;
  const h = vp.clientHeight || 600;
  const bb = meshInfo.bbox;
  let kiri = Infinity, kanan = -Infinity, atas = Infinity, bawah = -Infinity;
  for (let i = 0; i < 8; i++) {
    const x = (i & 1) ? bb.max[0] : bb.min[0];
    const y = (i & 2) ? bb.max[1] : bb.min[1];
    const z = (i & 4) ? bb.max[2] : bb.min[2];
    const p = new THREE.Vector3(x, y, z).project(camera);
    const sx = (p.x * 0.5 + 0.5) * w;
    const sy = (-p.y * 0.5 + 0.5) * h;
    if (sx < kiri) kiri = sx;
    if (sx > kanan) kanan = sx;
    if (sy < atas) atas = sy;
    if (sy > bawah) bawah = sy;
  }
  return { kiri, kanan, atas, bawah };
}

function perbaruiLabelDimensi() {
  if (!dimGroup || !camera) return;
  const vp = $('viewport');
  const w = (vp && vp.clientWidth) || 800;
  const h = (vp && vp.clientHeight) || 600;
  // Lebar label dalam piksel layar, mengecil mengikuti ukuran viewport jendela.
  const lebarTargetPx = Math.min(104, Math.max(60, (window.innerWidth || w) * 0.078));
  const fovRad = (camera.fov * Math.PI) / 180;
  const vf = Math.tan(fovRad / 2);
  const model = kotakModelLayar();
  dimGroup.traverse((o) => {
    if (!o.isSprite || !o.userData.anchor || !o.userData.offsetPx) return;
    const aspek = o.userData.aspect || 3.8;
    const lebarPx = lebarTargetPx;
    const tinggiPx = lebarPx / aspek;
    const setengahW = lebarPx / 2;
    const setengahH = tinggiPx / 2;
    // Posisi layar awal dari jangkar bbox + offset.
    const p = o.userData.anchor.clone().project(camera);
    let sx = (p.x * 0.5 + 0.5) * w + o.userData.offsetPx.x;
    let sy = (-p.y * 0.5 + 0.5) * h + o.userData.offsetPx.y;
    const peran = o.userData.peran;
    if (model) {
      // Tempatkan di luar kotak model agar tidak menutupi model.
      if (peran === 'P') {
        sy = Math.max(sy, model.bawah + 8 + setengahH);
        sx = jepit(sx, model.kiri, model.kanan);
      } else if (peran === 'L') {
        sx = Math.max(sx, model.kanan + 8 + setengahW);
        sy = jepit(sy, model.atas, model.bawah);
      } else if (peran === 'T') {
        sx = Math.min(sx, model.kiri - 8 - setengahW);
        sy = jepit(sy, model.atas, model.bawah);
      }
    }
    sx = jepit(sx, 4 + setengahW, w - 4 - setengahW);
    sy = jepit(sy, 4 + setengahH, h - 4 - setengahH);
    const ndc = new THREE.Vector3((sx / w) * 2 - 1, 1 - (sy / h) * 2, p.z);
    o.position.copy(ndc.unproject(camera));
    const dist = Math.max(1e-6, camera.position.distanceTo(o.position));
    const worldPerPx = (2 * dist * vf) / Math.max(1, h);
    const lebarDunia = lebarTargetPx * worldPerPx;
    o.scale.set(lebarDunia, lebarDunia / aspek, 1);
  });
}

function infoLabelDimensi() {
  const vp = $('viewport');
  if (!vp || !camera || !dimGroup) return [];
  const w = vp.clientWidth || 800;
  const h = vp.clientHeight || 600;
  const rectVp = vp.getBoundingClientRect();
  const vf = Math.tan((camera.fov * Math.PI) / 360);
  const hasil = [];
  dimGroup.traverse((o) => {
    if (!o.isSprite || !o.userData.teks) return;
    const dist = Math.max(1e-6, camera.position.distanceTo(o.position));
    const worldPerPx = (2 * dist * vf) / Math.max(1, h);
    const lebarPx = o.scale.x / worldPerPx;
    const tinggiPx = o.scale.y / worldPerPx;
    const p = o.position.clone().project(camera);
    const cx = rectVp.left + (p.x * 0.5 + 0.5) * w;
    const cy = rectVp.top + (-p.y * 0.5 + 0.5) * h;
    hasil.push({
      teks: o.userData.teks,
      lebarPx, tinggiPx,
      kiri: cx - lebarPx / 2, kanan: cx + lebarPx / 2,
      atas: cy - tinggiPx / 2, bawah: cy + tinggiPx / 2,
    });
  });
  return hasil;
}

function infoModelLayar() {
  const vp = $('viewport');
  const kotak = kotakModelLayar();
  if (!vp || !kotak) return null;
  const rectVp = vp.getBoundingClientRect();
  return {
    kiri: rectVp.left + kotak.kiri,
    kanan: rectVp.left + kotak.kanan,
    atas: rectVp.top + kotak.atas,
    bawah: rectVp.top + kotak.bawah,
  };
}

function radiusFit() {
  if (!meshInfo || !camera) return orbit.radius;
  const w = $('viewport').clientWidth || 800;
  const h = $('viewport').clientHeight || 600;
  const aspek = w / Math.max(1, h);
  const vf = Math.tan((camera.fov * Math.PI / 180) / 2);
  const basis = Math.min(vf, vf * aspek);
  // Objek mengisi sekitar 65% tinggi viewport secara proporsional.
  const targetFill = 0.65;
  return Math.min(20000, Math.max(2, (meshInfo.maxDim * 0.5) / (basis * targetFill)));
}

function buatEnvironment() {
  if (!renderer || !scene) return;
  try {
    const kanvas = document.createElement('canvas');
    kanvas.width = 1024;
    kanvas.height = 512;
    const ctx = kanvas.getContext('2d');
    // ruang studio netral (equirectangular) untuk pantulan clearcoat CAD
    ctx.fillStyle = '#14161A';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#F3F6FB';
    ctx.fillRect(110, 38, 280, 180);
    ctx.fillStyle = '#AEB8C8';
    ctx.fillRect(600, 64, 280, 160);
    ctx.fillStyle = '#D8DFEA';
    ctx.fillRect(390, 20, 190, 86);
    ctx.fillStyle = '#22262E';
    ctx.fillRect(0, 310, 1024, 90);
    ctx.fillStyle = '#EEF2F8';
    ctx.fillRect(500, 8, 42, 64);
    const tex = new THREE.CanvasTexture(kanvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    scene.environment = rt.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.9;
    tex.dispose();
    pmrem.dispose();
  } catch (_) {
    /* lingkungan refleksi opsional; fallback ke lampu studio */
  }
}

function initTiga() {
  const w = $('viewport').clientWidth || 800;
  const h = $('viewport').clientHeight || 600;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    const el = document.createElement('div');
    el.className = 'muted';
    el.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center';
    el.textContent = 'WebGL tidak tersedia di peramban ini; viewport 3D tidak dapat ditampilkan (API dan inspector tetap berfungsi).';
    $('viewport').appendChild(el);
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.setClearColor(WARNA.latar, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('viewport').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(WARNA.latar);
  camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 100000);
  buatEnvironment();

  // pencahayaan studio 3-titik + hemisphere (CAD studio render)
  scene.add(new THREE.HemisphereLight(0xE0E7FF, 0x1E2025, 0.9));
  keyLight = new THREE.DirectionalLight(0xFFFFFF, 2.2);
  keyLight.position.set(0.55 * 120, 0.75 * 120, 0.35 * 120);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.normalBias = 0.03;
  scene.add(keyLight);
  scene.add(keyLight.target);
  fillLight = new THREE.DirectionalLight(0xCFD8E8, 0.55);
  fillLight.position.set(-100, 30, 70);
  scene.add(fillLight);
  rimLight = new THREE.DirectionalLight(0xFFFFFF, 1.5);
  rimLight.position.set(-0.60 * 140, 0.40 * 140, -0.68 * 140);
  scene.add(rimLight);
  scene.add(rimLight.target);

  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const posisiDuaPointer = () => {
    const it = Array.from(pointers.values());
    if (it.length < 2) return null;
    const a = it[0], b = it[1];
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  };

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    tween = null;
    tandaiTombolTampilan('');
    orbit.velTheta = 0;
    orbit.velPhi = 0;
    if (pointers.size === 1) {
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, t: performance.now() };
      pinch = null;
    } else if (pointers.size === 2) {
      drag = null;
      const p = posisiDuaPointer();
      if (p) pinch = { dist: p.dist, midX: p.midX, midY: p.midY, radius: orbit.radiusTarget, target: orbit.target.clone() };
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2 && pinch) {
      const p = posisiDuaPointer();
      if (!p) return;
      const skala = pinch.dist / p.dist;
      orbit.radiusTarget = Math.min(20000, Math.max(1.5, pinch.radius * skala));
      orbit.radius = orbit.radiusTarget;
      const dx = p.midX - pinch.midX;
      const dy = p.midY - pinch.midY;
      const kanan = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const atas = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const gerak = orbit.radius * 0.0013;
      orbit.target.copy(pinch.target).addScaledVector(kanan, -dx * gerak).addScaledVector(atas, dy * gerak);
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const now = performance.now();
    const dt = Math.max(1, now - drag.t) / 1000;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t = now;
    if (drag.pan) {
      const kanan = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const atas = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const skala = orbit.radius * 0.0013;
      orbit.target.addScaledVector(kanan, -dx * skala);
      orbit.target.addScaledVector(atas, dy * skala);
    } else {
      const dTheta = -dx * 0.0072;
      const dPhi = -dy * 0.0072;
      orbit.theta += dTheta;
      orbit.phi = Math.min(Math.PI - 0.08, Math.max(0.08, orbit.phi + dPhi));
      orbit.velTheta = dTheta / dt;
      orbit.velPhi = dPhi / dt;
    }
  });
  const lepas = (e) => {
    if (e && e.pointerId !== undefined) {
      pointers.delete(e.pointerId);
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    }
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) {
      const sisa = Array.from(pointers.values())[0];
      drag = { x: sisa.x, y: sisa.y, pan: drag ? drag.pan : false, t: performance.now() };
    } else if (pointers.size === 0) {
      drag = null;
    }
  };
  canvas.addEventListener('pointerup', lepas);
  canvas.addEventListener('pointercancel', lepas);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    tween = null;
    const f = Math.exp(e.deltaY * 0.0011);
    orbit.radiusTarget = Math.min(20000, Math.max(1.5, orbit.radiusTarget * f));
  }, { passive: false });

  window.addEventListener('resize', () => {
    if (!renderer) return;
    const nw = $('viewport').clientWidth || 800;
    const nh = $('viewport').clientHeight || 600;
    renderer.setSize(nw, nh);
    camera.aspect = nw / Math.max(1, nh);
    camera.updateProjectionMatrix();
  });

  ['x', 'y', 'z'].forEach((a) => {
    gizmoEls[a] = { line: $(`gizmo-${a}`), label: $(`gizmo-l${a}`) };
  });

  const sumbu = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const tmpV = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();

  const perbaruiGizmo = () => {
    if (!camera) return;
    tmpQ.copy(camera.quaternion).invert();
    const nama = ['x', 'y', 'z'];
    for (let i = 0; i < 3; i++) {
      tmpV.copy(sumbu[i]).applyQuaternion(tmpQ);
      const el = gizmoEls[nama[i]];
      if (!el || !el.line) continue;
      const cx = 42, cy = 42;
      el.line.setAttribute('x2', (cx + tmpV.x * 27).toFixed(1));
      el.line.setAttribute('y2', (cy - tmpV.y * 27).toFixed(1));
      if (el.label) {
        el.label.setAttribute('x', (cx + tmpV.x * 36).toFixed(1));
        el.label.setAttribute('y', (cy - tmpV.y * 36).toFixed(1));
      }
    }
  };

  let frameTerakhir = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (!renderer) return;
    const dt = Math.min(0.1, Math.max(0, (now - frameTerakhir) / 1000));
    frameTerakhir = now;
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.dur);
      const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - Math.pow(-2 * tween.t + 2, 3) / 2;
      orbit.theta = tween.dari.theta + (tween.ke.theta - tween.dari.theta) * e;
      orbit.phi = tween.dari.phi + (tween.ke.phi - tween.dari.phi) * e;
      orbit.radius = tween.dari.radius + (tween.ke.radius - tween.dari.radius) * e;
      orbit.target.set(
        tween.dari.rx + (tween.ke.rx - tween.dari.rx) * e,
        tween.dari.ry + (tween.ke.ry - tween.dari.ry) * e,
        tween.dari.rz + (tween.ke.rz - tween.dari.rz) * e,
      );
      if (tween.t >= 1) {
        orbit.radiusTarget = orbit.radius;
        tween = null;
      }
    } else {
      if (app.autoRotate && !drag && !app.dragging) {
        orbit.theta += dt * 0.32;
      } else if (!drag && (Math.abs(orbit.velTheta) > 0.002 || Math.abs(orbit.velPhi) > 0.002)) {
        orbit.theta += orbit.velTheta * dt;
        orbit.phi = Math.min(Math.PI - 0.08, Math.max(0.08, orbit.phi + orbit.velPhi * dt));
        const redam = Math.exp(-5.0 * dt);
        orbit.velTheta *= redam;
        orbit.velPhi *= redam;
      }
      const selisih = orbit.radiusTarget - orbit.radius;
      if (Math.abs(selisih) > 1e-4) {
        orbit.radius += selisih * (1 - Math.exp(-14 * dt));
      } else {
        orbit.radius = orbit.radiusTarget;
      }
    }
    perbaruiSimulasi(dt);
    const r = orbit.radius;
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + r * sp * Math.sin(orbit.theta),
      orbit.target.y + r * Math.cos(orbit.phi),
      orbit.target.z + r * sp * Math.cos(orbit.theta),
    );
    camera.lookAt(orbit.target);
    perbaruiGizmo();
    perbaruiLabelDimensi();
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);
}

function kameraKe(tujuan, durasiMs = 360) {
  const redu = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = redu ? 0.015 : Math.max(0.02, durasiMs / 1000);
  tween = {
    t: 0,
    dur,
    dari: { theta: orbit.theta, phi: orbit.phi, radius: orbit.radius, rx: orbit.target.x, ry: orbit.target.y, rz: orbit.target.z },
    ke: {
      theta: tujuan.theta !== undefined ? tujuan.theta : orbit.theta,
      phi: tujuan.phi !== undefined ? tujuan.phi : orbit.phi,
      radius: tujuan.radius !== undefined ? tujuan.radius : orbit.radiusTarget,
      rx: tujuan.target ? tujuan.target[0] : orbit.target.x,
      ry: tujuan.target ? tujuan.target[1] : orbit.target.y,
      rz: tujuan.target ? tujuan.target[2] : orbit.target.z,
    },
  };
  orbit.radiusTarget = tween.ke.radius;
  orbit.velTheta = 0;
  orbit.velPhi = 0;
}

function tandaiTombolTampilan(jenis) {
  document.querySelectorAll('.view-btn').forEach((b) => {
    const aktif = b.dataset.view === jenis;
    b.classList.toggle('aktif', aktif);
    b.setAttribute('aria-pressed', aktif ? 'true' : 'false');
  });
}

function aturKamera(jenis) {
  if (!meshInfo) return;
  const r = radiusFit();
  const target = meshInfo.center;
  const sudut = {
    depan: { theta: 0, phi: Math.PI / 2 },
    kanan: { theta: Math.PI / 2, phi: Math.PI / 2 },
    atas: { theta: 0, phi: 0.10 },
    isometrik: { theta: Math.PI / 4, phi: 0.9553 },
    fit: { theta: orbit.theta, phi: orbit.phi },
  }[jenis] || { theta: 0.78, phi: 1.13 };
  kameraKe({ theta: sudut.theta, phi: sudut.phi, radius: r, target }, 380);
  tandaiTombolTampilan(jenis);
}

function fitView(instan = false) {
  if (!meshInfo) return;
  const r = radiusFit();
  const target = meshInfo.center;
  if (instan) {
    orbit.theta = 0.78;
    orbit.phi = 1.13;
    orbit.radius = r;
    orbit.radiusTarget = r;
    orbit.target.set(target[0], target[1], target[2]);
    orbit.velTheta = 0;
    orbit.velPhi = 0;
    tween = null;
    tandaiTombolTampilan('');
  } else {
    kameraKe({ theta: orbit.theta, phi: orbit.phi, radius: r, target }, 320);
    tandaiTombolTampilan('fit');
  }
}

function bangunGarisTepi() {
  if (edgeObj) {
    disposeObjek(edgeObj);
    edgeObj = null;
  }
  if (!app.edges || !meshObj || !scene) return;
  const eg = new THREE.EdgesGeometry(meshObj.geometry, 32);
  const em = new THREE.LineBasicMaterial({ color: 0x4A4A4A, transparent: true, opacity: 0.8 });
  edgeObj = new THREE.LineSegments(eg, em);
  edgeObj.renderOrder = 2;
  scene.add(edgeObj);
}

function bersihkanLantai() {
  if (gridObj) { disposeObjek(gridObj); gridObj = null; }
  if (shadowPlane) { disposeObjek(shadowPlane); shadowPlane = null; }
  if (rulerGroup) {
    disposeObjek(rulerGroup);
    rulerGroup = null;
  }
  if (dimGroup) { disposeObjek(dimGroup); dimGroup = null; }
}

function buatGridLapis(ukuran, langkah, warna, alpha, tebal) {
  const S = 2048;
  const kanvas = document.createElement('canvas');
  kanvas.width = S;
  kanvas.height = S;
  const ctx = kanvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const pxPerMm = S / ukuran;
  const n = Math.max(1, Math.floor(ukuran / langkah));
  const setengah = (n * langkah) / 2;
  ctx.strokeStyle = warna;
  ctx.lineWidth = tebal;
  for (let i = 0; i <= n; i++) {
    const mm = -setengah + i * langkah;
    const p = S / 2 + mm * pxPerMm;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  // Fog halus di kejauhan: alpha memudar radial ke tepi.
  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createRadialGradient(S / 2, S / 2, S * 0.06, S / 2, S / 2, S * 0.50);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.62, 'rgba(0,0,0,0.85)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(kanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: alpha, depthWrite: false, toneMapped: false });
  const geo = new THREE.PlaneGeometry(ukuran, ukuran);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

function buatGridDatar(maxDim) {
  const ukuran = Math.max(240, Math.ceil((maxDim * 3.2) / 10) * 10);
  const group = new THREE.Group();

  // Dua lapis grid presisi: minor 2mm (#24272E) dan mayor 10mm (#353942).
  const minor = buatGridLapis(ukuran, 2, '#24272E', 0.90, 1);
  const major = buatGridLapis(ukuran, 10, '#353942', 1.0, 1.4);
  minor.position.y = 0;
  major.position.y = 0.04;
  group.add(minor, major);

  // Sumbu X (merah #EF4444) dan Z (biru #3B82F6), tipis dan tajam.
  const len = ukuran / 2;
  const yAxis = 0.10;
  const xLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-len, yAxis, 0), new THREE.Vector3(len, yAxis, 0)]),
    new THREE.LineBasicMaterial({ color: 0xEF4444, transparent: true, opacity: 0.95 }),
  );
  const zLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, yAxis, -len), new THREE.Vector3(0, yAxis, len)]),
    new THREE.LineBasicMaterial({ color: 0x3B82F6, transparent: true, opacity: 0.95 }),
  );
  xLine.renderOrder = 2;
  zLine.renderOrder = 2;
  group.add(xLine, zLine);
  return group;
}

function pasangLantai(bbox, maxDim) {
  if (!scene) return;
  bersihkanLantai();
  scene.fog = new THREE.Fog(WARNA.latar, maxDim * 1.9, maxDim * 4.6);
  const groundY = bbox.min[1] - Math.max(0.55, maxDim * 0.012);
  const ukuran = Math.max(20, Math.ceil((maxDim * 3.1) / 10) * 10);
  const cx = (bbox.min[0] + bbox.max[0]) / 2;
  const cz = (bbox.min[2] + bbox.max[2]) / 2;

  shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(ukuran * 1.6, ukuran * 1.6),
    new THREE.ShadowMaterial({ opacity: 0.22, transparent: true }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(cx, groundY, cz);
  shadowPlane.receiveShadow = true;
  shadowPlane.renderOrder = 0;
  scene.add(shadowPlane);

  gridObj = buatGridDatar(maxDim);
  gridObj.position.set(cx, groundY + maxDim * 0.004, cz);
  scene.add(gridObj);

  rulerGroup = buatPenggaris(bbox, maxDim, groundY);
  scene.add(rulerGroup);
  dimGroup = buatDimensi(bbox, maxDim, groundY);
  scene.add(dimGroup);
}

// ---------- Simulasi partikel VFX ----------
function daftarModeSim() {
  return [SIM_STANDAR].concat(PLUGIN.simulasi);
}
function modeSimAktif() {
  const semua = daftarModeSim();
  return semua.find((m) => m.id === SIM.modeId) || SIM_STANDAR;
}
function acakPartikel(i) {
  acakPartikelInti(SIM, i);
}

function acak3(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Warna partikel mode Artistik: rotasi hue dari palet mode agar terasa surealis.
function warnaArtistik(rgb, i) {
  const c = new THREE.Color(rgb[0], rgb[1], rgb[2]);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL((hsl.h + 0.18 + i * 0.09) % 1, Math.min(1, hsl.s + 0.25), Math.min(0.82, hsl.l + 0.06));
  return [c.r, c.g, c.b];
}

// Spatial hash segitiga + langkah fisika berasal dari web/sim-inti.js agar
// benchmark Node (scripts/bench-partikel.mjs) menjalankan kode yang sama.

function buatGarisBusur3D() {
  const J = 12, S = 7;
  const arr = new Float32Array(J * S * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xCFE2FF,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const line = new THREE.LineSegments(geo, mat);
  line.frustumCulled = false;
  line.visible = false;
  line.renderOrder = 5;
  return line;
}

function resetPartikel() {
  if (!SIM.positions || !SIM.velocities) return;
  for (let i = 0; i < SIM.count; i++) acakPartikel(i);
  if (SIM.points) SIM.points.geometry.attributes.position.needsUpdate = true;
  SIM.waktu = 0;
  SIM.arcFrame = -1;
  if (SIM.arcsLine) SIM.arcsLine.visible = false;
}

function buatSimulasi() {
  if (!scene || !meshInfo) return;
  if (SIM.points) { disposeObjek(SIM.points); SIM.points = null; }
  if (SIM.arcsLine) { disposeObjek(SIM.arcsLine); SIM.arcsLine = null; }
  const mode = modeSimAktif();
  SIM.modeId = mode.id;
  SIM.gayaGagal = '';
  SIM.count = Math.max(100, Math.min(1200, Number(SIM.count) || 500));
  SIM.bbox = meshInfo.bbox;
  SIM.center = meshInfo.center;
  SIM.maxDim = meshInfo.maxDim;
  SIM.radius = Math.max(SIM.maxDim * 0.0075, 0.05);
  SIM.floorY = meshInfo.bbox.min[1] - Math.max(0.55, meshInfo.maxDim * 0.012);
  SIM.positions = new Float32Array(SIM.count * 3);
  SIM.velocities = new Float32Array(SIM.count * 3);
  SIM.colors = new Float32Array(SIM.count * 3);
  SIM.waktu = 0;
  SIM.arcFrame = -1;
  SIM.grid = SIM.mesh
    ? bangunGridTumbukan(SIM.mesh.pos, SIM.mesh.indeks, SIM.bbox, SIM.radius, SIM.maxDim)
    : null;
  SIM.tumbukan = SIM.grid ? buatTumbukan(SIM.grid, SIM.radius) : null;
  SIM.stamp = SIM.tumbukan ? SIM.tumbukan.stamp : null;
  SIM.stampVal = 1;
  const dasar = Array.isArray(mode.warna) && mode.warna.length ? mode.warna : SIM_STANDAR.warna;
  const palet = app.mode === 'artistik' ? dasar.map((c, i) => warnaArtistik(c, i)) : dasar;
  for (let i = 0; i < SIM.count; i++) {
    acakPartikel(i);
    const c = palet[i % palet.length];
    const k = i * 3;
    SIM.colors[k] = c[0]; SIM.colors[k + 1] = c[1]; SIM.colors[k + 2] = c[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(SIM.positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(SIM.colors, 3));
  const mat = new THREE.PointsMaterial({
    size: Math.max(0.9, meshInfo.maxDim * (app.mode === 'artistik' ? 0.016 : 0.012)),
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    toneMapped: false,
  });
  SIM.points = new THREE.Points(geo, mat);
  SIM.points.frustumCulled = false;
  SIM.points.visible = SIM.tampil;
  scene.add(SIM.points);
  if (mode.arcs) {
    SIM.arcsLine = buatGarisBusur3D();
    SIM.arcsLine.visible = SIM.tampil;
    scene.add(SIM.arcsLine);
  }
}

function perbaruiBusur3D() {
  const line = SIM.arcsLine;
  if (!line) return;
  const mode = modeSimAktif();
  if (!mode.arcs || !SIM.tampil || SIM.count < 24) {
    line.visible = false;
    return;
  }
  line.visible = true;
  const pos = SIM.positions;
  const n = SIM.count;
  const J = 12, S = 7;
  const arr = line.geometry.attributes.position.array;
  const bucket = Math.floor(SIM.waktu * 18);
  const amp = Math.max(SIM.maxDim * 0.04, 0.35);
  let o = 0;
  for (let a = 0; a < J; a++) {
    const i = Math.floor((a + 0.5) * n / J) % n;
    const j = (i + Math.floor(n * 0.31) + a * 13) % n;
    const i3 = i * 3, j3 = j * 3;
    const ax = pos[i3], ay = pos[i3 + 1], az = pos[i3 + 2];
    const bx = pos[j3], by = pos[j3 + 1], bz = pos[j3 + 2];
    let px = ax, py = ay, pz = az;
    for (let s = 1; s <= S; s++) {
      const t = s / S;
      let qx = ax + (bx - ax) * t;
      let qy = ay + (by - ay) * t;
      let qz = az + (bz - az) * t;
      if (s < S) {
        const env = Math.sin(Math.PI * t);
        const h1 = acak3(bucket * 7.3 + a * 31.1 + s * 3.7 + 1.3) - 0.5;
        const h2 = acak3(bucket * 11.9 + a * 17.3 + s * 5.1 + 4.1) - 0.5;
        const h3 = acak3(bucket * 5.7 + a * 43.9 + s * 7.3 + 9.7) - 0.5;
        qx += h1 * amp * 2.0 * env;
        qy += h2 * amp * 2.0 * env;
        qz += h3 * amp * 2.0 * env;
      }
      arr[o++] = px; arr[o++] = py; arr[o++] = pz;
      arr[o++] = qx; arr[o++] = qy; arr[o++] = qz;
      px = qx; py = qy; pz = qz;
    }
  }
  line.geometry.attributes.position.needsUpdate = true;
}

function perbaruiSimulasi(dt) {
  if (!SIM.aktif || !SIM.points || !SIM.positions) {
    if (SIM.arcsLine && (!SIM.aktif || !SIM.tampil)) SIM.arcsLine.visible = false;
    return;
  }
  const mode = modeSimAktif();
  const artistik = app.mode === 'artistik';
  const jalan = langkahPartikel(SIM, dt, {
    mode,
    artistik,
    onGayaError: (e) => {
      showToast({ kode: 'E_PLUGIN', pesan: 'Mode simulasi "' + mode.nama + '" gagal dijalankan: ' + (e && e.message ? e.message : e), saran: 'Nonaktifkan plugin di panel Community atau pilih mode lain.' });
    },
  });
  if (!jalan) return;
  if (SIM.tumbukan) SIM.stampVal = SIM.tumbukan.stampVal;
  SIM.points.geometry.attributes.position.needsUpdate = true;
  perbaruiBusur3D();
}

async function muatMesh(opsi) {
  // Ambil berurutan (bukan paralel): server lokal single-thread menulis
  // respons besar; dua fetch paralel dapat deadlock bila body belum dikonsumsi.
  const r = await fetch(`/api/mesh?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) {
    let j = null;
    try { j = await r.json(); } catch (_) { /* abaikan */ }
    const g = (j && j.galat) || {};
    const err = new Error(g.pesan || `mesh belum tersedia (HTTP ${r.status})`);
    err.kode = g.kode || 'E_MESH';
    err.pesan = err.message;
    err.saran = g.saran || 'Tekan Generate Mesh.';
    throw err;
  }
  const buf = await r.arrayBuffer();
  let nbuf = null;
  try {
    const rn = await fetch(`/api/normal?t=${Date.now()}`, { cache: 'no-store' });
    if (rn && rn.ok) nbuf = await rn.arrayBuffer();
  } catch (_) { nbuf = null; }
  const m = parseSTL(buf, nbuf);
  app.meshSig = m.sig;
  document.body.dataset.meshSignature = m.sig;

  const maxDim = Math.max(
    m.bbox.max[0] - m.bbox.min[0],
    m.bbox.max[1] - m.bbox.min[1],
    m.bbox.max[2] - m.bbox.min[2],
    1,
  );
  const center = [
    (m.bbox.min[0] + m.bbox.max[0]) / 2,
    (m.bbox.min[1] + m.bbox.max[1]) / 2,
    (m.bbox.min[2] + m.bbox.max[2]) / 2,
  ];
  meshInfo = { bbox: m.bbox, maxDim, center, titik: m.pos.length / 3, segitiga: m.nt };
  SIM.mesh = { pos: m.pos, indeks: m.indeks };

  if (scene) {
    if (edgeObj) { disposeObjek(edgeObj); edgeObj = null; }
    if (meshObj) { disposeObjek(meshObj); meshObj = null; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    geo.setIndex(new THREE.BufferAttribute(m.indeks, 1));
    if (m.normals && m.normals.length === m.pos.length) {
      geo.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      document.body.dataset.normalSumber = 'sdf';
    } else {
      geo.computeVertexNormals();
      document.body.dataset.normalSumber = 'geometri';
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const namaBahan = (app.lastJson && app.lastJson.bahan) || 'PET';
    const spec = MATERIAL_3D[namaBahan] || MATERIAL_3D.PET;
    const mat = new THREE.MeshPhysicalMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness,
      clearcoat: spec.clearcoat,
      clearcoatRoughness: spec.clearcoatRoughness,
      envMapIntensity: spec.envMapIntensity,
      flatShading: false,
      side: THREE.FrontSide,
      wireframe: !!app.wireframe,
    });
    terapkanSpecMaterial(mat, namaBahan);
    meshObj = new THREE.Mesh(geo, mat);
    meshObj.castShadow = true;
    meshObj.receiveShadow = true;
    scene.add(meshObj);
    bangunGarisTepi();
    pasangLantai(m.bbox, maxDim);
    buatSimulasi();

    if (keyLight) {
      // Key light dari kanan-atas-depan (arah statis 0.55, 0.75, 0.35).
      const arah = new THREE.Vector3(0.55, 0.75, 0.35).normalize();
      keyLight.target.position.set(center[0], center[1], center[2]);
      keyLight.position.set(
        center[0] + arah.x * maxDim * 1.8,
        center[1] + arah.y * maxDim * 1.8,
        center[2] + arah.z * maxDim * 1.8,
      );
      const sc = keyLight.shadow.camera;
      const b = maxDim * 0.85;
      sc.left = -b; sc.right = b; sc.top = b; sc.bottom = -b;
      sc.near = Math.max(0.1, maxDim * 0.05);
      sc.far = maxDim * 5.0;
      sc.updateProjectionMatrix();
      keyLight.target.updateMatrixWorld();
    }
    if (rimLight) {
      // Rim light tajam dari belakang-kiri (arah statis -0.60, 0.40, -0.68).
      const arahRim = new THREE.Vector3(-0.60, 0.40, -0.68).normalize();
      rimLight.target.position.set(center[0], center[1], center[2]);
      rimLight.position.set(
        center[0] + arahRim.x * maxDim * 1.8,
        center[1] + arahRim.y * maxDim * 1.8,
        center[2] + arahRim.z * maxDim * 1.8,
      );
      rimLight.target.updateMatrixWorld();
    }

    const perluFit = (opsi && opsi.fit) || app.fitDesain !== app.desain;
    if (perluFit) {
      fitView(true);
      app.fitDesain = app.desain;
    } else {
      orbit.target.set(center[0], center[1], center[2]);
      orbit.radius = Math.min(orbit.radius, radiusFit() * 2.2);
      orbit.radiusTarget = orbit.radius;
    }
  }
  return m;
}

// ---------- panel kiri ----------
function renderSkills(skills) {
  const ul = $('skill-list');
  ul.innerHTML = '';
  for (const s of skills) {
    const li = document.createElement('li');
    li.className = 'skill-item';
    li.title = s.path || s.nama;
    const b = document.createElement('strong');
    b.textContent = s.nama;
    const sp = document.createElement('span');
    sp.textContent = s.deskripsi || '';
    sp.title = s.deskripsi || s.nama;
    li.append(b, sp);
    ul.appendChild(li);
  }
}

const WARNA_BAHAN = {
  PET: '#A6B4C2',
  ABS: '#D2CFC7',
  PLA: '#9DB79F',
  PETG: '#90B2AD',
  aluminium: '#C6CAD0',
  baja: '#7C828C',
  titanium: '#A5A9B1',
  air: '#7F9FBC',
  kaca: '#B7C7D0',
};

function renderMaterials(materials) {
  app.materials = Array.isArray(materials) ? materials : [];
  const ul = $('material-list');
  ul.innerHTML = '';
  for (const m of materials) {
    const li = document.createElement('li');
    li.title = `${m.nama} — ${m.sumber || ''} (${m.lisensi || ''})`;
    const sw = document.createElement('i');
    sw.className = 'material-swatch';
    sw.setAttribute('aria-hidden', 'true');
    sw.style.setProperty('--swatch', WARNA_BAHAN[m.nama] || '#94A3B8');
    const nama = document.createElement('span');
    nama.className = 'material-nama';
    nama.textContent = m.nama;
    const dens = document.createElement('span');
    dens.className = 'material-densitas';
    dens.textContent = `${Number(m.kerapatan_g_cm3).toLocaleString('id-ID', { maximumFractionDigits: 3 })} g/cm³`;
    li.append(sw, nama, dens);
    ul.appendChild(li);
  }
}

function renderDocTabs() {
  const nav = $('doc-tabs');
  if (!nav) return;
  nav.innerHTML = '';
  for (const d of app.daftarDesain) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'doc-tab';
    b.dataset.path = d.path;
    b.title = d.path;
    b.setAttribute('aria-label', `Buka berkas desain ${d.path}`);
    if (d.path === app.desain) b.setAttribute('aria-current', 'true');
    b.append(buatIkon('i-file'), document.createTextNode(namaBerkas(d.path)));
    if (d.path === app.desain) b.classList.add('active');
    b.addEventListener('click', () => {
      if (app.sibuk || d.path === app.desain) return;
      muatDesain(d.path);
    });
    nav.appendChild(b);
  }
}

function renderTree() {
  const ul = $('code-tree');
  ul.innerHTML = '';
  for (const d of app.daftarDesain) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.path = d.path;
    b.title = d.path;
    b.setAttribute('aria-label', `Buka berkas desain ${d.path}`);
    if (d.path === app.desain) b.setAttribute('aria-current', 'true');
    b.append(buatIkon('i-file'), document.createTextNode(d.path));
    if (d.path === app.desain) b.classList.add('active');
    b.addEventListener('click', () => {
      if (app.sibuk || d.path === app.desain) return;
      muatDesain(d.path);
    });
    li.appendChild(b);
    ul.appendChild(li);
  }
  if (GRAF.kanvasAktif) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.path = GRAF_DESAIN;
    b.title = `${GRAF_DESAIN} — kanvas Graf Simpul`;
    b.setAttribute('aria-label', 'Buka kanvas Graf Simpul');
    b.className = 'active';
    b.append(buatIkon('i-graph'), document.createTextNode('graf-node.alir'));
    b.addEventListener('click', () => { if (!app.sibuk) bukaGraf(); });
    li.appendChild(b);
    ul.appendChild(li);
  }
  const totalBerkas = app.daftarDesain.length + (GRAF.kanvasAktif ? 1 : 0);
  const hitung = $('tree-count');
  if (hitung) hitung.textContent = totalBerkas ? `${totalBerkas} berkas` : '';
  $('tree-meta').textContent = app.desain ? `aktif: ${app.desain}` : 'Pilih berkas .alir';
  renderDocTabs();
}

// ---------- panel kanan: parameter ----------
function aturIsiSlider(range, min, maks, nilai) {
  const pct = maks > min ? ((Number(nilai) - min) / (maks - min)) * 100 : 0;
  range.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
}

function teksNilaiInput(p, v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  if (p && p.jenis === 'int') return String(Math.round(n));
  return n.toLocaleString('id-ID', { maximumFractionDigits: 4, useGrouping: false });
}

function uraiNilaiInput(teks) {
  const bersih = String(teks).trim().replace(/\s+/g, '').replace(',', '.');
  if (bersih === '') return NaN;
  return Number(bersih);
}

function petaGrup(sumber, params) {
  const map = {};
  const re = /^\s*#\s*@param\s+([A-Za-z_]\w*)\b(.*)$/;
  for (const baris of String(sumber || '').split('\n')) {
    const m = baris.match(re);
    if (!m) continue;
    const gm = (m[2] || '').match(/(?:^|\s)grup=([^\s]+)/);
    if (gm) map[m[1]] = gm[1];
  }
  for (const p of params) if (!map[p.nama]) map[p.nama] = '';
  return map;
}

function pastikanNilaiAwal(desain, params) {
  const semua = bacaPenyimpanan(AWAL_KEY) || {};
  if (!semua[desain] || typeof semua[desain] !== 'object') semua[desain] = {};
  let berubah = false;
  for (const p of params) {
    if (!(p.nama in semua[desain])) {
      semua[desain][p.nama] = Number(p.nilai);
      berubah = true;
    }
  }
  if (berubah) tulisPenyimpanan(AWAL_KEY, semua);
  app.awal = semua[desain];
}

function nilaiAwalParam(nama) {
  if (app.awal && Object.prototype.hasOwnProperty.call(app.awal, nama)) return Number(app.awal[nama]);
  return null;
}

function samaNilai(a, b) {
  return Math.abs(Number(a) - Number(b)) < 1e-9;
}

function pesanValidasiParam(p, teks) {
  const min = p.min !== undefined ? Number(p.min) : null;
  const maks = p.maks !== undefined ? Number(p.maks) : null;
  const satuan = p.satuan ? ` ${p.satuan}` : '';
  const v = typeof teks === 'number' ? teks : uraiNilaiInput(teks);
  if ((typeof teks === 'string' && String(teks).trim() === '') || !Number.isFinite(v)) return `Masukkan angka yang valid untuk ${p.nama}.`;
  if (p.jenis === 'int' && !Number.isInteger(v)) return `${p.nama} harus bilangan bulat.`;
  if (min !== null && v < min) return `Nilai ${p.nama} minimal ${teksNilaiInput(p, min)}${satuan}.`;
  if (maks !== null && v > maks) return `Nilai ${p.nama} maksimal ${teksNilaiInput(p, maks)}${satuan}.`;
  return '';
}

function tampilkanGalatParam(row, pesan) {
  if (!row) return;
  const el = row.querySelector('.param-error');
  const num = row.querySelector('.param-number');
  if (el) {
    el.textContent = pesan || '';
    el.classList.toggle('hidden', !pesan);
  }
  if (num) num.setAttribute('aria-invalid', pesan ? 'true' : 'false');
}

function ajukanNilaiParam(nama, nilai) {
  if (app.sibuk) {
    app.antre = { nama, nilai };
    return;
  }
  app.antre = { nama, nilai };
  clearTimeout(app.timer);
  app.dragging = false;
  flushAntre(false);
}

function perbaruiTombolReset() {
  let adaPerubahan = false;
  for (const p of app.params) {
    const row = document.querySelector(`.param-row[data-nama="${CSS.escape(p.nama)}"]`);
    if (!row) continue;
    const btn = row.querySelector('.param-reset');
    const awal = nilaiAwalParam(p.nama);
    const beda = awal !== null && !samaNilai(p.nilai, awal);
    if (beda) adaPerubahan = true;
    if (btn) {
      const teksAwal = awal === null ? '' : `${teksNilaiInput(p, awal)}${p.satuan ? ' ' + p.satuan : ''}`;
      btn.disabled = !beda;
      btn.title = beda ? `Reset ${p.nama} ke ${teksAwal}` : `${p.nama} sudah di nilai awal`;
      btn.setAttribute('aria-label', beda ? `Reset ${p.nama} ke nilai awal ${teksAwal}` : `${p.nama} sudah di nilai awal`);
    }
  }
  const semua = $('reset-semua');
  if (semua) semua.disabled = !adaPerubahan;
}

function renderParams() {
  const wrap = $('params');
  wrap.innerHTML = '';
  wrap.classList.remove('params-masuk');
  void wrap.offsetWidth;
  wrap.classList.add('params-masuk');
  const hitung = $('param-count');
  if (!app.params.length) {
    if (hitung) hitung.textContent = '';
    const p = document.createElement('p');
    p.className = 'muted small';
    p.textContent = 'Tidak ada anotasi @param di berkas ini.';
    wrap.appendChild(p);
    perbaruiTombolReset();
    return;
  }
  const grupMap = petaGrup(app.sumber, app.params);
  const urutan = [];
  const isi = new Map();
  for (const p of app.params) {
    const g = grupMap[p.nama] || '';
    if (!isi.has(g)) { isi.set(g, []); urutan.push(g); }
    isi.get(g).push(p);
  }
  for (const g of urutan) {
    const daftar = isi.get(g);
    const sec = document.createElement('div');
    sec.className = 'param-group';
    sec.dataset.grup = g;
    const judul = document.createElement('h3');
    judul.className = 'param-group-title';
    const namaGrup = g || 'Umum';
    const labelGrup = (app.desain === GRAF_DESAIN && labelGrupGraf(g)) || namaGrup;
    judul.append(document.createTextNode(labelGrup.charAt(0).toUpperCase() + labelGrup.slice(1)));
    const jml = document.createElement('span');
    jml.className = 'param-group-count';
    jml.textContent = String(daftar.length);
    judul.appendChild(jml);
    sec.appendChild(judul);

    for (const p of daftar) {
      const row = document.createElement('div');
      row.className = 'param-row';
      row.dataset.nama = p.nama;

      const min = p.min !== undefined ? Number(p.min) : 0;
      const maks = p.maks !== undefined ? Number(p.maks) : Math.max(100, Math.abs(p.nilai) * 2 + 10);
      const step = p.langkah !== undefined ? Number(p.langkah) : (p.jenis === 'int' ? 1 : 0.25);

      const head = document.createElement('div');
      head.className = 'param-head';
      const label = document.createElement('label');
      label.htmlFor = `param-${p.nama}`;
      const labelTeks = (app.desain === GRAF_DESAIN && labelParamGraf(p.nama)) || formatLabelParam(p.nama);
      label.textContent = labelTeks;
      label.title = p.nama;

      const range = document.createElement('input');
      range.type = 'range';
      range.className = 'param-range';
      range.id = `param-${p.nama}`;
      range.dataset.nama = p.nama;
      range.min = String(min);
      range.max = String(maks);
      range.step = String(step);
      range.value = String(p.nilai);
      range.title = `${p.nama}: ${teksNilaiInput(p, p.nilai)}${p.satuan ? ' ' + p.satuan : ''} (rentang ${teksNilaiInput(p, min)}–${teksNilaiInput(p, maks)})`;
      range.setAttribute('aria-label', `Slider ${p.nama}${p.satuan ? ' dalam ' + p.satuan : ''}`);
      aturIsiSlider(range, min, maks, p.nilai);

      const num = document.createElement('input');
      num.type = 'text';
      num.className = 'param-number';
      num.id = `nilai-${p.nama}`;
      num.dataset.nama = p.nama;
      num.value = teksNilaiInput(p, p.nilai);
      num.inputMode = p.jenis === 'int' ? 'numeric' : 'decimal';
      num.autocomplete = 'off';
      num.spellcheck = false;
      num.setAttribute('aria-label', `Nilai ${p.nama}${p.satuan ? ' dalam ' + p.satuan : ''}`);
      num.title = `${p.nama} (${teksNilaiInput(p, min)}–${teksNilaiInput(p, maks)}${p.satuan ? ' ' + p.satuan : ''})`;

      const satuan = document.createElement('span');
      satuan.className = 'param-satuan';
      satuan.textContent = p.satuan || '';

      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'param-reset';
      reset.dataset.reset = p.nama;
      reset.appendChild(buatIkon('i-undo'));
      reset.title = `Reset ${p.nama} ke nilai awal`;
      reset.setAttribute('aria-label', `Reset ${p.nama} ke nilai awal`);
      head.append(label, range, num, satuan, reset);

      const err = document.createElement('p');
      err.className = 'param-error hidden';
      err.id = `galat-param-${p.nama}`;
      err.setAttribute('role', 'alert');

      range.addEventListener('input', () => {
        const v = range.valueAsNumber;
        num.value = teksNilaiInput(p, v);
        aturIsiSlider(range, min, maks, v);
        tampilkanGalatParam(row, '');
        app.dragging = true;
        app.antre = { nama: p.nama, nilai: v };
        clearTimeout(app.timer);
        app.timer = setTimeout(() => {
          const cepat = app.dragging && app.lastRebuildMs > 2000;
          flushAntre(cepat);
        }, 350);
      });
      range.addEventListener('change', () => {
        const v = range.valueAsNumber;
        num.value = teksNilaiInput(p, v);
        aturIsiSlider(range, min, maks, v);
        tampilkanGalatParam(row, '');
        app.dragging = false;
        app.antre = { nama: p.nama, nilai: v };
        clearTimeout(app.timer);
        flushAntre(false);
      });

      const commitNumber = () => {
        const teks = num.value.trim();
        const pesan = pesanValidasiParam(p, teks);
        if (pesan) {
          tampilkanGalatParam(row, pesan);
          return;
        }
        const v = uraiNilaiInput(teks);
        tampilkanGalatParam(row, '');
        range.value = String(v);
        aturIsiSlider(range, min, maks, v);
        num.value = teksNilaiInput(p, v);
        ajukanNilaiParam(p.nama, v);
      };
      num.addEventListener('change', commitNumber);
      num.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commitNumber(); }
        else if (e.key === 'Escape') { num.value = teksNilaiInput(p, p.nilai); tampilkanGalatParam(row, ''); num.blur(); }
      });
      num.addEventListener('input', () => {
        if (!err.classList.contains('hidden')) {
          const pesan = pesanValidasiParam(p, num.value.trim());
          if (!pesan) tampilkanGalatParam(row, '');
        }
      });

      reset.addEventListener('click', () => {
        if (app.sibuk) return;
        const awal = nilaiAwalParam(p.nama);
        if (awal === null) return;
        tampilkanGalatParam(row, '');
        range.value = String(awal);
        num.value = teksNilaiInput(p, awal);
        aturIsiSlider(range, min, maks, awal);
        ajukanNilaiParam(p.nama, awal);
      });

      row.append(head, err);
      sec.appendChild(row);
    }
    wrap.appendChild(sec);
  }
  if (hitung) hitung.textContent = `${app.params.length} parameter · ${urutan.length} grup`;
  perbaruiTombolReset();
  terapkanTandaAgen();
}

function syncOutputParam() {
  for (const p of app.params) {
    const row = document.querySelector(`.param-row[data-nama="${CSS.escape(p.nama)}"]`);
    if (!row) continue;
    const r = row.querySelector('input[type="range"]');
    const num = row.querySelector('.param-number');
    const min = r ? Number(r.min) : 0;
    const maks = r ? Number(r.max) : 100;
    if (r && document.activeElement !== r) {
      r.value = String(p.nilai);
      aturIsiSlider(r, min, maks, p.nilai);
    }
    if (num && document.activeElement !== num) num.value = teksNilaiInput(p, p.nilai);
    tampilkanGalatParam(row, '');
  }
  perbaruiTombolReset();
}

async function resetSemuaParams() {
  if (app.sibuk || !app.desain) return;
  const perlu = app.params.filter((p) => {
    const awal = nilaiAwalParam(p.nama);
    return awal !== null && !samaNilai(p.nilai, awal);
  });
  if (!perlu.length) return;
  app.sibuk = true;
  clearError();
  const resolusi = Number($('resolusi').value);
  showBusy(true, `Membangun… (resolusi ${resolusi}³) setelah reset ${perlu.length} parameter`, 'Reset semua');
  const t0 = performance.now();
  try {
    for (const p of perlu) {
      const awal = nilaiAwalParam(p.nama);
      const saved = pastikanOk(await apiPost('/api/param', { desain: app.desain, nama: p.nama, nilai: awal, hash_diharapkan: app.hash }));
      app.params = saved.params || app.params;
      app.sumber = saved.sumber || app.sumber;
      app.mtime = saved.mtime;
      app.ukuran = saved.ukuran;
      app.hash = saved.hash || app.hash;
    }
    sinkronGrafDariParams();
    syncOutputParam();
    await bangunUlang(resolusi, false, t0);
    app.lastRebuildMs = performance.now() - t0;
    $('build-info').dataset.rebuildMs = app.lastRebuildMs.toFixed(0);
  } catch (e) {
    showError(e);
    try {
      const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(app.desain)}`));
      app.params = data.params || [];
      app.sumber = data.sumber || app.sumber;
      app.mtime = data.mtime;
      app.ukuran = data.ukuran;
      app.hash = data.hash || '';
      renderParams();
      sinkronGrafDariParams();
    } catch (_) { /* biarkan galat pertama tampil */ }
  } finally {
    app.sibuk = false;
    showBusy(false);
    if (app.antre) {
      const c = app.dragging && app.lastRebuildMs > 2000;
      flushAntre(c);
    }
  }
}

// ---------- metrik / overlay ----------
function updateMetrik(j, ms, resolusi, cepat) {
  const m = j.metrik, mesh = j.mesh;
  document.body.dataset.desain = app.desain || '';
  document.body.dataset.resolusi = String(resolusi);
  document.body.dataset.volumeMm3 = String(m.volume_mm3);
  document.body.dataset.massaG = String(m.massa_g);
  document.body.dataset.segitiga = String(mesh.segitiga);
  document.body.dataset.tertutup = mesh.tertutup ? '1' : '0';
  document.body.dataset.tebalMinMm = String(m.tebal_dinding_min_mm);
  document.body.dataset.peringatan = (j.peringatan || []).map((w) => w.kode).join(',');

  const nama = $('hud-name');
  if (nama) {
    nama.textContent = namaBerkas(app.desain);
    nama.title = app.desain || '';
  }
  const crumb = $('crumb-file');
  if (crumb) {
    crumb.textContent = namaBerkas(app.desain);
    crumb.title = app.desain || '';
  }

  const trisEl = $('status-tris');
  if (trisEl) {
    trisEl.textContent = `${Number(mesh.segitiga).toLocaleString('id-ID')} tris`;
    trisEl.title = `Jumlah segitiga mesh: ${Number(mesh.segitiga).toLocaleString('id-ID')}`;
  }
  const bahanEl = $('status-bahan');
  if (bahanEl) {
    bahanEl.textContent = j.bahan || '—';
    bahanEl.title = `Bahan aktif: ${j.bahan || '—'}`;
  }

  const massa = $('massa');
  massa.textContent = `${angkaFormat(m.massa_g, 2)} g`;
  massa.dataset.nilai = String(m.massa_g);
  const vol = $('volume');
  vol.textContent = `${angkaFormat(m.volume_cm3, 2)} cm³`;
  vol.dataset.nilai = String(m.volume_cm3);
  vol.dataset.mm3 = String(m.volume_mm3);

  const st = $('status');
  const wadah = st.closest('.hud-status');
  if (wadah) wadah.classList.remove('is-warn', 'is-error');
  const warns = j.peringatan || [];
  if (warns.length) {
    const w = warns[0];
    // Status utama tetap kondisi mesh; peringatan resolusi tampil di segmen
    // peringatan agar manifold tetap terbaca (status bar jujur).
    if (mesh.tertutup && mesh.manifold) {
      st.textContent = 'Tertutup & manifold';
      st.dataset.nilai = 'ok';
    } else {
      st.textContent = 'Mesh tidak valid';
      st.dataset.nilai = 'error';
      if (wadah) wadah.classList.add('is-error');
    }
    if (wadah) wadah.classList.add('is-warn');
    const pesan = w.pesan || (w.kode === 'W_DINDING_TIPIS'
      ? `tebal minimum ${teksNilai(w.tebal_min_mm)} mm lebih kecil dari sel ${teksNilai(w.sel_mm)} mm`
      : `ukuran ${teksNilai(w.ukuran_mm)} mm lebih kecil dari batas sel ${teksNilai(w.sel_mm)} mm`);
    st.title = `${w.kode} — ${pesan}`;
    showWarning(`${w.kode} — ${pesan}. Naikkan resolusi ke ${w.resolusi_saran}³ (ekspor otomatis memakai resolusi saran).`);
  } else if (mesh.tertutup && mesh.manifold) {
    st.textContent = 'Tertutup & manifold';
    st.dataset.nilai = 'ok';
    st.title = 'Mesh tertutup dan manifold';
    showWarning('');
  } else {
    st.textContent = 'Mesh tidak valid';
    st.dataset.nilai = 'error';
    st.title = 'Mesh tidak valid (terbuka/tidak manifold)';
    if (wadah) wadah.classList.add('is-error');
    showWarning('');
  }

  const dimsEl = $('hud-dimensi');
  if (dimsEl && m.kotak_pembatas_mm) {
    const bb = m.kotak_pembatas_mm;
    const P = Number(bb.maks.x) - Number(bb.min.x);
    const L = Number(bb.maks.y) - Number(bb.min.y);
    const T = Number(bb.maks.z) - Number(bb.min.z);
    dimsEl.textContent = `P ${angkaFormat(P, 2)} × L ${angkaFormat(L, 2)} × T ${angkaFormat(T, 2)} mm`;
    dimsEl.dataset.panjang = String(P);
    dimsEl.dataset.lebar = String(L);
    dimsEl.dataset.tinggi = String(T);
    dimsEl.title = `Kotak pembatas — panjang ${angkaFormat(P, 2)} mm × lebar ${angkaFormat(L, 2)} mm × tinggi ${angkaFormat(T, 2)} mm`;
  }

  const tebalEl = $('hud-thickness');
  if (tebalEl) {
    const t = Number(m.tebal_dinding_min_mm);
    tebalEl.title = 'Ketebalan dinding minimum (aproksimasi SDF)';
    tebalEl.textContent = Number.isFinite(t) && t > 0 ? `${angkaFormat(t, 2)} mm` : '';
  }

  // Peringatan tambahan UI: tebal dinding < 2x voxel (perkiraan ukuran sel grid)
  let voxelWarn = '';
  let voxelMm = 0;
  if (m.kotak_pembatas_mm) {
    const bb = m.kotak_pembatas_mm;
    const P = Number(bb.maks.x) - Number(bb.min.x);
    const L = Number(bb.maks.y) - Number(bb.min.y);
    const T = Number(bb.maks.z) - Number(bb.min.z);
    const span = Math.max(P, L, T);
    const resNum = Math.max(8, Number(resolusi));
    voxelMm = span * (1 + 4 / resNum + 0.04) / resNum; // sama dengan padding grid inti (perkiraan tampilan)
    const tebal = Number(m.tebal_dinding_min_mm);
    document.body.dataset.voxelMm = voxelMm.toFixed(4);
    if (Number.isFinite(tebal) && tebal > 0 && tebal < 2 * voxelMm) {
      const resSaran = Math.min(160, Math.max(resNum + 1, Math.ceil(resNum * (voxelMm * 2.1) / tebal)));
      voxelWarn = `Tebal dinding ${angkaFormat(tebal, 2)} mm < 2× voxel (${angkaFormat(2 * voxelMm, 2)} mm). Naikkan resolusi ke ≥ ${resSaran}³ atau pertebal dinding.`;
      document.body.dataset.peringatanVoxel = '1';
    } else {
      document.body.dataset.peringatanVoxel = '0';
    }
  } else {
    document.body.dataset.peringatanVoxel = '0';
  }
  app.peringatanVoxel = voxelWarn;
  renderPeringatanHud();

  const sekarang = new Date();
  app.waktuBangunTerakhir = sekarang;
  const jam = sekarang.toLocaleTimeString('id-ID', { hour12: false });
  const infoBuild = $('build-info');
  infoBuild.textContent = `${formatDurasi(ms)} · ${resolusi}³${cepat ? ' cepat' : ''} · ${jam}`;
  infoBuild.title = `Terakhir dibangun ${sekarang.toLocaleString('id-ID')} (${formatDurasi(ms)}) — ${mesh.segitiga.toLocaleString('id-ID')} segitiga, ${j.bahan}`;
  infoBuild.dataset.rebuildMs = ms.toFixed(0);
  infoBuild.dataset.waktuBangun = sekarang.toISOString();
  const infoParam = $('param-info');
  const teksInfoParam = `${app.params.length} parameter · ${app.desain}`;
  infoParam.textContent = teksInfoParam;
  infoParam.title = teksInfoParam;
  document.title = `Flowform — ${namaBerkas(app.desain)}`;
}

// ---------- alur bangun ----------
async function bangunUlang(resolusi, cepat, t0) {
  const j = await apiPost('/api/bangun', { desain: app.desain, resolusi });
  pastikanOk(j);
  app.lastJson = j;
  await muatMesh({ fit: false });
  const ms = performance.now() - t0;
  updateMetrik(j, ms, resolusi, cepat);
  return j;
}

async function muatDesain(path) {
  if (app.sibuk) return;
  app.sibuk = true;
  clearError();
  showWarning('');
  showBusy(true, 'Membaca berkas dan menyiapkan parameter…', 'Memuat desain');
  const t0 = performance.now();
  const desainLama = app.desain;
  if (path === GRAF_DESAIN) {
    GRAF.kanvasAktif = true;
  } else {
    GRAF.kanvasAktif = false;
    GRAF.terapkanTertunda = false;
    clearTimeout(GRAF.terapkanTimer);
    GRAF.terapkanTimer = 0;
    perbaruiStatusGraf();
  }
  app.desain = path;
  renderTree();
  try {
    const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(path)}`));
    if (path !== app.desain) return;
    app.params = data.params || [];
    app.sumber = data.sumber || '';
    app.mtime = data.mtime;
    app.ukuran = data.ukuran;
    app.hash = data.hash || '';
    bersihkanTandaAgen();
    pastikanNilaiAwal(path, app.params);
    renderParams();
    if (path === GRAF_DESAIN) {
      sinkronGrafDariParams();
      perbaruiStatusGraf();
    }
    const res = Number($('resolusi').value);
    showBusy(true, `Membangun… (resolusi ${res}³)`, 'Membangun mesh');
    await bangunUlang(res, false, t0);
    app.lastRebuildMs = performance.now() - t0;
    if (window.matchMedia('(max-width: 699px)').matches) pilihTabSeluler('panel-right');
  } catch (e) {
    showError(e);
    if (desainLama && desainLama !== path) {
      app.desain = desainLama;
      renderTree();
    }
  } finally {
    app.sibuk = false;
    showBusy(false);
  }
}

async function flushAntre(cepat) {
  if (app.sibuk) return;
  const a = app.antre;
  if (!a) return;
  app.antre = null;
  app.sibuk = true;
  clearError();
  const resolusi = cepat ? 24 : Number($('resolusi').value);
  showBusy(true, cepat ? 'Membangun… (resolusi 24³, mode cepat) — lepaskan slider untuk resolusi penuh.' : `Membangun… (resolusi ${resolusi}³) — menulis ${a.nama} = ${teksNilai(a.nilai)}`, cepat ? 'Mode cepat' : 'Membangun ulang');
  const t0 = performance.now();
  try {
    const saved = pastikanOk(await apiPost('/api/param', { desain: app.desain, nama: a.nama, nilai: a.nilai, hash_diharapkan: app.hash }));
    app.params = saved.params || app.params;
    app.sumber = saved.sumber || app.sumber;
    app.mtime = saved.mtime;
    app.ukuran = saved.ukuran;
    app.hash = saved.hash || app.hash;
    sinkronGrafDariParams();
    syncOutputParam();
    await bangunUlang(resolusi, cepat, t0);
    app.lastRebuildMs = performance.now() - t0;
    $('build-info').dataset.rebuildMs = app.lastRebuildMs.toFixed(0);
  } catch (e) {
    showError(e);
    try {
      const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(app.desain)}`));
      app.params = data.params || [];
      app.sumber = data.sumber || app.sumber;
      app.mtime = data.mtime;
      app.ukuran = data.ukuran;
      app.hash = data.hash || '';
      renderParams();
    } catch (_) { /* biarkan galat pertama tampil */ }
  } finally {
    app.sibuk = false;
    showBusy(false);
    if (app.antre) {
      const c = app.dragging && app.lastRebuildMs > 2000;
      flushAntre(c);
    }
  }
}

async function aksiGenerate() {
  if (app.sibuk || !app.desain) return;
  if (GRAF.kanvasAktif && GRAF.terapkanTertunda) {
    clearTimeout(GRAF.terapkanTimer);
    GRAF.terapkanTimer = 0;
    const ok = await terapkanGrafKeKanvas({ cepat: false });
    return ok ? app.lastJson : null;
  }
  app.sibuk = true;
  clearError();
  const res = Number($('resolusi').value);
  showBusy(true, `Membangun… (resolusi ${res}³)`, 'Generate Mesh');
  const t0 = performance.now();
  try {
    const j = await bangunUlang(res, false, t0);
    app.lastRebuildMs = performance.now() - t0;
    const p = await apiGet(`/api/pantau?desain=${encodeURIComponent(app.desain)}`);
    if (p && p.ok) { app.mtime = p.mtime; app.ukuran = p.ukuran; }
    return j;
  } catch (e) {
    showError(e);
  } finally {
    app.sibuk = false;
    showBusy(false);
  }
  return null;
}

async function aksiEkspor() {
  if (app.sibuk || !app.desain) return;
  if (GRAF.kanvasAktif && GRAF.terapkanTertunda) {
    clearTimeout(GRAF.terapkanTimer);
    GRAF.terapkanTimer = 0;
    const ok = await terapkanGrafKeKanvas({ cepat: false });
    if (!ok) return;
  }
  app.sibuk = true;
  clearError();
  const format = $('format').value;
  const resPilihan = Number($('resolusi').value);
  // Render akhir: bila ada peringatan fitur di bawah resolusi, ekspor otomatis
  // memakai resolusi_saran; pratinjau 64^3 tetap mode cepat.
  const warns = (app.lastJson && app.lastJson.peringatan) || [];
  const wNaik = warns.find((w) => w && Number(w.resolusi_saran) > resPilihan);
  const resEkspor = wNaik ? Number(wNaik.resolusi_saran) : resPilihan;
  showBusy(true, `Mengekspor mesh sebagai ${format.toUpperCase()}…`, 'Ekspor');
  const t0 = performance.now();
  try {
    const j = pastikanOk(await apiPost('/api/ekspor', {
      desain: app.desain,
      resolusi: resEkspor,
      format,
    }));
    const ms = performance.now() - t0;
    const f = j.berkas || {};
    const namaFile = f.path ? f.path.split('/').pop() : 'berkas';
    const catatanRes = resEkspor !== resPilihan ? ` (dinaikkan dari ${resPilihan}³)` : '';
    $('export-info').textContent = `${namaFile} · ${Number(f.byte || 0).toLocaleString('id-ID')} byte · ${resEkspor}³${catatanRes} · ${formatDurasi(ms)}`;
    document.body.dataset.eksporResolusi = String(resEkspor);
    const link = $('download-link');
    link.href = `/api/unduh?format=${encodeURIComponent(format)}`;
    const span = link.querySelector('span');
    if (span) span.textContent = `Unduh ${namaFile}`;
    link.classList.remove('hidden');
    document.body.dataset.eksporFormat = format;
    document.body.dataset.eksporByte = String(f.byte || 0);
  } catch (e) {
    showError(e);
  } finally {
    app.sibuk = false;
    showBusy(false);
  }
}

// ---------- pengawas berkas (polling) ----------
function terapkanTandaAgen() {
  const set = new Set((app.agen && app.agen.parameterBerubah) || []);
  document.querySelectorAll('#params .param-row').forEach((row) => {
    const ya = set.has(row.dataset.nama);
    row.classList.toggle('diubah-agen', ya);
    if (ya) row.dataset.diubahAgen = '1'; else delete row.dataset.diubahAgen;
  });
  const ada = set.size > 0 && app.agen && app.agen.diubah;
  const banner = $('agen-banner'), teks = $('agen-banner-teks'), undoBox = $('agen-undo-box'), undoTeks = $('agen-undo-teks');
  if (banner && !banner.classList.contains('konflik')) banner.classList.toggle('hidden', !ada);
  if (teks && banner && !banner.classList.contains('konflik')) teks.textContent = ada ? `Diubah oleh agen: ${[...set].join(', ')}` : '';
  if (undoBox) undoBox.classList.toggle('hidden', !ada);
  if (undoTeks) undoTeks.textContent = ada ? `Diubah oleh agen: ${set.size} parameter` : '';
}
function bersihkanTandaAgen() {
  if (!app.agen) return;
  app.agen.diubah = null;
  app.agen.parameterBerubah = [];
  const b = $('agen-banner');
  if (b) b.classList.remove('konflik');
  terapkanTandaAgen();
}
function catatPerubahanAgen(paramsLama, paramsBaru, desain) {
  if (app.agen.mengurungkan) return [];
  const petaLama = new Map((paramsLama || []).map((p) => [p.nama, Number(p.nilai)]));
  const berubah = [];
  for (const p of paramsBaru || []) {
    if (petaLama.has(p.nama) && Math.abs(Number(p.nilai) - petaLama.get(p.nama)) > 1e-9) berubah.push(p.nama);
  }
  app.agen.diubah = berubah.length ? { desain, parameterBerubah: berubah } : null;
  app.agen.parameterBerubah = berubah;
  const b = $('agen-banner');
  if (b) b.classList.remove('konflik');
  terapkanTandaAgen();
  if (berubah.length) muatAktivitasAgen();
  return berubah;
}
function mulaiPantau() {
  setInterval(async () => {
    if (!app.desain || app.sibuk || app.dragging || document.hidden || app.agen.mengurungkan) return;
    try {
      const p = await apiGet(`/api/pantau?desain=${encodeURIComponent(app.desain)}`);
      if (!p.ok || app.agen.mengurungkan) return;
      if ((p.mtime && p.mtime !== app.mtime) || (p.ukuran && p.ukuran !== app.ukuran)) {
        const fokus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.param-number');
        if (fokus) {
          const b = $('agen-banner'), t = $('agen-banner-teks');
          if (b && t) {
            b.classList.remove('hidden');
            b.classList.add('konflik');
            t.textContent = 'Berkas diubah di luar UI saat Anda mengedit angka — muat ulang ditunda agar ketikan tidak tertimpa.';
          }
          return;
        }
        app.sibuk = true;
        clearError();
        showBusy(true, 'Berkas diubah — memuat ulang & pratinjau…', 'Memuat ulang');
        try {
          const paramsLama = app.params.slice();
          const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(app.desain)}`));
          if (app.agen.mengurungkan) { app.sibuk = false; showBusy(false); return; }
          app.params = data.params || [];
          app.sumber = data.sumber || '';
          app.mtime = data.mtime;
          app.ukuran = data.ukuran;
          app.hash = data.hash || '';
          renderParams();
          catatPerubahanAgen(paramsLama, app.params, app.desain);
          const t0 = performance.now();
          const prev = Number($('resolusi').value) || 64;
          await bangunUlang(Math.min(24, prev), true, t0);
          app.lastRebuildMs = performance.now() - t0;
        } catch (e) {
          showError(e);
        } finally {
          app.sibuk = false;
          showBusy(false);
        }
      }
    } catch (_) { /* server mungkin berhenti; abaikan polling berikutnya */ }
  }, 1000);
  muatStatusAgen();
  muatAktivitasAgen();
}

// ---------- panel Aktivitas Agen (tanpa chat) ----------
function barisStatus(label, nilai, aktif) {
  const d = document.createElement('div');
  d.className = 'agen-baris';
  const a = document.createElement('span');
  a.textContent = label;
  const b = document.createElement('span');
  b.textContent = nilai;
  if (aktif === true) b.classList.add('ya');
  else if (aktif === false) b.classList.add('tidak');
  d.append(a, b);
  return d;
}
async function muatStatusAgen() {
  const wadah = $('agen-status');
  if (!wadah) return;
  try {
    const d = await apiGet('/api/agen/status');
    if (!d || d.ok !== true) return;
    const o = d.opencode || {}, c = d.claude || {};
    wadah.textContent = '';
    wadah.append(
      barisStatus('OpenCode', o.ada ? `ya${o.versi ? ' · ' + o.versi : ''}` : 'tidak', !!o.ada),
      barisStatus('Claude Code', c.ada ? `ya${c.versi ? ' · ' + c.versi : ''}` : 'tidak', !!c.ada),
      barisStatus('Skill terpasang', d.skill && d.skill.terpasang ? 'ya' : 'tidak', !!(d.skill && d.skill.terpasang)),
      barisStatus('MCP terdaftar', d.mcp && d.mcp.terdaftar ? 'ya' : 'tidak', !!(d.mcp && d.mcp.terdaftar)),
    );
    const ring = $('agen-ringkas');
    if (ring) ring.textContent = d.mcp && d.mcp.terdaftar ? 'MCP aktif' : 'MCP belum';
  } catch (_) { /* server lama tanpa API agen */ }
}
function muatAktivitasAgen() {
  const ul = $('agen-aktivitas');
  if (!ul) return;
  apiGet('/api/agen/aktivitas').then((d) => {
    if (!d || d.ok !== true) return;
    const daftar = (d.aktivitas || []).slice(-30).reverse();
    ul.textContent = '';
    if (!daftar.length) {
      const li = document.createElement('li');
      li.className = 'agen-kosong';
      li.textContent = 'Belum ada aktivitas agen.';
      ul.appendChild(li);
      return;
    }
    for (const a of daftar) {
      const li = document.createElement('li');
      li.className = a.status === 'galat' ? 'galat' : 'ok';
      const atas = document.createElement('div');
      atas.className = 'agen-atas';
      const alat = document.createElement('span');
      alat.className = 'agen-alat';
      alat.textContent = a.perangkat || '—';
      alat.title = a.perangkat || '';
      const waktu = document.createElement('span');
      waktu.className = 'agen-waktu';
      waktu.textContent = (a.waktu || '').slice(11, 19);
      atas.append(alat, waktu);
      const ring = document.createElement('div');
      ring.className = 'agen-ringkas';
      ring.textContent = a.ringkasan || '';
      const hasil = document.createElement('div');
      hasil.className = 'agen-hasil';
      const st = document.createElement('span');
      st.className = 'agen-status-teks';
      st.textContent = a.status === 'galat' ? `galat${a.kode ? ' ' + a.kode : ''}` : 'ok';
      const dur = document.createElement('span');
      dur.textContent = `${a.durasi_ms ?? 0} ms`;
      const byte = document.createElement('span');
      byte.textContent = `${a.keluaran_byte ?? 0} B`;
      hasil.append(st, dur, byte);
      li.append(atas, ring, hasil);
      ul.appendChild(li);
    }
  }).catch(() => {});
}
async function mintaPasangAgen(agen) {
  try {
    const d = pastikanOk(await apiPost('/api/agen/pasang', { agen, dry_run: true }));
    app.agen.pasangTarget = agen;
    const pre = $('agen-ringkasan');
    if (pre) {
      pre.textContent = [(d.ringkasan || []).join('\n'), d.skill_output ? String(d.skill_output).trim() : '']
        .filter(Boolean).join('\n');
    }
    const box = $('agen-konfirmasi');
    if (box) box.classList.remove('hidden');
  } catch (e) { showError(e); }
}
async function konfirmasiPasangAgen() {
  const agen = app.agen.pasangTarget;
  if (!agen) return;
  try {
    const d = pastikanOk(await apiPost('/api/agen/pasang', { agen }));
    const box = $('agen-konfirmasi');
    if (box) box.classList.add('hidden');
    app.agen.pasangTarget = null;
    muatStatusAgen();
    muatAktivitasAgen();
    if (d && d.perubahan === false) showToast({ kode: 'AGEN', pesan: 'Pemasangan sudah sesuai; tidak ada perubahan.', jenis: 'warn', durasi: 3500 });
  } catch (e) { showError(e); }
}
async function urungkanAgen() {
  const d = app.agen.diubah;
  if (!d || !app.hash) return;
  app.agen.mengurungkan = true;
  try {
    const r = await apiPost('/api/agen/urungkan', { desain: d.desain, hash_diharapkan: app.hash });
    pastikanOk(r);
    bersihkanTandaAgen();
    // tunggu muat-ulang pratinjau yang mungkin masih berjalan selesai dulu
    for (let i = 0; i < 1200 && app.sibuk; i++) await new Promise((res) => setTimeout(res, 50));
    await muatDesain(app.desain);
  } catch (e) {
    if (e.kode === 'E_KONFLIK') {
      const b = $('agen-banner'), t = $('agen-banner-teks');
      if (b && t) {
        b.classList.remove('hidden');
        b.classList.add('konflik');
        t.textContent = 'Urungkan dibatalkan: berkas berubah lagi. Muat ulang dulu.';
      }
    }
    showError(e);
  } finally {
    app.agen.mengurungkan = false;
  }
}
function pasangAgenUI() {
  const bO = $('agen-pasang-opencode'), bC = $('agen-pasang-claude'), bY = $('agen-ya'), bB = $('agen-batal');
  const bU1 = $('btn-urungkan'), bU2 = $('btn-urungkan-inspector');
  if (bO) bO.addEventListener('click', () => mintaPasangAgen('opencode'));
  if (bC) bC.addEventListener('click', () => mintaPasangAgen('claude'));
  if (bY) bY.addEventListener('click', konfirmasiPasangAgen);
  if (bB) bB.addEventListener('click', () => {
    app.agen.pasangTarget = null;
    const box = $('agen-konfirmasi');
    if (box) box.classList.add('hidden');
  });
  if (bU1) bU1.addEventListener('click', urungkanAgen);
  if (bU2) bU2.addEventListener('click', urungkanAgen);
  app.agen.timerStatus = setInterval(() => { if (!document.hidden) muatStatusAgen(); }, 1000);
  app.agen.timerAktivitas = setInterval(() => { if (!document.hidden) muatAktivitasAgen(); }, 1000);
}

// ---------- kontrol tampilan ----------
function pilihTabKiri(target) {
  document.querySelectorAll('.left-tab').forEach((b) => {
    const aktif = b.getAttribute('aria-controls') === target;
    b.classList.toggle('aktif', aktif);
    b.setAttribute('aria-selected', aktif ? 'true' : 'false');
    b.tabIndex = aktif ? 0 : -1;
  });
  document.querySelectorAll('.left-pane').forEach((p) => {
    const aktif = p.id === target;
    p.classList.toggle('aktif', aktif);
    if (aktif) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');
  });
  if (target === 'pane-komunitas') requestAnimationFrame(() => posisikanPilFilter(false));
  if (target === 'pane-chat') requestAnimationFrame(() => gulirChat());
}
function bukaSidebarKiri() {
  if (!layout.leftCollapsed) return;
  layout.leftCollapsed = false;
  terapkanTataLetak();
  simpanTataLetak();
}
function pasangTabKiri() {
  const tabs = Array.from(document.querySelectorAll('.left-tab'));
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => {
      bukaSidebarKiri();
      pilihTabKiri(b.getAttribute('aria-controls'));
    });
    b.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      let target = i;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') target = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') target = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') target = 0;
      else target = tabs.length - 1;
      bukaSidebarKiri();
      tabs[target].focus();
      pilihTabKiri(tabs[target].getAttribute('aria-controls'));
    });
  });
  pilihTabKiri('pane-berkas');
}

function pasangPengaturan() {
  const btn = $('btn-settings');
  const pop = $('settings-popover');
  const tutup = $('btn-settings-close');
  if (!btn || !pop) return;
  const atur = (buka) => {
    pop.classList.toggle('hidden', !buka);
    btn.setAttribute('aria-expanded', buka ? 'true' : 'false');
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    atur(pop.classList.contains('hidden'));
  });
  if (tutup) tutup.addEventListener('click', () => { atur(false); btn.focus(); });
  document.addEventListener('pointerdown', (e) => {
    if (pop.classList.contains('hidden')) return;
    if (!pop.contains(e.target) && !btn.contains(e.target)) atur(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.classList.contains('hidden')) { atur(false); btn.focus(); }
  });
}

function pilihTabSeluler(target) {
  const panels = { 'panel-right': $('panel-right'), 'panel-left': $('panel-left') };
  for (const [id, el] of Object.entries(panels)) {
    if (el) el.classList.toggle('mobile-aktif', id === target);
  }
  document.querySelectorAll('.mobile-tab').forEach((b) => {
    const aktif = b.dataset.panel === target;
    b.classList.toggle('aktif', aktif);
    b.setAttribute('aria-pressed', aktif ? 'true' : 'false');
  });
}
function pasangTabSeluler() {
  document.querySelectorAll('.mobile-tab').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.pane) pilihTabKiri(b.dataset.pane);
      pilihTabSeluler(b.dataset.panel);
    });
  });
  pilihTabSeluler('panel-right');
}

function pasangKontrolTampilan() {
  const btnWire = $('view-wireframe');
  const btnEdges = $('view-edges');
  const btnRotate = $('view-rotate');
  if (btnWire) {
    btnWire.addEventListener('click', () => {
      app.wireframe = !app.wireframe;
      btnWire.setAttribute('aria-pressed', app.wireframe ? 'true' : 'false');
      if (meshObj) meshObj.material.wireframe = app.wireframe;
    });
  }
  if (btnEdges) {
    btnEdges.addEventListener('click', () => {
      app.edges = !app.edges;
      btnEdges.setAttribute('aria-pressed', app.edges ? 'true' : 'false');
      bangunGarisTepi();
    });
  }
  if (btnRotate) {
    btnRotate.addEventListener('click', () => {
      app.autoRotate = !app.autoRotate;
      btnRotate.setAttribute('aria-pressed', app.autoRotate ? 'true' : 'false');
    });
  }
  for (const [id, jenis] of [['view-front', 'depan'], ['view-top', 'atas'], ['view-right', 'kanan'], ['view-iso', 'isometrik'], ['view-fit', 'fit']]) {
    const b = $(id);
    if (b) b.addEventListener('click', () => aturKamera(jenis));
  }
}

// ---------- Graf Node ala Houdini ----------
const GRAF_TIPE = {
  box: { label: 'Kotak', inputs: 0, params: [
    ['w', 'Lebar', 60, 0.5, 1, 500, 'mm'],
    ['d', 'Kedalaman', 40, 0.5, 1, 500, 'mm'],
    ['h', 'Tinggi', 30, 0.5, 1, 500, 'mm'],
  ] },
  cyl: { label: 'Silinder', inputs: 0, params: [
    ['r', 'Radius', 20, 0.5, 1, 400, 'mm'],
    ['h', 'Tinggi', 50, 0.5, 1, 800, 'mm'],
  ] },
  sphere: { label: 'Bola', inputs: 0, params: [['r', 'Radius', 18, 0.5, 1, 400, 'mm']] },
  geser: { label: 'Geser', inputs: 1, params: [
    ['dx', 'dX', 0, 0.5, -500, 500, 'mm'],
    ['dy', 'dY', 0, 0.5, -500, 500, 'mm'],
    ['dz', 'dZ', 20, 0.5, -500, 500, 'mm'],
  ] },
  ulang: { label: 'Ulang', inputs: 1, params: [
    ['nx', 'N X', 3, 1, 1, 20, ''],
    ['ny', 'N Y', 1, 1, 1, 20, ''],
    ['nz', 'N Z', 1, 1, 1, 20, ''],
    ['sx', 'Spasi X', 20, 0.5, 0.5, 200, 'mm'],
    ['sy', 'Spasi Y', 20, 0.5, 0.5, 200, 'mm'],
    ['sz', 'Spasi Z', 20, 0.5, 0.5, 200, 'mm'],
  ] },
  gabung: { label: 'Gabung', inputs: 2, params: [] },
  kurang: { label: 'Kurang', inputs: 2, params: [] },
};
const GRAF_DESAIN = '.flowform/graf.alir';
const GRAF = {
  nodes: [
    { id: 'n1', type: 'box', x: 70, y: 70, params: { w: 60, d: 40, h: 30 }, bypass: false },
    { id: 'n2', type: 'sphere', x: 70, y: 220, params: { r: 18 }, bypass: false },
    { id: 'n3', type: 'gabung', x: 370, y: 145, params: {}, bypass: false },
  ],
  edges: [
    { from: 'n1', to: 'n3', input: 0 },
    { from: 'n2', to: 'n3', input: 1 },
  ],
  selected: null,
  connectMode: false,
  connectFrom: null,
  drag: null,
  seq: 4,
  kode: '',
  fxTerakhir: 0,
  kanvasAktif: false,
  terapkanTimer: 0,
  terapkanTertunda: false,
  terapkanCepat: true,
};
function paramGrafMeta(tipe, key) {
  const row = (GRAF_TIPE[tipe].params || []).find((x) => x[0] === key);
  if (!row) return { key, label: key, def: 1, langkah: 1, min: 1, maks: 100, satuan: '', int: false };
  return { key: row[0], label: row[1], def: row[2], langkah: row[3], min: row[4], maks: row[5], satuan: row[6] || '', int: row[0].startsWith('n') };
}
function namaParamGraf(id, key) { return `n_${id}_${key}`; }
function labelParamGraf(nama) {
  for (const n of GRAF.nodes) {
    const tipe = GRAF_TIPE[n.type];
    if (!tipe) continue;
    for (const row of tipe.params || []) {
      if (namaParamGraf(n.id, row[0]) === nama) return `${tipe.label} ${row[1]}`;
    }
  }
  return '';
}
function formatLabelParam(nama) {
  const s = String(nama || '');
  let hasil = '';
  let kapital = true;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 95) {
      hasil += ' ';
      kapital = true;
    } else {
      let ch = s[i];
      if (kapital && c >= 97 && c <= 122) ch = String.fromCharCode(c - 32);
      hasil += ch;
      kapital = false;
    }
  }
  return hasil;
}
function labelGrupGraf(g) {
  const m = /^graf-(.+)$/.exec(g || '');
  if (!m) return '';
  const n = nodeGraf(m[1]);
  const tipe = n && GRAF_TIPE[n.type];
  return tipe ? `${tipe.label} · ${n.id}` : '';
}

function nodeGraf(id) { return GRAF.nodes.find((n) => n.id === id) || null; }
function svgBuat(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  return el;
}
function ringkasParamGraf(n) {
  const p = n.params || {};
  if (n.type === 'box') return `${p.w}×${p.d}×${p.h} mm`;
  if (n.type === 'cyl') return `r ${p.r} · h ${p.h}`;
  if (n.type === 'sphere') return `r ${p.r}`;
  if (n.type === 'geser') return `${p.dx}, ${p.dy}, ${p.dz}`;
  if (n.type === 'ulang') return `${p.nx}×${p.ny}×${p.nz} · ${p.sx}/${p.sy}/${p.sz}`;
  if (n.type === 'gabung') return 'A + B';
  if (n.type === 'kurang') return 'A − B';
  return '';
}

function renderGrafProperti() {
  const box = $('graph-props');
  if (!box) return;
  box.innerHTML = '';
  const n = GRAF.selected ? nodeGraf(GRAF.selected) : null;
  if (!n) return;
  const tipe = GRAF_TIPE[n.type];
  const judul = document.createElement('div');
  judul.className = 'graph-prop';
  const label = document.createElement('span');
  label.textContent = 'Node';
  const nilai = document.createElement('strong');
  nilai.textContent = `${tipe.label} · ${n.id}`;
  judul.append(label, nilai);
  box.appendChild(judul);
  if (tipe.inputs > 0) {
    const toggle = document.createElement('label');
    toggle.className = 'graph-prop-toggle';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!n.bypass;
    cb.setAttribute('aria-label', `Lewati node ${tipe.label} ${n.id}`);
    cb.addEventListener('change', () => {
      n.bypass = cb.checked;
      renderGraf();
      generateAlirGraf();
      jadwalkanTerapkanGraf();
    });
    const teks = document.createElement('span');
    teks.textContent = 'Lewati (teruskan input pertama)';
    toggle.append(cb, teks);
    box.appendChild(toggle);
  }
  for (const [key, teks, , langkah, min, maks, satuan] of tipe.params) {
    const meta = paramGrafMeta(n.type, key);
    const row = document.createElement('label');
    row.className = 'graph-prop';
    const span = document.createElement('span');
    span.textContent = satuan ? `${teks} (${satuan})` : teks;
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(meta.langkah || (meta.int ? 1 : 0.5));
    input.min = String(meta.min);
    input.max = String(meta.maks);
    input.value = n.params[key];
    input.setAttribute('aria-label', `${teks} untuk node ${tipe.label}`);
    input.title = `${teks} ${min}–${maks}${satuan ? ' ' + satuan : ''}`;
    input.addEventListener('change', () => {
      let v = Number(input.value);
      if (Number.isFinite(v)) {
        v = jepit(v, meta.min, meta.maks);
        if (meta.int) v = Math.round(v);
        n.params[key] = v;
      }
      input.value = n.params[key];
      renderGraf();
      generateAlirGraf();
      jadwalkanTerapkanGraf();
    });
    row.append(span, input);
    box.appendChild(row);
  }
}

function renderGrafFx(waktu) {
  const layer = $('graph-fx-layer');
  if (!layer) return;
  layer.innerHTML = '';
  if (!PLUGIN.efek.length) return;
  const items = [];
  const konteks = { edges: GRAF.edges, getNode: nodeGraf, waktu: Number.isFinite(waktu) ? waktu : 0, selected: GRAF.selected };
  for (const ef of PLUGIN.efek) {
    if (!ef || typeof ef.render !== 'function') continue;
    let hasil;
    try { hasil = ef.render(konteks); } catch (_) { continue; }
    if (!Array.isArray(hasil)) continue;
    for (const it of hasil) {
      if (it) items.push(it);
      if (items.length >= 360) break;
    }
    if (items.length >= 360) break;
  }
  if (!items.length) return;
  const tags = new Set(['path', 'circle', 'line', 'polyline', 'polygon', 'rect', 'ellipse']);
  const izinAtribut = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'opacity', 'fill', 'stroke', 'stroke-width', 'transform']);
  const frag = document.createDocumentFragment();
  for (const it of items) {
    const tag = String(it.tag || 'path').toLowerCase();
    if (!tags.has(tag)) continue;
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [kunci, nilai] of Object.entries(it)) {
      if (kunci === 'tag') continue;
      if (kunci === 'kelas' || kunci === 'class') {
        const kls = String(nilai || '').trim();
        if (/^[A-Za-z0-9 _-]+$/.test(kls)) el.setAttribute('class', kls);
        continue;
      }
      if (!izinAtribut.has(kunci)) continue;
      if (kunci === 'opacity' || kunci === 'stroke-width') {
        const num = Number(nilai);
        if (Number.isFinite(num)) el.setAttribute(kunci, String(Math.max(0, Math.min(1, num))));
        continue;
      }
      if (kunci === 'fill' || kunci === 'stroke') {
        const warna = String(nilai || '');
        if (/^[#A-Za-z0-9(),.% -]+$/.test(warna)) el.setAttribute(kunci, warna);
        continue;
      }
      el.setAttribute(kunci, String(nilai));
    }
    frag.appendChild(el);
  }
  layer.appendChild(frag);
}

function renderGraf() {
  const svg = $('graph-canvas');
  if (!svg) return;
  svg.innerHTML = '';
  const defs = svgBuat('defs');
  const pat = svgBuat('pattern', { id: 'graph-grid-pat', width: 20, height: 20, patternUnits: 'userSpaceOnUse' });
  pat.appendChild(svgBuat('path', { d: 'M 20 0 L 0 0 0 20', class: 'graph-grid', fill: 'none' }));
  const patMayor = svgBuat('pattern', { id: 'graph-grid-mayor-pat', width: 100, height: 100, patternUnits: 'userSpaceOnUse' });
  patMayor.appendChild(svgBuat('path', { d: 'M 100 0 L 0 0 0 100', class: 'graph-grid-mayor', fill: 'none' }));
  defs.append(pat, patMayor);
  svg.appendChild(defs);
  svg.appendChild(svgBuat('rect', { width: 920, height: 540, fill: 'url(#graph-grid-pat)' }));
  svg.appendChild(svgBuat('rect', { width: 920, height: 540, fill: 'url(#graph-grid-mayor-pat)' }));

  for (const e of GRAF.edges) {
    const a = nodeGraf(e.from), b = nodeGraf(e.to);
    if (!a || !b) continue;
    const x1 = a.x + 150, y1 = a.y + 34;
    const x2 = b.x, y2 = b.y + 24 + (e.input || 0) * 18;
    const dx = Math.max(44, Math.abs(x2 - x1) * 0.5);
    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    const terkait = GRAF.selected && (e.from === GRAF.selected || e.to === GRAF.selected);
    svg.appendChild(svgBuat('path', { d, class: 'gedge' + (terkait ? ' terkait' : '') }));
  }
  svg.appendChild(svgBuat('g', { id: 'graph-fx-layer', class: 'graph-fx' }));
  for (const n of GRAF.nodes) {
    const t = GRAF_TIPE[n.type];
    const g = svgBuat('g', {
      class: 'gnode' + (GRAF.selected === n.id ? ' selected' : '') + (n.bypass ? ' bypass' : ''),
      'data-node-id': n.id,
      transform: `translate(${n.x},${n.y})`,
    });
    g.appendChild(svgBuat('rect', { class: 'node-box', width: 150, height: 68, rx: 2 }));
    g.appendChild(svgBuat('line', { class: 'node-rule', x1: 8, y1: 26, x2: 142, y2: 26 }));
    const title = svgBuat('text', { class: 'node-title', x: 10, y: 18 });
    title.textContent = t.label;
    g.appendChild(title);
    const meta = svgBuat('text', { class: 'node-meta', x: 10, y: 34 });
    meta.textContent = ringkasParamGraf(n);
    g.appendChild(meta);
    if (n.bypass && t.inputs > 0) {
      const bp = svgBuat('text', { class: 'node-bypass-tag', x: 140, y: 18, 'text-anchor': 'end' });
      bp.textContent = 'LEWATI';
      g.appendChild(bp);
    }
    for (let i = 0; i < t.inputs; i++) {
      g.appendChild(svgBuat('circle', { class: 'port port-in', cx: 0, cy: 24 + i * 18, r: 4 }));
    }
    g.appendChild(svgBuat('circle', { class: 'port port-out', cx: 150, cy: 34, r: 4 }));
    svg.appendChild(g);
  }
  renderGrafFx(performance.now());
  const count = $('graf-count');
  if (count) count.textContent = `${GRAF.nodes.length} simpul`;
  const sum = $('graf-summary');
  if (sum) sum.textContent = `Simpul: ${GRAF.nodes.length}\nKoneksi: ${GRAF.edges.length}\nDilewati: ${GRAF.nodes.filter((n) => n.bypass).length}\nKeluaran: ${GRAF.nodes.filter((n) => !GRAF.edges.some((e) => e.from === n.id)).map((n) => n.id).join(', ') || '—'}`;
  const sel = GRAF.selected ? nodeGraf(GRAF.selected) : null;
  const by = $('graph-bypass');
  if (by) {
    const bs = !!(sel && GRAF_TIPE[sel.type].inputs > 0);
    by.disabled = !bs;
    by.setAttribute('aria-pressed', sel && sel.bypass ? 'true' : 'false');
    by.textContent = sel && sel.bypass ? 'Lewati: aktif' : 'Lewati';
  }
  const del = $('graph-delete');
  if (del) del.disabled = !sel;
  renderGrafProperti();
}

function tambahNodeGraf(type) {
  const t = GRAF_TIPE[type];
  if (!t) return;
  const id = `n${GRAF.seq++}`;
  const params = {};
  for (const [key, , awal] of t.params) params[key] = awal;
  const x = 60 + ((GRAF.nodes.length * 37) % 520);
  const y = 50 + ((GRAF.nodes.length * 53) % 360);
  GRAF.nodes.push({ id, type, x, y, params, bypass: false });
  GRAF.selected = id;
  renderGraf();
  generateAlirGraf();
  jadwalkanTerapkanGraf();
}
function hubungkanGraf(from, to) {
  if (!from || !to || from === to) return;
  const target = nodeGraf(to);
  const t = GRAF_TIPE[target.type];
  if (!t.inputs) return;
  const sudah = GRAF.edges.filter((e) => e.to === to);
  if (sudah.some((e) => e.from === from)) return;
  if (sudah.length >= t.inputs) return;
  const terpakai = new Set(sudah.map((e) => e.input));
  let input = 0;
  while (terpakai.has(input)) input++;
  GRAF.edges.push({ from, to, input });
  renderGraf();
  generateAlirGraf();
  jadwalkanTerapkanGraf();
}
function hapusNodeGraf() {
  if (!GRAF.selected) return;
  const id = GRAF.selected;
  GRAF.nodes = GRAF.nodes.filter((n) => n.id !== id);
  GRAF.edges = GRAF.edges.filter((e) => e.from !== id && e.to !== id);
  GRAF.selected = null;
  GRAF.connectFrom = null;
  renderGraf();
  generateAlirGraf();
  jadwalkanTerapkanGraf();
}
function aturBypassGraf() {
  const n = GRAF.selected ? nodeGraf(GRAF.selected) : null;
  if (!n || !GRAF_TIPE[n.type].inputs) return;
  n.bypass = !n.bypass;
  renderGraf();
  generateAlirGraf();
  jadwalkanTerapkanGraf();
}

function buatKodeAlirGraf() {
  const nodes = GRAF.nodes;
  if (!nodes.length) return '# Graf kosong. Tambahkan node lalu hubungkan.';
  const inc = new Map(nodes.map((n) => [n.id, []]));
  for (const e of GRAF.edges) if (inc.has(e.to)) inc.get(e.to).push(e);
  for (const arr of inc.values()) arr.sort((a, b) => (a.input || 0) - (b.input || 0));
  const varName = (id) => `n_${String(id).replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const lines = ['# Dihasilkan oleh Node Graph Flowform', 'impor "../lib/ff_alir.alir";', '', 'ff_bahan("PET");', ''];
  const visited = new Set();
  const stack = new Set();
  const f = (v) => Number(v || 0).toFixed(2);
  function emit(id) {
    if (visited.has(id)) return varName(id);
    if (stack.has(id)) { lines.push(`# ERROR: siklus terdeteksi pada ${id}.`); return null; }
    const n = nodeGraf(id);
    if (!n) return null;
    stack.add(id);
    const masuk = new Map();
    for (const e of inc.get(id) || []) masuk.set(Number(e.input || 0), emit(e.from));
    const ins0 = masuk.get(0) || null;
    const ins1 = masuk.get(1) || null;
    if (n.bypass) {
      if (!GRAF_TIPE[n.type].inputs) {
        lines.push(`# ERROR: node ${id} (${n.type}) tidak punya input untuk di-bypass.`);
        stack.delete(id);
        return null;
      }
      if (!ins0) {
        lines.push(`# ERROR: node ${id} (${n.type}) di-bypass tetapi input pertama (slot 0) kosong.`);
        stack.delete(id);
        return null;
      }
      stack.delete(id);
      visited.add(id);
      const dari = (inc.get(id) || []).find((e) => Number(e.input || 0) === 0);
      lines.push(`# bypass ${id} (${n.type}) → meneruskan ${varName(dari.from)}`);
      return ins0;
    }
    const p = n.params || {};
    const pv = {};
    for (const row of GRAF_TIPE[n.type].params || []) {
      const meta = paramGrafMeta(n.type, row[0]);
      const nama = namaParamGraf(id, meta.key);
      const nilai = Number(p[meta.key]);
      const v = jepit(Number.isFinite(nilai) ? nilai : meta.def, meta.min, meta.maks);
      const lit = meta.int ? String(Math.round(v)) : f(v);
      lines.push(`# @param ${nama} min=${meta.min} maks=${meta.maks} langkah=${meta.langkah}${meta.satuan ? ` satuan=${meta.satuan}` : ''} grup=graf-${id}`);
      lines.push(`state ${nama}: ${meta.int ? 'int' : 'float'} = ${lit};`);
      pv[meta.key] = nama;
    }
    let expr = '';
    if (n.type === 'box') {
      expr = `ff_sdf_kotak(0.0, 0.0, ${pv.h} * 0.5, ${pv.w} * 0.5, ${pv.d} * 0.5, ${pv.h} * 0.5)`;
    } else if (n.type === 'cyl') {
      expr = `ff_sdf_silinder(0.0, 0.0, ${pv.h} * 0.5, ${pv.r}, ${pv.h}, 2)`;
    } else if (n.type === 'sphere') {
      expr = `ff_sdf_bola(0.0, 0.0, ${pv.r}, ${pv.r})`;
    } else if (n.type === 'geser') {
      if (!ins0) { lines.push(`# ERROR: node ${id} (geser) belum punya input.`); stack.delete(id); return null; }
      expr = `ff_sdf_geser(${ins0}, ${pv.dx}, ${pv.dy}, ${pv.dz})`;
    } else if (n.type === 'ulang') {
      if (!ins0) { lines.push(`# ERROR: node ${id} (ulang) belum punya input.`); stack.delete(id); return null; }
      expr = `ff_sdf_ulang(${ins0}, 0.0, 0.0, 0.0, ${pv.sx}, ${pv.sy}, ${pv.sz}, ${pv.nx}, ${pv.ny}, ${pv.nz})`;
    } else if (n.type === 'gabung') {
      if (!ins0 || !ins1) { lines.push(`# ERROR: node ${id} (gabung) butuh 2 input (slot 0 dan 1).`); stack.delete(id); return null; }
      expr = `ff_sdf_gabung(${ins0}, ${ins1})`;
    } else if (n.type === 'kurang') {
      if (!ins0 || !ins1) { lines.push(`# ERROR: node ${id} (kurang) butuh 2 input (slot 0 dan 1).`); stack.delete(id); return null; }
      expr = `ff_sdf_kurang(${ins0}, ${ins1})`;
    }
    if (!expr) { stack.delete(id); return null; }
    lines.push(`state ${varName(id)}: int = ${expr};`);
    stack.delete(id);
    visited.add(id);
    return varName(id);
  }
  const hasOut = new Set(GRAF.edges.map((e) => e.from));
  const sinks = nodes.filter((n) => !hasOut.has(n.id));
  const rootId = (sinks.length ? sinks[sinks.length - 1] : nodes[nodes.length - 1]).id;
  if (sinks.length > 1) lines.unshift(`# Catatan: ${sinks.length - 1} sink lain tidak dipakai; hubungkan ke node output.`);
  const rootVar = emit(rootId);
  if (rootVar) lines.push('', `ff_bentuk(${rootVar});`, 'keluar(ff_cli_main());');
  else lines.push('', '# ERROR: graf belum valid.');
  return lines.join('\n');
}

// Sinkron dua arah graf ↔ kanvas: node → .flowform/graf.alir (via /api/graf),
// slider Parametric Inspector → node graf (lewat nama @param n_<id>_<kunci>).
function sinkronGrafDariParams() {
  if (app.desain !== GRAF_DESAIN) return;
  const peta = new Map();
  for (const p of app.params) peta.set(p.nama, Number(p.nilai));
  let berubah = false;
  for (const n of GRAF.nodes) {
    const tipe = GRAF_TIPE[n.type];
    if (!tipe) continue;
    for (const [key] of tipe.params || []) {
      const nama = namaParamGraf(n.id, key);
      if (!peta.has(nama)) continue;
      const meta = paramGrafMeta(n.type, key);
      let v = peta.get(nama);
      if (!Number.isFinite(v)) continue;
      v = jepit(v, meta.min, meta.maks);
      if (meta.int) v = Math.round(v);
      if (Number(n.params[key]) !== v) { n.params[key] = v; berubah = true; }
    }
  }
  if (berubah) {
    renderGraf();
    generateAlirGraf();
  }
}

function perbaruiStatusGraf() {
  const el = $('graph-kanvas-status');
  if (el) {
    el.textContent = !GRAF.kanvasAktif
      ? 'Kanvas: belum terhubung'
      : (GRAF.terapkanTertunda ? 'Kanvas: menyiapkan…' : 'Kanvas: tersinkron');
    el.dataset.aktif = GRAF.kanvasAktif ? '1' : '0';
  }
  const btn = $('graph-apply');
  if (btn) btn.disabled = !GRAF.nodes.length || !GRAF.kode || grafValidError(GRAF.kode);
}

function jadwalkanTerapkanGraf(jeda = 500, cepat = true) {
  if (!GRAF.kanvasAktif) return;
  GRAF.terapkanTertunda = true;
  GRAF.terapkanCepat = cepat;
  perbaruiStatusGraf();
  clearTimeout(GRAF.terapkanTimer);
  GRAF.terapkanTimer = setTimeout(() => {
    GRAF.terapkanTimer = 0;
    terapkanGrafKeKanvas({ cepat: GRAF.terapkanCepat });
  }, jeda);
}

async function terapkanGrafKeKanvas(opsi) {
  if (app.sibuk) {
    jadwalkanTerapkanGraf(250, !!(opsi && opsi.cepat));
    return false;
  }
  const kode = buatKodeAlirGraf();
  if (grafValidError(kode)) {
    GRAF.terapkanTertunda = false;
    perbaruiStatusGraf();
    showToast({ kode: 'E_GRAF', pesan: 'Graf belum valid untuk diterapkan ke kanvas.', saran: 'Perbaiki # ERROR di panel kode terlebih dahulu.' });
    return false;
  }
  clearTimeout(GRAF.terapkanTimer);
  GRAF.terapkanTimer = 0;
  GRAF.terapkanTertunda = false;
  const cepat = !!(opsi && opsi.cepat);
  const resolusi = cepat ? 24 : (Number($('resolusi') && $('resolusi').value) || 48);
  app.sibuk = true;
  clearError();
  showBusy(true, cepat ? 'Menerapkan graf… (resolusi 24³, mode cepat)' : `Menerapkan graf ke kanvas… (resolusi ${resolusi}³)`, 'Graf → Kanvas');
  const t0 = performance.now();
  let sukses = false;
  try {
    const j = pastikanOk(await apiPost('/api/graf', { kode, resolusi }));
    const baru = app.desain !== GRAF_DESAIN;
    app.desain = GRAF_DESAIN;
    GRAF.kanvasAktif = true;
    renderTree();
    const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(GRAF_DESAIN)}`));
    app.params = data.params || [];
    app.sumber = data.sumber || '';
    app.mtime = data.mtime;
    app.ukuran = data.ukuran;
    app.hash = data.hash || '';
    bersihkanTandaAgen();
    const semua = bacaPenyimpanan(AWAL_KEY) || {};
    const awal = {};
    for (const p of app.params) awal[p.nama] = Number(p.nilai);
    semua[GRAF_DESAIN] = awal;
    tulisPenyimpanan(AWAL_KEY, semua);
    app.awal = awal;
    renderParams();
    sinkronGrafDariParams();
    app.lastJson = j;
    await muatMesh({ fit: baru || !!(opsi && opsi.fit) });
    const ms = performance.now() - t0;
    updateMetrik(j, ms, resolusi, cepat);
    app.lastRebuildMs = ms;
    $('build-info').dataset.rebuildMs = ms.toFixed(0);
    sukses = true;
  } catch (e) {
    showError(e);
  } finally {
    app.sibuk = false;
    showBusy(false);
    perbaruiStatusGraf();
  }
  return sukses;
}

function grafValidError(kode) {
  return !kode || kode.startsWith('# Graf kosong') || kode.includes('# ERROR');
}
function generateAlirGraf() {
  GRAF.kode = buatKodeAlirGraf();
  const pre = $('graph-code');
  if (pre) {
    pre.textContent = GRAF.kode;
    pre.classList.toggle('error', grafValidError(GRAF.kode));
  }
  const btn = $('graph-download');
  if (btn) btn.disabled = grafValidError(GRAF.kode);
  perbaruiStatusGraf();
}
function unduhAlirGraf() {
  if (!GRAF.kode) generateAlirGraf();
  if (grafValidError(GRAF.kode)) return;
  const blob = new Blob([GRAF.kode + '\n'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'graf-node.alir';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Graf JSON: ekspor/impor + validasi ketat ----
function eksporGrafJson() {
  return {
    format: 'flowform-graf',
    versi: 1,
    nodes: GRAF.nodes.map((n) => ({
      id: n.id, type: n.type, x: n.x, y: n.y,
      params: Object.assign({}, n.params || {}),
      bypass: !!n.bypass,
    })),
    edges: GRAF.edges.map((e) => ({ from: e.from, to: e.to, input: e.input || 0 })),
  };
}
function validasiGrafJson(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('dokumen graf harus objek JSON');
  const nodesIn = doc.nodes, edgesIn = doc.edges;
  if (!Array.isArray(nodesIn) || !nodesIn.length) throw new Error('nodes harus array tidak kosong');
  if (nodesIn.length > 120) throw new Error('terlalu banyak node (maks 120)');
  if (!Array.isArray(edgesIn)) throw new Error('edges harus array');
  if (edgesIn.length > 300) throw new Error('terlalu banyak edge (maks 300)');
  const nodes = [];
  const peta = new Map();
  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
  for (const n of nodesIn) {
    if (!n || typeof n !== 'object') throw new Error('node tidak valid');
    const id = String(n.id || '');
    if (!/^[A-Za-z0-9_]{1,40}$/.test(id)) throw new Error(`id node tidak valid: "${id}"`);
    if (peta.has(id)) throw new Error(`id node ganda: ${id}`);
    const tipe = GRAF_TIPE[n.type];
    if (!tipe) throw new Error(`tipe node tidak dikenal: ${String(n.type)}`);
    const x = Number(n.x), y = Number(n.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`posisi node ${id} tidak valid`);
    const paramsIn = (n.params && typeof n.params === 'object' && !Array.isArray(n.params)) ? n.params : {};
    const params = {};
    for (const [key, , awal] of tipe.params) {
      const v = Number(paramsIn[key]);
      params[key] = Number.isFinite(v) ? v : awal;
      if (key.startsWith('n')) params[key] = Math.max(1, Math.min(64, Math.round(params[key])));
    }
    const node = { id, type: n.type, x: clamp(x, 0, 770), y: clamp(y, 0, 472), params, bypass: !!n.bypass };
    nodes.push(node);
    peta.set(id, node);
  }
  const edges = [];
  const slot = new Set();
  const pasangan = new Set();
  for (const e of edgesIn) {
    if (!e || typeof e !== 'object') throw new Error('edge tidak valid');
    const from = String(e.from || ''), to = String(e.to || '');
    const a = peta.get(from), b = peta.get(to);
    if (!a || !b) throw new Error(`edge menunjuk node tak dikenal (${from} → ${to})`);
    if (from === to) throw new Error(`edge melingkar langsung pada ${from}`);
    const t = GRAF_TIPE[b.type];
    if (!t.inputs) throw new Error(`node ${to} (${b.type}) tidak punya input`);
    const input = Number.isInteger(e.input) ? e.input : 0;
    if (input < 0 || input >= t.inputs) throw new Error(`slot input ${input} di luar rentang untuk node ${to}`);
    const kunciSlot = `${to}:${input}`;
    if (slot.has(kunciSlot)) throw new Error(`slot input ${input} pada node ${to} terisi ganda`);
    const kunciPasangan = `${from}→${to}`;
    if (pasangan.has(kunciPasangan)) throw new Error(`edge ganda ${from} → ${to}`);
    slot.add(kunciSlot);
    pasangan.add(kunciPasangan);
    edges.push({ from, to, input });
  }
  return { format: 'flowform-graf', versi: 1, nodes, edges };
}
function pasangGrafTervalidasi(doc) {
  const bersih = validasiGrafJson(doc);
  GRAF.nodes = bersih.nodes;
  GRAF.edges = bersih.edges;
  GRAF.selected = null;
  GRAF.connectFrom = null;
  GRAF.drag = null;
  GRAF.connectMode = false;
  const link = $('graph-link');
  if (link) { link.setAttribute('aria-pressed', 'false'); link.textContent = 'Hubungkan'; }
  let seq = GRAF.nodes.length + 1;
  for (const n of GRAF.nodes) {
    const m = /^n(\d+)$/.exec(n.id);
    if (m) seq = Math.max(seq, Number(m[1]) + 1);
  }
  GRAF.seq = seq;
  renderGraf();
  generateAlirGraf();
  jadwalkanTerapkanGraf();
  return bersih;
}
function imporTeksGraf(teks) {
  let doc;
  try { doc = JSON.parse(String(teks || '')); } catch (_) { throw new Error('JSON tidak dapat diurai'); }
  return pasangGrafTervalidasi(doc);
}
function unduhJsonGraf() {
  const blob = new Blob([JSON.stringify(eksporGrafJson(), null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'graf-node.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function grafDariReferensi(ref) {
  const g = ref && ref.graf;
  if (!g || !Array.isArray(g.nodes) || !g.nodes.length) throw new Error('referensi tidak punya graf');
  const peta = new Map();
  const nodes = [];
  let seq = 1;
  for (const n of g.nodes) {
    if (!n || typeof n !== 'object') throw new Error('node referensi tidak valid');
    const key = String(n.key || n.id || '');
    if (!key || peta.has(key)) throw new Error(`kunci node referensi tidak valid/ganda: "${key}"`);
    if (!GRAF_TIPE[n.type]) throw new Error(`tipe node referensi tidak dikenal: ${String(n.type)}`);
    const id = `n${seq++}`;
    peta.set(key, id);
    nodes.push({ id, type: n.type, x: Number(n.x) || 0, y: Number(n.y) || 0, params: n.params || {}, bypass: false });
  }
  const edges = [];
  for (const e of g.edges || []) {
    if (!e || !peta.has(String(e.from)) || !peta.has(String(e.to))) {
      throw new Error('edge referensi menunjuk node yang tidak ada');
    }
    edges.push({ from: peta.get(String(e.from)), to: peta.get(String(e.to)), input: Number.isInteger(e.input) ? e.input : 0 });
  }
  return { format: 'flowform-graf', versi: 1, nodes, edges };
}
function muatReferensiKeGraf(ref) {
  try {
    pasangGrafTervalidasi(grafDariReferensi(ref));
    bukaGraf();
  } catch (e) {
    showToast({ kode: 'E_REFERENSI', pesan: `Referensi "${ref && ref.nama ? ref.nama : '?'}" gagal dimuat: ${e.message}`, saran: 'Periksa plugin referensi atau nonaktifkan lalu aktifkan ulang.' });
  }
}

function bukaGraf() {
  const ed = $('graph-editor');
  if (!ed) return;
  ed.classList.remove('hidden');
  renderGraf();
  generateAlirGraf();
}
function tutupGraf() {
  const ed = $('graph-editor');
  if (ed) ed.classList.add('hidden');
}
function pasangGrafNode() {
  const buka = $('btn-buka-graf');
  if (buka) buka.addEventListener('click', bukaGraf);
  const tutup = $('graph-close');
  if (tutup) tutup.addEventListener('click', tutupGraf);
  document.querySelectorAll('[data-add]').forEach((b) => {
    b.addEventListener('click', () => tambahNodeGraf(b.dataset.add));
  });
  const terapkan = $('graph-apply');
  if (terapkan) terapkan.addEventListener('click', () => terapkanGrafKeKanvas({ cepat: false }));
  const link = $('graph-link');
  if (link) link.addEventListener('click', () => {
    GRAF.connectMode = !GRAF.connectMode;
    GRAF.connectFrom = null;
    link.setAttribute('aria-pressed', GRAF.connectMode ? 'true' : 'false');
    link.textContent = GRAF.connectMode ? 'Hubungkan: pilih A lalu B' : 'Hubungkan';
    renderGraf();
  });
  const by = $('graph-bypass');
  if (by) by.addEventListener('click', aturBypassGraf);
  const del = $('graph-delete');
  if (del) del.addEventListener('click', hapusNodeGraf);
  const gen = $('graph-generate');
  if (gen) gen.addEventListener('click', generateAlirGraf);
  const unduh = $('graph-download');
  if (unduh) unduh.addEventListener('click', unduhAlirGraf);
  const json = $('graph-json');
  if (json) json.addEventListener('click', unduhJsonGraf);
  const impor = $('graph-import');
  const file = $('graph-file');
  if (impor && file) {
    impor.addEventListener('click', () => { file.value = ''; file.click(); });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        imporTeksGraf(await f.text());
      } catch (e) {
        showToast({ kode: 'E_GRAF', pesan: `Impor graf gagal: ${e.message}`, saran: 'Gunakan JSON hasil tombol JSON pada editor graf.' });
      }
    });
  }

  const svg = $('graph-canvas');
  if (svg) {
    const keSvg = (e) => {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    };
    svg.addEventListener('pointerdown', (e) => {
      const g = e.target.closest && e.target.closest('[data-node-id]');
      if (!g) return;
      const id = g.getAttribute('data-node-id');
      if (GRAF.connectMode) {
        if (!GRAF.connectFrom) { GRAF.connectFrom = id; GRAF.selected = id; renderGraf(); return; }
        if (GRAF.connectFrom !== id) {
          hubungkanGraf(GRAF.connectFrom, id);
          GRAF.connectFrom = null;
        }
        return;
      }
      const n = nodeGraf(id);
      if (!n) return;
      GRAF.selected = id;
      const p = keSvg(e);
      GRAF.drag = { id, dx: p.x - n.x, dy: p.y - n.y };
      renderGraf();
      try { svg.setPointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!GRAF.drag) return;
      const n = nodeGraf(GRAF.drag.id);
      if (!n) return;
      const p = keSvg(e);
      n.x = Math.min(770, Math.max(0, Math.round((p.x - GRAF.drag.dx) / 10) * 10));
      n.y = Math.min(470, Math.max(0, Math.round((p.y - GRAF.drag.dy) / 10) * 10));
      renderGraf();
    });
    const lepas = () => { GRAF.drag = null; };
    svg.addEventListener('pointerup', lepas);
    svg.addEventListener('pointercancel', lepas);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const ed = $('graph-editor');
    if (ed && !ed.classList.contains('hidden')) tutupGraf();
  });
  const loopFx = (now) => {
    requestAnimationFrame(loopFx);
    const ed = $('graph-editor');
    if (!ed || ed.classList.contains('hidden') || !PLUGIN.efek.length) return;
    if (now - GRAF.fxTerakhir < 34) return;
    GRAF.fxTerakhir = now;
    renderGrafFx(now);
  };
  requestAnimationFrame(loopFx);
  renderGraf();
  generateAlirGraf();
}

// ---------- Mode Fisika vs Artistik ----------
function terapkanModeTampilan(mode, opsi) {
  const baru = mode === 'artistik' ? 'artistik' : 'fisika';
  app.mode = baru;
  if (!opsi || opsi.simpan !== false) tulisPenyimpanan(MODE_KEY, baru);
  document.body.dataset.mode = baru;
  const label = baru === 'artistik' ? 'Artistik' : 'Fisika';
  const status = $('status-mode');
  if (status) status.textContent = label;
  document.querySelectorAll('#mode-switch .mode-btn').forEach((b) => {
    const aktif = b.dataset.mode === baru;
    b.classList.toggle('active', aktif);
    b.setAttribute('aria-pressed', aktif ? 'true' : 'false');
  });
  const bahan = (app.lastJson && app.lastJson.bahan) || 'PET';
  if (meshObj && meshObj.material) terapkanSpecMaterial(meshObj.material, bahan);
  terapkanPencahayaanMode();
  if (scene && meshInfo && (SIM.points || SIM.tampil)) {
    buatSimulasi();
    if (SIM.points) SIM.points.visible = SIM.tampil;
  }
}
function pasangModeTampilan() {
  const tersimpan = bacaPenyimpanan(MODE_KEY);
  terapkanModeTampilan(tersimpan === 'artistik' ? 'artistik' : 'fisika', { simpan: false });
  document.querySelectorAll('#mode-switch .mode-btn').forEach((b) => {
    b.addEventListener('click', () => terapkanModeTampilan(b.dataset.mode, { simpan: true }));
  });
}

// ---------- UI Simulasi VFX ----------
let simTimerHitung = 0;
function isiRangeSim(el) {
  if (!el) return;
  const min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  el.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
}
function formatLangkahSim(v, step) {
  const s = String(step);
  const desimal = s.includes('.') ? s.split('.')[1].length : 0;
  return Number(v).toFixed(Math.min(4, desimal));
}
function sinkronKontrolSim() {
  const grav = $('sim-gravity'), attr = $('sim-attractor'), count = $('sim-count');
  if (grav) {
    grav.value = String(SIM.gravity);
    const o = $('sim-gravity-val'); if (o) o.textContent = Number(grav.value).toFixed(1);
    isiRangeSim(grav);
  }
  if (attr) {
    attr.value = String(SIM.attractor);
    const o = $('sim-attractor-val'); if (o) o.textContent = Number(attr.value).toFixed(1);
    isiRangeSim(attr);
  }
  if (count) {
    count.value = String(SIM.count);
    SIM.count = Math.max(100, Math.min(1200, Number(count.value) || 500));
    const o = $('sim-count-val'); if (o) o.textContent = String(SIM.count);
    isiRangeSim(count);
  }
}
function renderModeSimParams(mode) {
  const box = $('sim-plugin-params');
  if (!box) return;
  box.innerHTML = '';
  for (const p of mode.params || []) {
    if (!(p.key in SIM.params)) SIM.params[p.key] = Number(p.value);
    const row = document.createElement('label');
    row.className = 'sim-row';
    row.setAttribute('for', `sim-param-${p.key}`);
    const span = document.createElement('span');
    span.textContent = p.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `sim-param-${p.key}`;
    input.min = String(p.min);
    input.max = String(p.max);
    input.step = String(p.step);
    input.value = String(SIM.params[p.key]);
    input.setAttribute('aria-label', `${p.label} untuk mode ${mode.nama}`);
    const out = document.createElement('output');
    out.setAttribute('for', `sim-param-${p.key}`);
    out.textContent = formatLangkahSim(SIM.params[p.key], p.step);
    const perbarui = () => {
      SIM.params[p.key] = Number(input.value);
      out.textContent = formatLangkahSim(SIM.params[p.key], p.step);
      isiRangeSim(input);
    };
    input.addEventListener('input', perbarui);
    perbarui();
    row.append(span, input, out);
    box.appendChild(row);
  }
}
function segarkanModeSim() {
  const sel = $('sim-mode');
  if (!sel) return;
  const semua = daftarModeSim();
  if (!semua.some((m) => m.id === SIM.modeId)) SIM.modeId = 'standar';
  sel.innerHTML = '';
  for (const m of semua) {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = m.nama;
    sel.appendChild(o);
  }
  sel.value = SIM.modeId;
  const mode = modeSimAktif();
  const desc = $('sim-desc');
  if (desc) desc.textContent = mode.deskripsi || SIM_STANDAR.deskripsi;
  renderModeSimParams(mode);
  sinkronKontrolSim();
}
function pilihModeSim(id) {
  const semua = daftarModeSim();
  const mode = semua.find((m) => m.id === id) || SIM_STANDAR;
  SIM.modeId = mode.id;
  SIM.gayaGagal = '';
  const def = (mode && mode.defaults) || {};
  if (Number.isFinite(Number(def.gravity))) SIM.gravity = jepit(Number(def.gravity), -2.5, 0.5);
  if (Number.isFinite(Number(def.attractor))) SIM.attractor = jepit(Number(def.attractor), 0, 4);
  if (Number.isFinite(Number(def.count))) SIM.count = Math.round(jepit(Number(def.count), 100, 1200) / 50) * 50;
  SIM.params = {};
  for (const p of mode.params || []) SIM.params[p.key] = Number(p.value);
  segarkanModeSim();
  if (SIM.points || SIM.tampil) {
    buatSimulasi();
    if (SIM.points) SIM.points.visible = SIM.tampil;
  }
}
function statusSimulasi() {
  const el = $('sim-status');
  if (el) el.textContent = SIM.aktif ? 'Aktif' : (SIM.tampil ? 'Jeda' : 'Mati');
  const btn = $('btn-sim-toggle');
  if (btn) btn.innerHTML = SIM.aktif ? '<svg class="icon"><use href="#i-pause"/></svg><span>Jeda</span>' : '<svg class="icon"><use href="#i-play"/></svg><span>Putar</span>';
}

// ---- Rekam video simulasi (MediaRecorder + canvas.captureStream) ----
function formatByteRekam(n) {
  const v = Number(n) || 0;
  if (v >= 1048576) return `${(v / 1048576).toFixed(2)} MB`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${v} B`;
}
function infoRekam(teks) {
  const el = $('sim-video-info');
  if (el) el.textContent = teks;
}
function dukunganRekam() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' &&
    !!(renderer && renderer.domElement && typeof renderer.domElement.captureStream === 'function');
}
function pilihMimeRekam() {
  const kandidat = [
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm'],
    ['video/mp4', 'mp4'],
  ];
  if (typeof MediaRecorder.isTypeSupported !== 'function') return { mime: '', ext: 'webm' };
  for (const [mime, ext] of kandidat) {
    try { if (MediaRecorder.isTypeSupported(mime)) return { mime, ext }; } catch (_) { /* coba berikutnya */ }
  }
  return { mime: '', ext: 'webm' };
}
function setelTombolRekam(aktif, sisaDt) {
  const btn = $('btn-sim-record');
  if (!btn) return;
  const span = btn.querySelector('span');
  btn.classList.toggle('recording', !!aktif);
  if (span) span.textContent = aktif ? `Stop · ${Math.max(0, Math.ceil(sisaDt || 0))} dtk` : 'Rekam 4 dtk';
  btn.setAttribute('aria-label', aktif ? 'Hentikan rekaman simulasi' : 'Rekam video simulasi 4 detik');
  btn.title = aktif ? 'Hentikan rekaman lebih awal' : 'Rekam kanvas viewport 4 detik (WebM/MP4)';
}
function hentikanRekamSimulasi() {
  const rek = SIM.rekaman;
  if (!rek || rek.dihentikan) return;
  rek.dihentikan = true;
  if (rek.timer) clearTimeout(rek.timer);
  if (rek.tick) clearInterval(rek.tick);
  try {
    if (rek.recorder && rek.recorder.state !== 'inactive') rek.recorder.stop();
    else selesaikanRekam(rek);
  } catch (_) {
    selesaikanRekam(rek);
  }
}
function selesaikanRekam(rek) {
  if (rek.timer) clearTimeout(rek.timer);
  if (rek.tick) clearInterval(rek.tick);
  try { if (rek.stream) rek.stream.getTracks().forEach((t) => t.stop()); } catch (_) { /* abaikan */ }
  if (SIM.rekaman === rek) SIM.rekaman = null;
  setelTombolRekam(false);
  const durasi = Math.max(0, (performance.now() - rek.mulai) / 1000);
  if (!rek.chunks || !rek.chunks.length) {
    infoRekam('Rekaman kosong: peramban tidak menghasilkan data video. Coba peramban lain atau pastikan tab tetap aktif.');
    showToast({ kode: 'E_REKAM', pesan: 'Rekaman video tidak menghasilkan data.', saran: 'Pastikan tab tetap terlihat dan coba lagi.' });
    return;
  }
  const blob = new Blob(rek.chunks, { type: rek.mime || 'video/webm' });
  if (SIM.lastBlobUrl) { try { URL.revokeObjectURL(SIM.lastBlobUrl); } catch (_) { /* abaikan */ } }
  const url = URL.createObjectURL(blob);
  SIM.lastBlobUrl = url;
  const link = $('sim-video-link');
  if (link) {
    link.href = url;
    link.download = `flowform-simulasi.${rek.ext}`;
    const span = link.querySelector('span');
    if (span) span.textContent = `Unduh ${rek.ext.toUpperCase()}`;
    link.classList.remove('hidden');
    link.title = `Unduh video simulasi (${formatByteRekam(blob.size)})`;
  }
  infoRekam(`${rek.ext.toUpperCase()} · ${durasi.toFixed(1)} dtk · ${formatByteRekam(blob.size)} · MediaRecorder (target 30 fps).`);
}
function mulaiRekamSimulasi() {
  if (SIM.rekaman) return;
  if (!dukunganRekam()) {
    infoRekam('MediaRecorder/canvas.captureStream tidak tersedia di peramban ini; rekaman video tidak dapat dibuat.');
    showToast({ kode: 'E_REKAM', pesan: 'Peramban ini tidak mendukung rekaman kanvas (MediaRecorder).', saran: 'Gunakan Chromium/Firefox terbaru.' });
    return;
  }
  if (!SIM.points) buatSimulasi();
  if (!SIM.points) {
    showToast({ kode: 'E_REKAM', pesan: 'Mesh belum siap untuk direkam.', saran: 'Tunggu mesh selesai dibangun lalu coba lagi.' });
    return;
  }
  SIM.tampil = true;
  SIM.points.visible = true;
  if (!SIM.aktif) { SIM.aktif = true; statusSimulasi(); }
  let stream;
  try {
    stream = renderer.domElement.captureStream(30);
  } catch (e) {
    infoRekam('Gagal memulai captureStream: ' + (e && e.message ? e.message : e));
    return;
  }
  const pilih = pilihMimeRekam();
  let rec;
  try {
    rec = pilih.mime
      ? new MediaRecorder(stream, { mimeType: pilih.mime, videoBitsPerSecond: 6000000 })
      : new MediaRecorder(stream);
  } catch (e) {
    try { stream.getTracks().forEach((t) => t.stop()); } catch (_) { /* abaikan */ }
    infoRekam('MediaRecorder gagal dibuat: ' + (e && e.message ? e.message : e));
    return;
  }
  const mimeAktual = rec.mimeType || pilih.mime || 'video/webm';
  const ext = mimeAktual.includes('mp4') ? 'mp4' : 'webm';
  const rek = { recorder: rec, stream, chunks: [], mime: mimeAktual, ext, mulai: performance.now(), timer: null, tick: null, dihentikan: false };
  rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) rek.chunks.push(ev.data); };
  rec.onerror = () => {
    infoRekam('Terjadi galat MediaRecorder saat merekam.');
    hentikanRekamSimulasi();
  };
  rec.onstop = () => selesaikanRekam(rek);
  SIM.rekaman = rek;
  const batas = 4000;
  setelTombolRekam(true, 4);
  infoRekam('Merekam 4 detik…');
  rek.tick = setInterval(() => {
    const sisa = Math.max(0, (batas - (performance.now() - rek.mulai)) / 1000);
    setelTombolRekam(true, sisa);
  }, 120);
  rek.timer = setTimeout(() => hentikanRekamSimulasi(), batas);
  try { rec.start(100); } catch (e) {
    if (rek.timer) clearTimeout(rek.timer);
    if (rek.tick) clearInterval(rek.tick);
    try { stream.getTracks().forEach((t) => t.stop()); } catch (_) { /* abaikan */ }
    SIM.rekaman = null;
    setelTombolRekam(false);
    infoRekam('Gagal memulai MediaRecorder: ' + (e && e.message ? e.message : e));
  }
}
function pasangSimulasiUI() {
  const grav = $('sim-gravity'), attr = $('sim-attractor'), count = $('sim-count'), modeSel = $('sim-mode');
  const dariKontrol = () => {
    if (grav) { SIM.gravity = Number(grav.value); const o = $('sim-gravity-val'); if (o) o.textContent = Number(grav.value).toFixed(1); isiRangeSim(grav); }
    if (attr) { SIM.attractor = Number(attr.value); const o = $('sim-attractor-val'); if (o) o.textContent = Number(attr.value).toFixed(1); isiRangeSim(attr); }
    if (count) { SIM.count = Math.max(100, Math.min(1200, Number(count.value))); const o = $('sim-count-val'); if (o) o.textContent = String(SIM.count); isiRangeSim(count); }
  };
  const bangunPartikel = () => {
    if (!SIM.points && !SIM.tampil) return;
    buatSimulasi();
    if (SIM.points) SIM.points.visible = SIM.tampil;
  };
  const jadwalkanPartikel = (jeda) => {
    clearTimeout(simTimerHitung);
    if (jeda <= 0) { bangunPartikel(); return; }
    simTimerHitung = setTimeout(bangunPartikel, jeda);
  };
  if (grav) grav.addEventListener('input', dariKontrol);
  if (attr) attr.addEventListener('input', dariKontrol);
  if (count) {
    count.addEventListener('input', () => {
      dariKontrol();
      if (SIM.points) jadwalkanPartikel(180);
    });
    count.addEventListener('change', () => { dariKontrol(); jadwalkanPartikel(0); });
  }
  if (modeSel) modeSel.addEventListener('change', () => pilihModeSim(modeSel.value));
  const toggle = $('btn-sim-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    if (!SIM.points) buatSimulasi();
    SIM.tampil = true;
    SIM.aktif = !SIM.aktif;
    if (SIM.points) SIM.points.visible = true;
    statusSimulasi();
  });
  const reset = $('btn-sim-reset');
  if (reset) reset.addEventListener('click', () => {
    SIM.tampil = true;
    SIM.aktif = false;
    if (!SIM.points) buatSimulasi(); else resetPartikel();
    if (SIM.points) SIM.points.visible = true;
    if (SIM.arcsLine) SIM.arcsLine.visible = false;
    statusSimulasi();
  });
  const rekam = $('btn-sim-record');
  if (rekam) rekam.addEventListener('click', () => {
    if (SIM.rekaman) hentikanRekamSimulasi(); else mulaiRekamSimulasi();
  });
  segarkanModeSim();
  statusSimulasi();
  if (!dukunganRekam()) {
    infoRekam('Rekaman video memerlukan MediaRecorder + canvas.captureStream; tidak tersedia di peramban ini.');
    if (rekam) rekam.disabled = true;
  } else {
    infoRekam('Rekaman video WebM/MP4 via MediaRecorder peramban (4 detik, target 30 fps).');
  }
}

// ---------- Fase 5: Tabel Periodik Unsur ----------
const KATEGORI_UNSUR_ID = {
  'alkali metal': 'Logam alkali',
  'alkaline earth metal': 'Logam alkali tanah',
  'transition metal': 'Logam transisi',
  'post-transition metal': 'Logam pasca-transisi',
  'metalloid': 'Metaloid',
  'nonmetal': 'Nonlogam',
  'halogen': 'Halogen',
  'noble gas': 'Gas mulia',
  'lanthanide': 'Lantanida',
  'actinide': 'Aktinida',
};

function posisiUnsur(n) {
  if (n === 1) return [1, 1];
  if (n === 2) return [1, 18];
  if (n >= 3 && n <= 4) return [2, n - 2];
  if (n >= 5 && n <= 10) return [2, n + 8];
  if (n >= 11 && n <= 12) return [3, n - 10];
  if (n >= 13 && n <= 18) return [3, n];
  if (n >= 19 && n <= 36) return [4, n - 18];
  if (n >= 37 && n <= 54) return [5, n - 36];
  if (n >= 55 && n <= 56) return [6, n - 54];
  if (n >= 57 && n <= 71) return [9, n - 54];
  if (n >= 72 && n <= 86) return [6, n - 68];
  if (n >= 87 && n <= 88) return [7, n - 86];
  if (n >= 89 && n <= 103) return [10, n - 86];
  if (n >= 104 && n <= 118) return [7, n - 100];
  return null;
}
function teksAngkaUnsur(v, digit = 5) {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  try { return n.toLocaleString('id-ID', { maximumSignificantDigits: digit }); } catch (_) { return String(n); }
}
function teksSuhuUnsur(k) {
  if (k === null || k === undefined || k === '') return '—';
  const n = Number(k);
  if (!Number.isFinite(n)) return String(k);
  const c = n - 273.15;
  return `${teksAngkaUnsur(n, 6)} K · ${teksAngkaUnsur(c, 6)} °C`;
}
function kelasUnsurDariKategori(kat) {
  return KELAS_UNSUR[String(kat || '').toLowerCase()] || 'unknown';
}
function namaKategoriUnsur(kat) {
  return KATEGORI_UNSUR_ID[String(kat || '').toLowerCase()] || String(kat || '—');
}

function renderUnsurTabel() {
  const ptable = $('ptable');
  if (!ptable || UNSUR.siap) return;
  ptable.innerHTML = '';
  const tambahMarker = (row, col, teks) => {
    const d = document.createElement('div');
    d.className = 'ptile-marker';
    d.style.gridRow = String(row);
    d.style.gridColumn = String(col);
    d.textContent = teks;
    d.title = teks === '57–71' ? 'Lantanida (La–Lu)' : 'Aktinida (Ac–Lr)';
    ptable.appendChild(d);
  };
  tambahMarker(6, 3, '57–71');
  tambahMarker(7, 3, '89–103');
  for (const u of UNSUR.data) {
    const pos = posisiUnsur(u.nomor);
    if (!pos) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ptile c-${kelasUnsurDariKategori(u.kategori)}`;
    b.dataset.nomor = String(u.nomor);
    b.setAttribute('role', 'gridcell');
    b.setAttribute('aria-selected', 'false');
    b.setAttribute('aria-label', `${u.nama} (${u.simbol}), nomor atom ${u.nomor}, ${namaKategoriUnsur(u.kategori)}`);
    b.title = `${u.nama} (${u.simbol}) · ${namaKategoriUnsur(u.kategori)} · massa ${teksAngkaUnsur(u.massa_atom)} u`;
    b.style.gridRow = String(pos[0]);
    b.style.gridColumn = String(pos[1]);
    const nomor = document.createElement('span'); nomor.className = 'pt-nomor'; nomor.textContent = String(u.nomor);
    const simbol = document.createElement('span'); simbol.className = 'pt-simbol'; simbol.textContent = u.simbol;
    const nama = document.createElement('span'); nama.className = 'pt-nama'; nama.textContent = u.nama;
    b.append(nomor, simbol, nama);
    b.addEventListener('click', () => pilihUnsur(u.nomor));
    ptable.appendChild(b);
  }
  UNSUR.siap = true;
}
function barisDetailUnsur(label, nilai, lebar) {
  const row = document.createElement('div');
  row.className = 'ud-row' + (lebar ? ' ud-lebar' : '');
  const l = document.createElement('span'); l.textContent = label;
  const v = document.createElement('strong'); v.textContent = nilai === '' || nilai === null || nilai === undefined ? '—' : String(nilai);
  row.append(l, v);
  return row;
}
function renderDetailUnsur(u) {
  const box = $('unsur-detail');
  if (!box) return;
  box.innerHTML = '';
  const kepala = document.createElement('div');
  kepala.className = 'ud-kepala';
  const kiri = document.createElement('div');
  const nomor = document.createElement('div'); nomor.className = 'ud-nomor'; nomor.textContent = `Z = ${u.nomor}`;
  const simbol = document.createElement('div'); simbol.className = 'ud-simbol'; simbol.textContent = u.simbol;
  kiri.append(nomor, simbol);
  const kanan = document.createElement('div');
  const nama = document.createElement('h3'); nama.className = 'ud-nama'; nama.textContent = u.nama;
  const kat = document.createElement('div'); kat.className = 'ud-kat'; kat.textContent = `${namaKategoriUnsur(u.kategori)} · ${u.fase || '—'}`;
  kanan.append(nama, kat);
  kepala.append(kiri, kanan);
  box.appendChild(kepala);
  const grid = document.createElement('div');
  grid.className = 'ud-grid';
  grid.append(
    barisDetailUnsur('Nomor atom', String(u.nomor)),
    barisDetailUnsur('Massa atom', `${teksAngkaUnsur(u.massa_atom)} u`),
    barisDetailUnsur('Kategori', namaKategoriUnsur(u.kategori), true),
    barisDetailUnsur('Fase (STP)', u.fase || '—'),
    barisDetailUnsur('Kerapatan', `${teksAngkaUnsur(u.kerapatan_g_cm3)} g/cm³`),
    barisDetailUnsur('Titik leleh', teksSuhuUnsur(u.titik_leleh_K), true),
    barisDetailUnsur('Titik didih', teksSuhuUnsur(u.titik_didih_K), true),
    barisDetailUnsur('Elektronegativitas', u.elektronegativitas === null || u.elektronegativitas === undefined ? '—' : `${teksAngkaUnsur(u.elektronegativitas)} (Pauling)`),
    barisDetailUnsur('Tahun ditemukan', u.tahun_ditemukan || '—'),
    barisDetailUnsur('Konfigurasi elektron', u.konfigurasi_elektron || '—', true),
  );
  box.appendChild(grid);
  const meta = UNSUR.meta || {};
  const sumber = document.createElement('p');
  sumber.className = 'ud-sumber';
  sumber.textContent = `Sumber: ${meta.sumber_nama || 'PubChem Periodic Table (NIH/NLM)'}${meta.sumber ? ' — ' + meta.sumber : ''} · Lisensi: ${meta.lisensi || 'PublicDomain'}${meta.diambil ? ' · diambil ' + meta.diambil : ''}.`;
  box.appendChild(sumber);
}
function renderRingkasUnsur(u) {
  const box = $('unsur-ringkas');
  if (!box) return;
  box.innerHTML = '';
  if (!u) {
    box.textContent = 'Data unsur belum dimuat. Jalankan make web-data.';
    return;
  }
  const strong = document.createElement('strong');
  strong.textContent = `${u.simbol} · ${u.nama}`;
  const teks = [
    `Nomor atom: ${u.nomor} · ${namaKategoriUnsur(u.kategori)}`,
    `Massa atom: ${teksAngkaUnsur(u.massa_atom)} u`,
    `Kerapatan: ${teksAngkaUnsur(u.kerapatan_g_cm3)} g/cm³`,
    `Titik leleh: ${u.titik_leleh_K === null || u.titik_leleh_K === undefined ? '—' : teksAngkaUnsur(u.titik_leleh_K) + ' K'}`,
    'Sumber: PubChem (NIH), domain publik',
  ].join('\n');
  box.append(strong, document.createTextNode('\n' + teks));
}
function pilihUnsur(nomor, opsi) {
  const u = UNSUR.peta.get(Number(nomor));
  if (!u) return;
  UNSUR.terpilih = u.nomor;
  document.querySelectorAll('#ptable .ptile').forEach((el) => {
    const aktif = Number(el.dataset.nomor) === u.nomor;
    el.classList.toggle('selected', aktif);
    el.setAttribute('aria-selected', aktif ? 'true' : 'false');
    if (aktif && opsi && opsi.gulir && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  renderDetailUnsur(u);
  renderRingkasUnsur(u);
}
function terapkanFilterUnsur() {
  const input = $('unsur-cari');
  const q = (input ? input.value : '').trim().toLowerCase();
  let pertama = null;
  let jumlah = 0;
  document.querySelectorAll('#ptable .ptile').forEach((el) => {
    const u = UNSUR.peta.get(Number(el.dataset.nomor));
    if (!u) return;
    const cocok = !q || String(u.nomor) === q || u.simbol.toLowerCase().includes(q) || u.nama.toLowerCase().includes(q) || namaKategoriUnsur(u.kategori).toLowerCase().includes(q);
    el.classList.toggle('dim', !cocok);
    if (cocok) { jumlah += 1; if (!pertama) pertama = u; }
  });
  return { pertama, jumlah };
}
function bukaUnsurModal() {
  const modal = $('unsur-modal');
  if (!modal || !UNSUR.data.length) return;
  renderUnsurTabel();
  modal.classList.remove('hidden');
  const target = UNSUR.terpilih || (UNSUR.peta.has(26) ? 26 : UNSUR.data[0].nomor);
  pilihUnsur(target, { gulir: true });
  const cari = $('unsur-cari');
  if (cari) { cari.value = ''; terapkanFilterUnsur(); setTimeout(() => cari.focus(), 0); }
}
function tutupUnsurModal() {
  const modal = $('unsur-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  const btn = $('btn-buka-unsur');
  if (btn) btn.focus();
}
function muatUnsur(data, meta) {
  UNSUR.data = Array.isArray(data) ? data.slice().sort((a, b) => Number(a.nomor) - Number(b.nomor)) : [];
  UNSUR.meta = meta || null;
  UNSUR.peta = new Map(UNSUR.data.map((u) => [Number(u.nomor), u]));
  UNSUR.terpilih = null;
  UNSUR.siap = false;
  const ptable = $('ptable');
  if (ptable) ptable.innerHTML = '';
  const count = $('unsur-count');
  if (count) count.textContent = String(UNSUR.data.length);
  const btn = $('btn-buka-unsur');
  if (btn) btn.disabled = !UNSUR.data.length;
  if (!UNSUR.data.length) {
    renderRingkasUnsur(null);
    return;
  }
  const awal = UNSUR.peta.has(26) ? 26 : UNSUR.data[0].nomor;
  UNSUR.terpilih = awal;
  const u = UNSUR.peta.get(awal);
  renderRingkasUnsur(u);
}
function pasangUnsurUI() {
  const btn = $('btn-buka-unsur');
  const close = $('unsur-close');
  const modal = $('unsur-modal');
  const cari = $('unsur-cari');
  if (btn) btn.addEventListener('click', bukaUnsurModal);
  if (close) close.addEventListener('click', tutupUnsurModal);
  if (modal) modal.addEventListener('pointerdown', (e) => { if (e.target === modal) tutupUnsurModal(); });
  if (cari) {
    cari.addEventListener('input', terapkanFilterUnsur);
    cari.addEventListener('search', terapkanFilterUnsur);
    cari.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const { pertama } = terapkanFilterUnsur();
      if (pertama) pilihUnsur(pertama.nomor, { gulir: true });
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const m = $('unsur-modal');
    if (m && !m.classList.contains('hidden')) tutupUnsurModal();
  });
}

// ---------- Fase 7: Community Plugin & Referensi Barang ----------
function registryDaftar() {
  return (PLUGIN.registry && Array.isArray(PLUGIN.registry.plugin)) ? PLUGIN.registry.plugin : [];
}
function pluginDef(id) {
  return registryDaftar().find((p) => p.id === id) || null;
}
function pluginAktif(id) {
  return PLUGIN.aktif[id] === true;
}
function simpanStatusPlugin() {
  const m = {};
  for (const p of registryDaftar()) m[p.id] = PLUGIN.aktif[p.id] === true;
  tulisPenyimpanan(PLUGIN_KEY, m);
}
function bersihkanPlugin(id) {
  PLUGIN.efek = PLUGIN.efek.filter((x) => x.pluginId !== id);
  PLUGIN.simulasi = PLUGIN.simulasi.filter((x) => x.pluginId !== id);
  PLUGIN.referensi = PLUGIN.referensi.filter((x) => x.pluginId !== id);
  delete PLUGIN.modul[id];
}
function validasiDefinisiSimulasi(pluginId, d) {
  if (!d || typeof d !== 'object') throw new Error('definisi simulasi tidak valid');
  const sid = String(d.id || '');
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/i.test(sid)) throw new Error(`id simulasi tidak valid: "${sid}"`);
  if (sid === 'standar') throw new Error('id simulasi "standar" dicadangkan');
  if (PLUGIN.simulasi.some((m) => m.id === sid)) throw new Error(`id simulasi ganda: ${sid}`);
  if (typeof d.gaya !== 'function') throw new Error(`simulasi ${sid} tidak punya fungsi gaya()`);
  const defaults = {};
  if (d.defaults && typeof d.defaults === 'object') {
    for (const k of ['gravity', 'attractor', 'count']) {
      const v = Number(d.defaults[k]);
      if (Number.isFinite(v)) defaults[k] = v;
    }
  }
  if (d.params !== undefined && !Array.isArray(d.params)) throw new Error(`params simulasi ${sid} harus array`);
  const params = [];
  const kunci = new Set();
  for (const p of d.params || []) {
    if (!p || typeof p !== 'object') throw new Error(`parameter simulasi ${sid} tidak valid`);
    const key = String(p.key || '');
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/.test(key)) throw new Error(`kunci parameter tidak valid: "${key}"`);
    if (kunci.has(key)) throw new Error(`kunci parameter ganda: ${key}`);
    kunci.add(key);
    const min = Number(p.min), max = Number(p.max), step = Number(p.step), nilai = Number(p.value);
    if (![min, max, step].every(Number.isFinite) || min >= max || step <= 0) {
      throw new Error(`rentang parameter ${key} tidak valid (min < maks, step > 0)`);
    }
    params.push({
      key,
      label: String(p.label || key).slice(0, 60),
      min, max, step,
      value: Number.isFinite(nilai) ? Math.max(min, Math.min(max, nilai)) : min,
    });
  }
  let warna = null;
  if (Array.isArray(d.warna)) {
    warna = d.warna
      .filter((c) => Array.isArray(c) && c.length >= 3)
      .slice(0, 8)
      .map((c) => [c[0], c[1], c[2]].map((v) => Math.max(0, Math.min(1, Number(v) || 0))));
    if (!warna.length) warna = null;
  }
  return {
    id: sid,
    nama: String(d.nama || sid).slice(0, 80),
    deskripsi: String(d.deskripsi || '').slice(0, 400),
    defaults, params, arcs: !!d.arcs, warna, gaya: d.gaya, pluginId,
  };
}
function buatApiPlugin(pluginId) {
  return {
    registerEffect(def) {
      if (!def || typeof def !== 'object') throw new Error('definisi efek tidak valid');
      const id = String(def.id || '');
      if (!/^[a-z0-9][a-z0-9_-]{1,39}$/i.test(id)) throw new Error(`id efek tidak valid: "${id}"`);
      if (typeof def.render !== 'function') throw new Error(`efek ${id} tidak punya fungsi render()`);
      if (PLUGIN.efek.some((e) => e.id === id)) throw new Error(`id efek ganda: ${id}`);
      PLUGIN.efek.push(Object.assign({}, def, { id, nama: String(def.nama || id).slice(0, 80), pluginId }));
    },
    registerSimulation(def) {
      PLUGIN.simulasi.push(validasiDefinisiSimulasi(pluginId, def));
    },
    registerReference(def) {
      if (!def || typeof def !== 'object') throw new Error('definisi referensi tidak valid');
      const id = String(def.id || '');
      if (!/^[a-z0-9][a-z0-9_-]{1,47}$/i.test(id)) throw new Error(`id referensi tidak valid: "${id}"`);
      if (PLUGIN.referensi.some((r) => r.id === id)) throw new Error(`id referensi ganda: ${id}`);
      validasiGrafJson(grafDariReferensi(def));
      PLUGIN.referensi.push({
        id,
        nama: String(def.nama || id).slice(0, 80),
        kategori: String(def.kategori || 'Umum').slice(0, 40),
        ringkas: String(def.ringkas || '').slice(0, 300),
        spesifikasi: Array.isArray(def.spesifikasi) ? def.spesifikasi.map((s) => String(s).slice(0, 120)).slice(0, 12) : [],
        sumber: String(def.sumber || '').slice(0, 240),
        graf: def.graf,
        pluginId,
      });
    },
  };
}
async function aktifkanPlugin(id) {
  const p = pluginDef(id);
  if (!p) throw new Error(`plugin "${id}" tidak ada di registry`);
  if (!/^\.\/community\/plugins\/[A-Za-z0-9._-]+\.js$/.test(String(p.berkas || ''))) {
    throw new Error('jalur berkas plugin tidak diizinkan (harus ./community/plugins/*.js)');
  }
  bersihkanPlugin(id);
  try {
    const url = new URL(p.berkas, import.meta.url).href;
    const mod = await import(url);
    const def = mod && (mod.default || mod);
    if (!def || typeof def.aktifkan !== 'function') throw new Error('modul tidak mengekspor default.aktifkan(api)');
    await def.aktifkan(buatApiPlugin(id));
    PLUGIN.modul[id] = def;
    PLUGIN.aktif[id] = true;
    delete PLUGIN.galat[id];
    simpanStatusPlugin();
  } catch (e) {
    bersihkanPlugin(id);
    PLUGIN.aktif[id] = false;
    PLUGIN.galat[id] = e && e.message ? e.message : String(e);
    simpanStatusPlugin();
    throw e;
  }
}
async function nonaktifkanPlugin(id) {
  const modeTerdampak = PLUGIN.simulasi.some((m) => m.pluginId === id && m.id === SIM.modeId);
  bersihkanPlugin(id);
  delete PLUGIN.galat[id];
  PLUGIN.aktif[id] = false;
  simpanStatusPlugin();
  if (modeTerdampak) pilihModeSim('standar');
  else segarkanModeSim();
  const ed = $('graph-editor');
  if (ed && !ed.classList.contains('hidden')) renderGraf();
  renderKomunitasUI();
}
async function ubahStatusPlugin(id, aktifkan) {
  if (PLUGIN.sibuk[id]) return;
  const p = pluginDef(id);
  PLUGIN.sibuk[id] = true;
  renderKomunitasUI();
  try {
    if (aktifkan) {
      await aktifkanPlugin(id);
      segarkanModeSim();
      const ed = $('graph-editor');
      if (ed && !ed.classList.contains('hidden')) renderGraf();
    } else {
      await nonaktifkanPlugin(id);
    }
  } catch (e) {
    showToast({
      kode: 'E_PLUGIN',
      pesan: `Plugin "${p ? p.nama : id}" gagal ${aktifkan ? 'diaktifkan' : 'dinonaktifkan'}: ${e && e.message ? e.message : e}`,
      saran: 'Periksa berkas plugin di web/community/plugins/ atau nonaktifkan plugin tersebut.',
    });
  } finally {
    delete PLUGIN.sibuk[id];
    PLUGIN.barusan = id;
    renderKomunitasUI();
    setTimeout(() => { if (PLUGIN.barusan === id) PLUGIN.barusan = null; }, 500);
  }
}
function ikonPlugin(p) {
  const id = String((p && p.id) || '').toLowerCase();
  const kat = (Array.isArray(p && p.kategori) ? p.kategori : []).map((k) => String(k).toLowerCase());
  if (kat.includes('efek') || id.includes('listrik')) return 'i-zap';
  if (kat.includes('simulasi') || id.includes('vortex')) return 'i-sim';
  if (kat.includes('referensi') || id.includes('referensi')) return 'i-layers';
  return 'i-community';
}

function pluginCocokCari(p, q) {
  if (!q) return true;
  const teks = [p.nama, p.id, p.penulis, p.deskripsi, ...(Array.isArray(p.kategori) ? p.kategori : []), ...(Array.isArray(p.izin) ? p.izin : [])]
    .filter(Boolean).join(' ').toLowerCase();
  return q.split(/\s+/).filter(Boolean).every((tok) => teks.includes(tok));
}

function posisikanPilFilter(animate) {
  const wrap = document.querySelector('.komunitas-filters');
  const pill = wrap ? wrap.querySelector('.komunitas-filter-pill') : null;
  const aktif = wrap ? wrap.querySelector('.komunitas-filter.aktif') : null;
  if (!wrap || !pill || !aktif) return;
  const tulis = () => {
    pill.style.width = `${aktif.offsetWidth}px`;
    pill.style.transform = `translateX(${aktif.offsetLeft}px)`;
  };
  const terlihat = aktif.offsetWidth > 0;
  if (!animate || !KOMUNITAS.pilSiap || !terlihat) {
    const trans = pill.style.transition;
    pill.style.transition = 'none';
    tulis();
    void pill.offsetWidth;
    pill.style.transition = trans;
    if (terlihat) KOMUNITAS.pilSiap = true;
  } else {
    tulis();
  }
}

function renderKomunitasUI() {
  const ul = $('plugin-list');
  const daftar = registryDaftar();
  const q = KOMUNITAS.cari.trim().toLowerCase();
  const cocokCari = (p) => pluginCocokCari(p, q);
  const nSemua = daftar.filter(cocokCari).length;
  const nAktif = daftar.filter((p) => cocokCari(p) && pluginAktif(p.id)).length;
  const nNon = nSemua - nAktif;
  const nSemuaEl = $('plugin-filter-semua');
  const nAktifEl = $('plugin-filter-aktif');
  const nNonEl = $('plugin-filter-nonaktif');
  if (nSemuaEl) nSemuaEl.textContent = String(nSemua);
  if (nAktifEl) nAktifEl.textContent = String(nAktif);
  if (nNonEl) nNonEl.textContent = String(nNon);
  document.querySelectorAll('.komunitas-filter').forEach((b) => {
    const aktif = (b.dataset.filter || 'semua') === KOMUNITAS.filter;
    b.classList.toggle('aktif', aktif);
    b.setAttribute('aria-pressed', aktif ? 'true' : 'false');
  });
  requestAnimationFrame(() => posisikanPilFilter(true));
  const daftarTampil = daftar.filter((p) => {
    if (!cocokCari(p)) return false;
    const aktif = pluginAktif(p.id);
    if (KOMUNITAS.filter === 'aktif') return aktif;
    if (KOMUNITAS.filter === 'nonaktif') return !aktif;
    return true;
  });
  const listCount = $('plugin-list-count');
  if (listCount) listCount.textContent = `${daftarTampil.length}/${daftar.length}`;
  if (ul) {
    ul.innerHTML = '';
    if (!daftar.length) {
      const li = document.createElement('li');
      li.className = 'plugin-empty';
      li.textContent = 'Registry plugin belum tersedia. Jalankan make web-data.';
      ul.appendChild(li);
    } else if (!daftarTampil.length) {
      const li = document.createElement('li');
      li.className = 'plugin-empty';
      li.textContent = q || KOMUNITAS.filter !== 'semua'
        ? 'Tidak ada plugin yang cocok dengan pencarian/filter.'
        : 'Belum ada plugin terpasang.';
      ul.appendChild(li);
    }
    for (const p of daftarTampil) {
      const aktif = pluginAktif(p.id);
      const sibuk = !!PLUGIN.sibuk[p.id];
      const li = document.createElement('li');
      li.className = 'plugin-item' + (aktif ? ' on' : '');
      li.dataset.pluginId = p.id || '';

      const ikon = document.createElement('span');
      ikon.className = 'plugin-icon' + (ikonPlugin(p) === 'i-zap' ? ' efek' : '');
      ikon.appendChild(buatIkon(ikonPlugin(p)));

      const utama = document.createElement('div');
      utama.className = 'plugin-main';
      const head = document.createElement('div');
      head.className = 'plugin-head';
      const idWrap = document.createElement('div');
      idWrap.className = 'plugin-id';
      const nama = document.createElement('span');
      nama.className = 'plugin-name';
      nama.textContent = p.nama || p.id;
      nama.title = p.nama || p.id;
      const meta = document.createElement('span');
      meta.className = 'plugin-meta';
      meta.textContent = `${p.versi || '—'} · ${p.penulis || '—'}`;
      idWrap.append(nama, meta);

      const tombol = document.createElement('button');
      tombol.type = 'button';
      tombol.className = 'plugin-toggle';
      tombol.setAttribute('role', 'switch');
      tombol.setAttribute('aria-checked', aktif ? 'true' : 'false');
      tombol.setAttribute('aria-label', `${aktif ? 'Nonaktifkan' : 'Aktifkan'} plugin ${p.nama || p.id}`);
      tombol.title = `${aktif ? 'Nonaktifkan' : 'Aktifkan'} plugin ${p.nama || p.id}`;
      tombol.disabled = sibuk;
      if (sibuk) tombol.setAttribute('aria-busy', 'true');
      if (PLUGIN.barusan === p.id) tombol.classList.add('is-init');
      tombol.addEventListener('click', () => { ubahStatusPlugin(p.id, !pluginAktif(p.id)); });
      head.append(idWrap, tombol);
      utama.appendChild(head);

      const desc = document.createElement('p');
      desc.className = 'plugin-desc';
      desc.textContent = p.deskripsi || '';
      utama.appendChild(desc);

      const foot = document.createElement('div');
      foot.className = 'plugin-foot';
      const badges = document.createElement('div');
      badges.className = 'plugin-badges';
      for (const kat of Array.isArray(p.kategori) ? p.kategori : []) {
        const b = document.createElement('span');
        const slug = String(kat).toLowerCase().replace(/[^a-z0-9_-]/g, '');
        b.className = 'plugin-badge' + (slug ? ' ' + slug : '');
        b.textContent = String(kat);
        badges.appendChild(b);
      }
      foot.appendChild(badges);
      if (aktif) {
        const nSim = PLUGIN.simulasi.filter((x) => x.pluginId === p.id).length;
        const nRef = PLUGIN.referensi.filter((x) => x.pluginId === p.id).length;
        const nEfek = PLUGIN.efek.filter((x) => x.pluginId === p.id).length;
        const bagian = [];
        if (nSim) bagian.push(`${nSim} simulasi`);
        if (nRef) bagian.push(`${nRef} referensi`);
        if (nEfek) bagian.push(`${nEfek} efek`);
        if (bagian.length) {
          const stats = document.createElement('span');
          stats.className = 'plugin-stats';
          stats.textContent = bagian.join(' · ');
          foot.appendChild(stats);
        }
      }
      utama.appendChild(foot);

      if (PLUGIN.galat[p.id]) {
        const err = document.createElement('p');
        err.className = 'plugin-error';
        err.textContent = `Gagal dimuat: ${PLUGIN.galat[p.id]}`;
        utama.appendChild(err);
      }
      li.append(ikon, utama);
      ul.appendChild(li);
    }
  }
  const count = $('komunitas-count');
  if (count) {
    const aktifN = daftar.filter((p) => pluginAktif(p.id)).length;
    count.textContent = `${aktifN}/${daftar.length} aktif`;
  }
  const refBox = $('referensi-list');
  if (refBox) {
    refBox.innerHTML = '';
    const refs = PLUGIN.referensi;
    const refCount = $('referensi-count');
    if (refCount) refCount.textContent = `${refs.length} item`;
    if (!refs.length) {
      const kosong = document.createElement('div');
      kosong.className = 'referensi-kosong';
      kosong.textContent = 'Belum ada referensi barang. Aktifkan plugin referensi di atas.';
      refBox.appendChild(kosong);
    }
    for (const ref of refs) {
      const item = document.createElement('div');
      item.className = 'ref-item';
      item.title = ref.sumber || ref.nama;
      const head = document.createElement('div');
      head.className = 'ref-head';
      const nama = document.createElement('span');
      nama.className = 'ref-nama';
      nama.textContent = ref.nama;
      const kat = document.createElement('span');
      kat.className = 'ref-kat';
      kat.textContent = ref.kategori;
      head.append(nama, kat);
      item.appendChild(head);
      if (ref.ringkas) {
        const p = document.createElement('p');
        p.className = 'ref-ringkas';
        p.textContent = ref.ringkas;
        item.appendChild(p);
      }
      if (ref.spesifikasi.length) {
        const ulSpec = document.createElement('ul');
        ulSpec.className = 'ref-specs';
        for (const s of ref.spesifikasi) {
          const liSpec = document.createElement('li');
          liSpec.textContent = s;
          ulSpec.appendChild(liSpec);
        }
        item.appendChild(ulSpec);
      }
      const tambah = document.createElement('button');
      tambah.type = 'button';
      tambah.className = 'btn btn-small ref-add';
      tambah.textContent = 'Tambah ke Graf';
      tambah.setAttribute('aria-label', `Tambahkan referensi ${ref.nama} ke Graf Node`);
      tambah.title = `Muat preset ${ref.nama} ke editor Graf Simpul`;
      tambah.addEventListener('click', () => muatReferensiKeGraf(ref));
      item.appendChild(tambah);
      refBox.appendChild(item);
    }
  }
}


// ---------- Asisten AI BYOK (OpenAI-compatible) ----------
function endpointChat(ep) {
  let s = String(ep || '').trim().replace(/\/+$/, '');
  if (!s) throw new Error('Endpoint wajib diisi.');
  let u;
  try { u = new URL(s); } catch (_) { throw new Error('Endpoint harus URL http(s) yang valid.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Endpoint harus http:// atau https://.');
  if (/\/chat\/completions$/i.test(s)) return s;
  if (!u.pathname || u.pathname === '/') return `${u.origin}/v1/chat/completions`;
  return `${s}/chat/completions`;
}

function tulisByokLokal() {
  const isi = {
    endpoint: CHAT.endpoint,
    model: CHAT.model,
    apiKey: CHAT.apiKey,
    konteks: CHAT.konteks,
    tersimpan: CHAT.tersimpan,
    permanen: !!CHAT.simpanPermanen,
  };
  if (CHAT.simpanPermanen) {
    tulisPenyimpanan(BYOK_KEY, isi);
    hapusPenyimpananSesi(BYOK_KEY);
  } else {
    tulisPenyimpananSesi(BYOK_KEY, isi);
    try { window.localStorage.removeItem(BYOK_KEY); } catch (_) { /* abaikan */ }
  }
}

function aturStatusChat() {
  const el = $('chat-status');
  if (!el) return;
  const siap = !!(CHAT.tersimpan && CHAT.model && CHAT.endpoint);
  el.textContent = siap ? (CHAT.apiKey ? 'BYOK siap' : 'lokal siap') : 'belum diatur';
  const lokasiKunci = CHAT.simpanPermanen ? 'localStorage (permanen)' : 'sessionStorage (tab ini)';
  el.title = siap
    ? `${CHAT.model} · ${CHAT.endpoint}${CHAT.apiKey ? ` · kunci di ${lokasiKunci}` : ' · tanpa kunci'}`
    : 'Atur provider dan API key di panel chat';
}

function tampilkanGalatKonfig(pesan) {
  const el = $('chat-config-galat');
  if (!el) return;
  if (pesan) {
    el.textContent = pesan;
    el.classList.remove('hidden');
  } else {
    el.textContent = '';
    el.classList.add('hidden');
  }
}

function aturPanelKonfigChat(buka, fokus) {
  const box = $('chat-config');
  const btn = $('chat-config-toggle');
  if (!box || !btn) return;
  box.classList.toggle('hidden', !buka);
  btn.setAttribute('aria-expanded', buka ? 'true' : 'false');
  if (buka && fokus !== false) {
    const el = $('chat-endpoint');
    if (el) el.focus({ preventScroll: true });
  }
}

function muatByok() {
  // Default: sessionStorage (hilang saat tab ditutup). localStorage hanya
  // dipakai bila pengguna sebelumnya mencentang "Simpan permanen".
  let simpanan = bacaPenyimpananSesi(BYOK_KEY);
  let permanen = false;
  if (!simpanan) {
    let lokal = null;
    try { lokal = bacaPenyimpanan(BYOK_KEY); } catch (_) { lokal = null; }
    if (lokal && typeof lokal === 'object' && lokal.permanen === true) {
      simpanan = lokal;
      permanen = true;
    } else if (lokal && typeof lokal === 'object') {
      // Migrasi aman dari versi lama: pindahkan ke sessionStorage dan bersihkan localStorage.
      if (typeof lokal.apiKey === 'string' && lokal.apiKey) {
        simpanan = Object.assign({}, lokal, { permanen: false });
        tulisPenyimpananSesi(BYOK_KEY, simpanan);
      }
      try { window.localStorage.removeItem(BYOK_KEY); } catch (_) { /* abaikan */ }
    }
  }
  CHAT.simpanPermanen = permanen;
  if (simpanan && typeof simpanan === 'object') {
    if (typeof simpanan.endpoint === 'string' && simpanan.endpoint.trim()) CHAT.endpoint = simpanan.endpoint.trim();
    if (typeof simpanan.model === 'string' && simpanan.model.trim()) CHAT.model = simpanan.model.trim();
    if (typeof simpanan.apiKey === 'string') CHAT.apiKey = simpanan.apiKey;
    CHAT.konteks = simpanan.konteks !== false;
    CHAT.tersimpan = !!simpanan.tersimpan;
  }
  const ep = $('chat-endpoint');
  const model = $('chat-model');
  const key = $('chat-api-key');
  const konteks = $('chat-konteks');
  const permanenEl = $('chat-simpan-permanen');
  if (ep) ep.value = CHAT.endpoint;
  if (model) model.value = CHAT.model;
  if (key) key.value = CHAT.apiKey;
  if (konteks) konteks.checked = CHAT.konteks;
  if (permanenEl) permanenEl.checked = CHAT.simpanPermanen;
  aturStatusChat();
  aturPanelKonfigChat(false, false);
  renderChatPesan();
}

function simpanByok() {
  const epEl = $('chat-endpoint');
  const modelEl = $('chat-model');
  const keyEl = $('chat-api-key');
  const konteksEl = $('chat-konteks');
  const permanenEl = $('chat-simpan-permanen');
  try {
    const endpoint = (epEl ? epEl.value : CHAT.endpoint).trim();
    const model = (modelEl ? modelEl.value : '').trim();
    const apiKey = (keyEl ? keyEl.value : '').trim();
    if (!endpoint) throw new Error('Endpoint wajib diisi.');
    if (!model) throw new Error('Nama model wajib diisi.');
    endpointChat(endpoint);
    CHAT.endpoint = endpoint;
    CHAT.model = model;
    CHAT.apiKey = apiKey;
    CHAT.konteks = konteksEl ? !!konteksEl.checked : true;
    CHAT.simpanPermanen = permanenEl ? !!permanenEl.checked : false;
    CHAT.tersimpan = true;
    tulisByokLokal();
    tampilkanGalatKonfig('');
    const info = $('chat-config-info');
    if (info) {
      info.textContent = CHAT.simpanPermanen
        ? 'Konfigurasi + API key disimpan permanen di localStorage peramban ini. Peringatan: plugin komunitas satu-origin dapat membacanya. Kunci tidak dikirim ke server Flowform.'
        : 'Konfigurasi + API key disimpan di sessionStorage (hilang saat tab ditutup). Kunci tidak dikirim ke server Flowform.';
    }
    aturStatusChat();
    aturPanelKonfigChat(false);
    const toggle = $('chat-config-toggle');
    if (toggle) toggle.focus();
  } catch (e) {
    tampilkanGalatKonfig(e && e.message ? e.message : String(e));
  }
}

function hapusKunciByok() {
  CHAT.apiKey = '';
  const keyEl = $('chat-api-key');
  if (keyEl) keyEl.value = '';
  hapusPenyimpananSesi(BYOK_KEY);
  try { window.localStorage.removeItem(BYOK_KEY); } catch (_) { /* abaikan */ }
  aturStatusChat();
  const info = $('chat-config-info');
  if (info) info.textContent = 'API key dihapus dari sessionStorage dan localStorage peramban ini.';
}

function aturTinggiChatInput() {
  const input = $('chat-input');
  if (!input) return;
  input.style.height = 'auto';
  const tinggi = Math.min(112, Math.max(52, input.scrollHeight || 52));
  input.style.height = `${tinggi}px`;
}

function gulirChat() {
  const box = $('chat-messages');
  if (box) box.scrollTop = box.scrollHeight;
}

function renderChatPesan() {
  const box = $('chat-messages');
  const quick = $('chat-quick');
  if (quick) quick.classList.toggle('hidden', CHAT.pesan.length > 0);
  if (!box) return;
  box.innerHTML = '';
  if (!CHAT.pesan.length) {
    const kosong = document.createElement('div');
    kosong.className = 'chat-empty';
    kosong.appendChild(buatIkon('i-spark'));
    const judul = document.createElement('strong');
    judul.textContent = 'Asisten desain Flowform';
    const isi = document.createElement('span');
    isi.textContent = 'Minta perubahan parameter, bahan, atau mode lewat chat. Atur provider OpenAI-compatible lewat tombol Provider; secara default API key disimpan di sessionStorage tab ini.';
    kosong.append(judul, isi);
    box.appendChild(kosong);
    return;
  }
  for (const m of CHAT.pesan) {
    const el = document.createElement('div');
    el.className = `chat-msg ${m.role}${m.loading ? ' is-loading' : ''}`;
    const meta = document.createElement('div');
    meta.className = 'chat-msg-meta';
    const siapa = document.createElement('span');
    siapa.textContent = m.role === 'user' ? 'Anda' : (m.role === 'error' ? 'Galat' : 'Asisten');
    const jam = document.createElement('span');
    jam.textContent = m.waktu ? new Date(m.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
    meta.append(siapa, jam);
    const isi = document.createElement('div');
    isi.className = 'chat-msg-body';
    isi.textContent = m.isi || '';
    el.append(meta, isi);
    if (Array.isArray(m.aksi) && m.aksi.length) {
      const aksiBox = document.createElement('div');
      aksiBox.className = 'chat-actions';
      for (const a of m.aksi) {
        const badge = document.createElement('span');
        badge.className = 'chat-action-badge' + (a.ok ? '' : ' gagal');
        badge.textContent = String(a.teks || (a.ok ? '✓ aksi diterapkan' : '✗ aksi gagal'));
        aksiBox.appendChild(badge);
      }
      el.appendChild(aksiBox);
    }
    box.appendChild(el);
  }
  box.scrollTop = box.scrollHeight;
}

function tambahPesanChat(role, isi, opsi) {
  const m = { role, isi, waktu: Date.now(), loading: !!(opsi && opsi.loading) };
  CHAT.pesan.push(m);
  renderChatPesan();
  return m;
}

function konteksDesainAktif() {
  if (!app || !Array.isArray(app.params) || !app.params.length) return '';
  const daftar = app.params.map((p) => {
    const batas = [];
    if (p.min !== undefined) batas.push(`min=${p.min}`);
    if (p.maks !== undefined) batas.push(`maks=${p.maks}`);
    if (p.langkah !== undefined) batas.push(`langkah=${p.langkah}`);
    return `- ${p.nama}=${teksNilaiInput(p, p.nilai)}${p.satuan ? ' ' + p.satuan : ''}${batas.length ? ` (${batas.join(', ')})` : ''}`;
  }).join('\n');
  const bahan = (app.lastJson && app.lastJson.bahan) || '—';
  const daftarBahan = (Array.isArray(app.materials) ? app.materials : []).map((m) => m.nama).filter(Boolean);
  const baris = [
    'Konteks desain aktif Flowform (hanya baca):',
    `- Berkas: ${app.desain || '—'}`,
    `- Bahan aktif: ${bahan}`,
    `- Bahan tersedia: ${daftarBahan.length ? daftarBahan.join(', ') : 'PET, ABS, PLA, PETG, aluminium, baja, titanium, air, kaca'}`,
    `- Mode: ${app.mode || 'fisika'}`,
    '- Parameter aktif:',
    daftar,
  ];
  return baris.join('\n');
}

function bangunSistemChat() {
  const baris = [
    'Anda adalah asisten desain CAD di Flowform, studio CAD parametrik lokal.',
    'Jawab ringkas dan praktis dalam bahasa yang dipakai pengguna.',
    'Anda dapat mengusulkan aksi desain terstruktur yang dieksekusi oleh frontend Flowform.',
    'Aksi yang didukung (HANYA tipe berikut):',
    '- {"type":"set_param","name":"<nama_param>","value":<angka>} untuk mengubah parameter @param yang ada di konteks; nilai harus dalam rentang min/maks.',
    '- {"type":"set_material","value":"<nama_bahan>"} untuk mengganti bahan aktif; gunakan nama dari daftar bahan tersedia.',
    '- {"type":"set_mode","value":"fisika"|"artistik"} untuk mengganti mode tampilan.',
    'Jika pengguna meminta mengubah ukuran/bahan/mode, tulis penjelasan singkat lalu SATU blok kode berpagar ```json berisi {"actions":[...]} di akhir jawaban.',
    'Jika pengguna hanya bertanya atau meminta saran, JANGAN sertakan blok aksi.',
    'Jangan mengklaim sudah mengubah apa pun; frontend yang menerapkan aksi dan menampilkan badge konfirmasi.',
    'Untuk permintaan relatif (misalnya "perbesar 20%"), hitung nilai absolut dari nilai sekarang, patuhi langkah, dan pastikan masih dalam rentang min/maks.',
    'Untuk analisis kekuatan bahan, gunakan pengetahuan umum dan parameter/ bahan aktif; jangan mengarang hasil simulasi numerik yang tidak tersedia.',
  ];
  if (CHAT.konteks) {
    const ctx = konteksDesainAktif();
    if (ctx) baris.push('', ctx);
  }
  return baris.join('\n');
}

function ekstrakTeksJawaban(data) {
  const m = data && data.choices && data.choices[0] && data.choices[0].message;
  let c = m && m.content;
  if (Array.isArray(c)) c = c.map((x) => (typeof x === 'string' ? x : (x && x.text) || '')).join('');
  if (typeof c !== 'string' || !c.trim()) throw new Error('Respons provider tidak berisi teks jawaban.');
  return c.trim();
}

function batasObjekJson(teks, mulai) {
  let dalamTeks = false;
  let escape = false;
  let kedalaman = 0;
  for (let i = mulai; i < teks.length; i++) {
    const c = teks[i];
    if (dalamTeks) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') dalamTeks = false;
      continue;
    }
    if (c === '"') dalamTeks = true;
    else if (c === '{') kedalaman++;
    else if (c === '}') {
      kedalaman--;
      if (kedalaman === 0) return i;
    }
  }
  return -1;
}

function parseAksiChat(teks) {
  const mentah = String(teks || '');
  const re = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(mentah)) !== null) {
    try {
      const j = JSON.parse(m[1].trim());
      if (j && Array.isArray(j.actions)) {
        const sisa = (mentah.slice(0, m.index) + mentah.slice(m.index + m[0].length)).replace(/\n{3,}/g, '\n\n').trim();
        return { teks: sisa, actions: j.actions };
      }
    } catch (_) { /* coba blok berikutnya */ }
  }
  const trims = mentah.trim();
  if (trims.startsWith('{')) {
    try {
      const j = JSON.parse(trims);
      if (j && Array.isArray(j.actions)) return { teks: '', actions: j.actions };
    } catch (_) { /* lanjut scan */ }
  }
  for (let i = 0; i < mentah.length; i++) {
    if (mentah[i] !== '{') continue;
    const akhir = batasObjekJson(mentah, i);
    if (akhir < 0) continue;
    try {
      const j = JSON.parse(mentah.slice(i, akhir + 1));
      if (j && Array.isArray(j.actions)) {
        const sisa = (mentah.slice(0, i) + mentah.slice(akhir + 1)).trim();
        return { teks: sisa, actions: j.actions };
      }
    } catch (_) { /* lanjut */ }
  }
  return { teks: mentah.trim(), actions: [] };
}

async function tungguAppSiap(batasMs) {
  const t0 = Date.now();
  while (app.sibuk) {
    if (Date.now() - t0 > (batasMs || 30000)) throw new Error('Aplikasi masih sibuk; coba lagi sebentar.');
    await new Promise((r) => setTimeout(r, 60));
  }
}

async function eksekusiAksiChat(actions) {
  const hasil = [];
  const daftar = Array.isArray(actions) ? actions.slice(0, 16) : [];
  if (!daftar.length) return hasil;
  let perluRebuild = false;
  let paramBerubah = false;
  for (const a of daftar) {
    try {
      if (!a || typeof a !== 'object') throw new Error('format aksi tidak valid');
      const tipe = String(a.type || '').toLowerCase();
      if (tipe === 'set_param') {
        await tungguAppSiap();
        if (!app.desain || !Array.isArray(app.params) || !app.params.length) throw new Error('tidak ada desain aktif');
        const namaRaw = String(a.name || '').trim();
        const normal = namaRaw.toLowerCase().replace(/[\s-]+/g, '_');
        const p = app.params.find((x) => x.nama === namaRaw) ||
          app.params.find((x) => x.nama.toLowerCase() === normal) ||
          app.params.find((x) => x.nama.toLowerCase() === namaRaw.toLowerCase());
        if (!p) throw new Error(`parameter "${namaRaw}" tidak ditemukan`);
        const angka = Number(typeof a.value === 'string' ? a.value.replace(',', '.') : a.value);
        if (!Number.isFinite(angka)) throw new Error('nilai bukan angka');
        const pesan = pesanValidasiParam(p, String(angka));
        if (pesan) throw new Error(pesan);
        const saved = pastikanOk(await apiPost('/api/param', {
          desain: app.desain, nama: p.nama, nilai: angka, hash_diharapkan: app.hash,
        }));
        app.params = saved.params || app.params;
        app.sumber = saved.sumber || app.sumber;
        app.mtime = saved.mtime;
        app.ukuran = saved.ukuran;
        app.hash = saved.hash || app.hash;
        const baru = app.params.find((x) => x.nama === p.nama) || p;
        hasil.push({ ok: true, teks: `✓ ${p.nama} → ${teksNilaiInput(baru, baru.nilai)}${baru.satuan ? ' ' + baru.satuan : ''}` });
        perluRebuild = true;
        paramBerubah = true;
      } else if (tipe === 'set_material') {
        await tungguAppSiap();
        if (!app.desain) throw new Error('tidak ada desain aktif');
        if (app.desain === GRAF_DESAIN) throw new Error('bahan kanvas graf dikelola generator graf');
        const diminta = String(a.value || '').trim().toLowerCase();
        const daftarBahan = Array.isArray(app.materials) ? app.materials : [];
        const m = daftarBahan.find((x) => String(x.nama).toLowerCase() === diminta);
        if (!m) throw new Error(`bahan "${a.value}" tidak dikenal`);
        const saved = pastikanOk(await apiPost('/api/bahan', {
          desain: app.desain, bahan: m.nama, hash_diharapkan: app.hash,
        }));
        app.sumber = saved.sumber || app.sumber;
        app.mtime = saved.mtime;
        app.ukuran = saved.ukuran;
        app.hash = saved.hash || app.hash;
        hasil.push({ ok: true, teks: `✓ bahan → ${m.nama}` });
        perluRebuild = true;
      } else if (tipe === 'set_mode') {
        const diminta = String(a.value || '').trim().toLowerCase();
        const mode = (diminta === 'artistik' || diminta === 'artistic') ? 'artistik'
          : ((diminta === 'fisika' || diminta === 'physics') ? 'fisika' : '');
        if (!mode) throw new Error('mode harus "fisika" atau "artistik"');
        terapkanModeTampilan(mode, { simpan: true });
        hasil.push({ ok: true, teks: `✓ mode → ${mode === 'artistik' ? 'Artistik' : 'Fisika'}` });
      } else {
        throw new Error(`tipe aksi "${a.type}" tidak didukung`);
      }
    } catch (e) {
      const pesan = e && (e.pesan || e.message) ? (e.pesan || e.message) : String(e);
      hasil.push({ ok: false, teks: `✗ ${a && a.type ? a.type : 'aksi'}: ${pesan}` });
    }
  }
  if (paramBerubah) {
    sinkronGrafDariParams();
    bersihkanTandaAgen();
    renderParams();
    syncOutputParam();
  }
  if (perluRebuild) {
    try {
      const j = await aksiGenerate();
      if (j && j.ok) hasil.push({ ok: true, teks: '✓ Generate Mesh' });
      else hasil.push({ ok: false, teks: '✗ Generate Mesh gagal' });
    } catch (e) {
      const pesan = e && (e.pesan || e.message) ? (e.pesan || e.message) : String(e);
      hasil.push({ ok: false, teks: `✗ Generate Mesh: ${pesan}` });
    }
  }
  return hasil;
}

function aturTombolChat() {
  const btn = $('chat-kirim');
  if (!btn) return;
  const use = btn.querySelector('use');
  if (use) use.setAttribute('href', CHAT.sibuk ? '#i-x' : '#i-send');
  btn.classList.toggle('is-stop', CHAT.sibuk);
  btn.setAttribute('aria-label', CHAT.sibuk ? 'Hentikan permintaan' : 'Kirim pesan');
  btn.title = CHAT.sibuk ? 'Hentikan permintaan' : 'Kirim pesan (Enter)';
}

function samarkanKunci(teks) {
  let t = String(teks || '');
  if (CHAT.apiKey && CHAT.apiKey.length >= 4) t = t.split(CHAT.apiKey).join('[kunci disembunyikan]');
  return t;
}

async function pesanGalatHttp(res) {
  let raw = '';
  try { raw = await res.text(); } catch (_) { raw = ''; }
  let pesan = '';
  try {
    const j = JSON.parse(raw);
    if (j && j.error) pesan = typeof j.error === 'string' ? j.error : (j.error.message || '');
  } catch (_) {
    if (raw) pesan = raw.slice(0, 200);
  }
  return samarkanKunci(`Provider mengembalikan HTTP ${res.status}${pesan ? ': ' + pesan : ''}`);
}

function kirimPermintaanChat(url, headers, pesanApi, stream, signal) {
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: CHAT.model, messages: pesanApi, temperature: 0.4, stream: !!stream }),
    signal,
  });
}

// Pembaca SSE OpenAI-compatible: data: {...choices[0].delta.content} ... [DONE].
// Mengembalikan { teks, selesai, galat }; selesai=true hanya bila [DONE] diterima.
async function bacaSseChat(res, onDelta, signal) {
  const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  let teks = '';
  let selesai = false;
  let galat = null;
  if (!reader) {
    return { teks, selesai, galat: new Error('Respons stream tidak memiliki body yang dapat dibaca.') };
  }
  const dec = new TextDecoder('utf-8');
  let buf = '';
  const prosesBlok = (blok) => {
    const dataLines = [];
    for (const baris of String(blok).split(/\r?\n/)) {
      if (baris.startsWith('data:')) dataLines.push(baris.slice(5).replace(/^ /, ''));
    }
    if (!dataLines.length) return;
    const payload = dataLines.join('\n').trim();
    if (!payload) return;
    if (payload === '[DONE]') { selesai = true; return; }
    try {
      const j = JSON.parse(payload);
      if (j && j.error) {
        const pesan = typeof j.error === 'string' ? j.error : (j.error.message || 'galat provider');
        galat = new Error(samarkanKunci(pesan));
        return;
      }
      const pilihan = j && Array.isArray(j.choices) ? j.choices[0] : null;
      const delta = pilihan && (pilihan.delta || pilihan.message);
      let isi = delta && delta.content;
      if (Array.isArray(isi)) isi = isi.map((x) => (typeof x === 'string' ? x : (x && x.text) || '')).join('');
      if (typeof isi === 'string' && isi.length) {
        teks += isi;
        onDelta(isi);
      }
    } catch (_) { /* abaikan event SSE yang rusak */ }
  };
  try {
    while (!selesai) {
      const { value, done } = await reader.read();
      if (done) { buf += dec.decode(); break; }
      buf += dec.decode(value, { stream: true });
      let cocok = buf.match(/\r?\n\r?\n/);
      while (cocok && !selesai) {
        const idx = cocok.index;
        const blok = buf.slice(0, idx);
        buf = buf.slice(idx + cocok[0].length);
        prosesBlok(blok);
        cocok = buf.match(/\r?\n\r?\n/);
      }
    }
    if (!selesai && buf.trim()) prosesBlok(buf);
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    galat = e;
  } finally {
    try { reader.releaseLock(); } catch (_) { /* abaikan */ }
  }
  return { teks, selesai, galat };
}

async function kirimChat() {
  if (CHAT.sibuk) {
    if (CHAT.abort) CHAT.abort.abort();
    return;
  }
  const input = $('chat-input');
  const teks = input ? input.value.trim() : '';
  if (!teks) return;
  if (!CHAT.tersimpan || !CHAT.model || !CHAT.endpoint) {
    aturPanelKonfigChat(true);
    tampilkanGalatKonfig('Simpan konfigurasi provider dulu sebelum mengirim pesan.');
    return;
  }
  let url;
  try { url = endpointChat(CHAT.endpoint); } catch (e) {
    aturPanelKonfigChat(true);
    tampilkanGalatKonfig(e && e.message ? e.message : String(e));
    return;
  }
  tampilkanGalatKonfig('');
  if (input) { input.value = ''; aturTinggiChatInput(); }
  tambahPesanChat('user', teks);
  const placeholder = tambahPesanChat('assistant', 'Menghubungi provider…', { loading: true });
  const riwayat = CHAT.pesan
    .filter((m) => !m.loading && (m.role === 'user' || m.role === 'assistant'))
    .slice(-16)
    .map((m) => ({ role: m.role, content: m.isi }));
  const pesanApi = [{ role: 'system', content: bangunSistemChat() }, ...riwayat];
  CHAT.sibuk = true;
  CHAT.abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const signal = CHAT.abort ? CHAT.abort.signal : undefined;
  aturTombolChat();
  const timer = setTimeout(() => { if (CHAT.abort) CHAT.abort.abort(); }, 90000);
  let parsial = '';
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (CHAT.apiKey) headers.Authorization = `Bearer ${CHAT.apiKey}`;

    // 1) Coba streaming SSE; bila gagal jaringan/stream tidak didukung -> fallback non-stream.
    let res = null;
    let pakaiStream = true;
    let resJsonSiap = false;
    try {
      res = await kirimPermintaanChat(url, headers, pesanApi, true, signal);
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      pakaiStream = false;
      res = null;
    }
    if (res && res.ok && pakaiStream) {
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/event-stream')) {
        // Provider mengabaikan stream:true dan sudah mengirim JSON biasa.
        pakaiStream = false;
        resJsonSiap = true;
      }
    } else if (res && !res.ok && pakaiStream && [400, 404, 405, 415, 422, 501].includes(res.status)) {
      // Provider menolak mode stream: coba non-stream sekali.
      pakaiStream = false;
      resJsonSiap = true;
      res = await kirimPermintaanChat(url, headers, pesanApi, false, signal);
    }
    if (!res) {
      pakaiStream = false;
      resJsonSiap = true;
      res = await kirimPermintaanChat(url, headers, pesanApi, false, signal);
    }
    if (!res.ok) throw new Error(await pesanGalatHttp(res));

    let mentah = '';
    let lengkap = true;
    if (pakaiStream) {
      const hasil = await bacaSseChat(res, (delta) => {
        parsial += delta;
        placeholder.isi = parsial;
        renderChatPesan();
      }, signal);
      mentah = hasil.teks;
      lengkap = hasil.selesai;
      if (hasil.galat) throw hasil.galat;
      if (!lengkap) {
        if (parsial.trim()) {
          // Koneksi putus di tengah: pertahankan teks parsial, jangan jalankan aksi.
          placeholder.isi = `${parsial}\n\n[Koneksi terputus sebelum jawaban selesai.]`;
          placeholder.loading = false;
          renderChatPesan();
          return;
        }
        // Tidak ada teks sama sekali: fallback non-stream sekali.
        pakaiStream = false;
        resJsonSiap = false;
        res = null;
      }
    }
    if (!pakaiStream) {
      let resJson = resJsonSiap ? res : null;
      if (!resJson) resJson = await kirimPermintaanChat(url, headers, pesanApi, false, signal);
      if (!resJson.ok) throw new Error(await pesanGalatHttp(resJson));
      const data = await resJson.json();
      mentah = ekstrakTeksJawaban(data);
      lengkap = true;
    }
    if (!lengkap) throw new Error('Koneksi stream terputus sebelum jawaban diterima.');

    const terurai = parseAksiChat(mentah);
    if (terurai.actions.length) {
      placeholder.isi = 'Menerapkan aksi desain…';
      renderChatPesan();
      placeholder.aksi = await eksekusiAksiChat(terurai.actions);
      placeholder.isi = terurai.teks || 'Aksi desain diterapkan.';
    } else {
      placeholder.isi = terurai.teks || mentah;
    }
    placeholder.loading = false;
    renderChatPesan();
  } catch (e) {
    const batal = e && e.name === 'AbortError';
    placeholder.role = 'error';
    placeholder.loading = false;
    if (batal) {
      placeholder.isi = parsial.trim()
        ? `${parsial}\n\n[Permintaan dibatalkan.]`
        : 'Permintaan dibatalkan atau melewati batas waktu 90 detik.';
    } else {
      placeholder.isi = samarkanKunci(`Gagal memanggil provider: ${e && e.message ? e.message : e}\nPeriksa endpoint, model, API key, koneksi, dan izin CORS provider.`);
    }
    renderChatPesan();
  } finally {
    clearTimeout(timer);
    CHAT.sibuk = false;
    CHAT.abort = null;
    aturTombolChat();
  }
}

function bersihkanChat() {
  if (CHAT.sibuk && CHAT.abort) CHAT.abort.abort();
  CHAT.pesan = [];
  renderChatPesan();
}

function pasangChatUI() {
  const cfg = $('chat-config');
  if (cfg) cfg.addEventListener('submit', (e) => { e.preventDefault(); simpanByok(); });
  const toggle = $('chat-config-toggle');
  if (toggle) toggle.addEventListener('click', () => {
    const box = $('chat-config');
    aturPanelKonfigChat(!!(box && box.classList.contains('hidden')));
  });
  const hapus = $('chat-hapus-kunci');
  if (hapus) hapus.addEventListener('click', hapusKunciByok);
  const form = $('chat-form');
  if (form) form.addEventListener('submit', (e) => { e.preventDefault(); kirimChat(); });
  const input = $('chat-input');
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); kirimChat(); }
    });
    input.addEventListener('input', aturTinggiChatInput);
  }
  const konteks = $('chat-konteks');
  if (konteks) konteks.addEventListener('change', () => {
    CHAT.konteks = !!konteks.checked;
    if (CHAT.tersimpan) tulisByokLokal();
  });
  const bersih = $('chat-bersihkan');
  if (bersih) bersih.addEventListener('click', bersihkanChat);
  document.querySelectorAll('.chat-chip').forEach((b) => {
    b.addEventListener('click', () => {
      const input = $('chat-input');
      if (!input) return;
      input.value = b.dataset.prompt || b.textContent || '';
      aturTinggiChatInput();
      if (input.value.trim()) kirimChat();
    });
  });
  document.addEventListener('click', (e) => {
    const box = $('chat-config');
    if (!box || box.classList.contains('hidden')) return;
    const toggle = $('chat-config-toggle');
    if (box.contains(e.target) || (toggle && toggle.contains(e.target))) return;
    aturPanelKonfigChat(false, false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const box = $('chat-config');
    if (box && !box.classList.contains('hidden')) aturPanelKonfigChat(false, false);
  });
  aturTinggiChatInput();
}

function pasangKomunitasUI() {
  const cari = $('plugin-search');
  if (cari) {
    cari.addEventListener('input', () => {
      KOMUNITAS.cari = cari.value || '';
      renderKomunitasUI();
    });
  }
  document.querySelectorAll('.komunitas-filter').forEach((b) => {
    b.addEventListener('click', () => {
      KOMUNITAS.filter = b.dataset.filter || 'semua';
      renderKomunitasUI();
    });
  });
  window.addEventListener('resize', () => posisikanPilFilter(false));
}

function ukuranModulRingkas(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '—';
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} KB`;
  return `${(v / (1024 * 1024)).toLocaleString('id-ID', { maximumFractionDigits: 2 })} MB`;
}

function renderModulMurni() {
  const box = $('modul-list');
  if (!box) return;
  box.innerHTML = '';
  const hitung = $('modul-count');
  const data = MODUL_MURNI.data;
  if (!data) {
    if (hitung) hitung.textContent = MODUL_MURNI.galat ? 'galat' : 'memuat…';
    const el = document.createElement('div');
    el.className = 'modul-kosong' + (MODUL_MURNI.galat ? ' error' : '');
    el.textContent = MODUL_MURNI.galat
      ? `Registry modul tidak tersedia: ${MODUL_MURNI.galat}`
      : 'Memeriksa modul Alir murni…';
    box.appendChild(el);
    return;
  }
  const modul = Array.isArray(data.modul) ? data.modul : [];
  const ditolak = Array.isArray(data.ditolak) ? data.ditolak : [];
  if (hitung) hitung.textContent = `${modul.length} lolos · ${ditolak.length} ditolak`;
  if (!modul.length && !ditolak.length) {
    const el = document.createElement('div');
    el.className = 'modul-kosong';
    el.textContent = 'Belum ada modul Alir murni di folder modul/.';
    box.appendChild(el);
    return;
  }
  for (const m of modul) {
    const item = document.createElement('div');
    item.className = 'modul-item';
    const head = document.createElement('div');
    head.className = 'modul-head';
    const nama = document.createElement('strong');
    nama.className = 'modul-nama';
    nama.textContent = String(m.nama || m.berkas || 'modul');
    const status = document.createElement('span');
    status.className = 'modul-status';
    status.textContent = 'murni';
    head.append(nama, status);
    const meta = document.createElement('span');
    meta.className = 'modul-meta';
    meta.textContent = `${m.berkas || 'modul/'} · ${ukuranModulRingkas(m.ukuran)}`;
    const hash = document.createElement('code');
    hash.className = 'modul-hash';
    hash.textContent = String(m.hash || '—');
    hash.title = `SHA-256 ${m.hash || ''}`;
    item.append(head, meta, hash);
    box.appendChild(item);
  }
  for (const d of ditolak) {
    const item = document.createElement('div');
    item.className = 'modul-item ditolak';
    const head = document.createElement('div');
    head.className = 'modul-head';
    const nama = document.createElement('strong');
    nama.className = 'modul-nama';
    nama.textContent = String(d.berkas || 'berkas');
    const status = document.createElement('span');
    status.className = 'modul-status ditolak';
    status.textContent = 'ditolak';
    head.append(nama, status);
    const alasan = document.createElement('span');
    alasan.className = 'modul-alasan';
    const bagian = [String(d.alasan || 'tidak lolos penyaring murni')];
    if (d.token) bagian.push(`token ${d.token}`);
    if (Number(d.baris) > 0) bagian.push(`baris ${d.baris}`);
    alasan.textContent = bagian.join(' · ');
    item.append(head, alasan);
    box.appendChild(item);
  }
}

async function muatModulMurni() {
  MODUL_MURNI.data = null;
  MODUL_MURNI.galat = '';
  renderModulMurni();
  try {
    const j = pastikanOk(await apiGet('/api/modul'));
    MODUL_MURNI.data = {
      modul: Array.isArray(j.modul) ? j.modul : [],
      ditolak: Array.isArray(j.ditolak) ? j.ditolak : [],
    };
  } catch (e) {
    MODUL_MURNI.data = null;
    MODUL_MURNI.galat = e && e.message ? e.message : String(e);
  }
  renderModulMurni();
}

async function muatRegistry(reg) {
  PLUGIN.registry = (reg && typeof reg === 'object') ? reg : { versi: '', plugin: [] };
  PLUGIN.aktif = {};
  PLUGIN.modul = {};
  PLUGIN.efek = [];
  PLUGIN.simulasi = [];
  PLUGIN.referensi = [];
  PLUGIN.galat = {};
  PLUGIN.sibuk = {};
  const tersimpan = bacaPenyimpanan(PLUGIN_KEY) || {};
  for (const p of registryDaftar()) {
    PLUGIN.aktif[p.id] = typeof tersimpan[p.id] === 'boolean' ? tersimpan[p.id] : !!p.aktif_bawaan;
  }
  renderKomunitasUI();
  for (const p of registryDaftar()) {
    if (!PLUGIN.aktif[p.id]) continue;
    try { await aktifkanPlugin(p.id); } catch (_) { /* galat disimpan untuk ditampilkan di kartu plugin */ }
  }
  renderKomunitasUI();
  segarkanModeSim();
  const ed = $('graph-editor');
  if (ed && !ed.classList.contains('hidden')) renderGraf();
}

// ---------- inisialisasi ----------
async function muatDataStatis() {
  try {
    const r = await fetch('./data.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    renderSkills(d.skill || []);
    renderMaterials(d.material || []);
    muatUnsur(d.unsur || [], d.unsur_meta || null);
    await muatRegistry(d.registry || null);
  } catch (e) {
    showError(e);
  }
}

async function init() {
  // iOS Safari hanya mengaktifkan :active saat ada listener sentuh.
  document.addEventListener('touchstart', () => {}, { passive: true });
  pasangTataLetak();
  initTiga();
  pasangTabKiri();
  pasangTabSeluler();
  pasangModeTampilan();
  pasangKomunitasUI();
  pasangChatUI();
  muatByok();
  pasangGrafNode();
  pasangSimulasiUI();
  pasangUnsurUI();
  pasangPengaturan();
  pasangAgenUI();
  pasangKontrolTampilan();
  $('btn-generate').addEventListener('click', aksiGenerate);
  $('btn-export').addEventListener('click', aksiEkspor);
  const resetSemua = $('reset-semua');
  if (resetSemua) resetSemua.addEventListener('click', resetSemuaParams);
  $('resolusi').addEventListener('change', () => { if (!app.sibuk && app.desain) aksiGenerate(); });

  await muatDataStatis();
  await muatModulMurni();
  try {
    const proyek = pastikanOk(await apiGet('/api/proyek'));
    app.daftarDesain = proyek.desain || [];
    renderTree();
    if (app.daftarDesain.length) {
      const tersedia = app.daftarDesain.map((d) => d.path);
      const pilihan = tersedia.includes('examples/botol.alir') ? 'examples/botol.alir' : tersedia[0];
      await muatDesain(pilihan);
    } else {
      $('tree-meta').textContent = 'Tidak ada contoh .alir di examples/';
    }
  } catch (e) {
    showError(e);
  }
  mulaiPantau();
  window.__flowform = {
    state: app,
    muatDesain: (p) => muatDesain(p),
    generate: aksiGenerate,
    graf: GRAF,
    sim: SIM,
    plugin: PLUGIN,
    chat: CHAT,
    kirimChat,
    modulMurni: MODUL_MURNI,
    unsur: UNSUR,
    buatKodeAlirGraf,
    imporTeksGraf,
    eksporGrafJson,
    terapkanGrafKeKanvas,
    sinkronGrafDariParams,
    pilihUnsur,
    formatLabelParam,
    perbaruiLabelDimensi,
    infoLabelDimensi,
    infoModelLayar,
  };
}

init();
