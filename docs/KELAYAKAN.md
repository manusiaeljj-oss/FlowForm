# KELAYAKAN — README vs kenyataan Alir 3.7.1

Tabel ini wajib dipertahankan dan diperbarui seiring bukti. Label: **[S]**
sumber, **[I]** inferensi, **[B]** bukti perintah (lihat `docs/BENCH.md`,
`docs/ALIR-FEEDBACK.md`, log CI).

| Fitur di README | Status pada Alir 3.7.1 | Fase | Bukti |
|---|---|---|---|
| Geometri `.alir` berskala nyata (mm/cm/m) | Layak: pustaka Alir; satuan kanonik mm (float64) | 1 | [B] `tests/e2e.sh` — `examples/braket.alir` [B] |
| Volume eksak, massa, pusat gravitasi | Layak: teorema divergensi pada mesh tertutup | 1 | [B] `tests/e2e.sh` — metrik bola/kotak/silinder vs nilai analitik |
| Ekspor STL, OBJ, GLB | Layak (tulis file, perakit byte, JSON); GLB memakai satuan meter [S: glTF 2.0] | 1 | [B] `tests/e2e.sh` — STL biner/ASCII, OBJ, GLB lolos pembaca uji |
| Viewport 3D, slider, panel ala Obsidian | **Tidak bisa di Alir**; butuh cangkang UI. **Tersedia** lewat `shell/flowformd.c` (C11) + `web/` (three.js r170 lokal) | 2 | [B] `tests/web/api.py`; [B] `tests/web/playwright.mjs` + artefak CI `ui-artefak` (tangkapan layar, `hasil-ui.json`); ADR 0006 |
| Aplikasi native CAD (Alir murni + bridge C SDL2/GLES3/stb_truetype) | **Tersedia (tahap awal/kerangka)** — tema Rich Obsidian Slate, font lokal Inter/JetBrains Mono, panel Modul Alir Murni (snapshot `modul/*.alir`), grid 2 lapis + sumbu X/Z, clay shading `#9CA3AF` Half-Lambert + rim light, tombol sekunder + tombol utama biru khusus Generate Mesh, humanizer label `format_label_param`, 60 cek UI murni + render GLES3 nyata via Xvfb; mesh 3D masih placeholder lathe/torus dan tab `graf.alir` belum ada | semua | [B] `FLOWFORM_XVFB=1 sh native/tests/smoke.sh`; `artifacts/native/frame-1280x800.png`; ADR 0007 |
| Sinkron dua arah slider ↔ kode + Graf Node ↔ kanvas | **Tersedia** untuk tulis ulang literal `@param` + `/api/graf` (scratch `.flowform/graf.alir`); **Dalam pengembangan (belum diuji di CI)** untuk auto-apply dua arah node ↔ slider ↔ kanvas/Inspector (antrean saat sibuk; baru uji DOM lokal jsdom) | 2, 4 | [B] `tests/web/api.py` (literal hanya di kanan `=`; di luar rentang ditolak; `/api/graf` + `/api/param` + `/api/mesh`); [B] `tests/web/playwright.mjs` (slider → berkas → mesh → metrik == CLI); [B] `tests/web/playwright_fase47.mjs` (editor graf buat/sambung/bypass/generate); [B] uji DOM lokal jsdom (di luar repo; belum CI) |
| Server MCP lokal | **Tersedia** di cangkang C (`flowform mcp --proyek DIR`, stdio JSON-RPC 2.0, MCP 2025-06-18, 11 perangkat termasuk `pratinjau` PNG isometrik software deterministik tanpa browser, batas jalur/waktu/memori, log aktivitas) | 3, 9 | [B] `tests/mcp/run.sh` (klien tiruan, keamanan, fuzz, `uji_06_pratinjau.py`), CI job `mcp`; hash PNG GCC==Clang di job `determinisme`; ADR 0008/0011 |
| Deteksi & pasang agen | **Tersedia**: `flowform agen status / pasang / hapus` (OpenCode `opencode.jsonc` mcp.servers, Claude `.mcp.json`, skill via `skills/install.sh`, cadangan, idempoten, dry-run; `--global` menulis konfigurasi pengguna `~/.config/opencode/opencode.jsonc` / `~/.claude.json` dengan konfirmasi eksplisit, cadangan, dan `hapus --global` memulihkan persis) + panel Aktivitas Agen di UI | 1, 3 | [B] `tests/skills.sh`, `tests/mcp/uji_05_agen.py`, `tests/mcp/uji_07_agen_global.py`, `tests/web/playwright_agen.mjs`; ADR 0008 |
| BYOK (API key model) | **Tersedia (chat BYOK + aksi desain di UI web)**: tab Asisten AI memanggil endpoint OpenAI-compatible via `fetch` peramban; API key default di `sessionStorage`, penyimpanan permanen `localStorage` hanya lewat centang eksplisit dengan peringatan (plugin satu-origin dapat membaca); `Hapus kunci` membersihkan keduanya; konteks desain + system prompt aksi `{"actions":[...]}` mengeksekusi `set_param`/`set_material`/`set_mode` + Generate Mesh + badge; **bukan agen otonom bebas**, provider harus mengizinkan CORS; inti Alir tanpa klien HTTPS | 8 | [B] `tests/web/playwright_fase47.mjs` (default key tidak di `localStorage`, opt-in permanen + peringatan, hapus kunci); [B] `tests/web/api.py` (`/api/bahan` ketat/kanonik/hash); uji DOM lokal jsdom (bukan CI) untuk aksi desain/`fetch` tiruan |
| Graf node ala Houdini + bypass | **Tersedia (UI web)** untuk editor graf (buat node, sambung, bypass, generate `.alir`) + `/api/graf` whitelist; **Dalam pengembangan (belum diuji di CI)** untuk ekspor/impor JSON, drag, dan auto-apply dua arah (uji DOM lokal jsdom) | 4 | [B] `tests/web/playwright_fase47.mjs` (buat/sambung/bypass/generate + isi keluaran); [B] `tests/web/api.py` (`/api/graf` tulis scratch, baca `/api/param`, tolak kode di luar whitelist); [B] 8 preset referensi lolos `bin/flowform ukur` (uji lokal); [B] uji DOM lokal jsdom (bukan CI); ADR 0009 |
| Mode Real Physics vs Artistic | **Tersedia sebagian (UI web)**: Fisika/Artistik mengubah material, pencahayaan, palet, dan gaya/redaman partikel; **bukan** solver fisika kontinu baru; metrik analitik tetap dari inti | 5 | [B] `tests/web/playwright_fase47.mjs` (toggle Fisika/Artistik + status bar); uji DOM lokal jsdom (bukan CI) untuk penyimpanan/perubahan material; `web/app.js` |
| Simulasi fluida partikel dan tumbukan benda padat | **Tersedia (UI web, terbatas)**: partikel real-time start/stop dengan spatial hash segitiga mesh (cadangan AABB), lantai, attractor; inti bersama `web/sim-inti.js`; benchmark CPU Node deterministik ada di `scripts/bench-partikel.mjs` + `docs/BENCH.md`; fluida kontinu/solver penuh tetap belum | 6 | [B] `tests/web/playwright_fase47.mjs` (start/stop partikel tanpa galat konsol); [B] `tests/web/sim_inti.mjs` (STL, grid, tumbukan, langkah, plugin, cadangan AABB); [B] `docs/BENCH.md` |
| Ekspor video MP4 | **Dalam pengembangan (belum diuji di CI)** untuk perekaman aktual `MediaRecorder` + `canvas.captureStream` 4 dtk → WebM/MP4 (implementasi ada; uji DOM lokal jsdom dengan tiruan, di luar repo); fallback tombol Rekam nonaktif + pesan jelas saat `MediaRecorder` tidak ada **Tersedia** dan diuji CI | 6 | [B] `tests/web/playwright_fase47.mjs` (tombol nonaktif + pesan saat `MediaRecorder` tidak ada); uji DOM lokal jsdom (bukan CI) untuk rekaman tiruan |
| Dataset unsur periodik dan material | **Tersedia**: material bersumber; 118 unsur (nomor 1..118) dari PubChem Periodic Table (NIH/NLM), `PublicDomain`, dengan metadata sumber & tanggal ambil | 1 (material), 5 (unsur) | [B] `tests/data_unsur.py` (118 unsur, field wajib bertipe, metadata sumber/lisensi + catatan di ADR 0004/KELAYAKAN); [B] `tests/web/api.py`; [B] `scripts/audit-lisensi.sh`; `scripts/gen-web-data.py` |
| Registry komunitas + modul Alir murni | **Tersedia sebagian (Fase 7, UI web + cangkang)**: registry lokal `web/community/index.json` + 4 plugin modul ES lokal, panel Community gaya Obsidian (pencarian, filter Semua/Aktif/Nonaktif, ikon kategori, toggle, notice kepercayaan), `localStorage`, referensi barang, efek listrik (**bukan** registry daring, **tanpa sandbox** JS; validasi path plugin `./community/plugins/*.js` menolak path berbahaya). Gerbang modul Alir murni ADR 0005: penyaring leksikal bersama `shell/flowform_murni.c` dipakai jalur tulis/bangun MCP dan registry `GET /api/modul` (2 modul `modul/*.alir`, yang kotor masuk `ditolak`); panel Community menampilkan daftar **Modul Alir Murni**; **bukan sandbox OS**, impor `.alir` langsung lewat CLI tetap kode pengguna tepercaya | 7 | [B] `tests/web/playwright_fase47.mjs` (toggle, persist setelah reload, path berbahaya ditolak); [B] `tests/web/api.py` (registry plugin + `/api/modul` murni/kotor + MIME font lokal); [B] `tests/mcp/keamanan.py`, `uji_03_jalan.py`, `uji_04_tulis.py`; uji DOM lokal jsdom (bukan CI) untuk referensi → graf/efek busur; ADR 0005/0009 |
| "Tanpa ketergantungan GPL", biner kecil, RAM rendah | Wajib diaudit dan diukur; jangan dijanjikan sebelum ada angka | semua | [B] `make audit-lisensi` OK (tidak ada GPL); [B] `docs/BENCH.md`: biner app 296.880 byte, MaxRSS ~69 MB, botol 128³ 2,96 dtk, `/api/bangun` botol 64³ (hangat) 0,56 dtk, rebuild setelah ubah `@param` 16,69 dtk (termasuk kompilasi), partikel 200–1200 pada botol 64³ 0,15–0,49 ms/langkah di mesin pengembangan; README tidak mengklaim "ringan" |
| Pustaka bentuk lanjutan & resep (Fase 10) | **Tersedia**: `bulat_tepi`/`fillet`, `chamfer`, `cangkang_terbuka`, `cermin`, `pola_linear`, `pola_melingkar`, `lubang`, `rusuk`/`penguat`; 7 resep di `lib/unsur/` dengan pagar parameter; peringatan `W_*` memuat `saran` terstruktur | 10 | [B] `tests/unit_core.alir`, `tests/resep.py`, `tests/e2e.sh`, `scripts/hash-contoh.sh` (GCC==Clang) |
| Skill desain & contoh teruji (Fase 10) | **Tersedia**: 5 skill `skills/core/` (≤120 baris per SKILL.md) termasuk `merancang-barang` (alur wajib + tabel proporsi + katalog 16 resep), 25 blok `# uji` dibangun & lulus `periksa`, sinkronisasi nama tool dengan `tools/list`, pemasang memasang semua skill termasuk `merancang-barang` | 10 | [B] `tests/skills.sh`, `tests/skill_uji.py`, `tests/resep.py` |

## Catatan jujur

- **Tidak ada** klaim "ringan" di README sebelum angka `docs/BENCH.md` ada.
- Fase 2 (v0.2) menambah cangkang HTTP lokal + UI web. **Fase 3** menambah
  server MCP stdio lokal, `flowform agen`, panel Aktivitas Agen, dan skill
  `agen-mcp`. Demo OpenCode nyata tercatat di `docs/EVAL-AGEN.md`.
- **Fase 4–7** kini ada di UI web: graf node + bypass dengan sinkron dua arah
  ke kanvas/Parametric Inspector, mode Fisika/Artistik + tabel periodik,
  partikel + tumbukan segitiga mesh + busur listrik 3D + benchmark inti
  deterministik, rekam video peramban, library plugin komunitas lokal
  (termasuk referensi barang dan efek listrik), dan registry modul Alir
  murni `/api/modul` dengan penyaring bersama ADR 0005 yang kini tampil juga
  di panel Community. Yang **belum** ada:
  agen otonom/tool-calling di chat BYOK (baru chat biasa + konteks desain),
  streaming SSE, solver fisika kontinu/fluida penuh, encoder video bawaan
  tanpa peramban, registry daring, sandbox plugin JS/OS, dan verifikasi
  WebGL/MediaRecorder di peramban nyata.
- Uji DOM jsdom dan `MediaRecorder` tiruan adalah verifikasi lokal di luar
  repo (tidak menjadi dependensi runtime). Sejak PR `ci-hijau`, rendering
  WebGL, impor dinamis plugin, dan alur Fase 4–7 diuji di peramban nyata
  lewat `tests/web/playwright.mjs` + `tests/web/playwright_fase47.mjs` di CI;
  perekaman video aktual (`MediaRecorder` nyata) masih **belum** diuji di CI.
- Benchmark partikel (`scripts/bench-partikel.mjs`) mengukur fisika + spatial
  hash di Node pada CPU yang sama dengan pengembangan; ia bukan angka FPS
  peramban/GPU. Hasil tercatat di `docs/BENCH.md` dan bergantung mesin.
- Tabel marching cubes diekstrak oleh `scripts/gen_mc_tables.py` dari
  `third_party/marching_cubes/marchingsource.cpp` (Cory Bloyd, domain
  publik); lihat ADR 0004. Lubang sisi ambigu ditutup oleh
  `ff_mesh_tutup_lubang`; lihat ADR 0002.
