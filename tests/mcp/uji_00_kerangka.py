#!/usr/bin/env python3
"""F3.0 — uji kerangka: daftar perangkat wajib & helper klien tiruan."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

assert klien.ALAT_WAJIB == [
    "daftar_proyek", "baca_berkas", "tulis_berkas", "bangun", "ukur",
    "periksa", "ekspor", "pratinjau", "atur_param", "daftar_skill", "baca_skill",
]
assert klien.SERVER.endswith("flowformd")
print("mcp-uji F3.0: kerangka klien tiruan OK (server diimplementasikan F3.1+)")
