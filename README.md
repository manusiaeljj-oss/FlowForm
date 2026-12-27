# Flowform

[![CI](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml/badge.svg)](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml)
[![Lisensi: Apache-2.0](https://img.shields.io/badge/lisensi-Apache--2.0-blue.svg)](LICENSE)
[![Bahasa: Alir 3.7.1](https://img.shields.io/badge/bahasa-Alir%203.7.1-orange.svg)](https://github.com/manusiaeljj-oss/alir/releases/tag/v3.7.1)
[![Fase: 3 inti + web + MCP](https://img.shields.io/badge/fase-3%20inti%20%2B%20web%20%2B%20MCP-yellow.svg)](docs/KELAYAKAN.md)

Aplikasi desain 3D parametrik ramah-AI dengan **desain = kode `.alir`**.
Inti domain ditulis dalam [Alir 3.7.1](https://github.com/manusiaeljj-oss/alir)
dan berjalan sebagai CLI batch JSON. Di atas inti ada tiga lapisan yang
terpisah:

| Bagian | Folder | Isi | Dokumen |
|---|---|---|---|
| **Inti** | `lib/`, `bin/`, `examples/`, `skills/` | geometri SDF, ukur/periksa, ekspor, CLI JSON | README ini |
| **Cangkang** | `shell/` | server HTTP lokal + server MCP (`build/flowformd`), C tipis tanpa logika domain | [ADR 0006](docs/adr/0006-cangkang-http-dan-ui.md), [ADR 0008](docs/adr/0008-server-mcp.md) |
| **Web** | `web/` | UI web three.js (viewport, slider `@param`, panel agen) | [`web/README.md`](web/README.md) |
| **Native** | `native/` | aplikasi native eksperimental (SDL2 + OpenGL ES, Alir murni) | [`native/README.md`](native/README.md) |

Web dan native adalah dua antarmuka yang **tidak berbagi kode**; keduanya hanya
memakai inti (web lewat cangkang, native baru tahap kerangka).

> Status jujur: **belum ada chat agen di dalam UI/BYOK, mode fisika/Artistic
> sungguhan, simulasi dinamis, graf node, atau registry komunitas.** Tombol
> yang belum ada tampil nonaktif berlabel "Rencana". Rencana per fase ada di
> [`docs/KELAYAKAN.md`](docs/KELAYAKAN.md) dan [`ROADMAP.md`](ROADMAP.md).
> Gambar [`docs/ui-konsep.jpg`](docs/ui-konsep.jpg) adalah konsep hasil
> generator; tata letaknya menjadi acuan UI, teks di dalamnya bukan
> spesifikasi.

## Status fitur

| Fitur | Status | Bukti |
|---|---|---|
| Geometri `.alir` berskala nyata (mm) | **Tersedia** | `tests/unit.sh`, `tests/e2e.sh` |
| Volume, massa, pusat gravitasi, luas, kotak pembatas | **Tersedia** (toleransi `0.15*S*h^2`, lihat `docs/TOLERANSI.md`) | `tests/unit.sh` |
| Ketebalan dinding minimum + peringatan `W_DINDING_TIPIS` | **Tersedia (aproksimasi via SDF)**; peringatan bila tebal < 1 sel grid + `resolusi_saran`; lihat `docs/KETEBALAN.md` | `tests/unit.sh`, `tests/e2e.sh` |
| Ekspor STL biner/ASCII, OBJ, GLB (meter, Y-atas) | **Tersedia** | `tests/e2e.sh`, `scripts/validasi_ekspor.py` |
| CLI JSON `bangun|ukur|periksa|ekspor` + kode galat tetap | **Tersedia** | `tests/e2e.sh`, `docs/KODE-GALAT.md` |
| Material awal bersumber & berlisensi | **Tersedia** | `lib/unsur/material.alir`, `make audit-lisensi` |
| Skill inti + pemasang OpenCode/Claude Code | **Tersedia** | `skills/install.sh`, `tests/skills.sh` |
| Determinisme STL/OBJ/GLB GCC vs Clang | **Tersedia** | `scripts/hash-contoh.sh`, job CI `determinisme` |
| Fuzz berkas desain (0 crash) | **Tersedia** | `tests/fuzz.py` |
| Cangkang HTTP lokal C + API `/api/bangun|ukur|ekspor|param|mesh|pantau` | **Tersedia** (Fase 2; 127.0.0.1, batas jalur proyek) | `tests/web/api.py`, ADR 0006 |
| Viewport 3D (three.js lokal), orbit/zoom, overlay massa/volume/status, panel ala Obsidian | **Tersedia** (Fase 2; tanpa chat agen) | `tests/web/playwright.mjs`, artefak CI `ui-artefak` |
| Aplikasi native CAD (Alir murni + FFI C minimalis SDL2/GLES3/stb_truetype, engine UI Obsidian) | **Eksperimen (kerangka)** — build & uji headless/Xvfb; mesh 3D masih placeholder, belum memanggil inti | `native/README.md`, ADR 0007, workflow `native` |
| Sinkron slider ↔ `@param` di sumber (tulis ulang literal + bangun ulang) | **Tersedia** (Fase 2; dua arah penuh dari graf node ditunda ke Fase 4) | `tests/web/api.py`, `tests/web/playwright.mjs` |
| Peringatan dinding tipis di UI + mode bangun cepat saat slider | **Tersedia** (ambang 2 dtk; resolusi cepat 24³) | ADR 0006, `web/app.js` |
| Ekspor dari UI (STL/STL ASCII/OBJ/GLB) + unduh | **Tersedia** (Fase 2) | `tests/web/playwright.mjs` |
| Server MCP lokal (stdio, `flowform mcp`) dengan perangkat baca/tulis/bangun/ukur/periksa/ekspor, batas jalur dan penyaring modul murni | **Tersedia** (Fase 3) | `tests/mcp/run.sh`, ADR 0008, `docs/KEAMANAN.md` |
| Deteksi OpenCode/Claude Code + pasang/hapus skill dan entri MCP (`flowform agen`) | **Tersedia** (Fase 3; proyek-lokal, bercadangan, `--dry-run`) | `tests/mcp/uji_05_agen.py` |
| Panel Aktivitas Agen di UI web (umpan panggilan, muat ulang otomatis, Urungkan) | **Tersedia** (Fase 3; tanpa chat) | `tests/web/playwright_agen.mjs` |
| Chat agen di dalam UI | **Rencana** (sengaja tanpa klien LLM di Fase 3) | — |
| Graf node ala Houdini + bypass | **Rencana** (Fase 4) | — |
| Mode Real Physics vs Artistic, unsur periodik | **Rencana** (Fase 5) | — |
| Simulasi partikel/tumbukan, ekspor video | **Rencana** (Fase 6, tergantung benchmark) | — |
| Registry komunitas + gerbang "modul murni" | **Rencana** (Fase 7; ADR 0005) | — |
| BYOK (kunci API model) | **Ditunda** | — |

## Coba cepat

Prasyarat: POSIX sh, `make`, `cc` (GCC/Clang), `curl`, `sha256sum`, Python 3
(untuk uji/pembaca validasi). Toolchain Alir 3.7.1 diunduh dari rilis resmi
dan SHA-256-nya diverifikasi (`ALIR_VERSION=3.7.1`). `make help` menampilkan
semua target, dikelompokkan per bagian.

```sh
# --- Inti (CLI JSON)
make toolchain                      # unduh + verifikasi + bangun Alir 3.7.1
./bin/flowform --versi
./bin/flowform ukur  examples/braket.alir --resolusi 48
./bin/flowform periksa examples/botol.alir --resolusi 128
./bin/flowform bangun examples/braket.alir --resolusi 48 --keluar out/
./bin/flowform ekspor examples/braket.alir --resolusi 48 --format glb --keluar out/

make test                           # unit + e2e + skills + web API
make test-fuzz                      # fuzz berkas desain
make test-mcp                       # uji server MCP
make bench                          # tulis docs/BENCH.md
make audit-lisensi

# --- Web (lihat web/README.md)
make web && ./build/flowformd --root . --port 8765     # http://127.0.0.1:8765/

# --- Native, eksperimental (lihat native/README.md; butuh SDL2 + GLES3/EGL)
make test-native
```

Keluaran perintah CLI adalah satu baris JSON di stdout, misalnya:

```json
{"ok":true,"versi":"0.2.0","alir":"3.7.1","perintah":"ukur","resolusi":48,
 "bahan":"aluminium","metrik":{"volume_mm3":...,"massa_g":...,
 "pusat_gravitasi_mm":{...},"kotak_pembatas_mm":{...},
 "tebal_dinding_min_mm":...},"mesh":{"titik":...,"segitiga":...,
 "tertutup":true,"manifold":true,"orientasi_keluar":true},
 "peringatan":[]}
```

API HTTP untuk UI web dan perintah MCP/agen: lihat [`web/README.md`](web/README.md)
dan [`docs/adr/0008-server-mcp.md`](docs/adr/0008-server-mcp.md). Kode galat dan
kode keluar: [`docs/KODE-GALAT.md`](docs/KODE-GALAT.md).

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

## Aplikasi native (eksperimen)

Kerangka aplikasi native (Alir murni + bridge C tipis ke SDL2/OpenGL ES 3.0)
hidup terpisah di [`native/`](native/README.md). Mesh 3D di dalamnya masih
placeholder dan belum memanggil inti, jadi **UI web tetap antarmuka utama**.
Alasan memakai seed Alir v0.2 untuk lapisan UI (compiler 3.7.1 belum punya FFI
pengguna) ada di [ADR 0007](docs/adr/0007-native-cad-sdl.md) dan
[`docs/ALIR-FEEDBACK.md`](docs/ALIR-FEEDBACK.md).

## Struktur repo

**Inti**

| Path | Isi |
|---|---|
| `lib/src/*.alir` | bagian inti (SDF, tabel MC, mesh, ekspor, facade, CLI; JSON dari `lib/json`) |
| `lib/ff_alir.alir` | modul inti tunggal **dibangkitkan** oleh `scripts/gabung-inti.sh` (jangan edit manual) |
| `lib/json/` | salinan pustaka JSON Alir v3.7.1 (MIT, `lib/json/LICENSE`) |
| `lib/unsur/material.alir` | data material bersumber (diikutkan dalam gabungan inti) |
| `bin/flowform` | peluncur CLI POSIX sh tipis (`bangun`, `ukur`, `periksa`, `ekspor`, `mcp`, `agen`) |
| `examples/` | `botol.alir`, `braket.alir` |
| `skills/core/` | skill `geometri-sdf`, `material`, `desain-cetak` (CC0-1.0) + `skills/install.sh` |
| `third_party/marching_cubes/` | sumber tabel MC (Cory Bloyd, domain publik) |

**Cangkang, web, native**

| Path | Isi |
|---|---|
| `shell/` | `flowformd.c` (HTTP lokal) + `flowform_mcp.c` (MCP/agen), dibangun ke `build/flowformd` |
| `web/` | UI web; lihat [`web/README.md`](web/README.md) |
| `native/` | aplikasi native eksperimental; lihat [`native/README.md`](native/README.md) |

**Uji, skrip, dokumen**

| Path | Isi |
|---|---|
| `tests/` | `unit.sh`, `e2e.sh`, `fuzz.*`, `skills.sh`, `fixtures/` (inti); `tests/mcp/` (MCP/agen); `tests/web/` (UI web) |
| `scripts/` | gabung inti, audit lisensi, hash determinisme, bench, pembaca validasi ekspor, generator tabel MC, `gen-web-data.py`, `cek-kontras.py` |
| `docs/` | ADR 0001–0008, `KELAYAKAN.md`, `BENCH.md`, `KODE-GALAT.md`, `TOLERANSI.md`, `KETEBALAN.md`, `KELUARAN.md`, `KEAMANAN.md`, `ALIR-FEEDBACK.md`; indeks di [`docs/README.md`](docs/README.md) |
| `.github/workflows/` | `ci.yml` (inti, web, MCP, bench) dan `native.yml` (hanya jalan bila `native/` berubah) |
| `package.json` | dependensi pengembangan uji browser web (Playwright), tidak dibundel |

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
- `web/vendor/fonts/` dan `native/assets/fonts/`: **Inter** (Rasmus Andersson) & **JetBrains Mono** (JetBrains) — **SIL OFL-1.1** (`OFL-Inter.txt`, `OFL-JetBrainsMono.txt`), disertakan lokal di masing-masing aplikasi.
- Data material: fakta numerik dengan sumber & lisensi per baris (CC-BY-SA-4.0, atribusi Wikipedia).
- Skill `skills/core/`: **CC0-1.0**.
- Audit otomatis: `make audit-lisensi` (ADR 0004).
