# Flowform

[![CI](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml/badge.svg)](https://github.com/manusiaeljj-oss/FlowForm/actions/workflows/ci.yml)
[![Lisensi: Apache-2.0](https://img.shields.io/badge/lisensi-Apache--2.0-blue.svg)](LICENSE)
[![Bahasa: Alir 3.7.1](https://img.shields.io/badge/bahasa-Alir%203.7.1-orange.svg)](https://github.com/manusiaeljj-oss/alir/releases/tag/v3.7.1)
[![Fase: v0.1 inti](https://img.shields.io/badge/fase-v0.1%20inti-yellow.svg)](docs/KELAYAKAN.md)

Aplikasi desain 3D parametrik ramah-AI dengan **desain = kode `.alir`**.
Inti domain ditulis dalam [Alir 3.7.1](https://github.com/manusiaeljj-oss/alir)
dan berjalan sebagai CLI batch JSON. Fase 1 (v0.1) mengirim inti tanpa
antarmuka: geometri SDF, marching cubes, metrik, material, ekspor
STL/OBJ/GLB, contoh, dan skill teks.

> Status jujur: **belum ada UI, server MCP, chat agen, mode Real Physics,
> simulasi dinamis, atau registry komunitas.** Rencana per fase ada di
> [`docs/KELAYAKAN.md`](docs/KELAYAKAN.md) (tabel README vs kenyataan Alir).
> Gambar [`docs/ui-konsep.jpg`](docs/ui-konsep.jpg) adalah konsep hasil
> generator; tata letaknya menjadi acuan UI Fase 2, teks di dalamnya bukan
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
| Viewport 3D, slider, panel ala Obsidian | **Rencana** (Fase 2) | — |
| Sinkron slider ↔ `@param` di sumber | **Rencana** (Fase 2; konvensi di ADR 0003) | — |
| Server MCP lokal + panel agen | **Rencana** (Fase 3) | — |
| Graf node ala Houdini + bypass | **Rencana** (Fase 4) | — |
| Mode Real Physics vs Artistic, unsur periodik | **Rencana** (Fase 5) | — |
| Simulasi partikel/tumbukan, ekspor video | **Rencana** (Fase 6, tergantung benchmark) | — |
| Registry komunitas + gerbang "modul murni" | **Rencana** (Fase 7; ADR 0005) | — |
| BYOK (kunci API model) | **Ditunda** | — |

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
./bin/flowform ekspor examples/braket.alir --resolusi 48 --format glb --keluar out/
make test                           # unit + e2e + skills
make test-fuzz                      # fuzz berkas desain
make bench                          # tulis docs/BENCH.md
make audit-lisensi
```

Keluaran perintah adalah satu baris JSON di stdout, misalnya:

```json
{"ok":true,"versi":"0.1.0","alir":"3.7.1","perintah":"ukur","resolusi":48,
 "bahan":"aluminium","metrik":{"volume_mm3":...,"massa_g":...,
 "pusat_gravitasi_mm":{...},"kotak_pembatas_mm":{...},
 "tebal_dinding_min_mm":...},"mesh":{"titik":...,"segitiga":...,
 "tertutup":true,"manifold":true,"orientasi_keluar":true}}
```

Kode galat dan kode keluar: [`docs/KODE-GALAT.md`](docs/KODE-GALAT.md).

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

## Struktur repo

| Path | Isi |
|---|---|
| `lib/src/*.alir` | bagian inti (SDF, material, JSON, tabel MC, mesh, ekspor, facade, CLI) |
| `lib/ff_alir.alir` | modul inti tunggal **dibangkitkan** oleh `scripts/gabung-inti.sh` (jangan edit manual) |
| `lib/json/` | salinan pustaka JSON Alir v3.7.1 (MIT, `lib/json/LICENSE`) |
| `lib/unsur/material.alir` | data material bersumber (disalin ke `lib/src/20_material.alir`) |
| `bin/flowform` | peluncur CLI POSIX sh tipis |
| `examples/` | `botol.alir`, `braket.alir` |
| `skills/core/` | skill `geometri-sdf`, `material`, `desain-cetak` (CC0-1.0) + `skills/install.sh` |
| `tests/` | unit core, e2e, fuzz, skills |
| `scripts/` | gabung inti, audit lisensi, hash determinisme, bench, pembaca validasi ekspor, generator tabel MC |
| `docs/` | ADR 0001–0005, `KELAYAKAN.md`, `BENCH.md`, `KODE-GALAT.md`, `TOLERANSI.md`, `KETEBALAN.md`, `KELUARAN.md`, `ALIR-FEEDBACK.md`, `ui-konsep.jpg` |
| `third_party/marching_cubes/` | sumber tabel MC (Cory Bloyd, domain publik) |
| `shell/`, `ui/` | kosong pada Fase 1 (Fase 2/3) |

### Catatan arsitektur: mengapa inti satu berkas?

Alir 3.7.1 saat ini gagal dengan `E2006` untuk panggilan fungsi lintas modul
transitif (A→B→C); lihat [`docs/ALIR-FEEDBACK.md`](docs/ALIR-FEEDBACK.md) A2.
Karena itu `scripts/gabung-inti.sh` merakit `lib/src/*.alir` + `lib/json`
menjadi satu modul `lib/ff_alir.alir` yang diimpor desain. CI memeriksa
berkas gabungan mutakhir. Arsitektur dan alternatif cangkang ada di
[ADR 0001](docs/adr/0001-arsitektur-dan-cangkang.md).

## Kebutuhan Alir untuk masa depan

Kebutuhan bahasa (daftar struct, baca stdin per baris + flush, soket/proses,
`jalankan`) dicatat berbasis data di `docs/ALIR-FEEDBACK.md`; tidak ada
perubahan versi Alir yang dilakukan di repo ini (`ALIR_VERSION=3.7.1`
dikunci).

## Lisensi

- Kode aplikasi: **Apache-2.0** (`LICENSE`).
- `lib/json/` dari Alir v3.7.1: **MIT** (`lib/json/LICENSE`, `lib/json/NOTICE`).
- `third_party/marching_cubes/`: **domain publik** (Cory Bloyd; lihat berkas `LICENSE` di dalamnya).
- Data material: fakta numerik dengan sumber & lisensi per baris (CC-BY-SA-4.0, atribusi Wikipedia).
- Skill `skills/core/`: **CC0-1.0**.
- Audit otomatis: `make audit-lisensi` (ADR 0004).
