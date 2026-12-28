// Inti simulasi partikel Flowform (tanpa DOM/three.js).
// Dipakai web/app.js (peramban) dan scripts/bench-partikel.mjs (benchmark CPU)
// agar fisika + tumbukan yang diukur adalah kode yang sama dengan yang berjalan.

// Uraikan STL biner (mm, Z-atas) → geometri three.js (Y-atas): (x, z, -y).
export function parseSTL(buffer, normalBuffer) {
  if (ArrayBuffer.isView(buffer)) {
    buffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  }
  if (!(buffer instanceof ArrayBuffer)) throw new Error('buffer STL bukan ArrayBuffer');
  if (buffer.byteLength < 84) throw new Error('STL terlalu pendek');
  const dv = new DataView(buffer);
  const nt = dv.getUint32(80, true);
  if (buffer.byteLength < 84 + nt * 50) throw new Error('ukuran STL tidak cocok dengan jumlah segitiga');
  let nrmDv = null;
  if (normalBuffer) {
    let nb = normalBuffer;
    if (ArrayBuffer.isView(nb)) nb = nb.buffer.slice(nb.byteOffset, nb.byteOffset + nb.byteLength);
    if (nb instanceof ArrayBuffer && nb.byteLength >= 12) {
      const nd = new DataView(nb);
      const magic = String.fromCharCode(nd.getUint8(0), nd.getUint8(1), nd.getUint8(2), nd.getUint8(3), nd.getUint8(4), nd.getUint8(5));
      const ntN = nd.getUint32(8, true);
      if (magic === 'FFNRM1' && ntN === nt && nb.byteLength >= 12 + nt * 36) nrmDv = nd;
    }
  }
  const peta = new Map();
  const pos = [];
  const normals = [];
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
        if (nrmDv) {
          const no = 12 + (t * 3 + k) * 12;
          const nx = nrmDv.getFloat32(no, true);
          const ny = nrmDv.getFloat32(no + 4, true);
          const nz = nrmDv.getFloat32(no + 8, true);
          normals.push(nx, nz, -ny);
        }
        if (px < bbox.min[0]) bbox.min[0] = px; if (px > bbox.max[0]) bbox.max[0] = px;
        if (py < bbox.min[1]) bbox.min[1] = py; if (py > bbox.max[1]) bbox.max[1] = py;
        if (pz < bbox.min[2]) bbox.min[2] = pz; if (pz > bbox.max[2]) bbox.max[2] = pz;
      }
      indeks[t * 3 + k] = idx;
    }
    o += 2;
  }
  const posArr = new Float32Array(pos);
  const nrmArr = nrmDv && normals.length === pos.length ? new Float32Array(normals) : null;
  let sig = 2166136261 >>> 0;
  sig = Math.imul(sig ^ nt, 16777619) >>> 0;
  const ncek = Math.min(posArr.length, 900);
  for (let i = 0; i < ncek; i++) {
    sig = Math.imul(sig ^ (Math.round(posArr[i] * 1000) & 0xffffffff), 16777619) >>> 0;
  }
  return { pos: posArr, indeks, nt, bbox, normals: nrmArr, sig: `${nt}-${sig.toString(16)}` };
}

export function titikTerdekatSegitiga(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out[0] = ax; out[1] = ay; out[2] = az; return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out[0] = bx; out[1] = by; out[2] = bz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out[0] = ax + abx * v; out[1] = ay + aby * v; out[2] = az + abz * v;
    return;
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out[0] = cx; out[1] = cy; out[2] = cz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out[0] = ax + acx * w; out[1] = ay + acy * w; out[2] = az + acz * w;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    out[0] = bx + (cx - bx) * w; out[1] = by + (cy - by) * w; out[2] = bz + (cz - bz) * w;
    return;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
}

// Spatial hash segitiga: setiap sel menyimpan indeks segitiga yang AABB-nya
// bersinggungan dengan sel tersebut.
export function bangunGridTumbukan(pos, indeks, bbox, radius, maxDim) {
  const nt = Math.floor(indeks.length / 3);
  if (!nt) return null;
  const sel = Math.max(maxDim / 32, radius * 2.5, 1e-4);
  const ox = bbox.min[0] - radius, oy = bbox.min[1] - radius, oz = bbox.min[2] - radius;
  const nx = Math.max(1, Math.ceil((bbox.max[0] + radius - ox) / sel) + 1);
  const ny = Math.max(1, Math.ceil((bbox.max[1] + radius - oy) / sel) + 1);
  const nz = Math.max(1, Math.ceil((bbox.max[2] + radius - oz) / sel) + 1);
  const cells = new Array(nx * ny * nz);
  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
  for (let t = 0; t < nt; t++) {
    const i0 = indeks[t * 3] * 3, i1 = indeks[t * 3 + 1] * 3, i2 = indeks[t * 3 + 2] * 3;
    const ax = pos[i0], ay = pos[i0 + 1], az = pos[i0 + 2];
    const bx = pos[i1], by = pos[i1 + 1], bz = pos[i1 + 2];
    const cx = pos[i2], cy = pos[i2 + 1], cz = pos[i2 + 2];
    const ix0 = clamp(Math.floor((Math.min(ax, bx, cx) - ox) / sel), 0, nx - 1);
    const ix1 = clamp(Math.floor((Math.max(ax, bx, cx) - ox) / sel), 0, nx - 1);
    const iy0 = clamp(Math.floor((Math.min(ay, by, cy) - oy) / sel), 0, ny - 1);
    const iy1 = clamp(Math.floor((Math.max(ay, by, cy) - oy) / sel), 0, ny - 1);
    const iz0 = clamp(Math.floor((Math.min(az, bz, cz) - oz) / sel), 0, nz - 1);
    const iz1 = clamp(Math.floor((Math.max(az, bz, cz) - oz) / sel), 0, nz - 1);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const dasar = (ix * ny + iy) * nz;
        for (let iz = iz0; iz <= iz1; iz++) {
          const ci = dasar + iz;
          (cells[ci] || (cells[ci] = [])).push(t);
        }
      }
    }
  }
  return { sel, ox, oy, oz, nx, ny, nz, cells, indeks, pos, segitiga: nt };
}

// Pembaca tumbukan untuk satu grid + radius partikel. `stamp` menghindari
// pengujian segitiga yang sama dua kali dalam satu langkah partikel.
export function buatTumbukan(grid, radius) {
  const { sel, ox, oy, oz, nx, ny, nz, cells, indeks, pos } = grid;
  const stamp = new Int32Array(grid.segitiga);
  const titik = [0, 0, 0];
  const api = { grid, radius, stamp, stampVal: 0, hit: 0, hasil: [0, 0, 0], resetHit() { api.hit = 0; } };
  const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));

  api.tumbuk = function tumbuk(x, y, z, vel, k) {
    const ix0 = clamp(Math.floor((x - radius - ox) / sel), 0, nx - 1);
    const ix1 = clamp(Math.floor((x + radius - ox) / sel), 0, nx - 1);
    const iy0 = clamp(Math.floor((y - radius - oy) / sel), 0, ny - 1);
    const iy1 = clamp(Math.floor((y + radius - oy) / sel), 0, ny - 1);
    const iz0 = clamp(Math.floor((z - radius - oz) / sel), 0, nz - 1);
    const iz1 = clamp(Math.floor((z + radius - oz) / sel), 0, nz - 1);
    api.stampVal += 1;
    if (api.stampVal > 2000000000) { stamp.fill(0); api.stampVal = 1; }
    const sv = api.stampVal;
    const r2 = radius * radius;
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const dasar = (ix * ny + iy) * nz;
        for (let iz = iz0; iz <= iz1; iz++) {
          const daftar = cells[dasar + iz];
          if (!daftar) continue;
          for (let q = 0; q < daftar.length; q++) {
            const t = daftar[q];
            if (stamp[t] === sv) continue;
            stamp[t] = sv;
            const i0 = indeks[t * 3] * 3, i1 = indeks[t * 3 + 1] * 3, i2 = indeks[t * 3 + 2] * 3;
            const ax = pos[i0], ay = pos[i0 + 1], az = pos[i0 + 2];
            const bx = pos[i1], by = pos[i1 + 1], bz = pos[i1 + 2];
            const cx = pos[i2], cy = pos[i2 + 1], cz = pos[i2 + 2];
            titikTerdekatSegitiga(x, y, z, ax, ay, az, bx, by, bz, cx, cy, cz, titik);
            const dx = x - titik[0], dy = y - titik[1], dz = z - titik[2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r2) continue;
            let nxv, nyv, nzv;
            const d = Math.sqrt(d2);
            if (d > 1e-9) {
              nxv = dx / d; nyv = dy / d; nzv = dz / d;
            } else {
              const abx = bx - ax, aby = by - ay, abz = bz - az;
              const acx = cx - ax, acy = cy - ay, acz = cz - az;
              nxv = aby * acz - abz * acy;
              nyv = abz * acx - abx * acz;
              nzv = abx * acy - aby * acx;
              const nl = Math.hypot(nxv, nyv, nzv) || 1;
              nxv /= nl; nyv /= nl; nzv /= nl;
            }
            x = titik[0] + nxv * radius;
            y = titik[1] + nyv * radius;
            z = titik[2] + nzv * radius;
            const vn = vel[k] * nxv + vel[k + 1] * nyv + vel[k + 2] * nzv;
            if (vn < 0) {
              const j = -(1 + 0.42) * vn;
              vel[k] += j * nxv; vel[k + 1] += j * nyv; vel[k + 2] += j * nzv;
              const vn2 = vel[k] * nxv + vel[k + 1] * nyv + vel[k + 2] * nzv;
              const gesek = 0.965;
              vel[k] = nxv * vn2 + (vel[k] - nxv * vn2) * gesek;
              vel[k + 1] = nyv * vn2 + (vel[k + 1] - nyv * vn2) * gesek;
              vel[k + 2] = nzv * vn2 + (vel[k + 2] - nzv * vn2) * gesek;
            }
            api.hasil[0] = x; api.hasil[1] = y; api.hasil[2] = z;
            api.hit += 1;
            return true;
          }
        }
      }
    }
    return false;
  };
  return api;
}

export function acakPartikel(state, i, acak = Math.random) {
  const { center, maxDim, positions, velocities } = state;
  const a = acak() * Math.PI * 2;
  const r = maxDim * (0.55 + acak() * 0.85);
  const y = center[1] + (acak() - 0.35) * maxDim * 1.5;
  const k = i * 3;
  positions[k] = center[0] + Math.cos(a) * r;
  positions[k + 1] = y;
  positions[k + 2] = center[2] + Math.sin(a) * r;
  velocities[k] = (acak() - 0.5) * maxDim * 0.6;
  velocities[k + 1] = (acak() - 0.2) * maxDim * 0.5;
  velocities[k + 2] = (acak() - 0.5) * maxDim * 0.6;
}

// Satu langkah fisika partikel: gaya tarik pusat + pusaran + gravitasi,
// gaya plugin opsional, redaman, integrasi Euler, lantai, dan tumbukan mesh.
// Mengembalikan true bila langkah dijalankan.
export function langkahPartikel(state, dt, opsi = {}) {
  const { positions: pos, velocities: vel, count: n, bbox, center, maxDim, radius } = state;
  const step = Math.min(Math.max(dt, 0), 0.033);
  if (step <= 0 || !pos || !vel || !n) return false;
  const mode = opsi.mode || {};
  const artistik = !!opsi.artistik;
  const acak = opsi.acak || Math.random;
  const tumbukan = state.tumbukan || null;
  state.waktu += step;
  const g = state.gravity * maxDim * (artistik ? 0.5 : 1);
  const attr = state.attractor * maxDim;
  const damp = Math.exp(-(artistik ? 0.10 : 0.18) * step);
  const lantai = state.floorY + radius;
  const batas = maxDim * 2.2;
  const pusar = artistik ? 1.05 : 0.22;
  const ctx = {
    k: 0, i: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, d: 1,
    maxDim, dt: step, vel, params: state.params || {}, waktu: state.waktu, artistik,
  };
  let pakaiGaya = typeof mode.gaya === 'function' && state.gayaGagal !== mode.id;
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    let x = pos[k], y = pos[k + 1], z = pos[k + 2];
    const dx = center[0] - x, dy = center[1] - y, dz = center[2] - z;
    const d2 = dx * dx + dy * dy + dz * dz + 1e-3;
    const d = Math.sqrt(d2);
    const tarik = attr / Math.max(maxDim * 0.35, d);
    vel[k] += (dx / d * tarik + (-dz / d) * tarik * pusar) * step;
    vel[k + 1] += (dy / d * tarik + g) * step;
    vel[k + 2] += (dz / d * tarik + (dx / d) * tarik * pusar) * step;
    if (artistik) {
      vel[k + 1] += Math.sin(state.waktu * 1.7 + i * 0.37) * maxDim * 0.4 * step;
    }
    if (pakaiGaya) {
      ctx.k = k; ctx.i = i; ctx.x = x; ctx.y = y; ctx.z = z;
      ctx.dx = dx; ctx.dy = dy; ctx.dz = dz; ctx.d = d;
      try {
        mode.gaya(ctx);
      } catch (e) {
        state.gayaGagal = mode.id;
        pakaiGaya = false;
        if (typeof opsi.onGayaError === 'function') opsi.onGayaError(e);
      }
    }
    vel[k] *= damp; vel[k + 1] *= damp; vel[k + 2] *= damp;
    x += vel[k] * step; y += vel[k + 1] * step; z += vel[k + 2] * step;

    if (y < lantai) {
      y = lantai;
      vel[k + 1] = Math.abs(vel[k + 1]) * 0.42;
      vel[k] *= 0.86; vel[k + 2] *= 0.86;
    }
    if (tumbukan) {
      if (tumbukan.tumbuk(x, y, z, vel, k)) {
        x = tumbukan.hasil[0]; y = tumbukan.hasil[1]; z = tumbukan.hasil[2];
      }
    } else if (x > bbox.min[0] && x < bbox.max[0] && y > bbox.min[1] && y < bbox.max[1] && z > bbox.min[2] && z < bbox.max[2]) {
      // Cadangan tanpa mesh: pantulan kotak pembatas.
      const dMinX = x - bbox.min[0], dMaxX = bbox.max[0] - x;
      const dMinY = y - bbox.min[1], dMaxY = bbox.max[1] - y;
      const dMinZ = z - bbox.min[2], dMaxZ = bbox.max[2] - z;
      const m = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
      if (m === dMinX) { x = bbox.min[0]; vel[k] = -Math.abs(vel[k]) * 0.55; }
      else if (m === dMaxX) { x = bbox.max[0]; vel[k] = Math.abs(vel[k]) * 0.55; }
      else if (m === dMinY) { y = bbox.min[1]; vel[k + 1] = -Math.abs(vel[k + 1]) * 0.55; }
      else if (m === dMaxY) { y = bbox.max[1]; vel[k + 1] = Math.abs(vel[k + 1]) * 0.55; }
      else if (m === dMinZ) { z = bbox.min[2]; vel[k + 2] = -Math.abs(vel[k + 2]) * 0.55; }
      else { z = bbox.max[2]; vel[k + 2] = Math.abs(vel[k + 2]) * 0.55; }
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || d > batas || y < state.floorY - maxDim * 0.25) {
      acakPartikel(state, i, acak);
      continue;
    }
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
  }
  return true;
}
