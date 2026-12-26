#!/usr/bin/env python3
"""F3.4 — tulis_berkas, atur_param, riwayat (maks 20), hash_diharapkan, modul murni."""
import hashlib
import json
import os
import shutil
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
tmp = tempfile.mkdtemp(prefix="ffmcp-tulis-")
try:
    os.makedirs(os.path.join(tmp, "examples"))
    os.makedirs(os.path.join(tmp, "lib"))
    os.makedirs(os.path.join(tmp, "desain", "sub"))
    shutil.copy(os.path.join(ROOT, "examples/braket.alir"), os.path.join(tmp, "examples/braket.alir"))
    shutil.copy(os.path.join(ROOT, "lib/ff_alir.alir"), os.path.join(tmp, "lib/ff_alir.alir"))

    with klien.KlienMCP(tmp) as k:
        k.initialize()
        # tulis baru .alir murni
        isi1 = 'impor "../lib/ff_alir.alir";\nstate x: float = 1.0;\nstate a: int = ff_sdf_bola(0.0, 0.0, 0.0, x);\nff_bentuk(a);\nkeluar(ff_cli_main());\n'
        r = k.panggil("tulis_berkas", {"path": "examples/baru.alir", "isi": isi1})
        assert r["result"]["isError"] is False, r
        d = k.teks_hasil(r)
        assert d["ok"] and d["hash_sebelum"] is None and d["hash_sesudah"] == hashlib.sha256(isi1.encode()).hexdigest(), d
        assert d["riwayat"] is None and d["ukuran"] == len(isi1.encode())
        assert open(os.path.join(tmp, "examples/baru.alir")).read() == isi1

        # ganti dengan hash_diharapkan benar -> riwayat berisi versi lama
        isi2 = isi1.replace("x: float = 1.0", "x: float = 2.0")
        r = k.panggil("tulis_berkas", {"path": "examples/baru.alir", "isi": isi2, "hash_diharapkan": d["hash_sesudah"]})
        assert r["result"]["isError"] is False, r
        d2 = k.teks_hasil(r)
        assert d2["hash_sebelum"] == d["hash_sesudah"] and d2["hash_sesudah"] != d2["hash_sebelum"], d2
        assert d2["riwayat"] and d2["riwayat"].startswith(".flowform/riwayat/"), d2["riwayat"]
        assert open(os.path.join(tmp, d2["riwayat"])).read() == isi1
        assert open(os.path.join(tmp, "examples/baru.alir")).read() == isi2

        # hash_diharapkan salah -> tolak, berkas tidak berubah
        r = k.panggil("tulis_berkas", {"path": "examples/baru.alir", "isi": "isi jahat", "hash_diharapkan": "0" * 64})
        d3 = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d3["galat"]["kode"] == "hash_tidak_cocok", d3
        assert open(os.path.join(tmp, "examples/baru.alir")).read() == isi2
        # berkas tidak ada + hash_diharapkan -> tolak
        r = k.panggil("tulis_berkas", {"path": "desain/baru.txt", "isi": "x", "hash_diharapkan": "a" * 64})
        assert k.teks_hasil(r)["galat"]["kode"] == "hash_tidak_cocok"

        # .alir tidak murni ditolak dan TIDAK menulis apa pun
        for tok, isi in [
            ("ekstern", 'ekstern fungsi system(x: int) -> int;\nstate a: int = 1;\n'),
            ("unchecked", 'state a: int = 1;\nunchecked "uji" { a = a + 1; }\n'),
            ("baca_file", 'state b: int[4];\nstate n: int = baca_file("x", b, 4);\n'),
            ("tulis_file", 'state b: int[4];\nstate n: int = tulis_file("x", b, 0, 1);\n'),
            ("baca_stdin", 'state b: int[4];\nstate n: int = baca_stdin(b, 4);\n'),
            ("ambil_env", 'state b: int[4];\nstate n: int = ambil_env("HOME", b, 4);\n'),
            ("ada_file", 'state n: int = ada_file("x");\n'),
        ]:
            p = "examples/jahat_%s.alir" % tok
            r = k.panggil("tulis_berkas", {"path": p, "isi": isi})
            d = k.teks_hasil(r)
            assert r["result"]["isError"] is True and d["galat"]["kode"] == "modul_tidak_murni", (tok, d)
            assert not os.path.exists(os.path.join(tmp, p)), "berkas jahat tertulis: " + p
        # kata terlarang hanya di komentar/string tetap boleh
        isi_komentar = '# ekstern unchecked baca_file\nimpor "../lib/ff_alir.alir";\nstate s: teks = "tulis_file baca_stdin";\nstate a: int = 1;\n'
        r = k.panggil("tulis_berkas", {"path": "examples/komentar.alir", "isi": isi_komentar})
        assert r["result"]["isError"] is False, r

        # berkas non-.alir: .md/.txt/.json/.ffgraph.json diizinkan; ekstensi lain ditolak
        for p in ["desain/catatan.md", "desain/sub/data.txt", "desain/model.ffgraph.json"]:
            r = k.panggil("tulis_berkas", {"path": p, "isi": "{\"node\":[]}\n" if p.endswith(".json") else "halo\n"})
            assert r["result"]["isError"] is False, (p, r)
        r = k.panggil("tulis_berkas", {"path": "desain/skrip.sh", "isi": "echo x"})
        assert k.teks_hasil(r)["galat"]["kode"] == "E_EKSTENSI"

        # direktori/berkas terlarang
        for p in ["lib/x.alir", "src/x.alir", "shell/x.txt", "skills/x.md", ".github/x.md",
                  "build/x.txt", ".flowform/x.json", "examples/.hidden.alir", "Makefile", "README.md"]:
            r = k.panggil("tulis_berkas", {"path": p, "isi": "x"})
            d = k.teks_hasil(r)
            assert r["result"]["isError"] is True and d["galat"]["kode"] in ("E_TULIS_DILARANG", "E_JALUR", "E_EKSTENSI"), (p, d)
        assert not os.path.exists(os.path.join(tmp, "lib/x.alir"))
        assert open(os.path.join(tmp, "lib/ff_alir.alir")).read() == open(os.path.join(ROOT, "lib/ff_alir.alir")).read()

        # riwayat maksimal 20 per berkas
        target = "desain/sub/data.txt"
        for i in range(25):
            r = k.panggil("tulis_berkas", {"path": target, "isi": "versi-%02d\n" % i})
            assert r["result"]["isError"] is False, r
        riw = [x for x in os.listdir(os.path.join(tmp, ".flowform", "riwayat")) if x.startswith("desain__sub__data.txt.")]
        assert len(riw) == 20, len(riw)
        assert open(os.path.join(tmp, target)).read() == "versi-24\n"
        semua = sorted(open(os.path.join(tmp, ".flowform", "riwayat", x)).read() for x in riw)
        assert semua == sorted("versi-%02d\n" % i for i in range(4, 24)), (semua[0], semua[-1], len(semua))

        # atur_param
        r = k.panggil("atur_param", {"berkas": "examples/braket.alir", "nilai": {"panjang": 100.5, "lebar": 50}})
        assert r["result"]["isError"] is False, r
        d = k.teks_hasil(r)
        assert d["ok"] and d["hash_sesudah"] != d["hash_sebelum"] and d["riwayat"], d
        src = open(os.path.join(tmp, "examples/braket.alir")).read()
        assert "state panjang: float = 100.5;" in src and "state lebar: float = 50.0;" in src, src[:900]
        r = k.panggil("atur_param", {"berkas": "examples/braket.alir", "nilai": {"panjang": 999}})
        d = k.teks_hasil(r)
        assert r["result"]["isError"] is True and d["galat"]["kode"] == "E_RENTANG_PARAM", d
        r = k.panggil("atur_param", {"berkas": "examples/braket.alir", "nilai": {"tidak_ada": 1}})
        assert k.teks_hasil(r)["galat"]["kode"] == "E_PARAM_TIDAK_ADA"
        r = k.panggil("atur_param", {"berkas": "examples/braket.alir", "nilai": {"panjang": 70, "lebar": 999}})
        assert k.teks_hasil(r)["galat"]["kode"] == "E_RENTANG_PARAM"
        src2 = open(os.path.join(tmp, "examples/braket.alir")).read()
        assert src2 == src, "atur_param yang gagal sebagian mengubah berkas!"
        r = k.panggil("atur_param", {"berkas": "examples/braket.alir", "nilai": {}})
        assert r.get("error", {}).get("code") == -32602, r

        # log tidak memuat isi berkas
        log = open(os.path.join(tmp, ".flowform", "aktivitas.jsonl"), encoding="utf-8").read()
        assert "isi jahat" not in log and "state x: float" not in log and "versi-24" not in log, "log memuat isi berkas"
        baris = [json.loads(x) for x in log.splitlines() if x.strip()]
        assert any(b["perangkat"] == "tulis_berkas" and b["status"] == "galat" and b["kode"] == "hash_tidak_cocok" for b in baris)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("mcp-uji F3.4: tulis_berkas/atur_param/riwayat/hash/modul murni OK")
