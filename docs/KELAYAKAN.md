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
| Sinkron dua arah slider ↔ kode | Sebagian: konvensi `@param` di sumber; **tersedia** tulis ulang literal + bangun ulang; dua arah penuh dari graf node ditunda | 2, 4 | [B] `tests/web/api.py` (literal hanya di kanan `=`; di luar rentang ditolak); [B] `tests/web/playwright.mjs` (slider → berkas → mesh → metrik == CLI) |
| Server MCP lokal | **Tersedia** di cangkang C (`flowform mcp --proyek DIR`, stdio JSON-RPC 2.0, MCP 2025-06-18, 10 perangkat, batas jalur/waktu/memori, log aktivitas) | 3 | [B] `tests/mcp/run.sh` (klien tiruan, keamanan, fuzz), CI job `mcp`; ADR 0008 |
| Deteksi & pasang agen | **Tersedia**: `flowform agen status / pasang / hapus` (OpenCode `opencode.jsonc` mcp.servers, Claude `.mcp.json`, skill via `skills/install.sh`, cadangan, idempoten, dry-run) + panel Aktivitas Agen di UI | 1, 3 | [B] `tests/skills.sh`, `tests/mcp/uji_05_agen.py`, `tests/web/playwright_agen.mjs`; ADR 0008 |
| BYOK (API key model) | Butuh klien HTTPS; **tidak ada di Alir**; ditunda, MCP lebih dulu | tunda | — |
| Graf node ala Houdini + bypass | **Tersedia, satu arah (UI web)**: graf JSON → kode Alir; 7 tipe node, properti, bypass, ekspor/impor JSON; sinkron balik ke slider dan evaluasi langsung di kanvas belum | 4 | [B] 8 preset referensi Fase 7 lolos `bin/flowform ukur` (uji lokal 2026-12-27); [B] uji DOM lokal jsdom untuk bypass/ekspor/impor; ADR 0009 |
| Mode Real Physics vs Artistic | **Tersedia sebagian (UI web)**: Fisika/Artistik mengubah material, pencahayaan, palet, dan gaya/redaman partikel; **bukan** solver fisika kontinu baru; metrik analitik tetap dari inti | 5 | [B] uji DOM lokal (jsdom): toggle tersimpan, material/partikel dibangun ulang; `ui/app.js` |
| Simulasi fluida partikel dan tumbukan benda padat | **Tersedia (UI web, terbatas)**: partikel real-time dengan spatial hash segitiga mesh (cadangan AABB), lantai, attractor; belum ada benchmark performa tetap atau fluida kontinu | 6 | [B] uji DOM lokal: grid segitiga terbentuk, mode plugin & partikel hidup; `ui/app.js` |
| Ekspor video MP4 | **Tersedia via peramban (UI web)**: `MediaRecorder` + `canvas.captureStream` 4 dtk → WebM, atau MP4 bila peramban mendukung; tanpa encoder ffmpeg bawaan; tombol nonaktif + pesan bila tidak didukung | 6 | [B] uji DOM lokal dengan `MediaRecorder` tiruan: tautan `.webm`, track stream dihentikan, tombol pulih; `ui/app.js` |
| Dataset unsur periodik dan material | **Tersedia**: material bersumber; 118 unsur (nomor 1..118) dari PubChem Periodic Table (NIH/NLM), `PublicDomain`, dengan metadata sumber & tanggal ambil | 1 (material), 5 (unsur) | [B] `tests/web/api.py` (118 unsur + metadata lisensi); [B] `scripts/audit-lisensi.sh`; `scripts/gen-web-data.py` |
| Registry komunitas + gerbang CI | **Tersedia sebagian (Fase 7, UI web)**: registry lokal `web/community/index.json` + 4 plugin modul ES lokal, toggle, `localStorage`, referensi barang, efek listrik. **Bukan** registry daring, **tanpa sandbox**; gerbang "modul murni" Alir ADR 0005 belum diimplementasikan | 7 | [B] `tests/web/api.py` (registry + modul plugin disajikan); [B] uji DOM lokal (plugin on/off, referensi → graf, efek busur); ADR 0009 |
| "Tanpa ketergantungan GPL", biner kecil, RAM rendah | Wajib diaudit dan diukur; jangan dijanjikan sebelum ada angka | semua | [B] `make audit-lisensi` OK (tidak ada GPL); [B] `docs/BENCH.md`: biner app 296.880 byte, MaxRSS ~69 MB, botol 128³ 3,21 dtk, `/api/bangun` botol 64³ (hangat) 0,61 dtk, rebuild setelah ubah `@param` 17,82 dtk (termasuk kompilasi) di mesin pengembangan; README tidak mengklaim "ringan" |

## Catatan jujur

- **Tidak ada** klaim "ringan" di README sebelum angka `docs/BENCH.md` ada.
- Fase 2 (v0.2) menambah cangkang HTTP lokal + UI web. **Fase 3** menambah
  server MCP stdio lokal, `flowform agen`, panel Aktivitas Agen, dan skill
  `agen-mcp`. Demo OpenCode nyata tercatat di `docs/EVAL-AGEN.md`.
- **Fase 4–7** kini ada di UI web: graf node + bypass, mode Fisika/Artistik
  + tabel periodik, partikel + tumbukan segitiga mesh + busur listrik 3D,
  rekam video peramban, dan library plugin komunitas lokal (termasuk
  referensi barang dan efek listrik). Yang **belum** ada: klien LLM/chat/BYOK
  di Flowform, graf dua arah ke slider/evaluasi langsung, solver fisika
  kontinu, encoder video bawaan tanpa peramban, benchmark performa partikel,
  registry daring, sandbox plugin, dan penyaring modul murni Alir ADR 0005.
- Uji DOM jsdom dan `MediaRecorder` tiruan adalah verifikasi lokal di luar
  repo (tidak menjadi dependensi runtime); rendering WebGL, impor dinamis
  nyata di peramban, dan perekaman video nyata tetap perlu diuji di peramban.
- Tabel marching cubes diekstrak oleh `scripts/gen_mc_tables.py` dari
  `third_party/marching_cubes/marchingsource.cpp` (Cory Bloyd, domain
  publik); lihat ADR 0004. Lubang sisi ambigu ditutup oleh
  `ff_mesh_tutup_lubang`; lihat ADR 0002.
