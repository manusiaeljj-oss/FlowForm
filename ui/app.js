// Flowform UI Fase 2 — vanilla JS + three.js lokal (MIT).
// Tanpa logika domain: semua metrik/mesh berasal dari /api/bangun (CLI inti Alir).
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
  renderVersion: 0,
};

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

// ---------- status / galat ----------
function showBusy(on, text) {
  $('busy').classList.toggle('hidden', !on);
  if (text) $('busy-text').textContent = text;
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
  if (!text) {
    $('warning-box').classList.add('hidden');
    $('warning-box').textContent = '';
    return;
  }
  $('warning-box').textContent = text;
  $('warning-box').classList.remove('hidden');
}

// ---------- three.js viewport ----------
let renderer = null, scene = null, camera = null, meshObj = null, gridObj = null;
let orbit = { target: new THREE.Vector3(0, 0, 0), radius: 120, theta: 0.75, phi: 1.18 };
let drag = null;

function initTiga() {
  const w = $('viewport').clientWidth || 800;
  const h = $('viewport').clientHeight || 600;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    const el = document.createElement('div');
    el.className = 'muted';
    el.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center';
    el.textContent = 'WebGL tidak tersedia di peramban ini; viewport 3D tidak dapat ditampilkan (API tetap berfungsi).';
    $('viewport').appendChild(el);
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  $('viewport').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 100000);

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x1a2230, 1.5);
  scene.add(hemi);
  const d1 = new THREE.DirectionalLight(0xffffff, 2.1);
  d1.position.set(80, 140, 120);
  scene.add(d1);
  const d2 = new THREE.DirectionalLight(0x86b9ff, 1.0);
  d2.position.set(-120, 60, -90);
  scene.add(d2);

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
      const skala = orbit.radius * 0.0014;
      orbit.target.addScaledVector(kanan, -dx * skala);
      orbit.target.addScaledVector(atas, dy * skala);
    } else {
      orbit.theta -= dx * 0.0075;
      orbit.phi = Math.min(Math.PI - 0.08, Math.max(0.08, orbit.phi - dy * 0.0075));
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
    const f = Math.exp(e.deltaY * 0.0012);
    orbit.radius = Math.min(15000, Math.max(1, orbit.radius * f));
  }, { passive: false });

  window.addEventListener('resize', () => {
    const nw = $('viewport').clientWidth || 800;
    const nh = $('viewport').clientHeight || 600;
    renderer.setSize(nw, nh);
    camera.aspect = nw / Math.max(1, nh);
    camera.updateProjectionMatrix();
  });

  const loop = () => {
    requestAnimationFrame(loop);
    if (!renderer) return;
    const r = orbit.radius;
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + r * sp * Math.sin(orbit.theta),
      orbit.target.y + r * Math.cos(orbit.phi),
      orbit.target.z + r * sp * Math.cos(orbit.theta),
    );
    camera.lookAt(orbit.target);
    renderer.render(scene, camera);
  };
  loop();
}

function pasangGrid(bbox, maxDim) {
  if (!scene) return;
  if (gridObj) { scene.remove(gridObj); gridObj.geometry.dispose(); gridObj.material.dispose(); gridObj = null; }
  const ukuran = Math.max(20, Math.ceil((maxDim * 2.6) / 10) * 10);
  const c = new THREE.Vector3(
    (bbox.min[0] + bbox.max[0]) / 2,
    bbox.min[1] - Math.max(0.5, maxDim * 0.01),
    (bbox.min[2] + bbox.max[2]) / 2,
  );
  const grid = new THREE.GridHelper(ukuran, 20, 0x33465c, 0x1d2735);
  grid.position.copy(c);
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  scene.add(grid);
  gridObj = grid;
}

// Uraikan STL biner (mm, Z-atas) → geometri three.js (Y-atas): (x, z, -y).
function parseSTL(buffer) {
  if (buffer.byteLength < 84) throw new Error('STL terlalu pendek');
  const dv = new DataView(buffer);
  const nt = dv.getUint32(80, true);
  if (buffer.byteLength < 84 + nt * 50) throw new Error('ukuran STL tidak cocok dengan jumlah segitiga');
  const pos = new Float32Array(nt * 9);
  const nor = new Float32Array(nt * 9);
  let o = 84;
  const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let t = 0; t < nt; t++) {
    const nx = dv.getFloat32(o, true), ny = dv.getFloat32(o + 4, true), nz = dv.getFloat32(o + 8, true);
    // normal: (nx, nz, -ny)
    for (let k = 0; k < 3; k++) {
      nor[t * 9 + k * 3] = nx;
      nor[t * 9 + k * 3 + 1] = nz;
      nor[t * 9 + k * 3 + 2] = -ny;
    }
    let p = o + 12;
    for (let k = 0; k < 3; k++) {
      const x = dv.getFloat32(p, true), y = dv.getFloat32(p + 4, true), z = dv.getFloat32(p + 8, true);
      p += 12;
      const px = x, py = z, pz = -y; // mm, Y-atas
      pos[t * 9 + k * 3] = px;
      pos[t * 9 + k * 3 + 1] = py;
      pos[t * 9 + k * 3 + 2] = pz;
      if (px < bbox.min[0]) bbox.min[0] = px; if (px > bbox.max[0]) bbox.max[0] = px;
      if (py < bbox.min[1]) bbox.min[1] = py; if (py > bbox.max[1]) bbox.max[1] = py;
      if (pz < bbox.min[2]) bbox.min[2] = pz; if (pz > bbox.max[2]) bbox.max[2] = pz;
    }
    o += 50;
  }
  let sig = 2166136261 >>> 0;
  const ncek = Math.min(pos.length, 300);
  const bytes = new Uint8Array(pos.buffer, pos.byteOffset, ncek * 4);
  for (let i = 0; i < bytes.length; i += 3) sig = Math.imul(sig ^ bytes[i], 16777619) >>> 0;
  return { pos, nor, nt, bbox, sig: `${nt}-${sig.toString(16)}` };
}

async function muatMesh() {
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

  if (scene) {
    if (meshObj) {
      scene.remove(meshObj);
      meshObj.geometry.dispose();
      meshObj.material.dispose();
      meshObj = null;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x7cc4ff,
      roughness: 0.42,
      metalness: 0.14,
      flatShading: true,
      side: THREE.FrontSide,
    });
    meshObj = new THREE.Mesh(geo, mat);
    scene.add(meshObj);

    const maxDim = Math.max(m.bbox.max[0] - m.bbox.min[0], m.bbox.max[1] - m.bbox.min[1], m.bbox.max[2] - m.bbox.min[2], 1);
    orbit.target.set(
      (m.bbox.min[0] + m.bbox.max[0]) / 2,
      (m.bbox.min[1] + m.bbox.max[1]) / 2,
      (m.bbox.min[2] + m.bbox.max[2]) / 2,
    );
    orbit.radius = maxDim * 1.65;
    pasangGrid(m.bbox, maxDim);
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

function renderTree() {
  const ul = $('code-tree');
  ul.innerHTML = '';
  for (const d of app.daftarDesain) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.path = d.path;
    b.textContent = d.path;
    if (d.path === app.desain) b.classList.add('active');
    b.addEventListener('click', () => {
      if (app.sibuk || d.path === app.desain) return;
      muatDesain(d.path);
    });
    li.appendChild(b);
    ul.appendChild(li);
  }
  $('tree-meta').textContent = app.desain ? `aktif: ${app.desain}` : 'Pilih berkas .alir';
}

// ---------- panel kanan: parameter ----------
function nilaiOutput(p, v) {
  return `${teksNilai(v)}${p.satuan ? ' ' + p.satuan : ''}`;
}

function renderParams() {
  const wrap = $('params');
  wrap.innerHTML = '';
  if (!app.params.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Tidak ada anotasi @param di berkas ini.';
    wrap.appendChild(p);
    return;
  }
  for (const p of app.params) {
    const row = document.createElement('div');
    row.className = 'param-row';
    row.dataset.nama = p.nama;

    const head = document.createElement('div');
    head.className = 'param-head';
    const label = document.createElement('label');
    label.htmlFor = `param-${p.nama}`;
    label.textContent = p.nama;
    const out = document.createElement('output');
    out.htmlFor = `param-${p.nama}`;
    out.textContent = nilaiOutput(p, p.nilai);
    head.append(label, out);

    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'param-range';
    range.id = `param-${p.nama}`;
    range.dataset.nama = p.nama;
    const min = p.min !== undefined ? p.min : 0;
    const maks = p.maks !== undefined ? p.maks : Math.max(100, Math.abs(p.nilai) * 2 + 10);
    range.min = String(min);
    range.max = String(maks);
    range.step = String(p.langkah !== undefined ? p.langkah : (p.jenis === 'int' ? 1 : 0.25));
    range.value = String(p.nilai);

    range.addEventListener('input', () => {
      const v = range.valueAsNumber;
      out.textContent = nilaiOutput(p, v);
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
      out.textContent = nilaiOutput(p, v);
      app.dragging = false;
      app.antre = { nama: p.nama, nilai: v };
      clearTimeout(app.timer);
      flushAntre(false);
    });

    const meta = document.createElement('div');
    meta.className = 'param-meta';
    const m1 = document.createElement('span');
    m1.textContent = `${teksNilai(min)}${p.satuan ? ' ' + p.satuan : ''}`;
    const m2 = document.createElement('span');
    m2.textContent = `${teksNilai(maks)}${p.satuan ? ' ' + p.satuan : ''}`;
    meta.append(m1, m2);

    row.append(head, range, meta);
    wrap.appendChild(row);
  }
}

function syncOutputParam() {
  for (const p of app.params) {
    const row = document.querySelector(`.param-row[data-nama="${CSS.escape(p.nama)}"]`);
    if (!row) continue;
    const r = row.querySelector('input[type="range"]');
    const out = row.querySelector('output');
    if (r && out && document.activeElement !== r) {
      r.value = String(p.nilai);
      out.textContent = nilaiOutput(p, p.nilai);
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

  const massa = $('massa');
  massa.textContent = `${angkaFormat(m.massa_g, 2)} g`;
  massa.dataset.nilai = String(m.massa_g);
  const vol = $('volume');
  vol.textContent = `${angkaFormat(m.volume_cm3, 2)} cm³`;
  vol.dataset.nilai = String(m.volume_cm3);
  vol.dataset.mm3 = String(m.volume_mm3);

  const st = $('status');
  const warns = j.peringatan || [];
  if (warns.length) {
    st.textContent = '⚠ Dinding tipis';
    st.dataset.nilai = 'warning';
    st.classList.add('warn');
    const w = warns[0];
    showWarning(`${w.kode}: tebal min ${teksNilai(w.tebal_min_mm)} mm < sel ${teksNilai(w.sel_mm)} mm — naikkan resolusi ke ${w.resolusi_saran}³ atau pertebal dinding.`);
  } else {
    st.textContent = mesh.tertutup && mesh.manifold ? 'Manifold · Tertutup' : 'Mesh tidak valid';
    st.dataset.nilai = mesh.tertutup && mesh.manifold ? 'ok' : 'error';
    st.classList.remove('warn');
    showWarning('');
  }

  $('build-info').textContent = `${ms.toFixed(0)} ms · ${resolusi}³${cepat ? ' (cepat)' : ''} · ${mesh.segitiga} segitiga · ${j.bahan}`;
  $('build-info').dataset.rebuildMs = ms.toFixed(0);
  $('param-info').textContent = `${app.params.length} parameter · ${app.desain}`;
  document.title = `Flowform — ${app.desain || ''}`;
}

// ---------- alur bangun ----------
async function bangunUlang(resolusi, cepat, t0) {
  const j = await apiPost('/api/bangun', { desain: app.desain, resolusi });
  pastikanOk(j);
  app.lastJson = j;
  await muatMesh();
  const ms = performance.now() - t0;
  updateMetrik(j, ms, resolusi, cepat);
  return j;
}

async function muatDesain(path, opsi) {
  if (app.sibuk) return;
  app.sibuk = true;
  clearError();
  showWarning('');
  showBusy(true, 'Memuat desain & mengompilasi…');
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
    renderParams();
    const res = Number($('resolusi').value);
    await bangunUlang(res, false, t0);
    app.lastRebuildMs = performance.now() - t0;
  } catch (e) {
    showError(e);
    if (desainLama && opsi && opsi.kembalikan) {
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
  showBusy(true, cepat ? 'Mode cepat 24³ (seret slider)…' : 'Menulis parameter & membangun ulang…');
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
    // muat ulang parameter agar slider kembali sinkron dengan berkas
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
  showBusy(true, `Generate Mesh ${res}³…`);
  const t0 = performance.now();
  try {
    const j = await bangunUlang(res, false, t0);
    app.lastRebuildMs = performance.now() - t0;
    app.mtime = (await apiGet(`/api/pantau?desain=${encodeURIComponent(app.desain)}`)).mtime || app.mtime;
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
  showBusy(true, `Ekspor ${format.toUpperCase()}…`);
  const t0 = performance.now();
  try {
    const j = pastikanOk(await apiPost('/api/ekspor', {
      desain: app.desain,
      resolusi: Number($('resolusi').value),
      format,
    }));
    const ms = performance.now() - t0;
    const f = j.berkas || {};
    $('export-info').textContent = `${f.format || format} · ${f.byte || 0} byte · ${ms.toFixed(0)} ms · ${f.path || ''}`;
    const link = $('download-link');
    link.href = `/api/unduh?format=${encodeURIComponent(format)}`;
    link.textContent = `Unduh ${f.path ? f.path.split('/').pop() : 'berkas'}`;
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
        showBusy(true, 'Berkas berubah — memuat ulang…');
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
  initTiga();
  $('btn-generate').addEventListener('click', aksiGenerate);
  $('btn-export').addEventListener('click', aksiEkspor);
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
