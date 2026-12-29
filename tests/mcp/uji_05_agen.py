#!/usr/bin/env python3
"""F3.5 — flowform agen status|pasang|hapus (OpenCode & Claude Code)."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
BIN = os.path.join(ROOT, "build", "flowformd")
FLOWFORM = os.path.join(ROOT, "bin", "flowform")
base = tempfile.mkdtemp(prefix="ffmcp-agen-")
try:
    proyek = os.path.join(base, "proyek")
    home = os.path.join(base, "home")
    fakebin = os.path.join(base, "bin")
    os.makedirs(proyek)
    os.makedirs(os.path.join(home, ".config", "opencode"))
    os.makedirs(os.path.join(home, ".claude"))
    os.makedirs(fakebin)
    # stub opencode & claude
    for nama, versi in [("opencode", "opencode v9.9.9-uji"), ("claude", "claude 1.2.3-uji")]:
        p = os.path.join(fakebin, nama)
        open(p, "w").write("#!/bin/sh\necho '%s'\n" % versi)
        os.chmod(p, 0o755)
    env = os.environ.copy()
    env["HOME"] = home
    env.pop("XDG_CONFIG_HOME", None)
    env.pop("CLAUDE_CONFIG_DIR", None)
    env["PATH"] = fakebin + os.pathsep + env.get("PATH", "")

    def run(args, input_text=None):
        p = subprocess.run([BIN] + args, input=input_text, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, env=env, cwd=proyek, timeout=30)
        out = p.stdout.decode().strip().splitlines()
        data = json.loads(out[-1]) if out else None
        return p.returncode, data, p.stderr.decode()

    # status awal
    rc, d, err = run(["agen", "status", "--proyek", proyek])
    assert rc == 0 and d["ok"] is True, (rc, d, err)
    assert d["opencode"]["ada"] is True and "9.9.9" in d["opencode"]["versi"], d
    assert d["opencode"]["direktori_konfigurasi"] is True
    assert d["claude"]["ada"] is True and "1.2.3" in d["claude"]["versi"], d
    assert d["claude"]["direktori_konfigurasi"] is True
    assert d["skill"]["terpasang"] is False and d["mcp"]["terdaftar"] is False, d

    # pasang opencode: dry-run
    rc, d, err = run(["agen", "pasang", "opencode", "--proyek", proyek, "--dry-run"])
    assert rc == 0 and d["ok"] and d["dry_run"] is True and d["perubahan"] is True, (rc, d, err)
    assert not os.path.exists(os.path.join(proyek, "opencode.jsonc")), "dry-run menulis konfigurasi"
    assert not os.path.exists(os.path.join(proyek, ".opencode")), "dry-run menulis skill"
    # tanpa --ya non-interaktif -> E_KONFIRMASI
    rc, d, err = run(["agen", "pasang", "opencode", "--proyek", proyek], input_text="")
    assert rc != 0 and d["galat"]["kode"] == "E_KONFIRMASI", (rc, d, err)
    assert not os.path.exists(os.path.join(proyek, "opencode.jsonc"))
    # dengan --ya
    rc, d, err = run(["agen", "pasang", "opencode", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["ok"] and d["ditulis"] is True and d["perubahan"] is True and d["cadangan"] is None, (rc, d, err)
    cfg = os.path.join(proyek, "opencode.jsonc")
    j = json.load(open(cfg))
    e = j["mcp"]["servers"]["flowform"]
    assert e["type"] == "local" and e["command"] == [FLOWFORM, "mcp", "--proyek", os.path.realpath(proyek)], e
    for s in ("agen-mcp", "desain-cetak", "geometri-sdf", "material", "merancang-barang"):
        assert os.path.isfile(os.path.join(proyek, ".opencode", "skills", s, "SKILL.md")), s
    rc, d, _ = run(["agen", "status", "--proyek", proyek])
    assert d["opencode"]["skill_terpasang"] is True and d["opencode"]["mcp_terdaftar"] is True, d
    assert d["skill"]["terpasang"] is True and d["mcp"]["terdaftar"] is True, d
    assert d["claude"]["mcp_terdaftar"] is False

    # idempoten
    isi_cfg = open(cfg).read()
    rc, d, err = run(["agen", "pasang", "opencode", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["ok"] and d["perubahan"] is False and d["ditulis"] is False and d["cadangan"] is None, (rc, d, err)
    assert open(cfg).read() == isi_cfg
    baks = [f for f in os.listdir(proyek) if f.startswith("opencode.jsonc.bak.")]
    assert baks == [], baks

    # konfigurasi JSONC lama dengan komentar, trailing comma, entri lain -> dicadangkan & dipertahankan
    open(cfg, "w").write('{\n  // komentar lama\n  "theme": "gelap",\n  "mcp": {"servers": {"lain": {"type": "local", "command": ["x"],},},},\n}\n')
    lama_cfg = open(cfg).read()
    rc, d, err = run(["agen", "pasang", "opencode", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["ditulis"] is True and d["cadangan"] and os.path.isfile(d["cadangan"]), (rc, d, err)
    assert open(d["cadangan"]).read() == lama_cfg
    j = json.load(open(cfg))
    assert j["theme"] == "gelap" and "lain" in j["mcp"]["servers"] and "flowform" in j["mcp"]["servers"], j
    assert d["cadangan"].endswith(".bak." + os.path.basename(d["cadangan"]).split(".bak.")[1])

    # pasang claude (dengan .mcp.json lama berisi server lain)
    open(os.path.join(proyek, ".mcp.json"), "w").write(json.dumps({"mcpServers": {"lain": {"command": "x"}}}))
    rc, d, err = run(["agen", "pasang", "claude", "--proyek", proyek, "--dry-run"])
    assert rc == 0 and d["dry_run"] and d["perubahan"] is True, (rc, d, err)
    rc, d, err = run(["agen", "pasang", "claude", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["ok"] and d["ditulis"] is True and d["cadangan"] and os.path.isfile(d["cadangan"]), (rc, d, err)
    j = json.load(open(os.path.join(proyek, ".mcp.json")))
    e = j["mcpServers"]["flowform"]
    assert e["type"] == "stdio" and e["command"] == FLOWFORM and e["args"] == ["mcp", "--proyek", os.path.realpath(proyek)], e
    assert "lain" in j["mcpServers"]
    for s in ("agen-mcp", "desain-cetak", "geometri-sdf", "material", "merancang-barang"):
        assert os.path.isfile(os.path.join(proyek, ".claude", "skills", s, "SKILL.md")), s
    rc, d, err = run(["agen", "pasang", "claude", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["perubahan"] is False and d["ditulis"] is False, (rc, d, err)
    rc, d, _ = run(["agen", "status", "--proyek", proyek])
    assert d["claude"]["skill_terpasang"] and d["claude"]["mcp_terdaftar"] and d["opencode"]["mcp_terdaftar"], d

    # hapus opencode -> hanya entri flowform & skill opencode hilang, claude tetap
    rc, d, err = run(["agen", "hapus", "opencode", "--proyek", proyek])
    assert rc == 0 and d["ok"] and d["perubahan"] is True and d["ditulis"] is True and d["cadangan"], (rc, d, err)
    j = json.load(open(cfg))
    assert "flowform" not in j["mcp"]["servers"] and "lain" in j["mcp"]["servers"], j
    assert not os.path.exists(os.path.join(proyek, ".opencode", "skills", "desain-cetak"))
    jc = json.load(open(os.path.join(proyek, ".mcp.json")))
    assert "flowform" in jc["mcpServers"], "hapus opencode menyentuh konfigurasi claude!"
    rc, d, _ = run(["agen", "status", "--proyek", proyek])
    assert d["opencode"]["mcp_terdaftar"] is False and d["opencode"]["skill_terpasang"] is False, d
    assert d["claude"]["mcp_terdaftar"] is True and d["claude"]["skill_terpasang"] is True, d
    rc, d, err = run(["agen", "hapus", "opencode", "--proyek", proyek])
    assert rc == 0 and d["perubahan"] is False and d["ditulis"] is False, (rc, d, err)

    # hapus claude
    rc, d, err = run(["agen", "hapus", "claude", "--proyek", proyek])
    assert rc == 0 and d["ok"] and d["perubahan"] is True and d["ditulis"] is True, (rc, d, err)
    jc = json.load(open(os.path.join(proyek, ".mcp.json")))
    assert "flowform" not in jc["mcpServers"] and "lain" in jc["mcpServers"], jc
    assert not os.path.exists(os.path.join(proyek, ".claude", "skills", "desain-cetak"))
    rc, d, _ = run(["agen", "status", "--proyek", proyek])
    assert d["claude"]["mcp_terdaftar"] is False and d["claude"]["skill_terpasang"] is False, d
    # dry-run hapus tidak mengubah
    rc, d, _ = run(["agen", "pasang", "claude", "--proyek", proyek, "--ya"])
    assert rc == 0 and d["ditulis"] is True
    before = open(os.path.join(proyek, ".mcp.json")).read()
    rc, d, _ = run(["agen", "hapus", "claude", "--proyek", proyek, "--dry-run"])
    assert rc == 0 and d["dry_run"] is True and d["perubahan"] is True, d
    assert open(os.path.join(proyek, ".mcp.json")).read() == before
    assert os.path.exists(os.path.join(proyek, ".claude", "skills", "desain-cetak"))
    # agen tidak dikenal
    rc, d, _ = run(["agen", "pasang", "cursor", "--proyek", proyek, "--ya"])
    assert rc != 0 and d["galat"]["kode"] == "E_ARGUMEN", d
finally:
    shutil.rmtree(base, ignore_errors=True)

print("mcp-uji F3.5: agen status/pasang/hapus (OpenCode + Claude Code) OK")
