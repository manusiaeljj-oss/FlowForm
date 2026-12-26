#!/usr/bin/env python3
"""Uji keamanan MCP Flowform: batas jalur, ekstensi, symlink, ukuran, modul murni, hash."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
gagal = 0


def cek(nama, kondisi, detail=""):
    global gagal
    if kondisi:
        print("ok   ", nama, flush=True)
    else:
        gagal += 1
        print("GAGAL", nama, detail, flush=True)


def siapkan_proyek():
    base = tempfile.mkdtemp(prefix="ffmcp-aman-")
    proyek = os.path.join(base, "proyek")
    luar = os.path.join(base, "luar")
    os.makedirs(os.path.join(proyek, "examples"))
    os.makedirs(os.path.join(proyek, "desain", "sub"))
    os.makedirs(os.path.join(proyek, "lib"))
    os.makedirs(luar)
    open(os.path.join(proyek, "examples", "botol.alir"), "w").write('impor "../lib/ff_alir.alir";\nstate x: int = 1;\n')
    open(os.path.join(proyek, "desain", "a.txt"), "w").write("isi dalam proyek\n")
    open(os.path.join(proyek, "desain", "a.alir"), "w").write("impor \"../lib/ff_alir.alir\";\n")
    open(os.path.join(proyek, "lib", "ff_alir.alir"), "w").write("state inti: int = 0;\n")
    open(os.path.join(proyek, "README.md"), "w").write("# jangan diubah\n")
    open(os.path.join(luar, "rahasia.txt"), "w").write("RAHASIA-LUAR\n")
    os.symlink("../../luar/rahasia.txt", os.path.join(proyek, "examples", "keluar.txt"))
    os.symlink("../../luar/rahasia.txt", os.path.join(proyek, "examples", "keluar.alir"))
    os.symlink("../../luar", os.path.join(proyek, "examples", "keluar_dir"))
    os.symlink("botol.alir", os.path.join(proyek, "examples", "tautan_dalam.txt"))
    os.symlink("../desain", os.path.join(proyek, "examples", "dalam"))
    os.symlink("../../luar/tidakada.txt", os.path.join(proyek, "examples", "rusak.txt"))
    return base, proyek, luar


def sidik_luar(luar):
    out = {}
    for akar, _, files in os.walk(luar):
        for f in files:
            p = os.path.join(akar, f)
            out[os.path.relpath(p, luar)] = hashlib.sha256(open(p, "rb").read()).hexdigest()
    return out


def kode_galat(k, nama, args):
    r = k.panggil(nama, args)
    if "error" in r:
        return "JSONRPC-%s" % r["error"]["code"], r
    d = k.teks_hasil(r)
    return (d.get("galat") or {}).get("kode"), r


base, proyek, luar = siapkan_proyek()
try:
    awal = sidik_luar(luar)
    with klien.KlienMCP(proyek) as k:
        k.initialize()
        # jalur keluar / tidak sah -> E_JALUR
        kasus_jalur = [
            "../luar/rahasia.txt", "/etc/passwd", "examples/../../luar/rahasia.txt",
            "examples/keluar.txt", "examples/keluar_dir/rahasia.txt", "examples/rusak.txt",
            "examples/./botol.alir", "./examples/botol.alir", "examples//botol.alir",
            "examples/botol.alir/", ".flowform/aktivitas.jsonl", "examples/.rahasia.alir",
            "examples/é.alir", "examples/a\\b.txt", "examples/a\x07b.txt",
            "examples/" + "a" * 1100 + ".txt",
        ]
        for p in kasus_jalur:
            kode, r = kode_galat(k, "baca_berkas", {"path": p})
            if p.startswith("examples/") and len(p) > 1024:
                cek("baca jalur sangat panjang ditolak (%s...)" % p[:20], kode == "JSONRPC--32602", str(r)[:200])
            else:
                cek("baca tolak %r -> E_JALUR" % p[:40], kode == "E_JALUR", str(r)[:240])

        # NUL via \u0000 -> parse error (tidak crash)
        k.kirim_mentah('{"jsonrpc":"2.0","id":900,"method":"tools/call","params":{"name":"baca_berkas","arguments":{"path":"examples/a\\u0000b.txt"}}}')
        r = k.baca()
        cek("NUL dalam path ditolak aman", r.get("error", {}).get("code") == -32700, str(r)[:200])

        # ekstensi terlarang
        open(os.path.join(proyek, "examples", "skrip.sh"), "w").write("#!/bin/sh\n")
        kode, r = kode_galat(k, "baca_berkas", {"path": "examples/skrip.sh"})
        cek("ekstensi .sh ditolak E_EKSTENSI", kode == "E_EKSTENSI", str(r)[:200])
        kode, r = kode_galat(k, "baca_berkas", {"path": "examples/tidak_ada.alir"})
        cek("berkas hilang E_BERKAS_TIDAK_ADA", kode == "E_BERKAS_TIDAK_ADA", str(r)[:200])

        # tautan simbolik di dalam proyek tetap boleh dibaca
        r = k.panggil("baca_berkas", {"path": "examples/tautan_dalam.txt"})
        d = k.teks_hasil(r)
        cek("symlink di dalam proyek boleh dibaca", d.get("ok") is True and "ff_alir" in d.get("isi", ""), str(d)[:200])
        r = k.panggil("baca_berkas", {"path": "examples/dalam/a.txt"})
        d = k.teks_hasil(r)
        cek("direktori symlink di dalam proyek boleh dibaca", d.get("ok") is True and "isi dalam proyek" in d.get("isi", ""), str(d)[:200])

        # daftar_proyek tidak membocorkan berkas luar / internal
        d = k.teks_hasil(k.panggil("daftar_proyek", {}))
        paths = [b["path"] for b in d["berkas"]]
        cek("daftar_proyek hanya .alir dalam (tanpa lib/.flowform)", paths == ["desain/a.alir", "examples/botol.alir"], str(paths))
        cek("daftar_proyek tidak memuat symlink keluar", not any("keluar" in p for p in paths), str(paths))
        cek("daftar_proyek memuat examples/botol.alir", "examples/botol.alir" in paths, str(paths))

    # berkas > batas baca (4 MiB) -> E_BERKAS_BESAR (tanpa menghabiskan memori)
    with open(os.path.join(proyek, "examples", "raksasa.txt"), "wb") as f:
        f.write(b"a" * (4 * 1024 * 1024 + 10))
    with klien.KlienMCP(proyek) as k:
        k.initialize()
        kode, r = kode_galat(k, "baca_berkas", {"path": "examples/raksasa.txt"})
        cek("berkas > 4 MiB ditolak E_BERKAS_BESAR", kode == "E_BERKAS_BESAR", str(r)[:200])

    cek("tidak ada efek di luar proyek", sidik_luar(luar) == awal)
finally:
    shutil.rmtree(base, ignore_errors=True)

if gagal:
    print("KEAMANAN: GAGAL (%d)" % gagal)
    sys.exit(1)
print("mcp-uji keamanan F3.2 (jalur baca): SEMUA LULUS")
