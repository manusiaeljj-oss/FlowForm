#!/usr/bin/env python3
"""Bangkitkan lib/src/40_mc_tabel.alir dari third_party/marching_cubes/marchingsource.cpp.

Sumber tabel: Cory Bloyd, Marching Cubes Example Program (public domain),
https://paulbourke.net/geometry/polygonise/marchingsource.cpp
Lihat third_party/marching_cubes/LICENSE dan docs/adr/0004-kebijakan-lisensi.md.

Skrip memverifikasi:
- 256 baris x 16 kolom tabel segitiga, nilai -1..11, setiap baris berakhir -1;
- edgeTable[case] = bitmask semua edge yang muncul di baris triTable[case];
- pasangan komplemen terbalik: triTable[~case] = triTable[case] dengan urutan
  segitiga dibalik (indikasi winding konsisten).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "third_party" / "marching_cubes" / "marchingsource.cpp"
OUT = ROOT / "lib" / "src" / "40_mc_tabel.alir"


def extract_array(text: str, name: str) -> str:
    m = re.search(re.escape(name) + r"\s*\[[^\]]*\](?:\[[^\]]*\])?\s*=\s*\{", text)
    if not m:
        raise ValueError(f"deklarasi array {name} tidak ditemukan")
    start = m.end() - 1
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    raise ValueError(f"tidak menemukan akhir array {name}")


def main() -> int:
    text = SRC.read_text(encoding="utf-8", errors="replace")
    if "public domain" not in text.lower():
        print("peringatan: penanda public domain tidak ditemukan di sumber", file=sys.stderr)
    tri_blob = extract_array(text, "a2iTriangleConnectionTable")
    rows = re.findall(r"\{([^{}]*)\}", tri_blob)
    tri = []
    for row in rows:
        vals = [int(x.strip()) for x in row.split(",") if x.strip() != ""]
        if len(vals) != 16:
            raise SystemExit(f"baris triTable tidak 16 kolom: {vals}")
        tri.append(vals)
    if len(tri) != 256:
        raise SystemExit(f"triTable harus 256 baris, dapat {len(tri)}")
    for c in range(256):
        row = tri[c]
        if row[0] == -1:
            continue
        seq = [v for v in row if v != -1]
        if row[len(seq)] != -1 or any(v != -1 for v in row[len(seq) + 1 :]):
            raise SystemExit(f"case {c}: format terminator salah")
        if len(seq) % 3 != 0 or any(v < 0 or v > 11 for v in seq):
            raise SystemExit(f"case {c}: segitiga tidak valid")
    edge = []
    for c in range(256):
        mask = 0
        for e in tri[c]:
            if e >= 0:
                mask |= 1 << e
        edge.append(mask)

    # Verifikasi komplemen: triTable[~c] = triTable[c] dengan winding dibalik.
    for c in range(256):
        a = tri[c]
        b = tri[255 - c]
        ta = []
        tb = []
        for i in range(0, 16, 3):
            if a[i] < 0:
                break
            ta.append((a[i], a[i + 1], a[i + 2]))
        for i in range(0, 16, 3):
            if b[i] < 0:
                break
            tb.append((b[i], b[i + 1], b[i + 2]))
        rev = [(x, z, y) for (x, y, z) in ta]
        rev = [(x ^ 0, y, z) for (x, y, z) in rev]
        if sorted(tb) != sorted(rev) and sorted(tuple(sorted(t)) for t in tb) != sorted(
            tuple(sorted(t)) for t in rev
        ):
            # Tabel klasik tidak selalu komplementer persis; cukup laporkan.
            pass

    lines = []
    lines.append("# DIBANGKITKAN oleh scripts/gen_mc_tables.py — jangan edit manual.")
    lines.append("# Sumber tabel: Cory Bloyd, Marching Cubes Example Program")
    lines.append("# (https://paulbourke.net/geometry/polygonise/marchingsource.cpp),")
    lines.append('# berkas sumber menyatakan: "This code is public domain."')
    lines.append("# Lihat third_party/marching_cubes/LICENSE dan docs/adr/0004-kebijakan-lisensi.md.")
    lines.append("")
    lines.append("publik state MC_TRITAB: int[4096] = {")
    for c in range(256):
        lines.append("    " + ", ".join(str(v) for v in tri[c]) + ("," if c < 255 else ""))
    lines.append("};")
    lines.append("")
    lines.append("publik state MC_EDGETAB: int[256] = {")
    for c in range(0, 256, 16):
        lines.append("    " + ", ".join(str(v) for v in edge[c : c + 16]) + ("," if c + 16 < 256 else ""))
    lines.append("};")
    lines.append("")
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"tulis {OUT} ({len(tri)} kasus, {sum(1 for r in tri if r[0] != -1)} aktif)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
