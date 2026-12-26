# ADR 0003 — Format desain dan konvensi `@param`

- Status: diterima
- Tanggal: 2026-12-26

## Format desain

Berkas desain adalah program Alir v3.7.1 biasa (ekstensi `.alir`) yang:

1. mengimpor `lib/ff_alir.alir` (jalur relatif terhadap berkas desain);
2. membangun bentuk dengan fungsi `ff_sdf_*` (primitif, operasi, transformasi);
3. memilih bahan lewat `ff_bahan("PET")` (nama harus ada di
   `lib/unsur/material.alir`);
4. mendaftarkan simpul akar SDF lewat `ff_bentuk(root)`;
5. memanggil `keluar(ff_cli_main());` sebagai pernyataan terakhir. Panggilan ini
   membaca argumen perintah (`bangun|ukur|periksa|ekspor`) saat biner
   dijalankan dan mencetak satu baris JSON ke stdout. Desain tidak boleh
   mencetak apa pun ke stdout sebelum panggilan itu.

Contoh:

```alir
impor "../lib/ff_alir.alir";

# @param tinggi min=80 maks=300 satuan=mm
state tinggi: float = 185.0;

ff_bahan("PET");
state luar: int = ff_sdf_silinder(0.0, 0.0, 60.0, 36.5, 120.0, 2);
state akar: int = ff_sdf_cangkang(luar, 1.5);
ff_bentuk(akar);
keluar(ff_cli_main());
```

**Catatan Fase 1:** `ff_cangkang` membuat cangkang tertutup dari permukaan
(bukan botol bermulut terbuka); contoh `examples/botol.alir` memakai
kombinasi gabung/kurang untuk botol berongga dengan mulut terbuka.

Kode keluar/semua hasil perintah CLI berupa satu baris JSON di stdout:
sukses `{"ok":true,...}`; galat `{"ok":false,"galat":{"kode":...,"pesan":...,
"baris":...,"saran":...}}`. Semua kode galat stabil dan didokumentasikan di
`docs/KODE-GALAT.md`.

## Konvensi `@param`

UI Fase 2 harus dapat membaca dan menulis ulang nilai parameter di teks
sumber **tanpa mengurai seluruh Alir**. Konvensi:

- Komentar satu baris tepat di atas deklarasi `state` (boleh diselingi
  komentar lain yang juga berawalan `# @`), dengan bentuk:
  `# @param <nama> [min=<float>] [maks=<float>] [langkah=<float>] [satuan=<teks>] [grup=<teks>]`
- `<nama>` harus sama dengan nama `state` pada baris deklarasi berikutnya.
- Hanya `state` bertipe `float` atau `int` dengan literal numerik yang
  didukung untuk penulisan ulang Fase 2.
- Nilai ditulis ulang hanya pada literal di kanan `=`; komentar dan sisa
  berkas tidak berubah.
- Batas `min`/`maks` adalah rentang slider UI; tidak menggantikan validasi
  domain di inti.
- `grup=<teks>` opsional untuk mengelompokkan parameter di Parametric
  Inspector (UI mem-parse komentar dari sumber yang dikembalikan
  `/api/param`; API tidak berubah). Tanpa `grup`, parameter masuk grup "Umum".

## Keterbatasan Fase 1

- Pembaca/penulis `@param` dan API `/api/param` baru dibuat pada Fase 2;
  Fase 1 hanya menetapkan konvensi dan contoh yang mematuhinya.
- Desain yang gagal dikompilasi menghasilkan `E_KOMPILASI` dari peluncur,
  dengan pesan diagnostic compiler Alir (berkas:baris:kolom) di `pesan`.
