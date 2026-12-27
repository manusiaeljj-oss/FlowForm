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
| Server MCP lokal | **Alir tidak bisa**: tidak ada baca stdin per baris/flush; butuh cangkang C tipis | 3 | belum ada (Rencana); tombol AI Agent di UI nonaktif |
| Deteksi OpenCode, pasang skill | Layak lewat cangkang (cek PATH dan `~/.config/opencode`); pemasang `skills/install.sh` (OpenCode/Claude Code) **tersedia**; deteksi agen otomatis di cangkang MCP menyusul | 1 (pemasang), 3 (deteksi) | [B] `tests/skills.sh`; ADR 0001 |
| BYOK (API key model) | Butuh klien HTTPS; **tidak ada di Alir**; ditunda, MCP lebih dulu | tunda | — |
| Graf node ala Houdini + bypass | Layak sebagai graf JSON → kode Alir yang dibangkitkan (satu arah dulu) | 4 | belum ada (Rencana) |
| Mode Real Physics vs Artistic | Layak untuk fisika analitik (massa, titik berat, stabilitas, Torricelli); dinamika penuh tidak | 5 | Fase 1 hanya metrik massa/volume/titik berat (bukan mode) |
| Simulasi fluida partikel dan tumbukan benda padat | **Berisiko**: performa float tanpa SIMD/thread belum diukur; diputuskan lewat benchmark dan ADR | 6 | belum ada |
| Ekspor video MP4 | Alir tidak punya encoder; opsional lewat `ffmpeg` eksternal, bukan bawaan, atau deretan gambar/APNG | 6 | belum ada |
| Dataset unsur periodik dan material | Layak, tapi **setiap angka wajib bersumber dan berlisensi jelas** | 1 (material), 5 (unsur) | [B] `tests/unit.sh` material + `audit-lisensi`; unsur periodik belum ada |
| Registry komunitas + gerbang CI | Layak; **menjalankan modul komunitas = menjalankan kode asing** | 7 | belum ada; ADR 0005 |
| "Tanpa ketergantungan GPL", biner kecil, RAM rendah | Wajib diaudit dan diukur; jangan dijanjikan sebelum ada angka | semua | [B] `make audit-lisensi` OK (tidak ada GPL); [B] `docs/BENCH.md`: biner app 296.880 byte, MaxRSS ~69 MB, botol 128³ 3,21 dtk, `/api/bangun` botol 64³ (hangat) 0,61 dtk, rebuild setelah ubah `@param` 17,82 dtk (termasuk kompilasi) di mesin pengembangan; README tidak mengklaim "ringan" |

## Catatan jujur

- **Tidak ada** klaim "ringan" di README sebelum angka `docs/BENCH.md` ada.
- Fase 2 (v0.2) menambah cangkang HTTP lokal + UI web; tetap **tanpa**
  server MCP, chat agen, mode fisika/Artistic sungguhan, simulasi, graf
  node, atau registry komunitas — semuanya ditandai Rencana/nonaktif.
- Tabel marching cubes diekstrak oleh `scripts/gen_mc_tables.py` dari
  `third_party/marching_cubes/marchingsource.cpp` (Cory Bloyd, domain
  publik); lihat ADR 0004. Lubang sisi ambigu ditutup oleh
  `ff_mesh_tutup_lubang`; lihat ADR 0002.
