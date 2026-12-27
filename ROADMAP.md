# ROADMAP — ide di luar lingkup fase berjalan

- **Pratinjau PNG di MCP (`pratinjau`)** — mengembalikan gambar 3–4 sudut
  dari perender headless. Ditunda dari Fase 3 karena tidak murah (butuh
  jalur render GL/software raster ke PNG di server); dievaluasi ulang setelah
  UI native/headless renderer stabil.
- **Revisi MCP stateless 2026-07-28** — dukungan versi per-permintaan tanpa
  handshake setelah klien mapan beralih.
- **Konfigurasi agen global (`--global`)** — saat ini `agen pasang` menulis
  konfigurasi proyek (`opencode.jsonc`, `.mcp.json`) agar aman dan mudah
  dibatalkan.
- **Streaming SSE & tool-calling lanjutan di chat BYOK** — chat BYOK + aksi
  terstruktur (`set_param`/`set_material`/`set_mode` + Generate Mesh) sudah
  tersedia; langkah berikutnya streaming SSE dan aksi tambahan yang tetap
  dibatasi whitelist (tanpa memberi model akses bebas ke berkas/shell). Agen
  baca/tulis penuh tetap lewat MCP/OpenCode.
