#!/usr/bin/env python3
"""Uji keamanan MCP Flowform: batas jalur, ekstensi, symlink, ukuran, modul murni, hash."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
import threading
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

# ================= bagian tulis (F3.4) =================
base2, proyek2, luar2 = siapkan_proyek()
try:
    os.makedirs(os.path.join(proyek2, "src"))
    open(os.path.join(proyek2, "src", "inti.txt"), "w").write("JANGAN-UBAH\n")
    open(os.path.join(proyek2, "Makefile"), "w").write("# jangan diubah\n")
    os.makedirs(os.path.join(proyek2, "skills", "core"))
    os.makedirs(os.path.join(proyek2, ".github"))
    os.makedirs(os.path.join(proyek2, "build"))
    # symlink ke direktori terlarang di dalam proyek
    os.symlink("../lib", os.path.join(proyek2, "examples", "ke_lib"))
    awal2 = sidik_luar(luar2)
    with klien.KlienMCP(proyek2) as k:
        k.initialize()
        isi_ok = 'impor "../lib/ff_alir.alir";\nstate a: int = 1;\n'
        for p in ["lib/x.alir", "src/inti.txt", "shell/x.txt", "skills/core/x.md", ".github/x.md",
                  "build/x.txt", ".flowform/x.json", "Makefile", "README.md", "../luar/rahasia.txt",
                  "/tmp/flowform-luar.txt", "examples/keluar.txt", "examples/keluar_dir/x.txt",
                  "examples/ke_lib/x.alir", "examples/.rahasia.alir", "examples/é.alir",
                  "examples/x.sh", "examples/x.alir.exe"]:
            kode, r = kode_galat(k, "tulis_berkas", {"path": p, "isi": isi_ok})
            cek("tulis tolak %r" % p[:40], kode in ("E_JALUR", "E_TULIS_DILARANG", "E_EKSTENSI"), str(r)[:200])
        # isi > 256 KiB ditolak validasi (-32602)
        r = k.panggil("tulis_berkas", {"path": "examples/besar.alir", "isi": "a" * (256 * 1024 + 1)})
        cek("tulis > 256 KiB ditolak -32602", r.get("error", {}).get("code") == -32602, str(r)[:160])
        cek("tidak ada berkas terlarang yang tertulis",
            not os.path.exists(os.path.join(proyek2, "lib", "x.alir")) and
            not os.path.exists(os.path.join(proyek2, "examples", "besar.alir")) and
            open(os.path.join(proyek2, "lib", "ff_alir.alir")).read() == "state inti: int = 0;\n" and
            open(os.path.join(proyek2, "README.md")).read() == "# jangan diubah\n" and
            open(os.path.join(proyek2, "Makefile")).read() == "# jangan diubah\n" and
            not os.path.exists("/tmp/flowform-luar.txt") and
            not os.path.exists(os.path.join(proyek2, ".flowform", "x.json")))
        # .alir tidak murni lewat tulis_berkas
        for tok, isi in [("ekstern", "ekstern fungsi x(a: int) -> int;\n"), ("unchecked", 'unchecked "x" { state a: int = 1; }\n'),
                         ("baca_file", 'state b: int[2];\nstate n: int = baca_file("x", b, 2);\n')]:
            kode, r = kode_galat(k, "tulis_berkas", {"path": "examples/jahat.alir", "isi": isi})
            cek("tulis .alir %s -> modul_tidak_murni" % tok, kode == "modul_tidak_murni", str(r)[:200])
            cek("berkas jahat tidak tertulis", not os.path.exists(os.path.join(proyek2, "examples", "jahat.alir")))
        # hash_diharapkan
        r = k.panggil("tulis_berkas", {"path": "desain/a.txt", "isi": "versi A\n"})
        d = k.teks_hasil(r)
        h_a = d["hash_sesudah"]
        kode, r = kode_galat(k, "tulis_berkas", {"path": "desain/a.txt", "isi": "versi B\n", "hash_diharapkan": "1" * 64})
        cek("hash_diharapkan salah -> hash_tidak_cocok", kode == "hash_tidak_cocok", str(r)[:200])
        cek("isi tidak berubah setelah hash mismatch", open(os.path.join(proyek2, "desain", "a.txt")).read() == "versi A\n")

        # balapan: pembaca hash lama vs penulis lain
        with klien.KlienMCP(proyek2) as k2:
            k2.initialize()
            r = k.panggil("tulis_berkas", {"path": "desain/a.txt", "isi": "versi B\n", "hash_diharapkan": h_a})
            cek("penulis kedua dengan hash lama berhasil", k.teks_hasil(r).get("ok") is True)
            kode, r = kode_galat(k2, "tulis_berkas", {"path": "desain/a.txt", "isi": "versi C\n", "hash_diharapkan": h_a})
            cek("penulis pertama dengan hash basi ditolak", kode == "hash_tidak_cocok", str(r)[:200])
            cek("isi akhir = versi B", open(os.path.join(proyek2, "desain", "a.txt")).read() == "versi B\n")

            # penulisan bersamaan (thread) -> berkas utuh, tanpa .tmp tersisa
            hasil_t = []
            def tulis_paralel(cl, dasar, n):
                for i in range(6):
                    isi = ("%s-%d-" % (dasar, i)) * 2000
                    rr = cl.panggil("tulis_berkas", {"path": "desain/paralel.txt", "isi": isi})
                    d = k.teks_hasil(rr)
                    hasil_t.append(d.get("ok") if d.get("ok") else d)
            t1 = threading.Thread(target=tulis_paralel, args=(k, "A", 0))
            t2 = threading.Thread(target=tulis_paralel, args=(k2, "B", 0))
            t1.start(); t2.start(); t1.join(); t2.join()
            isi_akhir = open(os.path.join(proyek2, "desain", "paralel.txt")).read()
            cek("12 penulisan paralel sukses", len(hasil_t) == 12 and all(x is True for x in hasil_t), str(hasil_t))
            cek("berkas paralel utuh (salah satu versi lengkap)", isi_akhir in [(("A-%d-" % i) * 2000) for i in range(6)] + [(("B-%d-" % i) * 2000) for i in range(6)])
            sisa_tmp = [f for f in os.listdir(os.path.join(proyek2, "desain")) if ".tmp." in f]
            cek("tidak ada berkas .tmp tersisa", sisa_tmp == [], str(sisa_tmp))
            riw = [f for f in os.listdir(os.path.join(proyek2, ".flowform", "riwayat")) if f.startswith("desain__paralel.txt.")]
            cek("riwayat paralel <= 20", len(riw) <= 20, str(len(riw)))
    cek("tidak ada efek di luar proyek setelah tulis", sidik_luar(luar2) == awal2)
finally:
    shutil.rmtree(base2, ignore_errors=True)

if gagal:
    print("KEAMANAN: GAGAL (%d)" % gagal)
    sys.exit(1)
print("mcp-uji keamanan (jalur baca + tulis + modul murni + hash + balapan): SEMUA LULUS")
