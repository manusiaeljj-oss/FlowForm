# Kode galat dan kode keluar Flowform (Fase 1)

Semua keluaran perintah adalah satu baris JSON di stdout. Galat berbentuk:

```json
{"ok":false,"galat":{"kode":"E_...","pesan":"...","baris":0,"saran":"..."}}
```

`baris` saat ini selalu `0` untuk galat CLI/peluncur; diagnostik compiler Alir
(berkas:baris:kolom) dibawa utuh di `pesan` untuk `E_KOMPILASI`.

## Kode keluar proses

| Kode | Arti |
|---:|---|
| 0 | sukses |
| 2 | argumen CLI salah / perintah atau opsi tidak dikenal |
| 3 | galat desain: berkas tidak ada, gagal kompilasi Alir/C, bahan tidak dikenal |
| 4 | galat geometri/mesh: resolusi, batas, mesh kosong/terbuka/terlalu besar |
| 5 | gagal menulis berkas/direktori |
| 6 | `periksa`: JSON sukses tetapi `lulus:false` (mesh tidak memenuhi pemeriksaan, termasuk peringatan `W_DINDING_TIPIS`) |
| 70 | panic runtime Alir (overflow/bagi-nol/alokasi/indeks) — terstruktur, bukan crash |

## Kode galat stabil

| Kode | Asal | Arti | Saran |
|---|---|---|---|
| `E_ARGUMEN` | peluncur/biner | argumen wajib hilang atau nilai opsi bukan angka | lihat `flowform --help` |
| `E_PERINTAH` | peluncur/biner | perintah bukan `bangun|ukur|periksa|ekspor` | pakai salah satu perintah |
| `E_OPTION` | peluncur/biner | opsi tidak dikenal | `--resolusi --keluar --format --desain` |
| `E_DESAIN_TIDAK_ADA` | peluncur | berkas desain tidak ditemukan/direktori tak dapat diakses | periksa jalur |
| `E_JALUR` | peluncur | jalur desain memuat tanda kutip/baris baru | ganti nama jalur |
| `E_TOOLCHAIN` | peluncur | compiler Alir 3.7.1 atau `lib/ff_alir.alir` tidak ada | `make toolchain` |
| `E_KOMPILASI` | peluncur | `alir-v3 --emit-c` atau `cc` gagal | perbaiki desain; lihat `docs/ALIR-FEEDBACK.md` bila karena bug Alir |
| `E_INTERNAL` | peluncur | `sha256sum` tidak tersedia | pasang coreutils |
| `E_RESOLUSI` | peluncur/biner | resolusi di luar 8..160 | `--resolusi 48`..`160` |
| `E_FORMAT` | biner | format ekspor bukan `stl|stl-ascii|obj|glb` | pilih format yang didukung |
| `E_BENTUK` | biner | `ff_bentuk(root)` belum dipanggil atau root tidak valid | panggil `ff_bentuk` dengan simpul dari `ff_sdf_*` |
| `E_BAHAN` | biner | nama bahan tidak ada di tabel material | lihat skill `material` |
| `E_BATAS` | biner | kotak pembatas tidak valid/kosong | periksa `ff_batas(...)`/dimensi |
| `E_MESH_KOSONG` | biner | tidak ada permukaan pada isolevel 0 | periksa posisi/ukuran primitif |
| `E_MESH_BATAS` | biner | tabel hash mesh melebihi batas memori internal | turunkan resolusi/sederhanakan bentuk |
| `E_MESH_TERBUKA` | biner | setelah penutupan lubang mesh tetap tidak tertutup/manifold | perbesar batas, hindari bentuk yang menyentuh batas grid |
| `E_TULIS` | peluncur/biner | gagal membuat direktori atau menulis berkas | periksa `--keluar` dan izin |
| `E_MESH` | biner | cadangan galat mesh lain | lihat `pesan` |

Kode baru harus ditambahkan ke tabel ini dan diuji di `tests/e2e.sh` atau
`tests/unit.sh`.
