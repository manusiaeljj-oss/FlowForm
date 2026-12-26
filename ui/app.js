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
  awal: {},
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
    tl.setAttribute('aria-label', layout.leftCollapsed ? 'Tampilkan panel kiri' : 'Lipat panel kiri');
    tl.title = layout.leftCollapsed ? 'Tampilkan panel kiri ([)' : 'Lipat panel kiri ([)';
  }
  if (tr) {
    tr.setAttribute('aria-expanded', String(!layout.rightCollapsed));
    tr.setAttribute('aria-label', layout.rightCollapsed ? 'Tampilkan panel kanan' : 'Lipat panel kanan');
    tr.title = layout.rightCollapsed ? 'Tampilkan panel kanan (])' : 'Lipat panel kanan (])';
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
    if (window.matchMedia('(max-width: 860px)').matches) return;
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
  const simpanan = bacaPenyimpanan(LAYOUT_KEY) || {};
  if (Number.isFinite(simpanan.leftW)) layout.leftW = Math.round(jepit(simpanan.leftW, 200, 420));
  if (Number.isFinite(simpanan.rightW)) layout.rightW = Math.round(jepit(simpanan.rightW, 260, 480));
  layout.leftCollapsed = !!simpanan.leftCollapsed;
  layout.rightCollapsed = !!simpanan.rightCollapsed;
  terapkanTataLetak();
  const tl = $('toggle-left');
  const tr = $('toggle-right');
  if (tl) tl.addEventListener('click', () => togglePanel('kiri'));
  if (tr) tr.addEventListener('click', () => togglePanel('kanan'));
  pasangResizer('resizer-left', 'kiri', 'leftW', 200, 420);
  pasangResizer('resizer-right', 'kanan', 'rightW', 260, 480);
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
function showError(err) {
  $('error-kode').textContent = err.kode || 'E_GALAT';
  $('error-pesan').textContent = err.pesan || String(err);
  $('error-saran').textContent = err.saran ? `Saran: ${err.saran}` : '';
  $('error-box').classList.remove('hidden');
}
function clearError() {
  $('error-box').classList.add('hidden');
  $('error-kode').textContent = '';
  $('error-pesan').textContent = '';
  $('error-saran').textContent = '';
}
function showWarning(text) {
  const el = $('warning-box');
  if (!text) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = text;
  el.classList.remove('hidden');
}

// ---------- three.js viewport ----------
let renderer = null, scene = null, camera = null, meshObj = null, gridObj = null;
let orbit = { target: new THREE.Vector3(0, 0, 0), radius: 140, theta: 0.78, phi: 1.13 };
let drag = null;
let meshInfo = null;
const gizmoEls = {};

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
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  $('viewport').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 100000);

  // Pencahayaan studio tiga titik (directional: arah tetap, tidak tergantung jarak)
  scene.add(new THREE.HemisphereLight(0xd7e6fb, 0x0b1118, 0.78));
  const key = new THREE.DirectionalLight(0xf4f8ff, 1.75);
  key.position.set(70, 110, 80);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x86b4ff, 0.62);
  fill.position.set(-110, 25, 55);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xa4d4ff, 1.25);
  rim.position.set(-25, 65, -120);
  scene.add(rim);

  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.pan) {
      const kanan = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const atas = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const skala = orbit.radius * 0.0013;
      orbit.target.addScaledVector(kanan, -dx * skala);
      orbit.target.addScaledVector(atas, dy * skala);
    } else {
      orbit.theta -= dx * 0.0072;
      orbit.phi = Math.min(Math.PI - 0.08, Math.max(0.08, orbit.phi - dy * 0.0072));
    }
  });
  const lepas = (e) => {
    if (drag && e && e.pointerId !== undefined) {
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* abaikan */ }
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', lepas);
  canvas.addEventListener('pointercancel', lepas);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = Math.exp(e.deltaY * 0.0011);
    orbit.radius = Math.min(20000, Math.max(1.5, orbit.radius * f));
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
    if (app.autoRotate && !drag && !app.dragging) {
      orbit.theta += dt * 0.32;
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

function fitView() {
  if (!meshInfo) return;
  orbit.target.set(meshInfo.center[0], meshInfo.center[1], meshInfo.center[2]);
  orbit.radius = meshInfo.maxDim * 1.55;
  orbit.theta = 0.78;
  orbit.phi = 1.13;
}

function pasangGrid(bbox, maxDim) {
  if (!scene) return;
  if (gridObj) {
    scene.remove(gridObj);
    gridObj.geometry.dispose();
    gridObj.material.dispose();
    gridObj = null;
  }
  const ukuran = Math.max(20, Math.ceil((maxDim * 3.0) / 10) * 10);
  const grid = new THREE.GridHelper(ukuran, 24, 0x34485f, 0x1a2634);
  grid.position.set(
    (bbox.min[0] + bbox.max[0]) / 2,
    bbox.min[1] - Math.max(0.4, maxDim * 0.012),
    (bbox.min[2] + bbox.max[2]) / 2,
  );
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  grid.material.depthWrite = false;
  scene.add(grid);
  gridObj = grid;
}

// Uraikan STL biner (mm, Z-atas) → geometri three.js (Y-atas): (x, z, -y).
// Verteks di-weld berdasarkan posisi agar normal bisa dihaluskan (tampilan clay/CAD).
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
    o += 12; // lewati normal facet; normal dihitung ulang setelah weld
    for (let k = 0; k < 3; k++) {
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      o += 12;
      const px = x, py = z, pz = -y; // mm, Y-atas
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
    o += 2; // atribut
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
    if (meshObj) {
      scene.remove(meshObj);
      meshObj.geometry.dispose();
      meshObj.material.dispose();
      meshObj = null;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    geo.setIndex(new THREE.BufferAttribute(m.indeks, 1));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x9fb6d2,
      roughness: 0.40,
      metalness: 0.30,
      flatShading: false,
      side: THREE.FrontSide,
      wireframe: !!app.wireframe,
    });
    meshObj = new THREE.Mesh(geo, mat);
    scene.add(meshObj);
    pasangGrid(m.bbox, maxDim);
    const perluFit = (opsi && opsi.fit) || app.fitDesain !== app.desain;
    if (perluFit) {
      fitView();
      app.fitDesain = app.desain;
    } else {
      // pertahankan target orbit lama jika masih dekat; geser target mengikuti pusat mesh baru
      orbit.target.set(center[0], center[1], center[2]);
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
    li.append(b, sp);
    ul.appendChild(li);
  }
}

function renderMaterials(materials) {
  const ul = $('material-list');
  ul.innerHTML = '';
  for (const m of materials) {
    const li = document.createElement('li');
    li.title = `${m.sumber || ''} (${m.lisensi || ''})`;
    const a = document.createElement('span');
    a.textContent = m.nama;
    const b = document.createElement('span');
    b.textContent = `${m.kerapatan_g_cm3} g/cm³`;
    li.append(a, b);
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
function nilaiOutput(p, v) {
  return `${teksNilai(v)}${p.satuan ? ' ' + p.satuan : ''}`;
}

function aturIsiSlider(range, min, maks, nilai) {
  const pct = maks > min ? ((Number(nilai) - min) / (maks - min)) * 100 : 0;
  range.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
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
  const v = typeof teks === 'number' ? teks : Number(String(teks).replace(',', '.'));
  if (String(teks).trim() === '' || !Number.isFinite(v)) return `Masukkan angka yang valid untuk ${p.nama}.`;
  if (p.jenis === 'int' && !Number.isInteger(v)) return `${p.nama} harus bilangan bulat.`;
  if (min !== null && v < min) return `Nilai ${p.nama} minimal ${teksNilai(min)}${satuan}.`;
  if (maks !== null && v > maks) return `Nilai ${p.nama} maksimal ${teksNilai(maks)}${satuan}.`;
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
      btn.disabled = !beda;
      btn.title = beda ? `Reset ${p.nama} ke ${teksNilai(awal)}${p.satuan ? ' ' + p.satuan : ''}` : `${p.nama} sudah di nilai awal`;
      btn.setAttribute('aria-label', beda ? `Reset ${p.nama} ke nilai awal ${teksNilai(awal)}${p.satuan ? ' ' + p.satuan : ''}` : `${p.nama} sudah di nilai awal`);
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

      const head = document.createElement('div');
      head.className = 'param-head';
      const label = document.createElement('label');
      label.htmlFor = `param-${p.nama}`;
      label.textContent = p.nama;
      label.title = p.nama;

      const min = p.min !== undefined ? Number(p.min) : 0;
      const maks = p.maks !== undefined ? Number(p.maks) : Math.max(100, Math.abs(p.nilai) * 2 + 10);
      const step = p.langkah !== undefined ? Number(p.langkah) : (p.jenis === 'int' ? 1 : 0.25);

      const ctrl = document.createElement('div');
      ctrl.className = 'param-controls';
      const num = document.createElement('input');
      num.type = 'number';
      num.className = 'param-number';
      num.id = `nilai-${p.nama}`;
      num.dataset.nama = p.nama;
      num.min = String(min);
      num.max = String(maks);
      num.step = String(step);
      num.value = teksNilai(p.nilai);
      num.inputMode = p.jenis === 'int' ? 'numeric' : 'decimal';
      num.setAttribute('aria-label', `Nilai ${p.nama}${p.satuan ? ' dalam ' + p.satuan : ''}`);
      const satuan = document.createElement('span');
      satuan.className = 'param-satuan';
      satuan.textContent = p.satuan || '';
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'icon-btn param-reset';
      reset.dataset.reset = p.nama;
      reset.appendChild(buatIkon('i-undo'));
      reset.title = `Reset ${p.nama} ke nilai awal`;
      reset.setAttribute('aria-label', `Reset ${p.nama} ke nilai awal`);
      ctrl.append(num, satuan, reset);
      head.append(label, ctrl);

      const range = document.createElement('input');
      range.type = 'range';
      range.className = 'param-range';
      range.id = `param-${p.nama}`;
      range.dataset.nama = p.nama;
      range.min = String(min);
      range.max = String(maks);
      range.step = String(step);
      range.value = String(p.nilai);
      range.setAttribute('aria-label', `Slider ${p.nama}${p.satuan ? ' dalam ' + p.satuan : ''}`);
      aturIsiSlider(range, min, maks, p.nilai);

      const meta = document.createElement('div');
      meta.className = 'param-meta';
      const m1 = document.createElement('span');
      m1.textContent = `${teksNilai(min)}${p.satuan ? ' ' + p.satuan : ''}`;
      const m2 = document.createElement('span');
      m2.textContent = `${teksNilai(maks)}${p.satuan ? ' ' + p.satuan : ''}`;
      meta.append(m1, m2);

      const err = document.createElement('p');
      err.className = 'param-error hidden';
      err.id = `galat-param-${p.nama}`;
      err.setAttribute('role', 'alert');

      range.addEventListener('input', () => {
        const v = range.valueAsNumber;
        num.value = teksNilai(v);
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
        num.value = teksNilai(v);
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
        const v = Number(teks.replace(',', '.'));
        tampilkanGalatParam(row, '');
        range.value = String(v);
        aturIsiSlider(range, min, maks, v);
        num.value = teksNilai(v);
        ajukanNilaiParam(p.nama, v);
      };
      num.addEventListener('change', commitNumber);
      num.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commitNumber(); }
      });
      num.addEventListener('input', () => {
        // bersihkan galat saat pengguna memperbaiki input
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
        num.value = teksNilai(awal);
        aturIsiSlider(range, min, maks, awal);
        ajukanNilaiParam(p.nama, awal);
      });

      row.append(head, range, meta, err);
      sec.appendChild(row);
    }
    wrap.appendChild(sec);
  }
  if (hitung) hitung.textContent = `${app.params.length} parameter · ${urutan.length} grup`;
  perbaruiTombolReset();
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
    if (num && document.activeElement !== num) num.value = teksNilai(p.nilai);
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
  showBusy(true, `Mengembalikan ${perlu.length} parameter ke nilai awal lalu membangun ulang ${resolusi}³…`, 'Reset semua');
  const t0 = performance.now();
  try {
    for (const p of perlu) {
      const awal = nilaiAwalParam(p.nama);
      const saved = pastikanOk(await apiPost('/api/param', { desain: app.desain, nama: p.nama, nilai: awal }));
      app.params = saved.params || app.params;
      app.sumber = saved.sumber || app.sumber;
      app.mtime = saved.mtime;
      app.ukuran = saved.ukuran;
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
      app.mtime = data.mtime;
      app.ukuran = data.ukuran;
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
  if (nama) nama.textContent = namaBerkas(app.desain);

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

  const tebalEl = $('hud-thickness');
  if (tebalEl) {
    const t = Number(m.tebal_dinding_min_mm);
    tebalEl.title = 'Ketebalan dinding minimum (aproksimasi SDF)';
    tebalEl.textContent = Number.isFinite(t) && t > 0 ? `${angkaFormat(t, 2)} mm` : '';
  }

  $('build-info').textContent = `${formatDurasi(ms)} · ${resolusi}³${cepat ? ' cepat' : ''} · ${mesh.segitiga.toLocaleString('id-ID')} segitiga · ${j.bahan}`;
  $('build-info').dataset.rebuildMs = ms.toFixed(0);
  $('param-info').textContent = `${app.params.length} parameter · ${app.desain}`;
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
    pastikanNilaiAwal(path, app.params);
    renderParams();
    showBusy(true, `Mengompilasi dan membangun mesh ${Number($('resolusi').value)}³…`, 'Membangun mesh');
    const res = Number($('resolusi').value);
    await bangunUlang(res, false, t0);
    app.lastRebuildMs = performance.now() - t0;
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
  showBusy(true, cepat ? 'Mode cepat 24³ saat slider diseret; lepaskan untuk resolusi penuh.' : `Menulis ${a.nama} = ${teksNilai(a.nilai)} lalu membangun ulang ${resolusi}³…`, cepat ? 'Mode cepat' : 'Membangun ulang');
  const t0 = performance.now();
  try {
    const saved = pastikanOk(await apiPost('/api/param', { desain: app.desain, nama: a.nama, nilai: a.nilai }));
    app.params = saved.params || app.params;
    app.sumber = saved.sumber || app.sumber;
    app.mtime = saved.mtime;
    app.ukuran = saved.ukuran;
    syncOutputParam();
    await bangunUlang(resolusi, cepat, t0);
    app.lastRebuildMs = performance.now() - t0;
    $('build-info').dataset.rebuildMs = app.lastRebuildMs.toFixed(0);
  } catch (e) {
    showError(e);
    try {
      const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(app.desain)}`));
      app.params = data.params || [];
      app.mtime = data.mtime;
      app.ukuran = data.ukuran;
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
  showBusy(true, `Membangun ulang mesh pada resolusi ${res}³…`, 'Generate Mesh');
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
function mulaiPantau() {
  setInterval(async () => {
    if (!app.desain || app.sibuk || app.dragging || document.hidden) return;
    try {
      const p = await apiGet(`/api/pantau?desain=${encodeURIComponent(app.desain)}`);
      if (!p.ok) return;
      if ((p.mtime && p.mtime !== app.mtime) || (p.ukuran && p.ukuran !== app.ukuran)) {
        app.sibuk = true;
        clearError();
        showBusy(true, 'Berkas berubah di luar UI — memuat ulang parameter dan mesh…', 'Memuat ulang');
        try {
          const data = pastikanOk(await apiGet(`/api/param?desain=${encodeURIComponent(app.desain)}`));
          app.params = data.params || [];
          app.sumber = data.sumber || '';
          app.mtime = data.mtime;
          app.ukuran = data.ukuran;
          renderParams();
          const t0 = performance.now();
          await bangunUlang(Number($('resolusi').value), false, t0);
          app.lastRebuildMs = performance.now() - t0;
        } catch (e) {
          showError(e);
        } finally {
          app.sibuk = false;
          showBusy(false);
        }
      }
    } catch (_) { /* server mungkin berhenti; abaikan polling berikutnya */ }
  }, 2000);
}

// ---------- kontrol tampilan ----------
function pasangKontrolTampilan() {
  const btnReset = $('view-reset');
  const btnWire = $('view-wireframe');
  const btnRotate = $('view-rotate');
  if (btnReset) btnReset.addEventListener('click', fitView);
  if (btnWire) {
    btnWire.addEventListener('click', () => {
      app.wireframe = !app.wireframe;
      btnWire.setAttribute('aria-pressed', app.wireframe ? 'true' : 'false');
      if (meshObj) meshObj.material.wireframe = app.wireframe;
    });
  }
  if (btnRotate) {
    btnRotate.addEventListener('click', () => {
      app.autoRotate = !app.autoRotate;
      btnRotate.setAttribute('aria-pressed', app.autoRotate ? 'true' : 'false');
    });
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
