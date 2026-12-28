# ADR 0005 — Model keamanan dan batas jalur

- Status: diterima; keputusan 1–3 sudah diimplementasikan (Fase 2–7)
- Tanggal: 2026-12-26 (diperbarui 2026-12-27)

## Konteks dan ancaman

Modul komunitas (Fase 7) adalah **kode `.alir` yang dieksekusi**. Alir
memiliki `ekstern` (memanggil fungsi C/libc), `unchecked`, serta
`baca_file`/`tulis_file`/`ambil_env` **[S: `v3/docs/spec.md` §6–7]**.
Tanpa pembatas, modul jahat dapat membaca berkas pribadi atau menulis di
mana saja. Selain itu desain adalah program Alir yang dikompilasi: desain
adalah kode tepercaya milik pengguna, tetapi agen/UI tidak boleh
menjalankan perintah bebas atau menulis di luar folder proyek.

## Keputusan

1. **Batas jalur (Fase 2+):** server MCP dan UI hanya boleh membaca/menulis
   di dalam folder proyek. Setiap jalur masukan:
   - ditolak bila absolut atau memuat komponen `..`;
   - di-resolve terhadap akar proyek, lalu diverifikasi dengan
     kanonikalisasi (menolak tautan simbolik yang keluar dari akar);
   - dibatasi ukuran (baca berkas desain ≤ 1 MiB; tulis ≤ 4 MiB) dan waktu
     panggilan.
2. **Perangkat MCP terdaftar saja (Fase 3):** `daftar_proyek`, `baca_berkas`,
   `tulis_berkas`, `bangun`, `ukur`, `periksa`, `ekspor`, `daftar_skill`.
   Tidak ada perangkat yang menjalankan perintah shell bebas.
3. **Registry modul "murni" (Fase 7):** penyaring statis menolak
   `ekstern`, `unchecked`, dan builtin berkas/lingkungan (`baca_file`,
   `tulis_file`, `baca_stdin`, `ambil_env`, `ada_file`) di modul komunitas.
   Penyaring tekstual **bukan sandbox sungguhan** (bisa dikelabui oleh
   makro/trik leksikal atau celah compiler); keterbatasan ini wajib
   ditulis jujur di `docs/KEAMANAN.md`. Sandbox OS (proses terbatas,
   seccomp/namespace) dinilai di ADR terpisah sebelum modul komunitas
   dijalankan otomatis.
4. **Kunci API pengguna (BYOK, ditunda):** tidak boleh ditulis ke folder
   proyek, argumen MCP, atau log. Fase 3 tidak menyediakan klien LLM; agen
   memakai kuncinya sendiri.
5. **Fase 1:** belum ada server/agen/registry. Peluncur `bin/flowform`
   hanya menerima jalur berkas desain, tidak pernah mengeksekusi perintah
   dari isi desain, dan hanya menulis berkas keluaran ke direktori `--keluar`
   yang diberikan pengguna. Kompilasi memakai compiler Alir tepercaya dari
   toolchain terkunci (SHA-256). Direktori sementara peluncur dibuat dengan
   `mktemp -d` dan dihapus saat keluar.

## Konsekuensi

- Semua uji keamanan jalur (`../`, tautan simbolik, berkas besar, JSON
  rusak) menjadi syarat Fase 3, tetapi sejak Fase 1 peluncur sudah menolak
  jalur desain yang tidak ada/bukan berkas biasa dan membersihkan sementara.
- Modul komunitas tidak pernah dijalankan tanpa persetujuan pengguna.

## Implementasi keputusan 3 (registry modul murni)

- Penyaring leksikal diekstrak ke modul bersama `shell/flowform_murni.c/.h`
  (`flowform_modul_murni_periksa`), dipakai oleh server MCP (tulis/atur
  parameter/alat CLI `.alir`, kode `modul_tidak_murni`) dan oleh cangkang
  HTTP melalui `GET /api/modul`.
- `GET /api/modul` memindai `modul/*.alir` di dalam akar proyek (tanpa
  mengikuti symlink; hanya berkas biasa ≤ batas sumber), mengembalikan
  `modul` (berkas murni + ukuran + SHA-256) dan `ditolak` (berkas + token
  pertama + baris + alasan). Endpoint ini hanya membaca/mengklasifikasi dan
  tidak mengeksekusi modul. Dua contoh modul murni ada di `modul/`
  (`alat-ukur.alir`, `profil.alir`) dan lolos kompilasi `bin/flowform ukur`.
- Bukti: `tests/mcp/keamanan.py`, `tests/mcp/uji_03_jalan.py`,
  `tests/mcp/uji_04_tulis.py` (ketujuh token + komentar/string),
  `tests/web/api.py` (`/api/modul` murni/kotor).
- Batas yang tetap berlaku: penyaring hanya leksikal, bukan sandbox OS;
  desain pengguna yang mengimpor modul langsung lewat CLI tetap kode
  tepercaya; plugin UI komunitas (ADR 0009) adalah modul ES lokal terpisah
  dan tidak memakai registry `.alir` ini.
