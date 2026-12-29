#!/usr/bin/env python3
"""Fase 10 A2 — uji semua resep bentuk di lib/unsur + pagar pengaman parameter."""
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
RESEP = [
    "wadah_silinder", "wadah_kotak_tutup", "dudukan_ponsel", "kait_dinding",
    "pegangan_ergonomis", "penjepit_kabel", "pot_tanaman",
]


def jalankan_periksa(desain, res=48):
    env = os.environ.copy()
    env.setdefault("FLOWFORM_CACHE", str(ROOT / ".flowform" / "cache-test"))
    p = subprocess.run([BIN, "periksa", str(desain), "--resolusi", str(res), "--json"],
                       cwd=str(ROOT), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=300)
    out = p.stdout.decode("utf-8", "replace").strip().splitlines()
    d = json.loads(out[-1]) if out else None
    return p.returncode, d, p.stderr.decode("utf-8", "replace")


def cek_anotasi(path):
    teks = path.read_text(encoding="utf-8")
    baris = teks.splitlines()
    params = []
    for i, ln in enumerate(baris):
        if ln.startswith("# @param "):
            bagian = ln.split()
            nama = bagian[2]
            assert "min=" in ln and "maks=" in ln, (path.name, ln)
            j = i + 1
            while j < len(baris) and baris[j].startswith("#"):
                j += 1
            assert j < len(baris) and baris[j].startswith(f"state {nama}:"), (path.name, nama, baris[j] if j < len(baris) else "")
            params.append(nama)
    assert len(params) >= 3, (path.name, params)
    return params


def cek_satu(nama):
    path = ROOT / "lib" / "unsur" / f"{nama}.alir"
    assert path.is_file(), path
    cek_anotasi(path)
    rc, d, err = jalankan_periksa(path, 48)
    assert rc == 0 and d and d.get("ok") is True and d.get("lulus") is True, (nama, rc, d, err[:300])
    assert d["peringatan"] == [], (nama, d["peringatan"])
    assert d["metrik"]["tebal_dinding_min_mm"] > 0.0, (nama, d["metrik"])
    return nama, d["metrik"]["volume_mm3"], d["metrik"]["tebal_dinding_min_mm"]


def cek_pagar():
    """Nilai ekstrem (dinding 0.2 mm, radius 200, tinggi 500) harus dijepit resep."""
    src = (ROOT / "lib" / "unsur" / "wadah_silinder.alir").read_text(encoding="utf-8")
    src = src.replace('impor "../ff_alir.alir";', 'impor "../../lib/ff_alir.alir";', 1)
    src = src.replace("state radius: float = 32.0;", "state radius: float = 200.0;")
    src = src.replace("state tinggi: float = 60.0;", "state tinggi: float = 500.0;")
    src = src.replace("state tebal_dinding: float = 4.5;", "state tebal_dinding: float = 0.2;")
    tmpd = Path(tempfile.mkdtemp(prefix="resep-pagar-", dir=str(ROOT / ".flowform")))
    try:
        f = tmpd / "pagar.alir"
        f.write_text(src, encoding="utf-8")
        rc, d, err = jalankan_periksa(f, 48)
        assert rc == 0 and d and d.get("ok") is True and d.get("lulus") is True, (rc, d, err[:300])
        bb = d["metrik"]["kotak_pembatas_mm"]
        tinggi = bb["maks"]["z"] - bb["min"]["z"]
        lebar = bb["maks"]["x"] - bb["min"]["x"]
        assert 80.0 <= tinggi <= 90.0, bb
        assert 80.0 <= lebar <= 90.0, bb
        assert d["metrik"]["tebal_dinding_min_mm"] >= 3.2, d["metrik"]
        return "pagar", d["metrik"]["volume_mm3"], d["metrik"]["tebal_dinding_min_mm"]
    finally:
        shutil.rmtree(tmpd, ignore_errors=True)


if __name__ == "__main__":
    (ROOT / ".flowform").mkdir(exist_ok=True)
    pekerja = [("resep:" + n, n) for n in RESEP] + [("pagar", None)]
    gagal = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
        futs = {ex.submit((lambda: cek_pagar()) if n is None else (lambda nn=n: cek_satu(nn))): label for label, n in pekerja}
        for fut in concurrent.futures.as_completed(futs):
            label = futs[fut]
            try:
                nama, vol, tebal = fut.result()
                print(f"resep: {label} OK volume={vol:.1f} tebal={tebal:.2f} mm")
            except Exception as e:
                gagal.append((label, e))
                print(f"resep: {label} GAGAL: {e}")
    if gagal:
        sys.exit(1)
    print("resep: SEMUA LULUS")
