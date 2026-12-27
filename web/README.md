# Flowform Web (UI lokal)

UI web Flowform: viewport 3D (three.js lokal), pohon desain, Parametric
Inspector (slider dari `@param`), peringatan dinding tipis, Generate Mesh,
Export, dan panel Aktivitas Agen. Tanpa framework, tanpa bundler, tanpa CDN.

Aplikasi ini **tidak berisi logika domain**: semua geometri, ukuran, dan
pemeriksaan berasal dari CLI inti (`bin/flowform`, Alir). Cangkang C
`build/flowformd` hanya menyajikan berkas statis dari `web/` dan meneruskan
permintaan API ke CLI. Versi native ada di [`native/`](../native/README.md)
dan tidak berbagi kode dengan folder ini.

## Menjalankan

```sh
make toolchain                      # sekali: Alir 3.7.1 terkunci
make web                            # bangun build/flowformd + web/data.json
./build/flowformd --root . --port 8765
# buka http://127.0.0.1:8765/  (tanpa --port: port acak; server mencetak
# FLOWFORM_URL=http://127.0.0.1:<port>/)
```

Opsi `flowformd`: `--root DIR` (proyek), `--web DIR` (bawaan `<root>/web`;
`--ui` tetap diterima sebagai nama lama), `--port N`. Server hanya mendengar
di `127.0.0.1`.

## Isi folder

| Berkas | Isi |
|---|---|
| `index.html`, `style.css`, `app.js` | UI (HTML/CSS/JS biasa) |
| `data.json` | **dibangkitkan** `scripts/gen-web-data.py` dari material, skill inti, `data/unsur.json` (118 unsur), dan registry plugin; jangan edit manual (CI memeriksa) |
| `community/` | registry plugin lokal (`index.json`) + modul ES di `plugins/*.js`; **kode JS tepercaya, bukan sandbox** (ADR 0009, `docs/KEAMANAN.md`) |
| `vendor/three.module.min.js` | three.js r170 (MIT, `vendor/LICENSE-three.txt`), lokal |
| `vendor/fonts/` | Inter dan JetBrains Mono (SIL OFL-1.1, `OFL-*.txt`), dimuat lewat `@font-face` |
| `UI-REFERENSI.md` | acuan visual dan keputusan desain UI |

`docs/ui-konsep.jpg` (konsep awal) hanya acuan tata letak; teks di dalamnya
bukan spesifikasi.

## API (semua `127.0.0.1`, JSON)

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
| `GET /api/agen/status` | status deteksi OpenCode/Claude Code, skill, dan entri MCP |
| `GET /api/agen/aktivitas` | umpan panggilan perangkat MCP (dari `.flowform/aktivitas.jsonl`) |
| `POST /api/agen/pasang`, `POST /api/agen/hapus` | pasang/hapus skill + entri MCP (mendukung `dry_run`) |
| `POST /api/agen/urungkan` | pulihkan berkas dari riwayat (dengan `hash_diharapkan`) |

Kode galat dan kode keluar: [`docs/KODE-GALAT.md`](../docs/KODE-GALAT.md).
Rancangan cangkang dan batas jalur:
[ADR 0006](../docs/adr/0006-cangkang-http-dan-ui.md). Keamanan agen:
[`docs/KEAMANAN.md`](../docs/KEAMANAN.md).

## Uji

```sh
make test-web             # kontras WCAG + API (tests/web/api.py) + Playwright bila terpasang
make test-web-browser     # uji browser headless; Playwright wajib
```

Uji browser memakai Playwright (dependensi pengembangan, tidak dibundel):
`npm install` lalu `npx playwright install chromium`, kemudian
`node tests/web/playwright.mjs` dan `node tests/web/playwright_agen.mjs`.
Berkas uji ada di [`tests/web/`](../tests/web). CI menjalankannya di job
`web-browser` dan mengunggah tangkapan layar + `hasil-ui.json` sebagai
artefak.

Alias lama `make ui-data`, `make test-ui`, `make test-browser` masih diterima.
