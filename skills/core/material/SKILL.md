---
name: material
description: Memilih bahan Flowform yang bersumber dan berlisensi jelas, menghitung massa dari kerapatan g/cm3, dan menambah baris material baru dengan kolom sumber/lisensi yang lolos audit.
---

# material — bahan dan massa Flowform

## Daftar bahan Fase 1

Berkas: `lib/unsur/material.alir` (juga digabung ke `lib/ff_alir.alir`).
Setiap baris: `{"nama", kerapatan_g_cm3, "sumber", "lisensi"}`.

| Nama | Kerapatan (g/cm³) | Sumber (CC-BY-SA-4.0) |
|---|---:|---|
| PET | 1.38 | Wikipedia Polyethylene terephthalate |
| ABS | 1.04 | Wikipedia Acrylonitrile butadiene styrene |
| PLA | 1.24 | Wikipedia Polylactic acid |
| PETG | 1.27 | Wikipedia Polyethylene terephthalate#PETG |
| aluminium | 2.70 | Wikipedia Aluminium |
| baja | 7.85 | Wikipedia Steel |
| titanium | 4.506 | Wikipedia Titanium |
| air | 0.9982 | Wikipedia Water (data page) |
| kaca | 2.50 | Wikipedia Glass |

## Cara memakai di desain

```alir
ff_bahan("aluminium");   # nama peka huruf kecil/besar
```

Massa dihitung inti:

```text
massa_g = volume_mm3 / 1000.0 * kerapatan_g_cm3
```

Contoh: braket aluminium bervolume 26.000 mm³ → 26 cm³ × 2.70 = 70.2 g.

## Menambah bahan baru

1. Tambah baris di `lib/unsur/material.alir` **dan** perbarui jumlah di
   `ff_material_jumlah()`.
2. Isi sumber berupa URL/rujukan yang lisensinya jelas (CC0, CC-BY, CC-BY-SA,
   domain publik) dan tulis lisensinya di kolom keempat. Jangan menyalin teks
   sumber; catat hanya fakta numerik.
3. Jalankan `sh scripts/gabung-inti.sh` (merakit ulang `lib/ff_alir.alir`).
4. Jalankan `make audit-lisensi test-unit`. Uji gagal bila sumber/lisensi
   kosong atau baris kurang kolom.

## Batas Fase 1

- Dataset unsur periodik belum ada (Fase 5, dengan aturan sumber/lisensi
  per angka dan tes konsistensi).
- Mode Real Physics/Artistic belum ada; kerapatan hanya dari tabel ini.
