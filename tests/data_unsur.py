#!/usr/bin/env python3
"""Uji dataset unsur periodik + pencatatan sumber/lisensi di docs/.

Memeriksa data/unsur.json secara terstruktur (bukan grep):
- tepat 118 unsur, nomor 1..118 berurutan, simbol unik;
- field wajib ada dengan tipe/nilai yang benar (field numerik boleh null
  untuk unsur yang belum terukur, tetapi kuncinya wajib ada);
- metadata sumber (URL PubChem HTTPS) dan lisensi PublicDomain + tanggal ambil;
- sumber/lisensi dan kelima field metadata tercatat di ADR 0004 bagian 5
  dan baris KELAYAKAN.md.
"""
import copy
import datetime as dt
import json
import math
import re
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "unsur.json"
ADR = ROOT / "docs" / "adr" / "0004-kebijakan-lisensi.md"
KELAYAKAN = ROOT / "docs" / "KELAYAKAN.md"

FIELD_WAJIB = (
    "nomor", "simbol", "nama", "massa_atom", "kategori", "fase",
    "kerapatan_g_cm3", "titik_leleh_K", "titik_didih_K",
    "konfigurasi_elektron", "elektronegativitas", "tahun_ditemukan",
)
FIELD_NUMERIK_BOLEH_NULL = (
    "kerapatan_g_cm3", "titik_leleh_K", "titik_didih_K", "elektronegativitas",
)


class Gagal(AssertionError):
    pass


def pastikan(kond, pesan):
    if not kond:
        raise Gagal(pesan)


def angka_valid(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def validasi_data(doc):
    pastikan(isinstance(doc, dict), "akar data/unsur.json harus objek")
    for k in ("sumber", "sumber_nama", "lisensi", "lisensi_catatan", "diambil"):
        pastikan(isinstance(doc.get(k), str) and doc[k].strip(), f"metadata {k} wajib string tidak kosong")
    u = urllib.parse.urlparse(doc["sumber"])
    pastikan(u.scheme == "https" and u.hostname == "pubchem.ncbi.nlm.nih.gov",
             f"sumber harus URL HTTPS PubChem: {doc['sumber']!r}")
    pastikan(u.path.rstrip("/") == "/rest/pug/periodictable/JSON", f"path sumber PubChem tidak dikenal: {u.path!r}")
    pastikan("PubChem" in doc["sumber_nama"] and ("NIH" in doc["sumber_nama"] or "NLM" in doc["sumber_nama"]),
             f"sumber_nama harus menyebut PubChem + NIH/NLM: {doc['sumber_nama']!r}")
    pastikan(doc["lisensi"] == "PublicDomain", f"lisensi harus PublicDomain: {doc['lisensi']!r}")
    pastikan("PubChem" in doc["lisensi_catatan"] and "prediksi" in doc["lisensi_catatan"].lower(),
             "lisensi_catatan harus mencatat PubChem dan nilai prediksi unsur superberat")
    try:
        dt.date.fromisoformat(doc["diambil"])
    except ValueError as e:
        raise Gagal(f"tanggal diambil bukan ISO YYYY-MM-DD: {doc['diambil']!r}") from e

    unsur = doc.get("unsur")
    pastikan(isinstance(unsur, list), "field unsur harus array")
    pastikan(len(unsur) == 118, f"jumlah unsur {len(unsur)} != 118")
    nomor = [x.get("nomor") if isinstance(x, dict) else None for x in unsur]
    pastikan(nomor == list(range(1, 119)), "nomor unsur harus 1..118 berurutan")
    simbol = set()
    for x in unsur:
        n = x.get("nomor")
        for k in FIELD_WAJIB:
            pastikan(k in x, f"unsur {n}: field wajib {k!r} hilang")
        pastikan(isinstance(x["simbol"], str) and re.fullmatch(r"[A-Z][a-z]?", x["simbol"]),
                 f"unsur {n}: simbol tidak valid {x['simbol']!r}")
        pastikan(x["simbol"] not in simbol, f"simbol ganda: {x['simbol']}")
        simbol.add(x["simbol"])
        pastikan(isinstance(x["nama"], str) and x["nama"].strip(), f"unsur {n}: nama kosong")
        pastikan(angka_valid(x["massa_atom"]) and x["massa_atom"] > 0, f"unsur {n}: massa_atom tidak valid")
        pastikan(isinstance(x["kategori"], str) and x["kategori"].strip(), f"unsur {n}: kategori kosong")
        pastikan(isinstance(x["fase"], str) and x["fase"].strip(), f"unsur {n}: fase kosong")
        pastikan(isinstance(x["konfigurasi_elektron"], str) and x["konfigurasi_elektron"].strip(),
                 f"unsur {n}: konfigurasi_elektron kosong")
        pastikan(isinstance(x["tahun_ditemukan"], str) and x["tahun_ditemukan"].strip(),
                 f"unsur {n}: tahun_ditemukan kosong")
        for k in FIELD_NUMERIK_BOLEH_NULL:
            v = x[k]
            pastikan(v is None or angka_valid(v), f"unsur {n}: {k} harus angka atau null, dapat {v!r}")


def validasi_docs(adr_teks, kelayakan_teks, doc):
    m = re.search(r"^5\.\s+\*\*Dataset unsur periodik\*\*(.*?)(?=^\d+\.\s+\*\*)", adr_teks, re.M | re.S)
    pastikan(m is not None, "ADR 0004 bagian 5 (Dataset unsur periodik) tidak ditemukan")
    bagian = m.group(1)
    for wajib in ("data/unsur.json", "118 unsur", "PubChem Periodic Table", "NIH/NLM",
                  "PublicDomain", *[f"`{k}`" for k in ("sumber", "sumber_nama", "lisensi", "lisensi_catatan", "diambil")]):
        pastikan(wajib in bagian, f"ADR 0004 bagian 5 tidak mencatat {wajib!r}")
    baris = [b for b in kelayakan_teks.splitlines() if b.startswith("| Dataset unsur periodik")]
    pastikan(len(baris) == 1, "baris KELAYAKAN dataset unsur periodik tidak tunggal")
    pastikan("PubChem" in baris[0] and doc["lisensi"] in baris[0],
             "baris KELAYAKAN tidak mencatat sumber PubChem + lisensi PublicDomain")
    pastikan("tests/data_unsur.py" in baris[0] or "tests/web/api.py" in baris[0],
             "baris KELAYAKAN tidak merujuk uji data unsur")


def main():
    doc = json.loads(DATA.read_text(encoding="utf-8"))
    adr_teks = ADR.read_text(encoding="utf-8")
    kelayakan_teks = KELAYAKAN.read_text(encoding="utf-8")
    validasi_data(doc)
    validasi_docs(adr_teks, kelayakan_teks, doc)

    # Bukti uji tidak hampa: dokumen rusak harus ditolak oleh validator yang sama.
    rusak = copy.deepcopy(doc)
    rusak["unsur"][0].pop("massa_atom")
    try:
        validasi_data(rusak)
        raise Gagal("validator menerima unsur tanpa massa_atom")
    except Gagal as e:
        pastikan("massa_atom" in str(e), f"pesan galat validator tidak tepat: {e}")
    rusak = copy.deepcopy(doc)
    rusak["lisensi"] = "MIT"
    try:
        validasi_data(rusak)
        raise Gagal("validator menerima lisensi bukan PublicDomain")
    except Gagal:
        pass
    try:
        validasi_docs(adr_teks.replace("`lisensi_catatan`", "`catatan`"), kelayakan_teks, doc)
        raise Gagal("validator menerima ADR tanpa field lisensi_catatan")
    except Gagal as e:
        pastikan("lisensi_catatan" in str(e), f"pesan galat docs tidak tepat: {e}")

    print(f"data-unsur: OK (118 unsur, field wajib, sumber/lisensi PubChem/PublicDomain tercatat di docs)")


if __name__ == "__main__":
    try:
        main()
    except Gagal as e:
        print(f"data-unsur: GAGAL: {e}", file=sys.stderr)
        sys.exit(1)
