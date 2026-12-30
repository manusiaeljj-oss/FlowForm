# EVAL-AGEN — evaluasi penggunaan agen dengan MCP Flowform

Dokumen ini adalah **data, bukan gerbang CI**. Jalankan tugas secara manual
dengan agen pilihan pengguna (OpenCode/Claude Code) yang terhubung ke
`flowform mcp --proyek <dir>`. Jangan mengarang hasil; isi kolom hanya dari
eksekusi nyata. Kolom kosong berarti belum dijalankan.

## Demo nyata OpenCode (2026-12-27)

- Lingkungan: Termux aarch64, `opencode v2.6.1`, `flowform agen pasang
  opencode --proyek <demo> --ya` (konfigurasi `opencode.jsonc` +
  `.opencode/skills`), proyek demo berisi `lib/ff_alir.alir` dan
  `examples/braket.alir` (salinan).
- Perintah: `opencode run --auto --format json "Gunakan perangkat MCP flowform
  ... ubah @param panjang menjadi 110 dan lebar menjadi 50, lalu jalankan
  bangun, ukur, dan periksa sampai lulus ..."`.
- Hasil: **berhasil tanpa bantuan**; agen memanggil MCP berurutan:
  `baca_berkas` → `atur_param` (`panjang` 80→110, `lebar` 40→50) → `bangun`
  (resolusi 48, 13.324 ms) → `ukur` (240 ms) → `periksa` (214 ms,
  `lulus:true`). Tidak ada perintah shell yang dipakai agen.
- Berkas akhir: `state panjang: float = 110.0; state lebar: float = 50.0;`
  (hash sebelum `f529d94a…`, sesudah `e6cb088d…`).
- Metrik akhir (`ukur`/`periksa`): volume 43.529,133677 mm³, massa
  117,528661 g (aluminium), luas permukaan 16.869,761207 mm², tebal dinding
  minimum 5,6062 mm, 2.620 titik, 5.248 segitiga, 0 sisi batas/tak-manifold,
  `lulus:true` tanpa peringatan dinding tipis.
- Jumlah panggilan perangkat: 5; iterasi perbaikan: 0; galat: 0.
- Bukti lokal: `docs/screens/aktivitas-opencode-demo.jsonl` (salinan
  `.flowform/aktivitas.jsonl`) dan `docs/screens/opencode-demo.log`
  (transkrip JSON OpenCode). Catatan jujur: tangkapan layar UI untuk demo ini
  tidak diambil di Termux (tidak ada peramban terpasang); panel Aktivitas Agen
  diuji Playwright di CI (`tests/web/playwright_agen.mjs`, artefak
  `docs-screens`).

## Kasus pratinjau visual (Fase 9 C3)

Selain angka `ukur`/`periksa`, agen dapat memeriksa bentuk secara visual:

1. Setelah `bangun`, panggil perangkat MCP `pratinjau` (`{}`) — tanpa argumen.
2. Server merender PNG isometrik 640×480 dari mesh terakhir ke
   `.flowform/pratinjau/mesh.png` (software C deterministik, tanpa browser) dan
   mengembalikan `{ok, path, lebar, tinggi, byte, sha256}`.
3. Agen membaca berkas PNG tersebut dengan alat tampilan gambarnya, lalu
   membandingkannya dengan tujuan desain (proporsi tinggi/lebar, ulir leher,
   pegangan, lubang, simetri). Bila `ukur`/`periksa` memberi
   `W_FITUR_HALUS`/`W_PEGANGAN_TIPIS`, naikkan resolusi sesuai
   `resolusi_saran` sebelum menilai detail halus.
4. Perangkat ini hanya membaca mesh dan menulis PNG di `.flowform` proyek;
   tidak ada jalur argumen bebas dan tautan simbolik keluar ditolak.

Bila MCP tidak tersedia, siklus CLI setara: `flowform bangun ... --keluar out/
--json` → `flowform ukur ... --json` → `flowform periksa ... --json` →
`flowform pratinjau ... --keluar out/ --json`; jangan memakai shell bebas untuk
mengubah berkas proyek (lihat skill `agen-mcp` dan `docs/KEAMANAN.md`).

Status: perangkat + PNG deterministik + sandbox diuji otomatis di
`tests/mcp/uji_06_pratinjau.py` dan job CI `mcp`; hash PNG GCC vs Clang
dibandingkan di job `determinisme` (lewat `scripts/hash-contoh.sh`). Penggunaan
langsung dengan OpenCode/Claude Code dicatat pada bagian evaluasi 10 tugas di
bawah ini.

## Evaluasi 10 tugas baku — sebelum vs sesudah Fase 10 A+B (2026-12-30)

- **Lingkungan:** Termux aarch64, `opencode v2.6.1`, satu model untuk semua
  20 eksekusi final: `opencode/nemotron-3.5-lightning-free`. Percobaan model
  lain yang gagal karena kuota/limit tidak dipakai sebagai bukti.
- **Ref:** `sebelum` = `8a2565c` (sebelum PR #42 `pustaka-bentuk` dan PR #43
  `skill-desain`); `sesudah` = `57bbf31` (`main` setelah kedua PR).
- **Cara:** `scripts/eval-agen.sh` membuat proyek bersih dari `git archive
  <ref>` di luar repo untuk tiap tugas, memasang konfigurasi agen, menjalankan
  `opencode run --auto --archived --format json --model ...` dengan batas
  `--waktu 480` detik, lalu **memverifikasi sendiri** dengan `bin/flowform
  periksa` (mulai resolusi 48; mengikuti `resolusi_saran` bila ada peringatan)
  dan merender PNG lewat `bangun` + `pratinjau`. Tidak ada berkas desain yang
  disunting manusia. Verifikasi independen inilah yang menentukan kolom
  "Berhasil tanpa bantuan?".
- **Ringkasan:** lulus `periksa` tanpa peringatan: **sebelum 7/10, sesudah
  7/10**. Rata-rata rubrik visual (8 PNG yang tersedia per fase): **sebelum
  3,00 → sesudah 2,75 (turun 0,25)**. Ambang ≥7/10 terpenuhi, tetapi syarat
  "rata-rata rubrik naik" **tidak terpenuhi**; hasil ini dilaporkan apa adanya.
  Pada 6 tugas yang punya PNG di kedua fase (01–05, 08), rata-ratanya juga
  turun: 3,17 → 2,67.
- **Catatan MCP (penting):** model hampir selalu memakai alat native OpenCode
  (`shell`, `read`, `write`, `edit`, `execute`) dan mengabaikan instruksi
  memakai MCP. Panggilan MCP (`aktivitas.jsonl`) = 0 untuk 19 dari 20 tugas;
  hanya tugas 03 sesudah yang memakai MCP (18 panggilan). Karena itu `iterasi`
  berbasis edit MCP (`tulis_berkas + atur_param − 1`) = 0 di semua tugas;
  sebagai proksi ditampilkan jumlah alat native dan jumlah `periksa`
  lulus/gagal yang terbaca dari transkrip OpenCode. Jadi evaluasi ini mengukur
  hasil desain, **bukan** kepatuhan memakai MCP.
- **Catatan waktu/kuota:** batas 480 detik tidak selalu efektif menghentikan
  proses anak OpenCode; beberapa tugas dihentikan manual dan verifikasi tetap
  dijalankan. Perangkat juga sempat sleep/doze sehingga durasi wall membengkak.
  Kuota model free (HTTP 429 `FreeUsageLimitError`) memotong beberapa retry;
  detail per tugas ada di catatan bawah tabel. `durasi_s` mencakup waktu agen
  plus verifikasi/bangun/pratinjau harness.

### Hasil sebelum (ref `8a2565c`)

| # | Tugas | Berhasil tanpa bantuan? | Resolusi lulus | Galat/peringatan | Panggilan MCP | Iterasi (MCP) | Alat native | `periksa` L/G di transkrip | Durasi (dtk) |
|---:|---|---|---:|---|---:|---:|---:|---|---:|
| 1 | Botol 500 ml | Ya | 160 | — (res 48 belum lulus) | 0 | 0 | 34 | 3/4 | 324,6 |
| 2 | Braket L 4 lubang M4 | Ya | 48 | — | 0 | 0 | 16 | 1/0 | 119,3 |
| 3 | Vas bergelombang | Ya | 62 | — (res 48 belum lulus) | 0 | 0 | 39 | 3/2 | 386,8 |
| 4 | Gantungan kunci | Ya\* | 48 | — | 0 | 0 | 54 | 3/1 | 483,1 |
| 5 | Kotak dengan tutup | Ya | 48 | — | 0 | 0 | 24 | 3/0 | 188,5 |
| 6 | Dudukan ponsel | Tidak | — | `E_KOMPILASI` (E2002 baris 42) | 0 | 0 | 19 | 0/0 | 160,0 |
| 7 | Roda gigi spur | Ya | 48 | — | 0 | 0 | 29 | 1/1 | 310,8 |
| 8 | Pot bunga | Ya | 48 | — | 0 | 0 | 22 | 1/0 | 197,4 |
| 9 | Flensa | Tidak | — | `E_KOMPILASI` (E2002 baris 25) | 0 | 0 | 21 | 0/0 | 185,2 |
| 10 | Casing sensor | Tidak† | — | `berkas_desain_tidak_ada` (retry 429); attempt 0: `W_DINDING_TIPIS` 0,7352 mm | 0 | 0 | 0 | 0/0 | 3,0 |

\* Lulus verifikasi independen, tetapi OpenCode melewati batas 480 dtk
(`timeout: true`, `opencode_rc: 143`); desain sudah ditulis sebelum dihentikan.
† JSON final menyimpan attempt 1 yang berhenti 3 dtk karena HTTP 429
`FreeUsageLimitError` sebelum menulis berkas. Attempt 0 (484 dtk) menghasilkan
`examples/eval_10_casing-sensor.alir` + PNG yang sah, tetapi gagal `periksa`
dengan `W_DINDING_TIPIS` (tebal minimum 0,7352 mm, saran resolusi 123).
`hasil-sebelum.json` tidak mereferensikan PNG attempt 0; berkasnya tetap
disimpan sebagai `docs/bukti/eval/sebelum-10-casing-sensor.png` dan diberi
tanda di tabel rubrik. Retry tugas 06 dan 09 juga pernah terkena 429 pada
attempt terakhir, tetapi kedua attempt sama-sama gagal kompilasi.

### Hasil sesudah (ref `57bbf31`)

| # | Tugas | Berhasil tanpa bantuan? | Resolusi lulus | Galat/peringatan | Panggilan MCP | Iterasi (MCP) | Alat native | `periksa` L/G di transkrip | Durasi (dtk) |
|---:|---|---|---:|---|---:|---:|---:|---|---:|
| 1 | Botol 500 ml | Ya | 103 | — (res 48 belum lulus) | 0 | 0 | 40 | 1/2 | 408,6 |
| 2 | Braket L 4 lubang M4 | Ya\* | 48 | — | 0 | 0 | 33 | 2/0 | 483,1 |
| 3 | Vas bergelombang | Ya‡ | 48 | — (final); log MCP: 5 `waktu_habis`, 3 `E_KOMPILASI`, 3 `W_DINDING_TIPIS` | 18 | 0 | 35 | 0/3 | 4068,2 |
| 4 | Gantungan kunci | Ya | 75 | — (res 48 belum lulus) | 0 | 0 | 28 | 2/1 | 202,1 |
| 5 | Kotak dengan tutup | Ya | 48 | — | 0 | 0 | 20 | 1/0 | 211,9 |
| 6 | Dudukan ponsel | Ya | 48 | — | 0 | 0 | 19 | 1/0 | 148,7 |
| 7 | Roda gigi spur | Tidak | — | output `periksa` kosong (rc 0 tanpa JSON); desain tanpa `keluar(ff_cli_main())` | 0 | 0 | 26 | 0/0 | 757,7 |
| 8 | Pot bunga | Tidak | — | `W_DINDING_TIPIS` (res 48 & 160 rc 6; dinding < 0,5 mm) | 0 | 0 | 24 | 0/0 | 1479,3 |
| 9 | Flensa | Ya§ | 48 | — | 0 | 0 | 29 | 0/0 | 491,1 |
| 10 | Casing sensor | Tidak | — | `E_MESH_KOSONG` | 0 | 0 | 32 | 0/0 | 493,9 |

\* Lulus verifikasi independen meski OpenCode dihentikan karena `timeout: true`
(`opencode_rc: 143`, durasi 483,1 dtk).
‡ OpenCode dihentikan manual (`kill -9`, `opencode_rc: -9`, `timeout: false`)
setelah 4068 dtk; desain final lolos verifikasi independen.
§ `opencode_rc: 143` tetapi `timeout: false`; desain final lolos verifikasi
independen. Tugas 07, 08, dan 10 juga berakhir dengan `opencode_rc: 143`;
tugas 07 dan 08 ditandai timeout, tugas 10 tidak.

**Selesai normal (`opencode_rc: 0`) dan lulus:** sebelum 6/10 (01, 02, 03, 05,
07, 08); sesudah 4/10 (01, 04, 05, 06). Sisanya lulus lewat verifikasi
independen setelah timeout/terminasi. Angka ini dicatat terpisah agar tidak
tertukar dengan jumlah "lulus `periksa`".

### Rubrik visual 1–5 dari PNG `pratinjau`

Skala: **5** sangat dikenali, proporsi/fitur sesuai brief, layak cetak;
**4** dikenali, fitur utama sesuai, cacat kecil; **3** dikenali tetapi ada
fitur utama yang hilang/kasar; **2** hanya samar-samar menyerupai, cacat besar;
**1** tidak dikenali/objek salah; **—** tidak ada PNG (gagal kompilasi/mesh/
output kosong). Penilaian dilakukan dari PNG 640×480 di
`docs/bukti/eval/`.

| # | Tugas | Sebelum | Sesudah | Catatan visual |
|---:|---|---|---|---|
| 1 | Botol | 4 — [PNG](bukti/eval/sebelum-01-botol.png) | 4 — [PNG](bukti/eval/sesudah-01-botol.png) | Dua-duanya botol berleher ulir + pegangan; pegangan sesudah lebih bongsor, tetap dikenali. |
| 2 | Braket L | 4 — [PNG](bukti/eval/sebelum-02-braket.png) | 3 — [PNG](bukti/eval/sesudah-02-braket.png) | Sebelum: 4 lubang terlihat (2+2). Sesudah: hanya 3 lubang; satu lubang pelat tegak tidak dikurangkan di kode. |
| 3 | Vas | 1 — [PNG](bukti/eval/sebelum-03-vas.png) | 2 — [PNG](bukti/eval/sesudah-03-vas.png) | Sebelum: bingkai segi empat datar, bukan vas. Sesudah: silinder tertutup polos, tanpa bukaan atas dan tanpa gelombang. |
| 4 | Gantungan kunci | 2 — [PNG](bukti/eval/sebelum-04-gantungan-kunci.png) | 3 — [PNG](bukti/eval/sesudah-04-gantungan-kunci.png) | Sebelum: pelat + cincin-C raksasa terpisah. Sesudah: pelat tebal bertakik dengan lubang kasar; dikenali sebagai blanko gantungan kunci. |
| 5 | Kotak | 4 — [PNG](bukti/eval/sebelum-05-kotak.png) | 2 — [PNG](bukti/eval/sesudah-05-kotak.png) | Sebelum: kotak dengan pelat tutup terpisah di atas. Sesudah: kotak tertutup polos tanpa celah/tutup; variabel `lip` dihitung tetapi tidak dipakai. |
| 6 | Dudukan ponsel | — | 3 — [PNG](bukti/eval/sesudah-06-dudukan-ponsel.png) | Sebelum gagal kompilasi. Sesudah: bidang miring dengan bibir depan, dikenali sebagai dudukan; tepi bergerigi. |
| 7 | Roda gigi | 2 — [PNG](bukti/eval/sebelum-07-roda-gigi.png) | — | Sebelum: cakram tebal berlubang poros tanpa gigi terlihat. Sesudah gagal (tanpa output JSON/PNG). |
| 8 | Pot | 4 — [PNG](bukti/eval/sebelum-08-pot.png) | 2 — [PNG](bukti/eval/sesudah-08-pot.png) | Sebelum: pot kerucut berongga bersih (lubang drainase tidak terlihat dari sudut ini). Sesudah: bibir atas bergerigi dan dinding sangat tipis. |
| 9 | Flensa | — | 3 — [PNG](bukti/eval/sesudah-09-flensa.png) | Sebelum gagal kompilasi. Sesudah: flensa dengan lubang tengah dan 3 lubang baut terlihat; pola 4 lubang pada pitch circle tidak terbaca jelas, permukaan kasar. |
| 10 | Casing sensor | 3† — [PNG](bukti/eval/sebelum-10-casing-sensor.png) | — | Sebelum†: casing dengan tutup overhang dan dua slot vertikal terlihat; dinding tipis 0,7352 mm. Sesudah: `E_MESH_KOSONG`, tanpa PNG. |

**Rata-rata rubrik visual:** sebelum **3,00** (24/8 PNG), sesudah **2,75**
(22/8 PNG) → **turun 0,25**. Pada 6 tugas berpasangan (01–05, 08): sebelum
3,17 → sesudah 2,67. † Skor tugas 10 sebelum berasal dari PNG attempt 0
sebagaimana dijelaskan di atas; tanpa PNG itu rata-rata sebelum tetap 3,00
(21/7).

### Galat tersering dan saran perbaikan

| # | Tugas | Yang teramati | Saran perbaikan |
|---:|---|---|---|
| 1 | Botol | Lulus dua fase; butuh res 160 (sebelum) / 103 (sesudah). | Pertahankan resep/rasio; periksa ulir dan sambungan pegangan di PNG sebelum menaikkan resolusi. |
| 2 | Braket L | Regresi sesudah: 4 → 3 lubang; kode hanya mengurangi `lubang_tegak_1`. | Tambahkan checklist jumlah fitur (4 lubang) dan verifikasi tampak atas/depan; pastikan semua fitur dikurangkan. |
| 3 | Vas | Sebelum salah bentuk (bingkai); sesudah silinder tertutup tanpa gelombang. | Gunakan resep wadah silinder/profil revolve, buka bagian atas, beri modulasi radial, dan cek PNG sampai bentuk terbaca. |
| 4 | Gantungan kunci | Sebelum cincin-C besar terpisah; sesudah pelat bertakik dengan lubang rusak. | Buat satu benda pipih 40×25×4 dengan lubang 5 mm menembus; verifikasi bbox dan tampilan PNG. |
| 5 | Kotak | Sebelum hanya pelat di atas kotak; sesudah kotak rongga tertutup tanpa tutup (`lip` tidak dipakai). | Gunakan resep `wadah_kotak_tutup` atau buat tutup terpisah dengan celah; pastikan garis tutup terlihat di PNG. |
| 6 | Dudukan ponsel | Sebelum `E_KOMPILASI` E2002 (baris 42) dan agen berhenti tanpa `periksa`; sesudah lulus tetapi tepi bergerigi. | Validasi sintaks dengan `periksa` sebelum mengakhiri; gunakan resep `dudukan_ponsel` dan rapikan sisi. |
| 7 | Roda gigi | Sebelum cakram tanpa gigi; sesudah lupa `keluar(ff_cli_main())` sehingga output kosong. | Wajibkan `keluar(ff_cli_main())` di template/checklist; bentuk gigi dengan pola melingkar dan verifikasi `periksa` + PNG. |
| 8 | Pot | Sebelum lulus bersih; sesudah `W_DINDING_TIPIS` (dinding < 0,5 mm) dan bibir bergerigi. | Gunakan resep `pot_tanaman`; jaga dinding ≥1,6 mm dan perbaiki profil mulut; cek 4 lubang drainase. |
| 9 | Flensa | Sebelum `E_KOMPILASI` E2002 (baris 25); sesudah lulus tetapi hanya 3 lubang baut yang terlihat. | Deklarasikan assignment dengan sintaks `state` yang benar; verifikasi 4 lubang pada pitch circle 45 mm (cek satuan sudut) dan tampak atas. |
| 10 | Casing sensor | Sebelum attempt 0 `W_DINDING_TIPIS` 0,7352 mm lalu retry kena 429; sesudah `E_MESH_KOSONG`. | Uji boolean bertahap dengan `periksa` agar mesh tidak kosong; pakai resep casing + dinding ≥1,6 mm; hindari offset yang menghapus seluruh bentuk. |

Galat paling sering lintas tugas: `E_KOMPILASI` (2 tugas sebelum), dinding
terlalu tipis `W_DINDING_TIPIS` (1 attempt sebelum, 2 tugas sesudah), dan
kegagalan mengakhiri dengan benar (`E_MESH_KOSONG`, output kosong karena tanpa
`keluar(ff_cli_main())`). Tidak ada tugas yang memakai skill lewat MCP; hanya 3
tugas sebelum dan 4 tugas sesudah yang memanggil alat `skill` native.

## 10 tugas desain baku

Daftar prompt baku yang dijalankan di atas (juga ada di `scripts/eval-agen.sh`):

| # | Tugas | Ringkasan brief |
|---:|---|---|
| 1 | Botol 500 ml | Kapasitas ±500 ml, tinggi ±200 mm, diameter badan ±70 mm, dinding ±3 mm, leher berulir + tutup. |
| 2 | Braket L | Pelat 5 mm, 60×40 mm, tinggi 40 mm, 4 lubang M4 (Ø4,5 mm). |
| 3 | Vas bergelombang | Tinggi 150 mm, diameter ±70 mm, dinding ±4 mm, terbuka atas, dasar tertutup, permukaan bergelombang vertikal. |
| 4 | Gantungan kunci | Pipih ±40×25×4 mm, lubang Ø5 mm di satu ujung, bentuk menarik. |
| 5 | Kotak penyimpanan | ±80×50×35 mm, tutup terpisah/print-in-place, dinding ±3–4 mm. |
| 6 | Dudukan ponsel | Ponsel 6,7 inci; lebar ±75 mm, sandaran ±75 mm, sudut ±65–70°, bibir depan, dasar stabil. |
| 7 | Roda gigi spur | Diameter luar ±40 mm, tebal 8 mm, 16 gigi, lubang poros Ø6 mm. |
| 8 | Pot bunga | Diameter atas ±60 mm, bawah ±40 mm, tinggi 55 mm, dinding ±4 mm, 4 lubang drainase. |
| 9 | Flensa | Diameter luar 60 mm, tebal 6 mm, lubang tengah Ø20 mm, 4 lubang M6 (Ø6,5 mm) pada pitch circle 45 mm. |
| 10 | Casing sensor | ±60×40×20 mm, dinding ±3 mm, atas dapat ditutup, 4 lubang sekrup M3 (Ø3,2 mm) di sudut. |

## Cara menjalankan

1. `make toolchain shell`
2. Evaluasi 20 tugas (manual, **bukan** gerbang CI):
   ```sh
   sh scripts/eval-agen.sh --fase sebelum --ref-sebelum 8a2565c \
     --model opencode/nemotron-3.5-lightning-free \
     --kerja /tmp/flowform-eval --waktu 480
   sh scripts/eval-agen.sh --fase sesudah --ref-sesudah main \
     --model opencode/nemotron-3.5-lightning-free \
     --kerja /tmp/flowform-eval --waktu 480
   ```
   `--kerja` wajib di luar repo (default Termux:
   `/data/data/com.termux/files/usr/tmp/opencode/flowform-eval`). Hasil per
   tugas ada di `<kerja>/<fase>/tugas-NN/` (proyek bersih, `opencode.jsonl`,
   `aktivitas.jsonl`); ringkasan dan PNG disalin ke `docs/bukti/eval/`.
   Gunakan `--paralel N` bila memori cukup; `--tugas 1,3,5` untuk mengulang
   sebagian. Jangan mengarang hasil: kolom hanya diisi dari JSON/PNG nyata.
3. Alternatif satu tugas langsung: `./bin/flowform agen pasang opencode
   --proyek <dir> --ya`, lalu di `<dir>`: `opencode run --auto --format json
   "<tugas>"` (model milik pengguna; Flowform tidak menyimpan kunci API).
4. Periksa `<dir>/.flowform/aktivitas.jsonl`, transkrip OpenCode, dan hasil
   `bin/flowform periksa`; jangan menyunting desain agen sebelum verifikasi.
