# Toleransi volume dan massa (Fase 1)

## Rumus

Volume dan luas permukaan dihitung dari mesh tertutup (teorema divergensi /
jumlah segitiga). Marching cubes hanya **mengaproksimasi** permukaan pada grid
beresolusi `N` dengan ukuran sel `h = M_H` (mm, dicetak di JSON sebagai
tidak langsung; `h = span_grid / N`, `span_grid` = rentang kotak pembatas
terbesar + padding). Galat volume berskala `O(h^2)` dikali luas permukaan:

```text
|V_mesh - V_analitik| <= 0.15 * S_analitik * h^2
```

Faktor `0.15` dipilih dari pengukuran 48^3 (lihat tabel di bawah) dan dipakai
di `tests/unit_core.alir` untuk:

- bola `r=12`: `V = 4/3 pi r^3`, `S = 4 pi r^2`
- kotak `30x30x40`: `V = 36000`, `S = 2(ab+bc+ca)`
- silinder `r=8, tinggi=20`: `V = pi r^2 t`, `S = 2 pi r (r+t)`

Massa: `massa_g = V_mesh / 1000.0 * kerapatan_g_cm3`; diuji eksak terhadap
`V_mesh * 0.00138` untuk PET.

## Pengukuran (mesin pengembangan, Termux aarch64, `-O2`)

| Bentuk | Resolusi | `h` (mm) | `V_mesh` (mm3) | `V_analitik` (mm3) | Galat relatif | `0.15*S*h^2` |
|---|---:|---:|---:|---:|---:|---:|
| bola r=12 | 48 | 0.5617 | 7228.778 | 7238.229 | 0.131% | 85.629 |
| kotak 30x30x40 | 48 | 0.915 | 35964.230 | 36000 | 0.099% | 867.541 |
| silinder r=8 h=20 | 48 | 0.644 | 4014.998 | 4021.239 | 0.155% | 46.250 |

Angka di atas berasal dari log `tests/unit.sh` (mesin pengembangan Termux
aarch64, Clang 21.1.8, `-O2`, 2026-12-26); bila berbeda sedikit karena
platform, ambang tetap berlaku (uji yang menentukan lulus/gagal).

## Keterbatasan

- Bentuk bersudut tajam (kotak, braket, lubang baut) mengalami pembulatan
  tepi oleh grid; galat volume bisa lebih besar dari bentuk halus pada
  resolusi rendah. Contoh `examples/braket.alir` (pelat 6 mm, 3 lubang baut;
  volume analitik ≈ 28.685,6 mm³) pada 48^3 terukur 28.021,9 mm³ (galat
  ≈ 2,3%); naikkan resolusi (96^3 atau lebih) untuk ketelitian lebih baik.
  Catatan perbaikan: sumbu X sempat memakai bidang radial (y,y) alih-alih
  (y,z) sehingga lubang sumbu X terlihat seperti celah; sudah diperbaiki dan
  diuji regresi di tests/unit_core.alir.
- Dinding lebih tipis dari ~1 sel grid tidak terwakili dan memicu peringatan
  `W_DINDING_TIPIS` (lihat `docs/KETEBALAN.md`). Contoh `examples/botol.alir`
  memakai dinding 5 mm + ulir 2.2 mm agar konvergen di 64^3 dan 128^3.

## Konvergensi contoh botol (Fase 9: ulir rusuk radial + fillet dasar)

| Resolusi | `h` (mm) | Volume (mm3) | Tebal min (mm) | `peringatan` |
|---|---:|---:|---:|---:|
| 32^3 | 6.7352 | 103.849,7 | 2.816 | `W_DINDING_TIPIS` (96), `W_FITUR_HALUS` (98), `W_PEGANGAN_TIPIS` (47) |
| 64^3 | 3.1869 | 198.018,0 | 4.845 | `W_FITUR_HALUS` (93) — pratinjau kasar |
| 96^3 | 2.0844 | 198.545,0 | 3.531 | `[]` |
| 128^3 | 1.5483 | 198.549,4 | 3.140 | `[]` |

Selisih volume relatif 64^3 vs 128^3 = **0,27%** (ambang uji e2e ≤ 2,5%).
Pada 64^3 kedalaman ulir 4,4 mm = 1,38 sel (<2 sel) sehingga `periksa`
menandai `W_FITUR_HALUS` dengan `resolusi_saran=93`; UI melabeli "Pratinjau
kasar" dan ekspor memakai resolusi saran. Pada 96^3 (2,11 sel) dan 128^3
(2,84 sel) peringatan hilang dan `periksa` lulus.
Kualitas objektif (`scripts/kualitas_mesh.py`): 64/96/128 memiliki 1 komponen,
genus 1, 0 tepi tak-manifold, p95 sudut normal badan 5,99°/3,96°/2,82°, dan
dimensi tinggi/diameter/radius/pegangan sesuai `@param` dalam 0,6 mm.

- Rumus toleransi dan ambang peringatan bukan batas matematis ketat; keduanya
  gerbang regresi agar perubahan masa depan tidak diam-diam merusak akurasi.
