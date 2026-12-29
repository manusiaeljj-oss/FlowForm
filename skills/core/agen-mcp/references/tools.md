# Perangkat MCP Flowform

Server: `flowform mcp --proyek <dir>` (stdio, JSON-RPC 2.0, MCP 2025-06-18).
Hasil: `content[0].text` berisi JSON inti + `durasi_ms`; `isError:true` bila
gagal. Argumen tidak dikenal ditolak (`additionalProperties:false`).

| Perangkat | Argumen | Catatan |
|---|---|---|
| `daftar_proyek` | `{}` | metadata `.alir`: ukuran, mtime, ada/jumlah `@param` |
| `baca_berkas` | `{path, mulai?, panjang?}` | teks UTF-8 ≤256 KiB/panggilan; `terpotong`, `lanjut_dari`, `sha256` |
| `tulis_berkas` | `{path, isi, hash_diharapkan?}` | atomik, riwayat maks 20, tolak `hash_tidak_cocok`, saring modul murni |
| `bangun` | `{berkas, resolusi?, nilai?}` | `flowform bangun`; timeout 60 dtk; satu pembangunan/proyek (`sibuk`) |
| `ukur` | `{berkas, resolusi?, nilai?}` | massa, volume, pusat gravitasi, kotak pembatas, tebal min |
| `periksa` | `{berkas, resolusi?, nilai?}` | `lulus:true/false`; kode keluar 6 -> `isError:true` |
| `ekspor` | `{berkas, format, resolusi?, nilai?}` | `stl|stl-ascii|obj|glb` ke `keluaran/` |
| `pratinjau` | `{}` | PNG isometrik 640×480 dari mesh `bangun` terakhir ke `.flowform/pratinjau/mesh.png`; deterministik, hanya menulis dalam `.flowform` |
| `atur_param` | `{berkas, nilai}` | ubah `@param` (min/maks/jenis sama dengan UI) |
| `daftar_skill` | `{}` | daftar `skills/core/*` |
| `baca_skill` | `{nama, referensi?}` | hanya baca `SKILL.md`/`references/` |

Contoh argumen: `{"berkas":"examples/botol.alir","resolusi":64}`;
`{"berkas":"examples/braket.alir","nilai":{"panjang":100.5}}`.

Jalur: pakai MCP ini bila tersedia (sandbox jalur + penyaring modul murni);
bila MCP tidak tersedia, pakai CLI `flowform <perintah> ... --json` (lihat
`flowform --help`, ≤25 baris). Jangan memakai shell bebas untuk mengubah
berkas proyek.
