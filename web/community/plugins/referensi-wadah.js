// Plugin komunitas Flowform: Referensi barang kemasan & wadah (preset Graf Node).
// Ukuran dalam mm; bentuk adalah penyederhanaan SDF untuk eksplorasi konsep.
export default {
  id: 'referensi-wadah',
  aktifkan(api) {
    const daftar = [
      {
        id: 'botol-250',
        nama: 'Botol 250 mL',
        kategori: 'Kemasan',
        ringkas: 'Botol silindris 250 mL dengan leher sempit (penyederhanaan SDF).',
        spesifikasi: ['Badan Ø60 × 120 mm (≈339 mL penuh)', 'Leher Ø26 × 25 mm', 'Acuan: botol minum PET 250 mL'],
        sumber: 'Bentuk penyederhanaan; bukan desain botol produksi.',
        graf: {
          nodes: [
            { key: 'badan', type: 'cyl', x: 0, y: 20, params: { r: 30, h: 120 } },
            { key: 'leher0', type: 'cyl', x: 0, y: 150, params: { r: 13, h: 25 } },
            { key: 'leher', type: 'geser', x: 185, y: 95, params: { dx: 0, dy: 0, dz: 120 } },
            { key: 'akar', type: 'gabung', x: 365, y: 55, params: {} },
          ],
          edges: [
            { from: 'badan', to: 'akar', input: 0 },
            { from: 'leher', to: 'akar', input: 1 },
            { from: 'leher0', to: 'leher', input: 0 },
          ],
        },
      },
      {
        id: 'tutup-28',
        nama: 'Tutup 28 mm',
        kategori: 'Kemasan',
        ringkas: 'Tutup ulir Ø28 mm dengan rongga dalam.',
        spesifikasi: ['Luar Ø30 × 12 mm', 'Rongga Ø26 × 14 mm', 'Acuan umum: tutup botol PCO 1881 28 mm'],
        sumber: 'Penyederhanaan SDF; ulir tidak dimodelkan.',
        graf: {
          nodes: [
            { key: 'luar', type: 'cyl', x: 0, y: 30, params: { r: 15, h: 12 } },
            { key: 'rongga0', type: 'cyl', x: 0, y: 160, params: { r: 13, h: 14 } },
            { key: 'rongga', type: 'geser', x: 185, y: 115, params: { dx: 0, dy: 0, dz: 0.8 } },
            { key: 'akar', type: 'kurang', x: 365, y: 65, params: {} },
          ],
          edges: [
            { from: 'luar', to: 'akar', input: 0 },
            { from: 'rongga', to: 'akar', input: 1 },
            { from: 'rongga0', to: 'rongga', input: 0 },
          ],
        },
      },
      {
        id: 'cup-50',
        nama: 'Cup 50 mL',
        kategori: 'Wadah',
        ringkas: 'Cup pendek Ø60 × 45 mm untuk sampel atau bumbu.',
        spesifikasi: ['Diameter 60 mm', 'Tinggi 45 mm', 'Volume silinder ≈127 mL (penyederhanaan)'],
        sumber: 'Penyederhanaan SDF; dinding dan taper tidak dimodelkan.',
        graf: {
          nodes: [
            { key: 'cup', type: 'cyl', x: 40, y: 110, params: { r: 30, h: 45 } },
          ],
          edges: [],
        },
      },
      {
        id: 'gelas-ukur-100',
        nama: 'Gelas Ukur 100 mL',
        kategori: 'Wadah',
        ringkas: 'Gelas ukur berlubang dengan dinding 2,5 mm.',
        spesifikasi: ['Luar Ø44 × 140 mm', 'Dinding 2,5 mm', 'Dasar tebal 3,5 mm'],
        sumber: 'Penyederhanaan SDF; skala ukur tidak dimodelkan.',
        graf: {
          nodes: [
            { key: 'luar', type: 'cyl', x: 0, y: 30, params: { r: 22, h: 140 } },
            { key: 'dalam0', type: 'cyl', x: 0, y: 170, params: { r: 19.5, h: 136 } },
            { key: 'dalam', type: 'geser', x: 195, y: 125, params: { dx: 0, dy: 0, dz: 3.5 } },
            { key: 'akar', type: 'kurang', x: 380, y: 70, params: {} },
          ],
          edges: [
            { from: 'luar', to: 'akar', input: 0 },
            { from: 'dalam', to: 'akar', input: 1 },
            { from: 'dalam0', to: 'dalam', input: 0 },
          ],
        },
      },
    ];
    for (const r of daftar) api.registerReference(r);
  },
};
