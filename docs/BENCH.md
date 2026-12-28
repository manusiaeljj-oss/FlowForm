# BENCH — benchmark inti, UI web (Fase 2), dan simulasi partikel (Fase 6)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-27 10:32 UTC.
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
| botol | 64^3 | 0.536 | 68.6 | 10570 | 21184 | 200773.4 | 4.021 | ya |
| botol | 128^3 | 2.964 | 69.0 | 44666 | 89356 | 201609.4 | 4.196 | ya |
| braket | 48^3 | 0.236 | 69.4 | 3402 | 6812 | 28021.9 | 5.716 | ya |
| braket | 96^3 | 0.830 | 69.2 | 15004 | 30016 | 28559.4 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **15.95 dtk**
- Ukuran biner hasil (app): **296880 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  UI menampilkan indikator sibuk selama kompilasi/bangun ulang; lihat ADR 0001/0006.

## UI Fase 2 lewat cangkang HTTP (`/api/bangun`)

| Skenario | Waktu (dtk) | Keterangan |
|---|---:|---|
| Bangun botol 64^3 lewat `/api/bangun` (biner hangat di cache) | 0.559 | hanya mesh + metrik + tulis STL; tanpa kompilasi |
| Ubah `@param tinggi_badan` lalu bangun ulang botol 64^3 | 16.689 | termasuk kompilasi ulang desain (cache miss), tulis atomik @param, mesh, metrik; volume 201668.1 mm3 |

Ambang mode cepat UI: bila rebuild terakhir > 2 dtk, saat slider diseret UI memakai
resolusi 24^3 dan menampilkan indikator; melepas slider membangun resolusi penuh.
Di mesin pengembangan kompilasi ulang desain mendominasi (belasan detik); di CI
lebih cepat. Waktu aktual tiap run browser juga dicatat di artefak `ui-artefak`
(`hasil-ui.json`).

## Simulasi partikel UI (`web/sim-inti.js`, kode yang sama dengan peramban)

Mesh `examples/botol.alir` resolusi 64^3: 21184 segitiga, 10570 titik, 11220 sel grid spatial hash (bangun grid 6.52 ms, radius partikel 1.387 mm).

| Jumlah partikel | ms/langkah | Langkah/dtk | Pembaruan partikel/dtk | Tumbukan/langkah |
|---:|---:|---:|---:|---:|
| 200 | 0.150 | 6671.4 | 1334271 | 0.01 |
| 500 | 0.287 | 3485.8 | 1742919 | 0.12 |
| 900 | 0.443 | 2257.5 | 2031740 | 0.17 |
| 1200 | 0.492 | 2034.4 | 2441247 | 0.08 |

Catatan: benchmark CPU Node (`scripts/bench-partikel.mjs`) memanggil `langkahPartikel` dan
`buatTumbukan` dari `web/sim-inti.js` — modul yang sama yang diimpor `web/app.js` — tanpa render
WebGL. Angka ini mengukur fisika + tumbukan spatial hash, bukan FPS GPU/peramban. Seed acak
deterministik (tetap) agar hasil dapat dibandingkan antar run/mesin.

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 5 mm + ulir 2.2 mm agar konvergen antara 64^3 dan 128^3
  (selisih volume 0,41%); dinding/fitur < 1 sel grid memicu `W_DINDING_TIPIS`.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`).

