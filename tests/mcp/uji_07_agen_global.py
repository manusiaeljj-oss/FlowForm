#!/usr/bin/env python3
"""F9 D — flowform agen pasang/hapus --global (konfigurasi pengguna) di HOME sandbox."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
BIN = os.path.join(ROOT, "build", "flowformd")
FLOWFORM = os.path.join(ROOT, "bin", "flowform")
base = tempfile.mkdtemp(prefix="ffmcp-agen-global-")
real_home = os.environ.get("HOME", "")
real_claude_json = os.path.join(real_home, ".claude.json") if real_home else ""
real_open_cfg = os.path.join(real_home, ".config", "opencode", "opencode.jsonc") if real_home else ""


def snap(path):
    try:
        st = os.stat(path)
        return (st.st_size, st.st_mtime_ns)
    except OSError:
        return None


real_snap = (snap(real_claude_json), snap(real_open_cfg))
try:
    proyek = os.path.join(base, "proyek")
    home = os.path.join(base, "home")
    fakebin = os.path.join(base, "bin")
    os.makedirs(proyek)
    os.makedirs(home)
    os.makedirs(fakebin)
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

    # ---- OpenCode global dengan berkas lama ----
    cfg_open = os.path.join(home, ".config", "opencode", "opencode.jsonc")
    os.makedirs(os.path.dirname(cfg_open))
    lama = '{\n  // komentar lama\n  "theme": "gelap",\n  "mcp": {"servers": {"lain": {"type": "local", "command": ["x"],},},},\n}\n'
    open(cfg_open, "w").write(lama)

    rc, d, err = run(["agen", "pasang", "opencode", "--global", "--dry-run"])
    assert rc == 0 and d["ok"] and d["dry_run"] is True and d["global"] is True and d["perubahan"] is True, (rc, d, err)
    assert open(cfg_open).read() == lama, "dry-run global menulis"
    assert not any(f.endswith(".flowform-global") for f in os.listdir(os.path.dirname(cfg_open)))

    rc, d, err = run(["agen", "pasang", "opencode", "--global"], input_text="")
    assert rc != 0 and d["galat"]["kode"] == "E_KONFIRMASI", (rc, d, err)
    assert open(cfg_open).read() == lama

    rc, d, err = run(["agen", "pasang", "opencode", "--global", "--ya"])
    assert rc == 0 and d["ok"] and d["global"] is True and d["ditulis"] is True and d["perubahan"] is True, (rc, d, err)
    assert d["konfigurasi"] == cfg_open and d["cadangan"] and os.path.isfile(d["cadangan"]), d
    assert open(d["cadangan"]).read() == lama, "cadangan tidak sama dengan berkas lama"
    assert not os.path.exists(os.path.join(proyek, ".opencode")), "global tidak boleh menulis skill proyek"
    j = json.load(open(cfg_open))
    e = j["mcp"]["servers"]["flowform"]
    assert e["type"] == "local" and e["command"] == [FLOWFORM, "mcp", "--proyek", os.path.realpath(proyek)], e
    assert j["theme"] == "gelap" and "lain" in j["mcp"]["servers"], j
    marker = cfg_open + ".flowform-global"
    assert os.path.isfile(marker), marker

    # idempoten
    isi_cfg = open(cfg_open).read()
    rc, d, err = run(["agen", "pasang", "opencode", "--global", "--ya"])
    assert rc == 0 and d["perubahan"] is False and d["ditulis"] is False and d["cadangan"] is None, (rc, d, err)
    assert open(cfg_open).read() == isi_cfg

    # dry-run hapus tidak mengubah
    rc, d, err = run(["agen", "hapus", "opencode", "--global", "--dry-run"])
    assert rc == 0 and d["dry_run"] is True and d["global"] is True and d["perubahan"] is True, (rc, d, err)
    assert open(cfg_open).read() == isi_cfg

    # hapus mengembalikan persis
    rc, d, err = run(["agen", "hapus", "opencode", "--global", "--ya"])
    assert rc == 0 and d["ok"] and d["global"] is True and d["ditulis"] is True, (rc, d, err)
    assert open(cfg_open).read() == lama, "hapus global tidak mengembalikan persis"
    assert not os.path.exists(marker), "penanda cadangan global tersisa"

    # ---- Claude global: berkas baru (tidak ada sebelumnya) ----
    cfg_claude = os.path.join(home, ".claude.json")
    assert not os.path.exists(cfg_claude)
    rc, d, err = run(["agen", "pasang", "claude", "--global", "--ya"])
    assert rc == 0 and d["ok"] and d["ditulis"] is True and d["cadangan"] is None, (rc, d, err)
    assert d["konfigurasi"] == cfg_claude, d
    j = json.load(open(cfg_claude))
    e = j["mcpServers"]["flowform"]
    assert e["type"] == "stdio" and e["command"] == FLOWFORM and e["args"] == ["mcp", "--proyek", os.path.realpath(proyek)], e
    assert os.path.isfile(cfg_claude + ".flowform-global")
    rc, d, err = run(["agen", "hapus", "claude", "--global", "--ya"])
    assert rc == 0 and d["ok"] and d["ditulis"] is True, (rc, d, err)
    assert not os.path.exists(cfg_claude), "berkas global baru tidak dihapus saat hapus"
    assert not os.path.exists(cfg_claude + ".flowform-global")

    # ---- Claude global: berkas lama lain isinya, harus dipulihkan persis ----
    lama_c = '{"mcpServers":{"lain":{"command":"x"}},"foo":1}\n'
    open(cfg_claude, "w").write(lama_c)
    rc, d, err = run(["agen", "pasang", "claude", "--global", "--ya"])
    assert rc == 0 and d["ditulis"] is True and d["cadangan"] and open(d["cadangan"]).read() == lama_c, (rc, d, err)
    rc, d, err = run(["agen", "hapus", "claude", "--global", "--ya"])
    assert rc == 0 and d["ok"] and open(cfg_claude).read() == lama_c, (rc, d, err)
    assert not os.path.exists(cfg_claude + ".flowform-global")

    # HOME asli tidak tersentuh
    assert (snap(real_claude_json), snap(real_open_cfg)) == real_snap, "HOME asli berubah saat uji"
    print("mcp-uji F9 D: agen pasang/hapus --global (konfirmasi, cadangan, pulih persis, sandbox HOME) OK")
finally:
    shutil.rmtree(base, ignore_errors=True)
