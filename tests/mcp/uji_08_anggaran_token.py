#!/usr/bin/env python3
"""Fase 9 E2 — anggaran ukuran tools/list MCP (angka dari E1/E2 di docs/BENCH.md).

Anggaran: baris JSON-RPC respons tools/list <= 4.000 byte (hasil ukur E2:
3.673 byte; baseline sebelum E2: 6.265 byte) dan <= 1.000 token perkiraan
(ceil(karakter/4)). Semua perangkat (>=10) tetap lengkap dan deskripsinya ada.
"""
import json
import os
import subprocess
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
BATAS_BYTE = 4000
BATAS_TOKEN = 1000

p = subprocess.Popen([klien.SERVER, "mcp", "--proyek", ROOT], cwd=ROOT,
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
try:
    def kirim(o):
        p.stdin.write((json.dumps(o, separators=(",", ":")) + "\n").encode())
        p.stdin.flush()

    def baca():
        raw = p.stdout.readline()
        assert raw, p.stderr.read().decode("utf-8", "replace")[:300]
        return raw.rstrip(b"\n").decode("utf-8")

    kirim({"jsonrpc": "2.0", "id": 1, "method": "initialize",
           "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                      "clientInfo": {"name": "uji-anggaran", "version": "1"}}})
    baca()
    kirim({"jsonrpc": "2.0", "method": "notifications/initialized"})
    kirim({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    line = baca()
finally:
    try:
        p.stdin.close()
    except Exception:
        pass
    try:
        p.wait(timeout=10)
    except Exception:
        p.kill()
        p.wait()

obj = json.loads(line)
tools = obj["result"]["tools"]
assert len(tools) >= 10 and len(tools) == len(klien.ALAT_WAJIB), len(tools)
for t in tools:
    assert t["name"] and isinstance(t["description"], str) and t["description"].strip(), t
    assert "examples" not in t["inputSchema"], t["name"]
nbyte = len(line.encode("utf-8"))
nchars = len(line)
ntok = (nchars + 3) // 4
assert nbyte <= BATAS_BYTE, (nbyte, BATAS_BYTE)
assert ntok <= BATAS_TOKEN, (ntok, BATAS_TOKEN)
print(f"mcp-uji F9 E2: tools/list {len(tools)} perangkat {nbyte} byte / {ntok} token <= anggaran {BATAS_BYTE} byte / {BATAS_TOKEN} token OK")
