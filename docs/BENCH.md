# BENCH — benchmark Fase 1 (v0.1)

Dihasilkan oleh `make bench` (`scripts/bench.py`) pada 2026-12-26 03:43 UTC.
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
| botol | 64^3 | 0.567 | 69.1 | 10570 | 21184 | 200773.4 | 4.021 | ya |
| botol | 128^3 | 3.323 | 68.8 | 44666 | 89356 | 201609.4 | 4.196 | ya |
| braket | 48^3 | 0.250 | 69.4 | 3388 | 6780 | 25847.0 | 5.737 | ya |
| braket | 96^3 | 0.924 | 69.6 | 14854 | 29712 | 26461.0 | 5.839 | ya |

Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),
sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.

## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)

- Waktu kompilasi + link + jalan: **17.74 dtk**
- Ukuran biner hasil (app): **296952 byte**
- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).
  Fase 2 (UI) wajib menampilkan indikator bila kompilasi ulang diperlukan; lihat
  `docs/KELAYAKAN.md` dan ADR 0001.

## Interpretasi jujur

- Tidak ada klaim "ringan" di README; gunakan angka tabel ini.
- Botol memakai dinding 5 mm + ulir 2.2 mm agar konvergen antara 64^3 dan 128^3
  (selisih volume 0,41%); dinding/fitur < 1 sel grid memicu `W_DINDING_TIPIS`.
- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB
  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`).

