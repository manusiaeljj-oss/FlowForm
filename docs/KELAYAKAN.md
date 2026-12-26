# KELAYAKAN — README vs kenyataan Alir 3.7.1

Tabel ini wajib dipertahankan dan diperbarui seiring bukti. Label: **[S]**
sumber, **[I]** inferensi, **[B]** bukti perintah (lihat `docs/BENCH.md`,
`docs/ALIR-FEEDBACK.md`, log CI).

| Fitur di README | Status pada Alir 3.7.1 | Fase | Bukti |
|---|---|---|---|
| Geometri `.alir` berskala nyata (mm/cm/m) | Layak: pustaka Alir; satuan kanonik mm (float64) | 1 | [B] `tests/e2e.sh` — `examples/braket.alir` [B] |
| Volume eksak, massa, pusat gravitasi | Layak: teorema divergensi pada mesh tertutup | 1 | [B] `tests/e2e.sh` — metrik bola/kotak/silinder vs nilai analitik |
| Ekspor STL, OBJ, GLB | Layak (tulis file, perakit byte, JSON); GLB memakai satuan meter [S: glTF 2.0] | 1 | [B] `tests/e2e.sh` — STL biner/ASCII, OBJ, GLB lolos pembaca uji |
| Viewport 3D, slider, panel ala Obsidian | **Tidak bisa di Alir**; butuh cangkang UI | 2 | belum ada (Rencana) |
| Sinkron dua arah slider ↔ kode | Sebagian: konvensi `@param` di sumber (Fase 2); dua arah penuh dari graf node ditunda | 2, 4 | ADR 0003; belum ada kode |
| Server MCP lokal | **Alir tidak bisa**: tidak ada baca stdin per baris/flush; butuh cangkang C tipis | 3 | belum ada (Rencana) |
| Deteksi OpenCode, pasang skill | Layak lewat cangkang (cek PATH dan `~/.config/opencode`), `skills/install.sh` sudah ada pola | 3 | ADR 0001; Fase 1 belum ada pemasang |
| BYOK (API key model) | Butuh klien HTTPS; **tidak ada di Alir**; ditunda, MCP lebih dulu | tunda | — |
| Graf node ala Houdini + bypass | Layak sebagai graf JSON → kode Alir yang dibangkitkan (satu arah dulu) | 4 | belum ada (Rencana) |
| Mode Real Physics vs Artistic | Layak untuk fisika analitik (massa, titik berat, stabilitas, Torricelli); dinamika penuh tidak | 5 | Fase 1 hanya metrik massa/volume/titik berat (bukan mode) |
| Simulasi fluida partikel dan tumbukan benda padat | **Berisiko**: performa float tanpa SIMD/thread belum diukur; diputuskan lewat benchmark dan ADR | 6 | belum ada |
| Ekspor video MP4 | Alir tidak punya encoder; opsional lewat `ffmpeg` eksternal, bukan bawaan, atau deretan gambar/APNG | 6 | belum ada |
| Dataset unsur periodik dan material | Layak, tapi **setiap angka wajib bersumber dan berlisensi jelas** | 1 (material), 5 (unsur) | [B] `tests/unit.sh` material + `audit-lisensi`; unsur periodik belum ada |
| Registry komunitas + gerbang CI | Layak; **menjalankan modul komunitas = menjalankan kode asing** | 7 | belum ada; ADR 0005 |
| "Tanpa ketergantungan GPL", biner kecil, RAM rendah | Wajib diaudit dan diukur; jangan dijanjikan sebelum ada angka | semua | [B] `make audit-lisensi` OK (tidak ada GPL); [B] `docs/BENCH.md`: biner app 296.952 byte, MaxRSS ~69 MB, botol 128³ 3,32 dtk di mesin pengembangan; README tidak mengklaim "ringan" |

## Catatan jujur

- **Tidak ada** klaim "ringan" di README sebelum angka `docs/BENCH.md` ada.
- Fase 1 mengirim inti tanpa antarmuka: yang tersedia hanya CLI batch
  `flowform` + pustaka `ff_*` + contoh + skill teks.
- Tabel marching cubes dibangkitkan sendiri; bukan salinan tabel pihak
  ketiga tanpa lisensi (ADR 0004).
