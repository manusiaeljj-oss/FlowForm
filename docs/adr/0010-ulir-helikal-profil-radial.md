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

1. **Profil ulir (opsi c — profil lebih toleran):** `ff_sdf_ulir` menjadi
   rusuk helikal radial halus `R(theta,z) = r + kedalaman * taper(z) *
   bump(fase heliks)` dengan bump kosinus dan taper smoothstep di ujung.
   Tidak ada tabung tempel/crease; gradien SDF tetap normal permukaan yang
   benar (dibagi panjangnya saat normal dihitung). Parameter botol disetel
   `pitch = 7.5 × tebal_ulir` (16.5 mm), `kedalaman = 3.0 × tebal_ulir`
   (6.6 mm), `tebal = 5.0 × tebal_ulir` (11.0 mm). Pada 64^3: pitch 5.18 voxel,
   kedalaman **2.07 voxel**, lebar 3.45 voxel; pada 96^3: 7.92 / 3.17 / 5.28;
   pada 128^3: 10.66 / 4.26 / 7.10.
2. **Peringatan resolusi (opsi b):** `periksa`/`ukur` memindai simpul graf SDF:
   - `W_FITUR_HALUS` bila kedalaman ulir < 2 sel grid (`resolusi_saran` =
     `ceil(res * 2h / kedalaman)`);
   - `W_PEGANGAN_TIPIS` bila diameter busur/pegangan < 3 sel grid
     (`resolusi_saran` = `ceil(res * 3h / diameter)`).
   `lulus` menjadi false bila peringatan ini muncul. Default botol 64/96/128
   tidak memicunya; nilai parameter kecil (mis. `tebal_pegangan=3` atau
   `tebal_ulir=1`) memicunya.
3. **Pegangan:** radius tabung = `tebal_pegangan` (diameter 14 mm = 4.39 voxel
   di 64^3), sehingga memenuhi syarat ≥ 3 voxel pada default.
4. **Dasar botol:** profil luar memakai fillet radius 6 mm; profil dalam
   di-offset dengan busur radius `rf - tebal` bila `rf > tebal` sehingga
   ketebalan dinding tetap 5 mm dan tepi dasar tidak bergerigi.
5. **Normal SDF untuk web:** `bangun` menulis sampingan `mesh.nrm` (header
   `FFNRM1\0\0`, uint32 jumlah segitiga, 9 float32 per segitiga dalam urutan
   STL); server menyajikan `/api/normal`; web memakai atribut normal itu
   (fallback `computeVertexNormals` bila sidecar tidak ada).

## Konsekuensi

- Hash STL/OBJ/GLB berubah karena geometri botol baru dan sidecar normal;
  determinisme GCC == Clang tetap diuji CI.
- `docs/BENCH.md`, `docs/TOLERANSI.md`, `docs/KETEBALAN.md`, `docs/KELUARAN.md`
  diperbarui dengan angka baru.
- Tidak ada dependensi baru; renderer tetap tanpa browser.
