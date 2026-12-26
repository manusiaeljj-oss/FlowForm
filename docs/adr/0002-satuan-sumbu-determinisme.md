# ADR 0002 — Satuan, sumbu, dan determinisme

- Status: diterima
- Tanggal: 2026-12-26

## Keputusan

1. **Satuan kanonik: milimeter (mm), `float` binary64** di seluruh inti
   (SDF, grid, mesh internal, metrik, STL, OBJ) **[S]**. Tidak ada konversi
   implisit; nama field/keluaran JSON memuat `_mm`, `_mm3`, `_g`, `_mm2`.
2. **Kerapatan material** dalam g/cm³ **[S]**; konversi massa:
   `massa_g = volume_mm3 / 1000.0 * kerapatan_g_cm3`.
3. **Sistem koordinat kanonik: tangan kanan, Z ke atas** (X kanan, Y masuk
   layar/depan, Z atas), sudut rotasi derajat berlawanan arah jarum jam di
   sekitar sumbu positif **[I]**.
4. **STL**: koordinat mm apa adanya, normal satuan dari perkalian silang
   (tangan kanan, segitiga berlawanan arah jarum jam saat dilihat dari luar).
   STL biner memakai float32 little-endian (`f32_bit`), header 80 byte.
5. **OBJ**: koordinat mm, sumbu sama dengan kanonik, `v` dan `vn` serta `f`
   berindeks 1; tidak ada `mtllib`.
6. **GLB/glTF 2.0**: satuan **meter** (dikalikan `0.001`) dan sumbu **Y ke
   atas** mengikuti spesifikasi glTF 2.0 **[S: glTF 2.0 §3.4, §4.4]**:
   `gltf_x = x_mm * 0.001`, `gltf_y = z_mm * 0.001`,
   `gltf_z = -y_mm * 0.001`. Segitiga tetap berlawanan arah jarum jam.
7. **Determinisme**: masukan yang sama harus menghasilkan STL biner yang
   identik byte-per-byte pada GCC dan Clang (target C11, glibc; musl
   opsional). Tidak ada iterasi atas hash map yang memengaruhi urutan
   keluaran; urutan segitiga mengikuti urutan sel grid `(i,j,k)` yang tetap;
   semua perhitungan float memakai operasi binary64 eksplisit tanpa
   `-ffast-math`/FMA. Fungsi trigonometri memakai `sin`/`cos` Alir 3.6+;
   perbedaan antar-platform dicatat, bukan disembunyikan.
8. **Tabel marching cubes** diekstrak oleh skrip milik repo
   (`scripts/gen_mc_tables.py`) dari `marchingsource.cpp` karya Cory Bloyd
   yang menyatakan "This code is public domain" dan di-vendor di
   `third_party/marching_cubes/` dengan berkas lisensi (lihat ADR 0004).
   Skrip membangkitkan ulang `lib/src/40_mc_tabel.alir` dan memverifikasi
   256 kasus (bentuk tabel, rentang edge, edgeTable turunan). Lubang pada
   sisi kubus ambigu ditutup oleh `ff_mesh_tutup_lubang` agar mesh tertutup.

## Bukti determinisme

- `scripts/hash-contoh.sh` mencetak SHA-256 keluaran STL, OBJ, GLB contoh
  baku. CI membandingkan artefak hash job GCC dan Clang.
- `docs/BENCH.md` mencatat perintah dan mesin pengukuran.

## Catatan float

- Nilai `0.0` dan `-0.0` dapat muncul; format JSON memakai `float_cetak_tetap`
  dengan jumlah digit tetap, dan `-0.000000` dinormalkan menjadi `0.000000`
  di helper JSON Flowform.
- Input yang menghasilkan NaN/Inf ditolak di lapisan domain (pemeriksaan
  rentang eksplisit) sebelum sampai ke aritmetika terperiksa Alir; Alir
  sendiri mem-panic pada overflow/bagi nol di luar `unchecked`.
