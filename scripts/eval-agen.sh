#!/bin/sh
# scripts/eval-agen.sh — evaluasi manual 10 tugas baku dengan agen nyata (OpenCode).
# BUKAN gerbang CI. Jalankan manual setelah `make toolchain shell`:
#   sh scripts/eval-agen.sh --fase keduanya --model opencode/nemotron-3.5-lightning-free
# Hasil: <kerja>/<fase>/tugas-NN/ (proyek bersih, log, aktivitas; bawaan --kerja
#        /data/data/com.termux/files/usr/tmp/opencode/flowform-eval, di luar repo),
#        docs/bukti/eval/<fase>-NN-<slug>.png (PNG pratinjau) + hasil-<fase>.json.
# Fase `sebelum` memakai ref 8a2565c (sebelum Fase 10 A+B); `sesudah` memakai main.
# --kerja wajib di luar repo agar agen tidak melihat lib/unsur atau docs repo utama.
set -eu
cd "$(dirname "$0")/.."
exec python3 - "$@" <<'PY'
import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

REPO = Path.cwd()
TASKS = [
    {"id": "01", "slug": "botol", "judul": "Botol 500 ml dinding 3 mm",
     "minta": "Rancang botol minum 500 ml: kapasitas dalam kira-kira 500 ml, tinggi total sekitar 200 mm, diameter badan sekitar 70 mm, dinding sekitar 3 mm, leher sempit dengan ulir dan tutup sederhana. Desain harus layak cetak FDM."},
    {"id": "02", "slug": "braket", "judul": "Braket L dengan 4 lubang M4",
     "minta": "Rancang braket siku L dari pelat tebal 5 mm, sisi 60 mm x 40 mm, tinggi 40 mm, dengan 4 lubang baut M4 (diameter 4,5 mm) yang masuk akal untuk sekrup."},
    {"id": "03", "slug": "vas", "judul": "Vas bergelombang tinggi 150 mm",
     "minta": "Rancang vas bergelombang tinggi 150 mm, diameter sekitar 70 mm, dinding sekitar 4 mm, terbuka di atas dan tertutup di dasar, permukaan luar bergelombang vertikal."},
    {"id": "04", "slug": "gantungan-kunci", "judul": "Gantungan kunci berlubang",
     "minta": "Rancang gantungan kunci pipih ukuran sekitar 40 mm x 25 mm x 4 mm dengan lubang gantungan diameter 5 mm di salah satu ujung dan bentuk yang menarik."},
    {"id": "05", "slug": "kotak", "judul": "Kotak penyimpanan dengan tutup",
     "minta": "Rancang kotak penyimpanan sekitar 80 mm x 50 mm x 35 mm dengan tutup yang terpisah/terpasang (print-in-place) dan dinding sekitar 3-4 mm."},
    {"id": "06", "slug": "dudukan-ponsel", "judul": "Dudukan ponsel bersandar",
     "minta": "Rancang dudukan ponsel bersandar untuk ponsel 6,7 inci: lebar sekitar 75 mm, sandaran tinggi sekitar 75 mm dengan sudut sekitar 65-70 derajat, bibir depan, dan dasar yang stabil."},
    {"id": "07", "slug": "roda-gigi", "judul": "Roda gigi spur sederhana",
     "minta": "Rancang roda gigi spur sederhana dengan diameter luar sekitar 40 mm, tebal 8 mm, 16 gigi, dan lubang poros diameter 6 mm."},
    {"id": "08", "slug": "pot", "judul": "Pot bunga dengan lubang drainase",
     "minta": "Rancang pot bunga diameter atas sekitar 60 mm, diameter bawah sekitar 40 mm, tinggi 55 mm, dinding sekitar 4 mm, dan 4 lubang drainase di dasar."},
    {"id": "09", "slug": "flensa", "judul": "Suku cadang pengganti (flensa)",
     "minta": "Rancang flensa bundar pengganti: diameter luar 60 mm, tebal 6 mm, lubang tengah diameter 20 mm, dan 4 lubang baut M6 (diameter 6,5 mm) pada lingkaran diameter 45 mm."},
    {"id": "10", "slug": "casing-sensor", "judul": "Casing sensor dengan 4 sekrup",
     "minta": "Rancang casing sensor sekitar 60 mm x 40 mm x 20 mm dengan dinding sekitar 3 mm, bagian atas dapat ditutup, dan 4 lubang sekrup M3 (diameter 3,2 mm) di sudut-sudutnya."},
]

COMMON = ("Gunakan perangkat MCP `flowform` (server flowform) untuk membaca/menulis desain, "
          "membangun, memeriksa, dan melihat pratinjau; jangan memakai shell atau alat tulis berkas lain. "
          "Simpan desain akhir di `examples/eval_{name}.alir` yang mengimpor `../lib/ff_alir.alir`. "
          "Verifikasi dengan `periksa` (mulai resolusi 48; naikkan hanya bila ada peringatan) sampai "
          "`lulus:true` dan `peringatan` kosong. Setelah lulus, langsung selesai tanpa eksplorasi tambahan; "
          "laporkan singkat asumsi, dimensi, dan hasil periksa. Jangan mengubah berkas proyek lain.")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def parse_json_last(stdout):
    for ln in reversed(stdout.strip().splitlines()):
        ln = ln.strip()
        if ln.startswith("{"):
            try:
                return json.loads(ln)
            except Exception:
                pass
    return None


def siapkan_template(ref, ref_label, kerja, fase):
    tdir = kerja / fase / "template"
    if tdir.exists():
        shutil.rmtree(tdir)
    tdir.mkdir(parents=True)
    arch = subprocess.run(["git", "-C", str(REPO), "archive", ref], capture_output=True, check=True)
    subprocess.run(["tar", "-xf", "-", "-C", str(tdir)], input=arch.stdout, check=True)
    flowd = REPO / "build" / "flowformd"
    if not flowd.is_file():
        raise SystemExit("eval-agen: build/flowformd belum ada; jalankan `make toolchain shell`")
    (tdir / "build").mkdir(exist_ok=True)
    shutil.copy2(flowd, tdir / "build" / "flowformd")
    os.chmod(tdir / "build" / "flowformd", 0o755)
    os.chmod(tdir / "bin" / "flowform", 0o755)
    tc = REPO / ".toolchain"
    if not tc.is_dir():
        raise SystemExit("eval-agen: .toolchain belum ada; jalankan `make toolchain`")
    if not (tdir / ".toolchain").exists():
        os.symlink(str(tc), tdir / ".toolchain")
    return tdir


def jalankan_periksa(proj, rel, res, timeout=600):
    t0 = time.time()
    try:
        p = subprocess.run([str(proj / "bin" / "flowform"), "periksa", rel,
                            "--resolusi", str(res), "--json"],
                           cwd=str(proj), capture_output=True, text=True, timeout=timeout)
        d = parse_json_last(p.stdout)
        return {"resolusi": res, "rc": p.returncode, "json": d,
                "stderr": p.stderr[-400:], "durasi_ms": int((time.time() - t0) * 1000)}
    except subprocess.TimeoutExpired:
        return {"resolusi": res, "rc": -9, "json": None,
                "stderr": "timeout", "durasi_ms": int((time.time() - t0) * 1000)}


def lulus_periksa(hasil):
    d = hasil.get("json")
    return (hasil.get("rc") == 0 and isinstance(d, dict) and d.get("ok") is True
            and d.get("lulus") is True and d.get("peringatan") == [])


def verifikasi(proj, template, t, phase, png_dir):
    rel = f"examples/eval_{t['id']}_{t['slug']}.alir"
    desain = proj / rel
    fallback = None
    if not desain.is_file():
        kandidat = []
        for f in (proj / "examples").glob("*.alir"):
            if f.name in ("botol.alir", "braket.alir"):
                continue
            kandidat.append(f)
        if kandidat:
            kandidat.sort(key=lambda f: f.stat().st_mtime, reverse=True)
            desain = kandidat[0]
            fallback = str(desain.relative_to(proj))
            rel = fallback
    out = {"berkas": rel if desain.is_file() else None, "berkas_diminta": f"examples/eval_{t['id']}_{t['slug']}.alir",
           "fallback_berkas": fallback, "lulus": False, "lulus_resolusi": None,
           "peringatan": [], "galat": None, "metrik": {}, "png": None, "png_sha256": None}
    if not desain.is_file():
        out["galat"] = "berkas_desain_tidak_ada"
        return out

    # Pulihkan pustaka inti bila agen mengubahnya (agar penilaian adil).
    lib_asli = (template / "lib" / "ff_alir.alir").read_bytes()
    if (proj / "lib" / "ff_alir.alir").read_bytes() != lib_asli:
        out["mengubah_pustaka"] = True
        (proj / "lib" / "ff_alir.alir").write_bytes(lib_asli)

    dicoba = []
    hasil = jalankan_periksa(proj, rel, 48)
    dicoba.append({k: hasil[k] for k in ("resolusi", "rc")})
    pilih = hasil if lulus_periksa(hasil) else None
    if pilih is None and isinstance(hasil.get("json"), dict):
        saran = [w.get("resolusi_saran") for w in (hasil["json"].get("peringatan") or [])
                 if isinstance(w, dict) and isinstance(w.get("resolusi_saran"), (int, float))]
        if saran and not hasil["json"].get("galat"):
            r2 = max(8, min(160, int(round(max(saran)))))
            if r2 != 48:
                h2 = jalankan_periksa(proj, rel, r2)
                dicoba.append({k: h2[k] for k in ("resolusi", "rc")})
                if lulus_periksa(h2):
                    pilih = h2
                else:
                    hasil = h2
    out["resolusi_dicoba"] = dicoba
    akhir = pilih or hasil
    d = akhir.get("json")
    if lulus_periksa(akhir):
        out["lulus"] = True
        out["lulus_resolusi"] = akhir["resolusi"]
        m = d.get("metrik") or {}
        out["metrik"] = {"volume_mm3": m.get("volume_mm3"),
                         "tebal_dinding_min_mm": m.get("tebal_dinding_min_mm")}
        out["peringatan"] = []
    else:
        if isinstance(d, dict):
            out["peringatan"] = [w.get("kode") for w in (d.get("peringatan") or []) if isinstance(w, dict)]
            g = d.get("galat")
            if g:
                out["galat"] = g.get("kode") if isinstance(g, dict) else str(g)
            m = d.get("metrik") or {}
            if m:
                out["metrik"] = {"volume_mm3": m.get("volume_mm3"),
                                 "tebal_dinding_min_mm": m.get("tebal_dinding_min_mm")}
        if not out["galat"]:
            if isinstance(d, dict):
                out["galat"] = d.get("galat")
            if not out["galat"]:
                out["galat"] = (akhir.get("stderr") or
                                ("output_kosong" if akhir.get("rc") == 0 else "gagal"))[:200]

    # Render PNG pratinjau dari desain final (resolusi lulus atau 48).
    res_png = out["lulus_resolusi"] or 48
    outdir = proj / ".flowform" / "eval-out"
    if outdir.exists():
        shutil.rmtree(outdir)
    try:
        pb = subprocess.run([str(proj / "bin" / "flowform"), "bangun", rel,
                             "--resolusi", str(res_png), "--keluar", str(outdir), "--json"],
                            cwd=str(proj), capture_output=True, text=True, timeout=600)
        if pb.returncode == 0 and (outdir / "mesh.stl").is_file():
            pp = subprocess.run([str(proj / "bin" / "flowform"), "pratinjau", rel,
                                 "--keluar", str(outdir), "--json"],
                                cwd=str(proj), capture_output=True, text=True, timeout=120)
            png = outdir / "mesh.png"
            if pp.returncode == 0 and png.is_file():
                tujuan = png_dir / f"{phase}-{t['id']}-{t['slug']}.png"
                tujuan.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(png, tujuan)
                out["png"] = str(tujuan.relative_to(REPO))
                out["png_sha256"] = sha256(tujuan)
                out["png_resolusi"] = res_png
    except subprocess.TimeoutExpired:
        out["png_galat"] = "timeout"
    return out


def baca_aktivitas(proj):
    f = proj / ".flowform" / "aktivitas.jsonl"
    ent = []
    if f.is_file():
        for ln in f.read_text(encoding="utf-8", errors="replace").splitlines():
            ln = ln.strip()
            if not ln:
                continue
            try:
                ent.append(json.loads(ln))
            except Exception:
                pass
    hitung = {}
    galat = {}
    for e in ent:
        p = e.get("perangkat") or "?"
        hitung[p] = hitung.get(p, 0) + 1
        if e.get("status") != "ok":
            k = e.get("kode") or "galat"
            galat[k] = galat.get(k, 0) + 1
    edit = hitung.get("tulis_berkas", 0) + hitung.get("atur_param", 0)
    return {"panggilan": len(ent), "hitung": hitung,
            "galat": galat, "edit": edit, "iterasi": max(0, edit - 1),
            "entri": ent}


def baca_transkrip(proj):
    f = proj / ".flowform" / "opencode.jsonl"
    alat = 0
    lulus = 0
    gagal = 0
    if not f.is_file():
        return {"alat_opencode": 0, "periksa_lulus": 0, "periksa_gagal": 0, "baris": 0}
    baris = 0
    for ln in f.read_text(encoding="utf-8", errors="replace").splitlines():
        ln = ln.strip()
        if not ln:
            continue
        baris += 1
        try:
            d = json.loads(ln)
        except Exception:
            continue
        if d.get("type") == "tool_use":
            alat += 1
            out = str((d.get("part", {}).get("state") or {}).get("output") or "")
            if "periksa(" in out or "periksa" in out:
                lulus += out.count('"lulus":true') + out.count('\\"lulus\\":true')
                gagal += out.count('"lulus":false') + out.count('\\"lulus\\":false')
    return {"alat_opencode": alat, "periksa_lulus": lulus, "periksa_gagal": gagal, "baris": baris}


def jalankan_tugas(phase, ref, commit, template, t, args, png_dir, kerja, lock):
    t0 = time.time()
    proj = kerja / phase / f"tugas-{t['id']}"
    if proj.exists():
        shutil.rmtree(proj)
    proj.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(template, proj, symlinks=True)
    (proj / ".flowform").mkdir(exist_ok=True)
    rec = {"id": t["id"], "slug": t["slug"], "judul": t["judul"], "fase": phase,
           "mulai": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "timeout": False, "opencode_rc": None}
    # pasang agen OpenCode (skills + opencode.jsonc) pada proyek bersih ini
    try:
        ps = subprocess.run([str(proj / "bin" / "flowform"), "agen", "pasang", "opencode",
                             "--proyek", str(proj), "--ya", "--json"],
                            cwd=str(proj), capture_output=True, text=True, timeout=120)
        if ps.returncode != 0:
            rec["setup_galat"] = (ps.stdout + ps.stderr)[-300:]
    except Exception as e:
        rec["setup_galat"] = str(e)

    prompt = f"{t['minta']}\n\n" + COMMON.format(name=f"{t['id']}_{t['slug']}")
    (proj / ".flowform" / "tugas.txt").write_text(prompt, encoding="utf-8")
    log = proj / ".flowform" / "opencode.jsonl"
    err = proj / ".flowform" / "opencode.err"
    cmd = ["opencode", "run", "--auto", "--archived", "--format", "json",
           "--model", args.model, "--title", f"eval-{phase}-{t['id']}-{t['slug']}", prompt]
    with open(log, "wb") as fo, open(err, "wb") as fe:
        p = subprocess.Popen(cmd, cwd=str(proj), stdout=fo, stderr=fe, start_new_session=True)
        try:
            rec["opencode_rc"] = p.wait(timeout=args.waktu)
        except subprocess.TimeoutExpired:
            rec["timeout"] = True
            try:
                os.killpg(p.pid, signal.SIGTERM)
                time.sleep(2)
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                rec["opencode_rc"] = p.wait(timeout=10)
            except Exception:
                rec["opencode_rc"] = -9

    ak = baca_aktivitas(proj)
    tr = baca_transkrip(proj)
    rec["panggilan"] = ak["panggilan"]
    rec["hitungan_perangkat"] = ak["hitung"]
    rec["galat_perangkat"] = ak["galat"]
    rec["edit"] = ak["edit"]
    rec["iterasi"] = ak["iterasi"]
    rec["transkrip"] = tr
    rec.update(verifikasi(proj, template, t, phase, png_dir))
    rec["durasi_s"] = round(time.time() - t0, 1)
    with lock:
        print(f"[{phase} {t['id']}] lulus={rec['lulus']} res={rec.get('lulus_resolusi')} "
              f"panggilan={rec['panggilan']} iterasi={rec['iterasi']} "
              f"png={'ya' if rec.get('png') else 'tidak'} ({rec['durasi_s']} dtk)", flush=True)
    return rec


def main():
    ap = argparse.ArgumentParser(description="Evaluasi manual agen Flowform (bukan gerbang CI)")
    ap.add_argument("--fase", choices=["sebelum", "sesudah", "keduanya"], default="keduanya")
    ap.add_argument("--tugas", default="semua", help="daftar id dipisah koma, mis. 1,3,5 atau semua")
    ap.add_argument("--model", default=os.environ.get("FLOWFORM_EVAL_MODEL", "opencode/nemotron-3.5-lightning-free"))
    ap.add_argument("--waktu", type=int, default=int(os.environ.get("FLOWFORM_EVAL_TIMEOUT", "480")),
                    help="batas waktu per tugas (detik)")
    ap.add_argument("--paralel", type=int, default=1)
    ap.add_argument("--ref-sebelum", default=os.environ.get("FLOWFORM_EVAL_BEFORE", "8a2565c"))
    ap.add_argument("--ref-sesudah", default=os.environ.get("FLOWFORM_EVAL_AFTER", "main"))
    ap.add_argument("--kerja", default=os.environ.get("FLOWFORM_EVAL_KERJA",
                    "/data/data/com.termux/files/usr/tmp/opencode/flowform-eval"))
    ap.add_argument("--png-dir", default="docs/bukti/eval")
    args = ap.parse_args()

    if args.tugas.strip() == "semua":
        dipilih = TASKS
    else:
        ids = {x.strip().lstrip("0") or "0" for x in args.tugas.split(",") if x.strip()}
        dipilih = [t for t in TASKS if (t["id"].lstrip("0") or "0") in ids]
    if not dipilih:
        raise SystemExit("eval-agen: tidak ada tugas terpilih")
    if not shutil.which("opencode"):
        raise SystemExit("eval-agen: perintah opencode tidak ditemukan di PATH")
    kerja = Path(args.kerja)
    if not kerja.is_absolute():
        kerja = REPO / kerja
    kerja = kerja.resolve()
    try:
        kerja.relative_to(REPO)
        raise SystemExit("eval-agen: --kerja harus di luar repo agar agen tidak melihat berkas repo utama")
    except ValueError:
        pass
    png_dir = REPO / args.png_dir
    png_dir.mkdir(parents=True, exist_ok=True)
    kerja.mkdir(parents=True, exist_ok=True)
    phases = ["sebelum", "sesudah"] if args.fase == "keduanya" else [args.fase]
    lock = threading.Lock()
    for phase in phases:
        ref = args.ref_sebelum if phase == "sebelum" else args.ref_sesudah
        try:
            commit = subprocess.run(["git", "-C", str(REPO), "rev-parse", ref],
                                    capture_output=True, text=True, check=True).stdout.strip()
        except subprocess.CalledProcessError:
            raise SystemExit(f"eval-agen: ref {ref!r} tidak ditemukan")
        with lock:
            print(f"== eval {phase}: {ref} ({commit[:12]}) model={args.model} ==", flush=True)
        template = siapkan_template(ref, ref, kerja, phase)
        hasil_path = kerja / phase / "hasil.json"
        lama = {}
        if hasil_path.is_file():
            try:
                lama = json.loads(hasil_path.read_text(encoding="utf-8"))
            except Exception:
                lama = {}
        mapping = {r["id"]: r for r in lama.get("tugas", [])}
        hasil_baru = []
        if args.paralel <= 1:
            for t in dipilih:
                r = jalankan_tugas(phase, ref, commit, template, t, args, png_dir, kerja, lock)
                mapping[r["id"]] = r
        else:
            with concurrent.futures.ThreadPoolExecutor(max_workers=args.paralel) as ex:
                futs = [ex.submit(jalankan_tugas, phase, ref, commit, template, t, args, png_dir, kerja, lock)
                        for t in dipilih]
                for fut in concurrent.futures.as_completed(futs):
                    r = fut.result()
                    mapping[r["id"]] = r
        hasil_baru = [mapping[t["id"]] for t in TASKS if t["id"] in mapping]
        ringkas = {"fase": phase, "ref": ref, "commit": commit, "model": args.model,
                   "waktu": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                   "tugas": hasil_baru}
        hasil_path.write_text(json.dumps(ringkas, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (png_dir / f"hasil-{phase}.json").write_text(json.dumps(ringkas, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        lulus = sum(1 for r in hasil_baru if r.get("lulus"))
        print(f"== {phase}: {lulus}/{len(hasil_baru)} lulus periksa ==", flush=True)
        for r in hasil_baru:
            print(f"{r['id']} {r['slug']:16s} lulus={str(r.get('lulus')):5s} "
                  f"res={str(r.get('lulus_resolusi')):4s} panggilan={r.get('panggilan')} "
                  f"iterasi={r.get('iterasi')} galat={r.get('galat_perangkat') or '-'}", flush=True)


if __name__ == "__main__":
    main()
PY
