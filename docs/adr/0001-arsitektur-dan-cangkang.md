# ADR 0001 — Arsitektur inti dan cangkang

- Status: diterima untuk Fase 0/1
- Tanggal: 2026-12-26
- Label bukti: **[S]** sumber (dokumen/spesifikasi), **[I]** inferensi, **[B]** bukti dari menjalankan perintah.

## Konteks

Flowform adalah aplikasi desain 3D parametrik ramah-AI dengan desain = kode
`.alir`, alur graf node ala Houdini, panel ala Obsidian, server MCP lokal,
mode Real Physics/Artistic, ekspor STL/GLB/OBJ, dan registry komunitas.

Batas nyata Alir 3.7.1 **[S: `v3/docs/spec.md`, `v3/README.md`]**:

- tidak ada GUI, soket/jaringan, penjalan proses, thread, SIMD, generics;
- tidak ada baca stdin interaktif per baris + flush (`baca_stdin` membaca
  sampai EOF, batas 8 MiB) **[S]**;
- ada `float` binary64, `teks`, array tetap, struct, enum, `daftar_int`,
  `daftar_float`, `perakit`, `baca_file`/`tulis_file`/`baca_stdin`,
  `ambil_env`/`ada_file`, bit operator, `f32_bit`, serta `impor` bermodul
  dengan `publik` **[S]**;
- tidak ada `jalankan` (diputuskan tidak ada di v3.7.x) **[S: ADR 0018]**.

## Keputusan

1. **Inti domain ditulis dalam Alir** (`lib/`, `src/`): model SDF, marching
   cubes, mesh, metrik, material, fisika, graf node, ekspor. Inti berjalan
   sebagai perintah batch yang mengeluarkan JSON satu baris.
2. **Cangkang UI akhir (Fase 2+)** adalah server HTTP lokal `127.0.0.1` di
   `shell/` (C tipis, tanpa logika domain) yang menyajikan `web/` statis dan
   memanggil biner hasil kompilasi desain lewat proses anak. Server MCP
   stdio juga di `shell/` (Fase 3). Alasan: Alir tidak punya soket, proses,
   atau stdin interaktif, sedangkan UI web + three.js lokal paling murah dan
   portabel — tetapi tidak ada logika domain di cangkang.
3. **Fase 0/1 belum punya cangkang C.** Pada Fase 1, `bin/flowform` adalah
   peluncur POSIX sh tipis yang hanya mengatur kompilasi: berkas desain
   adalah program Alir lengkap yang mengimpor `lib/ff_alir.alir` dan
   memanggil `ff_cli_main()` di akhir; peluncur memanggil compiler Alir
   (`--emit-c`) langsung pada berkas desain, mengompilasi C hasilnya dengan
   `$(CC)`, menyimpan biner di cache (kunci SHA-256 isi inti+desain+compiler),
   lalu menjalankan biner dengan argumen perintah. Tidak ada berkas driver
   perantara. Semua logika domain, parsing argumen perintah, JSON, dan kode
   galat ada di Alir. (Keputusan awal sempat memakai driver sementara yang
   mengimpor desain; ditinggalkan karena impor ganda modul inti lewat jalur
   relatif vs absolut memicu deklarasi ganda.)
   Peluncur ini adalah alat build sementara, bukan bagian arsitektur runtime
   final; cangkang C di Fase 2 akan memanggil biner yang sudah dikompilasi
   dan tidak perlu membuat driver baru bila desain sudah dipra-kompilasi.
4. **Desain adalah program Alir** yang mengimpor `lib/ff_alir.alir`,
   memanggil fungsi `ff_*`, dan mendaftarkan bentuk akar lewat
   `ff_bentuk(root)` serta bahan lewat `ff_bahan("NAMA")` **[S: ADR 0003]**.
5. **Determinisme dan satuan** mengikuti ADR 0002.
6. **Lisensi** mengikuti ADR 0004; **keamanan jalur** mengikuti ADR 0005.

## Alternatif yang ditolak

| Alternatif | Alasan ditolak |
|---|---|
| Tauri (Rust) | Biner besar, toolchain Rust berat, menambah dependensi di luar inti Alir; tidak perlu untuk Fase 1. |
| Electron | Boros RAM/ukuran, tidak sejalan dengan sasaran "biner kecil, RAM rendah"; lisensi MIT tetapi ekosistem besar. |
| SDL + Dear ImGui | UI harus digambar sendiri; tidak ada panel teks/kode ala Obsidian dan tidak ada DOM untuk merender UI web; menambah dependensi C. |
| Memperluas Alir 3.8 dengan soket/proses/baca-baris | Mungkin jangka panjang, tetapi mengubah compiler bahasa di luar cakupan Flowform dan menunda pengiriman; kebutuhan bahasa dicatat berbasis data di `docs/ALIR-FEEDBACK.md`. |
| Menafsirkan berkas desain dengan parser sendiri di shell/C | Duplikasi semantik Alir, melanggar prinsip "desain = program Alir yang dikompilasi"; rawan selisih perilaku. |
| Server MCP/HTTP ditulis di Alir | Tidak mungkin pada 3.7.1 (tidak ada soket/stdin per baris) **[S]**. |

## Konsekuensi

- Fase 1 bergantung pada compiler Alir untuk setiap desain yang dibangun;
  waktu kompilasi bukan bagian dari metrik waktu bangun mesh, tetapi
  dilaporkan terpisah di `docs/BENCH.md`.
- Peluncur `bin/flowform` wajib memvalidasi jalur berkas dan menangani
  kegagalan compiler menjadi JSON galat berkode; tidak boleh menjalankan
  perintah shell dari masukan desain.
- Cangkang C Fase 2 akan menggantikan peluncur sh untuk UI; peluncur sh tetap
  dipertahankan untuk pengembangan/CI.

> **Catatan jalur (2026-12-28):** folder `ui/` kini bernama `web/`, tes UI ada di `tests/web/`, dan `third_party/stb` pindah ke `native/third_party/stb`. Isi keputusan tidak berubah.
