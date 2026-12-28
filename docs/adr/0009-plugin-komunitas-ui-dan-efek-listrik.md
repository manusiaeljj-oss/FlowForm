# ADR 0009 — Library plugin komunitas UI, referensi barang, dan efek listrik (Fase 7)

- Status: diterima
- Tanggal: 2026-12-27
- Terkait: ADR 0004 (lisensi), ADR 0005 (model keamanan), ADR 0006 (cangkang
  HTTP + UI)

## Konteks

Pengguna meminta library plugin komunitas bergaya Obsidian **di akhir**
pekerjaan, setelah Fase 4–6: plugin dapat menambah simulasi, referensi barang,
dan efek listrik. UI Flowform adalah aplikasi web statis tanpa bundler dan
tanpa jaringan; `build/flowformd` hanya menyajikan berkas di dalam `web/`
(ADR 0006). ADR 0005 sebelumnya membayangkan registry "modul murni" berupa
program `.alir` dengan penyaring leksikal. Mekanisme itu belum dibuat, dan
tidak cocok langsung dengan kebutuhan plugin UI yang harus menggambar efek SVG,
menambah mode simulasi three.js, dan mengisi preset graf.

## Keputusan

1. **Registry lokal, bukan marketplace daring.**
   - `web/community/index.json` mendaftar plugin bawaan (id, nama, versi,
     penulis, kategori, deskripsi, berkas, status bawaan, izin).
   - `scripts/gen-web-data.py` menyalin registry ke `web/data.json.registry`
     saat `make web-data`; UI tidak mengambil kode dari jaringan.
   - Plugin bawaan adalah modul ES lokal di `web/community/plugins/*.js`:
     `busur-listrik` (efek graf + simulasi Medan Listrik, aktif bawaan),
     `referensi-mekanik` (4 referensi, aktif bawaan), `simulasi-vortex`
     (nonaktif bawaan), dan `referensi-wadah` (4 referensi, nonaktif bawaan).
   - Tidak ada kompatibilitas dengan API plugin Obsidian; "ala Obsidian"
     berarti pola toggle aktif/nonaktif dan library komunitas.
2. **Kontrak plugin.** Modul mengekspor `default { id, aktifkan(api) }`.
   `aktifkan` boleh sinkron atau async dan dipanggil dengan `api`:
   - `registerEffect({ id, nama, render({ edges, getNode, waktu }) })` →
     daftar elemen SVG (`tag`, `kelas`, `d`, `cx`, `cy`, `r`, `opacity`, ...).
   - `registerSimulation({ id, nama, deskripsi, defaults, params, arcs, warna, gaya(ctx) })` → mode simulasi partikel; `params` menjadi scrub-slider,
     `arcs: true` mengaktifkan busur listrik 3D, `gaya(ctx)` menambah gaya
     khusus ke kecepatan partikel.
   - `registerReference({ id, nama, kategori, ringkas, spesifikasi, sumber, graf })` → item referensi barang; `graf` divalidasi sebelum dipakai.
   - Id divalidasi per pola, unik per jenis, dan tidak boleh menimpa mode
     `standar`. Definisi yang gagal validasi membatalkan aktivasi plugin dan
     seluruh sumbangan plugin sebelumnya dibersihkan.
3. **Aktivasi oleh pengguna dan persistensi.** Tab **Community** menampilkan
   toggle tiap plugin; status disimpan di `localStorage`
   (`flowform.plugins.v1`). Bila aktivasi gagal, status plugin diset nonaktif,
   pesan galat disimpan di kartu plugin, dan toast `E_PLUGIN` ditampilkan.
   Menonaktifkan plugin mencabut efek, mode simulasi, dan referensinya; bila
   mode simulasi aktif berasal dari plugin itu, UI kembali ke mode `standar`.
4. **Batas kepercayaan (jujur).** Plugin adalah **JavaScript same-origin yang
   berjalan di konteks halaman** dengan hak yang sama seperti UI. Tidak ada
   sandbox, CSP ketat, verifikasi tanda tangan, atau proses terpisah. Karena
   itu:
   - jalur berkas registry dibatasi `./community/plugins/[A-Za-z0-9._-]+\.js`;
     URL eksternal, `..`, dan skema lain ditolak sebelum `import()`;
   - panel menampilkan peringatan agar pengguna hanya mengaktifkan plugin
     yang dipercaya; plugin tidak diaktifkan otomatis bila tersimpan nonaktif;
   - keluaran efek SVG di-whitelist tag/atributnya, dan teks registry
     dirender lewat `textContent`, bukan `innerHTML`;
   - registry daring, unggah plugin pihak ketiga, dan sandbox **belum** ada
     dan memerlukan ADR terpisah (verifikasi integritas, isolasi, peninjauan
     kode) sebelum dipertimbangkan.
   - Mekanisme ini **tidak** memenuhi butir ADR 0005 tentang penyaring modul
     murni untuk program `.alir`. Butir tersebut kini diimplementasikan
     terpisah untuk registry modul `.alir` (`GET /api/modul` +
     `shell/flowform_murni.c`, lihat ADR 0005); kedua mekanisme berdampingan:
     plugin UI = JS lokal tepercaya tanpa sandbox, modul Alir = penyaring
     leksikal ADR 0005 (juga bukan sandbox OS).
5. **Referensi barang.** Item referensi menyimpan spesifikasi ringkas,
   Disclaimer sumber (dimensi nominal umum, bukan reproduksi standar), dan
   graf SDF. Tombol **Tambah ke Graf** memvalidasi graf lewat validator yang
   sama dengan impor JSON (tipe node, id unik, batas 120 node/300 edge, slot
   input valid), memuatnya ke editor Graf Node, lalu memakai generator `.alir`
   yang sudah ada. Referensi tidak mengubah berkas desain pengguna sampai
   pengguna mengunduh/menyalin kode hasil.
6. **Efek listrik.** `busur-listrik` mendaftarkan efek SVG yang menggambar
   busur bercabang, glow, dan percikan di atas edge graf, serta mode simulasi
   `medan-listrik` (`arcs: true`) untuk busur listrik 3D di antara partikel.
   Keduanya hilang saat plugin dinonaktifkan.

## Bukti dan pengujian

- `tests/web/api.py` memeriksa `web/data.json` (registry, jalur plugin, status
  sumber data unsur), memastikan setiap modul plugin disajikan sebagai
  JavaScript yang memuat `export default` + `aktifkan`, dan memeriksa
  `GET /api/modul` (modul Alir murni diterima, berkas dengan token terlarang
  ditolak dengan token + baris).
- Uji DOM lokal berbasis jsdom (alat bantu di luar repo, bukan dependensi
  runtime) menjalankan alur nyata: muat registry, toggle on/off, persistensi
  `localStorage`, mode simulasi plugin, spatial hash segitiga, busur SVG,
  referensi → graf, serta `MediaRecorder` tiruan untuk tautan unduhan.
- Semua 8 preset referensi (4 mekanik + 4 wadah) menghasilkan kode `.alir`
  yang lolos `bin/flowform ukur --resolusi 24` dengan mesh tertutup (uji
  lokal 2026-12-27).
- Belum diverifikasi di peramban sungguhan: impor dinamis lewat HTTP,
  rendering WebGL, animasi SVG, dan perekaman video nyata (tidak ada
  Playwright/Chromium di lingkungan pengembangan ini).

## Alternatif yang ditolak

- **Registry daring dengan `fetch()` dan `import(url)` sembarang**: menambah
  risiko kode asing tanpa jaringan yang aman, verifikasi, atau sandbox.
- **Menjalankan plugin sebagai program `.alir`**: tidak dapat menggambar SVG
  atau mengatur three.js secara langsung; penyaring modul murni ADR 0005
  adalah gerbang statis untuk modul `.alir` (kini tersedia terpisah lewat
  `/api/modul`), bukan mekanisme plugin UI.
- **Iframe sandbox per plugin**: lebih aman, tetapi menambah kompleksitas
  jembatan pesan untuk efek SVG, mode simulasi, dan referensi graf; ditunda
  sampai ada kebutuhan registry pihak ketiga.
- **Bundler/toolchain baru**: melanggar kesederhanaan ADR 0006; ES module
  lokal sudah cukup untuk empat plugin bawaan.

> **Catatan jalur (2026-12-28):** folder `ui/` kini bernama `web/`, tes UI ada di `tests/web/`, dan `third_party/stb` pindah ke `native/third_party/stb`. Isi keputusan tidak berubah.
