# BENCH — benchmark inti, UI web (Fase 2), dan simulasi partikel (Fase 6)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-28 05:00 UTC.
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
| botol | 64^3 | 0.455 | 69.5 | 10046 | 20092 | 191471.8 | 3.334 | ya |
| botol | 128^3 | 1.876 | 68.8 | 42148 | 84296 | 192303.3 | 4.528 | ya |
| braket | 48^3 | 0.183 | 69.4 | 3402 | 6812 | 28021.9 | 5.716 | ya |
| braket | 96^3 | 0.435 | 68.9 | 15004 | 30016 | 28559.4 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **14.81 dtk**
- Ukuran biner hasil (app): **323448 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  UI menampilkan indikator sibuk selama kompilasi/bangun ulang; lihat ADR 0001/0006.

## UI Fase 2 lewat cangkang HTTP (`/api/bangun`)

| Skenario | Waktu (dtk) | Keterangan |
|---|---:|---|
| Bangun botol 64^3 lewat `/api/bangun` (biner hangat di cache) | 0.471 | hanya mesh + metrik + tulis STL; tanpa kompilasi |
| Ubah `@param tinggi_badan` lalu bangun ulang botol 64^3 | 14.718 | termasuk kompilasi ulang desain (cache miss), tulis atomik @param, mesh, metrik; volume 192428.2 mm3 |

Ambang mode cepat UI: bila rebuild terakhir > 2 dtk, saat slider diseret UI memakai
resolusi 24^3 dan menampilkan indikator; melepas slider membangun resolusi penuh.
Di mesin pengembangan kompilasi ulang desain mendominasi (belasan detik); di CI
lebih cepat. Waktu aktual tiap run browser juga dicatat di artefak `ui-artefak`
(`hasil-ui.json`).

## Simulasi partikel UI (`web/sim-inti.js`, kode yang sama dengan peramban)

Mesh `examples/botol.alir` resolusi 64^3: 20092 segitiga, 10046 titik, 9690 sel grid spatial hash (bangun grid 8.07 ms, radius partikel 1.387 mm).

| Jumlah partikel | ms/langkah | Langkah/dtk | Pembaruan partikel/dtk | Tumbukan/langkah |
|---:|---:|---:|---:|---:|
| 200 | 0.137 | 7300.0 | 1460007 | 0.01 |
| 500 | 0.299 | 3343.6 | 1671789 | 0.17 |
| 900 | 0.411 | 2434.2 | 2190780 | 0.23 |
| 1200 | 0.458 | 2185.1 | 2622070 | 0.11 |

Catatan: benchmark CPU Node (`scripts/bench-partikel.mjs`) memanggil `langkahPartikel` dan
`buatTumbukan` dari `web/sim-inti.js` — modul yang sama yang diimpor `web/app.js` — tanpa render
WebGL. Angka ini mengukur fisika + tumbukan spatial hash, bukan FPS GPU/peramban. Seed acak
deterministik (tetap) agar hasil dapat dibandingkan antar run/mesin.

## Fase 8 — sebelum/sesudah kualitas mesh (mesin pengembangan yang sama)

Sebelum: `main` 70a7eba (silinder+kerucut, ulir dua cincin torus, pegangan cincin
torus, tanpa array normal gradien). Sesudah: `mesh-kualitas` (profil putar
`revolve_profil` dengan bahu S-curve dan offset dinding normal, `ulir` helikal
bert taper ujung, pegangan busur parsial `busur`, normal gradien SDF).
Kompilasi desain di-cache, tidak dihitung.

| Contoh | Resolusi | Sebelum: waktu (dtk) | Sesudah: waktu (dtk) | Sebelum: segitiga | Sesudah: segitiga | Sebelum: volume (mm3) | Sesudah: volume (mm3) |
|---|---:|---:|---:|---:|---:|---:|---:|
| botol | 64^3 | 0.551 | 0.455 | 21184 | 20092 | 200773.4 | 191471.8 |
| botol | 128^3 | 3.043 | 1.876 | 89356 | 84296 | 201609.4 | 192303.3 |

- Waktu 64^3 turun ~17% (bukan memburuk > 25%); 128^3 turun ~38%.
- Jumlah segitiga 64^3 turun ~5%; volume berubah karena bentuk geometri baru
  (bahu S-curve dengan offset dinding normal, ulir helikal, pegangan busur),
  bukan sekadar resolusi.
- Konvergensi volume 64^3 vs 128^3: **0,43%** (sebelum 0,41%; ambang uji ≤ 2,5%).
- 32^3 belum konvergen (81.750,8 mm3, ~43% dari 128^3) dan memicu
  `W_DINDING_TIPIS` dengan `resolusi_saran=103`, karena fitur/dinding lebih
  tipis dari sel grid 6,74 mm.
- Optimasi: evaluasi SDF di luar kotak pembatas akar dilewati (nilai jarak
  positif), data simpul/profil disimpan di array tetap, dan `gabung`/`kurang`
  memangkas anak yang kotak pembatasnya lebih jauh.

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 5 mm yang di-offset tegak lurus di bahu S-curve, ulir
  helikal (`pitch` 9,24 mm, kedalaman 3,3 mm, diameter pita 4,84 mm, ujung
  taper), dan pegangan busur parsial; konvergen antara 64^3 dan 128^3
  (selisih volume 0,43%). Dinding/fitur < 1 sel grid memicu `W_DINDING_TIPIS`.
- Normal OBJ/GLB dihitung dari gradien SDF (beda hingga tengah) di setiap
  titik mesh, bukan normal per-segitiga; STL tetap memuat normal facet.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`). Hash berubah dari
  `main` karena isi OBJ/GLB kini memuat normal gradien dan geometri botol baru.