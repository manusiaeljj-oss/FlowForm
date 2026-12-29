# BENCH — benchmark inti, UI web (Fase 2), dan simulasi partikel (Fase 6)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-29 01:00 UTC.
Angka bergantung mesin; jalankan ulang untuk mesin Anda.

## Mesin dan toolchain

- Platform: `Android-12-aarch64-64bit`
- Arsitektur: `aarch64`
- CPU: tidak diketahui
- Jumlah CPU: 8
- CC: `clang version 21.1.8`
- Alir: `3.7.1` (`alir 3.7.1`)
- Python: `3.14.10`
- Node: `v26.15.0`

## Perintah

```sh
make toolchain
make bench
# atau langsung:
./bin/flowform ukur examples/botol.alir --resolusi 64
./bin/flowform ukur examples/botol.alir --resolusi 128
./bin/flowform ukur examples/braket.alir --resolusi 48
./bin/flowform ukur examples/braket.alir --resolusi 96
node scripts/bench-partikel.mjs --steps 120
```

## Waktu bangun mesh (kompilasi desain di-cache, tidak dihitung)

| Contoh | Resolusi | Waktu (dtk) | MaxRSS (MB) | Titik | Segitiga | Volume (mm3) | Tebal min (mm) | Tertutup |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| botol | 64^3 | 0.563 | 69.3 | 10182 | 20364 | 198018.0 | 4.845 | ya |
| botol | 128^3 | 2.536 | 69.4 | 43136 | 86272 | 198549.4 | 3.140 | ya |
| braket | 48^3 | 0.203 | 69.7 | 3402 | 6812 | 28021.9 | 5.716 | ya |
| braket | 96^3 | 0.466 | 68.4 | 15004 | 30016 | 28559.4 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **16.10 dtk**
- Ukuran biner hasil (app): **332496 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  UI menampilkan indikator sibuk selama kompilasi/bangun ulang; lihat ADR 0001/0006.

## UI Fase 2 lewat cangkang HTTP (`/api/bangun`)

| Skenario | Waktu (dtk) | Keterangan |
|---|---:|---|
| Bangun botol 64^3 lewat `/api/bangun` (biner hangat di cache) | 0.603 | hanya mesh + metrik + tulis STL; tanpa kompilasi |
| Ubah `@param tinggi_badan` lalu bangun ulang botol 64^3 | 15.838 | termasuk kompilasi ulang desain (cache miss), tulis atomik @param, mesh, metrik; volume 199023.8 mm3 |

Ambang mode cepat UI: bila rebuild terakhir > 2 dtk, saat slider diseret UI memakai
resolusi 24^3 dan menampilkan indikator; melepas slider membangun resolusi penuh.
Di mesin pengembangan kompilasi ulang desain mendominasi (belasan detik); di CI
lebih cepat. Waktu aktual tiap run browser juga dicatat di artefak `ui-artefak`
(`hasil-ui.json`).

## Simulasi partikel UI (`web/sim-inti.js`, kode yang sama dengan peramban)

Mesh `examples/botol.alir` resolusi 64^3: 20364 segitiga, 10182 titik, 9690 sel grid spatial hash (bangun grid 6.80 ms, radius partikel 1.387 mm).

| Jumlah partikel | ms/langkah | Langkah/dtk | Pembaruan partikel/dtk | Tumbukan/langkah |
|---:|---:|---:|---:|---:|
| 200 | 0.128 | 7841.5 | 1568291 | 0.01 |
| 500 | 0.293 | 3409.7 | 1704848 | 0.07 |
| 900 | 0.401 | 2491.3 | 2242212 | 0.44 |
| 1200 | 0.445 | 2248.7 | 2698398 | 0.34 |

Catatan: benchmark CPU Node (`scripts/bench-partikel.mjs`) memanggil `langkahPartikel` dan
`buatTumbukan` dari `web/sim-inti.js` — modul yang sama yang diimpor `web/app.js` — tanpa render
WebGL. Angka ini mengukur fisika + tumbukan spatial hash, bukan FPS GPU/peramban. Seed acak
deterministik (tetap) agar hasil dapat dibandingkan antar run/mesin.

## Fase 9 — sebelum/sesudah `mesh-halus` (mesin pengembangan yang sama)

Sebelum: `main` 871af32 (ulir tabung tempel pitch 9,24 mm / kedalaman 3,3 mm,
pegangan radius 3,5 mm, tanpa sidecar normal web). Sesudah: ulir rusuk radial
halus (pitch 11,0 mm, kedalaman 4,4 mm, lebar 7,7 mm, cap 0,25 pitch, SDF
dinormalisasi), pegangan radius 7 mm, fillet dasar 6 mm, koreksi pruning bbox,
sidecar `mesh.nrm` + `/api/normal`.

| Contoh | Resolusi | Sebelum: waktu (dtk) | Sesudah: waktu (dtk) | Sebelum: segitiga | Sesudah: segitiga | Sebelum: volume (mm3) | Sesudah: volume (mm3) |
|---|---:|---:|---:|---:|---:|---:|---:|
| botol | 64^3 | 0.455 | 0.563 | 20092 | 20364 | 191471.8 | 198018.0 |
| botol | 128^3 | 1.876 | 2.536 | 84296 | 86272 | 192303.3 | 198549.4 |

- 64^3 +23,7% (masih di bawah batas 25%); 128^3 +35%. Penyebab: koreksi
  pruning bbox (`gabung`/`gabung_halus` wajib mengevaluasi anak saat titik di
  dalam bbox) dan normalisasi SDF ulir; bukan karena kompilasi desain.
- Konvergensi volume 64^3 vs 128^3: **0,27%** (ambang uji ≤ 2,5%).
- Kualitas objektif (`scripts/kualitas_mesh.py`, 64/96/128): komponen 1,
  genus 1, tepi tak-manifold 0, p95 sudut normal badan 5,99°/3,96°/2,82°.
- 32^3: 103.849,7 mm3, `W_DINDING_TIPIS` (96), `W_FITUR_HALUS` (98),
  `W_PEGANGAN_TIPIS` (47). 64^3: `W_FITUR_HALUS` (93) — UI menandai
  "Pratinjau kasar" dan ekspor memakai resolusi saran; 96^3 & 128^3 bebas
  peringatan.

## Biaya konteks agen: MCP vs CLI

Diukur oleh `scripts/ukur-token-agen.py` pada 2026-12-29 03:56 UTC (mesin pengembangan).
Perkiraan token = `ceil(karakter/4)`; metode kasar tanpa tokenizer model, lihat catatan batas di bawah.

| Jalur | Komponen | Byte | Karakter | Perkiraan token |
|---|---|---:|---:|---:|
| MCP | `tools/list` (11 perangkat: nama+deskripsi+skema) sebelum E2 (main 41a8221) | 6265 | 6265 | 1567 |
| MCP | `tools/list` (11 perangkat: nama+deskripsi+skema) sesudah E2 | 3673 | 3673 | 919 |
| CLI | `flowform --help` | 1026 | 1026 | 257 |
| CLI | `flowform bangun --help` | 278 | 278 | 70 |
| CLI | `flowform ukur --help` | 277 | 277 | 70 |
| CLI | `flowform periksa --help` | 360 | 360 | 90 |
| CLI | `flowform pratinjau --help` | 388 | 388 | 97 |
| CLI | siklus `bangun` JSON (`--json`) | 871 | 871 | 218 |
| CLI | siklus `ukur` JSON (`--json`) | 729 | 729 | 183 |
| CLI | siklus `periksa` JSON (`--json`) | 975 | 975 | 244 |
| CLI | siklus `pratinjau` JSON (`--json`) | 411 | 411 | 103 |
| CLI | **Total help + siklus** | **5315** | **5315** | **1332** |

Perampingan E2: MCP `tools/list` 6265 -> 3673 byte (41.4% lebih kecil), 1567 -> 919 token perkiraan.

Catatan: siklus memakai `examples/braket.alir` resolusi 48^3; instruksi `initialize` MCP (438 byte) tidak termasuk baris `tools/list`.

Batas metode: perkiraan karakter/4 bukan tokenizer model (absolut bisa berbeda ±20–30%); tidak menghitung prompt sistem/skill, framing transport, atau hasil `tools/call` MCP; CLI mengasumsikan agen membaca bantuan root + empat perintah sekali. Perbandingan relatif MCP vs CLI memakai metode yang sama.

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 5 mm offset normal di bahu S-curve, fillet dasar 6 mm,
  ulir rusuk helikal radial (pitch 11,0 mm, kedalaman 4,4 mm, lebar 7,7 mm),
  dan pegangan busur radius 7 mm. Konvergensi 64^3 vs 128^3 = 0,27%.
- Dinding/fitur di bawah batas resolusi memicu `W_DINDING_TIPIS` (<1 sel),
  `W_FITUR_HALUS` (kedalaman ulir <2 sel), atau `W_PEGANGAN_TIPIS`
  (diameter pegangan <3 sel); semuanya menyertakan `resolusi_saran`.
- Normal OBJ/GLB dan web berasal dari gradien SDF (beda hingga tengah);
  sidecar `mesh.nrm` + `/api/normal` dipakai web, fallback `computeVertexNormals`.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`). Hash berubah dari
  `main` karena geometri botol baru dan sidecar normal.
