#!/usr/bin/env python3
"""Benchmark Fase 1: menulis docs/BENCH.md dengan perintah, mesin, waktu, memori."""
import datetime
import http.client
import json
import os
import platform
import re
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


def ambil_token(base, timeout=30):
    u = base.split("://", 1)[1]
    hostport, _, _ = u.partition("/")
    host, _, port = hostport.partition(":")
    conn = http.client.HTTPConnection(host, int(port or 80), timeout=timeout)
    conn.request("GET", "/")
    r = conn.getresponse()
    html = r.read()
    conn.close()
    m = re.search(rb'<meta name="flowform-token" content="([0-9a-f]{64})">', html)
    if r.status != 200 or not m:
        raise RuntimeError(f"gagal mengambil token sesi dari index.html (HTTP {r.status})")
    return m.group(1).decode()


def api_post(base, path, body, token, timeout=300):
    u = base.split("://", 1)[1]
    hostport, _, _ = u.partition("/")
    host, _, port = hostport.partition(":")
    conn = http.client.HTTPConnection(host, int(port or 80), timeout=timeout)
    data = json.dumps(body).encode()
    conn.request("POST", path, body=data, headers={
        "Content-Type": "application/json",
        "X-Flowform-Token": token,
    })
    r = conn.getresponse()
    raw = r.read()
    conn.close()
    if r.status != 200:
        raise RuntimeError(f"API {path} HTTP {r.status}: {raw[:200]!r}")
    return json.loads(raw)


def ui_bench(env):
    """Ukur lewat cangkang HTTP: bangun botol 64 (cache hangat) & rebuild setelah ubah @param."""
    srv = subprocess.Popen(
        [str(ROOT / "build" / "flowformd"), "--root", str(ROOT), "--port", "0"],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
    )
    try:
        line = srv.stdout.readline().strip()
        if not line.startswith("FLOWFORM_URL="):
            raise RuntimeError("flowformd tidak mencetak FLOWFORM_URL")
        base = line.split("=", 1)[1].strip().rstrip("/")
        token = ambil_token(base)
        # 1) bangun botol 64 lewat API (biner sudah di-cache oleh pemanasan di atas)
        t0 = time.monotonic()
        r1 = api_post(base, "/api/bangun", {"desain": "examples/botol.alir", "resolusi": 64}, token)
        if not r1.get("ok"):
            raise RuntimeError("api bangun botol gagal")
        warm = time.monotonic() - t0
        # 2) salinan botol untuk diubah parameternya (cache miss: kompilasi + bangun)
        bdir = ROOT / ".flowform" / "bench-ui"
        bdir.mkdir(parents=True, exist_ok=True)
        src = (ROOT / "examples" / "botol.alir").read_text(encoding="utf-8")
        src = src.replace('impor "../lib/ff_alir.alir";', 'impor "../../lib/ff_alir.alir";', 1)
        (bdir / "botol.alir").write_text(src, encoding="utf-8")
        rel = ".flowform/bench-ui/botol.alir"
        p = api_post(base, "/api/param", {"desain": rel, "nama": "tinggi_badan", "nilai": 126}, token)
        if not p.get("ok"):
            raise RuntimeError("api param gagal")
        t0 = time.monotonic()
        r2 = api_post(base, "/api/bangun", {"desain": rel, "resolusi": 64}, token)
        if not r2.get("ok"):
            raise RuntimeError("api bangun ulang gagal")
        rebuild = time.monotonic() - t0
        return warm, rebuild, r2["metrik"]["volume_mm3"]
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()
        shutil.rmtree(ROOT / ".flowform" / "bench-ui", ignore_errors=True)


def partikel_bench():
    """Ukur inti simulasi partikel web/sim-inti.js (kode yang sama dengan peramban)."""
    node = shutil.which("node")
    if not node:
        return None
    p = subprocess.run(
        [node, str(ROOT / "scripts" / "bench-partikel.mjs"), "--json", "--steps", "120"],
        cwd=ROOT, env=dict(os.environ), capture_output=True, text=True, timeout=300,
    )
    if p.returncode != 0:
        raise RuntimeError(f"bench-partikel gagal: {p.stderr[:500]}")
    return json.loads(p.stdout.strip().splitlines()[-1])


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

    ui_rows = None
    if (ROOT / "build" / "flowformd").is_file():
        ui_rows = ui_bench(env)
    partikel_rows = partikel_bench()

    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    lines = []
    lines.append("# BENCH — benchmark inti, UI web (Fase 2), dan simulasi partikel (Fase 6)")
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
    node_ver = first_line([os.environ.get("NODE", "node"), "--version"])
    if node_ver:
        lines.append(f"- Node: `{node_ver}`")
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
    lines.append("node scripts/bench-partikel.mjs --steps 120")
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
    lines.append("  UI menampilkan indikator sibuk selama kompilasi/bangun ulang; lihat ADR 0001/0006.")
    lines.append("")
    if ui_rows is not None:
        warm, rebuild, vol_rebuild = ui_rows
        lines.append("## UI Fase 2 lewat cangkang HTTP (`/api/bangun`)")
        lines.append("")
        lines.append("| Skenario | Waktu (dtk) | Keterangan |")
        lines.append("|---|---:|---|")
        lines.append(f"| Bangun botol 64^3 lewat `/api/bangun` (biner hangat di cache) | {warm:.3f} | hanya mesh + metrik + tulis STL; tanpa kompilasi |")
        lines.append(f"| Ubah `@param tinggi_badan` lalu bangun ulang botol 64^3 | {rebuild:.3f} | termasuk kompilasi ulang desain (cache miss), tulis atomik @param, mesh, metrik; volume {vol_rebuild:.1f} mm3 |")
        lines.append("")
        lines.append("Ambang mode cepat UI: bila rebuild terakhir > 2 dtk, saat slider diseret UI memakai")
        lines.append("resolusi 24^3 dan menampilkan indikator; melepas slider membangun resolusi penuh.")
        lines.append("Di mesin pengembangan kompilasi ulang desain mendominasi (belasan detik); di CI")
        lines.append("lebih cepat. Waktu aktual tiap run browser juga dicatat di artefak `ui-artefak`")
        lines.append("(`hasil-ui.json`).")
        lines.append("")
    if partikel_rows is not None:
        mb = partikel_rows["mesh"]
        lines.append("## Simulasi partikel UI (`web/sim-inti.js`, kode yang sama dengan peramban)")
        lines.append("")
        lines.append(
            f"Mesh `{mb['berkas']}` resolusi {mb['resolusi']}^3: {mb['segitiga']} segitiga, "
            f"{mb['titik']} titik, {mb['sel_grid']} sel grid spatial hash "
            f"(bangun grid {mb['waktu_bangun_grid_ms']:.2f} ms, radius partikel {partikel_rows['radius_mm']:.3f} mm)."
        )
        lines.append("")
        lines.append("| Jumlah partikel | ms/langkah | Langkah/dtk | Pembaruan partikel/dtk | Tumbukan/langkah |")
        lines.append("|---:|---:|---:|---:|---:|")
        for h in partikel_rows["hasil"]:
            lines.append(
                f"| {h['partikel']} | {h['ms_per_langkah']:.3f} | {h['langkah_per_detik']:.1f} | "
                f"{h['pembaruan_partikel_per_detik']:.0f} | {h['tumbukan_per_langkah']:.2f} |"
            )
        lines.append("")
        lines.append("Catatan: benchmark CPU Node (`scripts/bench-partikel.mjs`) memanggil `langkahPartikel` dan")
        lines.append("`buatTumbukan` dari `web/sim-inti.js` — modul yang sama yang diimpor `web/app.js` — tanpa render")
        lines.append("WebGL. Angka ini mengukur fisika + tumbukan spatial hash, bukan FPS GPU/peramban. Seed acak")
        lines.append("deterministik (tetap) agar hasil dapat dibandingkan antar run/mesin.")
        lines.append("")
    try:
        tok = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "ukur-token-agen.py"), "--markdown"],
            cwd=str(ROOT), env=env, capture_output=True, text=True, timeout=600, check=True,
        )
        lines.extend(tok.stdout.strip().splitlines())
        lines.append("")
    except Exception as e:
        lines.append(f"_Pengukuran biaya konteks agen dilewati: {e}_")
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
