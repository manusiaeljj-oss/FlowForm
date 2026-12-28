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
Status HTTP: `400` argumen/JSON/nilai/rentang/format, `403` jalur terlarang /
keamanan server lokal (Host/Origin/token), `404` desain/endpoint/param tidak
ada, `405` metode salah, `413` body > 64 KiB (atau `/api/bahan` > 4 KiB) atau
berkas > 1 MiB, `415` Content-Type bukan `application/json`, `500` galat
internal/tulis. Semua non-GET/HEAD wajib header `X-Flowform-Token` (token sesi
disuntikkan ke `index.html`). Respons sukses dari `/api/ukur`, `/api/bangun`,
`/api/ekspor` adalah JSON inti apa adanya (HTTP 200; `ok` di dalam JSON
menentukan sukses domain).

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
| `E_HOST` | header `Host` bukan `127.0.0.1:<port>` / `localhost:<port>` (DNS rebinding) | buka lewat URL yang dicetak server |
| `E_ORIGIN` | header `Origin` pada non-GET/HEAD tidak sama dengan origin server | kirim hanya dari origin server lokal ini |
| `E_CONTENT_TYPE` | POST/PUT tidak memakai `Content-Type: application/json` | kirim `Content-Type: application/json` |
| `E_TOKEN` | token sesi `X-Flowform-Token` hilang/salah | muat ulang halaman dari server lokal (token berubah saat server restart) |
| `E_TULIS` / `E_INTERNAL` | gagal menulis/menjalankan CLI inti | periksa izin dan log server |

Galat domain dari inti (mis. `E_KOMPILASI`, `E_MESH_TERBUKA`) diteruskan apa
adanya. Uji: `tests/web/api.py`.

## Kode galat MCP & agen (Fase 3)

Bentuk JSON sama (`{"ok":false,"galat":{"kode","pesan","baris","saran"}}`).
Galat domain inti diteruskan apa adanya; galat server memakai kode berikut:

| Kode | Arti | Saran |
|---|---|---|
| `E_JALUR` | jalur relatif tidak sah/keluar proyek setelah `realpath` (termasuk symlink/rusak) | pakai jalur relatif ASCII tanpa `..`/komponen berawalan titik |
| `E_EKSTENSI` | ekstensi bukan `.alir/.md/.json/.ffgraph.json/.txt` | pakai ekstensi teks yang diizinkan |
| `E_TULIS_DILARANG` | menulis ke `lib/`, `src/`, `shell/`, `skills/`, `.github/`, `build/`, `.flowform/`, atau berkas akar terlarang | tulis hanya di `examples/` atau folder proyek pengguna |
| `E_BERKAS_TIDAK_ADA` | berkas tidak ditemukan | periksa nama berkas |
| `E_BERKAS_BESAR` | berkas > batas baca/tulis/riwayat | perkecil berkas |
| `E_BUKAN_TEKS` | byte NUL/UTF-8 tidak valid | gunakan berkas teks UTF-8 |
| `modul_tidak_murni` | `.alir` memuat `ekstern`/`unchecked`/`baca_file`/`tulis_file`/`baca_stdin`/`ambil_env`/`ada_file` | hapus token terlarang; penyaring teks, bukan sandbox (`docs/KEAMANAN.md`) |
| `hash_tidak_cocok` | `hash_diharapkan` tidak sama dengan isi berkas saat ini | baca ulang (`baca_berkas`) lalu ulangi dengan hash terbaru |
| `sibuk` | pembangunan lain sedang berjalan di proyek | tunggu lalu coba lagi |
| `waktu_habis` | proses anak melewati batas (bangun 60 dtk, lainnya 10 dtk) | perkecil loop/resolusi atau sederhanakan desain |
| `keluaran_besar` | keluaran CLI > 1 MiB; proses dihentikan | turunkan resolusi/sederhanakan keluaran |
| `E_KONFLIK` | (HTTP `/api/param`, `/api/agen/urungkan`) hash tidak cocok karena berkas berubah di luar UI | muat ulang berkas sebelum menyimpan/mengurungkan |
| `E_KONFIG` | konfigurasi agen bukan JSON/JSONC valid atau bentuk salah | perbaiki/cadangkan konfigurasi agen |
| `E_KONFIRMASI` / `E_DIBATALKAN` | `agen pasang` butuh konfirmasi (`--ya`) atau dibatalkan | jalankan dengan `--ya` setelah memeriksa `--dry-run` |
| `E_INSTALASI` | `skills/install.sh` gagal | periksa izin proyek |
| `E_TIDAK_ADA` | skill/referensi tidak ditemukan | lihat `daftar_skill` |

Kode JSON-RPC 2.0: `-32700` parse error, `-32600` invalid request/batch,
`-32601` method not found, `-32602` invalid params (termasuk argumen perangkat
yang melanggar skema/`additionalProperties:false`), `-32603` internal error,
`-32002` server belum diinisialisasi.
