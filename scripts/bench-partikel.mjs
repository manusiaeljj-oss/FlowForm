#!/usr/bin/env node
// Benchmark inti simulasi partikel Flowform (web/sim-inti.js).
// Kode fisika + tumbukan yang diukur sama dengan yang berjalan di UI.
//
// Pemakaian:
//   node scripts/bench-partikel.mjs
//   node scripts/bench-partikel.mjs --json
//   node scripts/bench-partikel.mjs --desain examples/botol.alir --resolusi 64 --steps 120
//   node scripts/bench-partikel.mjs --stl .flowform/bench-partikel/mesh.stl
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseSTL,
  bangunGridTumbukan,
  buatTumbukan,
  acakPartikel,
  langkahPartikel,
} from '../web/sim-inti.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || i + 1 >= process.argv.length) return fallback;
  return process.argv[i + 1];
}
function flag(name) {
  return process.argv.includes(`--${name}`);
}

function rngMulberry32(seed) {
  let a = seed >>> 0;
  return function acak() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function muatSTL(stlArg) {
  if (stlArg) return fs.readFileSync(path.resolve(ROOT, stlArg));
  const desain = arg('desain', 'examples/botol.alir');
  const resolusi = arg('resolusi', '64');
  const keluar = path.join(ROOT, '.flowform', 'bench-partikel');
  fs.mkdirSync(keluar, { recursive: true });
  const r = spawnSync(
    path.join(ROOT, 'bin', 'flowform'),
    ['bangun', desain, '--resolusi', resolusi, '--keluar', keluar],
    { cwd: ROOT, encoding: 'utf8', env: process.env, timeout: 300000 },
  );
  const stl = path.join(keluar, 'mesh.stl');
  if (r.status !== 0 || !fs.existsSync(stl)) {
    throw new Error(`gagal membangun mesh benchmark (exit ${r.status}): ${(r.stderr || r.stdout || '').slice(0, 300)}`);
  }
  return fs.readFileSync(stl);
}

const buf = muatSTL(arg('stl', ''));
const mesh = parseSTL(buf);
const maxDim = Math.max(
  mesh.bbox.max[0] - mesh.bbox.min[0],
  mesh.bbox.max[1] - mesh.bbox.min[1],
  mesh.bbox.max[2] - mesh.bbox.min[2],
  1,
);
const center = [
  (mesh.bbox.min[0] + mesh.bbox.max[0]) / 2,
  (mesh.bbox.min[1] + mesh.bbox.max[1]) / 2,
  (mesh.bbox.min[2] + mesh.bbox.max[2]) / 2,
];
const radius = Math.max(maxDim * 0.0075, 0.05);
const floorY = mesh.bbox.min[1] - Math.max(0.55, maxDim * 0.012);

const tGrid0 = performance.now();
const grid = bangunGridTumbukan(mesh.pos, mesh.indeks, mesh.bbox, radius, maxDim);
const gridMs = performance.now() - tGrid0;
if (!grid) throw new Error('mesh benchmark tidak memiliki segitiga');

const counts = String(arg('counts', '200,500,900,1200'))
  .split(',')
  .map((x) => Number(x.trim()))
  .filter((x) => Number.isFinite(x) && x > 0);
const steps = Math.max(1, Number(arg('steps', '120')) || 120);
const warmup = Math.max(0, Number(arg('warmup', '10')) || 0);
const dt = 1 / 60;
const hasil = [];
const mode = { id: 'standar' };

for (const count of counts) {
  const acak = rngMulberry32(0xC0FFEE + count);
  const tumbukan = buatTumbukan(grid, radius);
  const state = {
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    count,
    bbox: mesh.bbox,
    center,
    floorY,
    maxDim,
    radius,
    gravity: -1.1,
    attractor: 1.8,
    params: {},
    waktu: 0,
    gayaGagal: '',
    tumbukan,
  };
  for (let i = 0; i < count; i++) acakPartikel(state, i, acak);
  for (let s = 0; s < warmup; s++) {
    if (!langkahPartikel(state, dt, { mode, artistik: false, acak })) {
      throw new Error('langkahPartikel gagal saat pemanasan');
    }
  }
  tumbukan.resetHit();
  const t0 = performance.now();
  for (let s = 0; s < steps; s++) {
    if (!langkahPartikel(state, dt, { mode, artistik: false, acak })) {
      throw new Error('langkahPartikel gagal');
    }
  }
  const ms = performance.now() - t0;
  for (let i = 0; i < count * 3; i++) {
    if (!Number.isFinite(state.positions[i]) || !Number.isFinite(state.velocities[i])) {
      throw new Error(`nilai tidak berhingga pada partikel ${Math.floor(i / 3)}`);
    }
  }
  const msPerStep = ms / steps;
  hasil.push({
    partikel: count,
    langkah: steps,
    ms_total: ms,
    ms_per_langkah: msPerStep,
    langkah_per_detik: 1000 / msPerStep,
    pembaruan_partikel_per_detik: (count * steps * 1000) / ms,
    tumbukan_per_langkah: tumbukan.hit / steps,
    waktu_simulasi_ms: state.waktu * 1000,
  });
}

const out = {
  mesh: {
    berkas: arg('stl', '') || arg('desain', 'examples/botol.alir'),
    resolusi: arg('resolusi', '64'),
    titik: mesh.pos.length / 3,
    segitiga: mesh.nt,
    sel_grid: grid.cells.length,
    sel_ukuran: grid.sel,
    waktu_bangun_grid_ms: gridMs,
  },
  radius_mm: radius,
  hasil,
};

if (flag('json')) {
  process.stdout.write(`${JSON.stringify(out)}\n`);
} else {
  console.log(`mesh: ${out.mesh.segitiga} segitiga, ${out.mesh.titik} titik, grid ${out.mesh.sel_grid} sel (${gridMs.toFixed(2)} ms)`);
  console.log('partikel | ms/langkah | langkah/dtk | pembaruan partikel/dtk | tumbukan/langkah');
  for (const h of hasil) {
    console.log(
      `${String(h.partikel).padStart(8)} | ${h.ms_per_langkah.toFixed(3).padStart(10)} | ` +
      `${h.langkah_per_detik.toFixed(1).padStart(11)} | ${h.pembaruan_partikel_per_detik.toFixed(0).padStart(23)} | ` +
      h.tumbukan_per_langkah.toFixed(2),
    );
  }
}
