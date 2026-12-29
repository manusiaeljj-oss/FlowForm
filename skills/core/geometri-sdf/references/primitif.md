# Referensi primitif & operasi SDF Flowform

Semua koordinat mm, Z ke atas. Blok bertanda `# uji` dibangun dan diperiksa
`periksa` di CI (`tests/skills.sh`). Batas adalah anjuran parameter wajar;
parameter ekstrem tetap dijepit/divalidasi oleh desain pemanggil.

## Primitif

### `ff_sdf_bola(cx, cy, cz, r) -> int`
Batas: `r > 0`; pusat di dalam kotak pembatas.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_bola(0.0, 0.0, 0.0, 12.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_kotak(cx, cy, cz, hx, hy, hz) -> int`
Batas: `hx,hy,hz > 0` (setengah-ukuran, bukan ukuran penuh).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_kotak(0.0, 0.0, 0.0, 16.0, 12.0, 8.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_silinder(cx, cy, cz, r, tinggi, sumbu) -> int`
Batas: `r > 0`, `tinggi > 0`, `sumbu` 0=x/1=y/2=z.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_silinder(0.0, 0.0, 0.0, 10.0, 24.0, 2);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_kerucut(cx, cy, cz, r1, r2, tinggi, sumbu) -> int`
Batas: `r1,r2 >= 0`, `tinggi > 0`; `r1` di ujung -tinggi/2, `r2` di +tinggi/2.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_kerucut(0.0, 0.0, 0.0, 12.0, 5.0, 24.0, 2);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_kapsul(ax, ay, az, bx, by, bz, r) -> int`
Batas: `r > 0`; panjang segmen wajar (>0).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_kapsul(-10.0, 0.0, 0.0, 10.0, 0.0, 0.0, 5.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_torus(cx, cy, cz, R, r, sumbu) -> int`
Batas: `R > 0`, `0 < r < R`, `sumbu` 0/1/2.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_torus(0.0, 0.0, 0.0, 12.0, 4.0, 2);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_kotak_bulat(cx, cy, cz, hx, hy, hz, r) -> int` (alias `ff_sdf_bulat_tepi_kotak`)
Batas: `hx,hy,hz > 0`; `0 <= r <= 0.98 * min(hx,hy,hz)` (otomatis dijepit).
Ini cara utama membuat tepi bulat (fillet) tanpa mengubah ukuran luar.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 16.0, 12.0, 8.0, 3.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_fillet(a, r) -> int` / `ff_sdf_bulat_tepi(a, r)`
Batas: `r > 0`. Untuk simpul kotak → kotak_bulat dengan radius tetap; bentuk
lain → offset keluar (pembulatan tepi cembung, memperbesar r).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state k: int = ff_sdf_kotak(0.0, 0.0, 0.0, 14.0, 10.0, 7.0);
state a: int = ff_sdf_fillet(k, 2.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_kotak_chamfer(cx, cy, cz, hx, hy, hz, c) -> int` (alias `ff_sdf_chamfer_kotak`)
Batas: `hx,hy,hz > 0`; `0 <= c <= 0.9 * min(hx,hy,hz)` (otomatis dijepit).
Chamfer 45° pada 12 rusuk.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_kotak_chamfer(0.0, 0.0, 0.0, 16.0, 12.0, 8.0, 2.5);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_chamfer(a, c) -> int`
Batas: `c > 0`; kotak → chamfer presisi; bentuk lain → inset seragam via offset.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state k: int = ff_sdf_kotak(0.0, 0.0, 0.0, 14.0, 10.0, 7.0);
state a: int = ff_sdf_chamfer(k, 2.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_revolve_profil(profil, jumlah) -> int`
Batas: daftar `(r,z)` tertutup, `3 <= jumlah <= 256`, `jumlah*2 <= panjang daftar`;
r ≥ 0, sumbu putar Z.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state p: daftar_float = daftar_f_baru();
daftar_f_dorong(p, 0.0); daftar_f_dorong(p, 0.0);
daftar_f_dorong(p, 10.0); daftar_f_dorong(p, 0.0);
daftar_f_dorong(p, 10.0); daftar_f_dorong(p, 24.0);
daftar_f_dorong(p, 0.0); daftar_f_dorong(p, 24.0);
state a: int = ff_sdf_revolve_profil(p, 4);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_ulir(cx, cy, z_mulai, z_akhir, r, pitch, kedalaman, tebal) -> int`
Batas: `r,pitch,kedalaman,tebal > 0`, `z_akhir > z_mulai`; kedalaman ≥ 2 sel,
`tebal < pitch`; berporos Z. Gigi lebih kecil dari 2 sel → `W_FITUR_HALUS`.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_silinder(0.0, 0.0, 20.0, 10.0, 40.0, 2);
state u: int = ff_sdf_ulir(0.0, 0.0, 8.0, 34.0, 10.0, 10.0, 4.0, 6.0);
state a: int = ff_sdf_gabung(b, u);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_busur(cx, cy, cz, R, r, sumbu, sudut_mulai, sudut_akhir) -> int`
Batas: `R > 0`, `0 < r < R`, sudut derajat; ujung dibulatkan. Diameter tabung
`2r` ≥ 3 sel atau `W_PEGANGAN_TIPIS`.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_busur(0.0, 0.0, 0.0, 12.0, 4.0, 2, 0.0, 270.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

## Operasi & pola

### `ff_sdf_gabung(a,b)`, `ff_sdf_kurang(a,b)`, `ff_sdf_irisan(a,b)`, `ff_sdf_gabung_halus(a,b,k)`
Batas: simpul valid; `k >= 0` (0 = gabung biasa; 1–4 mm untuk sambungan halus).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state a: int = ff_sdf_bola(-8.0, 0.0, 0.0, 9.0);
state b: int = ff_sdf_bola(8.0, 0.0, 0.0, 9.0);
state r: int = ff_sdf_kurang(ff_sdf_gabung_halus(a, b, 4.0), ff_sdf_bola(0.0, 0.0, 0.0, 3.0));
ff_bentuk(r);
keluar(ff_cli_main());
```

### `ff_sdf_cangkang(a, tebal) -> int`
Batas: `tebal > 0`; kulit **tertutup** `|d| - tebal/2` (rongga di dalam).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_bola(0.0, 0.0, 0.0, 14.0);
state a: int = ff_sdf_cangkang(b, 6.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_cangkang_terbuka(a, tebal, sumbu) -> int`
Batas: `tebal > 0`, `sumbu` 0/1/2 (muka terbuka di arah +sumbu); dinding ≥ 2 sel.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 18.0, 14.0, 10.0, 2.5);
state a: int = ff_sdf_cangkang_terbuka(b, 5.0, 2);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_offset(a, jarak)`
Batas: jarak mm (positif memperbesar, negatif memperkecil); jaga bentuk tidak
hilang.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_bola(0.0, 0.0, 0.0, 10.0);
state a: int = ff_sdf_offset(b, 2.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_cermin(a, sumbu) -> int`
Batas: `sumbu` 0/1/2; cermin terhadap bidang melalui origin (0,0,0).

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(10.0, 0.0, 0.0, 5.0, 4.0, 4.0, 1.5);
state a: int = ff_sdf_cermin(b, 0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_pola_linear(a, n, jarak) -> int`
Batas: `1 <= n <= 64`, jarak ≠ 0; n salinan sepanjang X terpusat di 0.
Salinan harus saling menempel/beririsan bila ingin satu benda.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 3.0, 3.0, 3.0, 1.0);
state a: int = ff_sdf_pola_linear(b, 3, 5.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_pola_melingkar(a, n) -> int`
Batas: `1 <= n <= 64`; memutar salinan keliling Z di origin. Letakkan benih di
luar sumbu (x = radius pola) bila ingin cincin.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(6.0, 0.0, 0.0, 3.5, 3.5, 3.0, 1.0);
state a: int = ff_sdf_pola_melingkar(b, 6);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_lubang(a, px, py, pz, radius, kedalaman)` / `ff_sdf_lubang_sumbu(..., sumbu)`
Batas: `radius > 0`, `kedalaman > 0`; memotong silinder berpusat `(px,py,pz)`
(sumbu Z untuk `lubang`). Panjangkan kedalaman agar menembus dinding.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 18.0, 14.0, 8.0, 2.0);
state a: int = ff_sdf_lubang(b, 0.0, 0.0, 0.0, 5.0, 30.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_rusuk(a, px, py, pz, hx, hy, hz)` / `ff_sdf_penguat(...)`
Batas: `hx,hy,hz > 0`; menambah balok penguat, pastikan beririsan dengan badan.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak(0.0, 0.0, 0.0, 16.0, 4.0, 8.0);
state a: int = ff_sdf_rusuk(b, 14.0, 0.0, 0.0, 6.0, 2.0, 2.0);
ff_bentuk(a);
keluar(ff_cli_main());
```

### `ff_sdf_geser`, `ff_sdf_putar`, `ff_sdf_skala`, `ff_sdf_ulang`, `ff_batas`
Batas: `putar(a,sumbu,sudut,px,py,pz)` derajat CCW; `skala` non-uniform hanya
aproksimasi jarak (gunakan faktor dekat 1 atau sumbu seragam); `ulang` grid
nx,ny,nz ≥ 1; `ff_batas(minx,miny,minz,maxx,maxy,maxz)` harus min < maks.

```alir
# uji
impor "../lib/ff_alir.alir";
ff_bahan("PET");
state b: int = ff_sdf_kotak_bulat(0.0, 0.0, 0.0, 12.0, 8.0, 6.0, 2.0);
state p: int = ff_sdf_putar(b, 2, 30.0, 0.0, 0.0, 0.0);
state a: int = ff_sdf_geser(p, 2.0, 0.0, 0.0);
ff_bentuk(a);
keluar(ff_cli_main());
```
