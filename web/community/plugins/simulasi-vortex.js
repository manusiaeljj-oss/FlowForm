// Plugin komunitas Flowform: Simulasi Vortex (mode pusaran partikel).
export default {
  id: 'simulasi-vortex',
  aktifkan(api) {
    api.registerSimulation({
      id: 'vortex',
      nama: 'Pusaran Vortex',
      deskripsi: 'Partikel berputar mengelilingi sumbu vertikal dengan pusaran dan hisapan yang bisa diatur.',
      defaults: { gravity: -0.15, attractor: 0.9, count: 600 },
      params: [
        { key: 'pusaran', label: 'Pusaran', min: 0.2, max: 6, step: 0.1, value: 3.4 },
        { key: 'hisap', label: 'Hisapan', min: 0, max: 2.5, step: 0.05, value: 0.8 },
      ],
      arcs: false,
      warna: [[0.36, 0.86, 0.78], [0.58, 0.66, 1.0], [0.92, 0.95, 1.0]],
      gaya(ctx) {
        const { k, dx, dz, d, maxDim, dt, vel, params, waktu, i } = ctx;
        const rho = Math.hypot(dx, dz) || 1e-3;
        const sw = Number(params.pusaran ?? 3.4);
        const hisap = Number(params.hisap ?? 0.8);
        const putar = sw * maxDim * 0.22 / Math.max(maxDim * 0.28, rho);
        vel[k] += (-dz / rho * putar + dx / d * hisap * maxDim * 0.06) * dt;
        vel[k + 2] += (dx / rho * putar + dz / d * hisap * maxDim * 0.06) * dt;
        vel[k + 1] += Math.sin((ctx.x + ctx.z) * 0.018 + waktu * 1.5 + i * 0.7) * sw * maxDim * 0.035 * dt;
      },
    });
  },
};
