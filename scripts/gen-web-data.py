#!/usr/bin/env python3
"""Bangkitkan web/data.json dari material, skill inti, unsur, dan registry plugin.

Sumber:
- lib/unsur/material.alir (baris data {"nama", kerapatan, "sumber", "lisensi"})
- skills/core/*/SKILL.md (frontmatter name/description)
- data/unsur.json (118 unsur, PubChem Periodic Table / NIH, domain publik)
- web/community/index.json (registry plugin komunitas lokal)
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


def baca_unsur():
    f = ROOT / "data" / "unsur.json"
    if not f.is_file():
        return [], None
    doc = json.loads(f.read_text(encoding="utf-8"))
    unsur = doc.get("unsur") or []
    if [u.get("nomor") for u in unsur] != list(range(1, 119)):
        raise SystemExit("gen-web-data: data/unsur.json harus berisi nomor 1..118 berurutan")
    meta = {
        "sumber": doc.get("sumber", ""),
        "sumber_nama": doc.get("sumber_nama", ""),
        "lisensi": doc.get("lisensi", ""),
        "lisensi_catatan": doc.get("lisensi_catatan", ""),
        "diambil": doc.get("diambil", ""),
    }
    return unsur, meta


def baca_registry():
    f = ROOT / "web" / "community" / "index.json"
    if not f.is_file():
        return None
    doc = json.loads(f.read_text(encoding="utf-8"))
    plugin = doc.get("plugin") or []
    for p in plugin:
        for k in ("id", "nama", "versi", "penulis", "kategori", "deskripsi", "berkas"):
            if not p.get(k):
                raise SystemExit(f"gen-web-data: registry plugin {p.get('id', '?')} kurang field {k}")
    return {
        "versi": doc.get("versi", "1.0.0"),
        "catatan": doc.get("catatan", ""),
        "plugin": plugin,
    }


def main():
    unsur, unsur_meta = baca_unsur()
    registry = baca_registry()
    data = {
        "versi": "0.2.0",
        "alir": "3.7.1",
        "material": baca_material(),
        "skill": baca_skill(),
        "unsur": unsur,
        "unsur_meta": unsur_meta,
        "unsur_status": "Tersedia (Fase 5)" if unsur else "Rencana (Fase 5)",
        "registry": registry,
        "registry_status": "Tersedia (Fase 7)" if registry else "Rencana (Fase 7)",
    }
    if len(data["material"]) < 8 or len(data["skill"]) < 3:
        raise SystemExit("gen-web-data: data material/skill terlalu sedikit")
    if not unsur or not registry:
        raise SystemExit("gen-web-data: data unsur/registry plugin belum lengkap")
    teks = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    (ROOT / "web" / "data.json").write_text(teks, encoding="utf-8")
    print(f"gen-web-data: tulis web/data.json ({len(data['material'])} material, {len(data['skill'])} skill)")


if __name__ == "__main__":
    main()
