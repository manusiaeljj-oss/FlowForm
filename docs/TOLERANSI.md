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

## Konvergensi contoh botol (Fase 8: profil putar + ulir helikal + busur)

| Resolusi | `h` (mm) | Volume (mm3) | Tebal min (mm) | `peringatan` |
|---|---:|---:|---:|---:|
| 32^3 | 6.7352 | 81.750,8 | 2.629 | `W_DINDING_TIPIS` (`resolusi_saran=103`) |
| 64^3 | 3.1869 | 191.471,8 | 3.334 | `[]` |
| 96^3 | 2.0844 | 192.392,7 | 4.781 | `[]` |
| 128^3 | 1.5483 | 192.303,3 | 4.528 | `[]` |

Selisih volume relatif 64^3 vs 128^3 = **0,43%** (ambang uji e2e ≤ 2,5%).
Pada 32^3 fitur ulir/pegangan lebih tipis dari sel grid sehingga volume belum
konvergen dan `periksa` gagal kode 6 dengan peringatan yang konsisten.
Sebelum Fase 8, botol memakai silinder+kerucut dan dua cincin torus (64^3:
200.773,4 mm³, 128^3: 201.609,4 mm³, selisih 0,41%); angka lama tidak berlaku
lagi untuk geometri baru. Dinding bahu kini di-offset tegak lurus 5 mm agar
tidak ada bagian dinding yang lebih tipis dari sel pada 64^3.

- Rumus toleransi dan ambang peringatan bukan batas matematis ketat; keduanya
  gerbang regresi agar perubahan masa depan tidak diam-diam merusak akurasi.
