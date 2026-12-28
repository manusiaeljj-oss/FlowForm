# Referensi dan keputusan desain UI (Fase 2, revisi)

Dokumen ini mencatat acuan visual yang dipakai saat merombak UI Flowform
(`web/`) agar tidak terasa seperti templat dashboard generik.

## Acuan utama

| Acuan | Yang diambil | Yang tidak ditiru |
|---|---|---|
| `docs/ui-konsep.jpg` (gambar konsep awal) | tata letak tiga kolom: sidebar kiri (AI Skills, Community Plugins, Periodic Elements, `.alir Code Tree`), viewport tengah dengan overlay metrik, panel kanan (agen + Parametric Inspector), bar atas dengan mode Real Physics/Artistic, Generate Mesh, Export | teks acak hasil generator; fitur yang belum ada (chat agen, Verified Physics, simulasi) tetap ditandai "Rencana" dan nonaktif |
| **Plasticity** (plasticity.xyz, ditinjau 2026-12-26) | semangat CAD untuk desainer: kanvas jadi pusat perhatian, kontrol tenang, tanpa dekorasi berlebih | tidak ada ikon/merek yang disalin |
| **Spline** (spline.design, ditinjau 2026-12-26) | editor 3D modern: panel properti terstruktur, viewport orbit, pemisahan kontrol tampilan vs parameter | tidak memakai CDN atau runtime Spline |
| **Linear** (linear.app, ditinjau 2026-12-26) | permukaan netral gelap, garis pemisah hairline, tipografi presisi, aksen warna hanya untuk status/aksi | bukan tata letak issue tracker |
| **ui-ux-pro-max** (style `dark-mode-oled`, `data-dense-dashboard`, `spectrum-design-system`; tipografi teknis) | arah palet netral gelap + satu aksen sinyal, kepadatan seimbang untuk tool teknis, checklist aksesibilitas (kontras, fokus terlihat, `prefers-reduced-motion`) | tidak memakai Google Fonts/import CDN; tidak ada font eksternal yang diunduh |
| **saas-product-ui-system** (prinsip product UI) | hierarki lewat ukuran/berat/spasi, permukaan netral-first, state nyata (loading/error/disabled/warning) | bukan gaya landing page SaaS |

## Keputusan visual

- **Palet** (token di `web/style.css`): latar `#0b1017` / permukaan `#0f151d`,
  garis `rgba(158,181,212,.10)`, teks utama `#e8eef7`, teks sekunder
  `#a8b7ca`; aksen sinyal hijau `#4ede96` (status/aksi utama), biru
  `#8ab8ff` (seleksi/fokus/slider), kuning `#f0c36b` (peringatan), merah
  `#ff8585` (galat). 80–90% antarmuka netral.
- **Tipografi**: tumpukan font sistem (`Inter`, `SF Pro Text`, `Segoe UI`,
  Roboto) — Roboto tersedia bawaan Android/CI tanpa unduhan dan lisensi
  Apache-2.0; tidak ada font eksternal yang diunduh. Teks UI memakai sans;
  monospace hanya untuk angka/kode (`font-variant-numeric: tabular-nums`).
  Skala: base 14px, judul bagian 13px semibold, deskripsi 12–13px, angka
  HUD 16px; tidak ada teks UI di bawah 12px (label gizmo sumbu 10px adalah
  grafis SVG).
- **Kontras (WCAG AA)**: token teks `--text-primary #edf3fb` (~15,5:1),
  `--text-secondary #b6c5d8` (~9,9:1), `--text-muted #94a6bc` (~7,0:1),
  `--text-faint #8295ad` (~5,7:1) terhadap permukaan `#131b25`; diperiksa
  otomatis oleh `scripts/cek-kontras.py` (dipanggil `tests/web/run.sh`).
- **Struktur**: satu bidang kerja kontinu dengan garis pemisah tipis, bukan
  tumpukan kartu bulat identik. Top bar berisi merek, tab berkas ala editor
  (`.alir`), segmented Real Physics/Artistic, pemilih resolusi, Generate
  Mesh, dan grup Ekspor (format + tombol).
- **Viewport**: latar gradien gelap + vignette halus; grid lantai tipis;
  pencahayaan studio tiga titik; material biru-baja halus (normal verteks
  dihaluskan lewat weld di JS, bukan flat-shaded biru menyala); HUD metrik
  kaca gelap tipis di kanan atas; toolbar ikon (paskan tampilan, wireframe,
  putar otomatis) di kiri atas; gizmo sumbu X/Y/Z SVG yang berputar mengikuti
  kamera di kiri bawah.
- **Ikon**: sprite SVG garis buatan sendiri di `web/index.html` (tanpa emoji,
  tanpa pustaka ikon eksternal).
- **Slider**: track 4px dengan isi progres, thumb bulat kontras, nilai dalam
  pil monospace, batas min/maks di bawah; fokus keyboard terlihat.
- **Status nyata**: loading (kartu sibuk dengan spinner + teks tahap),
  peringatan dinding tipis (banner kuning), galat (banner merah dengan kode,
  pesan, saran), tombol nonaktif berlabel "Rencana", `aria-pressed` untuk
  tombol tampilan, `aria-live` untuk status sibuk.
- **Aksesibilitas**: kontras teks utama/sekunder terhadap latar dijaga,
  `:focus-visible` global, `prefers-reduced-motion` mematikan animasi,
  tombol ikon punya `aria-label`/`title`, responsif hingga 860px (panel
  bertumpuk, viewport di atas).
- **Anti-pola yang dihindari**: kartu bersudut sama untuk semua hal, pil di
  setiap judul, gradien neon ungu, emoji sebagai ikon, huruf kapital di
  semua label, kaca buram berlebihan, dan klaim fitur yang belum ada.

## Batasan

- Tidak ada font eksternal/Google Fonts di Fase 2 (aplikasi harus berjalan
  lokal tanpa CDN); jika nanti ingin font merek khusus, berkas font harus
  berlisensi yang diizinkan ADR 0004 dan disertakan lokal.
- Tangkapan layar hasil uji browser ada di artefak CI `ui-artefak`
  (`ui-botol.png`, `ui-braket.png`), bukan dibandingkan piksel dengan konsep.

## Status, galat, dan peringatan (revisi tahap 6)

- Indikator sibuk menampilkan frasa `Membangun… (resolusi N³)` (atau
  `Membangun… (resolusi 24³, mode cepat)` saat slider diseret dan rebuild
  terakhir > 2 detik).
- Waktu bangun terakhir ditampilkan di footer viewport: durasi, resolusi,
  jumlah segitiga, bahan, dan jam selesai (`data-rebuild-ms`,
  `data-waktu-bangun`).
- Galat API/aksi tampil sebagai **toast** di pojok kanan bawah viewport
  berisi kode, pesan, dan saran; toast dapat ditutup dan hilang otomatis.
  Tidak ada `console.error` dari aplikasi.
- Overlay metrik/HUD: Massa, Volume, kotak pembatas P×L×T, status manifold,
  ketebalan dinding, dan baris peringatan.
- Peringatan tambahan di UI: bila `tebal_dinding_min_mm < 2 × voxel`
  (voxel diperkirakan dari rumus padding grid inti
  `h = span × (1 + 4/N + 0.04) / N` karena API tidak mengubah format), HUD
  menampilkan peringatan kuning dengan saran resolusi. Peringatan server
  `W_DINDING_TIPIS` tetap ditampilkan dari `peringatan[]`.

## Responsif (rev3)

- **Desktop ≥1100px**: tiga kolom; panel kiri/kanan dapat dilipat (`[`/`]` atau
  tombol tepi viewport) dan diubah lebarnya (tarik pembatas atau tombol panah
  saat fokus), disimpan di `localStorage` (`flowform.layout.v1`, dibungkus
  try/catch). Viewport mengambil sisa ruang terbesar (≥1900px: panel kiri
  300px, kanan 372px).
- **Tablet portrait 700–1099px** (termasuk 800×1280): viewport penuh di atas
  (`clamp(360px, 52vh, 740px)`), di bawahnya panel Berkas dan Inspector
  berdampingan dua kolom; halaman dapat digulir vertikal.
- **Ponsel ≤699px** (termasuk 390×844): viewport di atas, lalu **tab panel
  bawah** sticky (`Inspector` / `Berkas & bahan`); hanya panel aktif yang
  tampil. Tombol teks topbar diringkas menjadi ikon ber-`aria-label`.
- Uji Playwright memuat contoh pada 1280×800, 2800×1840, 800×1280, 390×844,
  memeriksa `scrollWidth <= clientWidth` dan tidak ada elemen keluar viewport,
  menggeser slider `radius_badan`, membandingkan metrik dengan
  `bin/flowform ukur`, memastikan nol galat konsol, dan menyimpan tangkapan
  layar `docs/screens/*.png` (diunggah sebagai artefak CI `docs-screens`).

## Aksesibilitas (rev3)

- Semua `<button>` (statis dan dinamis) memiliki `aria-label`; ikon
  dekoratif `aria-hidden`; tombol toggle memakai `aria-pressed`, tombol lipat
  memakai `aria-expanded`/`aria-controls`, resizer `role="separator"` dengan
  `aria-valuemin/max/now` dan dukungan tombol panah/Home/End.
- Fokus keyboard global `:focus-visible` (outline biru 2px) atau ring
  setara pada input/slider; diuji dengan Tab pertama di Playwright.
- Semua teks yang dipotong elipsis memiliki `title` pada elemen/leluhurnya
  (diuji otomatis: tidak ada teks terpotong tanpa tooltip).
- `aria-live` pada indikator sibuk, stack toast (`role="alert"`), dan
  peringatan HUD; `prefers-reduced-motion` mematikan animasi.
- Teks UI minimal 12px (label sumbu SVG 10px); tidak ada overflow horizontal
  pada keempat ukuran layar.

## Rev4 — Precision Dark Industrial

Perombakan tampilan menyeluruh (setelah rev3) mengikuti arahan desain:

- **Layered dark slate**: kanvas `#090B0E`, panel sidebar/inspector `#0F1319`
  dengan border `1px solid rgba(255,255,255,0.08)`, kartu/input di dalamnya
  `#161B24`. Aksen utama **Electric Cyan `#06B6D4`** (bright `#22D3EE`) hanya
  untuk elemen aktif, slider thumb, fokus, dan tombol aksi utama
  “Generate Mesh”; status verified memakai keluarga cyan yang sama; warning
  amber dan error merah tetap semantik.
- **HUD kaca**: HUD “Mesh aktif” memakai `backdrop-filter: blur(14px)` +
  latar `rgba(15,19,25,.64)` + border tipis; toolbar dan view-bar juga kaca
  tipis.
- **Sidebar kiri bertab**: tab `Berkas` (fokus utama: `.alir Code Tree`),
  `Skills`, dan `Bahan` (sakelar, bukan tumpukan vertikal). `Bahan` memakai
  swatch warna material dan densitas rata kanan dengan monospace
  `tabular-nums`. Peta jalan tetap satu seksi kecil dilipat bawaan.
- **Parametric Inspector rapat**: baris presisi `label` di kiri, kotak nilai
  `36,5 mm` (input teks + satuan di dalam kotak, format desimal koma
  Indonesia) + tombol reset kecil di kanan, lalu slider ramping 3px dengan
  thumb cyan 11px; jarak antar parameter dirapatkan; semua angka memakai
  `font-variant-numeric: tabular-nums`.
- **Topbar 44px**: merek, tab berkas, segmented mode, pemilih resolusi,
  Generate Mesh (cyan), dan grup Export dalam satu baris rapi (tablet/ponsel
  membungkus).
- **Viewport**: grid lantai kustom berbasis kanvas dengan fade radial ke
  tepi; pencahayaan studio tiga titik (key hangat, fill dingin, rim cyan) +
  environment map equirectangular prosedural (PMREM) + material
  `MeshPhysicalMaterial` (metalness/roughness/clearcoat) sehingga mesh tidak
  lagi abu-abu datar; bayangan lembut tetap aktif. Penggaris mm, label
  dimensi, gizmo RGB, tombol tampilan baku tetap ada.
- **Responsif**: diuji ulang 1280×800, 2800×1840, 800×1280, 390×844 oleh
  `tests/web/playwright.mjs`; temuan overflow/teks terpotong/gulat konsol
  harus nol.

## Rev5 — Obsidian CAD Workstation (menggantikan rev4)

Perombakan total setelah rev4 dinilai masih beraroma template: seluruh
`box-shadow` glow, gradasi warna, glassmorphism/`backdrop-filter`, dan kartu
berlapis dihapus. Yang berlaku sekarang:

- **Palet Matte Graphite & Obsidian Dark**: kanvas 3D `#1E1E1E`, ribbon kiri
  `#141517` (40px), sidebar & inspector `#18191B`, baris hover/aktif
  `#25272B`, garis pemisah hairline `1px solid #2A2C30` tanpa celah antar
  panel. Sudut panel/tab `0px`; input dan tombol kecil maksimal `2–3px`.
  Aksen datar `#7F6DF2` (Obsidian muted purple) hanya untuk indikator tab
  aktif, slider aktif, fokus, dan tombol utama Generate Mesh; status memakai
  hijau/amber/merah semantik tanpa glow.
- **Arsitektur Obsidian + CAD**: ribbon ikon vertikal (toggle sidebar di
  atas; Explorer, Materials, AI Skills; Settings di bawah), sidebar kiri
  collapsible 230px berisi baris rapat 28px/12px (tanpa paragraf
  deskriptif), tab dokumen 36px (`botol.alir`, `braket.alir`) yang menyatu
  dengan kanvas `#1E1E1E` saat aktif, breadcrumb bar 28px (`Workspace /
  berkkas`) dengan kontrol mode, resolusi, dan Generate Mesh di kanan, serta
  inspector properti CAD 260px.
- **Parametric Inspector satu baris**: `label | slider mini | input angka |
  satuan | reset` dalam baris 28px, font monospace `tabular-nums`, grup
  `@param` tetap dipertahankan. Ekspor dipindah ke seksi bawah inspector.
- **Viewport bersih**: HUD mengambang besar dihapus; seluruh indikator
  teknis (Mesh aktif, status + ketebalan, dimensi, jumlah tris, volume,
  massa, bahan, info build) pindah ke status bar Obsidian 24px di dasar
  layar. Grid lantai kini datar tanpa fade, pencahayaan studio netral tiga
  titik, environment map panel datar, dan material `MeshPhysicalMaterial`
  satin tanpa rona neon.
- **Responsif**: desktop 1280×800 & 2800×1840 memakai grid 4 kolom; tablet
  800×1280 menumpuk viewport di atas dengan sidebar & inspector berdampingan;
  ponsel 390×844 memakai tab bawah (Inspector / Berkas & bahan) dengan satu
  panel aktif. Semua diuji `tests/web/playwright.mjs` (nol overflow, nol teks
  terpotong tanpa tooltip, nol galat konsol, kontras WCAG AA lolos).

## Rev6 — Sistem Tipografi Inter + JetBrains Mono

- **Google Fonts**: `Inter` (400/500/600) untuk seluruh UI (`--font-sans:
  "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`) dan
  `JetBrains Mono` (400/500/600) untuk angka/kode teknis (`--font-mono:
  "JetBrains Mono", "Fira Code", monospace`), dimuat di `<head>` dengan
  `preconnect`.
- **Pemakaian ketat**: sidebar Explorer, tab dokumen, breadcrumb, judul
  seksi/grup, nama parameter, nama bahan/skill, tombol, dan teks bantuan
  memakai Inter. Monospace hanya untuk nilai angka parameter (`12.5px`,
  weight 500, `#F3F4F6`), satuan (`11px`, `#6B7280`), densitas, hitungan,
  dimensi viewport, serta status bar teknis; `font-variant-numeric:
  tabular-nums` aktif pada angka.
- **Hierarki**: header seksi/grup 11px/600/`0.06em`/uppercase `#8E929B`
  dengan jarak 10px antar grup parameter; item file & nama parameter 13px
  Inter 400 (500 saat aktif) `#E2E4E9`.
- **Status bar 26px**: 11.5px JetBrains Mono dengan pemisah vertikal
  `1px solid #2E3138`; massa/dimensi/build-info disembunyikan lebih awal di
  layar sempit agar peringatan tetap terbaca.
- Font rendering `antialiased` / `grayscale` / `optimizeLegibility` tetap
  aktif di `body`.

## Rev7 — Slate Studio (eksperimen desain)

- **Acuan visual**: `docs/ui-konsep.jpg` — topbar penuh dengan tab dokumen,
  toolbar mode/resolusi/Generate Mesh, rail ikon kiri, sidebar kartu, viewport
  dengan HUD mesh, dan panel kanan berisi kartu agen + Parametric Inspector.
- **Palet**: kanvas `#0A0F16`, viewport `#0D131C`, panel `#111821`, kartu
  `#161F2B`, garis `#233041`; teks utama `#E8EEF7`, sekunder `#C5D0DF`,
  muted `#9DAEC4`, faint `#8597AE`; aksen sinyal biru `#4DA3FF` (bright
  `#6BB6FF`), sukses hijau `#3DD68C`, warning amber `#F0B95C`, error `#FF7B7B`.
- **Bentuk**: kartu dan kontrol bersudut 6–12px; rail kiri 46px dengan tombol
  aktif berbentuk pil; topbar 38px + toolbar 42px membentang penuh di atas
  tiga kolom; status bar 26px tetap di bawah.
- **Komponen baru**: HUD mesh kaca di kanan atas viewport (Massa, Volume,
  Status, badge manifold) yang disinkronkan dari `updateMetrik`; kartu
  pratinjau “AI Agent & OpenCode MCP” berlabel **Rencana** di panel kanan;
  kartu pratinjau Community Plugins & Periodic Elements berlabel **Rencana**
  di sidebar; tombol “Run Simulation” nonaktif berlabel Rencana; simbol ikon
  `i-plug`, `i-send`, `i-spark` ditambahkan ke sprite SVG.
- **Viewport**: latar biru-slate `#0D131C`, grid lantai bernuansa biru,
  pencahayaan key hangat + fill dingin + rim biru lembut, material satin
  `#B9C4D2`.
- **Inspector**: setiap parameter menjadi blok dua baris (label + nilai di
  atas, slider penuh di bawah), input nilai monospace, dan kartu Ekspor
  terpisah di bawahnya.
- **Aksesibilitas**: kontras token lolos `scripts/cek-kontras.py`; semua
  tombol baru memiliki `aria-label`; fokus keyboard tetap terlihat; teks HUD
  yang berpotensi terpotong memiliki `title`; `prefers-reduced-motion` tetap
  dihormati.

## Rev8 — HorizonUI materials + transitions.dev motion

- **HorizonUI (adaptasi portabel)**: proyek UI ini vanilla HTML/CSS/JS tanpa
  React/Tailwind, jadi paket `@horizonloop/ui` tidak dipasang. Material dan
  token-nya diadaptasi ke token CSS lokal: **key** (tombol/tab aktif dengan
  gradient face, ring, drop shadow, dan efek tekan), **well** (input, select,
  track slider, mode switch dengan inset shadow), **tray** (toolbar viewport,
  HUD, view-bar, gizmo, busy card), **groove** (garis pemisah), dan **card**
  (panel/side-card dengan shadow tipis). Density tetap compact untuk tool CAD.
  Tone **AI** violet (`--hz-ai-tint`, `--hz-ai-line`, `--hz-ai-fg`) hanya
  dipakai pada kartu AI Agent & OpenCode MCP, bukan dekorasi umum.
- **transitions.dev / transitions-ds**: token gerak primitif dan semantik
  ditambahkan ke `:root` (`--duration-*`, `--ease-*`, `--distance-*`,
  `--scale-*`, `--blur-*`, `--motion-*`, `--press-*`, `--toast-*`).
  Resep yang dipakai: **button press and hover** (#39), **toast open/close**
  (#22), **shimmer text** (#15), **number subtle change** untuk nilai HUD,
  **badge pop** untuk badge manifold, serta **overlay enter** untuk kartu
  sibuk. Semua punya guard `prefers-reduced-motion`.
- **Libraries**: tidak ada dependensi runtime baru; three.js lokal tetap
  dipakai untuk viewport, sementara material/motion diimplementasikan sebagai
  CSS murni agar UI tetap offline dan ringan.

## Rev9 — Graphite Signal (referensi Behance/Dribbble)

- **Riset web**: lihat [`docs/INSPIRASI-DESAIN.md`](INSPIRASI-DESAIN.md).
  Acuan utama: Orbit (Dude Studios), Signal AI Ops (BEY Agency), AI Agent
  Workflow Dashboard (Flowscale), dan kategori Dribbble Feeds. Halaman
  pencarian Dribbble diblokir AWS WAF dari lingkungan ini.
- **Palet**: kanvas `#07090D`, viewport `#0A0D12`, panel `#0E1117`, kartu
  `#12161E`, garis `#1E2530`; teks utama `#F0F4FA`, sekunder `#C7D0DD`,
  muted `#98A6BA`, faint `#7F8EA3`; aksen violet-indigo `#7C6CFF`
  (bright `#9D90FF`), verifikasi lime `#B6F36A`, warning amber `#F5B94C`,
  error `#FF7B7B`.
- **Tipografi**: merek memakai `--font-display` (serif sistem), UI tetap
  Inter, angka/label teknis memakai JetBrains Mono; HUD memakai label mono
  huruf besar dan angka massa yang lebih besar.
- **Viewport**: latar radial graphite-violet, grid lantai bernuansa ungu,
  pencahayaan key hangat + fill dingin + rim violet, material satin terang.
- **Komponen**: tombol utama bergradasi violet, slider dengan track well dan
  thumb keycap, HUD kaca dengan aksen violet tipis, kartu agen memakai tone
  amber HorizonUI agar terpisah dari aksen utama.

## Rev10 — Overhaul bersih (Graphite Signal)

- `web/style.css` ditulis ulang dari nol (bukan tumpukan override) dengan
  struktur: token → base → shell → rail → panel kiri → topbar → toolbar →
  kontrol → viewport → HUD → panel kanan → inspector → settings → status bar →
  motion → responsif → reduced-motion.
- Merek memakai mark baru berupa tiga garis aliran (`Flowform`) dan wordmark
  serif; aksen utama violet-indigo `#7C6CFF`, status verifikasi lime `#B6F36A`,
  tone agen amber `#F5C77A`.
- Seluruh komponen lama tetap dipertahankan ID/kelasnya agar `web/app.js`,
  `tests/web/api.py`, dan `tests/web/playwright.mjs` tetap kompatibel.
- Material key/well/tray/card HorizonUI, motion token transitions.dev,
  tipografi flex/grid ala SaaS UI system, dan prinsip neutral-first dari
  `ui-ux-design-system` diterapkan dalam satu stylesheet bersih.

## Rev11 — Blender / Obsidian Matte Flat

- **Hapus fitur dummy**: kartu Community Plugins, Periodic Elements, panel
  AI Agent & OpenCode MCP, HUD massa/volume/status mengambang, mode
  Real Physics/Artistic, tombol Run Simulation, dan popover peta jalan
  dihapus dari web UI. Native UI juga menghapus mode dummy dan peta jalan.
- **Tema netral**: viewport `#1E1E1E`, panel `#181818`, hover/aktif `#252525`,
  baris aktif `#2A2A2A`, garis `#2A2A2A`; tanpa biru-ungu neon/glow.
- **Sidebar & inspector datar**: tidak ada kartu berlapis/rounded; hanya
  pemisah `1px solid #2A2A2A`.
- **Tombol utama**: Generate Mesh datar `#323232`, border `#454545`,
  teks `#EAEAEA`, radius `3px`.
- **Slider Blender**: `.param-head` 22px, latar `#262626`, fill `#3D3D3D`,
  label kiri + angka monospace kanan dalam satu kotak; 9 parameter muat
  tanpa scroll di 1280×800. Native `PARAM_H=22` dengan scrub bar serupa.
- **Viewport**: kamera auto-fit target 65% tinggi objek; toolbar kamera
  `Depan | Atas | Kanan | Iso | Fit` datar di pojok kiri atas menyatu
  dengan tepi atas viewport; toolbar wireframe/edges/rotate di bawahnya.
- **Native**: palet netral, `PARAM_H=22`, scrub bar penuh, viewbar kiri atas,
  zoom awal 1200 (≈65%), inspector tanpa METRIK/TAMPILAN, settings ringkas.

## Rev12 — Rich Obsidian Charcoal + CAD Studio Render

- **Palet**: viewport `#16171A`, sidebar/inspector `#1D1F23`, header/tab
  aktif/input `#25282E`, garis `#2E323B`; highlight atas
  `rgba(255,255,255,0.06)` pada tombol/slider aktif; teks utama `#F4F5F7`.
- **Ribbon aktif**: garis aksen vertikal 2px kiri (`#F4F5F7`) + teks terang.
- **Scrub-slider**: kotak 22px latar `#262626`, border `#32363F`, fill
  `#3A404C`, label `#D1D5DB` 12.5px Inter, angka `#FFFFFF` JetBrains Mono.
- **Viewport 3D**: material fisik per bahan (PET `#DCE8F2`, roughness 0.22,
  metalness 0.05, clearcoat 0.8), HemisphereLight `#E0E7FF/#1E2025` 0.9,
  key light 2.2 dari kanan-atas-depan, rim light 1.5 dari belakang-kiri,
  grid dua lapis 2mm `#24272E` + 10mm `#353942` dengan fade/fog, sumbu X
  merah `#EF4444` dan Z biru `#3B82F6`, `computeVertexNormals()` tetap
  dipanggil untuk smooth shading.
- **Loading**: overlay tengah `Membangun mesh` dihapus; status loading pindah
  ke `#build-info` di status bar bawah.
- **Sinkronisasi parameter**: guard `path === app.desain` ditambahkan saat
  memuat parameter agar panel kanan selalu menampilkan 9 parameter
  `botol.alir` saat berkas itu aktif.

## Rev13 — Graf Node Houdini-style + Simulasi VFX Partikel (UI web)

- **Tab kiri baru `Graf Node`** (`#tab-graf`, `#pane-graf`): ringkasan jumlah
  node/edge/sink dan tombol **Buka Editor Graf**.
- **Editor graf overlay** (`#graph-editor`): kanvas SVG ber-grid, node
  Kotak/Silinder/Bola/Geser/Ulang/Gabung/Kurang, drag node, mode
  **Hubungkan** (pilih A lalu B; input divalidasi sesuai tipe node), panel
  **Properti Node** untuk edit parameter numerik, dan hapus node terpilih.
  Tombol **Generate .alir** menulis kode Alir dari graf (deteksi siklus,
  input kurang, sink ganda) dan **Unduh** mengunduh `graf-node.alir`.
  Kode hasil memakai `ff_sdf_kotak/bola/silinder/geser/ulang/gabung/kurang`,
  `ff_bahan("PET")`, `ff_bentuk(...)`, `keluar(ff_cli_main())` — sudah
  diuji `bin/flowform ukur` pada graf bawaan.
- **Tab kiri baru `Simulasi VFX`** (`#tab-sim`, `#pane-sim`): slider
  Gravitasi, Attractor, dan jumlah Partikel (100–1200) bergaya scrub-bar
  yang sama, tombol Putar/Jeda dan Reset.
- **Partikel real-time di viewport three.js** (`THREE.Points` aditif,
  warna amber/biru-es/putih): gaya tarik ke pusat objek, gravitasi, redaman,
  pantulan lantai, dan tumbukan kasar terhadap kotak pembatas mesh; partikel
  keluar batas di-respawn. Bukan dummy — state tersimpan di `SIM` dan
  diperbarui tiap frame di loop render.

## Rev14 — Fase 4–7: Graf lengkap, Periodik, Fisika/Artistik, Rekam Video, Community Plugin

- **Graf Node (`#graph-editor`)**: tombol **Bypass** pada node ber-input
  (kode `.alir` meneruskan input slot 0 dan menulis komentar `# bypass`),
  editor **Properti Node** numerik, **JSON** ekspor/impor dengan validasi
  ketat (id, tipe, batas 120 node/300 edge, slot input unik, edge valid),
  dan **Referensi Barang → Graf** yang memvalidasi graf sebelum mengganti isi
  editor. Kode hasil memeriksa slot input 0/1 secara eksplisit; 8 preset
  referensi sudah diuji dengan `bin/flowform ukur`.
- **Efek busur listrik ala Obsidian**: layer SVG `#graph-fx-layer` di atas
  kanvas graf menggambar busur bercabang, glow, dan percikan yang dianimasikan
  (~30 fps) dari edge graf oleh plugin `busur-listrik`. Output plugin
  di-whitelist (tag + atribut SVG) sebelum dimasukkan ke DOM.
- **Mode Fisika vs Artistik**: switch di breadcrumb (`#mode-switch`),
  disimpan di `flowform.mode.v1`. Fisika mempertahankan material PBR dan
  pencahayaan studio; Artistik menggeser material/emisi, warna lampu,
  intensitas lingkungan, palet partikel, pusaran, dan redaman. Ini adalah
  mode tampilan/perilaku partikel, **bukan** solver fisika kontinu baru.
- **Unsur Periodik**: tab `#pane-unsur` + modal `#unsur-modal` 18 kolom,
  baris 8 sebagai pemisah, lantanida (La–Lu) di baris 9 dan aktinida
  (Ac–Lr) di baris 10; pencarian simbol/nama/nomor/kategori, panah/Enter,
  detail 10 baris, dan atribusi sumber. Data 118 unsur berasal dari PubChem
  Periodic Table (NIH/NLM, `PublicDomain`) di `data/unsur.json`.
- **Simulasi VFX → Fase 6**: pemilih mode (`#sim-mode`) diisi mode standar +
  mode dari plugin; parameter plugin tampil sebagai scrub-slider tambahan.
  Tumbukan partikel memakai spatial hash segitiga permukaan mesh (cadangan
  kotak pembatas AABB bila grid tidak tersedia). Mode dengan `arcs: true`
  menampilkan busur listrik 3D (`THREE.LineSegments`) di antara partikel.
  Tombol **Rekam 4 dtk** memakai `MediaRecorder` + `canvas.captureStream(30)`
  untuk menghasilkan tautan unduhan WebM/MP4 sesuai dukungan peramban; bila
  API tidak ada, tombol dinonaktifkan dan alasannya ditampilkan.
- **Community Plugin (`#pane-komunitas`)**: daftar plugin gaya Obsidian
  dengan toggle, badge kategori, deskripsi, dan pesan galat per plugin;
  status aktif disimpan di `flowform.plugins.v1`. Registry lokal
  `web/community/index.json` memuat 4 plugin modul ES di
  `web/community/plugins/`: Busur Listrik (efek + simulasi Medan Listrik),
  Referensi Mekanik (4 item, aktif bawaan), Simulasi Vortex, dan Referensi
  Wadah (4 item, nonaktif bawaan). Daftar **Referensi Barang** menampilkan
  spesifikasi ringkas dan tombol **Tambah ke Graf**. Kode komunitas adalah
  modul lokal tepercaya tanpa sandbox — peringatan kepercayaan tampil di
  panel; tidak ada registry daring.
- **Bukti**: `tests/web/run.sh` (kontras, `ui_api.py` yang kini memeriksa 118
  unsur + registry + berkas plugin), `scripts/audit-lisensi.sh` (metadata
  lisensi unsur), 8 preset referensi lolos `bin/flowform ukur`, dan uji DOM
  lokal jsdom + `MediaRecorder` tiruan untuk alur UI. Rendering WebGL dan
  perekaman nyata tetap perlu dicek di peramban.

## Rev15 — Graf dua arah ke kanvas/Inspector, inti simulasi bersama, registry modul murni

- **Graf Node ↔ kanvas/Parametric Inspector dua arah**: toolbar editor graf
  mendapat status `#graph-kanvas-status` (`Kanvas: belum terhubung` /
  `Kanvas: menyiapkan…` / `Kanvas: tersinkron`) dan tombol **Terapkan ke
  Kanvas** (`#graph-apply`). Kode generator tervalidasi dikirim ke
  `POST /api/graf`; server menolak kode di luar whitelist (`E_GRAF`), menulis
  atomik `.flowform/graf.alir`, lalu membangun mesh lewat jalur CLI yang sama.
  UI memuat ulang `@param` dari berkas scratch itu; setiap parameter node
  ditulis sebagai `@param n_<id>_<kunci> ... grup=graf-<id>` sehingga
  Parametric Inspector menampilkan label manusiawi (`Kotak Lebar`, grup
  `Kotak · n1`) dan **semua parameter node** terlihat. Perubahan node/properti/
  bypass/impor/referensi dijadwalkan otomatis (`jadwalkanTerapkanGraf`,
  resolusi cepat 24³ saat sibuk) dan bila server masih sibuk diulang lewat
  timer; slider kanvas menulis `@param` scratch lalu `sinkronGrafDariParams`
  memperbarui node + kode graf. Berkas desain pengguna tidak disentuh.
- **Inti simulasi bersama + benchmark**: `parseSTL`, grid spatial hash,
  tumbukan segitiga, dan `langkahPartikel` dipindah ke modul murni
  `web/sim-inti.js` (tanpa three.js/DOM) yang diimpor `web/app.js` dan diuji
  Node (`tests/web/sim_inti.mjs`) serta diukur `scripts/bench-partikel.mjs` ->
  `docs/BENCH.md`; `window.__flowform.sim` tetap mengekspos `SIM` (termasuk
  `grid`, `stamp`, `stampVal`). Tidak ada dependensi runtime baru.
- **Registry modul Alir murni**: `GET /api/modul` menampilkan modul
  `modul/*.alir` yang lolos penyaring leksikal bersama ADR 0005
  (`shell/flowform_murni.c`), menolak symlink/berkas kotor dengan token +
  baris; bukan sandbox. Tidak ada perubahan visual panel Community pada Rev15
  (plugin JS tetap lokal, tanpa registry daring; daftar modul murni ditambahkan
  di Rev16).
- **Batasan visual dipertahankan**: viewport `#16171A`, panel `#1D1F23`,
  header/input `#25282E`, border `#2E323B`, aksen `#F4F5F7`; tanpa kartu di
  dalam kartu, tanpa border menyala, tanpa overlay tengah layar (status sibuk
  tetap di `#build-info`), dan semua 9 parameter `botol.alir` tampil saat
  aktif.
- **Bukti**: `tests/web/api.py` (`/api/graf`, `/api/param`, `/api/mesh`,
  `/api/modul`, penolakan kode graf asing), `tests/web/sim_inti.mjs`,
  `node scripts/bench-partikel.mjs`, uji DOM lokal jsdom (auto-apply node →
  scratch → inspector → mesh; slider → node). Verifikasi WebGL/dinamis di
  peramban nyata tetap di luar lingkungan pengembangan ini.

## Rev16 — Rich Obsidian Slate, CAD Studio Viewport, registry modul di UI

- **Palet & elevasi**: kanvas `#16171A`, sidebar/inspector `#1D1F23`,
  header/tab/input aktif `#25282E`, garis pemisah flat `1px solid #2E323B`.
  State aktif Ribbon, tab dokumen, tombol kamera `.viewport-toolbar`
  (`aria-pressed`), `.view-btn`, dan switch mode memakai teks/ikon
  `#A3A3A3` → `#FFFFFF` dengan indikator datar (bar 2px / garis bawah 2px),
  tanpa glow atau gradien neon.
- **Tipografi lokal**: `Inter` (400/500/600) dan `JetBrains Mono`
  (400/500/600) disajikan dari `web/fonts/` (salinan TTF + lisensi OFL dari
  `native/assets/fonts/`); tidak ada lagi tautan Google Fonts. Body memakai
  Inter dengan anti-aliasing grayscale, sedangkan angka, satuan, HUD, kode,
  dan label teknis memakai JetBrains Mono dengan `font-variant-numeric:
  tabular-nums`.
- **Viewport CAD Studio**: `computeVertexNormals()` + `MeshPhysicalMaterial`
  per bahan (PET `clearcoat 0.80`, `roughness 0.22`), environment PMREM
  prosedural, HemisphereLight + key/fill/rim light (rim putih tajam dari
  belakang-kiri), grid lantai dua lapis 2mm `#24272E` / 10mm `#353942`
  dengan fade radial serta sumbu X `#EF4444` / Z `#3B82F6` tipis.
- **Status bar**: indikator loading "Membangun mesh" tetap hanya di
  `#build-info` (status bar bawah, teks putih saat `.is-loading`); tidak ada
  overlay tengah layar. Label status memakai Inter, nilai numerik/berkas
  memakai JetBrains Mono tabular.
- **Graf Node**: grid SVG minor/mayor, node `#25282E`/tepi `#3A3F4A`,
  seleksi `#FFFFFF`, port/edge abu terang, tombol pressed putih; efek busur
  listrik memakai palet netral putih (`--electric` `#A3A3A3`,
  `--electric-hot` `#FFFFFF`) tanpa glow biru neon.
- **Community & modul murni**: panel Community kini memuat registry
  **Modul Alir Murni** dari `GET /api/modul` (nama, berkas, ukuran, SHA-256,
  serta daftar `ditolak` berisi token + baris) dengan rendering DOM
  `textContent` aman. Daftar plugin/referensi/modul diratakan menjadi baris
  berpemisah 1px (tanpa kartu di dalam kartu), switch plugin memakai state
  aktif netral putih.
- **Bukti**: `tests/web/api.py` memeriksa `/api/modul`, MIME `font/ttf`
  untuk `web/fonts/*`, dan tidak adanya Google Fonts; `sh tests/web/run.sh`,
  `node tests/web/sim_inti.mjs`, uji DOM jsdom lokal (termasuk panel modul)
  dijalankan ulang. Verifikasi WebGL/Playwright tetap perlu peramban nyata.

## Rev17 — Port native Alir murni (Rich Obsidian Slate + CAD Studio)

- Aplikasi native `native/` menyelaraskan tema: kanvas `#16171A`, panel
  `#1D1F23`, header/tab aktif `#25282E`, separator `#2E323B`; state aktif
  Ribbon/toolbar kamera/tab `#A3A3A3` → `#FFFFFF` dengan indikator datar 2px;
  tanpa glow/gradien neon.
- Ribbon native bertambah tab **Modul Murni** (Explorer, Materials, AI
  Skills, Modul Murni) dengan panel registry `modul/alat-ukur.alir` dan
  `modul/profil.alir` (status MURNI, path, ukuran KB, SHA-256 2 baris,
  catatan penyaring ADR 0005). Ini snapshot data nyata di Alir murni; panel
  web tetap memakai `GET /api/modul` dinamis.
- Pipeline 3D bridge: normal verteks dinormalisasi (setara
  `computeVertexNormals()`), material mengkilap `roughness 0.22` /
  `clearcoat 0.80` dengan warna bahan aktif dari Alir (PET `#DCE8F2`,
  aluminium `#D6D9DE`), shader 3-point + rim light, grid lantai dua lapis
  2mm `#24272E` / 10mm `#353942`, sumbu X `#EF4444` / Z `#3B82F6`, clear
  `#16171A`.
- Font tetap lokal di `native/assets/fonts/` (Inter + JetBrains Mono OFL).
  Status bar: label Inter, nilai angka/berkas JetBrains Mono; tanpa overlay
  loading tengah layar.
- Bukti: `FLOWFORM_XVFB=1 sh native/tests/smoke.sh` — build, headless 3
  frame, 55 cek `unit_ui.alir`, render OpenGL ES 3.0 nyata
  `artifacts/native/frame-1280x800.png`. Batasan: tab native masih
  `botol.alir`/`braket.alir` dengan 9 parameter placeholder; `graf.alir`,
  `/api/modul` langsung, dan mesh STL inti belum ada di native.

## Rev18 — Panel Community plugins gaya Obsidian

- Panel Community (`#pane-komunitas`) dirombak mengikuti halaman Community
  plugins Obsidian dalam batas Rich Obsidian Slate:
  - Judul `Community plugins` + penghitung `2/4 aktif`.
  - Notice kepercayaan berikon gembok: plugin lokal berjalan di peramban
    tanpa sandbox.
  - Toolbar pencarian `#plugin-search` (filter nama/id/penulis/deskripsi/
    kategori/izin) dan segmented filter `Semua / Aktif / Nonaktif` dengan
    jumlah dinamis; pencarian kosong menampilkan pesan `plugin-empty`.
  - Baris plugin datar: ikon kategori 28px (efek/simulasi/referensi), nama,
    versi · penulis, deskripsi, badge kategori, ringkasan aktivitas plugin,
    dan switch `role="switch"` di kanan; hover `#202329`, tanpa kartu
    bertumpuk.
  - Modul Alir Murni dan Referensi Barang tetap di bawahnya dengan baris
    datar konsisten; status `MURNI`/`ditolak` berbentuk badge.
- Bukti: uji DOM jsdom lokal (filter Aktif/Nonaktif, pencarian, empty state,
  toggle plugin, registry modul, referensi → graf) lulus; `sh tests/web/run.sh`
  lulus.

## Rev19 — Audit & poles total UI (design-system + transitions + CAD studio)

- **Audit sistem desain**: seluruh panel (Explorer, Community Plugins, Graf
  Node, Viewport 3D, Parametric Inspector) memakai permukaan
  `#16171A`/`#1D1F23`/`#25282E` dan separator `1px solid #2E323B`; sisa warna
  legacy inspector (`#262626`, `#32363F`, `#8A8A8A`, `#3A404C`), radius kartu
  lama (`6–8px`) dan token HorizonUI yang tak terpakai dibersihkan. Tombol
  utama `Generate Mesh`/aksi primer kini putih datar `#FFFFFF` dengan teks
  `#16171A` sebagai satu aksi utama per area.
- **Tipografi**: `Inter` untuk UI, `JetBrains Mono` +
  `font-variant-numeric: tabular-nums` untuk angka, satuan, HUD, metadata
  teknis, kode, dan parameter (termasuk `param-foot`).
- **Micro-interactions**: token motion transitions.dev diperluas
  (`--ease-bounce-strong`, `--distance-small/medium`, `--scale-small/tiny`,
  `--blur-medium`, `--tabs-*`, `--toggle-*`); ditambahkan animasi indikator
  tab dokumen, reveal panel sidebar kiri/kanan lewat transisi grid+opacity
  (tertangani saat resizer), animasi masuk pane/daftar parameter, sliding pill
  filter segmented `Semua/Aktif/Nonaktif`, toggle plugin double-bounce,
  hover-in/out baris Explorer/Community/Referensi/Modul, serta transisi
  `--fill` slider inspector/simulasi via `@property --fill`. Semua dibungkus
  guard `prefers-reduced-motion`, dan `body.resizing` menonaktifkan transisi
  grid agar drag resizer tetap instan.
- **Graf Node**: node mendapat garis header `.node-rule`, state hover/selected
  lebih kontras, edge terkait node terpilih menyala putih, routing bezier
  diperlebar, drag di-snap ke grid 10px, dan dialog editor punya animasi
  masuk singkat.
- **Viewport 3D**: tetap `computeVertexNormals()`, material fisik per bahan
  (`clearcoat 0.80`, `roughness 0.22` untuk PET), 3-point + rim light, grid
  2mm/10mm dan sumbu X/Z; ditambah `ACESFilmicToneMapping` (exposure 1.06)
  agar highlight studio lebih terkendali dan kontras.
- **Catatan skill**: `affectui` tidak terpasang di lingkungan ini;
  `transitions-ui-generation` sengaja tidak dipasang sebagai overlay generasi
  pada aplikasi CAD harian (sesuai aturan skill untuk UI yang sering dibuka);
  sebagai gantinya dipakai transisi dialog/pane ringan.
- **Bukti**: `sh tests/web/run.sh` (kontras, `ui_api.py`, `sim_inti`) lulus; uji
  DOM jsdom lokal (termasuk filter/pencarian plugin, toggle, graf, modul)
  lulus. Playwright/Chromium tetap tidak tersedia di lingkungan ini.

## Rev20 — Asisten AI BYOK di UI web

- **Tab ribbon baru `Asisten AI`** (`#tab-chat` → `#pane-chat`): header status
  (`BYOK siap` / `lokal siap` / `belum diatur`), tombol **Provider** yang
  membuka form endpoint/model/API key, daftar percakapan `role=log`, composer
  textarea (Enter kirim, Shift+Enter baris baru, Stop saat sibuk) dan tombol
  **Bersihkan**.
- **Penyimpanan lokal**: konfigurasi `{endpoint, model, apiKey, konteks,
  tersimpan}` di `localStorage` (`flowform.byok.v1`), tidak dikirim ke server
  Flowform; API key bisa dihapus lewat **Hapus kunci**. Status header memakai
  ellipsis saat model panjang.
- **Fungsi nyata**: `endpointChat()` menormalkan base URL (`.../v1` →
  `/v1/chat/completions`, endpoint penuh dipertahankan, protocol hanya
  http/https), request `POST` JSON `{model, messages, temperature}` dengan
  `Authorization: Bearer` bila key ada, konteks desain aktif opsional (berkas,
  bahan, mode, parameter), parsing `choices[0].message.content` (string atau
  array part), batas waktu 90 detik + AbortController, pesan galat HTTP/CORS
  yang jelas di bubble chat.
- **Bukan agen otonom**: system prompt melarang mengklaim mengubah berkas/
  mesh; tidak ada tool-calling/akses shell. Agen otonom tetap lewat
  MCP/OpenCode.
- **Gaya**: panel chat datar Rich Obsidian Slate (permukaan `#16171A`/
  `#1D1F23`/`#25282E`, separator `#2E323B`), bubble user `#25282E`, error
  `#2A171A`, metadata JetBrains Mono tabular-nums, transisi token + guard
  reduced-motion. Semua kontrol punya `aria-label`.
- **Bukti**: uji DOM jsdom lokal dengan `fetch` tiruan (simpan config, header
  Bearer, body + konteks `botol.alir`/`radius_badan=36,5 mm`, jawaban tampil,
  error HTTP 401 tampil, hapus kunci, bersihkan riwayat) lulus; `sh tests/web/run.sh`
  lulus (Playwright tetap dilewati bila tidak tersedia).

## Rev21 — Panel Asisten AI gaya Obsidian + eksekusi aksi desain

- **Tata letak**: panel memakai flex penuh tinggi sidebar; form
  `ENDPOINT / MODEL / API KEY` menjadi popover `.chat-config` yang
  tersembunyi default (dibuka tombol Provider, otomatis tertutup setelah
  Simpan, klik luar/Escape menutup) sehingga ruang percakapan maksimal.
- **Composer vertikal**: textarea penuh lebar panel 3 baris
  (`placeholder="Minta ubah ukuran atau tanya desain..."`, auto-grow 52–112px)
  di atas baris kontrol berisi checkbox `Konteks` dan tombol ikon Kirim/Stop
  di kanan; tombol Bersihkan berupa ikon di bar atas.
- **Blok chat datar ala Obsidian/Cursor**: tanpa bubble berwarna; setiap
  pesan dipisah `border-bottom: 1px solid #2A2C30`, metadata mono tabular,
  badge konfirmasi aksi `✓`/`✗` di bawah jawaban AI. Quick prompts
  (`Perbesar botol 20%`, `Tipiskan dinding jadi 2mm`, `Cek kekuatan bahan`)
  tampil hanya saat chat kosong.
- **Aksi nyata via JSON terstruktur**: system prompt memuat daftar parameter
  (nilai/min/maks/langkah), bahan aktif/tersedia, mode, dan format
  `{"actions":[...]}` untuk `set_param`, `set_material`, `set_mode`. Parser
  `parseAksiChat` mencabut blok aksi dari teks (fenced/raw/embedded JSON),
  `eksekusiAksiChat` memvalidasi lalu memanggil `/api/param` dan endpoint baru
  `POST /api/bahan` (menulis literal `ff_bahan("...")` secara atomik dengan
  validasi 9 bahan inti + `hash_diharapkan`), menerapkan mode, lalu memicu
  Generate Mesh sekali dan menampilkan badge `✓ tinggi_badan → 150 mm`,
  `✓ bahan → aluminium`, `✓ Generate Mesh`.
- **Bukti**: uji DOM jsdom lokal dengan `fetch` tiruan dan server nyata pada
  salinan `.flowform/ui-test/chat-botol.alir`: aksi mengubah berkas
  (`tinggi_badan = 150.0`, `ff_bahan("aluminium")`), membangun ulang mesh,
  memperbarui status bar, dan menampilkan badge; `tests/web/api.py` menguji
  `/api/bahan`; `sh tests/web/run.sh` lulus.

## Rev22 — Clay shading, tombol biru tunggal, humanizer label, label dimensi halus

- **Viewport clay shading**: mode Artistik web tidak lagi memakai material
  iridesen/pelangi; memakai `CLAY_3D` `#9CA3AF` matte + pencahayaan netral.
  Arah key/rim web diselaraskan ke `(0.55, 0.75, 0.35)` /
  `(-0.60, 0.40, -0.68)`. Shader native `FS3D` memakai clay matte `#9CA3AF`
  dengan Half-Lambert + rim light dari dua arah statis yang sama (tanpa
  pemetaan normal ke RGB pastel); mode Fisika web tetap PBR bahan aktif.
- **Tombol utama vs sekunder**: `.btn` sekunder `#24272E` / tepi `#353942` /
  teks `#E2E8F0`; `.btn-primary` biru `#2563EB` / hover `#1D4ED8` / tepi
  `#3B82F6` / teks `#FFFFFF` **hanya** untuk `#btn-generate` (Generate Mesh).
  Tombol `Buka Editor Graf`, `Buka Tabel Periodik`, `Putar`, `Reset`, chat,
  agen, dan tool graf kembali sekunder. Native: `tombol(...)` sekunder untuk
  Reset/Export/resolusi dan `tombol_utama(...)` biru hanya Generate Mesh.
- **Humanizer label @param**: `formatLabelParam()` di web dan
  `format_label_param(teks)` murni Alir di native mengubah `snake_case` jadi
  Title Case (`radius_badan` → `Radius Badan`, `tebal_ulir` → `Tebal Ulir`)
  sebelum digambar di Parametric Inspector (dan daftar parameter Explorer
  native).
- **Panel kiri bersih**: paragraf `.panel-copy` di panel Unsur Periodik, Graf
  Node, dan Simulasi VFX web dihapus (termasuk `#sim-desc`); label diseragamkan
  ke Bahasa Indonesia (`Pemikat`, `Lewati`, ringkasan `Simpul/Koneksi/
  Dilewati/Keluaran`). Native menghapus catatan deskriptif di panel Modul
  Murni; hanya judul, data, dan metrik.
- **Label dimensi T/P/L**: kotak sprite web memakai latar `#16181D` alpha 180
  (`rgba(22, 24, 29, 0.706)`) + tepi tipis `#2D3139`; jangkar di sudut
  proyeksi bounding box dan digeser 7px layar keluar lewat
  `perbaruiLabelDimensi()` tiap frame.
- **Bukti**: `tests/web/api.py` memeriksa tombol/paragraf/clay/humanizer;
  uji DOM jsdom lokal lulus; `sh tests/web/run.sh` lulus; native
  `FLOWFORM_XVFB=1 sh native/tests/smoke.sh` lulus (60 cek + render GLES3).

## Rev23 — Keamanan server lokal + penyimpanan BYOK

- Server `flowformd` memvalidasi `Host` (`127.0.0.1/localhost` + port),
  `Origin` non-GET, `Content-Type: application/json`, dan token sesi acak
  `/dev/urandom` yang disuntikkan ke `index.html` + header
  `X-Flowform-Token`; `/api/bahan` memakai validator JSON string ketat + batas
  4 KiB. UI `apiPost` mengirim token dari meta.
- Panel Asisten AI: API key default di `sessionStorage` (hilang saat tab
  ditutup); opsi **Simpan permanen** (checkbox dengan peringatan) menulis ke
  `localStorage` dengan flag `permanen: true`; data lama tanpa flag dimigrasi
  ke `sessionStorage` dan dihapus dari `localStorage`; `Hapus kunci`
  membersihkan keduanya. Key tidak masuk log/ekspor/konteks desain.
