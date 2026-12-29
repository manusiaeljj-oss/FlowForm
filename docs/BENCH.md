# BENCH — benchmark inti, UI web (Fase 2), dan simulasi partikel (Fase 6)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-28 13:13 UTC.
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
| botol | 64^3 | 0.461 | 62.7 | 10226 | 20452 | 199109.0 | 4.903 | ya |
| botol | 128^3 | 2.032 | 62.8 | 43272 | 86544 | 199813.8 | 2.960 | ya |
| braket | 48^3 | 0.148 | 63.2 | 3402 | 6812 | 28021.9 | 5.716 | ya |
| braket | 96^3 | 0.360 | 63.2 | 15004 | 30016 | 28559.4 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **16.61 dtk**
- Ukuran biner hasil (app): **331336 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  UI menampilkan indikator sibuk selama kompilasi/bangun ulang; lihat ADR 0001/0006.

## UI Fase 2 lewat cangkang HTTP (`/api/bangun`)

| Skenario | Waktu (dtk) | Keterangan |
|---|---:|---|
| Bangun botol 64^3 lewat `/api/bangun` (biner hangat di cache) | 0.475 | hanya mesh + metrik + tulis STL; tanpa kompilasi |
| Ubah `@param tinggi_badan` lalu bangun ulang botol 64^3 | 13.336 | termasuk kompilasi ulang desain (cache miss), tulis atomik @param, mesh, metrik; volume 200121.3 mm3 |

Ambang mode cepat UI: bila rebuild terakhir > 2 dtk, saat slider diseret UI memakai
resolusi 24^3 dan menampilkan indikator; melepas slider membangun resolusi penuh.
Di mesin pengembangan kompilasi ulang desain mendominasi (belasan detik); di CI
lebih cepat. Waktu aktual tiap run browser juga dicatat di artefak `ui-artefak`
(`hasil-ui.json`).

## Simulasi partikel UI (`web/sim-inti.js`, kode yang sama dengan peramban)

Mesh `examples/botol.alir` resolusi 64^3: 20452 segitiga, 10226 titik, 9690 sel grid spatial hash (bangun grid 10.01 ms, radius partikel 1.387 mm).

| Jumlah partikel | ms/langkah | Langkah/dtk | Pembaruan partikel/dtk | Tumbukan/langkah |
|---:|---:|---:|---:|---:|
| 200 | 0.120 | 8326.4 | 1665275 | 0.01 |
| 500 | 0.236 | 4245.0 | 2122520 | 0.07 |
| 900 | 0.331 | 3022.0 | 2719771 | 0.44 |
| 1200 | 0.360 | 2774.7 | 3329684 | 0.34 |

Catatan: benchmark CPU Node (`scripts/bench-partikel.mjs`) memanggil `langkahPartikel` dan
`buatTumbukan` dari `web/sim-inti.js` — modul yang sama yang diimpor `web/app.js` — tanpa render
WebGL. Angka ini mengukur fisika + tumbukan spatial hash, bukan FPS GPU/peramban. Seed acak
deterministik (tetap) agar hasil dapat dibandingkan antar run/mesin.

## Fase 9 — sebelum/sesudah `mesh-halus` (mesin pengembangan yang sama)

Sebelum: `main` 871af32 (ulir tabung tempel pitch 9,24 mm / kedalaman 3,3 mm,
pegangan radius 3,5 mm, tanpa sidecar normal web). Sesudah: ulir rusuk radial
halus (pitch 16,5 mm, kedalaman 6,6 mm, lebar 11 mm), pegangan radius 7 mm,
fillet dasar 6 mm, sidecar `mesh.nrm` + `/api/normal`.

| Contoh | Resolusi | Sebelum: waktu (dtk) | Sesudah: waktu (dtk) | Sebelum: segitiga | Sesudah: segitiga | Sebelum: volume (mm3) | Sesudah: volume (mm3) |
|---|---:|---:|---:|---:|---:|---:|---:|
| botol | 64^3 | 0.455 | 0.461 | 20092 | 20452 | 191471.8 | 199109.0 |
| botol | 128^3 | 1.876 | 2.032 | 84296 | 86544 | 192303.3 | 199813.8 |

- 64^3 hanya +1,3% (jauh di bawah batas 25%); 128^3 +8,3%.
- Konvergensi volume 64^3 vs 128^3: **0,35%** (ambang uji ≤ 2,5%).
- Kualitas objektif (`scripts/kualitas_mesh.py`, 64/96/128): komponen 1,
  genus 1, tepi tak-manifold 0, p95 sudut normal badan 5,99°/3,96°/2,82°
  (sebelumnya normal SDF tidak dipakai di web; OBJ lama tanpa `vn`).
- 32^3: 104.680,0 mm3, `W_DINDING_TIPIS` (saran 100), `W_FITUR_HALUS`
  (saran 66), `W_PEGANGAN_TIPIS` (saran 47).

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 5 mm offset normal di bahu S-curve, fillet dasar 6 mm,
  ulir rusuk helikal radial (pitch 16,5 mm, kedalaman 6,6 mm, lebar 11 mm),
  dan pegangan busur radius 7 mm. Konvergensi 64^3 vs 128^3 = 0,35%.
- Dinding/fitur di bawah batas resolusi memicu `W_DINDING_TIPIS` (<1 sel),
  `W_FITUR_HALUS` (kedalaman ulir <2 sel), atau `W_PEGANGAN_TIPIS`
  (diameter pegangan <3 sel); semuanya menyertakan `resolusi_saran`.
- Normal OBJ/GLB dan web berasal dari gradien SDF (beda hingga tengah);
  sidecar `mesh.nrm` + `/api/normal` dipakai web, fallback `computeVertexNormals`.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`). Hash berubah dari
  `main` karena geometri botol baru dan sidecar normal.
