#!/usr/bin/env python3
"""Fuzz berkas desain Flowform (Fase 1): 0 crash (sinyal/segfault).

Kriteria per kasus:
- proses tidak boleh mati oleh sinyal (returncode < 0) atau >128;
- kode keluar harus salah satu dari 0,2,3,4,5,6,70;
- bila keluar 0..6, stdout wajib JSON valid dengan kunci "ok" boolean;
- kasus invalid wajib keluar != 0 (kecuali kasus valid yang disengaja).
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / ".flowform" / "fuzz"
CACHE = ROOT / ".flowform" / "cache-fuzz"
IMPOR = 'impor "../../lib/ff_alir.alir";\n'
TAIL = "\nff_bentuk(bola);\nkeluar(ff_cli_main());\n"
VALID_EXTREME = True

CASES = {
    "kosong": "",
    "hanya_impor": IMPOR,
    "baris_panjang": IMPOR + "state " + "a" * 20000 + ": int = 1;\nkeluar(ff_cli_main());\n",
    "komentar_panjang": IMPOR + "# " + "x" * 30000 + "\nstate x: int = 1;\nkeluar(ff_cli_main());\n",
    "tanpa_tutup": IMPOR + "fungsi f() -> int { kembali 1;\nkeluar(ff_cli_main());\n",
    "nan_literal": IMPOR + "state r: float = nan;\n" + TAIL,
    "inf_literal": IMPOR + "state r: float = inf;\n" + TAIL,
    "float_overflow_literal": IMPOR + "state r: float = 1.0e999;\n" + TAIL,
    "hex_float": IMPOR + "state r: float = 0x1p3;\n" + TAIL,
    "koma_desimal": IMPOR + "state r: float = 1,5;\n" + TAIL,
    "tipe_salah": IMPOR + "state x: int = \"teks\";\nkeluar(ff_cli_main());\n",
    "nama_ganda": IMPOR + "state x: int = 1;\nstate x: int = 2;\nkeluar(ff_cli_main());\n",
    "kurang_titik_koma": IMPOR + "state x: int = 1\nkeluar(ff_cli_main());\n",
    "impor_di_dalam": IMPOR + "fungsi f() -> int { impor \"x.alir\"; kembali 0; }\nkeluar(ff_cli_main());\n",
    "indeks_liar_sintaks": IMPOR + "state a: int[2];\nstate x: int = a[999999999999999999999];\nkeluar(ff_cli_main());\n",
    "nul_byte": IMPOR + "state x: int = 1;\x00\nkeluar(ff_cli_main());\n",
    "utf8_aneh": IMPOR + "# ☃ ☃ ☃\nstate x: int = 1;\nkeluar(ff_cli_main());\n",
    "bom": "\ufeff" + IMPOR + "state x: int = 1;\nkeluar(ff_cli_main());\n",
    "kurung_dalam": IMPOR + "state x: float = " + "(" * 500 + "1.0" + ")" * 500 + ";\nkeluar(ff_cli_main());\n",
    "path_traversal": 'impor "../../../../../../etc/passwd";\nkeluar(ff_cli_main());\n',
    "kutip_rusak": IMPOR + 'state s: teks = "tidak ditutup;\nkeluar(ff_cli_main());\n',
    # kasus valid dengan parameter ekstrem (dikompilasi; runtime boleh sukses/panic terstruktur)
    "ekstrem_kecil": IMPOR + "ff_bahan(\"PET\");\nstate bola: int = ff_sdf_bola(0.0,0.0,0.0,0.0);\nff_bentuk(bola);\nkeluar(ff_cli_main());\n",
    "ekstrem_besar": IMPOR + "ff_bahan(\"PET\");\nstate bola: int = ff_sdf_bola(0.0,0.0,0.0,1.0e308);\nff_bentuk(bola);\nkeluar(ff_cli_main());\n",
}
# Kasus yang secara sintaksis valid Alir dan boleh selesai tanpa JSON:
# berkas kosong / hanya impor tidak memanggil ff_cli_main() sehingga tidak
# mencetak apa pun. "ekstrem_*" valid tetapi boleh gagal domain/panic terstruktur.
VALID_ALLOWED = {"ekstrem_kecil", "ekstrem_besar", "kosong", "hanya_impor"}


def main():
    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    env["FLOWFORM_CACHE"] = str(CACHE)
    kasus_list = list(CASES.items())
    if not VALID_EXTREME:
        kasus_list = [(k, v) for k, v in kasus_list if k not in VALID_ALLOWED]
    gagal = 0
    for name, content in kasus_list:
        path = WORK / f"{name}.alir"
        path.write_text(content, encoding="utf-8", errors="surrogatepass")
        try:
            p = subprocess.run(
                [str(ROOT / "bin" / "flowform"), "ukur", str(path), "--resolusi", "16"],
                cwd=ROOT, env=env, capture_output=True, timeout=90,
            )
        except subprocess.TimeoutExpired:
            print(f"[GAGAL] {name}: timeout 90 dtk")
            gagal += 1
            continue
        rc = p.returncode
        out = p.stdout.decode("utf-8", errors="replace").strip()
        ok = True
        alasan = ""
        if rc < 0 or rc >= 128 or rc not in (0, 2, 3, 4, 5, 6, 70):
            ok = False
            alasan = f"kode keluar tidak terduga {rc}"
        elif rc in (0, 2, 3, 4, 5, 6):
            if rc == 0 and out == "" and name in ("kosong", "hanya_impor"):
                pass  # program Alir valid tanpa ff_cli_main(); bukan crash
            else:
                try:
                    d = json.loads(out)
                    if not isinstance(d.get("ok"), bool):
                        raise ValueError("ok bukan bool")
                    if name not in VALID_ALLOWED and rc == 0:
                        ok = False
                        alasan = "kasus invalid seharusnya gagal"
                except Exception as e:
                    ok = False
                    alasan = f"stdout bukan JSON valid: {e}; out={out[:120]!r}"
        else:
            # panic runtime terstruktur Alir (70): stdout boleh kosong
            if out:
                try:
                    json.loads(out)
                except Exception:
                    ok = False
                    alasan = "panic dengan stdout rusak"
        if ok:
            print(f"[OK] {name}: kode={rc}")
        else:
            print(f"[GAGAL] {name}: {alasan}; stderr={p.stderr.decode('utf-8','replace')[:200]!r}")
            gagal += 1
    print(f"fuzz: {len(kasus_list) - gagal}/{len(kasus_list)} lulus; 0 crash diharapkan")
    return 1 if gagal else 0


if __name__ == "__main__":
    raise SystemExit(main())
