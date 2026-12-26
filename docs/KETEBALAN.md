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
- **Grid kasar**: pada botol 64^3 dinding 2.5 mm lebih tipis dari sel (~3.2 mm);
  field berubah bentuk dan ketebalan tidak bermakna. Gunakan >= 96–128^3.

## Uji

- Bola padat `r=10` pada 24^3: hasil ≈ 20 mm (toleransi 1.2 mm).
- Cangkang bola `r=10`, tebal 2 mm pada 32^3: hasil harus 0.8..3.5 mm.
- Botol 128^3: `tebal_dinding_min_mm > 0` dan `periksa` lulus.

Angka ini adalah **aproksimasi**, bukan pengganti analisis dinding atau
pemeriksaan cetak penuh (Fase 5).
