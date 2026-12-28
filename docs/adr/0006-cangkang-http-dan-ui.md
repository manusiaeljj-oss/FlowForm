# ADR 0006 — Cangkang HTTP lokal dan UI three.js (Fase 2)

- Status: diterima
- Tanggal: 2026-12-26
- Terkait: ADR 0001 (arsitektur), ADR 0002 (satuan/sumbu), ADR 0003
  (`@param`), ADR 0004 (lisensi), ADR 0005 (batas jalur)

## Konteks

Fase 1 mengirim CLI batch JSON + pustaka Alir. Fase 2 menambah antarmuka
baca-dan-setel sesuai konsep `docs/ui-konsep.jpg`: panel kiri (skill, pohon
kode `.alir`, bahan), viewport 3D tengah dengan overlay massa/volume/status,
panel kanan Parametric Inspector + ekspor, dan bar atas Generate Mesh/Export.
Alir 3.7.1 tidak punya soket, proses, atau GUI **[S]**, jadi UI web lokal
disajikan cangkang C tipis.

## Keputusan

1. **`shell/flowformd.c`** (C11 + POSIX socket, tanpa dependensi pihak ketiga):
   - bind **127.0.0.1** saja; `--port 0` (acak, bawaan) atau `--port N`;
     mencetak `FLOWFORM_URL=http://127.0.0.1:<port>/` ke stdout;
   - menyajikan `web/` statis dengan validasi `realpath` (berkas harus di
     dalam `web/`, tolak `..` dan traversal ter-URL-decode);
   - meneruskan `/api/bangun`, `/api/ukur`, `/api/ekspor` ke
     `bin/flowform` lewat `fork/exec` (tanpa shell, argumen array tetap);
     stdout JSON inti dikembalikan apa adanya;
   - `/api/bangun` menulis ke `.flowform/ui/last/mesh.stl`; `GET /api/mesh`
     menyajikan STL terakhir untuk viewport;
   - `/api/ekspor` menulis ke `.flowform/ui/ekspor/`; `GET /api/unduh?format=`
     menyajikan `mesh.stl|mesh_ascii.stl|mesh.obj|mesh.glb` dengan
     `Content-Disposition: attachment`;
   - `/api/proyek` mendaftar berkas `.alir` di `examples/`;
   - `/api/param` GET (baca sumber + metadata `@param` + `sumber`) dan POST
     (tulis ulang **hanya literal** di kanan `=` pada `state` yang cocok
     dengan anotasi `@param`, tulis atomik via berkas sementara + rename,
     validasi jenis/rentang `min`/`maks`); implementasi mengikuti ADR 0003
     tanpa mengurai seluruh Alir;
   - `/api/pantau` mengembalikan `mtime` (ms) + `ukuran` untuk pengawas berkas
     berbasis polling dari UI (tidak ada thread di server); UI mem-poll tiap
     2 detik dan memuat ulang bila berkas berubah di luar UI.
2. **Batas keamanan jalur (Fase 2):** semua jalur desain dari klien harus
   relatif, berakhiran `.alir`, tanpa komponen `..`, dan `realpath`-nya harus
   berada di dalam akar proyek (menolak tautan simbolik keluar). Body JSON
   dibatasi 64 KiB, sumber desain 1 MiB, keluaran anak 8 MiB. Server tidak
   pernah menerima jalur direktori keluaran dari klien (selalu
   `.flowform/ui/...`). `bin/flowform` tetap alat kompilasi tepercaya.
3. **UI (`web/`)**: HTML/CSS/JS tanpa bundler; acuan visual dan keputusan
   desain (termasuk revisi setelah konsep awal) dicatat di
   `web/UI-REFERENSI.md`; **three.js r170** (MIT) disertakan lokal `web/vendor/three.module.min.js` + lisensi, tanpa CDN.
   Orbit/zoom/pan ditulis sendiri (pointer + wheel). `web/data.json`
   dibangkitkan `scripts/gen-web-data.py` dari `lib/unsur/material.alir` dan
   `skills/core/*/SKILL.md` (C tidak memuat logika domain material/skill).
   - Slider `@param` → `POST /api/param` → `POST /api/bangun` (debounce
     350 ms; `change` langsung bangun resolusi penuh). Bila `rebuildMs`
     terakhir > 2000 ms, saat seret dipakai resolusi cepat 24³ dan indikator
     "Mode cepat" tampil; lepas slider membangun ulang resolusi penuh.
     Ambang 2000 ms mengikuti arahan spesifikasi; waktu bangun mesh botol
     64³ terukur 0,57 dtk (di bawah ambang) tetapi kompilasi ulang desain
     (cache miss) bisa > 2 dtk di mesin lambat, sehingga mode cepat tetap
     relevan untuk umpan balik visual.
   - Tombol yang belum ada ditampilkan **nonaktif** dengan label "Rencana":
     mode Artistic (Fase 5), Community Plugins (Fase 7), Periodic Elements
     (Fase 5), AI Agent/chat (Fase 3). Tidak ada klien LLM di UI.
   - Galat API ditampilkan dengan `kode`, `pesan`, `saran`.
4. **Antar-muka API** (JSON): galat memakai bentuk yang sama dengan CLI
   (`{"ok":false,"galat":{"kode","pesan","baris","saran"}}`); kode baru
   `E_JALUR`, `E_PARAM_TIDAK_ADA`, `E_NILAI_TIDAK_VALID`, `E_RENTANG_PARAM`,
   `E_JSON`, `E_BODY_BESAR`, `E_BERKAS_BESAR`, `E_HTTP`, `E_TIDAK_DITEMUKAN`,
   `E_METODE` dicatat di `docs/KODE-GALAT.md`.
5. **Uji**: `tests/web/api.py` (API + keamanan jalur + metrik `/api/ukur` ==
   `bin/flowform ukur`); `tests/web/playwright.mjs` (Chromium headless:
   muat botol, pilih braket, geser slider `panjang`, cek berkas berubah,
   mesh berubah, metrik == CLI, Export, tangkapan layar ke
   `artifacts/ui/`, waktu bangun ulang dicatat). Playwright hanya
   dependensi pengembangan (`package.json`), tidak dibundel ke aplikasi.
6. **Benchmark**: `docs/BENCH.md` mencatat waktu/memori bangun mesh dan
   kompilasi; waktu bangun ulang UI dicatat di artefak CI `hasil-ui.json`
   dan bagian UI di `docs/BENCH.md`.

## Alternatif yang ditolak

- Menaruh logika SDF/param di C atau JS: melanggar ADR 0001; C hanya
  meneruskan ke CLI dan menulis literal `@param`; JS hanya menampilkan.
- Server HTTP di Alir: tidak mungkin 3.7.1.
- WebSocket/SSE untuk notifikasi berkas: belum perlu; polling 2 dtk cukup
  dan sesuai "pengawas berkas (polling sederhana boleh)".
- Bundler JS (Vite/esbuild): menambah toolchain Node untuk produksi;
  cukup ES module + three.js lokal.

## Konsekuensi

- Setiap perubahan parameter memicu kompilasi ulang desain (cache miss)
  karena parameter adalah konstanta Alir; waktu bangun ulang dilaporkan di
  UI (`#build-info`) dan artefak uji. Optimasi kompilasi/interpretasi
  parameter dapat dipertimbangkan kemudian tanpa mengubah kontrak API.
- Server single-threaded: satu permintaan berat pada satu waktu; UI
  menonaktifkan aksi saat sibuk.
- Fase 3 (MCP) akan memakai batas jalur dan pola endpoint yang sama.

## Catatan keamanan (PR `keamanan-server-lokal`)

- **Ancaman**: CSRF dari situs lain di peramban yang sama (POST `text/plain`
  sederhana ke loopback), DNS rebinding (`Host` penyerang → 127.0.0.1), dan
  eksfiltrasi API key BYOK lewat `localStorage` yang dapat dibaca plugin
  komunitas satu-origin.
- **Mitigasi**: validasi `Host` (`127.0.0.1:<port>` / `localhost:<port>`,
  `E_HOST`), `Origin` untuk non-GET/HEAD bila ada (`E_ORIGIN`), wajib
  `Content-Type: application/json` untuk POST/PUT (`E_CONTENT_TYPE`, 415),
  token sesi 32 byte dari `/dev/urandom` yang disuntikkan ke `index.html` dan
  wajib di `X-Flowform-Token` untuk semua non-GET/HEAD (`E_TOKEN`, 403, tidak
  pernah dilog), serta `/api/bahan` dengan whitelist kunci string ketat +
  batas body 4 KiB + validasi 9 bahan inti. BYOK default di `sessionStorage`;
  `localStorage` hanya lewat centang eksplisit dengan peringatan; `Hapus kunci`
  membersihkan keduanya.
- **Di luar jangkauan**: plugin komunitas tetap JS tepercaya satu-origin
  (ADR 0009) yang dapat membaca token/DOM/storage; token bukan pertahanan
  terhadap XSS same-origin; tidak ada TLS di loopback, akun pengguna, atau rate
  limiting. Detail dan bukti ada di `docs/KEAMANAN.md` + `tests/web/api.py` /
  `tests/web/playwright_fase47.mjs`.

> **Catatan jalur (2026-12-28):** folder `ui/` kini bernama `web/`, tes UI ada di `tests/web/`, dan `third_party/stb` pindah ke `native/third_party/stb`. Isi keputusan tidak berubah.
