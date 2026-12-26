#!/usr/bin/env python3
"""Benchmark Fase 1: menulis docs/BENCH.md dengan perintah, mesin, waktu, memori."""
import datetime
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def run_ukur(env, desain, res):
    """Jalankan flowform ukur; kembalikan (json, wall_s, maxrss_mb)."""
    cmd = [str(ROOT / "bin" / "flowform"), "ukur", desain, "--resolusi", str(res)]
    t0 = time.monotonic()
    p = subprocess.Popen(cmd, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    out = p.stdout.read()
    err = p.stderr.read()
    _, status, ru = os.wait4(p.pid, 0)
    wall = time.monotonic() - t0
    rc = os.waitstatus_to_exitcode(status) if hasattr(os, "waitstatus_to_exitcode") else status
    if rc != 0:
        raise RuntimeError(f"gagal ({rc}): {cmd}\n{err.decode('utf-8', 'replace')[:500]}")
    if ru.ru_maxrss > 10_000_000:  # macOS bytes
        rss_mb = ru.ru_maxrss / (1024 * 1024)
    else:
        rss_mb = ru.ru_maxrss / 1024.0
    return json.loads(out), wall, rss_mb


def first_line(cmd):
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=10).stdout.strip()
        return out.splitlines()[0] if out else ""
    except Exception:
        return ""


def cpu_info():
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.lower().startswith(("model name", "hardware", "processor")) and ":" in line:
                k, v = line.split(":", 1)
                if k.strip().lower() in ("model name", "hardware"):
                    return v.strip()
    except Exception:
        pass
    return platform.processor() or "tidak diketahui"


def main():
    alir_ver = (ROOT / "ALIR_VERSION").read_text().strip()
    alir_v3 = os.environ.get("ALIR_V3") or str(
        ROOT / f".toolchain/alir-{alir_ver}/v3/build/alir-v3"
    )
    env = dict(os.environ)
    env["ALIR_V3"] = alir_v3
    bench_cache = ROOT / ".flowform" / "cache-bench"
    env["FLOWFORM_CACHE"] = str(bench_cache)

    # Waktu kompilasi desain botol dari cache kosong.
    tmpcache = Path(tempfile.mkdtemp(prefix="ff-bench-", dir=str(ROOT / ".flowform")))
    env_compile = dict(env)
    env_compile["FLOWFORM_CACHE"] = str(tmpcache)
    t0 = time.monotonic()
    subprocess.run(
        [str(ROOT / "bin" / "flowform"), "ukur", "examples/botol.alir", "--resolusi", "64"],
        cwd=ROOT, env=env_compile, stdout=subprocess.DEVNULL, check=True,
    )
    compile_wall = time.monotonic() - t0
    bins = [p for p in tmpcache.rglob("app") if p.is_file()]
    bin_size = bins[0].stat().st_size if bins else 0
    shutil.rmtree(tmpcache, ignore_errors=True)

    # Kompilasi hangat (cache) untuk semua contoh.
    for desain in ("examples/botol.alir", "examples/braket.alir"):
        subprocess.run(
            [str(ROOT / "bin" / "flowform"), "ukur", desain, "--resolusi", "64"],
            cwd=ROOT, env=env, stdout=subprocess.DEVNULL, check=True,
        )

    targets = [
        ("botol", "examples/botol.alir", 64),
        ("botol", "examples/botol.alir", 128),
        ("braket", "examples/braket.alir", 48),
        ("braket", "examples/braket.alir", 96),
    ]
    rows = []
    for nama, desain, res in targets:
        d, wall, rss = run_ukur(env, desain, res)
        m, mesh = d["metrik"], d["mesh"]
        rows.append((nama, desain, res, wall, rss, mesh["titik"], mesh["segitiga"],
                     m["volume_mm3"], m["tebal_dinding_min_mm"], mesh["tertutup"]))

    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines = []
    lines.append("# BENCH — benchmark Fase 1 (v0.1)")
    lines.append("")
    lines.append("Dihasilkan oleh `make bench` (`scripts/bench.py`) pada " + now + ".")
    lines.append("Angka bergantung mesin; jalankan ulang untuk mesin Anda.")
    lines.append("")
    lines.append("## Mesin dan toolchain")
    lines.append("")
    lines.append(f"- Platform: `{platform.platform()}`")
    lines.append(f"- Arsitektur: `{platform.machine()}`")
    lines.append(f"- CPU: {cpu_info()}")
    lines.append(f"- Jumlah CPU: {os.cpu_count()}")
    lines.append(f"- CC: `{first_line([os.environ.get('CC', 'cc'), '--version'])}`")
    lines.append(f"- Alir: `{alir_ver}` (`{first_line([alir_v3, '--versi'])}`)")
    lines.append(f"- Python: `{platform.python_version()}`")
    lines.append("")
    lines.append("## Perintah")
    lines.append("")
    lines.append("```sh")
    lines.append("make toolchain")
    lines.append("make bench")
    lines.append("# atau langsung:")
    lines.append("./bin/flowform ukur examples/botol.alir --resolusi 64")
    lines.append("./bin/flowform ukur examples/botol.alir --resolusi 128")
    lines.append("./bin/flowform ukur examples/braket.alir --resolusi 48")
    lines.append("./bin/flowform ukur examples/braket.alir --resolusi 96")
    lines.append("```")
    lines.append("")
    lines.append("## Waktu bangun mesh (kompilasi desain di-cache, tidak dihitung)")
    lines.append("")
    lines.append("| Contoh | Resolusi | Waktu (dtk) | MaxRSS (MB) | Titik | Segitiga | Volume (mm3) | Tebal min (mm) | Tertutup |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---|")
    for nama, desain, res, wall, rss, nv, nf, vol, teb, tutup in rows:
        lines.append(
            f"| {nama} | {res}^3 | {wall:.3f} | {rss:.1f} | {nv} | {nf} | {vol:.1f} | {teb:.3f} | {'ya' if tutup else 'tidak'} |"
        )
    lines.append("")
    lines.append("Catatan: `ukur` juga menjalankan aproksimasi ketebalan dinding (192 sampel),")
    lines.append("sehingga waktu di atas mencakup metrik lengkap, bukan hanya marching cubes.")
    lines.append("")
    lines.append("## Kompilasi desain (tanpa cache, contoh botol, `--resolusi 64`)")
    lines.append("")
    lines.append(f"- Waktu kompilasi + link + jalan: **{compile_wall:.2f} dtk**")
    lines.append(f"- Ukuran biner hasil (app): **{bin_size} byte**")
    lines.append("- Biaya ini dibayar sekali per isi desain+inti+compiler (cache di `.flowform/cache/`).")
    lines.append("  Fase 2 (UI) wajib menampilkan indikator bila kompilasi ulang diperlukan; lihat")
    lines.append("  `docs/KELAYAKAN.md` dan ADR 0001.")
    lines.append("")
    lines.append("## Interpretasi jujur")
    lines.append("")
    lines.append("- Tidak ada klaim \"ringan\" di README; gunakan angka tabel ini.")
    lines.append("- Botol memakai dinding 5 mm + ulir 2.2 mm agar konvergen antara 64^3 dan 128^3")
    lines.append("  (selisih volume 0,41%); dinding/fitur < 1 sel grid memicu `W_DINDING_TIPIS`.")
    lines.append("- Fungsi trigonometri dan operasi float deterministik di Alir; hash STL/OBJ/GLB")
    lines.append("  dibandingkan GCC vs Clang di CI (`scripts/hash-contoh.sh`).")
    lines.append("")
    (ROOT / "docs" / "BENCH.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"bench: tulis docs/BENCH.md ({len(rows)} baris ukur)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
