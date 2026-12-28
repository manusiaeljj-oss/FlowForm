# Flowform Native CAD (tahap awal)

Aplikasi native CAD Flowform yang ditulis dalam **Alir murni** (`.alir`)
dengan antarmuka **Rich Obsidian Slate / CAD Studio** (setara UI web Rev16).
Tidak memakai ImGui, Raygui, Web/HTML/JS, atau library UI eksternal. C hanya
dipakai sebagai bridge tipis ke SDL2, OpenGL ES 3.0, dan `stb_truetype.h`.

Analisis lengkap kemampuan C FFI compiler Alir ada di
[`docs/adr/0007-native-cad-sdl.md`](../docs/adr/0007-native-cad-sdl.md).
Ringkasnya: **Alir 3.7.1 native belum punya FFI pengguna**; satu-satunya jalur
`ekstern` yang bekerja adalah seed v0.2 yang ikut toolchain. Aplikasi ini
memakai seed tersebut untuk lapisan UI native, sementara inti geometri/CLI
tetap memakai Alir 3.7.1.

## Berkas

| Berkas | Isi |
|---|---|
| `native/ffi_os.alir` | deklarasi `ekstern` minimalis (`ffios_*`) + konstanta font/alignment |
| `native/ui_obsidian.alir` | **engine UI immediate-mode murni Alir**: `gambar_kotak`, `gambar_garis_1px`, `gambar_teks`, `cek_interaksi_rect`, tema Rich Obsidian Slate, layout, slider presisi, panel Modul Alir Murni, format angka (tanpa alokasi di loop frame) |
| `native/app.alir` | titik masuk: `ffios_init` → loop `begin_frame / baca_input / gambar_ui / end_frame` |
| `native/ffi_os.c` | bridge C tipis: SDL2 window/input, batch quad 2D OpenGL ES 3.0, atlas glyph stb_truetype, pipeline 3D sederhana, mode headless |
| `native/stb_impl.c` | unit kompilasi implementasi `stb_truetype` |
| `native/assets/fonts/` | font lokal Inter (Regular/Medium/SemiBold) + JetBrains Mono (Regular/Medium), lisensi OFL-1.1, dimuat via stb_truetype |
| `native/build.sh` | kompilasi Alir → C + bridge + link SDL2/GLES3/EGL |
| `native/tests/unit_ui.alir` | 60 cek logika UI murni + input sintetis via headless |
| `native/tests/smoke.sh` | build + headless + unit + render GL nyata via Xvfb (bila ada) |
| `native/third_party/stb/` | `stb_truetype.h` (MIT/Public Domain) |

## Arsitektur

```
Alir murni (seed v0.2)                    C bridge (ffi_os.c)
┌──────────────────────────┐   ffios_*   ┌──────────────────────────────┐
│ app.alir                 │────────────▶│ SDL2: window + input         │
│ ui_obsidian.alir         │◀────────────│ OpenGL ES 3.0:               │
│  - tema/layout/hit-test  │  int saja   │  - batch quad 2D + atlas R8  │
│  - slider presisi 28px   │             │  - pipeline 3D (grid + lathe)│
│  - format angka murni    │             │ stb_truetype: Inter/JetBrains│
└──────────────────────────┘             └──────────────────────────────┘
```

- **Alir** memutuskan seluruh UI: posisi, warna datar, teks, hit-test,
  state tab/sidebar, nilai parameter fixed-point mili-mm, format desimal
  Indonesia, kontrol kamera, dan status bar.
- **C bridge** hanya menggambar primitif; tidak ada layout/komponen UI di C.
- Nilai parameter disimpan sebagai integer mili-mm (`36,5 mm` = `36500`)
  karena dialek seed belum punya `float`.
- Loop frame **bebas alokasi teks**: angka digambar per digit dengan helper
  murni Alir (`ui_gambar_desimal`, `ui_gambar_ribuan`), bukan `teks_gabung`.
- Warna netral datar: state aktif Ribbon/toolbar kamera/tab memakai `#FFFFFF`
  di atas `#25282E` (indikator bar 2px), state istirahat `#A3A3A3`; tanpa glow,
  tanpa gradasi neon, sudut 0–2px.

## Tata letak (Rich Obsidian Slate / CAD Studio)

- Permukaan: kanvas `#16171A`, panel sidebar/inspector `#1D1F23`, header/tab
  aktif/input `#25282E`, garis pemisah `1px solid #2E323B`.
- Left Ribbon `40px` (`#16171A`): toggle sidebar, Explorer, Materials, AI
  Skills, **Modul Murni**, Settings (popover Peta jalan). Ikon istirahat
  `#A3A3A3` → aktif `#FFFFFF` dengan bar kiri 2px putih di atas `#25282E`.
- Collapsible sidebar `230px` (`#1D1F23`), baris 28px, 13px Inter; view
  Materials dengan swatch + densitas monospace; view AI Skills; view **Modul
  Murni** menampilkan registry `modul/alat-ukur.alir` dan `modul/profil.alir`
  (status MURNI, path, ukuran KB, SHA-256 64 hex dibungkus 2 baris) tanpa
  paragraf deskripsi panjang.
- Document Tab Bar `36px` + breadcrumb/kontrol `28px`: tab aktif `#25282E`
  dengan garis atas 2px `#FFFFFF`, tab istirahat `#A3A3A3`; kontrol resolusi
  (klik siklus `24³..96³`) dan tombol aksi utama **Generate Mesh** biru
  `#2563EB` (hover `#1D4ED8`, tepi `#3B82F6`, teks putih); tombol sekunder
  (`Reset`, `Export`, resolusi) memakai `#24272E` / tepi `#353942` / teks
  `#E2E8F0`.
- Viewport 3D di tengah (kanvas `#16171A`): mesh lathe berongga (bahu
  membulat, bibir/ulir leher, pegangan torus) yang mengikuti 9 parameter,
  normal verteks dihaluskan + dinormalisasi (setara `computeVertexNormals()`),
  **clay shading matte netral** `#9CA3AF` dengan Half-Lambert (key statis
  `(0.55, 0.75, 0.35)`) + rim light (statis `(-0.60, 0.40, -0.68)`) tanpa
  warna pelangi, bayangan kontak lembut, grid lantai dua lapis minor 2mm
  `#24272E` + mayor 10mm `#353942`, sumbu X merah `#EF4444` dan Z biru
  `#3B82F6`; drag orbit, roda zoom, tombol `Depan/Atas/Kanan/Iso/Fit`,
  toolbar kamera dengan latar aktif `#25282E` + bar putih, wireframe, edges,
  putar otomatis.
- Explorer menampilkan pohon folder (`examples/lib/skills/docs`), ringkasan
  berkas (parameter, grup, bahan, resolusi, segitiga, volume, massa), dan
  daftar 9 parameter.
- Right Parametric Inspector `260px`: header + tombol `Reset` sekunder +
  grup `BADAN`, `LEHER`, `PEGANGAN` (11px/600/0.06em `#9AA1AD`), baris 28px
  `label Inter 13px (dihumanisasi: Radius Badan, Tebal Ulir) | slider mini |
  angka JetBrains Mono | mm redup | reset`, meta berkas aktif, seksi `EKSPOR`.
- Status Bar `24px`: label Inter, nilai numerik/berkas JetBrains Mono
  (`tabular-nums`), pemisah vertikal `#2E323B`; menampilkan `Mesh aktif
  <berkas> | status + tebal | peringatan dinding tipis | tris | Volume cm³ |
  Bahan PET/aluminium | ms · resolusi`. Status loading tetap di baris status,
  tanpa overlay tengah viewport.

## Build & jalankan

Prasyarat: toolchain Alir terkunci (`make toolchain`), `cc`, serta SDL2 +
header OpenGL ES 3.0/EGL.

```sh
# Termux (X11 via Termux:X11)
pkg install sdl2 mesa-dev xorg-server-xvfb   # xvfb opsional untuk uji lokal
make toolchain
sh native/tests/smoke.sh                     # build + headless + unit (+ render Xvfb)
FLOWFORM_XVFB=1 sh native/tests/smoke.sh     # paksa uji render GL nyata lokal

# Jalankan aplikasi (butuh display X11 / Termux:X11)
FLOWFORM_FONTS="$PWD/native/assets/fonts" ./build/native/flowform-native

# Linux Debian/Ubuntu
sudo apt-get install libsdl2-dev libgles2-mesa-dev libegl1-mesa-dev xvfb
sh native/tests/smoke.sh
```

Variabel lingkungan:

| Variabel | Arti |
|---|---|
| `FLOWFORM_FONTS` | direktori berisi 5 berkas `.ttf` (default dicari di `native/assets/fonts`, `assets/fonts`, relatif executable) |
| `FLOWFORM_HEADLESS=1` | mode tanpa jendela/GL (CI): merekam statistik gambar |
| `FLOWFORM_FRAMES=N` | berhenti otomatis setelah N frame (headless maupun X11) |
| `FLOWFORM_DUMP=path.ppm` | tulis framebuffer terakhir ke PPM (butuh GL nyata) |
| `FLOWFORM_DEBUG=1` | log langkah inisialisasi/render ke stderr |

## Uji

`native/tests/smoke.sh` menjalankan:

1. `native/build.sh` — Alir → C → bridge → `build/native/flowform-native`;
2. mode headless 3 frame → JSON `{ok, frames, kotak, garis, teks, tris, font}`;
3. `tests/unit_ui.alir` — 60 cek: konstanta layout (40/230/36/28/260/24),
   palet Rich Obsidian Slate + state aktif `#FFFFFF`/`#A3A3A3`, tombol
   sekunder/utama biru, humanizer `format_label_param`, format angka,
   `cek_interaksi_rect`, tab dokumen + bahan aluminium, panel Modul Alir Murni
   (nama/path/ukuran/SHA-256), sidebar lipat, slider (drag, kuantisasi
   langkah, reset baris, roda mouse, reset semua), wireframe, preset kamera,
   popover settings;
4. bila `xvfb-run`/`Xvfb` tersedia: render OpenGL ES 3.0 nyata 2 frame,
   simpan `artifacts/native/frame-1280x800.ppm` lalu konversi ke PNG.

CI menjalankan job `native` di Ubuntu dengan dependensi SDL2/GLES3/Xvfb dan
mengunggah artefak `native-screens`.

## Porting Android NDK

Bridge hanya memakai SDL2 + `GLES3/gl3.h` + EGL + stb_truetype (tanpa X11),
sehingga siap diporting:

1. Bangun SDL2 untuk Android (NDK `android-build` atau prebuilt) dan arahkan
   `CC`, `CFLAGS`, `LDFLAGS` di `native/build.sh` ke toolchain NDK
   (`aarch64-linux-android<API>-clang`) dengan `-lSDL2 -lGLESv2 -lEGL -lm -llog`.
2. Untuk Android, SDL2 memakai `SDL_main`: kompilasi C hasil Alir dengan
   `-Dmain=SDL_main` (atau bungkus `utama()` sebagai `JNI`/`SDL_main`),
   lalu panggil `SDL_AndroidGetExternalStorageState`/asset manager bila perlu.
3. Letakkan 5 `.ttf` di APK `assets/fonts/` (bridge sudah mencari
   `assets/fonts/...`); input sentuh sudah ditangani (`SDL_FINGER*`).
4. `SDL_GL_CONTEXT_PROFILE_ES` 3.0 dan `SDL_WINDOW_ALLOW_HIGHDPI` sudah
   diset; renderer memakai ukuran drawable vs ukuran logis untuk HiDPI.

## Batasan tahap awal

- Mesh 3D adalah **placeholder lathe/torus** di bridge yang digerakkan
  parameter (bukan hasil inti SDF/STL `lib/src`); integrasi mesh nyata
  menyusul lewat API/CLI inti.
- Slider/klik/roda sudah aktif; edit angka langsung via keyboard dan
  ekspor berkas nyata belum diimplementasikan (tombol Ekspor baru menandai
  status).
- Kode UI memakai dialek v0.2 seed karena keterbatasan FFI compiler v3.7.1;
  saat Alir v3 punya `ekstern` resmi, cukup ganti `ffi_os.alir`/build tanpa
  mengubah `ui_obsidian.alir`.
- Panel **Modul Murni** native adalah snapshot data nyata `modul/*.alir`
  (nama, path, ukuran, SHA-256) yang ditanam di Alir; belum membaca
  `/api/modul`/filesystem secara langsung. Bila isi `modul/` berubah,
  perbarui string di `ui_modul_*` (hash via `sha256sum modul/*.alir`).
- Tab dokumen native masih `botol.alir` dan `braket.alir` dengan 9 parameter
  placeholder yang sama; tab `graf.alir` dan integrasi mesh STL inti belum
  ada di native.
