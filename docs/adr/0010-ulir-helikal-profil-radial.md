# ADR 0010 — Ulir helikal profil radial & peringatan fitur di bawah resolusi

- Status: diterima untuk Fase 9 (`mesh-halus`)
- Tanggal: 2026-12-28

## Konteks

Pada `main` 871af32, ulir botol dimodelkan sebagai tabung helikal yang
ditumpuk ke leher (`ff_sdf_ulir` lama). Pengukuran sebelum perubahan
(`examples/botol.alir`, `tebal_ulir=2.2`, pitch `9.24 mm`, kedalaman `3.3 mm`,
diameter pita `4.84 mm`):

| Resolusi | `h` (mm) | pitch / h | kedalaman / h | diameter / h |
|---|---:|---:|---:|---:|
| 64^3 | 3.1869 | 2.90 | **1.04** | 1.52 |
| 96^3 | 2.0844 | 4.43 | **1.58** | 2.32 |
| 128^3 | 1.5483 | 5.97 | 2.13 | 3.13 |

Kedalaman ulir < 2 voxel pada 64^3 dan 96^3 adalah masalah resolusi, bukan
bug matematis; tabung tempel juga menghasilkan crease tajam di leher dan
pengukuran ketebalan lokal yang tidak stabil. Pegangan memakai radius
`tebal_pegangan/2` (diameter 7 mm = 2.2 voxel di 64^3), di bawah syarat 3 voxel.

## Keputusan

1. **Profil ulir (opsi c + b — lebih toleran dan berlabel resolusi):**
   `ff_sdf_ulir` menjadi rusuk helikal radial halus `R(theta,z) = r +
   kedalaman * taper(z) * bump(fase heliks)` dengan bump kosinus, taper
   smoothstep di ujung, dan nilai SDF dinormalisasi panjang gradiennya agar
   mendekati jarak sejati. Parameter botol: `pitch = 5.0 × tebal_ulir`
   (11,0 mm), `kedalaman = 2.0 × tebal_ulir` (4,4 mm), `tebal = 3.5 ×
   tebal_ulir` (7,7 mm), cap taper 0,25 × pitch. Rasio: 64^3 pitch 3,45 /
   kedalaman **1,38** / lebar 2,42 voxel; 96^3 5,28 / **2,11** / 3,69; 128^3
   7,10 / 2,84 / 4,97. Pada 64^3 fitur ulir di bawah 2 voxel →
   `W_FITUR_HALUS` (`resolusi_saran=93`) dan UI melabelinya "Pratinjau kasar";
   96^3 & 128^3 bebas peringatan dan tampil sebagai ulir helikal bersih.
2. **Peringatan resolusi (opsi b):** `periksa`/`ukur` memindai simpul graf SDF:
   - `W_FITUR_HALUS` bila kedalaman ulir < 2 sel grid (`resolusi_saran` =
     `ceil(res * 2h / kedalaman)`);
   - `W_PEGANGAN_TIPIS` bila diameter busur/pegangan < 3 sel grid
     (`resolusi_saran` = `ceil(res * 3h / diameter)`).
   `lulus` menjadi false bila peringatan ini muncul. Untuk render akhir, UI
   (`aksiEkspor`) otomatis memakai `resolusi_saran` bila lebih tinggi dari
   pilihan; pratinjau 64^3 tetap mode cepat.
3. **Pegangan:** radius tabung = `tebal_pegangan` (diameter 14 mm = 4,39 voxel
   di 64^3), sehingga memenuhi syarat ≥ 3 voxel pada default.
4. **Dasar botol:** profil luar memakai fillet radius 6 mm; profil dalam
   di-offset dengan busur radius `rf - tebal` bila `rf > tebal` sehingga
   ketebalan dinding tetap 5 mm dan tepi dasar tidak bergerigi.
5. **Normal SDF untuk web:** `bangun` menulis sampingan `mesh.nrm` (header
   `FFNRM1\0\0`, uint32 jumlah segitiga, 9 float32 per segitiga dalam urutan
   STL); server menyajikan `/api/normal`; web memakai atribut normal itu
   (fallback `computeVertexNormals` bila sidecar tidak ada).
6. **Koreksi pruning bbox:** pemangkasan anak pada `gabung`/`gabung_halus`
   hanya berlaku bila titik **di luar** kotak pembatas anak kedua (`r > 0`);
   sebelumnya titik di dalam bbox dengan SDF negatif salah dipangkas sehingga
   gradien/normal di dalam solid tidak kontinu.

## Konsekuensi

- Hash STL/OBJ/GLB berubah karena geometri botol baru dan sidecar normal;
  determinisme GCC == Clang tetap diuji CI.
- `docs/BENCH.md`, `docs/TOLERANSI.md`, `docs/KETEBALAN.md`, `docs/KELUARAN.md`
  diperbarui dengan angka baru.
- Tidak ada dependensi baru; renderer tetap tanpa browser.
