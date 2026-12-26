#!/usr/bin/env python3
"""Konversi tangkapan layar PPM (P6) dari bridge native ke PNG + statistik ringkas.
Hanya stdlib (zlib/struct) agar tidak menambah dependensi.
Pemakaian: ppm_ke_png.py masuk.ppm keluar.png
"""
import struct
import sys
import zlib
from pathlib import Path


def baca_ppm(path):
    data = Path(path).read_bytes()
    bagian = data.split(b"\n", 3)
    if len(bagian) != 4 or bagian[0] != b"P6":
        raise SystemExit("bukan PPM P6: " + path)
    w, h = map(int, bagian[1].split())
    if bagian[2] != b"255":
        raise SystemExit("PPM harus 8-bit (255)")
    rgb = bagian[3]
    if len(rgb) != w * h * 3:
        raise SystemExit("ukuran piksel PPM tidak cocok")
    return w, h, rgb


def tulis_png(path, w, h, rgb):
    raw = bytearray()
    stride = w * 3
    for y in range(h):
        raw.append(0)
        raw.extend(rgb[y * stride:(y + 1) * stride])

    def chunk(tag, payload):
        c = struct.pack(">I", len(payload)) + tag + payload
        return c + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)

    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(bytes(raw), 6))
           + chunk(b"IEND", b""))
    Path(path).write_bytes(png)


def main():
    if len(sys.argv) != 3:
        raise SystemExit("pemakaian: ppm_ke_png.py masuk.ppm keluar.png")
    w, h, rgb = baca_ppm(sys.argv[1])
    # cek cepat bahwa frame tidak kosong: hitung warna unik sampel
    warna = set()
    for i in range(0, len(rgb), 3 * 997):
        warna.add(rgb[i:i + 3])
    if len(warna) < 8:
        raise SystemExit("frame tampak kosong (warna unik sampel=%d)" % len(warna))
    tulis_png(sys.argv[2], w, h, rgb)
    print("native-ppm: %dx%d, %d warna sampel -> %s" % (w, h, len(warna), sys.argv[2]))


if __name__ == "__main__":
    main()
