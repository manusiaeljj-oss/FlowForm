# BENCH — benchmark Fase 1 (v0.1)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-26 03:17 UTC.
Angka bergantung mesin; jalankan ulang untuk mesin Anda.

## Mesin dan toolchain

- Platform: `Android-12-aarch64-64bit`
- Arsitektur: `aarch64`
- CPU: tidak diketahui
- Jumlah CPU: 8
- CC: `clang version 21.1.8`
- Alir: `3.7.1` (`alir 3.7.1`)
- Python: `3.14.10`

## Perintah

```sh
make toolchain
make bench
# atau langsung:
./bin/flowform ukur examples/botol.alir --resolusi 64
./bin/flowform ukur examples/botol.alir --resolusi 128
./bin/flowform ukur examples/braket.alir --resolusi 48
./bin/flowform ukur examples/braket.alir --resolusi 96
```

## Waktu bangun mesh (kompilasi desain di-cache, tidak dihitung)

| Contoh | Resolusi | Waktu (dtk) | MaxRSS (MB) | Titik | Segitiga | Volume (mm3) | Tebal min (mm) | Tertutup |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| botol | 64^3 | 0.590 | 69.1 | 9748 | 19072 | 48438.7 | 1.076 | ya |
| botol | 128^3 | 3.365 | 68.4 | 45182 | 90428 | 104701.9 | 0.579 | ya |
| braket | 48^3 | 0.274 | 69.2 | 3388 | 6780 | 25847.0 | 5.737 | ya |
| braket | 96^3 | 0.970 | 69.1 | 14854 | 29712 | 26461.0 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **16.42 dtk**
- Ukuran biner hasil (app): **295280 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  Fase 2 (UI) wajib menampilkan indikator bila kompilasi ulang diperlukan; lihat
  `docs/KELAYAKAN.md` dan ADR 0001.

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 2.5 mm. Pada 64^3 sel grid lebih besar dari dinding,
  sehingga volume/ketebalan belum konvergen; 128^3 adalah acuan contoh botol.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`).

