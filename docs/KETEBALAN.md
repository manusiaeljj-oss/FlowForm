# Ketebalan dinding minimum — aproksimasi Fase 1

Fungsi: `ff_mesh_tebal_min(root, jumlah_sampel, kedalaman_maks)` di
`lib/src/50_mesh.alir`; dipanggil CLI dengan 192 sampel dan batas 50 mm.

## Algoritma

1. Ambil `jumlah_sampel` titik verteks mesh secara merata menurut indeks.
2. Hitung gradien SDF dengan beda hingga tengah (`eps = max(0.001, 0.01*h)`).
3. Berjalan ke dalam sepanjang `-gradien` dengan langkah `dt = clamp(0.25*h, 0.02, 0.5)` mm.
4. Berhenti saat SDF kembali `>= 0`; panjang lintasan adalah ketebalan lokal
   (interpolasi linear pada langkah terakhir).
5. Nilai minimum di seluruh sampel dilaporkan; bila tidak ada lintasan yang
   keluar sebelum `kedalaman_maks`, hasil = `kedalaman_maks` (batas atas).
6. Sampel yang langsung keluar pada langkah pertama dilewati (dapat terjadi
   pada verteks tajam/derau).

## Galat yang diketahui

- **Resolusi langkah**: `±dt` (hingga 0.5 mm pada grid kasar).
- **Gradien beda hingga**: normal tidak eksak di dekat tepi tajam.
- **SDF bukan jarak eksak**: kerucut memakai field implisit `max(lateral, cap)`
  dan skala non-uniform hanya diskalakan `min |s|`; arah gradien bisa miring.
- **Sampling titik**: hanya 192 verteks; fitur tipis lokal bisa terlewat atau
  justru terdeteksi sebagai minimum.
- **Grid kasar**: dinding/fitur yang lebih tipis dari ukuran sel `h` tidak
  terwakili; ketebalan yang terdeteksi bisa jauh di bawah nominal atau hilang.
  Contoh: botol lama berdinding 2.5 mm pada 64^3 (h ≈ 3.2 mm) menghasilkan
  volume kurang dari setengah nilai konvergen dan ketebalan 0.58–1.08 mm.
  Contoh `examples/botol.alir` sekarang memakai dinding 5 mm yang di-offset
  tegak lurus di bahu S-curve, fillet dasar 6 mm, ulir rusuk helikal radial
  (pitch 11,0 mm, kedalaman 4,4 mm, lebar 7,7 mm) dan pegangan busur radius
  7 mm. Pada 64^3 kedalaman ulir 1,38 sel → `W_FITUR_HALUS` (pratinjau kasar,
  saran 93); 96^3/128^3 lolos tanpa peringatan (tebal min terukur 3,531 mm /
  3,140 mm).

## Peringatan `W_DINDING_TIPIS` (sejak perbaikan konvergensi)

CLI menghitung `rasio = tebal_min / h` (h = `M_H`). Bila `tebal_min > 0` dan
`rasio < 1.0`, JSON semua perintah memuat:

```json
"peringatan":[{"kode":"W_DINDING_TIPIS",
  "pesan":"ketebalan minimum lebih kecil dari ukuran sel grid; ...",
  "tebal_min_mm":0.326,"sel_mm":1.2368,"rasio_tebal_sel":0.2635,
  "resolusi_saran":114}]
```

- `resolusi_saran = ceil(resolusi * 1.25 * h / tebal_min)`, dijepit ke
  `[resolusi, 160]`.
- Bila `peringatan` tidak kosong, `periksa` mengembalikan `lulus:false` dan
  kode keluar 6; `pemeriksaan.tanpa_peringatan_dinding_tipis` bernilai false.
- Tanpa peringatan, `peringatan` tetap ada sebagai array kosong `[]`.
- Warning ini berbasis pengukuran aproksimatif; ia menandai risiko
  under-resolusi, bukan sertifikat kualitas cetak.

## Peringatan fitur di bawah resolusi (Fase 9)

Selain `W_DINDING_TIPIS` (`tebal_min < 1 sel`), `periksa`/`ukur` memindai
simpul graf SDF dan memberi peringatan dengan `resolusi_saran`:

- `W_FITUR_HALUS` — kedalaman simpul ulir (`jenis 18`) < 2 sel grid;
  `resolusi_saran = ceil(resolusi * 2 * h / kedalaman)`, dijepit ke `[res,160]`.
- `W_PEGANGAN_TIPIS` — diameter simpul busur/pegangan (`jenis 19`, `2*r`) < 3
  sel grid; `resolusi_saran = ceil(resolusi * 3 * h / diameter)`, dijepit.

Bila salah satu muncul, `lulus` bernilai false dan `periksa` keluar kode 6.
Default botol 64^3 memicu `W_FITUR_HALUS` (`ukuran_mm=4,4`,
`resolusi_saran=93`); 96^3/128^3 tidak. `tebal_pegangan=3` pada 64^3 memicu
`W_PEGANGAN_TIPIS` (`ukuran_mm=6`, `resolusi_saran=102`), dan `tebal_ulir=1`
memicu `W_FITUR_HALUS` (`ukuran_mm=2`, `resolusi_saran` dijepit 160).

## Uji

- Bola padat `r=10` pada 24^3: hasil ≈ 20 mm (toleransi 1.2 mm).
- Cangkang bola `r=10`, tebal 2 mm pada 32^3: hasil harus 0.8..3.5 mm.
- `tests/fixtures/tipis.alir` (cangkang bola `r=12`, tebal 0.6 mm): pada 24^3
  memunculkan `W_DINDING_TIPIS` dengan `resolusi_saran=114`; `periksa` gagal
  kode 6; pada 96^3 peringatan hilang dan `lulus:true`.
- Botol 32^3/64^3/96^3/128^3: 64^3/96^3/128^3 tertutup & manifold tanpa sisi
  batas; 32^3 memicu tiga peringatan; 64^3 memicu `W_FITUR_HALUS` (93),
  96^3/128^3 `[]`; selisih volume 64^3 vs 128^3 terukur 0,27% (ambang uji e2e
  ≤ 2,5%).
- `periksa` botol dengan `tebal_pegangan=3` atau `tebal_ulir=1` gagal kode 6
  dengan peringatan spesifik dan `resolusi_saran` sesuai rumus.

Angka ini adalah **aproksimasi**, bukan pengganti analisis dinding atau
pemeriksaan cetak penuh (Fase 5).
