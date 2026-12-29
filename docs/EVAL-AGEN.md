# EVAL-AGEN — evaluasi penggunaan agen dengan MCP Flowform

Dokumen ini adalah **data, bukan gerbang CI**. Jalankan tugas secara manual
dengan agen pilihan pengguna (OpenCode/Claude Code) yang terhubung ke
`flowform mcp --proyek <dir>`. Jangan mengarang hasil; isi kolom hanya dari
eksekusi nyata. Kolom kosong berarti belum dijalankan.

## Demo nyata OpenCode (2026-12-27)

- Lingkungan: Termux aarch64, `opencode v2.6.1`, `flowform agen pasang
  opencode --proyek <demo> --ya` (konfigurasi `opencode.jsonc` +
  `.opencode/skills`), proyek demo berisi `lib/ff_alir.alir` dan
  `examples/braket.alir` (salinan).
- Perintah: `opencode run --auto --format json "Gunakan perangkat MCP flowform
  ... ubah @param panjang menjadi 110 dan lebar menjadi 50, lalu jalankan
  bangun, ukur, dan periksa sampai lulus ..."`.
- Hasil: **berhasil tanpa bantuan**; agen memanggil MCP berurutan:
  `baca_berkas` → `atur_param` (`panjang` 80→110, `lebar` 40→50) → `bangun`
  (resolusi 48, 13.324 ms) → `ukur` (240 ms) → `periksa` (214 ms,
  `lulus:true`). Tidak ada perintah shell yang dipakai agen.
- Berkas akhir: `state panjang: float = 110.0; state lebar: float = 50.0;`
  (hash sebelum `f529d94a…`, sesudah `e6cb088d…`).
- Metrik akhir (`ukur`/`periksa`): volume 43.529,133677 mm³, massa
  117,528661 g (aluminium), luas permukaan 16.869,761207 mm², tebal dinding
  minimum 5,6062 mm, 2.620 titik, 5.248 segitiga, 0 sisi batas/tak-manifold,
  `lulus:true` tanpa peringatan dinding tipis.
- Jumlah panggilan perangkat: 5; iterasi perbaikan: 0; galat: 0.
- Bukti lokal: `docs/screens/aktivitas-opencode-demo.jsonl` (salinan
  `.flowform/aktivitas.jsonl`) dan `docs/screens/opencode-demo.log`
  (transkrip JSON OpenCode). Catatan jujur: tangkapan layar UI untuk demo ini
  tidak diambil di Termux (tidak ada peramban terpasang); panel Aktivitas Agen
  diuji Playwright di CI (`tests/web/playwright_agen.mjs`, artefak
  `docs-screens`).

## Kasus pratinjau visual (Fase 9 C3)

Selain angka `ukur`/`periksa`, agen dapat memeriksa bentuk secara visual:

1. Setelah `bangun`, panggil perangkat MCP `pratinjau` (`{}`) — tanpa argumen.
2. Server merender PNG isometrik 640×480 dari mesh terakhir ke
   `.flowform/pratinjau/mesh.png` (software C deterministik, tanpa browser) dan
   mengembalikan `{ok, path, lebar, tinggi, byte, sha256}`.
3. Agen membaca berkas PNG tersebut dengan alat tampilan gambarnya, lalu
   membandingkannya dengan tujuan desain (proporsi tinggi/lebar, ulir leher,
   pegangan, lubang, simetri). Bila `ukur`/`periksa` memberi
   `W_FITUR_HALUS`/`W_PEGANGAN_TIPIS`, naikkan resolusi sesuai
   `resolusi_saran` sebelum menilai detail halus.
4. Perangkat ini hanya membaca mesh dan menulis PNG di `.flowform` proyek;
   tidak ada jalur argumen bebas dan tautan simbolik keluar ditolak.

Bila MCP tidak tersedia, siklus CLI setara: `flowform bangun ... --keluar out/
--json` → `flowform ukur ... --json` → `flowform periksa ... --json` →
`flowform pratinjau ... --keluar out/ --json`; jangan memakai shell bebas untuk
mengubah berkas proyek (lihat skill `agen-mcp` dan `docs/KEAMANAN.md`).

Status: perangkat + PNG deterministik + sandbox diuji otomatis di
`tests/mcp/uji_06_pratinjau.py` dan job CI `mcp`; hash PNG GCC vs Clang
dibandingkan di job `determinisme` (lewat `scripts/hash-contoh.sh`). Penggunaan
langsung dengan OpenCode/Claude Code mengikuti langkah "Cara menjalankan" di
bawah dan belum dicatat sebagai eksekusi manual baru.

## 10 tugas desain baku

Jalankan satu per satu di proyek bersih (salinan `lib/ff_alir.alir` +
`examples/`), catat: berhasil tanpa bantuan (ya/tidak), jumlah panggilan
perangkat, jumlah iterasi perbaikan, galat paling sering, saran perbaikan.

| # | Tugas | Berhasil tanpa bantuan | Panggilan perangkat | Iterasi perbaikan | Galat tersering | Saran perbaikan |
|---|---|---|---:|---:|---|---|
| 1 | Botol 500 ml dinding 3 mm lolos cetak | — | — | — | — | — |
| 2 | Braket L dengan 4 lubang M4 | — | — | — | — | — |
| 3 | Vas bergelombang tinggi 150 mm | — | — | — | — | — |
| 4 | Gantungan kunci berlubang | — | — | — | — | — |
| 5 | Kotak penyimpanan dengan tutup | — | — | — | — | — |
| 6 | Dudukan ponsel bersandar | — | — | — | — | — |
| 7 | Roda gigi spur sederhana | — | — | — | — | — |
| 8 | Pot bunga dengan lubang drainase | — | — | — | — | — |
| 9 | Suku cadang pengganti (flensa) | — | — | — | — | — |
| 10 | Casing sensor dengan 4 sekrup | — | — | — | — | — |

## Cara menjalankan

1. `make toolchain shell`
2. `./bin/flowform agen pasang opencode --proyek <dir> --ya` (atau `claude`)
3. Di `<dir>`: `opencode run --auto --format json "<tugas>"` (model milik
   pengguna; Flowform tidak menyimpan kunci API).
4. Periksa `<dir>/.flowform/aktivitas.jsonl` dan isi tabel di atas dari bukti
   nyata; jangan mengisi kolom tanpa menjalankannya.
