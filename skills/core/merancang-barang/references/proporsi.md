# Proporsi & manufaktur — angka acuan

Angka panduan (bukan jaminan proses); semua satuan mm.

| Proses | Dinding min | Dinding disarankan | Radius tepi min | Clearance pas |
|---|---:|---:|---:|---:|
| FDM 0.4 mm, 3 perimeter | 1.2 | 1.6 | 0.8 | 0.3 |
| SLA/DLP resin | 1.0 | 1.5 | 0.5 | 0.2 |
| CNC aluminium | 1.5 | 2.0 | 1.0 | 0.15 |

## Aturan bentuk

| Elemen | Rentang wajar | Alasan |
|---|---|---|
| Wadah: tinggi / lebar | 0.8–1.5 | lebih rendah stabil, lebih tinggi mudah terguling |
| Wadah: diameter atas / bawah | 1.0–1.5 (pot) | dinding miring wajar, tidak terjepit |
| Dudukan ponsel: sudut sandaran | 55–75° | 68° nyaman menonton |
| Dudukan: bibir depan | 8–12 mm tinggi | menahan perangkat |
| Kait: radius lengkung | 14–22 mm | muatan terdistribusi |
| Kait: diameter batang | 6–10 mm | ≥ 3 sel di 48³ untuk bbox ≤ 80 |
| Gagang: diameter | 12–18 mm | ergonomis, tidak tipis |
| Gagang: panjang | 70–105 mm | proporsi gagang tangan |
| Klip kabel: celah buka | 4–8 mm | kabel masuk tanpa patah |
| Tutup: celah print-in-place | 2.5–5 mm | tidak menempel di voxel 48³ |

## Resolusi & fitur halus

`sel_mm ≈ dimensi_maks_mm / resolusi`. Agar tidak memicu peringatan:

- dinding ≥ 1 sel (disarankan ≥ 2 sel; resep menjaga ≥ 3.5 mm),
- kedalaman ulir ≥ 2 sel,
- diameter pegangan/busur ≥ 3 sel.

Pada 48³ dan bbox 80 mm, 1 sel ≈ 1.67 mm; pada 64³ ≈ 1.25 mm. Bila muncul
`W_*`, baca `saran` dan naikkan resolusi ke `resolusi_saran` atau perbesar
fitur. Untuk FDM, jangan turunkan dinding di bawah 1.6 mm meskipun lolos
resolusi.

## Contoh perhitungan cepat

- Wadah radius 32 mm, dinding 4.5 mm, bbox 64 mm pada 48³ → sel ≈ 1.33 mm;
  dinding = 3.4 sel (aman).
- Ulir leher botol: kedalaman 4.4 mm pada 64³ (sel 3.19 mm) = 1.38 sel →
  `W_FITUR_HALUS`, saran resolusi 93; pada 96³ (sel 2.08) = 2.11 sel (aman).
