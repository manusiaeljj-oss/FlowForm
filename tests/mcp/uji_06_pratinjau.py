#!/usr/bin/env python3
"""F9 C2 — perangkat pratinjau: PNG isometrik valid, tidak kosong, deterministik, sandbox."""
import hashlib
import json
import os
import shutil
import struct
import sys
import tempfile
import zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT


def baca_png(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "magic PNG salah"
    off = 8
    idat = b""
    w = h = bd = ct = 0
    chunks = []
    while off < len(data):
        assert off + 12 <= len(data), "chunk terpotong"
        ln = struct.unpack_from(">I", data, off)[0]
        typ = data[off + 4:off + 8]
        payload = data[off + 8:off + 8 + ln]
        crc = struct.unpack_from(">I", data, off + 8 + ln)[0]
        assert crc == (zlib.crc32(typ + payload) & 0xFFFFFFFF), f"CRC salah pada {typ}"
        chunks.append(typ)
        if typ == b"IHDR":
            w, h, bd, ct, comp, filt, inter = struct.unpack(">IIBBBBB", payload)
            assert bd == 8 and ct == 2 and comp == 0 and filt == 0 and inter == 0, (bd, ct, comp, filt, inter)
        elif typ == b"IDAT":
            idat += payload
        off += 12 + ln
        if typ == b"IEND":
            break
    assert chunks[-1] == b"IEND" and chunks[0] == b"IHDR", chunks
    raw = zlib.decompress(idat)
    stride = 1 + w * 3
    assert len(raw) == h * stride, (len(raw), h * stride)
    warna = set()
    non_bg = 0
    total = 0
    bg = (22, 23, 26)
    for y in range(0, h, 2):
        row = raw[y * stride + 1:(y + 1) * stride]
        assert raw[y * stride] == 0, "filter baris bukan 0"
        for x in range(0, w, 2):
            px = (row[x * 3], row[x * 3 + 1], row[x * 3 + 2])
            warna.add(px)
            if px != bg:
                non_bg += 1
            total += 1
    return {"w": w, "h": h, "warna": len(warna), "non_bg": non_bg / max(1, total), "byte": len(data), "sha256": hashlib.sha256(data).hexdigest()}


tmp = tempfile.mkdtemp(prefix="ffmcp-pratinjau-")
luar = tempfile.mkdtemp(prefix="ffmcp-pratinjau-luar-")
try:
    os.makedirs(os.path.join(tmp, "lib"))
    os.makedirs(os.path.join(tmp, "examples"))
    shutil.copy(os.path.join(ROOT, "lib/ff_alir.alir"), os.path.join(tmp, "lib/ff_alir.alir"))
    shutil.copy(os.path.join(ROOT, "examples/botol.alir"), os.path.join(tmp, "examples/botol.alir"))
    src = os.path.join(tmp, "examples/botol.alir")
    src_hash = hashlib.sha256(open(src, "rb").read()).hexdigest()
    with klien.KlienMCP(tmp) as k:
        r = k.initialize()
        assert "result" in r

        # sebelum bangun -> E_MESH
        r = k.panggil("pratinjau", {})
        assert r["result"]["isError"] is True, r
        d = k.teks_hasil(r)
        assert d["ok"] is False and d["galat"]["kode"] == "E_MESH", d

        # argumen asing ditolak (tidak bisa memilih path di luar sandbox)
        r = k.panggil("pratinjau", {"path": "../luar/jahat.png"})
        assert "error" in r and r["error"]["code"] == -32602, r
        assert not os.path.exists(os.path.join(luar, "jahat.png"))

        # bangun lalu pratinjau
        r = k.panggil("bangun", {"berkas": "examples/botol.alir", "resolusi": 48})
        assert r["result"]["isError"] is False, r
        r = k.panggil("pratinjau", {})
        assert r["result"]["isError"] is False, r
        d = k.teks_hasil(r)
        assert d["ok"] is True and d["path"] == ".flowform/pratinjau/mesh.png", d
        assert d["lebar"] == 640 and d["tinggi"] == 480 and d["format"] == "png", d
        png = os.path.join(tmp, d["path"])
        assert os.path.isfile(png), png
        assert d["byte"] == os.path.getsize(png) <= 2 * 1024 * 1024, d
        assert d["sha256"] == hashlib.sha256(open(png, "rb").read()).hexdigest(), d
        info = baca_png(png)
        assert info["w"] == 640 and info["h"] == 480, info
        assert info["warna"] > 24, info
        assert 0.04 < info["non_bg"] < 0.9, info
        assert info["sha256"] == d["sha256"], info
        # deterministik: panggilan kedua hash sama
        r = k.panggil("pratinjau", {})
        d2 = k.teks_hasil(r)
        assert d2["ok"] and d2["sha256"] == d["sha256"], (d, d2)
        # berkas desain tidak berubah (read-only)
        assert hashlib.sha256(open(src, "rb").read()).hexdigest() == src_hash

        # sandbox: .flowform/pratinjau symlink ke luar -> ditolak, luar kosong
        shutil.rmtree(os.path.join(tmp, ".flowform/pratinjau"))
        os.symlink(luar, os.path.join(tmp, ".flowform/pratinjau"))
        r = k.panggil("pratinjau", {})
        assert r["result"]["isError"] is True, r
        d3 = k.teks_hasil(r)
        assert d3["galat"]["kode"] == "E_JALUR", d3
        assert os.listdir(luar) == [], os.listdir(luar)
        os.unlink(os.path.join(tmp, ".flowform/pratinjau"))
        os.makedirs(os.path.join(tmp, ".flowform/pratinjau"))

        # sandbox: target mesh.png symlink ke luar -> ditolak, tidak menulis di luar
        os.symlink(os.path.join(luar, "target.png"), os.path.join(tmp, ".flowform/pratinjau/mesh.png"))
        r = k.panggil("pratinjau", {})
        assert r["result"]["isError"] is True, r
        d4 = k.teks_hasil(r)
        assert d4["galat"]["kode"] == "E_JALUR", d4
        assert not os.path.exists(os.path.join(luar, "target.png"))

    print("mcp-uji F9 C2: pratinjau PNG valid/non-kosong/deterministik/sandbox OK", info)
finally:
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.rmtree(luar, ignore_errors=True)
