# Flowform Web

Antarmuka peramban Flowform: viewport 3D (three.js lokal), Parametric Inspector, graf node, tabel periodik, partikel, Asisten AI BYOK, plugin komunitas. Dilayani oleh `shell/flowformd.c` (hanya `127.0.0.1`).

## Menjalankan

```sh
make shell web-data
./build/flowformd --root . --port 8765     # buka http://127.0.0.1:8765/
```

`--web DIR` memilih folder statis (bawaan `<root>/web`); `--ui` tetap diterima sebagai alias lama.

## Isi folder

| Berkas | Isi |
|---|---|
| `index.html`, `app.js`, `style.css` | aplikasi |
| `sim-inti.js` | inti simulasi partikel (juga dipakai benchmark Node) |
| `data.json` | dibangkitkan `make web-data` (`scripts/gen-web-data.py`) — jangan edit tangan |
| `community/` | registry plugin lokal + 4 plugin bawaan (JS tepercaya satu-origin, ADR 0009) |
| `vendor/`, `fonts/` | three.js dan font Inter/JetBrains Mono (lisensi disertakan; diaudit `make audit-lisensi`) |
| `UI-REFERENSI.md` | acuan desain |

## Uji

`make test-web` (API + browser bila Playwright ada) · `make test-web-browser` (wajib Playwright, semua viewport). Keamanan server lokal: `docs/KEAMANAN.md`.

Catatan: direktori kerja internal `.flowform/ui/` (cache mesh/ekspor) belum diganti namanya.
