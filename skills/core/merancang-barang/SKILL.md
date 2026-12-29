---
name: merancang-barang
description: Merancang barang 3D Flowform yang layak: pilih resep terdekat di lib/unsur, ubah parameter dengan pagar, bangun, pratinjau, bandingkan dengan tujuan, periksa, iterasi maks 6 kali, laporkan asumsi dan 1-2 varian.
---

# merancang-barang — cara mendesain barang yang bagus

Skill ini mengatur **cara berpikir desain**, bukan sintaks SDF (lihat
`geometri-sdf`), kelayakan cetak (`desain-cetak`), bahan (`material`), dan
perangkat MCP (`agen-mcp`). Tujuan: model lemah tetap menghasilkan benda sah.

## Alur wajib (maksimal 6 iterasi)

1. **Pahami kebutuhan** — tulis ulang 1 kalimat tujuan + daftar dimensi/asumsi
   (satuan mm, orientasi Z-atas, proses cetak FDM/resin/CNC).
2. **Pilih resep terdekat** di `lib/unsur/` (jangan mulai dari nol!): lihat
   `references/katalog.md` (16 pasangan permintaan → resep + @param). Baca
   resep via `baca_berkas` (`lib/unsur/<nama>.alir`), salin ke `examples/`
   lewat `tulis_berkas`/CLI, lalu ubah `@param` (jangan menulis ulang geometri
   dari nol bila resep sudah 80% cocok).
3. **Ubah parameter** dalam rentang `min..maks` anotasi `@param`;
   pertahankan jepit/pagar pengaman di resep. Ubah 1–3 parameter per iterasi.
4. **`bangun`** (resolusi 48–64 untuk pratinjau; naik ke `resolusi_saran`
   bila perlu detail halus).
5. **`pratinjau`** → buka PNG `.flowform/pratinjau/mesh.png` dan bandingkan
   dengan tujuan: proporsi, fitur utama (lubang/pegangan/ulir/tutup), simetri,
   tidak ada bagian hilang/terpotong/terlalu tipis.
6. **`periksa`** → wajib `lulus:true` dan `peringatan:[]`; baca setiap
   `peringatan[].saran` dan `galat.saran`. Bila gagal, perbaiki desain/resolusi
   lalu ulangi dari langkah 4 (maks 6 iterasi; laporkan bila masih gagal).
7. **Laporkan ringkas**: asumsi, resep/berkas, nilai @param, hasil `periksa`
   (volume, tebal min, peringatan), path PNG pratinjau, dan **1–2 varian
   parameter** yang ditawarkan (mis. ringkas vs tebal).

## Proporsi & manufaktur (pakai angka, bukan prosa)

| Aturan | Nilai wajar |
|---|---|
| Dinding FDM (0.4 mm, 3 perimeter) | min 1.2 mm; disarankan 1.6 mm; di Flowform ≥ 4 mm untuk 48³ |
| Dinding SLA/DLP resin | min 1.0 mm; disarankan 1.5 mm |
| Dinding CNC aluminium | min 1.5 mm; disarankan 2.0 mm |
| Rasio tinggi:lebar wadah | 0.8–1.5 (di luar itu menjadi tidak stabil/aneh) |
| Dudukan bersandar (ponsel/tablet) | sudut sandaran 55–75°, bibir depan 8–12 mm |
| Radius tepi minimum | FDM 0.8 mm, resin 0.5 mm, CNC 1.0 mm |
| Toleransi pas (clearance) | FDM 0.3 mm, resin 0.2 mm, CNC 0.15 mm |
| Pegangan/gagang | diameter ≥ 12 mm; panjang 70–105 mm |
| Fitur halus | ≥ 2 sel grid (ulir/dinding) dan ≥ 3 sel (diameter pegangan) |

Detail angka & contoh perhitungan: `references/proporsi.md`.

## Larangan

- **Jangan menebak dimensi tanpa menyatakan asumsi**; tulis asumsi eksplisit.
- **Jangan menulis geometri raksasa dalam satu langkah** (satu fungsi/berkas
  > ~120 baris atau > 15 operasi sekaligus): pecah per fitur, uji bertahap.
- **Jangan mengabaikan peringatan `periksa`** (`W_DINDING_TIPIS`,
  `W_FITUR_HALUS`, `W_PEGANGAN_TIPIS`) atau `lulus:false`; baca `saran`.
- Jangan mulai dari nol bila resep di `lib/unsur/` cocok; jangan melanggar
  `min`/`maks` `@param`; jangan memakai shell bebas untuk mengubah berkas
  proyek (pakai MCP; fallback CLI `--json`).
- Jangan memberikan hanya satu jawaban: selalu sebutkan asumsi dan tawarkan
  1–2 varian parameter (mis. `tebal_dinding` 4.5 vs 5.5 mm).

## Katalog & contoh

- `references/katalog.md` — 16 pasangan (permintaan → resep `.alir` + @param)
  sebagai few-shot; semua resep yang dirujuk lulus `periksa` di CI
  (`tests/resep.py`).
- Resep siap pakai: `lib/unsur/wadah_silinder.alir`,
  `wadah_kotak_tutup.alir`, `dudukan_ponsel.alir`, `kait_dinding.alir`,
  `pegangan_ergonomis.alir`, `penjepit_kabel.alir`, `pot_tanaman.alir`.
- Primitif/operasi untuk variasi: lihat `geometri-sdf/references/primitif.md`.

## Contoh singkat iterasi

1. "Dudukan ponsel 6,7 inci" → pilih `dudukan_ponsel.alir`, asumsi FDM PLA,
   lebar 76 mm, sandaran 78 mm, sudut 70°.
2. `bangun` 64³ → `pratinjau` (cek sandaran & bibir) → `periksa` (lulus,
   peringatan kosong).
3. Laporkan varian: ringkas (tinggi 70 mm) / kokoh (tebal 7 mm).
