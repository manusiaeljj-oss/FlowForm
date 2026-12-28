// Uji inti simulasi partikel (ui/sim-inti.js) tanpa peramban/three.js.
import assert from 'node:assert/strict';
import {
  parseSTL,
  bangunGridTumbukan,
  buatTumbukan,
  acakPartikel,
  langkahPartikel,
} from '../../web/sim-inti.js';

function stlKotak(min, max) {
  const p = [
    [min, min, min], [max, min, min], [max, max, min], [min, max, min],
    [min, min, max], [max, min, max], [max, max, max], [min, max, max],
  ];
  const tris = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
    [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7],
  ];
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const t of tris) {
    o += 12; // normal
    for (const idx of t) {
      buf.writeFloatLE(p[idx][0], o);
      buf.writeFloatLE(p[idx][1], o + 4);
      buf.writeFloatLE(p[idx][2], o + 8);
      o += 12;
    }
    o += 2;
  }
  return buf;
}

// parseSTL: STL Z-atas (mm) → three.js Y-atas (x, z, -y), bbox & signature stabil.
const buf = stlKotak(0, 20);
const mesh = parseSTL(buf);
assert.equal(mesh.nt, 12);
assert.equal(mesh.pos.length / 3, 8);
assert.ok(mesh.sig.startsWith('12-'));
for (let i = 0; i < 3; i++) {
  assert.ok(Math.abs(mesh.bbox.min[i] - [0, 0, -20][i]) < 1e-6, `min ${i}: ${mesh.bbox.min[i]}`);
  assert.ok(Math.abs(mesh.bbox.max[i] - [20, 20, 0][i]) < 1e-6, `max ${i}: ${mesh.bbox.max[i]}`);
}
assert.throws(() => parseSTL(Buffer.alloc(12)), /terlalu pendek/);

// Grid spatial hash + tumbukan mendorong partikel keluar permukaan & memantulkannya.
const grid = bangunGridTumbukan(mesh.pos, mesh.indeks, mesh.bbox, 2, 20);
assert.ok(grid && grid.segitiga === 12 && grid.cells.length > 0);
const tumbuk = buatTumbukan(grid, 2);
const vel = new Float32Array([0, -10, 0]);
const kena = tumbuk.tumbuk(10, 1.5, -10, vel, 0);
assert.equal(kena, true);
assert.ok(tumbuk.hasil[1] >= 1.999, `partikel harus keluar di atas kotak: ${tumbuk.hasil[1]}`);
assert.ok(vel[1] >= -1e-6, `kecepatan normal harus terpantul: ${vel[1]}`);
assert.equal(tumbuk.hit, 1);
assert.equal(tumbuk.tumbuk(100, 100, 100, vel, 0), false);

// Langkah fisika: partikel terbatas, di lantai, dan tumbukan bekerja.
function buatState(count) {
  const bbox = mesh.bbox;
  const maxDim = 20;
  const radius = 0.8;
  const grid2 = bangunGridTumbukan(mesh.pos, mesh.indeks, bbox, radius, maxDim);
  const state = {
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    count,
    bbox,
    center: [10, 10, -10],
    floorY: bbox.min[1] - 0.55,
    maxDim,
    radius,
    gravity: -1.1,
    attractor: 1.8,
    params: {},
    waktu: 0,
    gayaGagal: '',
    tumbukan: buatTumbukan(grid2, radius),
  };
  let seed = 12345;
  const acak = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) acakPartikel(state, i, acak);
  return state;
}

const state = buatState(40);
for (let s = 0; s < 90; s++) {
  assert.equal(langkahPartikel(state, 1 / 60, { mode: { id: 'standar' }, artistik: false }), true);
}
assert.ok(state.tumbukan.hit > 0, 'tumbukan mesh harus pernah terjadi');
for (let i = 0; i < state.positions.length; i++) assert.ok(Number.isFinite(state.positions[i]));
assert.equal(langkahPartikel(state, 0, { mode: { id: 'standar' } }), false);

// Gaya plugin dipanggil; error plugin menonaktifkan gaya tanpa crash.
let dipanggil = 0;
const statePlugin = buatState(10);
assert.equal(langkahPartikel(statePlugin, 1 / 60, {
  mode: { id: 'uji', gaya(ctx) { dipanggil++; ctx.vel[ctx.k] += 0; } },
  artistik: true,
}), true);
assert.equal(dipanggil, 10);
let galat = 0;
const stateGagal = buatState(5);
langkahPartikel(stateGagal, 1 / 60, {
  mode: { id: 'rusak', gaya() { throw new Error('gagal'); } },
  onGayaError: () => { galat++; },
});
assert.equal(galat, 1);
assert.equal(stateGagal.gayaGagal, 'rusak');
assert.equal(langkahPartikel(stateGagal, 1 / 60, {
  mode: { id: 'rusak', gaya() { throw new Error('tidak boleh dipanggil lagi'); } },
}), true);

// Tanpa grid: cadangan pantulan kotak pembatas tetap menjaga partikel di dalam.
const stateKotak = buatState(20);
stateKotak.tumbukan = null;
stateKotak.positions.fill(0);
stateKotak.velocities.fill(0);
for (let i = 0; i < 20; i++) {
  stateKotak.positions[i * 3] = 9.5;
  stateKotak.positions[i * 3 + 1] = 5;
  stateKotak.positions[i * 3 + 2] = -10;
  stateKotak.velocities[i * 3] = 100;
}
langkahPartikel(stateKotak, 1 / 60, { mode: { id: 'standar' } });
assert.ok(stateKotak.positions[0] <= 20, `pantulan kotak gagal: ${stateKotak.positions[0]}`);

console.log('sim-inti: SEMUA LULUS');
