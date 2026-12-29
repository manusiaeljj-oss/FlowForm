# Katalog resep — permintaan → `.alir` ringkas

Semua berkas resep dirujuk ada di `lib/unsur/` dan diuji `periksa` (resolusi
48³, `lulus:true`, tanpa peringatan) oleh `tests/resep.py`. Nilai `@param` di
bawah berada dalam `min..maks` resep dan melewati pagar jepit. Salin resep
yang dipilih ke `examples/` lalu ubah `@param`; jangan mulai dari nol.

| # | Permintaan | Resep `.alir` | @param yang diubah |
|---:|---|---|---|
| 1 | Wadah pensil / silinder tinggi | `lib/unsur/wadah_silinder.alir` | `radius=24, tinggi=75, tebal_dinding=4.0` |
| 2 | Vas meja kecil | `lib/unsur/wadah_silinder.alir` | `radius=28, tinggi=60, tebal_dinding=4.5` |
| 3 | Kotak bumbu dengan tutup | `lib/unsur/wadah_kotak_tutup.alir` | `panjang_x=64, lebar_y=40, tinggi=30, tebal_dinding=4.5, celah_tutup=3.0` |
| 4 | Kotak alat tulis | `lib/unsur/wadah_kotak_tutup.alir` | `panjang_x=78, lebar_y=50, tinggi=40, tebal_dinding=5.0, celah_tutup=3.0` |
| 5 | Dudukan ponsel 6,7 inci | `lib/unsur/dudukan_ponsel.alir` | `lebar=76, tinggi_sandaran=78, sudut_sandaran=70, kedalaman_base=64, tebal=6.0` |
| 6 | Dudukan ponsel ringkas | `lib/unsur/dudukan_ponsel.alir` | `lebar=62, tinggi_sandaran=58, sudut_sandaran=60, kedalaman_base=56, tebal=6.0` |
| 7 | Kait handuk dinding | `lib/unsur/kait_dinding.alir` | `lebar_plat=48, tinggi_plat=72, tebal_plat=6.5, radius_kait=20, diameter_kait=9.0, radius_lubang=3.0` |
| 8 | Kait tas / kunci | `lib/unsur/kait_dinding.alir` | `lebar_plat=34, tinggi_plat=55, tebal_plat=5.5, radius_kait=15, diameter_kait=7.0, radius_lubang=2.2` |
| 9 | Gagang laci panjang | `lib/unsur/pegangan_ergonomis.alir` | `panjang=100, radius_maks=16, radius_lekuk=9` |
| 10 | Gagang alat tangan | `lib/unsur/pegangan_ergonomis.alir` | `panjang=78, radius_maks=13.5, radius_lekuk=9.5` |
| 11 | Penjepit kabel 6 mm | `lib/unsur/penjepit_kabel.alir` | `radius_dalam=6.0, tebal_dinding=5.0, tinggi=12, celah_buka=5.5, radius_lubang=2.5` |
| 12 | Penjepit kabel 12 mm | `lib/unsur/penjepit_kabel.alir` | `radius_dalam=8.5, tebal_dinding=6.5, tinggi=16, celah_buka=7.0, radius_lubang=3.0` |
| 13 | Pot sukulen kecil | `lib/unsur/pot_tanaman.alir` | `diameter_atas=52, diameter_bawah=34, tinggi=40, tebal_dinding=4.0, radius_lubang=1.8, jumlah_lubang=3` |
| 14 | Pot tanaman sedang | `lib/unsur/pot_tanaman.alir` | `diameter_atas=70, diameter_bawah=44, tinggi=68, tebal_dinding=5.0, radius_lubang=2.5, jumlah_lubang=5` |
| 15 | Tempat sikat / alat dapur | `lib/unsur/wadah_silinder.alir` | `radius=34, tinggi=55, tebal_dinding=5.0` |
| 16 | Kotak komponen kecil | `lib/unsur/wadah_kotak_tutup.alir` | `panjang_x=60, lebar_y=38, tinggi=28, tebal_dinding=4.2, celah_tutup=2.8` |

## Contoh kustom (bila resep tidak cocok)

### Gantungan kunci berlubang
```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 20.0, 12.0, 2.0, 1.5);
state a: int = ff_sdf_lubang(b, 14.0, 0.0, 0.0, 3.0, 12.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### Flensa 4 lubang
```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("aluminium");
state d: int = ff_sdf_silinder(0.0, 0.0, 0.0, 18.0, 8.0, 2);
state h: int = ff_sdf_pola_melingkar(ff_sdf_silinder(12.0, 0.0, 0.0, 2.5, 20.0, 2), 4);
state a: int = ff_sdf_lubang(ff_sdf_kurang(d, h), 0.0, 0.0, 0.0, 4.0, 20.0);
ff_bentuk(a);
keluar(ff_cli_main());
```
