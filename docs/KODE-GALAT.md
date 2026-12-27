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

## Kode galat API cangkang HTTP (Fase 2)

Bentuk JSON sama: `{"ok":false,"galat":{"kode","pesan","baris","saran"}}`.
Status HTTP: `400` argumen/JSON/nilai/rentang/format, `403` jalur terlarang,
`404` desain/endpoint/param tidak ada, `405` metode salah, `413` body > 64 KiB
atau berkas > 1 MiB, `500` galat internal/tulis. Respons sukses dari
`/api/ukur`, `/api/bangun`, `/api/ekspor` adalah JSON inti apa adanya
(HTTP 200; `ok` di dalam JSON menentukan sukses domain).

| Kode | Arti | Saran |
|---|---|---|
| `E_ARGUMEN` | parameter `desain`/`resolusi` hilang/salah | contoh: `?desain=examples/braket.alir`, resolusi 8..160 |
| `E_JALUR` | jalur desain/UI di luar proyek, absolut, `..`, tautan simbolik keluar, atau bukan `.alir` | pakai jalur relatif di dalam proyek |
| `E_DESAIN_TIDAK_ADA` | berkas desain tidak ditemukan | periksa pohon kode |
| `E_PARAM_TIDAK_ADA` | nama `@param` tidak ada di berkas | periksa anotasi `@param` |
| `E_NILAI_TIDAK_VALID` | nilai bukan angka/literal sesuai jenis (`float` butuh titik/eksponen; `int` bulat) | kirim angka JSON yang wajar |
| `E_RENTANG_PARAM` | nilai di luar `min`/`maks` anotasi `@param` | pakai nilai dalam rentang |
| `E_JSON` | body bukan objek JSON valid atau field salah tipe | kirim `Content-Type: application/json` |
| `E_BODY_BESAR` | body JSON > 64 KiB | perkecil body |
| `E_BERKAS_BESAR` | berkas desain > 1 MiB | perkecil berkas desain |
| `E_HTTP` | header/URL tidak valid | kirim HTTP/1.1 standar |
| `E_TIDAK_DITEMUKAN` | endpoint/berkas UI/mesh/ekspor tidak ditemukan | cek jalur atau jalankan bangun/ekspor dulu |
| `E_METODE` | metode tidak didukung | gunakan GET/POST sesuai tabel README |
| `E_RESOLUSI` | resolusi di luar 8..160 | pakai 8..160 |
| `E_FORMAT` | format ekspor/unduhan tidak dikenal | `stl`, `stl-ascii`, `obj`, `glb` |
| `E_TULIS` / `E_INTERNAL` | gagal menulis/menjalankan CLI inti | periksa izin dan log server |

Galat domain dari inti (mis. `E_KOMPILASI`, `E_MESH_TERBUKA`) diteruskan apa
adanya. Uji: `tests/web/api.py`.
