# KONTRIBUSI — aturan alur kerja Flowform

Dokumen singkat ini berlaku untuk semua perubahan di repo ini.

1. **Satu PR per tugas/bagian.** Buat branch dari `main`, ajukan Pull Request,
   tunggu CI hijau di commit terakhir, baru merge. **Jangan push langsung ke
   `main`.**
2. **Jangan `git push --force`** ke branch yang sudah dipush; jika ada
   kesalahan, tambahkan commit perbaikan.
3. **CI wajib hijau sebelum merge.** Job yang harus lulus: `uji (gcc)`,
   `uji (clang)`, `mcp`, `native`, `web-browser`, `determinisme`, dan `bench`.
   Jangan merge dengan job merah atau ter-skip karena kegagalan job lain.
4. **Label status butuh tes.** Label **"Tersedia"** di `README.md` /
   `docs/KELAYAKAN.md` hanya boleh dipakai bila ada tes di repo yang lulus di
   CI pada commit itu. Fitur yang belum diuji di CI ditulis
   **"Dalam pengembangan (belum diuji di CI)"**.
5. **Rahasia & dependensi.** Jangan menulis token, API key, atau secret ke
   berkas, log, atau PR. Jangan menambah dependensi tanpa ADR; lisensi yang
   diizinkan: MIT, Apache-2.0, BSD, CC0/PublicDomain, ISC (Playwright hanya
   dependensi pengembangan, lihat ADR 0004).
6. **Lingkup kecil & jujur.** Jangan mengubah perilaku fitur di luar lingkup
   PR; perubahan keamanan server wajib punya tes Host/Origin/Content-Type/token
   (`tests/web/api.py`).
7. **Bukti di PR.** Cantumkan nomor PR, daftar tes baru, tautan run CI, dan
   hal yang tidak dikerjakan. Jangan mengklaim hijau tanpa tautan run CI.
8. **Ubah fitur → ubah skill → tes skill hijau.** Setiap perubahan
   primitif/operasi/tool/resep/perangkat wajib memperbarui skill terkait di
   `skills/core/` (termasuk contoh `# uji` dan `references/`) serta memastikan
   `tests/skills.sh` hijau sebelum merge.

## Usulan branch protection `main`

Lakukan manual di GitHub (Settings → Branches → Add branch ruleset / Add rule
untuk `main`; jangan diubah otomatis oleh agen):

1. Centang **Require a pull request before merging** (minimal 1 review bila
   tersedia; aktifkan **Dismiss stale pull request approvals when new commits
   are pushed**).
2. Centang **Require status checks to pass before merging** dan **Require
   branches to be up to date before merging**; tambahkan check wajib:
   `uji (gcc)`, `uji (clang)`, `mcp`, `native`, `web-browser`, `determinisme`,
   `bench`.
3. Centang **Require conversation resolution before merging**.
4. Blokir **Allow force pushes** dan **Allow deletions** pada `main`.
5. Simpan; verifikasi dengan membuka PR uji yang belum hijau dan memastikan
   tombol merge terkunci sampai semua check hijau.
