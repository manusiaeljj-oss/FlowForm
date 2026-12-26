# Umpan balik Alir — bug & kebutuhan bahasa

Catat setiap bug compiler/runtime/perpustakaan Alir yang ditemukan saat
membangun Flowform, beserta repro minimal dan status laporan ke repo Alir
(`https://github.com/manusiaeljj-oss/alir/issues`).

## Bug

### A1 — `state` array global yang tidak dipakai → C gagal dikompilasi (`-Werror=unused-variable`)

- Ditemukan: 2026-12-26, saat mencoba konstruksi array global.
- Alir: 3.7.1 (compiler `v3/compiler.alir`, `v3/alir run`).
- Reproduksi:

```alir
state buf: int[8];
cetak(1);
```

- Perintah: `alir run repro.alir` (CC=clang 21.1.8, `-std=c11 -O2 -Wall -Wextra -Werror`).
- Hasil: `alir: gagal mengompilasi C hasil generate` ... `error: unused variable 'alir_g1' [-Werror,-Wunused-variable]`.
- Dugaan: deklarasi global array yang tidak direferensikan tetap diemit
  sebagai variabel statis, tetapi tidak diberi `(void)`/`unused`; dengan
  `-Werror` build gagal. Variabel global skalar tampaknya tidak terkena.
- Dampak Flowform: dihindari dengan hanya mendeklarasikan array global yang
  benar-benar dipakai; tidak menghalangi Fase 1.
- Status laporan: **diperbaiki di repo Alir** — branch
  `fix/a1-unused-global-array`, commit `dd94372`, PR
  [#25](https://github.com/manusiaeljj-oss/alir/pull/25) **MERGED**
  (`7f56613`); `v3/src/cgen.flow` menandai global array dengan `ALIR_UNUSED`;
  tes regresi `v3/tests/programs/unused_global.alir`; CI Alir hijau.
  Fix ada di `main` Alir (belum masuk tarball rilis v3.7.1 yang dikunci
  Flowform; lihat catatan versi di bawah).

### A2 — panggilan fungsi lintas modul transitif gagal `E2006` (impor A→B→C)

- Ditemukan: 2026-12-26, saat memecah inti Flowform menjadi modul
  `ff_geom`, `ff_mc_tabel`, `ff_mesh`.
- Alir: 3.7.1, mode modul native.
- Reproduksi:

```alir
# a.alir
publik fungsi tambah(x: int) -> int { kembali x + 1; }
# b.alir
impor "a.alir" sebagai A;
publik fungsi f(x: int) -> int { kembali A.tambah(x) * 2; }
# c.alir
impor "b.alir" sebagai B;
cetak(B.f(3));
```

- Perintah: `alir-v3 --emit-c c.alir` (dan `alir run c.alir`).
- Hasil: `b.alir:3:10: error[E2006]: hanya nama fungsi yang dapat dipanggil`
  dengan saran `panggil fungsi dengan nama langsung, mis. f(x)`.
- Variasi: bila berkas akar juga mengimpor `a.alir` (dengan alias sama atau
  tanpa alias), program dikompilasi dan berjalan benar (`8`). Bila `b.alir`
  mengimpor tanpa alias dan akar hanya mengimpor `b.alir`, tetap gagal.
  Jadi panggilan ke fungsi modul impor hanya di-resolve jika modul tujuan
  juga diimpor langsung oleh berkas akar.
- Dampak Flowform: arsitektur multi-modul tidak bisa dipakai untuk pustaka
  berlapis. **Workaround:** `scripts/gabung-inti.sh` merakit semua bagian
  inti + `lib/json` menjadi satu modul `lib/ff_alir.alir`; desain dan driver
  mengimpor satu berkas itu. Ini juga menghilangkan kebutuhan root driver
  mengimpor semua modul dengan alias yang sama.
- Status laporan: **diperbaiki di repo Alir** — branch
  `fix/a2-transitive-import-call`, commit `ab0eeba`, PR
  [#26](https://github.com/manusiaeljj-oss/alir/pull/26) **MERGED**
  (`3b86d74`). Akar masalah: `cli_mod_collect` memakai state global alias
  impor setelah rekursi sehingga alias modul pemanggil tertimpa alias modul
  anak. Perbaikan menyimpan `alias`/`imp_end` lokal sebelum rekursi; tes
  `v3/tests/imports/transitif/` (alias dan tanpa alias) lulus; CI Alir hijau.
  Fix ada di `main` Alir; Flowform tetap memakai satu berkas gabungan sampai
  rilis Alir berikutnya dikunci.

## Catatan versi

`ALIR_VERSION=3.7.1` tetap dikunci ke rilis resmi (SHA-256 tarball
terverifikasi di `Makefile`); A1/A2 sudah di-merge ke `main` Alir tetapi
belum ada di aset rilis v3.7.1. Workaround Flowform (bukan memakai array
global tak terpakai; inti satu berkas) tetap dipertahankan sampai ada
keputusan menaikkan versi Alir (akan dicatat di ADR tersendiri).

### A3 — (slot) — belum ada

## Kebutuhan bahasa (berbasis data, kandidat 3.8)

| Kebutuhan | Pemicu nyata di Flowform | Workaround Fase 1 | Data pendukung |
|---|---|---|---|
| Daftar bertipe struct (`daftar_T` untuk struktur) | Antrean node graf/riwayat, tabel hash generik | `daftar_int`/`daftar_float` + array paralel | Belum ada pengukuran; graf node baru Fase 4 |
| Baca stdin per baris + flush | Server MCP stdio di Alir (tidak mungkin 3.7.1) | Cangkang C tipis (Fase 3) | [S] `v3/docs/spec.md` §6: `baca_stdin` sampai EOF |
| Soket/jaringan | Server HTTP lokal + MCP | Cangkang C tipis (Fase 2/3) | [S] §0 non-goals |
| Penjalan proses | Peluncur compile desain tanpa sh | `bin/flowform` POSIX sh + cangkang C Fase 2 | [S] ADR 0018: `jalankan` tidak ada |
| `daftar_float` dengan indeks cepat / reservasi kapasitas | Field grid dan buffer mesh di `daftar_float` | Array tetap global untuk field grid; `daftar_float` untuk mesh | Lihat `docs/BENCH.md` (waktu/memori) |
| `min`/`max` variadik / `clamp` float bawaan | SDF | helper library `ff_*` | — |
