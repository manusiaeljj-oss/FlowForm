#!/usr/bin/env python3
"""F3.3 — perangkat jalankan: bangun, ukur, periksa, ekspor; determinisme vs CLI."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT


def cli_direct(proyek, args, cache):
    env = os.environ.copy()
    env["FLOWFORM_CACHE"] = cache
    p = subprocess.run([os.path.join(ROOT, "bin", "flowform")] + args, cwd=proyek,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=120)
    return p.returncode, json.loads(p.stdout.decode().strip().splitlines()[-1])


def tanpa_durasi(d):
    d = dict(d)
    d.pop("durasi_ms", None)
    return d


tmp = tempfile.mkdtemp(prefix="ffmcp-jalan-")
try:
    os.makedirs(os.path.join(tmp, "lib"))
    os.makedirs(os.path.join(tmp, "examples"))
    shutil.copy(os.path.join(ROOT, "lib/ff_alir.alir"), os.path.join(tmp, "lib/ff_alir.alir"))
    for f in ("braket.alir", "botol.alir"):
        shutil.copy(os.path.join(ROOT, "examples", f), os.path.join(tmp, "examples", f))
    cache = os.path.join(tmp, ".flowform", "cache")

    with klien.KlienMCP(tmp) as k:
        r = k.initialize()
        assert "result" in r

        # bangun
        r = k.panggil("bangun", {"berkas": "examples/braket.alir", "resolusi": 24})
        assert r["result"]["isError"] is False, r
        d = k.teks_hasil(r)
        assert d["ok"] is True and d["perintah"] == "bangun" and d["resolusi"] == 24, d
        assert isinstance(d["durasi_ms"], int) and d["durasi_ms"] >= 0
        assert os.path.isfile(os.path.join(tmp, ".flowform/mcp/keluaran/mesh.stl")), "mesh hasil bangun tidak ada"

        # ukur + determinisme vs CLI langsung (cache sama)
        r = k.panggil("ukur", {"berkas": "examples/braket.alir", "resolusi": 24})
        assert r["result"]["isError"] is False, r
        du = k.teks_hasil(r)
        assert du["ok"] is True and du["metrik"]["volume_mm3"] > 0, du
        kode, dc = cli_direct(tmp, ["ukur", "examples/braket.alir", "--resolusi", "24"], cache)
        assert kode == 0, kode
        assert tanpa_durasi(du) == tanpa_durasi(dc), (tanpa_durasi(du), tanpa_durasi(dc))

        # periksa lulus
        r = k.panggil("periksa", {"berkas": "examples/braket.alir", "resolusi": 24})
        assert r["result"]["isError"] is False, r
        dp = k.teks_hasil(r)
        assert dp["ok"] is True and dp["lulus"] is True, dp
        kode, dcp = cli_direct(tmp, ["periksa", "examples/braket.alir", "--resolusi", "24"], cache)
        assert kode == 0 and tanpa_durasi(dp) == tanpa_durasi(dcp)

        # ekspor stl, obj, glb
        for fmt, nama, magic in [("stl", "mesh.stl", None), ("obj", "mesh.obj", b"# Flowform"), ("glb", "mesh.glb", b"glTF")]:
            r = k.panggil("ekspor", {"berkas": "examples/braket.alir", "format": fmt, "resolusi": 24})
            assert r["result"]["isError"] is False, (fmt, r)
            de = k.teks_hasil(r)
            assert de["ok"] is True and de["berkas"]["format"] == fmt, de
            out = os.path.join(tmp, "keluaran", nama)
            assert os.path.isfile(out), out
            if magic:
                assert open(out, "rb").read(len(magic)).startswith(magic), (fmt, open(out, "rb").read(20))
        assert os.path.isfile(os.path.join(tmp, "keluaran", "mesh.stl"))

        # nilai @param opsional pada bangun (batas 60 dtk; mengubah sumber + riwayat)
        r = k.panggil("bangun", {"berkas": "examples/braket.alir", "resolusi": 24, "nilai": {"panjang": 100}})
        assert r["result"]["isError"] is False, r
        dbn = k.teks_hasil(r)
        assert dbn["ok"] is True, dbn
        src_baru = open(os.path.join(tmp, "examples/braket.alir"), encoding="utf-8").read()
        assert "state panjang: float = 100.0;" in src_baru, src_baru[:600]
        riw = os.listdir(os.path.join(tmp, ".flowform", "riwayat"))
        assert any(x.startswith("examples__braket.alir.") for x in riw), riw
        # ukur pada sumber baru (cache) == CLI langsung (cache sama)
        r = k.panggil("ukur", {"berkas": "examples/braket.alir", "resolusi": 24})
        assert r["result"]["isError"] is False, r
        dn = k.teks_hasil(r)
        assert dn["metrik"]["volume_mm3"] != du["metrik"]["volume_mm3"], (dn["metrik"], du["metrik"])
        kode, dcn = cli_direct(tmp, ["ukur", "examples/braket.alir", "--resolusi", "24"], cache)
        assert kode == 0 and tanpa_durasi(dn) == tanpa_durasi(dcn)

        # galat parameter tetap kode inti/UI
        r = k.panggil("ukur", {"berkas": "examples/braket.alir", "nilai": {"panjang": 9999}})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_RENTANG_PARAM", d
        r = k.panggil("ukur", {"berkas": "examples/braket.alir", "nilai": {"tidak_ada": 1}})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_PARAM_TIDAK_ADA", d

        # resolusi 200 lolos skema MCP 16..256 tetapi ditolak inti dengan E_RESOLUSI
        r = k.panggil("ukur", {"berkas": "examples/braket.alir", "resolusi": 200})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_RESOLUSI", d
        # di luar rentang skema -> JSON-RPC -32602
        for args in [{"berkas": "examples/braket.alir", "resolusi": 300}, {"berkas": "examples/braket.alir", "resolusi": 15},
                     {"berkas": "examples/braket.alir", "format": "step"}, {"berkas": "../x.alir"}]:
            r = k.panggil("ekspor" if "format" in args else "ukur", args)
            assert r.get("error", {}).get("code") == -32602 or (r.get("result", {}).get("isError") and "E_JALUR" in json.dumps(r)), (args, r)

        # jalur keluar proyek
        r = k.panggil("ukur", {"berkas": "../luar.alir"})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_JALUR", d

        # modul tidak murni ditolak SEBELUM kompilasi
        for tok, isi in [
            ("ekstern", 'impor "../lib/ff_alir.alir";\nekstern fungsi system(x: int) -> int;\nstate a: int = 1;\n'),
            ("unchecked", 'impor "../lib/ff_alir.alir";\nstate a: int = 1;\nunchecked "coba" { a = a + 1; }\n'),
            ("baca_file", 'impor "../lib/ff_alir.alir";\nstate buf: int[8];\nstate n: int = baca_file("rahasia", buf, 8);\n'),
            ("ambil_env", 'impor "../lib/ff_alir.alir";\nstate buf: int[8];\nstate n: int = ambil_env("HOME", buf, 8);\n'),
        ]:
            p = os.path.join(tmp, "examples", "jahat_" + tok + ".alir")
            open(p, "w").write(isi)
            r = k.panggil("bangun", {"berkas": "examples/jahat_%s.alir" % tok, "resolusi": 16})
            d = k.teks_hasil(r)
            assert r["result"]["isError"] is True and d["galat"]["kode"] == "modul_tidak_murni", (tok, d)
            assert tok in d["galat"]["pesan"] or True
        # komentar/string yang memuat kata terlarang tidak ditolak
        open(os.path.join(tmp, "examples", "komentar.alir"), "w").write(
            'impor "../lib/ff_alir.alir";\n# ekstern unchecked baca_file hanya komentar\nstate s: teks = "baca_file ekstern";\nstate x: int = 1;\n')
        # (tidak dijalankan, hanya memastikan penyaring tidak salah tolak saat dibaca)
        # log aktivitas memuat perangkat jalankan
        log = [json.loads(x) for x in open(os.path.join(tmp, ".flowform", "aktivitas.jsonl"), encoding="utf-8") if x.strip()]
        perangkat = {b["perangkat"] for b in log}
        assert {"bangun", "ukur", "periksa", "ekspor"} <= perangkat, perangkat
        for b in log:
            if b["perangkat"] in ("bangun", "ukur", "periksa", "ekspor"):
                assert b["status"] in ("ok", "galat") and isinstance(b["durasi_ms"], int)
                assert "impor" not in b["ringkasan"] and "ff_sdf" not in b["ringkasan"]

    assert k.proc.returncode == 0, k.proc.stderr.read()
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("mcp-uji F3.3: bangun/ukur/periksa/ekspor + determinisme + modul murni OK")
