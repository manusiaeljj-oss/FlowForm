#!/usr/bin/env python3
"""F3.2 — perangkat baca: daftar_proyek, baca_berkas (paginasi), daftar_skill, baca_skill."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT

with klien.KlienMCP(ROOT) as k:
    k.initialize()
    # daftar_proyek
    r = k.panggil("daftar_proyek", {})
    d = k.teks_hasil(r)
    assert r["result"]["isError"] is False and d["ok"] is True, d
    by = {b["path"]: b for b in d["berkas"]}
    assert "examples/botol.alir" in by and "examples/braket.alir" in by, by.keys()
    b = by["examples/botol.alir"]
    assert b["ukuran"] > 1000 and b["mtime"] > 0 and b["ada_param"] is True and b["jumlah_param"] >= 3, b
    assert "lib/ff_alir.alir" not in by and not any(x.startswith(".flowform") for x in by), by.keys()
    assert d["durasi_ms"] >= 0

    # baca_berkas penuh == isi asli, sha256 cocok
    full = open(os.path.join(ROOT, "examples/botol.alir"), "rb").read()
    r = k.panggil("baca_berkas", {"path": "examples/botol.alir"})
    d = k.teks_hasil(r)
    assert d["ok"] and d["terpotong"] is False and d["lanjut_dari"] is None, d.keys()
    assert d["isi"].encode("utf-8") == full
    assert d["sha256"] == hashlib.sha256(full).hexdigest(), d["sha256"]
    assert d["ukuran"] == len(full)

    # paginasi: 300 byte pertama lalu lanjut
    r = k.panggil("baca_berkas", {"path": "examples/botol.alir", "panjang": 300})
    d1 = k.teks_hasil(r)
    assert d1["terpotong"] is True and d1["lanjut_dari"] == len(d1["isi"].encode("utf-8")), d1
    assert "penanda" in d1 and d1["mulai"] == 0
    pos = d1["lanjut_dari"]
    kumpul = d1["isi"].encode("utf-8")
    while True:
        r = k.panggil("baca_berkas", {"path": "examples/botol.alir", "mulai": pos})
        d2 = k.teks_hasil(r)
        kumpul += d2["isi"].encode("utf-8")
        if not d2["terpotong"]:
            break
        pos = d2["lanjut_dari"]
    assert kumpul == full
    # mulai > ukuran -> E_ARGUMEN
    r = k.panggil("baca_berkas", {"path": "examples/botol.alir", "mulai": 999999})
    d = k.teks_hasil(r)
    assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_ARGUMEN", d

    # argumen invalid -> JSON-RPC -32602
    for args in [{}, {"path": 5}, {"path": "examples/botol.alir", "panjang": 0},
                 {"path": "examples/botol.alir", "mulai": -1}, {"path": "examples/botol.alir", "x": 1}]:
        r = k.panggil("baca_berkas", args)
        assert r.get("error", {}).get("code") == -32602, (args, r)

    # skill
    r = k.panggil("daftar_skill", {})
    d = k.teks_hasil(r)
    assert d["ok"] and {s["nama"] for s in d["skill"]} >= {"desain-cetak", "geometri-sdf", "material"}, d
    for s in d["skill"]:
        assert s["judul"] and s["deskripsi"] and s["path"].endswith("/SKILL.md"), s
    r = k.panggil("baca_skill", {"nama": "desain-cetak"})
    d = k.teks_hasil(r)
    assert d["ok"] and d["berkas"] == "SKILL.md" and "desain-cetak" in d["isi"], d.keys()
    r = k.panggil("baca_skill", {"nama": "tidak-ada"})
    d = k.teks_hasil(r)
    assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_TIDAK_ADA", d
    r = k.panggil("baca_skill", {"nama": "desain-cetak", "referensi": "../x.md"})
    assert r.get("error", {}).get("code") == -32602, r
    r = k.panggil("baca_skill", {"nama": "../desain-cetak"})
    assert r.get("error", {}).get("code") == -32602, r

    # log aktivitas bertambah & memuat field wajib, tanpa isi berkas
    log = os.path.join(ROOT, ".flowform", "aktivitas.jsonl")
    assert os.path.exists(log), "aktivitas.jsonl tidak terbentuk"
    baris = [json.loads(x) for x in open(log, encoding="utf-8") if x.strip()]
    assert len(baris) > 0
    for b in baris[-5:]:
        for kunci in ("waktu", "sesi", "perangkat", "ringkasan", "status", "kode", "durasi_ms", "keluaran_byte"):
            assert kunci in b, (kunci, b)
    assert not any("impor \"../lib/ff_alir.alir\"" in json.dumps(b) for b in baris[-5:]), "log memuat isi berkas!"

# proyek sementara: berkas besar > 256 KiB untuk paginasi
tmp = tempfile.mkdtemp(prefix="ffmcp-baca-")
try:
    os.makedirs(os.path.join(tmp, "examples"))
    data = ("baris teks uji 0123456789 abcdefghijklmnopqrstuvwxyz\n" * 6000).encode()
    open(os.path.join(tmp, "examples", "besar.txt"), "wb").write(data)
    fd = open(os.path.join(tmp, "examples", "biner.txt"), "wb")
    fd.write(b"abc\x00def")
    fd.close()
    with klien.KlienMCP(tmp) as k:
        k.initialize()
        r = k.panggil("baca_berkas", {"path": "examples/besar.txt"})
        d = k.teks_hasil(r)
        assert d["ok"] and d["terpotong"] is True and d["lanjut_dari"] == len(d["isi"].encode("utf-8")), (d.get("terpotong"), d.get("lanjut_dari"))
        assert len(d["isi"].encode("utf-8")) <= 262144
        r = k.panggil("baca_berkas", {"path": "examples/besar.txt", "mulai": d["lanjut_dari"]})
        d2 = k.teks_hasil(r)
        assert d2["ok"] and d2["mulai"] == d["lanjut_dari"]
        assert (d["isi"].encode("utf-8") + d2["isi"].encode("utf-8")) == data
        r = k.panggil("baca_berkas", {"path": "examples/biner.txt"})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_BUKAN_TEKS", d
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("mcp-uji F3.2: perangkat baca + paginasi + skill OK")
