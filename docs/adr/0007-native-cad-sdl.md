# ADR 0007 — Aplikasi native CAD (Alir + FFI C minimalis: SDL2, OpenGL ES 3.0, stb_truetype)

- Status: **diusulkan** (tahap awal / kerangka)
- Tanggal: 2026-12-26
- Terkait: ADR 0006 (cangkang HTTP & UI web), ADR 0009 (`daftar_int`),
  ADR 0012 (`float`), ADR 0017 (`perakit`)

## Konteks

UI Flowform saat ini adalah web (HTML/CSS/JS + three.js) yang dilayani
`build/flowformd`. Kita ingin aplikasi **native CAD** dengan antarmuka
Obsidian + workstation CAD, ditulis dalam **Alir murni** (`.alir`) tanpa
ImGui/Raygui/Web, yang hanya memakai C untuk lapisan OS/GPU/font:

- SDL2 — jendela, input mouse/sentuh/papan tunjuk;
- OpenGL ES 3.0 — render 2D/3D terakselerasi perangkat keras;
- `stb_truetype.h` — rasterisasi `.ttf` (Inter & JetBrains Mono).

## Analisis kemampuan C FFI compiler Alir di repositori ini

Compiler terkunci: **Alir 3.7.1** (`ALIR_VERSION=3.7.1`,
`.toolchain/alir-3.7.1/v3/build/alir-v3`).

| Jalur | Dukungan FFI | Bukti |
|---|---|---|
| Bahasa aman v3 native (`alir-v3 --emit-c`, default) | **Tidak ada FFI pengguna.** Tidak ada pointer bebas, tidak ada deklarasi `ekstern`; parser menolak `ekstern` (`E2002`). Builtin hanya I/O/float/koleksi/`ambil_env`/`ada_file`; `jalankan` belum ada. | `docs/spec.md` §3/§6, `v3/compiler.alir:572` |
| `alir-v3 --kompat-v02` | `ekstern`/`sertakan` **dibuang** saat ekspansi; nama FFI internal (`write`, `ffi_*`, `env_read`, …) dipetakan ke builtin internal, bukan simbol pengguna. | `v3/docs/adr/0012-float.md`, `v3/src/sema_tables.flow` |
| Seed v0.2 beku (`v3/build/seed`, ikut dibangun `make -C v3 all`) | **FFI C penuh**: `ekstern fungsi nama(...) -> tipe;` dan `sertakan` (`#include`) didukung, emisi C memanggil simbol C dengan nama asli (`__asm__("ffi_os_...")`). | Probe: `ekstern fungsi ffi_test(x: int, s: teks) -> int;` → `extern int64_t ... __asm__("ffi_test")` |
| Tooling `alir run/build` | Kompilasi `--emit-c` lalu `cc -std=c11 -O2 ... cfile -o out` **tanpa** flag link tambahan. | `.toolchain/.../v3/alir:192-193,262` |

Batasan seed v0.2 yang memengaruhi desain:

- Tipe: `int` (64-bit), `bool`, `teks`, `ptr`, `struktur`, `enum`, array
  tetap, slice; **tanpa `float`** dan tanpa operator bit (`& | ^ << >>`).
- Nilai balik `ekstern ... -> int` dipaksa `(int64_t)(int32_t)`: semua fungsi
  bridge mengembalikan nilai kecil (< 2^31); argumen tetap 64-bit.
- `teks` diteruskan ke C sebagai `int64_t` berisi pointer C-string
  (NUL-terminated); `ptr` diteruskan sebagai `void *`.
- `impor "berkas.alir"` bersifat teks dan relatif terhadap **direktori
  berkas sumber** (`app.alir` mengimpor `"ffi_os.alir"`,
  `tests/unit_ui.alir` mengimpor `"../ffi_os.alir"`).
- `state` global & lokal, rekursi, `selama`, `jika/selain jika`, `%`,
  `teks_gabung`, `teks_dari_arr`, `tulis_teks`/`cetak_teks` tersedia;
  `lanjut`/`henti` tidak.

Karena itu, satu-satunya jalur FFI yang benar-benar ada **hari ini** tanpa
mengubah compiler terkunci adalah **seed v0.2**. Kode aplikasi tetap 100%
`.alir` murni; hanya bridge kecil di C yang berisi SDL2/GLES3/stb.

## Keputusan

### 1. Dua dunia kompilasi, satu sumber Alir murni

- `native/ffi_os.alir` — deklarasi `ekstern` + konstanta API bridge.
- `native/ui_obsidian.alir` — engine UI immediate-mode murni Alir: tema,
  layout, gambar 2D (`gambar_kotak`, `gambar_garis_1px`, `gambar_teks`,
  `cek_interaksi_rect`), slider, state, format angka.
- `native/app.alir` — titik masuk (`utama`): loop frame + input + panggil UI.
- `native/ffi_os.c` — **satu-satunya C**: SDL2 window/input, OpenGL ES 3.0
  (batch quad 2D + tekstur atlas glyph + pipeline 3D sederhana), stb_truetype,
  dan mode `--headless` untuk CI (tanpa display/GL).
- `native/build.sh` — menyusun `seed --emit-c` + `ffi_os.c`, link
  `-lSDL2 -lGLESv2 -lEGL -lm` (pkg-config bila ada), plus target `headless`
  dan `unit`. Kesiapan Android NDK: bridge hanya memakai SDL2 + GLES3/EGL
  (tanpa X11), build menerima `CC`/`CFLAGS`/`LDFLAGS` dari NDK dan
  `SDL_main` didokumentasikan di `native/README.md`.

### 2. Batas tanggung jawab

- **Alir**: seluruh keputusan UI (posisi, warna, teks, hit-test, slider,
  state tab/sidebar, format angka, status bar, kontrol kamera).
- **C bridge**: hanya operasi primitif OS/GPU (`ffios_*`): buka jendela,
  baca input, gambar kotak/garis/teks, gambar viewport 3D, swap buffer.
  Tidak ada logika tata letak atau komponen UI di C.

### 3. Tema & layout (Obsidian Dark Matte)

- Kanvas `#1E1E1E`, ribbon `#141517` (40px), panel `#18191B`, hover/aktif
  `#25272B`, hairline `#2A2C30`, aksen datar `#7F6DF2` (tanpa glow/gradasi),
  sudut 0–2px.
- Left Ribbon 40px (toggle sidebar, Explorer, Materials, AI Skills, Settings).
- Explorer collapsible 230px (baris 28px, 13px Inter).
- Document Tab Bar 36px + breadcrumb/kontrol 28px (mode, resolusi,
  Generate Mesh) di atas viewport.
- Viewport 3D di tengah (grid lantai + mesh lathe sederhana yang mengikuti
  parameter; orbit/zoom di Alir).
- Right Parametric Inspector 260px: header 28px, grup BADAN/LEHER/PEGANGAN,
  baris slider presisi 28px (label Inter 13px | slider mini | angka
  JetBrains Mono 12.5px | unit `mm` redup | reset), Ekspor di bawah.
- Status Bar 24px: Mesh aktif, tris, volume cm³, bahan, build info, dengan
  pemisah vertikal `#2E3138`.

### 4. Angka tanpa float di sisi Alir

Nilai parameter disimpan sebagai integer fixed-point **mili-mm**
(`36,5 mm` = `36500`). Format desimal Indonesia (`36,5`, `205,82 cm³`,
`21.184 tris`) dilakukan murni di Alir; bridge hanya menggambar teks.

## Konsekuensi

- Kode UI native adalah dialek v0.2 (karena keterbatasan FFI compiler);
  migrasi ke v3 native menunggu FFI pengguna resmi di Alir (mis. `ekstern`
  di v3) — cukup mengganti `ffi_os.alir`/build, bukan `ui_obsidian.alir`.
- Geometri CAD di tahap ini adalah mesh lathe placeholder di bridge yang
  digerakkan parameter; integrasi mesh SDF/STL penuh menyusul lewat inti
  `lib/src`/CLI.
- Font Inter & JetBrains Mono serta `stb_truetype.h` ditambahkan dengan
  lisensi OFL-1.1 / MIT-PublicDomain; tidak ada dependensi UI eksternal.
- Uji: `native/tests/unit_ui.alir` (logika UI murni + headless) dan
  `native/tests/smoke.sh` (build + headless frame + ringkasan), dijalankan
  job CI `native`.

## Status implementasi (tahap awal)

- `native/ffi_os.alir` + `native/ffi_os.c` (SDL2, OpenGL ES 3.0, stb_truetype,
  mode headless) dan `native/stb_impl.c`.
- `native/ui_obsidian.alir` (engine UI murni Alir: `gambar_kotak`,
  `gambar_garis_1px`, `gambar_teks`, `cek_interaksi_rect`, tema, layout,
  slider, format angka tanpa alokasi di loop frame) + `native/app.alir`.
- `native/build.sh` (Alir -> C -> bridge; `pkg-config` SDL2/GLES3/EGL) dan
  `native/tests/unit_ui.alir` (55 cek) + `native/tests/smoke.sh`.
- Bukti lokal (Termux aarch64, SDL2 2.32.10, Mesa 26.3.3, Xvfb):
  `FLOWFORM_XVFB=1 sh native/tests/smoke.sh` lulus - headless 3 frame
  (`kotak=429, garis=567, teks=492, tris=4480, font=true`), 55 cek unit UI
  lulus, dan render GLES3 nyata 2 frame menghasilkan
  `artifacts/native/frame-1280x800.png`.
- Job CI `native` menjalankan langkah yang sama di Ubuntu + Xvfb dan
  mengunggah artefak `native-screens`.

## Catatan implementasi Rev16 (2026-12-27)

- Tema native diselaraskan ke **Rich Obsidian Slate / CAD Studio**: kanvas
  `#16171A`, panel `#1D1F23`, header/tab aktif `#25282E`, separator
  `#2E323B`; state aktif Ribbon/toolbar kamera/tab `#A3A3A3` → `#FFFFFF`
  dengan indikator datar 2px.
- Ribbon native bertambah tab **Modul Murni** (4 item navigasi) dengan panel
  registry `modul/alat-ukur.alir` + `modul/profil.alir` (status MURNI, path,
  ukuran, SHA-256, catatan ADR 0005) — snapshot data nyata di Alir murni.
- Pipeline 3D bridge ditingkatkan: normal verteks dinormalisasi (setara
  `computeVertexNormals`), material mengkilap `roughness 0.22` /
  `clearcoat 0.80` dengan warna bahan aktif dari Alir, shader tiga titik +
  rim light, grid lantai dua lapis minor 2mm `#24272E` / mayor 10mm `#353942`
  dan sumbu X `#EF4444` / Z `#3B82F6`; background clear `#16171A`.
- Font Inter/JetBrains Mono tetap lokal di `native/assets/fonts/` (stb_truetype).
  Uji `unit_ui.alir` menjadi 55 cek; render GLES3 nyata via Xvfb menghasilkan
  `artifacts/native/frame-1280x800.png`.

## Catatan implementasi Rev22 (2026-12-27)

- **Clay shading**: shader `FS3D` tidak lagi memetakan normal ke RGB pastel;
  permukaan solid memakai clay matte `#9CA3AF` dengan Half-Lambert dari key
  statis `(0.55, 0.75, 0.35)` dan rim statis `(-0.60, 0.40, -0.68)` (tanpa
  warna pelangi). Grid/wireframe/flat tetap memakai `u_warna` + `u_terang`.
- **Tombol**: helper `tombol(...)` sekunder `#24272E` / tepi `#353942` / teks
  `#E2E8F0` untuk Reset, Export, resolusi; `tombol_utama(...)` biru `#2563EB`
  (hover `#1D4ED8`, tepi `#3B82F6`, teks `#FFFFFF`) hanya untuk Generate Mesh.
- **Humanizer label**: `format_label_param(teks)` murni Alir (iterasi byte
  `byte_teks`, `_` 95 → spasi 32, kapitalisasi huruf pertama/after space)
  dipakai di baris Parametric Inspector dan daftar parameter Explorer.
- **Panel kiri**: catatan deskriptif di panel Modul Murni dihapus; hanya judul,
  data, dan metrik. Paragraf deskripsi panjang di panel web Graf Node, Unsur
  Periodik, dan Simulasi VFX juga dihapus; label panel diseragamkan ke Bahasa
  Indonesia (Pemikat, Lewati, Simpul/Koneksi/Dilewati/Keluaran).
- **Label dimensi web**: kotak T/P/L memakai latar `#16181D` alpha 180
  (`rgba(22,24,29,0.706)`) + tepi `#2D3139`, berjangkar di sudut proyeksi
  bounding box dengan offset layar 7px keluar (`perbaruiLabelDimensi`).
- **Bukti**: `FLOWFORM_XVFB=1 sh native/tests/smoke.sh` lulus dengan 60 cek
  unit UI + render GLES3 nyata; `sh tests/web/run.sh` lulus.

> **Catatan jalur (2026-12-28):** folder `ui/` kini bernama `web/`, tes UI ada di `tests/web/`, dan `third_party/stb` pindah ke `native/third_party/stb`. Isi keputusan tidak berubah.
