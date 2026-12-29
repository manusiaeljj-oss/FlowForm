#!/usr/bin/env python3
"""Fase 10 B6 — validasi skill inti: frontmatter, <=120 baris, tool sync, blok # uji, katalog."""
import concurrent.futures
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN = str(ROOT / "bin" / "flowform")
SERVER = str(ROOT / "build" / "flowformd")
SKILLS = sorted(d for d in (ROOT / "skills" / "core").iterdir() if d.is_dir())
RECIPES = {
    "wadah_silinder", "wadah_kotak_tutup", "dudukan_ponsel", "kait_dinding",
    "pegangan_ergonomis", "penjepit_kabel", "pot_tanaman",
}


def frontmatter(text, path):
    assert text.startswith("---\n"), f"{path}: frontmatter tidak diawali ---"
    end = text.find("\n---\n", 4)
    assert end > 0, f"{path}: frontmatter tidak ditutup"
    fm = text[4:end]
    fields = {}
    for ln in fm.splitlines():
        if ":" in ln:
            k, v = ln.split(":", 1)
            fields[k.strip()] = v.strip()
    assert re.fullmatch(r"[a-z0-9-]+", fields.get("name", "")), (path, fields)
    assert fields["name"] == path.parent.name, (path, fields["name"], path.parent.name)
    assert len(fields.get("description", "")) >= 20, (path, fields.get("description"))
    return fields


def ambil_tools():
    p = subprocess.Popen([SERVER, "mcp", "--proyek", str(ROOT)], cwd=str(ROOT),
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        def kirim(o):
            p.stdin.write((json.dumps(o, separators=(",", ":")) + "\n").encode())
            p.stdin.flush()

        def baca():
            raw = p.stdout.readline()
            assert raw, p.stderr.read().decode("utf-8", "replace")[:300]
            return raw.rstrip(b"\n").decode("utf-8")

        kirim({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "skill-uji", "version": "1"}}})
        baca()
        kirim({"jsonrpc": "2.0", "method": "notifications/initialized"})
        kirim({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        return [t["name"] for t in json.loads(baca())["result"]["tools"]]
    finally:
        try:
            p.stdin.close()
        except Exception:
            pass
        try:
            p.wait(timeout=10)
        except Exception:
            p.kill()
            p.wait()


def cek_frontmatter():
    for d in SKILLS:
        f = d / "SKILL.md"
        assert f.is_file(), f
        teks = f.read_text(encoding="utf-8")
        frontmatter(teks, f)
        n = len(teks.splitlines())
        assert n <= 120, f"{f}: {n} baris > 120"
        if d.name == "agen-mcp":
            for ref in (d / "references").glob("*.md"):
                assert ref.is_file()
    print(f"skills: {len(SKILLS)} SKILL.md frontmatter valid, semuanya <= 120 baris")


def cek_tool_sync():
    tools = ambil_tools()
    skill = (ROOT / "skills/core/agen-mcp/SKILL.md").read_text(encoding="utf-8")
    tools_md = (ROOT / "skills/core/agen-mcp/references/tools.md").read_text(encoding="utf-8")
    for t in tools:
        assert t in skill, f"tool {t} tidak disebut di agen-mcp/SKILL.md"
        assert t in tools_md, f"tool {t} tidak disebut di references/tools.md"
    baris = []
    for ln in tools_md.splitlines():
        m = re.match(r"^\|\s*`([a-z0-9_]+)`\s*\|", ln)
        if m:
            baris.append(m.group(1))
    assert set(baris) == set(tools) and len(baris) == len(tools), (baris, tools)
    print(f"skills: daftar tool agen-mcp == tools/list ({len(tools)} perangkat)")


def kumpulkan_blok():
    blok = []
    for md in sorted((ROOT / "skills" / "core").rglob("*.md")):
        teks = md.read_text(encoding="utf-8")
        for m in re.finditer(r"```alir\n(.*?)```", teks, re.S):
            isi = m.group(1)
            if isi.lstrip().startswith("# uji"):
                blok.append((md.relative_to(ROOT), isi, teks[:m.start()].count("\n") + 1))
    return blok


def cek_satu_blok(item):
    idx, (md, isi, baris) = item
    tmp = ROOT / ".flowform" / "skill-uji" / f"kasus_{idx:03d}"
    tmp.mkdir(parents=True, exist_ok=True)
    desain = tmp / "desain.alir"
    rel_lib = os.path.relpath(ROOT / "lib" / "ff_alir.alir", tmp).replace(os.sep, "/")
    isi2 = re.sub(r'impor\s+"[^"]+";', f'impor "{rel_lib}";', isi, count=1)
    if isi2 == isi and 'impor "' not in isi:
        isi2 = f'impor "{rel_lib}";\n' + isi
    desain.write_text(isi2, encoding="utf-8")
    env = os.environ.copy()
    env.setdefault("FLOWFORM_CACHE", str(ROOT / ".flowform" / "cache-test"))
    p = subprocess.run([BIN, "periksa", str(desain), "--resolusi", "48", "--json"],
                       cwd=str(ROOT), env=env, capture_output=True, text=True, timeout=300)
    try:
        d = json.loads(p.stdout.strip().splitlines()[-1])
    except Exception:
        d = {"stdout": p.stdout[-300:], "stderr": p.stderr[-300:]}
    assert p.returncode == 0 and d.get("ok") is True and d.get("lulus") is True and d.get("peringatan") == [], \
        (str(md), baris, p.returncode, d, p.stderr[-200:])
    return str(md), baris, d["metrik"]["volume_mm3"]


def cek_blok_uji():
    blok = kumpulkan_blok()
    assert len(blok) >= 18, f"hanya {len(blok)} blok # uji ditemukan"
    (ROOT / ".flowform" / "skill-uji").mkdir(parents=True, exist_ok=True)
    gagal = []
    pekerja = list(enumerate(blok))
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(4, max(2, os.cpu_count() or 2))) as ex:
        futs = {ex.submit(cek_satu_blok, it): it for it in pekerja}
        for fut in concurrent.futures.as_completed(futs):
            md, _isi, baris = futs[fut][1]
            try:
                fut.result()
            except Exception as e:
                gagal.append(e)
                print(f"skills: blok # uji GAGAL {md}:{baris}: {e}")
    if gagal:
        raise AssertionError(f"{len(gagal)} blok # uji gagal")
    print(f"skills: {len(blok)} blok # uji dibangun dan lulus periksa (resolusi 48)")


def cek_katalog():
    kat = (ROOT / "skills/core/merancang-barang/references/katalog.md").read_text(encoding="utf-8")
    rows = [ln for ln in kat.splitlines() if re.match(r"^\|\s*\d+\s*\|", ln)]
    assert 15 <= len(rows) <= 20, f"katalog {len(rows)} baris (butuh 15..20)"
    dirujuk = set(re.findall(r"lib/unsur/([a-z0-9_]+)\.alir", kat))
    assert dirujuk == RECIPES, (dirujuk, RECIPES)
    for nama in RECIPES:
        f = ROOT / "lib" / "unsur" / f"{nama}.alir"
        assert f.is_file(), f
        assert "@SUMBER-DATA" in f.read_text(encoding="utf-8"), f
    print(f"skills: katalog {len(rows)} pasangan -> {len(dirujuk)} resep lib/unsur terverifikasi")


if __name__ == "__main__":
    if not Path(SERVER).is_file():
        raise SystemExit("skill-uji: build/flowformd belum ada; jalankan make shell")
    cek_frontmatter()
    cek_tool_sync()
    cek_katalog()
    cek_blok_uji()
    print("skill-uji: SEMUA LULUS")
