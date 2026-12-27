# ADR 0004 — Kebijakan lisensi dependensi dan data

- Status: diterima
- Tanggal: 2026-12-26

## Keputusan

1. **Kode aplikasi Flowform: Apache-2.0** (`LICENSE`). Kontribusi masuk
   dengan lisensi yang sama.
2. **Dependensi vendor yang diizinkan**: MIT, Apache-2.0, BSD-2-Clause,
   BSD-3-Clause, CC0-1.0, ISC, dan domain publik (PublicDomain).
   (Playwright untuk uji browser adalah dependensi pengembangan Apache-2.0
   yang tidak dibundel; `scripts/audit-lisensi.sh` memeriksa dependensi
   vendor yang disertakan di repo.)
   **Dilarang** GPL/LGPL/AGPL pada biner bawaan.
3. **Dependensi yang disertakan pada Fase 1**:
   - `lib/json/json.alir` — disalin dari repositori Alir v3.7.1 (MIT,
     Copyright (c) 2026 manusiaeljj-oss); lisensi disertakan di
     `lib/json/LICENSE`. **[S]**
   - Tidak ada dependensi runtime lain di luar libc dan compiler Alir.
   - `web/vendor/three.module.min.js` — three.js r170 (MIT, Copyright
     2010-2024 Three.js Authors), disertakan lokal tanpa CDN; lisensi di
     `web/vendor/LICENSE-three.txt` (dengan baris SPDX). **[S]**
   - Playwright (Apache-2.0) hanya dependensi pengembangan untuk uji browser
     (`package.json`, `node_modules/` tidak di-commit dan tidak dibundel ke
     aplikasi).
4. **Data material** (`lib/unsur/material.alir`): setiap baris data memuat
   nama, kerapatan g/cm³, sumber (URL/rujukan), dan lisensi sumber. Yang
   dicatat adalah fakta numerik; teks sumber tidak disalin. Sumber wajib
   jelas lisensinya; lisensi data yang diizinkan adalah CC0-1.0, CC-BY-4.0,
   CC-BY-SA-4.0, atau domain publik (atribusi di berkas). Uji
   `tests/unit.sh` gagal bila ada sumber/lisensi kosong.
5. **Dataset unsur periodik** (Fase 5) mengikuti aturan yang sama:
   `data/unsur.json` berisi 118 unsur dari PubChem Periodic Table (NIH/NLM,
   `PublicDomain`) dengan metadata `sumber`, `sumber_nama`, `lisensi`,
   `lisensi_catatan`, dan `diambil`. `scripts/gen-ui-data.py` memeriksa nomor
   1..118 berurutan; `scripts/audit-lisensi.sh` memeriksa keberadaan,
   lisensi `PublicDomain`, sumber PubChem, dan jumlah 118 unsur. Data fakta
   unsur superberat dapat berisi nilai prediksi (dicatat di
   `lisensi_catatan`).
6. **Tabel marching cubes**: diekstrak oleh `scripts/gen_mc_tables.py`
   (Apache-2.0) dari `third_party/marching_cubes/marchingsource.cpp` karya
   Cory Bloyd, yang di kepala berkasnya menyatakan **"This code is public
   domain."** Sumber: `https://paulbourke.net/geometry/polygonise/marchingsource.cpp`
   (diunduh 2026-12-26). Berkas lisensi vendor: `third_party/marching_cubes/LICENSE`.
   Skrip memverifikasi 256 kasus dan menurunkan edgeTable dari triTable.
   (Catatan revisi: rencana awal membangkitkan tabel dari 15 kasus dasar
   sendiri; sumber domain publik yang jelas membuat tabel klasik dapat
   dipakai tanpa risiko topologi buatan.)
7. **Audit otomatis**: `scripts/audit-lisensi.sh` dijalankan di CI
   (`make audit-lisensi`).

## Catatan

- Alir 3.7.1 sendiri berlisensi MIT dan diunduh sebagai toolchain build
  terpisah (tidak di-vendor ke repo ini) dengan SHA-256 terverifikasi.
- Skill di `skills/core/` berlisensi CC0-1.0 (lihat `skills/core/LICENSE`).

## Catatan 2026-12-27

- `ui/` menjadi `web/`; `third_party/stb/` pindah ke `native/third_party/stb/`.
- Font Inter dan JetBrains Mono (SIL OFL-1.1) disertakan lokal di
  `web/vendor/fonts/` dan `native/assets/fonts/`. OFL hanya berlaku untuk
  berkas font; `scripts/audit-lisensi.sh` memeriksa berkas `OFL-*.txt` di kedua
  folder dan tetap menolak GPL/LGPL/AGPL.
