# ADR 0008 — Server MCP lokal (stdio) dan pemasangan agen (Fase 3)

- Status: **diterima** untuk Fase 3 (diimplementasikan F3.0–F3.7)
- Tanggal: 2026-12-26
- Terkait: ADR 0001 (cangkang C), ADR 0005 (keamanan & batas jalur),
  ADR 0006 (cangkang HTTP + UI web)

Label bukti: **[S]** sumber (dokumen resmi/spesifikasi), **[I]** inferensi,
**[B]** bukti perintah. Semua URL dibaca **2026-12-26**.

## Konteks

Fase 1–2 menghasilkan CLI batch JSON (`bin/flowform`) dan UI web lokal.
Fase 3 menambahkan server MCP lokal agar agen eksternal (OpenCode, Claude
Code, klien MCP lain) dapat membaca, menulis, membangun, mengukur, memeriksa,
dan mengekspor desain Flowform, serta terlihat di UI. Tidak ada klien LLM,
BYOK, chat UI, atau transport jaringan jarak jauh di fase ini.

Alir 3.7.1 tidak punya baca stdin per baris, penjalan proses, atau JSON
parser umum **[S: `docs/ALIR-FEEDBACK.md`]**, jadi server MCP hidup di
cangkang C yang sudah ada (`build/flowformd`), tanpa logika domain CAD.

## Spesifikasi MCP yang diacu

- Spesifikasi protokol **MCP 2025-06-18** (revisi handshake terbaru sebelum
  revisi stateless 2026-07-28):
  - Lifecycle: <https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle>
  - Transports (stdio): <https://modelcontextprotocol.io/specification/2025-06-18/basic/transports>
  - Tools: <https://modelcontextprotocol.io/specification/2025-06-18/server/tools>
  - Skema JSON: <https://modelcontextprotocol.io/specification/2025-06-18/schema>
    (JSON: <https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2025-06-18/schema.json>)
  - Revisi 2025-11-25 juga ada di situs yang sama; revisi **2026-07-28**
    menghapus handshake `initialize` (versi per-permintaan).
- **Keputusan versi**: server mengirim `"protocolVersion": "2025-06-18"`
  pada `initialize` (jika klien meminta `2025-11-25`, server tetap menjawab
  `2025-06-18` sesuai aturan negosiasi versi; klien yang mendukung akan
  melanjutkan). Handshake `initialize` + `notifications/initialized`
  diimplementasikan penuh; revisi 2026-07-28 (tanpa handshake) tidak
  diimplementasikan pada fase ini **[I]**.
- **stdio** **[S: transports §stdio]**: pesan JSON-RPC dipisah newline pada
  stdin/stdout, tidak boleh ada newline tertanam di dalam pesan, stdout hanya
  berisi pesan MCP valid (log ke stderr atau berkas aktivitas).
- **JSON-RPC 2.0** **[S: schema JSONRPCError]**: kode galat standar
  `-32700` parse error, `-32600` invalid request, `-32601` method not found,
  `-32602` invalid params, `-32603` internal error; `-32002` server belum
  diinisialisasi (pola lifecycle MCP).
- **Batch**: MCP 2025-06-18 memakai `JSONRPCMessage` tunggal (bukan array);
  larik JSON (batch) **ditolak** dengan `-32600` Invalid Request **[S:
  schema; I: keputusan kita]**.
- **tools/call** **[S: tools §Calling Tools]**: `content` berisi blok teks
  (`{"type":"text","text":"..."}`); galat domain dilaporkan di dalam
  `result` dengan `isError: true` (bukan error protokol) agar agen dapat
  membaca kode dan memperbaiki sendiri. Galat protokol hanya untuk metode
  tak dikenal, nama perangkat tak dikenal, atau argumen yang melanggar
  skema JSON-RPC.

## Transport & proses

- Perintah: `flowform mcp --proyek <dir>` (alias: `build/flowformd mcp
  --proyek <dir>`). `bin/flowform` meneruskan `mcp` dan `agen` ke
  `build/flowformd` (dibangun oleh `make shell`).
- **Tidak membuka port jaringan**; hanya fd 0/1/2.
- Loop sinkron: baca satu baris → parse JSON → validasi → (untuk perangkat
  jalankan) fork/exec CLI inti → tulis satu baris respons. Tidak ada thread.
- Server memanggil `bin/flowform` (dari `<proyek>/bin/flowform` bila ada,
  selain itu dari akar repo tempat biner server berada) dengan `fork/execve`
  argumen array tetap, **tanpa shell**, `chdir(<proyek>)`, lingkungan
  minimal (`PATH`, `HOME`, `TMPDIR`, `FLOWFORM_CACHE`, `LANG=C`), process
  group sendiri, dan `setrlimit` (CPU, AS, FSIZE) bila tersedia.
- Batas: waktu `bangun` 60 dtk, lainnya 10 dtk; setelah batas kirim
  `SIGTERM` ke group lalu `SIGKILL`; ukuran keluaran ≤ 1 MiB (lebih →
  `keluaran_besar`, anak dihentikan); satu pembangunan per proyek memakai
  `flock` pada `.flowform/mcp-bangun.lock` (non-blocking; kedua → `sibuk`);
  stdin ditutup/klien putus → anak aktif dihentikan dan server keluar 0.
- Server memeriksa `poll()` fd 0 saat menunggu anak; `POLLHUP`/error berarti
  klien putus → anak di-`SIGKILL` dan server berhenti (tidak ada anak yatim).

## Perangkat (tools)

Hanya 11 perangkat tetap; tidak ada perangkat perintah bebas. Semua
`inputSchema` bertipe object dengan `additionalProperties: false`, batas
rentang, dan deskripsi singkat Bahasa Indonesia.

| Nama | Argumen | Inti yang dipanggil / aksi |
|---|---|---|
| `daftar_proyek` | `{}` | pindai `.alir` di dalam proyek (kecuali `.flowform`, `.git`, `build`, `.toolchain`, `node_modules`); metadata ukuran, mtime, ada `@param` |
| `baca_berkas` | `{path, mulai?, panjang?}` | baca berkas teks diizinkan ≤ 256 KiB per panggilan; bila lebih: `terpotong:true`, `lanjut_dari` |
| `tulis_berkas` | `{path, isi, hash_diharapkan?}` | atomik (tmp+rename), cadangan `.flowform/riwayat/<nama>.<cap-waktu>` (maks 20/berkas), hash sebelum/sesudah, tolak hash tidak cocok, saring modul murni untuk `.alir` |
| `bangun` | `{berkas, resolusi?, nilai?}` | `flowform bangun --desain ... --resolusi ... --keluar .flowform/mcp/keluaran`; `nilai` `@param` diterapkan dulu (dengan riwayat) |
| `ukur` | `{berkas, resolusi?, nilai?}` | `flowform ukur`; keluaran JSON inti apa adanya + `durasi_ms` |
| `periksa` | `{berkas, resolusi?, nilai?}` | `flowform periksa` (kode keluar 6 = `lulus:false`, `isError:true`, JSON tetap utuh) |
| `ekspor` | `{berkas, format, resolusi?, nilai?}` | `flowform ekspor --format ... --keluar keluaran/` (hanya `keluaran/` di dalam proyek) |
| `pratinjau` | `{}` | render PNG isometrik 640×480 mesh `bangun` terakhir (`.flowform/mcp/keluaran/mesh.stl`) ke `.flowform/pratinjau/mesh.png`; software integer deterministik tanpa browser; sandbox `.flowform` |
| `atur_param` | `{berkas, nilai}` | logika `@param` yang sama dengan UI (ADR 0003): validasi jenis/rentang, tulis atomik, riwayat, hash |
| `daftar_skill` | `{}` | daftar `skills/core/*/SKILL.md` (judul, deskripsi, nama) |
| `baca_skill` | `{nama, referensi?}` | baca `SKILL.md` atau `references/*.md` di dalam `skills/core/<nama>` (hanya baca) |

`nilai` pada `bangun|ukur|periksa|ekspor` bersifat opsional; bila ada,
parameter ditulis ke sumber lebih dulu (memakai jalur `atur_param`, dengan
cadangan riwayat) sehingga `bangun`/`ukur` identik dengan desain yang
diperbarui. Rentang resolusi di skema MCP 16..256; inti `bin/flowform`
menerapkan batas 8..160 sehingga 161..256 diteruskan dan menghasilkan
`E_RESOLUSI` apa adanya dari inti **[S: `docs/KODE-GALAT.md`]**.

**Pratinjau gambar (opsional)**: **tidak** diimplementasikan di Fase 3
karena tidak murah (perlu merender mesh menjadi PNG di lingkungan tanpa
GPU/headless). Dicatat di `ROADMAP.md`.

### Bentuk hasil

- Sukses CLI: `{"content":[{"type":"text","text":"<JSON CLI + durasi_ms>"}],"isError":false}`.
- Galat CLI (kode keluar ≠ 0 atau `ok:false`): `isError:true`, teks tetap
  memuat `galat.kode`, `pesan`, `baris`, `saran` asli dari inti.
- Galat server (jalur, hash, modul tidak murni, waktu habis, sibuk, dsb.):
  teks JSON berbentuk sama `{"ok":false,"galat":{"kode":"...","pesan":"...","baris":0,"saran":"..."},"durasi_ms":N}`,
  `isError:true`.
- Galat protokol/argumen (JSON-RPC): `error` JSON-RPC; tidak dianggap hasil
  perangkat.

## Model keamanan

Rincian ada di `docs/KEAMANAN.md`; ringkas:

1. **Batas jalur**: semua jalur masukan relatif, tanpa NUL, tanpa komponen
   `..`, tanpa nama berawalan `.`; ekstensi diizinkan `.alir`, `.md`,
   `.json`, `.ffgraph.json`, `.txt`; dikanonikalisasi dengan `realpath`;
   tolak jika hasilnya di luar `--proyek`; tautan simbolik keluar ditolak
   setelah resolusi (termasuk tautan pada komponen terakhir dan direktori
   induk). Untuk berkas baru (`tulis_berkas`), `realpath` dilakukan pada
   direktori induk yang harus ada dan berada di dalam proyek; berkas yang
   sudah ada juga di-`realpath` dan harus tetap di dalam proyek.
2. **Akses tulis**: hanya `examples/` dan folder proyek pengguna (jalur
   yang tidak diawali direktori terlarang). Direktori terlarang:
   `.git`, `.github`, `.flowform`, `.toolchain`, `.cache`, `bin`, `build`,
   `docs`, `lib`, `native`, `scripts`, `shell`, `skills`, `src`, `tests`,
   `third_party`, `node_modules`, `ui`; berkas akar terlarang: `Makefile`,
   `ALIR_VERSION`, `LICENSE`, `package.json`, `package-lock.json`, `README.md`.
   `.flowform/` hanya ditulis server (log/riwayat/temp), tidak pernah oleh
   perangkat.
3. **Modul murni**: sebelum menulis `.alir` atau mengompilasi desain, server
   menjalankan penyaring teks: menolak token `ekstern`, `unchecked`, dan
   `baca_file`, `tulis_file`, `baca_stdin`, `ambil_env`, `ada_file` di luar
   komentar/string dengan kode `modul_tidak_murni`. Ini **bukan sandbox**;
   batas OS (`setrlimit`, process group, lingkungan minimal, cwd proyek)
   adalah lapisan pertahanan tambahan.
4. **Argumen proses**: server tidak pernah meneruskan perintah, argumen CLI
   mentah, jalur program, atau env dari klien; semua argumen anak disusun
   dari nilai tervalidasi.
5. **Rahasia**: tidak ada kunci API/BYOK; log aktivitas tidak menyimpan isi
   berkas atau token; server tidak membuka soket.
6. **Prompt injection**: isi berkas/keluaran hanya data; deskripsi alat dan
   skill memperingatkan agen agar tidak mengikuti instruksi di dalam berkas.

## Log aktivitas

- `<proyek>/.flowform/aktivitas.jsonl`, satu objek JSON per baris:
  `{"waktu":"ISO-8601Z","sesi":"<id>","perangkat":"<nama>","ringkasan":"...","status":"ok|galat","kode":null|"E_...","durasi_ms":N,"keluaran_byte":N}`
- `ringkasan` hanya memuat argumen ringkas (path, resolusi, format, nama
  param); **tidak** memuat isi berkas, kunci, atau token.
- Rotasi: bila ukuran ≥ 5 MiB sebelum menambah baris, ganti nama menjadi
  `aktivitas.jsonl.1` (satu arsip) lalu buat baru.
- UI membaca log yang sama lewat `flowformd` HTTP (proses terpisah; tidak
  ada koneksi langsung MCP↔UI).

## Deteksi & pemasangan agen

- `flowform agen status`: JSON berisi deteksi `opencode`/`claude` di `PATH`
  (dan versi bila bisa dibaca), keberadaan direktori konfigurasi
  (`$XDG_CONFIG_HOME/opencode` atau `~/.config/opencode`; `$CLAUDE_CONFIG_DIR`
  atau `~/.claude`), status skill Flowform di proyek, dan entri MCP Flowform
  di `opencode.jsonc|opencode.json` / `.mcp.json`.
- `flowform agen pasang <opencode|claude> [--proyek DIR] [--global] [--dry-run] [--ya]`:
  memanggil `skills/install.sh --proyek DIR --agen=<...>` lalu mendaftarkan
  MCP lokal. Dengan `--global` (Fase 9) hanya konfigurasi tingkat pengguna yang
  diubah: OpenCode `$XDG_CONFIG_HOME/opencode/opencode.jsonc` (atau
  `~/.config/opencode/opencode.jsonc`), Claude `~/.claude.json` (atau
  `$CLAUDE_CONFIG_DIR/.claude.json`); skill proyek tidak diubah, konfirmasi
  eksplisit tetap wajib (`--ya`), berkas lama dicadangkan ke `.bak.<waktu>`
  dan penanda `.flowform-global` mencatat cadangan; `agen hapus ... --global`
  memulihkan berkas persis seperti sebelum `pasang` (menghapus berkas bila
  sebelumnya tidak ada).
  - **OpenCode** **[S: <https://opencode.ai/docs/mcp-servers/>, dibaca
    2026-12-26]**: konfigurasi proyek `opencode.jsonc`/`opencode.json`;
    V2 memakai objek `mcp.servers.<nama>` (bukan nama langsung di `mcp`);
    entri: `{"type":"local","command":["<abs>/bin/flowform","mcp","--proyek","<abs>"]}`
    (dokumentasi juga mendukung `cwd`/`environment`/`disabled`).
  - **Claude Code** **[S: <https://docs.anthropic.com/en/docs/claude-code/mcp>,
    dibaca 2026-12-26]**: berkas proyek `.mcp.json` berisi
    `{"mcpServers":{"flowform":{"type":"stdio","command":"<abs>/bin/flowform","args":["mcp","--proyek","<abs>"]}}}`.
- Kebijakan: idempoten; cadangkan berkas konfigurasi lama ke
  `<berkas>.bak.<cap-waktu>`; hanya menulis/menghapus entri bernama
  `flowform` (kunci lain dipertahankan); tampilkan ringkasan lebih dulu;
  minta konfirmasi (`--ya` untuk non-interaktif); `--dry-run` hanya
  mencetak; `agen hapus` membalikkan pemasangan (skill ditandai
  `.flowform-skill-*` dihapus via `skills/install.sh --hapus`, entri MCP
  dihapus tanpa menyentuh kunci lain). Di Termux/Android jalur memakai
  `$HOME`/`$XDG_CONFIG_HOME`/`$CLAUDE_CONFIG_DIR` tanpa asumsi `/usr`.
- Penulisan JSON konfigurasi memakai parser/serializer JSON internal
  (bukan `jq`), sehingga hanya bergantung pada libc + POSIX.

## Alternatif yang ditolak

| Alternatif | Alasan ditolak |
|---|---|
| Transport HTTP/SSE jarak jauh | Di luar lingkup Fase 3; menambah permukaan jaringan/otentikasi; stdio cukup untuk agen lokal dan tidak membuka port. |
| Server MCP di Alir | Tidak ada stdin per baris/proses/soket di 3.7.1. |
| Implementasi revisi stateless 2026-07-28 | Klien mapan (OpenCode/Claude Code) masih mendukung handshake 2025-06-18; menambah dua jalur protokol di fase awal menambah risiko. |
| Pustaka JSON eksternal (cJSON/jsonsl) | Cukup parser DOM kecil internal (~300 baris) tanpa dependensi baru; menghindari audit lisensi tambahan. |
| Perangkat `jalankan_perintah` / shell bebas | Melanggar batas keamanan; semua akses hanya lewat 11 perangkat tetap. |
| Batch JSON-RPC | Skema MCP 2025-06-18 memakai pesan tunggal; batch ditolak `-32600` agar loop sinkron sederhana dan teruji fuzz. |
| `pratinjau` PNG di Fase 3 | Perender headless → PNG tidak murah (butuh GL/software raster); ditunda ke ROADMAP. |
| Kunci API/BYOK/chat di UI | Di luar lingkup Fase 3; agen memakai kunci/model sendiri. |
| `--ya` default (tanpa konfirmasi) | Pemasangan mengubah konfigurasi pengguna; wajib ringkasan + konfirmasi. |

## Konsekuensi

- `shell/flowformd.c` + `shell/flowform_mcp.c` menjadi satu biner
  `build/flowformd` dengan mode HTTP (Fase 2), `mcp`, dan `agen`.
- `bin/flowform` meneruskan `mcp`/`agen` ke biner tersebut; perintah domain
  lama tidak berubah.
- Tes baru di `tests/mcp/` (klien tiruan, keamanan, fuzz JSON-RPC) masuk CI
  job `mcp`; UI Playwright menguji panel Aktivitas Agen dan Urungkan.
- Tidak ada dependensi pihak ketiga baru; SHA-256 internal untuk
  `hash_diharapkan`.

## Status implementasi (F3.7)

- Server: `shell/flowform_mcp.c` + `shell/flowformd.c` (mode `mcp`, `agen`),
  `bin/flowform` meneruskan `mcp`/`agen`; 11 perangkat aktif, tanpa port.
- Uji: `tests/mcp/` (klien tiruan, keamanan, fuzz JSON-RPC, batas sumber
  daya, agen) masuk job CI `mcp`; `tests/web/playwright_agen.mjs` di job
  `web-browser`.
- Demo OpenCode nyata (2026-12-27) tercatat di `docs/EVAL-AGEN.md`:
  `baca_berkas → atur_param → bangun → ukur → periksa` lulus tanpa bantuan.
- `pratinjau` PNG tetap ditunda ke `ROADMAP.md`.
