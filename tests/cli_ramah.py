#!/usr/bin/env python3
"""Fase 9 E3 — CLI ramah agen: --help singkat, --json konsisten, kode keluar jujur, tanpa ANSI."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN = str(ROOT / "bin" / "flowform")
ANSI = "\x1b"


def run(args, input_bytes=None, timeout=240):
    env = os.environ.copy()
    env.setdefault("FLOWFORM_CACHE", str(ROOT / ".flowform" / "cache-test"))
    p = subprocess.run([BIN] + list(args), cwd=str(ROOT), input=input_bytes,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=timeout)
    out = p.stdout.decode("utf-8", "replace")
    err = p.stderr.decode("utf-8", "replace")
    assert ANSI not in out and ANSI not in err, ("escape ANSI terdeteksi", args, repr(out[:120]), repr(err[:120]))
    return p.returncode, out, err


def satu_json(out):
    baris = [x for x in out.splitlines() if x.strip()]
    assert baris, "keluaran JSON kosong"
    return json.loads(baris[-1])


def cek_help(args, wajib_contoh=True):
    rc, out, err = run(args)
    assert rc == 0, (args, rc, err)
    baris = out.splitlines()
    assert 0 < len(baris) <= 25, (args, len(baris), out)
    assert "pemakaian:" in out, (args, out)
    if wajib_contoh:
        assert any(x.startswith("Contoh:") for x in baris), (args, out)
    return len(baris)


# 1) --help singkat (<= 25 baris), contoh satu baris, tanpa ANSI
n_root = cek_help(["--help"])
assert "--json" in run(["--help"])[1]
for cmd in ("bangun", "ukur", "periksa", "ekspor", "pratinjau", "mcp", "agen"):
    cek_help([cmd, "--help"])
    cek_help([cmd, "--help", "--json"])
for sub in ("status", "pasang", "hapus"):
    cek_help(["agen", sub, "--help"])
print(f"cli: --help singkat OK (root {n_root} baris, semua perintah <=25)")

work = Path(tempfile.mkdtemp(prefix="cli-ramah-", dir=str(ROOT / ".flowform")))
try:
    out1 = work / "out"
    args_braket = ["examples/braket.alir", "--resolusi", "24"]

    # 2) --json di semua perintah inti + siklus bangun -> ukur -> periksa -> pratinjau
    rc, o, e = run(["bangun", *args_braket, "--keluar", str(out1), "--json"])
    assert rc == 0, (rc, o, e)
    d = satu_json(o)
    assert d["ok"] is True and d["perintah"] == "bangun", d
    assert (out1 / "mesh.stl").is_file() and (out1 / "mesh.nrm").is_file()

    rc, o, e = run(["ukur", *args_braket, "--json"])
    assert rc == 0, (rc, o, e)
    assert satu_json(o)["ok"] is True and satu_json(o)["perintah"] == "ukur"

    rc, o, e = run(["periksa", *args_braket, "--json"])
    assert rc == 0, (rc, o, e)
    d = satu_json(o)
    assert d["ok"] is True and d["lulus"] is True, d

    rc, o, e = run(["pratinjau", "examples/braket.alir", "--keluar", str(out1), "--json"])
    assert rc == 0, (rc, o, e)
    d = satu_json(o)
    assert d["ok"] is True and d["perintah"] == "pratinjau" and d["format"] == "png", d
    assert d["lebar"] == 640 and d["tinggi"] == 480 and d["byte"] > 1000, d
    png = out1 / "mesh.png"
    assert png.is_file() and png.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
    import hashlib
    assert d["sha256"] == hashlib.sha256(png.read_bytes()).hexdigest(), d

    out2 = work / "out2"
    rc, o, e = run(["ekspor", *args_braket, "--format", "glb", "--keluar", str(out2), "--json"])
    assert rc == 0, (rc, o, e)
    d = satu_json(o)
    assert d["ok"] is True and d["berkas"]["format"] == "glb" and (out2 / "mesh.glb").is_file(), d

    # --json juga boleh sebelum perintah
    rc, o, e = run(["--json", "ukur", *args_braket, "--json"])
    assert rc == 0 and satu_json(o)["ok"] is True, (rc, o, e)

    # 3) kode keluar jujur: periksa gagal = 6 (bukan 0), JSON lulus:false
    rc, o, e = run(["periksa", "examples/botol.alir", "--resolusi", "64", "--json"])
    d = satu_json(o)
    assert rc == 6, (rc, d)
    assert d["ok"] is True and d["lulus"] is False and d["peringatan"], d

    # 4) galat: kode keluar benar + JSON galat
    kasus = [
        (["ukur"], 2, "E_ARGUMEN"),
        (["ukur", "examples/tidak-ada.alir", "--json"], 3, "E_DESAIN_TIDAK_ADA"),
        (["ukur", *args_braket, "--resolusi", "7", "--json"], 4, "E_RESOLUSI"),
        (["ukur", *args_braket, "--opsi-aneh", "--json"], 2, "E_OPTION"),
        (["perintah-aneh"], 2, "E_PERINTAH"),
        (["pratinjau", "examples/braket.alir", "--keluar", str(work / "kosong"), "--json"], 4, "E_MESH"),
    ]
    for args, rc_harap, kode in kasus:
        rc, o, e = run(args)
        assert rc == rc_harap, (args, rc, o, e)
        d = satu_json(o)
        assert d["ok"] is False and d["galat"]["kode"] == kode, (args, d)

    # 5) agen & mcp menerima --json
    rc, o, e = run(["agen", "status", "--proyek", ".", "--json"])
    assert rc == 0, (rc, o, e)
    assert satu_json(o)["ok"] is True

    proj = work / "proj"
    proj.mkdir()
    rc, o, e = run(["agen", "pasang", "opencode", "--proyek", str(proj), "--dry-run", "--json"])
    assert rc == 0, (rc, o, e)
    d = satu_json(o)
    assert d["ok"] is True and d["dry_run"] is True, d
    assert not (proj / "opencode.jsonc").exists() and not (proj / ".opencode").exists()

    rc, o, e = run(["agen", "status", "--proyek", str(work / "tidak-ada"), "--json"])
    assert rc == 1, (rc, o, e)
    assert satu_json(o)["galat"]["kode"] == "E_JALUR"

    ping = b'{"jsonrpc":"2.0","id":1,"method":"ping"}\n'
    rc, o, e = run(["mcp", "--proyek", ".", "--json"], input_bytes=ping, timeout=30)
    assert rc == 0, (rc, o, e)
    assert json.loads(o.splitlines()[0])["result"] == {}, o

    print("cli: --json konsisten, pratinjau CLI, kode keluar jujur, tanpa ANSI OK")
finally:
    shutil.rmtree(work, ignore_errors=True)
print("cli: SEMUA LULUS")
