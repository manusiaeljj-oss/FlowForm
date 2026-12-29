# Flowform

[![CI](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml/badge.svg)](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml)
[![Lisensi: Apache-2.0](https://img.shields.io/badge/lisensi-Apache--2.0-blue.svg)](LICENSE)
[![Bahasa: Alir 3.7.1](https://img.shields.io/badge/bahasa-Alir%203.7.1-orange.svg)](https://github.com/manusiaeljj-oss/alir/releases/tag/v3.7.1)
[![Fase: inti v0.2 + UI web Fase 2–7](https://img.shields.io/badge/fase-v0.2%20inti%20%2B%20UI%20Fase%202--7-yellow.svg)](docs/KELAYAKAN.md)

Aplikasi desain 3D parametrik ramah-AI dengan **desain = kode `.alir`**.
Inti domain ditulis dalam [Alir 3.7.1](https://github.com/manusiaeljj-oss/alir)
dan berjalan sebagai CLI batch JSON. Fase 1 (v0.1) mengirim inti tanpa
antarmuka; **Fase 2 (v0.2)** menambah cangkang HTTP lokal C tipis
(`build/flowformd`) dan UI web three.js lokal: viewport 3D, pohon desain,
Parametric Inspector (`@param`), peringatan dinding tipis, Generate Mesh,
dan Export. **Fase 4–7** menambahkan Graf Node dua arah ke kanvas dan
Parametric Inspector, mode Fisika/Artistik, tabel periodik, simulasi
partikel dengan tumbukan mesh + benchmark inti, rekam video peramban,
library plugin komunitas bergaya Obsidian, dan registry modul Alir murni
(`/api/modul`, penyaring leksikal ADR 0005) di UI web.

> Status jujur: Fase 4–7 tersedia **di UI web**, dengan batas yang dicatat
> di [`docs/KELAYAKAN.md`](docs/KELAYAKAN.md): graf node menulis ke
> `.flowform/graf.alir` (scratch) lewat `/api/graf` dan slider memperbarui
> node lewat nama `@param n_<id>_<kunci>`, bukan penyunting berkas desain
> pengguna; mode Artistik bukan solver fisika baru; plugin komunitas JS
> adalah **modul ES lokal yang dipercaya** (bukan registry daring dan bukan
> sandbox); registry modul Alir murni memakai penyaring teks leksikal
> (bukan sandbox OS); dan rekam video bergantung pada `MediaRecorder`
> peramban. Chat **BYOK** tersedia di tab Asisten AI (provider
> OpenAI-compatible, kunci disimpan lokal di peramban) — bukan agen otonom
> yang mengedit berkas; untuk agen otonom gunakan MCP/OpenCode. Gambar
> [`docs/ui-konsep.jpg`](docs/ui-konsep.jpg) adalah konsep hasil generator;
> tata letaknya menjadi acuan UI, teks di dalamnya bukan spesifikasi.

## Struktur repo

| Folder | Isi |
|---|---|
| `lib/`, `bin/flowform`, `modul/` | **Inti** (Alir): SDF, mesh, ukur, ekspor, CLI JSON |
| `shell/` | **Cangkang** C: `flowformd` (HTTP 127.0.0.1) dan `flowform_mcp` (MCP stdio) |
| `web/` | **Aplikasi web**: UI peramban (three.js lokal), plugin komunitas — lihat [`web/README.md`](web/README.md) |
| `native/` | **Aplikasi native** (eksperimen): SDL2/GLES3 + UI Alir murni — lihat [`native/README.md`](native/README.md) |
| `tests/` | uji inti, MCP, dan `tests/web/` (API + browser) |
| `docs/` | ADR, keamanan, kelayakan, kontribusi |

Perintah sehari-hari: `make web-data shell`, `make test-web`, `make test-web-browser`, `make native`, `make test-native`. Alias lama (`ui-data`, `test-ui`, `test-browser`) masih berjalan.

## Status fitur

| Fitur | Status | Bukti |
|---|---|---|
| Geometri `.alir` berskala nyata (mm) | **Tersedia** | `tests/unit.sh`, `tests/e2e.sh` |
| Volume, massa, pusat gravitasi, luas, kotak pembatas | **Tersedia** (toleransi `0.15*S*h^2`, lihat `docs/TOLERANSI.md`) | `tests/unit.sh` |
| Ketebalan dinding minimum + peringatan `W_DINDING_TIPIS` | **Tersedia (aproksimasi via SDF)**; peringatan bila tebal < 1 sel grid + `resolusi_saran`; lihat `docs/KETEBALAN.md` | `tests/unit.sh`, `tests/e2e.sh` |
| Ekspor STL biner/ASCII, OBJ, GLB (meter, Y-atas) | **Tersedia** | `tests/e2e.sh`, `scripts/validasi_ekspor.py` |
| CLI JSON `bangun|ukur|periksa|ekspor|pratinjau` + `--json` konsisten + `--help` singkat + kode galat tetap | **Tersedia** | `tests/e2e.sh`, `tests/cli_ramah.py`, `docs/KODE-GALAT.md` |
| Pustaka bentuk Fase 10 (`ff_sdf_kotak_bulat`/`fillet`, `chamfer`, `cangkang_terbuka`, `cermin`, `pola_linear`, `pola_melingkar`, `lubang`, `rusuk`) + 7 resep siap pakai di `lib/unsur/` + `saran` terstruktur pada peringatan `periksa` | **Tersedia** | `tests/unit_core.alir`, `tests/resep.py`, `tests/e2e.sh`, `scripts/hash-contoh.sh` (GCC==Clang) |
| Material awal bersumber & berlisensi | **Tersedia** | `lib/unsur/material.alir`, `make audit-lisensi` |
| Skill inti (5 skill: `geometri-sdf`, `desain-cetak`, `material`, `agen-mcp`, `merancang-barang`; semua contoh `# uji` diuji CI) + pemasang OpenCode/Claude Code | **Tersedia** | `skills/install.sh`, `tests/skills.sh`, `tests/skill_uji.py`, `tests/resep.py` |
| Determinisme STL/OBJ/GLB GCC vs Clang | **Tersedia** | `scripts/hash-contoh.sh`, job CI `determinisme` |
| Fuzz berkas desain (0 crash) | **Tersedia** | `tests/fuzz.py` |
| Cangkang HTTP lokal C + API `/api/bangun|ukur|ekspor|param|bahan|mesh|pantau|graf|modul` | **Tersedia** (Fase 2–7; 127.0.0.1, batas jalur proyek; `/api/graf` whitelist generator, `/api/modul` registry modul Alir murni) | `tests/web/api.py`, ADR 0005/0006 |
| Viewport 3D (three.js lokal), orbit/zoom, overlay massa/volume/status, panel ala Obsidian | **Tersedia** (Fase 2; chat BYOK di tab Asisten AI) | `tests/web/playwright.mjs`, artefak CI `ui-artefak` |
| Aplikasi native CAD (Alir murni + FFI C minimalis SDL2/GLES3/stb_truetype, engine UI Rich Obsidian Slate) | **Tersedia (tahap awal/kerangka)** — build & uji headless/Xvfb; tema Rich Obsidian Slate, font lokal, panel Modul Alir Murni (snapshot `modul/*.alir`), grid 2 lapis + clay shading Half-Lambert/rim light, label parameter dihumanisasi (`Radius Badan`), tombol utama biru khusus Generate Mesh; mesh 3D masih placeholder | `native/README.md`, `docs/adr/0007-native-cad-sdl.md`, CI `native` |
| Sinkron slider ↔ `@param` di sumber + Graf Node ↔ kanvas/Inspector | **Tersedia** untuk slider ↔ `@param` (diuji CI) dan `/api/graf` + editor Graf Node buat/sambung/bypass/generate (diuji CI); **Dalam pengembangan (belum diuji di CI)** untuk auto-apply dua arah Graf Node ↔ kanvas/Inspector (baru uji DOM lokal jsdom) — slider menulis literal `@param` lalu bangun ulang; `/api/graf` menulis kode graf tervalidasi ke `.flowform/graf.alir` | `tests/web/api.py`, `tests/web/playwright.mjs`, `tests/web/playwright_fase47.mjs`, uji DOM lokal jsdom |
| Peringatan dinding tipis di UI + mode bangun cepat saat slider | **Dalam pengembangan (belum diuji di CI)** — implementasi ambang 2 dtk/resolusi cepat 24³ ada, tetapi belum ada uji browser CI untuk peringatan/transisi cepat | ADR 0006, `web/app.js` |
| Ekspor dari UI (STL/STL ASCII/OBJ/GLB) + unduh | **Dalam pengembangan (belum diuji di CI)** — tombol Ekspor/unduhan ada di UI, tetapi belum ada uji browser CI; ekspor CLI inti diuji `tests/e2e.sh` | ADR 0006, `web/app.js` |
| Server MCP lokal (stdio, 10 perangkat) + log aktivitas | **Tersedia** (Fase 3) | `tests/mcp/*`, CI `mcp`; ADR 0008 |
| Panel Aktivitas Agen di UI (status, pasang, umpan, Urungkan; tanpa chat) | **Tersedia** (Fase 3) | `tests/web/playwright_agen.mjs` |
| Deteksi & pemasangan agen (`flowform agen status / pasang / hapus`) | **Tersedia** (Fase 3) | `tests/mcp/uji_05_agen.py` |
| Chat agen / BYOK (klien LLM di UI) | **Tersedia** (API key default `sessionStorage`; permanen hanya opt-in eksplisit dengan peringatan; diuji browser CI untuk penyimpanan default + opsi permanen + hapus kunci) — tab **Asisten AI** (popover Provider, composer vertikal + quick prompts, blok `{"actions":[...]}` untuk `set_param`/`set_material`/`set_mode` lalu Generate Mesh + badge `✓`); **bukan agen otonom bebas** (tanpa tool-calling/shell/edit bebas; provider harus mengizinkan CORS); agen MCP/OpenCode tetap jalur otonom | `tests/web/playwright_fase47.mjs` (BYOK default sessionStorage, opt-in permanen, hapus kunci), `tests/web/api.py` (`/api/bahan` ketat); uji DOM lokal jsdom untuk aksi desain/`fetch` (di luar repo) |
| Graf node ala Houdini + bypass | **Tersedia** (Fase 4, UI web) — editor node kotak/silinder/bola/geser/ulang/gabung/kurang, hubungkan, properti, bypass, generate `.alir` diuji browser CI; `/api/graf` whitelist kode generator diuji API; drag/JSON/impor/auto-apply dan 8 preset referensi lolos `bin/flowform ukur` diuji lokal/jsdom (belum semua CI) | `tests/web/playwright_fase47.mjs`, `tests/web/api.py`, `web/app.js`, `shell/flowformd.c` |
| Mode Real Physics vs Artistic, unsur periodik | **Tersedia** (Fase 5, UI web) — Fisika/Artistik mengubah material, pencahayaan, palet, dan gaya partikel (bukan solver fisika kontinu baru); tabel periodik 118 unsur + detail teruji di browser CI; validasi data/unsur + sumber/lisensi diuji terstruktur | `tests/web/playwright_fase47.mjs`, `tests/data_unsur.py`, `tests/web/api.py`, `scripts/audit-lisensi.sh` |
| Simulasi partikel/tumbukan, ekspor video, benchmark | **Tersedia** untuk partikel real-time start/stop + tumbukan spatial hash + inti `web/sim-inti.js` + benchmark Node (diuji CI) dan fallback tombol Rekam nonaktif saat `MediaRecorder` tidak ada (diuji browser CI); **Dalam pengembangan (belum diuji di CI)** untuk perekaman video aktual `MediaRecorder` + `captureStream` → WebM/MP4 (baru diuji DOM lokal jsdom dengan tiruan; implementasi ada, tanpa encoder ffmpeg bawaan) | `tests/web/playwright_fase47.mjs`, `tests/web/sim_inti.mjs`, `scripts/bench-partikel.mjs`, `docs/BENCH.md`; uji DOM lokal jsdom |
| Registry komunitas + referensi barang + efek listrik | **Tersedia sebagian** (Fase 7, UI web) — registry lokal `web/community/index.json` + 4 plugin modul ES bawaan, panel Community gaya Obsidian (pencarian, filter Semua/Aktif/Nonaktif, ikon kategori, toggle, notice kepercayaan), status `localStorage`, 4+4 referensi barang → Graf Node, efek busur listrik; **bukan** registry daring, tanpa sandbox JS. Registry modul Alir murni `modul/*.alir` tersedia lewat `/api/modul` dengan penyaring bersama `shell/flowform_murni.c` (juga dipakai jalur tulis/bangun MCP, kode `modul_tidak_murni`) dan ditampilkan di panel Community; penyaring leksikal **bukan** sandbox OS | `tests/web/playwright_fase47.mjs` (toggle, persist reload, path berbahaya ditolak), `tests/web/api.py` (`/api/modul` + MIME font + registry plugin), `tests/mcp/keamanan.py`, `modul/`, ADR 0005/0009 |
| BYOK (kunci API model) | **Tersedia via UI web** — API key default di `sessionStorage` (hilang saat tab ditutup), penyimpanan permanen `localStorage` hanya lewat centang eksplisit dengan peringatan; belum ada penyimpanan kunci di inti Alir/server | `tests/web/playwright_fase47.mjs` (key tidak di `localStorage` pada mode default, opt-in permanen, hapus kunci); `web/app.js` |

## Coba cepat

Prasyarat: POSIX sh, `make`, `cc` (GCC/Clang), `curl`, `sha256sum`, Python 3
(untuk uji/pembaca validasi). Toolchain Alir 3.7.1 diunduh dari rilis resmi
dan SHA-256-nya diverifikasi (`ALIR_VERSION=3.7.1`).

```sh
make toolchain                      # unduh + verifikasi + bangun Alir 3.7.1
./bin/flowform --versi
./bin/flowform ukur  examples/braket.alir --resolusi 48
./bin/flowform periksa examples/botol.alir --resolusi 128
./bin/flowform bangun examples/braket.alir --resolusi 48 --keluar out/
./bin/flowform pratinjau examples/braket.alir --keluar out/   # tulis out/mesh.png
./bin/flowform ekspor examples/braket.alir --resolusi 48 --format glb --keluar out/

make shell web-data                  # bangun build/flowformd + web/data.json
./build/flowformd --root . --port 8765
# buka http://127.0.0.1:8765/ di peramban (atau tanpa --port untuk port acak;
# server mencetak FLOWFORM_URL=http://127.0.0.1:<port>/)

make test                           # unit + e2e + skills + UI API
make test-fuzz                      # fuzz berkas desain
make test-web                        # UI API + uji inti simulasi Node + Playwright bila terpasang
node scripts/bench-partikel.mjs      # benchmark fisika/tumbukan partikel (sama dengan UI)
make bench                          # tulis docs/BENCH.md (termasuk benchmark partikel)
make audit-lisensi
```

Untuk uji browser headless secara lokal: `npm install` lalu
`npx playwright install chromium` (hanya dependensi pengembangan, tidak
dibundel ke aplikasi), kemudian `node tests/web/playwright.mjs`. CI
menjalankannya di job `web-browser` dan mengunggah tangkapan layar +
`hasil-ui.json` sebagai artefak `ui-artefak`.

Plugin komunitas ada di `web/community/plugins/*.js` dan terdaftar di
`web/community/index.json` (disalin ke `web/data.json` oleh `make web-data`).
Aktifkan/nonaktifkan lewat tab **Community** di UI; status disimpan di
`localStorage` (`flowform.plugins.v1`). Plugin adalah kode JavaScript yang
berjalan di peramban dengan hak yang sama seperti UI — hanya aktifkan plugin
yang Anda percaya. Tidak ada unduhan registry dari jaringan.

Keluaran perintah CLI adalah satu baris JSON di stdout, misalnya:

```json
{"ok":true,"versi":"0.2.0","alir":"3.7.1","perintah":"ukur","resolusi":48,
 "bahan":"aluminium","metrik":{"volume_mm3":...,"massa_g":...,
 "pusat_gravitasi_mm":{...},"kotak_pembatas_mm":{...},
 "tebal_dinding_min_mm":...},"mesh":{"titik":...,"segitiga":...,
 "tertutup":true,"manifold":true,"orientasi_keluar":true},
 "peringatan":[]}
```

API UI (semua `127.0.0.1`, JSON):

| Endpoint | Fungsi |
|---|---|
| `GET /api/proyek` | daftar contoh `.alir` di `examples/` |
| `GET /api/param?desain=...` | sumber + metadata `@param` (nilai, min, maks, langkah, satuan) |
| `POST /api/param` | tulis ulang literal nilai `@param` di sumber (validasi jenis/rentang) |
| `POST /api/ukur` | teruskan ke `flowform ukur` |
| `POST /api/bangun` | teruskan ke `flowform bangun` (menulis `.flowform/ui/last/mesh.stl`) |
| `GET /api/mesh` | STL terakhir untuk viewport |
| `POST /api/ekspor` | teruskan ke `flowform ekspor` (format `stl|stl-ascii|obj|glb`) |
| `GET /api/unduh?format=...` | unduh berkas hasil ekspor |
| `GET /api/pantau?desain=...` | `mtime` + `ukuran` untuk pengawas berkas (polling UI) |

Kode galat, kode keluar, dan kode galat API:
[`docs/KODE-GALAT.md`](docs/KODE-GALAT.md). Desain cangkang & batas jalur:
[`docs/adr/0006-cangkang-http-dan-ui.md`](docs/adr/0006-cangkang-http-dan-ui.md).

## Menulis desain

Berkas desain adalah program Alir lengkap (lihat
[`examples/braket.alir`](examples/braket.alir) dan
[`examples/botol.alir`](examples/botol.alir)):

```alir
impor "../lib/ff_alir.alir";

# @param radius min=5 maks=50 satuan=mm
state radius: float = 10.0;

ff_bahan("PET");
state bola: int = ff_sdf_bola(0.0, 0.0, 0.0, radius);
ff_bentuk(bola);
keluar(ff_cli_main());
```

- Satuan kanonik mm, tangan kanan, Z ke atas; GLB meter, Y ke atas
  ([ADR 0002](docs/adr/0002-satuan-sumbu-determinisme.md)).
- `# @param` di atas `state` adalah konvensi UI Fase 2
  ([ADR 0003](docs/adr/0003-format-desain-dan-param.md)).
- `bin/flowform` mengompilasi desain+inti ke biner di cache
  `.flowform/cache/<sha256>/app`, lalu menjalankan biner dengan argumen
  perintah. Kompilasi pertama butuh beberapa detik; lihat `docs/BENCH.md`.

## Agen MCP lokal (Fase 3)

Server MCP stdio lokal ada di cangkang C yang sama (`build/flowformd`):

```sh
make shell
./bin/flowform mcp --proyek .                      # server MCP stdio (tanpa port)
./bin/flowform agen status --proyek .
./bin/flowform agen pasang opencode --proyek . --dry-run
./bin/flowform agen pasang opencode --proyek . --ya   # juga: claude
./bin/flowform agen hapus opencode --proyek .
```

- 10 perangkat tetap: `daftar_proyek`, `baca_berkas`, `tulis_berkas`, `bangun`,
  `ukur`, `periksa`, `ekspor`, `atur_param`, `daftar_skill`, `baca_skill`
  (tidak ada perintah bebas). Hasil JSON inti + `durasi_ms`, kode galat tetap.
- Batas jalur (`realpath`, tolak `..`/absolut/symlink keluar/hidden/ekstensi
  asing), area tulis (`examples/` + folder proyek pengguna), penyaring modul
  murni (bukan sandbox — lihat `docs/KEAMANAN.md`), batas waktu (bangun 60 dtk,
  lainnya 10 dtk), keluaran 1 MiB, memori/CPU `setrlimit`, kunci `sibuk`.
- Log aktivitas `.flowform/aktivitas.jsonl` (rotasi 5 MiB, tanpa isi berkas);
  UI web menampilkan panel **Aktivitas Agen** (tab ribbon) dengan polling 1 dtk,
  tanda parameter "diubah oleh agen", tombol **Urungkan**, dan proteksi
  `hash_diharapkan` agar edit pengguna tidak tertimpa.
- Spesifikasi MCP 2025-06-18, konfigurasi OpenCode/Claude Code, dan URL/tanggal
  baca ada di [ADR 0008](docs/adr/0008-server-mcp.md); evaluasi agen di
  [`docs/EVAL-AGEN.md`](docs/EVAL-AGEN.md). Pratinjau PNG ditunda ke
  [`ROADMAP.md`](ROADMAP.md).

## Asisten AI BYOK (UI web)

Tab **Asisten AI** (ikon spark di ribbon kiri) menyediakan chat langsung ke
provider **OpenAI-compatible** dari peramban tanpa dependensi baru:

1. Buka tab **Asisten AI** → **Provider**.
2. Isi **Endpoint** (mis. `https://api.openai.com/v1`,
   `https://openrouter.ai/api/v1`, atau `http://localhost:11434/v1` untuk
   Ollama), **Model**, dan **API key** (boleh kosong untuk provider lokal).
3. Klik **Simpan**. Secara default konfigurasi + kunci disimpan di
   `sessionStorage` (`flowform.byok.v1`) dan hilang saat tab ditutup.
   Centang **Simpan permanen** (dengan peringatan) bila ingin menyimpannya di
   `localStorage` — plugin komunitas satu-origin dapat membacanya. Kunci
   **tidak pernah dikirim ke server Flowform**, log, ekspor, atau konteks
   desain; tombol **Hapus kunci** membersihkan kedua storage.
4. Kirim pesan. UI memanggil `<endpoint>/chat/completions` dengan header
   `Authorization: Bearer <key>` bila diisi, menyertakan konteks desain
   aktif (berkas, bahan, mode, parameter) jika checkbox dicentang.

Aksi desain: system prompt meminta model mengeluarkan blok terstruktur
`{"actions":[...]}` untuk `set_param`, `set_material` (`ff_bahan` ditulis
lewat `POST /api/bahan`), dan `set_mode` (`fisika`/`artistik`). Frontend
memvalidasi, menulis perubahan ke berkas desain aktif, memicu **Generate
Mesh** sekali bila perlu, dan menampilkan badge konfirmasi di pesan AI
(mis. `✓ tinggi_badan → 150 mm`, `✓ bahan → aluminium`). Panel memakai
popover Provider yang tertutup default, composer vertikal dengan checkbox
Konteks + tombol ikon Kirim, daftar blok datar, dan quick prompts saat chat
kosong.

Batasan jujur: ini **chat BYOK dengan aksi terstruktur**, bukan agen otonom
bebas — tidak ada tool-calling arbitrer, akses shell, atau edit berkas bebas;
tidak ada streaming SSE; provider harus mengizinkan **CORS** dari peramban.
Untuk agen yang bisa membaca/menulis berkas bebas dan menjalankan `bangun`/
`ukur`/`ekspor`, pasang OpenCode/Claude Code lewat MCP seperti bagian di atas.

## Aplikasi native CAD (tahap awal)

Di samping UI web, repo ini menyiapkan kerangka aplikasi native yang ditulis
dalam **Alir murni** tanpa ImGui/Raygui/Web: `native/ffi_os.alir`,
`native/ui_obsidian.alir` (engine UI immediate-mode + tema Obsidian Dark
Matte), `native/app.alir`, dan bridge C tipis `native/ffi_os.c` yang hanya
menyentuh SDL2 (jendela/input), OpenGL ES 3.0 (2D/3D), dan `stb_truetype.h`
(font Inter & JetBrains Mono).

```sh
# Termux: pkg install sdl2 mesa-dev xorg-server-xvfb
# Debian: sudo apt-get install libsdl2-dev libgles2-mesa-dev libegl1-mesa-dev xvfb
make toolchain
make test-native                         # build + headless + 46 cek unit UI (+ Xvfb)
FLOWFORM_FONTS="$PWD/native/assets/fonts" ./build/native/flowform-native
```

Temuan penting: compiler Alir 3.7.1 native **belum punya FFI pengguna**
(`ekstern` hanya didukung seed v0.2 yang ikut toolchain). Karena itu lapisan
UI native memakai seed v0.2 (integer fixed-point, tanpa float), sedangkan
inti geometri/CLI tetap Alir 3.7.1. Detail analisis, tata letak 40/230/36/
28/260/24 px, kontrol, uji, dan langkah porting Android NDK ada di
[`native/README.md`](native/README.md) dan
[ADR 0007](docs/adr/0007-native-cad-sdl.md).

## Struktur repo

| Path | Isi |
|---|---|
| `lib/src/*.alir` | bagian inti (SDF, tabel MC, mesh, ekspor, facade, CLI; JSON dari `lib/json`) |
| `lib/ff_alir.alir` | modul inti tunggal **dibangkitkan** oleh `scripts/gabung-inti.sh` (jangan edit manual) |
| `lib/json/` | salinan pustaka JSON Alir v3.7.1 (MIT, `lib/json/LICENSE`) |
| `lib/unsur/material.alir` | data material bersumber (diikutkan dalam gabungan inti) |
| `bin/flowform` | peluncur CLI POSIX sh tipis |
| `shell/flowformd.c` | cangkang HTTP lokal C11 (Fase 2) — dibangun ke `build/flowformd` |
| `web/fonts/` | font lokal Inter + JetBrains Mono (TTF, lisensi OFL) untuk UI tajam tanpa CDN |
| `shell/flowform_murni.c/.h` | penyaring leksikal modul Alir murni (ADR 0005), dipakai bersama MCP dan `/api/modul` |
| `web/` | UI web `index.html`, `style.css`, `app.js`, `sim-inti.js` (inti fisika/STL/tumbukan bersama benchmark), `data.json` (dibangkitkan), `vendor/three.module.min.js` (three.js r170, MIT), `community/` (registry + plugin ES lokal) |
| `modul/` | 2 modul Alir murni (`alat-ukur.alir`, `profil.alir`) untuk registry `/api/modul` |
| `data/unsur.json` | dataset 118 unsur periodik (PubChem Periodic Table, NIH/NLM, PublicDomain) untuk Fase 5 |
| `native/` | aplikasi native CAD: `ffi_os.alir`, `ui_obsidian.alir`, `app.alir`, bridge `ffi_os.c`, font Inter & JetBrains Mono (OFL-1.1), `build.sh`, `tests/` |
| `examples/` | `botol.alir`, `braket.alir` |
| `skills/core/` | skill `geometri-sdf`, `material`, `desain-cetak` (CC0-1.0) + `skills/install.sh` |
| `tests/` | unit core, e2e, fuzz, skills, `ui_api.py`, `ui_playwright.mjs`, `fixtures/` |
| `scripts/` | gabung inti, audit lisensi, hash determinisme, bench, `bench-partikel.mjs`, pembaca validasi ekspor, generator tabel MC, `gen-web-data.py`, `bench.py` |
| `docs/` | ADR 0001–0009, `KELAYAKAN.md`, `BENCH.md`, `KODE-GALAT.md`, `TOLERANSI.md`, `KETEBALAN.md`, `KELUARAN.md`, `ALIR-FEEDBACK.md`, `UI-REFERENSI.md`, `KEAMANAN.md`, `EVAL-AGEN.md`, `INSPIRASI-DESAIN.md`, `ui-konsep.jpg` |
| `third_party/marching_cubes/` | sumber tabel MC (Cory Bloyd, domain publik) |
| `native/third_party/stb/` | `stb_truetype.h` (Sean Barrett, MIT/Public Domain) |
| `package.json` | dependensi pengembangan uji browser (Playwright), tidak dibundel |

### Catatan arsitektur: mengapa inti satu berkas?

Alir rilis 3.7.1 yang dikunci Flowform memiliki bug `E2006` untuk panggilan
fungsi lintas modul transitif (A→B→C) dan peringatan `unused-variable` untuk
array global tak terpakai; lihat [`docs/ALIR-FEEDBACK.md`](docs/ALIR-FEEDBACK.md)
A1/A2. Keduanya **sudah diperbaiki di `main` repo Alir** (PR #25 dan #26,
CI hijau) tetapi belum masuk aset rilis v3.7.1. Karena itu, sampai versi Alir
dikunci ulang dengan ADR, `scripts/gabung-inti.sh` tetap merakit
`lib/src/*.alir` + `lib/unsur/material.alir` + `lib/json` menjadi satu modul
`lib/ff_alir.alir` yang diimpor desain. CI memeriksa berkas gabungan
mutakhir. Arsitektur dan alternatif cangkang ada di
[ADR 0001](docs/adr/0001-arsitektur-dan-cangkang.md).

## Kebutuhan Alir untuk masa depan

Kebutuhan bahasa (daftar struct, baca stdin per baris + flush, soket/proses,
`jalankan`) dicatat berbasis data di `docs/ALIR-FEEDBACK.md`; tidak ada
perubahan versi Alir yang dilakukan di repo ini (`ALIR_VERSION=3.7.1`
dikunci).

## Lisensi

- Kode aplikasi: **Apache-2.0** (`LICENSE`).
- `lib/json/` dari Alir v3.7.1: **MIT** (`lib/json/LICENSE`, `lib/json/NOTICE`).
- `web/vendor/three.module.min.js` (three.js r170): **MIT** (`web/vendor/LICENSE-three.txt`), disertakan lokal tanpa CDN.
- `third_party/marching_cubes/`: **domain publik** (Cory Bloyd; lihat berkas `LICENSE` di dalamnya).
- `native/third_party/stb/stb_truetype.h`: **MIT / Public Domain** (Sean Barrett; `native/third_party/stb/LICENSE`).
- `native/assets/fonts/`: **Inter** (Rasmus Andersson) & **JetBrains Mono** (JetBrains) — **SIL OFL-1.1** (`OFL-Inter.txt`, `OFL-JetBrainsMono.txt`).
- Data material: fakta numerik dengan sumber & lisensi per baris (CC-BY-SA-4.0, atribusi Wikipedia).
- Skill `skills/core/`: **CC0-1.0**.
- Audit otomatis: `make audit-lisensi` (ADR 0004).
