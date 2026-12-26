#!/usr/bin/env python3
"""Tulis @param lewat klien MCP tiruan (untuk uji UI Agen Playwright)."""
import argparse
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

p = argparse.ArgumentParser()
p.add_argument("--proyek", required=True)
p.add_argument("--berkas", default="examples/botol.alir")
p.add_argument("--param", required=True)
p.add_argument("--nilai", type=float, required=True)
a = p.parse_args()
with klien.KlienMCP(a.proyek) as k:
    r = k.initialize()
    assert "result" in r, r
    r = k.panggil("atur_param", {"berkas": a.berkas, "nilai": {a.param: a.nilai}})
    d = k.teks_hasil(r)
    print(json.dumps(d, ensure_ascii=False))
    sys.exit(0 if d.get("ok") else 1)
