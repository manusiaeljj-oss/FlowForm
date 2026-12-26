# Uji MCP Flowform

Semua skrip Python memakai pustaka standar (tanpa dependensi pihak ketiga).
Jalankan dari akar repo setelah `make toolchain shell`:

```sh
sh tests/mcp/run.sh            # semua uji uji_*.py + keamanan + fuzz
```

- `klien.py` — klien MCP tiruan (spawn server lewat pipa, framing newline
  JSON-RPC 2.0, helper panggilan perangkat).
- `uji_*.py` — uji fungsional berurutan (F3.0 kerangka, F3.1 handshake,
  F3.2 baca, F3.3 jalankan, F3.4 tulis, F3.5 agen).
- `keamanan.py` — uji batas jalur, modul murni, hash, penulisan bersamaan.
- `fuzz_rpc.py` — fuzz JSON-RPC (baris panjang, JSON bersarang, UTF-8 rusak,
  batch, id campuran) + mode ASan/UBSan lewat `run.sh --asan`.
