// Plugin komunitas Flowform: Busur Listrik (efek petir ala Obsidian + simulasi Medan Listrik).
// API host: api.registerEffect, api.registerSimulation. Tidak ada akses jaringan/berkas.

function acak(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function titikKubik(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function jalurPetir(a, b, e, waktu, idx, amp) {
  const x1 = a.x + 150, y1 = a.y + 34;
  const x2 = b.x, y2 = b.y + 24 + (e.input || 0) * 18;
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
  const p0 = [x1, y1], p1 = [x1 + dx, y1], p2 = [x2 - dx, y2], p3 = [x2, y2];
  const n = 10;
  const fase = Math.floor(waktu * 0.016 + idx * 1.7);
  const titik = [];
  let d = '';
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const p = titikKubik(p0, p1, p2, p3, t);
    const selubung = Math.sin(Math.PI * t);
    const goyang = (acak(fase * 17 + idx * 5 + k * 3.3) - 0.5) * 2 + Math.sin(waktu * 0.011 + k * 1.3 + idx) * 0.45;
    const px = p[0] + goyang * amp * selubung * 0.6;
    const py = p[1] + (acak(fase * 31 + idx * 9 + k * 7.1) - 0.5) * 2 * amp * selubung;
    titik.push([px, py]);
    d += (k === 0 ? 'M ' : ' L ') + px.toFixed(1) + ' ' + py.toFixed(1);
  }
  return { d, titik };
}

export default {
  id: 'busur-listrik',
  aktifkan(api) {
    api.registerEffect({
      id: 'busur-listrik',
      nama: 'Busur Listrik',
      render({ edges, getNode, waktu }) {
        const hasil = [];
        if (!edges || !edges.length) return hasil;
        const T = Number.isFinite(waktu) ? waktu : 0;
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          const a = getNode(e.from), b = getNode(e.to);
          if (!a || !b) continue;
          const amp = Math.min(13, Math.max(3.5, Math.hypot(b.x - a.x, b.y - a.y) * 0.035));
          const utama = jalurPetir(a, b, e, T, i, amp);
          const kilat = 0.62 + 0.3 * Math.abs(Math.sin(T * 0.009 + i * 2.1));
          hasil.push({ tag: 'path', kelas: 'garc-glow', d: utama.d, opacity: 0.38 * kilat });
          hasil.push({ tag: 'path', kelas: 'garc', d: utama.d, opacity: kilat });
          const titik = utama.titik[Math.floor((T * 0.012 + i * 3) % utama.titik.length)];
          if (titik) hasil.push({ tag: 'circle', kelas: 'garc-spark', cx: titik[0].toFixed(1), cy: titik[1].toFixed(1), r: '2.1', opacity: kilat });
          // cabang kecil pada separuh edge untuk kesan listrik menyambar
          if (i % 2 === 0) {
            const t0 = utama.titik[4];
            const t1 = utama.titik[6];
            if (t0 && t1) {
              const bx = t1[0] + (acak(T * 0.01 + i) - 0.5) * amp * 4.2;
              const by = t1[1] + (acak(T * 0.013 + i * 3) - 0.5) * amp * 4.2;
              const d2 = `M ${t0[0].toFixed(1)} ${t0[1].toFixed(1)} L ${t1[0].toFixed(1)} ${t1[1].toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)}`;
              hasil.push({ tag: 'path', kelas: 'garc garc-cabang', d: d2, opacity: kilat * 0.55 });
            }
          }
        }
        return hasil;
      },
    });

    api.registerSimulation({
      id: 'medan-listrik',
      nama: 'Medan Listrik',
      deskripsi: 'Partikel bermuatan saling tarik/tolak dengan pusaran medan; busur listrik 3D menyambar di antara partikel.',
      defaults: { gravity: 0, attractor: 0.6, count: 420 },
      params: [
        { key: 'voltase', label: 'Tegangan', min: 0.2, max: 3, step: 0.05, value: 1.2 },
        { key: 'pusaran', label: 'Pusaran', min: 0, max: 4, step: 0.1, value: 1.6 },
      ],
      arcs: true,
      warna: [[0.49, 0.83, 1.0], [0.68, 0.62, 1.0], [0.95, 0.98, 1.0]],
      gaya(ctx) {
        const { k, i, dx, dy, dz, d, maxDim, dt, vel, params } = ctx;
        const jarak = Math.max(d, maxDim * 0.25);
        const volt = Number(params.voltase ?? 1.2);
        const sw = Number(params.pusaran ?? 1.6);
        // Muatan berselang-seling: sebagian ditarik pusat, sebagian ditolak; pusaran mengaduk medan.
        const muatan = i % 2 === 0 ? 1 : -0.65;
        const radial = muatan * volt * maxDim * 0.55 / jarak;
        const putar = sw * maxDim * 0.18 / jarak;
        vel[k] += (dx / d * radial - dz / d * putar) * dt;
        vel[k + 1] += (dy / d * radial * 0.45 + Math.sin(i * 1.7 + ctx.waktu * 2.2) * sw * maxDim * 0.02) * dt;
        vel[k + 2] += (dz / d * radial + dx / d * putar) * dt;
      },
    });
  },
};
