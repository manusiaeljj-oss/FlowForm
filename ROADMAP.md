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
- **Tool-calling/agen otonom di chat BYOK** — chat BYOK dasar sudah tersedia
  di tab Asisten AI; langkah berikutnya streaming SSE dan tool-calling aman
  (tanpa memberi model akses bebas ke berkas/shell). Agen baca/tulis penuh
  tetap lewat MCP/OpenCode.
