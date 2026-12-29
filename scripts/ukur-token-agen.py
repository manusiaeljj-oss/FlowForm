#!/usr/bin/env python3
"""Fase 9 E1 — ukur biaya konteks agen: MCP tools/list vs siklus kerja CLI.

Metode (tanpa dependensi baru, tanpa tokenizer model):
- Ukur teks UTF-8 tepat seperti yang dibaca agen: byte, karakter (code point),
  dan perkiraan token = ceil(karakter / 4) — heuristik kasar untuk teks
  Inggris/kode. Angka absolut bisa meleset dari tokenizer model; perbandingan
  relatif MCP vs CLI memakai metode yang sama sehingga tetap informatif.
- MCP: ukur baris JSON-RPC respons `tools/list` (nama + deskripsi + skema
  seluruh perangkat) dari `build/flowformd mcp --proyek <root>`.
- CLI: ukur stdout `flowform --help` + `flowform <perintah> --help` untuk
  bangun/ukur/periksa/pratinjau, lalu stdout JSON siklus setara
  bangun -> ukur -> periksa -> pratinjau pada desain/resolusi yang dipilih.
- Tidak menghitung prompt sistem, skill, framing transport, atau hasil
  panggilan perangkat MCP (ukur/periksa/dll.) karena E1 meminta tools/list.
"""
import argparse
import datetime
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN = ROOT / "bin" / "flowform"
SERVER = ROOT / "build" / "flowformd"
HELP_PERINTAH = ("bangun", "ukur", "periksa", "pratinjau")
# Pembanding historis: main 41a8221 sebelum perampingan skema E2 (diukur
# dengan metode yang sama: baris JSON-RPC tools/list tanpa newline).
BASELINE_MCP_SEBELUM_E2 = {"byte": 6265, "karakter": 6265, "token_est": 1567}


def ukur_teks(teks):
    b = teks.encode("utf-8")
    chars = len(teks)
    return {"byte": len(b), "karakter": chars, "token_est": int(math.ceil(chars / 4.0))}


def jalankan(args, cwd=ROOT, input_bytes=None, timeout=300):
    env = os.environ.copy()
    p = subprocess.run([str(BIN)] + list(args), cwd=str(cwd), env=env, input=input_bytes,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")


def ukur_mcp():
    if not SERVER.is_file():
        raise SystemExit("ukur-token: build/flowformd belum ada; jalankan: make shell")
    p = subprocess.Popen([str(SERVER), "mcp", "--proyek", str(ROOT)], cwd=str(ROOT),
                         stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        def kirim(obj):
            p.stdin.write((json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n").encode())
            p.stdin.flush()

        def baca():
            raw = p.stdout.readline()
            if not raw:
                raise RuntimeError("server MCP menutup stdout lebih awal: " + p.stderr.read().decode("utf-8", "replace")[:300])
            return raw.rstrip(b"\n").decode("utf-8")

        kirim({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "ukur-token-agen", "version": "1"}}})
        init_line = baca()
        kirim({"jsonrpc": "2.0", "method": "notifications/initialized"})
        kirim({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        line = baca()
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
    obj = json.loads(line)
    tools = obj["result"]["tools"]
    init = json.loads(init_line)["result"]
    res = ukur_teks(line)
    res.update({
        "jumlah_perangkat": len(tools),
        "instruksi_initialize": ukur_teks(init.get("instructions", "")),
        "rincian": [{"nama": t["name"], **ukur_teks(json.dumps(t, ensure_ascii=False, separators=(",", ":")))}
                    for t in tools],
    })
    return res


def ukur_cli(desain, resolusi):
    help_rows = []
    for args in [["--help"]] + [[c, "--help"] for c in HELP_PERINTAH]:
        rc, out, err = jalankan(args)
        if rc != 0:
            raise SystemExit(f"ukur-token: {' '.join(args)} gagal ({rc}): {err[:200]}")
        help_rows.append({"args": "flowform " + " ".join(args), **ukur_teks(out)})
    help_total = {
        "byte": sum(r["byte"] for r in help_rows),
        "karakter": sum(r["karakter"] for r in help_rows),
        "token_est": sum(r["token_est"] for r in help_rows),
    }

    (ROOT / ".flowform").mkdir(exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="ukur-token-", dir=str(ROOT / ".flowform")))
    cycle_rows = []
    try:
        langkah = [
            ("bangun", ["bangun", desain, "--resolusi", str(resolusi), "--keluar", str(tmp), "--json"], (0,)),
            ("ukur", ["ukur", desain, "--resolusi", str(resolusi), "--json"], (0,)),
            ("periksa", ["periksa", desain, "--resolusi", str(resolusi), "--json"], (0, 6)),
            ("pratinjau", ["pratinjau", desain, "--keluar", str(tmp), "--json"], (0,)),
        ]
        for nama, args, kode_sah in langkah:
            rc, out, err = jalankan(args)
            if rc not in kode_sah:
                raise SystemExit(f"ukur-token: flowform {' '.join(args)} gagal ({rc}): {out[:200]} {err[:200]}")
            cycle_rows.append({"perintah": nama, "kode_keluar": rc, **ukur_teks(out)})
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    cycle_total = {
        "byte": sum(r["byte"] for r in cycle_rows),
        "karakter": sum(r["karakter"] for r in cycle_rows),
        "token_est": sum(r["token_est"] for r in cycle_rows),
    }
    total = {
        "byte": help_total["byte"] + cycle_total["byte"],
        "karakter": help_total["karakter"] + cycle_total["karakter"],
        "token_est": help_total["token_est"] + cycle_total["token_est"],
    }
    return {
        "desain": desain,
        "resolusi": resolusi,
        "help": {"rincian": help_rows, "total": help_total},
        "siklus": {"rincian": cycle_rows, "total": cycle_total},
        "total": total,
    }


def buat_markdown(hasil):
    m = hasil["mcp"]
    c = hasil["cli"]
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    L = []
    L.append("## Biaya konteks agen: MCP vs CLI")
    L.append("")
    L.append(f"Diukur oleh `scripts/ukur-token-agen.py` pada {now} (mesin pengembangan).")
    L.append("Perkiraan token = `ceil(karakter/4)`; metode kasar tanpa tokenizer model, lihat catatan batas di bawah.")
    L.append("")
    L.append("| Jalur | Komponen | Byte | Karakter | Perkiraan token |")
    L.append("|---|---|---:|---:|---:|")
    b = hasil["mcp_sebelum_e2"]
    MCP_DESC = f"`tools/list` ({m['jumlah_perangkat']} perangkat: nama+deskripsi+skema)"
    L.append(f"| MCP | {MCP_DESC} sebelum E2 (main 41a8221) | {b['byte']} | {b['karakter']} | {b['token_est']} |")
    L.append(f"| MCP | {MCP_DESC} sesudah E2 | {m['byte']} | {m['karakter']} | {m['token_est']} |")
    for r in c["help"]["rincian"]:
        L.append(f"| CLI | `{r['args']}` | {r['byte']} | {r['karakter']} | {r['token_est']} |")
    for r in c["siklus"]["rincian"]:
        L.append(f"| CLI | siklus `{r['perintah']}` JSON (`--json`) | {r['byte']} | {r['karakter']} | {r['token_est']} |")
    L.append(f"| CLI | **Total help + siklus** | **{c['total']['byte']}** | **{c['total']['karakter']}** | **{c['total']['token_est']}** |")
    L.append("")
    hemat = 100.0 * (b["byte"] - m["byte"]) / b["byte"]
    L.append(f"Perampingan E2: MCP `tools/list` {b['byte']} -> {m['byte']} byte ({hemat:.1f}% lebih kecil), "
             f"{b['token_est']} -> {m['token_est']} token perkiraan.")
    L.append("")
    L.append(f"Catatan: siklus memakai `{c['desain']}` resolusi {c['resolusi']}^3; "
             f"instruksi `initialize` MCP ({m['instruksi_initialize']['byte']} byte) tidak termasuk baris `tools/list`.")
    L.append("")
    L.append("Batas metode: perkiraan karakter/4 bukan tokenizer model (absolut bisa berbeda ±20–30%); "
             "tidak menghitung prompt sistem/skill, framing transport, atau hasil `tools/call` MCP; "
             "CLI mengasumsikan agen membaca bantuan root + empat perintah sekali. "
             "Perbandingan relatif MCP vs CLI memakai metode yang sama.")
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--desain", default="examples/braket.alir")
    ap.add_argument("--resolusi", type=int, default=48)
    ap.add_argument("--json", action="store_true", help="cetak hasil mentah JSON")
    ap.add_argument("--markdown", action="store_true", help="cetak bagian tabel Markdown untuk docs/BENCH.md")
    a = ap.parse_args()
    hasil = {"mcp": ukur_mcp(), "cli": ukur_cli(a.desain, a.resolusi),
             "mcp_sebelum_e2": BASELINE_MCP_SEBELUM_E2}
    if a.json:
        print(json.dumps(hasil, ensure_ascii=False, indent=2))
    elif a.markdown:
        print(buat_markdown(hasil))
    else:
        print(buat_markdown(hasil))
        print("\n--- JSON ---")
        print(json.dumps(hasil, ensure_ascii=False))


if __name__ == "__main__":
    main()
