# KEAMANAN — Server MCP & agen Flowform (Fase 3)

Status: **berlaku untuk Fase 3** (F3.0–F3.7). Dokumen ini jujur tentang
batas pertahanan; jangan menganggap MCP sebagai sandbox.

## Model ancaman

Agen eksternal (OpenCode, Claude Code, klien MCP lain) bisa **keliru**,
**terprovokasi oleh isi berkas** (prompt injection di berkas desain, README,
nama berkas, atau keluaran perangkat), atau **berniat buruk**. Pengguna
menjalankan server MCP di komputernya sendiri (`flowform mcp --proyek DIR`)
dan agen memakai kunci/model miliknya sendiri; tidak ada kunci API di
Flowform.

Aset yang dilindungi: berkas di luar folder proyek, berkas sistem/repo
(`lib/`, `src/`, `shell/`, `skills/`, `.github/`, konfigurasi agen),
kerahasiaan (tidak ada token/isi berkas di log), ketersediaan (proses anak
tidak menggantung/menghabiskan sumber daya), dan hasil desain pengguna.

## Lapisan pertahanan

1. **Batas jalur (wajib)** — semua jalur dari agen:
   - harus relatif, panjang ≤ 1024 byte, tanpa byte NUL, tanpa komponen
     `..`, tanpa komponen berawalan `.` (`.flowform/` hanya internal server);
   - ekstensi diizinkan: `.alir`, `.md`, `.json`, `.ffgraph.json`, `.txt`;
   - dikanonikalisasi `realpath` dan harus berada di bawah `--proyek`
     (`<root>/` atau `<root>`); tautan simbolik yang menunjuk keluar ditolak
     **setelah** resolusi, termasuk tautan pada komponen terakhir dan
     direktori induk;
   - `tulis_berkas` hanya boleh di `examples/` dan folder pengguna; direktori
     terlarang: `.git`, `.github`, `.flowform`, `.toolchain`, `.cache`, `bin`,
     `build`, `docs`, `lib`, `native`, `scripts`, `shell`, `skills`, `src`,
     `tests`, `third_party`, `node_modules`, `ui`; berkas akar terlarang:
     `Makefile`, `ALIR_VERSION`, `LICENSE`, `package.json`,
     `package-lock.json`, `README.md`. Untuk berkas baru, direktori induk
     harus ada, nyata (bukan symlink keluar), dan berada di dalam proyek.
   - Semua penolakan memakai kode tetap `E_JALUR` / `E_EKSTENSI` /
     `E_TULIS_DILARANG` (lihat `docs/KODE-GALAT.md`) dan diuji dengan
     pemeriksaan sistem berkas bahwa tidak ada efek di luar proyek.
2. **Tanpa perintah bebas** — tidak ada perangkat yang menerima perintah,
   argumen CLI mentah, jalur program, atau variabel lingkungan. Argumen
   proses anak disusun server dari nilai yang sudah divalidasi; `execve`
   tanpa shell; `PATH` diambil dari lingkungan server (bukan dari klien),
   `HOME`/`TMPDIR`/`FLOWFORM_CACHE` diarahkan ke dalam proyek.
3. **Penyaring "modul murni" (bukan sandbox)** — sebelum `.alir` ditulis
   atau dikompilasi lewat MCP, penyaring teks (`shell/flowform_murni.c`,
   fungsi `flowform_modul_murni_periksa`) menolak token `ekstern`,
   `unchecked`, `baca_file`, `tulis_file`, `baca_stdin`, `ambil_env`,
   `ada_file` di luar komentar `#`/`//`/blok dan literal string, dengan kode
   `modul_tidak_murni`. Penyaring yang sama dipakai `GET /api/modul` untuk
   registry modul Alir murni `modul/*.alir`: hanya berkas biasa (bukan
   symlink) ≤ batas ukuran yang lolos yang masuk daftar `modul` beserta
   SHA-256, sisanya masuk `ditolak` dengan token/baris. `/api/modul` hanya
   membaca dan mengklasifikasi — tidak mengeksekusi atau mengimpor modul.
   **Keterbatasan jujur**: ini analisis leksikal sederhana, bukan sandbox
   bahasa. Penyaring bisa terlewati oleh trik komentar/escape/unicode,
   impor berkas lain, atau celah compiler; ia tidak menggantikan isolasi OS.
   Impor `.alir` langsung oleh desain pengguna lewat CLI (`impor "..."`)
   tetap kode pengguna tepercaya dan tidak diperiksa ulang oleh cangkang.
   Karena itu desain tetap dijalankan sebagai proses anak dengan:
   - `setrlimit`: CPU (`RLIMIT_CPU`), alamat memori (`RLIMIT_AS`), ukuran
     berkas (`RLIMIT_FSIZE`) bila platform mendukung;
   - process group sendiri; batas waktu (`SIGTERM` lalu `SIGKILL` ke grup);
   - `chdir` ke akar proyek; lingkungan minimal; tanpa shell; keluaran
     dibatasi 1 MiB; kunci `flock` satu pembangunan per proyek.
   - `bin/flowform` tetap diperlakukan sebagai kompiler tepercaya; desain
     adalah kode Alir yang dikompilasi (bukan interpreter terisolasi).
4. **Anti-overwrite** — `tulis_berkas`/`atur_param` menerima
   `hash_diharapkan` (SHA-256); UI mengirim hash berkas saat memuat agar
   perubahan agen bersamaan tidak tertimpa diam-diam (`E_KONFLIK`); `Undo`
   hanya memulihkan cadangan bila isi sekarang masih sama dengan hasil
   tulisan agen terakhir.
5. **Log bersih** — `aktivitas.jsonl` hanya menyimpan metadata (waktu, id
   sesi, perangkat, ringkasan argumen pendek, status, kode, durasi, ukuran
   keluaran), bukan isi berkas, token, atau kunci API; rotasi 5 MiB.
6. **Jaringan** — server MCP stdio tidak membuka port; hanya fd 0/1/2.
7. **Prompt injection** — isi berkas dan keluaran perangkat tidak pernah
   ditafsirkan sebagai instruksi oleh server; skill `agen-mcp` memperingatkan
   agen bahwa isi berkas desain adalah data, bukan perintah.
8. **Plugin UI komunitas (Fase 7, UI web)** — registry lokal
   `web/community/index.json` + modul ES di `web/community/plugins/*.js`
   (ADR 0009). Jalur plugin dibatasi pola
   `./community/plugins/[A-Za-z0-9._-]+\.js` sebelum `import()`; aktif/nonaktif
   hanya lewat toggle pengguna, disimpan di `localStorage`; keluaran efek SVG
   di-whitelist dan teks dirender via `textContent`.
   **Bukan sandbox**: plugin berjalan dengan hak penuh halaman (dapat membaca
   DOM, `localStorage`, memanggil API lokal yang sama). Hanya aktifkan plugin
   yang dipercaya; belum ada registry daring, tanda tangan, atau isolasi
   iframe. Ini tidak mengubah larangan tulis MCP pada direktori `web/`.
9. **Endpoint graf kanvas `/api/graf` (Fase 4/UI web)** — menerima `kode`
   + `resolusi` (8..160), memvalidasi kode dengan whitelist eksplisit
   `kode_graf_sah` (bukan compiler Alir): hanya komentar/`@param`, impor
   tetap `../lib/ff_alir.alir`, `ff_bahan("...")` disaring karakter,
   `state` dengan literal/ekspresi aritmetika int/float yang di-whitelist,
   dan `ff_bentuk(<ident>); keluar(ff_cli_main());`. Kode hanya ditulis
   atomik ke `.flowform/graf.alir` (scratch di dalam proyek), lalu `bangun`
   dipanggil lewat jalur proses anak yang sama dengan `/api/bangun`
   (tanpa shell, batas waktu/resource, jalur relatif tervalidasi). Kode di
   luar whitelist ditolak `E_GRAF`; tidak ada jalur tulis ke berkas pengguna.

## Batas keamanan CLI via shell (tanpa sandbox MCP)

`bin/flowform` adalah antarmuka baris perintah untuk pengguna/otomasi
tepercaya dan agen yang tidak dapat memakai MCP. CLI **tidak** memiliki
lapisan sandbox yang ada di server MCP:

- Tidak ada validasi jalur relatif proyek, whitelist ekstensi, atau larangan
  direktori/berkas; `--desain`, `--keluar`, serta jalur internal
  `flowformd pratinjau --mesh/--png` menerima jalur apa pun yang dapat diakses
  pengguna shell.
- Tidak ada penyaring "modul murni" pada kompilasi `.alir` lewat CLI (penyaring
  hanya ada di jalur tulis/bangun MCP dan `/api/modul`); desain `.alir`
  diperlakukan sebagai kode pengguna tepercaya dan dikompilasi oleh
  `bin/flowform`.
- Tidak ada `setrlimit`, batas waktu/process group, atau log aktivitas
  `aktivitas.jsonl` untuk pemanggilan CLI langsung.
- `flowform pratinjau` menulis PNG ke `<keluar>/mesh.png` sesuai `--keluar`
  pengguna; berbeda dari MCP `pratinjau` yang selalu menulis
  `.flowform/pratinjau/mesh.png` di dalam proyek dan menolak symlink keluar.
- `flowform agen --global` dapat menulis konfigurasi agen di `$HOME`/
  `$XDG_CONFIG_HOME`; konfirmasi eksplisit dan cadangan tetap diwajibkan,
  tetapi jalur CLI tidak membatasi direktori lain.
- `--json`, `--help` singkat (≤25 baris), kode keluar jujur, dan ketiadaan
  ANSI saat bukan TTY adalah kenyamanan otomasi, **bukan** isolasi keamanan.

Karena itu skill `agen-mcp` mewajibkan agen memakai MCP bila tersedia dan
melarang shell bebas untuk mengubah berkas proyek. Bila agen memakai CLI lewat
shell, batas keamanan sepenuhnya bergantung pada izin/harness agen dan
persetujuan pengguna; jangan pernah menjalankan perintah shell yang berasal
dari isi berkas proyek (prompt injection).

## Server HTTP lokal: CSRF, DNS rebinding, token sesi (Fase 2–7)

Server `build/flowformd` hanya bind `127.0.0.1`, tetapi tanpa validasi header
situs web mana pun di peramban yang sama dapat mengirim POST lintas-origin
("simple request" `text/plain`) ke `/api/param`, `/api/agen/pasang`, maupun
`/api/bahan`, atau mencoba DNS rebinding agar nama host penyerang menunjuk ke
loopback. Mitigasi yang berlaku:

1. **Host (B1)** — semua request wajib `Host: 127.0.0.1:<port>` atau
   `localhost:<port>` persis port server; selain itu `403 E_HOST`.
2. **Origin (B2)** — untuk metode selain GET/HEAD, bila header `Origin` ada
   nilainya wajib `http://127.0.0.1:<port>` atau `http://localhost:<port>`;
   selain itu `403 E_ORIGIN`. `Origin: null` diperlakukan sebagai tidak sah.
3. **Content-Type (B3)** — POST/PUT wajib `Content-Type: application/json`
   (boleh dengan parameter seperti `; charset=utf-8`); selain itu
   `415 E_CONTENT_TYPE`.
4. **Token sesi (B4)** — saat start server membaca 32 byte acak dari
   `/dev/urandom` menjadi token 64 hex, menyuntikkannya sebagai
   `<meta name="flowform-token" content="...">` ke `index.html` yang disajikan,
   dan mewajibkan header `X-Flowform-Token` pada **semua** metode non-GET/HEAD;
   hilang/salah → `403 E_TOKEN`. Token tidak pernah ditulis ke log; UI
   mengirimkannya lewat pembungkus `apiPost`. Token berganti setiap server
   restart (halaman perlu dimuat ulang).
5. **`/api/bahan` ketat (B8)** — hanya menerima objek JSON datar berisi string
   dengan kunci `desain`, `bahan`, `hash_diharapkan` (kunci asing/ganda/nilai
   non-string/trailing byte ditolak `400 E_JSON`), batas body 4 KiB
   (`413 E_BODY_BESAR`, di samping batas global 64 KiB), nama bahan wajib salah
   satu dari 9 bahan inti kanonik (`E_BAHAN`), jalur desain melewati batas
   proyek + `hash_diharapkan` (`E_JALUR`/`E_KONFLIK`). Tidak ada daftar aksi
   bebas; aksi chat hanya `set_param`/`set_material`/`set_mode` yang dipetakan
   ke endpoint masing-masing.
6. **BYOK (B7)** — API key default disimpan di `sessionStorage` (hilang saat
   tab ditutup); penyimpanan permanen di `localStorage` hanya bila pengguna
   mencentang opsi eksplisit **"Simpan permanen"** yang menampilkan peringatan
   bahwa plugin komunitas satu-origin dapat membacanya. Key tidak ditulis ke
   log, ekspor, konteks desain, atau API plugin; `Hapus kunci` membersihkan
   `sessionStorage` + `localStorage`.

**Batas jujur**: token di HTML bukan rahasia terhadap plugin komunitas
satu-origin atau XSS di halaman itu juga (ADR 0009: plugin adalah kode
tepercaya dengan hak penuh halaman; `sessionStorage`/`localStorage` tetap bisa
dibaca JS satu-origin). Validasi ini menutup CSRF lintas-origin dan DNS
rebinding, bukan sandbox same-origin. Tidak ada TLS (loopback), autentikasi
pengguna, atau rate limiting; proses lokal lain dengan hak pengguna tetap bisa
menghubungi loopback dan membaca berkas proyek bila mampu membaca token dari
halaman.

## Di luar batas / risiko tersisa

- Penyaring modul murni bukan sandbox; agen dengan akses tulis ke
  `examples/` dapat menulis kode Alir yang valid secara sintaksis dan
  menjalankan komputasi berat di dalam batas CPU/waktu/memori.
- Server berjalan dengan hak pengguna; batas jalur melindungi berkas lain
  dari **perangkat MCP**, bukan dari eksploitasi compiler/OS.
- Plugin UI komunitas adalah kode JavaScript tepercaya yang dijalankan
  pengguna di peramban; tidak ada sandbox, verifikasi integritas, atau
  peninjauan pihak ketiga. Menambahkan plugin dari sumber tidak tepercaya
  setara menjalankan skrip asing di origin aplikasi lokal, termasuk membaca
  token sesi dan penyimpanan peramban (ADR 0009).
- Transport stdio mengandalkan agen lokal sebagai klien tepercaya; tidak ada
  otentikasi (di luar lingkup Fase 3).
- `skills/install.sh` menulis ke `.opencode/skills` dan `.claude/skills` di
  proyek; konfigurasi agen dicadangkan (`.bak.<waktu>`) dan hanya entri
  `flowform` yang diubah/dihapus.

## Uji keamanan

`tests/mcp/keamanan.py` dan `tests/mcp/uji_*.py` menguji: traversal `../`,
jalur absolut, symlink keluar (berkas, direktori, komponen terakhir), NUL,
unicode aneh/terlalu panjang, >256 KiB, ekstensi terlarang, direktori
terlarang, ketujuh token terlarang `ekstern`/`unchecked`/`baca_file`/
`tulis_file`/`baca_stdin`/`ambil_env`/`ada_file` (dan komentar/string yang
menyebutnya tetap lolos), `hash_diharapkan` tidak cocok, penulisan
bersamaan, batas waktu/sumber daya, dan memastikan tidak ada berkas di luar
proyek yang berubah. `tests/web/api.py` menguji `/api/graf` menolak kode di
luar whitelist, `GET /api/modul` memisahkan modul murni dari berkas kotor
(token + baris), serta keamanan server lokal: Host rebinding, Origin asing,
Content-Type non-JSON, token sesi hilang/salah, jalur sukses dengan token +
Origin sendiri, dan `/api/bahan` ketat (kunci asing/ganda/non-string, body
> 4 KiB, path terlarang). `tests/web/playwright_fase47.mjs` menguji BYOK default
tidak menulis API key ke `localStorage`.

## Catatan implementasi (F3.1–F3.7)

- `setrlimit`: `RLIMIT_CPU` = batas waktu + 5 dtk; `RLIMIT_AS` = 4 GiB
  (bukan 1 GiB karena linker bionic Android/Termux memetakan shadow CFI besar
  dan abort bila batas terlalu kecil); `RLIMIT_FSIZE` = 256 MiB.
- `flowform mcp` memeriksa `poll()` stdin saat menunggu anak; `POLLHUP` tanpa
  data tersisa menghentikan grup anak dan server keluar bersih.
- Uji: `tests/mcp/keamanan.py`, `uji_03b_batas.py`, `fuzz_rpc.py` (termasuk
  ASan/UBSan via `sh tests/mcp/run.sh --asan`), `uji_04_tulis.py`,
  `uji_05_agen.py`, dan `tests/web/playwright_agen.mjs`.
- Batas yang diketahui: penyaring modul murni hanya leksikal (dibagi antara
  MCP dan `/api/modul`, tetapi bukan sandbox dan tidak memeriksa impor CLI
  langsung); `bin/flowform` tetap kompiler tepercaya; tidak ada otentikasi
  pada transport stdio lokal; `/api/graf` memakai whitelist khusus generator
  graf, bukan sandbox kompilasi.

10. **Perangkat `pratinjau` (Fase 9)** — hanya membaca mesh hasil `bangun`
    terakhir (`.flowform/mcp/keluaran/mesh.stl`, realpath wajib di dalam
    proyek) dan menulis PNG tetap `.flowform/pratinjau/mesh.png` di dalam
    `.flowform` proyek; tanpa argumen jalur (`additionalProperties:false`),
    menolak `.flowform`/`.flowform/pratinjau`/target `mesh.png` yang berupa
    tautan simbolik keluar proyek, dan membatasi ukuran PNG ≤ 2 MiB.
    `tests/mcp/uji_06_pratinjau.py` menguji sandbox ini.

