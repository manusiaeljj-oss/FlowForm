// Plugin komunitas Flowform: Referensi barang komponen mekanik (preset Graf Node).
// Dimensi dalam mm; nilai adalah penyederhanaan SDF untuk pratinjau konsep, bukan pengganti standar.
export default {
  id: 'referensi-mekanik',
  aktifkan(api) {
    const daftar = [
      {
        id: 'baut-m3x10',
        nama: 'Baut M3×10',
        kategori: 'Pengikat',
        ringkas: 'Baut kepala silinder M3 panjang 10 mm (penyederhanaan SDF).',
        spesifikasi: ['Kepala Ø5,5 × 3 mm', 'Batang Ø3 × 10 mm', 'Acuan umum: ISO 4762 / DIN 912 (M3×10)'],
        sumber: 'Dimensi nominal umum baut M3; bukan reproduksi standar.',
        graf: {
          nodes: [
            { key: 'batang', type: 'cyl', x: 0, y: 20, params: { r: 1.5, h: 10 } },
            { key: 'kepala0', type: 'cyl', x: 0, y: 150, params: { r: 2.75, h: 3 } },
            { key: 'kepala', type: 'geser', x: 185, y: 90, params: { dx: 0, dy: 0, dz: 10 } },
            { key: 'akar', type: 'gabung', x: 365, y: 55, params: {} },
          ],
          edges: [
            { from: 'batang', to: 'akar', input: 0 },
            { from: 'kepala', to: 'akar', input: 1 },
            { from: 'kepala0', to: 'kepala', input: 0 },
          ],
        },
      },
      {
        id: 'mur-m3',
        nama: 'Mur M3',
        kategori: 'Pengikat',
        ringkas: 'Mur segi enam M3 disederhanakan sebagai silinder berlubang.',
        spesifikasi: ['Luar Ø6,4 (kira-kira across-corners) × 2,4 mm', 'Lubang Ø3 mm', 'Acuan umum: ISO 4032 M3'],
        sumber: 'Penyederhanaan SDF; bukan model ulir.',
        graf: {
          nodes: [
            { key: 'luar', type: 'cyl', x: 0, y: 30, params: { r: 3.2, h: 2.4 } },
            { key: 'lubang', type: 'cyl', x: 0, y: 170, params: { r: 1.5, h: 4 } },
            { key: 'akar', type: 'kurang', x: 310, y: 80, params: {} },
          ],
          edges: [
            { from: 'luar', to: 'akar', input: 0 },
            { from: 'lubang', to: 'akar', input: 1 },
          ],
        },
      },
      {
        id: 'bantalan-608',
        nama: 'Bantalan 608',
        kategori: 'Bantalan',
        ringkas: 'Bantalan bola alur dalam 608 disederhanakan sebagai cincin.',
        spesifikasi: ['Luar Ø22 × 7 mm', 'Bore Ø8 mm', 'Acuan umum: 608-2RS (8×22×7 mm)'],
        sumber: 'Dimensi nominal bantalan 608; bola dan seal tidak dimodelkan.',
        graf: {
          nodes: [
            { key: 'luar', type: 'cyl', x: 0, y: 30, params: { r: 11, h: 7 } },
            { key: 'bore', type: 'cyl', x: 0, y: 170, params: { r: 4, h: 9 } },
            { key: 'akar', type: 'kurang', x: 310, y: 80, params: {} },
          ],
          edges: [
            { from: 'luar', to: 'akar', input: 0 },
            { from: 'bore', to: 'akar', input: 1 },
          ],
        },
      },
      {
        id: 'pin-5x24',
        nama: 'Pin Ø5×24',
        kategori: 'Poros',
        ringkas: 'Pin silindris polos Ø5 mm panjang 24 mm.',
        spesifikasi: ['Diameter 5 mm', 'Panjang 24 mm', 'Ujung datar (tanpa chamfer)'],
        sumber: 'Dimensi nominal pin polos.',
        graf: {
          nodes: [
            { key: 'pin', type: 'cyl', x: 40, y: 110, params: { r: 2.5, h: 24 } },
          ],
          edges: [],
        },
      },
    ];
    for (const r of daftar) api.registerReference(r);
  },
};
