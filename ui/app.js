// Flowform UI Fase 2 — vanilla JS + three.js lokal (MIT).
// Tanpa logika domain: seluruh mesh & metrik berasal dari /api/bangun (CLI inti Alir).
import * as THREE from './vendor/three.module.min.js';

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
};

const LAYOUT_KEY = 'flowform.layout.v1';
const AWAL_KEY = 'flowform.awal.v1';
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

const apiGet = (url) => ambilJson(url);
const apiPost = (url, body) => ambilJson(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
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
  $('busy').classList.toggle('hidden', !on);
  if (text) $('busy-text').textContent = text;
  if (judul) $('busy-title').textContent = judul;
  document.body.dataset.sibuk = on ? '1' : '0';
}
function showToast({ kode, pesan, saran, jenis = 'error', durasi = 9000 }) {
  const stack = $('toast-stack');
  if (!stack) return;
  const toast = document.createElement('div');
  toast.className = 'toast' + (jenis === 'warn' ? ' toast-warn' : '');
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
  let pewaktu = setTimeout(() => toast.remove(), durasi);
  tutupBtn.addEventListener('click', () => { clearTimeout(pewaktu); toast.remove(); });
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
    span.textContent = teks;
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
let gridObj = null, shadowPlane = null, rulerGroup = null, dimGroup = null, keyLight = null;
let orbit = { target: new THREE.Vector3(0, 0, 0), radius: 140, radiusTarget: 140, theta: 0.78, phi: 1.13, velTheta: 0, velPhi: 0 };
let drag = null;
let pointers = new Map();
let pinch = null;
let tween = null;
let meshInfo = null;
const gizmoEls = {};

const WARNA = {
  gridMayor: 0x3A3D42,
  gridMinor: 0x2A2C30,
  latar: 0x1E1E1E,
  material: 0xB4BAC3,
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
  const W = 512, H = 148;
  kanvas.width = W;
  kanvas.height = H;
  const ctx = kanvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.font = '600 56px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lebar = Math.min(W - 24, ctx.measureText(teks).width + 56);
  const x0 = (W - lebar) / 2;
  bulatkanPersegi(ctx, x0, 22, lebar, 104, 4);
  ctx.fillStyle = 'rgba(24, 25, 27, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(143, 148, 157, 0.45)';
  ctx.stroke();
  ctx.fillStyle = '#E6E8EB';
  ctx.fillText(teks, W / 2, H / 2 + 2);
  const tex = new THREE.CanvasTexture(kanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.renderOrder = 30;
  sp.userData.aspect = W / H;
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
  spP.position.set((bbox.min[0] + bbox.max[0]) / 2, y0 + maxDim * 0.045, zP);
  group.add(spP);

  // Lebar (sumbu Z) di sisi kanan objek
  const xL = bbox.max[0] + off;
  tambahGaris(new THREE.Vector3(xL, y0, bbox.min[2]), new THREE.Vector3(xL, y0, bbox.max[2]));
  const spL = buatSpriteTeks(`L ${angkaFormat(L, 1)} mm`);
  const lebarL = maxDim * 0.34;
  spL.scale.set(lebarL, lebarL / spL.userData.aspect, 1);
  spL.position.set(xL, y0 + maxDim * 0.045, (bbox.min[2] + bbox.max[2]) / 2);
  group.add(spL);

  // Tinggi (sumbu Y) di sisi kiri-depan objek
  const xT = bbox.min[0] - off;
  const zT = bbox.max[2] + off * 0.4;
  tambahGaris(new THREE.Vector3(xT, bbox.min[1], zT), new THREE.Vector3(xT, bbox.max[1], zT));
  const spT = buatSpriteTeks(`T ${angkaFormat(T, 1)} mm`);
  const lebarT = maxDim * 0.34;
  spT.scale.set(lebarT, lebarT / spT.userData.aspect, 1);
  spT.position.set(xT - maxDim * 0.01, (bbox.min[1] + bbox.max[1]) / 2, zT);
  group.add(spT);
  return group;
}

function radiusFit() {
  if (!meshInfo || !camera) return orbit.radius;
  const w = $('viewport').clientWidth || 800;
  const h = $('viewport').clientHeight || 600;
  const aspek = w / Math.max(1, h);
  const vf = Math.tan((camera.fov * Math.PI / 180) / 2);
  const basis = Math.min(vf, vf * aspek);
  return Math.min(20000, Math.max(2, (meshInfo.maxDim * 0.5) / basis * 1.24));
}

function buatEnvironment() {
  if (!renderer || !scene) return;
  try {
    const kanvas = document.createElement('canvas');
    kanvas.width = 1024;
    kanvas.height = 512;
    const ctx = kanvas.getContext('2d');
    // ruang studio netral (equirectangular) dengan panel datar tanpa gradasi
    ctx.fillStyle = '#1B1D20';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#E9ECF1';
    ctx.fillRect(120, 42, 250, 170);
    ctx.fillStyle = '#9AA3B2';
    ctx.fillRect(610, 70, 260, 150);
    ctx.fillStyle = '#C8CDD6';
    ctx.fillRect(390, 24, 190, 80);
    ctx.fillStyle = '#2A2E35';
    ctx.fillRect(0, 300, 1024, 90);
    ctx.fillStyle = '#DDE1E8';
    ctx.fillRect(500, 8, 36, 60);
    const tex = new THREE.CanvasTexture(kanvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    scene.environment = rt.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.75;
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  $('viewport').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(WARNA.latar);
  camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 100000);
  buatEnvironment();

  // pencahayaan studio netral tiga titik (key, fill, rim) tanpa warna neon
  scene.add(new THREE.HemisphereLight(0xDFE3EA, 0x1A1B1D, 0.55));
  keyLight = new THREE.DirectionalLight(0xFFFFFF, 1.9);
  keyLight.position.set(70, 110, 80);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0008;
  keyLight.shadow.normalBias = 0.03;
  scene.add(keyLight);
  scene.add(keyLight.target);
  const fill = new THREE.DirectionalLight(0xCFD8E3, 0.65);
  fill.position.set(-110, 25, 55);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xFFFFFF, 0.75);
  rim.position.set(-25, 65, -120);
  scene.add(rim);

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
    const r = orbit.radius;
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + r * sp * Math.sin(orbit.theta),
      orbit.target.y + r * Math.cos(orbit.phi),
      orbit.target.z + r * sp * Math.cos(orbit.theta),
    );
    camera.lookAt(orbit.target);
    perbaruiGizmo();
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
  const em = new THREE.LineBasicMaterial({ color: 0x3A3D42, transparent: true, opacity: 0.8 });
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

function buatGridDatar(maxDim) {
  const S = 1024;
  const kanvas = document.createElement('canvas');
  kanvas.width = S;
  kanvas.height = S;
  const ctx = kanvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const div = 24;
  const sel = S / div;
  for (let i = 0; i <= div; i++) {
    const p = i * sel;
    const mayor = i % 6 === 0;
    ctx.lineWidth = 1;
    if (i === div / 2) ctx.strokeStyle = 'rgba(163, 168, 176, 0.34)';
    else if (mayor) ctx.strokeStyle = 'rgba(163, 168, 176, 0.20)';
    else ctx.strokeStyle = 'rgba(163, 168, 176, 0.09)';
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(kanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const geo = new THREE.PlaneGeometry(maxDim * 3.6, maxDim * 3.6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}

function pasangLantai(bbox, maxDim) {
  if (!scene) return;
  bersihkanLantai();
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

// Uraikan STL biner (mm, Z-atas) → geometri three.js (Y-atas): (x, z, -y).
function parseSTL(buffer) {
  if (buffer.byteLength < 84) throw new Error('STL terlalu pendek');
  const dv = new DataView(buffer);
  const nt = dv.getUint32(80, true);
  if (buffer.byteLength < 84 + nt * 50) throw new Error('ukuran STL tidak cocok dengan jumlah segitiga');
  const peta = new Map();
  const pos = [];
  const indeks = new Uint32Array(nt * 3);
  const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let o = 84;
  for (let t = 0; t < nt; t++) {
    o += 12;
    for (let k = 0; k < 3; k++) {
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      o += 12;
      const px = x, py = z, pz = -y;
      const kunci = `${Math.round(px * 2000)}|${Math.round(py * 2000)}|${Math.round(pz * 2000)}`;
      let idx = peta.get(kunci);
      if (idx === undefined) {
        idx = pos.length / 3;
        peta.set(kunci, idx);
        pos.push(px, py, pz);
        if (px < bbox.min[0]) bbox.min[0] = px; if (px > bbox.max[0]) bbox.max[0] = px;
        if (py < bbox.min[1]) bbox.min[1] = py; if (py > bbox.max[1]) bbox.max[1] = py;
        if (pz < bbox.min[2]) bbox.min[2] = pz; if (pz > bbox.max[2]) bbox.max[2] = pz;
      }
      indeks[t * 3 + k] = idx;
    }
    o += 2;
  }
  const posArr = new Float32Array(pos);
  let sig = 2166136261 >>> 0;
  sig = Math.imul(sig ^ nt, 16777619) >>> 0;
  const ncek = Math.min(posArr.length, 900);
  for (let i = 0; i < ncek; i++) {
    sig = Math.imul(sig ^ (Math.round(posArr[i] * 1000) & 0xffffffff), 16777619) >>> 0;
  }
  return { pos: posArr, indeks, nt, bbox, sig: `${nt}-${sig.toString(16)}` };
}

async function muatMesh(opsi) {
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
  const m = parseSTL(buf);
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

  if (scene) {
    if (edgeObj) { disposeObjek(edgeObj); edgeObj = null; }
    if (meshObj) { disposeObjek(meshObj); meshObj = null; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    geo.setIndex(new THREE.BufferAttribute(m.indeks, 1));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xB4BAC3,
      roughness: 0.46,
      metalness: 0.28,
      clearcoat: 0.08,
      clearcoatRoughness: 0.50,
      envMapIntensity: 0.65,
      flatShading: false,
      side: THREE.FrontSide,
      wireframe: !!app.wireframe,
    });
    meshObj = new THREE.Mesh(geo, mat);
    meshObj.castShadow = true;
    meshObj.receiveShadow = true;
    scene.add(meshObj);
    bangunGarisTepi();
    pasangLantai(m.bbox, maxDim);

    if (keyLight) {
      const arah = new THREE.Vector3(0.55, 1.0, 0.65).normalize();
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
  const hitung = $('tree-count');
  if (hitung) hitung.textContent = app.daftarDesain.length ? `${app.daftarDesain.length} berkas` : '';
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
    judul.append(document.createTextNode(namaGrup.charAt(0).toUpperCase() + namaGrup.slice(1)));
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
      label.textContent = p.nama;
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
    st.textContent = 'Dinding tipis';
    st.dataset.nilai = 'warning';
    if (wadah) wadah.classList.add('is-warn');
    const w = warns[0];
    showWarning(`${w.kode} — tebal minimum ${teksNilai(w.tebal_min_mm)} mm lebih kecil dari sel ${teksNilai(w.sel_mm)} mm. Naikkan resolusi ke ${w.resolusi_saran}³ atau pertebal dinding.`);
  } else if (mesh.tertutup && mesh.manifold) {
    st.textContent = 'Tertutup & manifold';
    st.dataset.nilai = 'ok';
    showWarning('');
  } else {
    st.textContent = 'Mesh tidak valid';
    st.dataset.nilai = 'error';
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
  infoBuild.textContent = `${formatDurasi(ms)} · ${resolusi}³${cepat ? ' cepat' : ''} · ${mesh.segitiga.toLocaleString('id-ID')} segitiga · ${j.bahan} · ${jam}`;
  infoBuild.title = `Terakhir dibangun ${sekarang.toLocaleString('id-ID')} (${formatDurasi(ms)})`;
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
  app.desain = path;
  renderTree();
  try {
    const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(path)}`));
    app.params = data.params || [];
    app.sumber = data.sumber || '';
    app.mtime = data.mtime;
    app.ukuran = data.ukuran;
    app.hash = data.hash || '';
    bersihkanTandaAgen();
    pastikanNilaiAwal(path, app.params);
    renderParams();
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
  app.sibuk = true;
  clearError();
  const format = $('format').value;
  showBusy(true, `Mengekspor mesh sebagai ${format.toUpperCase()}…`, 'Ekspor');
  const t0 = performance.now();
  try {
    const j = pastikanOk(await apiPost('/api/ekspor', {
      desain: app.desain,
      resolusi: Number($('resolusi').value),
      format,
    }));
    const ms = performance.now() - t0;
    const f = j.berkas || {};
    const namaFile = f.path ? f.path.split('/').pop() : 'berkas';
    $('export-info').textContent = `${namaFile} · ${Number(f.byte || 0).toLocaleString('id-ID')} byte · ${formatDurasi(ms)}`;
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

// ---------- inisialisasi ----------
async function muatDataStatis() {
  try {
    const r = await fetch('./data.json', { cache: 'no-store' });
    const d = await r.json();
    renderSkills(d.skill || []);
    renderMaterials(d.material || []);
  } catch (e) {
    showError({ kode: 'E_DATA', pesan: 'Gagal memuat data.json', saran: 'Jalankan make ui-data.' });
  }
}

async function init() {
  pasangTataLetak();
  initTiga();
  pasangTabKiri();
  pasangTabSeluler();
  pasangPengaturan();
  pasangAgenUI();
  pasangKontrolTampilan();
  $('btn-generate').addEventListener('click', aksiGenerate);
  $('btn-export').addEventListener('click', aksiEkspor);
  const resetSemua = $('reset-semua');
  if (resetSemua) resetSemua.addEventListener('click', resetSemuaParams);
  $('resolusi').addEventListener('change', () => { if (!app.sibuk && app.desain) aksiGenerate(); });

  await muatDataStatis();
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
  };
}

init();
