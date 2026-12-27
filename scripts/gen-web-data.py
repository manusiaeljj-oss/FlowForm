#!/usr/bin/env python3
"""Bangkitkan web/data.json dari data material + skill inti (Fase 2).

Sumber:
- lib/unsur/material.alir (baris data {"nama", kerapatan, "sumber", "lisensi"})
- skills/core/*/SKILL.md (frontmatter name/description)
Cangkang C hanya menyajikan berkas statis ini; tidak ada logika domain di C.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def baca_material():
    out = []
    for line in (ROOT / "lib" / "unsur" / "material.alir").read_text(encoding="utf-8").splitlines():
        m = re.match(r'^\s*\{"([^"]+)",\s*([0-9.]+),\s*"([^"]*)",\s*"([^"]*)"\}', line)
        if m:
            out.append({
                "nama": m.group(1),
                "kerapatan_g_cm3": float(m.group(2)),
                "sumber": m.group(3),
                "lisensi": m.group(4),
            })
    return out


def baca_skill():
    out = []
    core = ROOT / "skills" / "core"
    for d in sorted(core.iterdir()):
        f = d / "SKILL.md"
        if not f.is_file():
            continue
        txt = f.read_text(encoding="utf-8")
        nama = desk = ""
        for line in txt.splitlines():
            if line.startswith("name:"):
                nama = line.split(":", 1)[1].strip()
            elif line.startswith("description:"):
                desk = line.split(":", 1)[1].strip()
        if nama:
            out.append({"nama": nama, "deskripsi": desk, "path": f"skills/core/{d.name}"})
    return out


def main():
    data = {
        "versi": "0.2.0",
        "alir": "3.7.1",
        "material": baca_material(),
        "skill": baca_skill(),
        "unsur": [],
        "unsur_status": "Rencana (Fase 5)",
        "registry_status": "Rencana (Fase 7)",
    }
    if len(data["material"]) < 8 or len(data["skill"]) < 3:
        raise SystemExit("gen-web-data: data material/skill terlalu sedikit")
    teks = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    (ROOT / "web" / "data.json").write_text(teks, encoding="utf-8")
    print(f"gen-web-data: tulis web/data.json ({len(data['material'])} material, {len(data['skill'])} skill)")


if __name__ == "__main__":
    main()
