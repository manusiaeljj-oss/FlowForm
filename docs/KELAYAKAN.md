# KELAYAKAN — README vs kenyataan Alir 3.7.1

Tabel ini wajib dipertahankan dan diperbarui seiring bukti. Label: **[S]**
sumber, **[I]** inferensi, **[B]** bukti perintah (lihat `docs/BENCH.md`,
`docs/ALIR-FEEDBACK.md`, log CI).

| Fitur di README | Status pada Alir 3.7.1 | Fase | Bukti |
|---|---|---|---|
| Geometri `.alir` berskala nyata (mm/cm/m) | Layak: pustaka Alir; satuan kanonik mm (float64) | 1 | [B] `tests/e2e.sh` — `examples/braket.alir` [B] |
| Volume eksak, massa, pusat gravitasi | Layak: teorema divergensi pada mesh tertutup | 1 | [B] `tests/e2e.sh` — metrik bola/kotak/silinder vs nilai analitik |
| Ekspor STL, OBJ, GLB | Layak (tulis file, perakit byte, JSON); GLB memakai satuan meter [S: glTF 2.0] | 1 | [B] `tests/e2e.sh` — STL biner/ASCII, OBJ, GLB lolos pembaca uji |
| Viewport 3D, slider, panel ala Obsidian | **Tidak bisa di Alir**; butuh cangkang UI. **Tersedia** lewat `shell/flowformd.c` (C11) + `ui/` (three.js r170 lokal) | 2 | [B] `tests/ui_api.py`; [B] `tests/ui_playwright.mjs` + artefak CI `ui-artefak` (tangkapan layar, `hasil-ui.json`); ADR 0006 |
| Aplikasi native CAD (Alir murni + bridge C SDL2/GLES3/stb_truetype) | **Tersedia (tahap awal/kerangka)** — tema Rich Obsidian Slate, font lokal Inter/JetBrains Mono, panel Modul Alir Murni (snapshot `modul/*.alir`), grid 2 lapis + sumbu X/Z, clay shading `#9CA3AF` Half-Lambert + rim light, tombol sekunder + tombol utama biru khusus Generate Mesh, humanizer label `format_label_param`, 60 cek UI murni + render GLES3 nyata via Xvfb; mesh 3D masih placeholder lathe/torus dan tab `graf.alir` belum ada | semua | [B] `FLOWFORM_XVFB=1 sh native/tests/smoke.sh`; `artifacts/native/frame-1280x800.png`; ADR 0007 |
| Sinkron dua arah slider ↔ kode + Graf Node ↔ kanvas | **Tersedia**: tulis ulang literal `@param` + bangun ulang; `/api/graf` menulis kode graf ke `.flowform/graf.alir` (scratch, bukan berkas pengguna), nilai node diangkut lewat `@param n_<id>_<kunci>`, slider memperbarui node + kanvas secara otomatis dengan antrean saat sibuk | 2, 4 | [B] `tests/ui_api.py` (literal hanya di kanan `=`; di luar rentang ditolak; `/api/graf` + `/api/param` + `/api/mesh`); [B] `tests/ui_playwright.mjs` (slider → berkas → mesh → metrik == CLI); [B] uji DOM lokal jsdom (node ↔ slider ↔ inspector → mesh) |
| Server MCP lokal | **Tersedia** di cangkang C (`flowform mcp --proyek DIR`, stdio JSON-RPC 2.0, MCP 2025-06-18, 10 perangkat, batas jalur/waktu/memori, log aktivitas) | 3 | [B] `tests/mcp/run.sh` (klien tiruan, keamanan, fuzz), CI job `mcp`; ADR 0008 |
| Deteksi & pasang agen | **Tersedia**: `flowform agen status / pasang / hapus` (OpenCode `opencode.jsonc` mcp.servers, Claude `.mcp.json`, skill via `skills/install.sh`, cadangan, idempoten, dry-run) + panel Aktivitas Agen di UI | 1, 3 | [B] `tests/skills.sh`, `tests/mcp/uji_05_agen.py`, `tests/ui_agen_playwright.mjs`; ADR 0008 |
| BYOK (API key model) | **Tersedia (chat BYOK + aksi desain di UI web)**: tab Asisten AI memanggil endpoint OpenAI-compatible via `fetch` peramban, API key disimpan lokal di `localStorage` (tidak dikirim ke server Flowform), konteks desain aktif + system prompt aksi terstruktur `{"actions":[...]}`; frontend mengeksekusi `set_param` (`/api/param`), `set_material` (`/api/bahan` menulis `ff_bahan`), `set_mode`, lalu Generate Mesh otomatis + badge konfirmasi; **bukan agen otonom bebas** (tanpa tool-calling/shell/edit bebas), provider harus mengizinkan CORS; inti Alir tetap tanpa klien HTTPS | 8 | [B] uji DOM lokal jsdom dengan `fetch` tiruan (config, Bearer, aksi `set_param`+`set_material`+Generate Mesh nyata di salinan desain, badge, error 401, quick prompt); [B] `tests/ui_api.py` (`/api/bahan` kanonik/tolak asing/hash); `ui/app.js` |
| Graf node ala Houdini + bypass | **Tersedia (UI web)**: graf JSON → kode Alir → `.flowform/graf.alir` lewat `/api/graf` (whitelist baris generator) → mesh/kanvas; 7 tipe node, properti, bypass, ekspor/impor JSON, sinkron dua arah dengan slider Parametric Inspector | 4 | [B] `tests/ui_api.py` (tulis scratch, baca `/api/param`, tolak kode di luar whitelist); [B] 8 preset referensi Fase 7 lolos `bin/flowform ukur` (uji lokal 2026-12-27); [B] uji DOM lokal jsdom untuk bypass/ekspor/impor/auto-apply; ADR 0009 |
| Mode Real Physics vs Artistic | **Tersedia sebagian (UI web)**: Fisika/Artistik mengubah material, pencahayaan, palet, dan gaya/redaman partikel; **bukan** solver fisika kontinu baru; metrik analitik tetap dari inti | 5 | [B] uji DOM lokal (jsdom): toggle tersimpan, material/partikel dibangun ulang; `ui/app.js` |
| Simulasi fluida partikel dan tumbukan benda padat | **Tersedia (UI web, terbatas)**: partikel real-time dengan spatial hash segitiga mesh (cadangan AABB), lantai, attractor; inti bersama `ui/sim-inti.js`; benchmark CPU Node deterministik ada di `scripts/bench-partikel.mjs` + `docs/BENCH.md`; fluida kontinu/solver penuh tetap belum | 6 | [B] `tests/sim_inti.mjs` (STL, grid, tumbukan, langkah, plugin, cadangan AABB); [B] `docs/BENCH.md` (ms/langkah, tumbukan/langkah); [B] uji DOM lokal jsdom: grid segitiga terbentuk, mode plugin & partikel hidup |
| Ekspor video MP4 | **Tersedia via peramban (UI web)**: `MediaRecorder` + `canvas.captureStream` 4 dtk → WebM, atau MP4 bila peramban mendukung; tanpa encoder ffmpeg bawaan; tombol nonaktif + pesan bila tidak didukung | 6 | [B] uji DOM lokal dengan `MediaRecorder` tiruan: tautan `.webm`, track stream dihentikan, tombol pulih; `ui/app.js` |
| Dataset unsur periodik dan material | **Tersedia**: material bersumber; 118 unsur (nomor 1..118) dari PubChem Periodic Table (NIH/NLM), `PublicDomain`, dengan metadata sumber & tanggal ambil | 1 (material), 5 (unsur) | [B] `tests/data_unsur.py` (118 unsur, field wajib bertipe, metadata sumber/lisensi + catatan di ADR 0004/KELAYAKAN); [B] `tests/ui_api.py`; [B] `scripts/audit-lisensi.sh`; `scripts/gen-ui-data.py` |
| Registry komunitas + modul Alir murni | **Tersedia sebagian (Fase 7, UI web + cangkang)**: registry lokal `ui/community/index.json` + 4 plugin modul ES lokal, panel Community gaya Obsidian (pencarian, filter Semua/Aktif/Nonaktif, ikon kategori, toggle, notice kepercayaan), `localStorage`, referensi barang, efek listrik (**bukan** registry daring, **tanpa sandbox** JS). Gerbang modul Alir murni ADR 0005: penyaring leksikal bersama `shell/flowform_murni.c` dipakai jalur tulis/bangun MCP dan registry `GET /api/modul` (2 modul `modul/*.alir`, yang kotor masuk `ditolak`); panel Community menampilkan daftar **Modul Alir Murni** (nama/berkas/ukuran/SHA-256) beserta `ditolak` (token + baris) dari API tersebut; **bukan sandbox OS**, impor `.alir` langsung lewat CLI tetap kode pengguna tepercaya | 7 | [B] `tests/ui_api.py` (registry plugin + `/api/modul` murni/kotor + MIME font lokal); [B] `tests/mcp/keamanan.py`, `uji_03_jalan.py`, `uji_04_tulis.py` (7 token murni + komentar/string lolos); [B] uji DOM lokal (plugin on/off, referensi → graf, efek busur, modul murni tampil); ADR 0005/0009 |
| "Tanpa ketergantungan GPL", biner kecil, RAM rendah | Wajib diaudit dan diukur; jangan dijanjikan sebelum ada angka | semua | [B] `make audit-lisensi` OK (tidak ada GPL); [B] `docs/BENCH.md`: biner app 296.880 byte, MaxRSS ~69 MB, botol 128³ 2,96 dtk, `/api/bangun` botol 64³ (hangat) 0,56 dtk, rebuild setelah ubah `@param` 16,69 dtk (termasuk kompilasi), partikel 200–1200 pada botol 64³ 0,15–0,49 ms/langkah di mesin pengembangan; README tidak mengklaim "ringan" |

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
  repo (tidak menjadi dependensi runtime); rendering WebGL, impor dinamis
  nyata di peramban, dan perekaman video nyata tetap perlu diuji di peramban.
- Benchmark partikel (`scripts/bench-partikel.mjs`) mengukur fisika + spatial
  hash di Node pada CPU yang sama dengan pengembangan; ia bukan angka FPS
  peramban/GPU. Hasil tercatat di `docs/BENCH.md` dan bergantung mesin.
- Tabel marching cubes diekstrak oleh `scripts/gen_mc_tables.py` dari
  `third_party/marching_cubes/marchingsource.cpp` (Cory Bloyd, domain
  publik); lihat ADR 0004. Lubang sisi ambigu ditutup oleh
  `ff_mesh_tutup_lubang`; lihat ADR 0002.
