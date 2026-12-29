#!/usr/bin/env python3
"""Uji API cangkang HTTP Flowform Fase 2 (tanpa browser).

Menjalankan build/flowformd --root . --port 0, lalu menguji:
- penyajian UI statis & data.json;
- /api/proyek, /api/param GET/POST (tulis ulang literal @param), /api/pantau;
- /api/ukur, /api/bangun, /api/mesh, /api/ekspor, /api/unduh;
- metrik /api/ukur == `bin/flowform ukur` (sumber sama);
- keamanan jalur: ../, absolut, tautan simbolik keluar, traversal statis;
- batas ukuran body & JSON rusak.
"""
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SERVER = ROOT / "build" / "flowformd"
WORK = ROOT / ".flowform" / "ui-test"
DESAIN = ".flowform/ui-test/braket.alir"
DESAIN_ABS = ROOT / DESAIN
TOKEN = None


def gagal(msg):
    print(f"ui-api: GAGAL: {msg}", file=sys.stderr)
    sys.exit(1)


def req(url_base, method, path, body=None, raw_body=None, timeout=180,
        headers=None, content_type="application/json", kirim_token=True):
    parsed = urllib.parse.urlparse(url_base)
    conn = http.client.HTTPConnection(parsed.hostname, parsed.port, timeout=timeout)
    hdrs_kirim = {}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        if content_type is not None:
            hdrs_kirim["Content-Type"] = content_type
    elif raw_body is not None:
        data = raw_body if isinstance(raw_body, bytes) else raw_body.encode()
        if content_type is not None:
            hdrs_kirim["Content-Type"] = content_type
    elif content_type is not None and method in ("POST", "PUT"):
        hdrs_kirim["Content-Type"] = content_type
    if headers:
        hdrs_kirim.update(headers)
    if kirim_token and TOKEN and method not in ("GET", "HEAD"):
        if not any(k.lower() == "x-flowform-token" for k in hdrs_kirim):
            hdrs_kirim["X-Flowform-Token"] = TOKEN
    conn.request(method, path, body=data, headers=hdrs_kirim)
    r = conn.getresponse()
    raw = r.read()
    status = r.status
    hdrs = dict(r.getheaders())
    conn.close()
    return status, hdrs, raw


def req_json(url_base, method, path, body=None, expect=200):
    status, hdrs, raw = req(url_base, method, path, body)
    if status != expect:
        gagal(f"{method} {path}: HTTP {status} != {expect}; body={raw[:300]!r}")
    try:
        return json.loads(raw)
    except Exception as e:
        gagal(f"{method} {path}: bukan JSON: {e}; {raw[:200]!r}")


def main():
    if not SERVER.is_file():
        gagal("build/flowformd belum dibangun (make shell)")
    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True)

    # salin desain uji dengan jalur impor disesuaikan
    src = (ROOT / "examples" / "braket.alir").read_text(encoding="utf-8")
    src = src.replace('impor "../lib/ff_alir.alir";', 'impor "../../lib/ff_alir.alir";', 1)
    DESAIN_ABS.write_text(src, encoding="utf-8")
    asli = DESAIN_ABS.read_text(encoding="utf-8")
    # Jangan kotori/tinggalkan kanvas graf pengguna saat pengujian.
    scratch = ROOT / ".flowform" / "graf.alir"
    scratch_lama = scratch.read_bytes() if scratch.is_file() else None

    env = dict(os.environ)
    proc = subprocess.Popen(
        [str(SERVER), "--root", str(ROOT), "--port", "0"],
        cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    try:
        baris = proc.stdout.readline().strip()
        if not baris.startswith("FLOWFORM_URL="):
            err = proc.stderr.read() if proc.poll() is not None else ""
            gagal(f"server tidak mencetak FLOWFORM_URL: {baris!r} err={err[:300]!r}")
        base = baris.split("=", 1)[1].rstrip("/")
        print("ui-api: server", base)
        global TOKEN
        st0, hdr0, html0 = req(base, "GET", "/")
        assert st0 == 200, (st0, html0[:100])
        mt = re.search(rb'<meta name="flowform-token" content="([0-9a-f]{64})">', html0)
        assert mt is not None, "token sesi tidak disuntikkan ke index.html"
        TOKEN = mt.group(1).decode()
        assert TOKEN.encode() not in req(base, "GET", "/app.js")[2], "token tidak boleh bocor ke app.js"

        # 1) statis
        st, hdr, raw = req(base, "GET", "/")
        assert st == 200 and b"<title>Flowform" in raw and b"Parametric Inspector" in raw, (st, raw[:100])
        st, hdr, raw = req(base, "GET", "/style.css")
        assert st == 200 and b"--accent" in raw
        assert b"fonts/Inter-Regular.ttf" in raw and b"fonts/JetBrainsMono-Regular.ttf" in raw, "style.css harus memuat font lokal"
        for warna_tombol in (b"#24272E", b"#353942", b"#E2E8F0", b"#2563EB", b"#1D4ED8", b"#3B82F6"):
            assert warna_tombol in raw, ("gaya tombol sekunder/utama hilang", warna_tombol)
        assert b"fonts.googleapis.com" not in req(base, "GET", "/")[2], "index.html tidak boleh memuat Google Fonts"
        for font_name in ("Inter-Regular.ttf", "Inter-SemiBold.ttf", "JetBrainsMono-Regular.ttf"):
            st, hdr, raw = req(base, "GET", "/fonts/" + font_name)
            assert st == 200 and len(raw) > 100000, (font_name, st, len(raw))
            assert "font/ttf" in hdr.get("Content-Type", "").lower(), (font_name, hdr.get("Content-Type"))
        html = req(base, "GET", "/")[2]
        assert b'id="pane-chat"' in html and b'id="chat-config"' in html and b'id="chat-form"' in html, "panel chat BYOK hilang"
        assert b"panel-copy" not in html and b'id="sim-desc"' not in html, "paragraf deskripsi panjang panel kiri masih ada"
        assert html.count(b"btn-primary") == 1 and b'class="btn btn-primary" id="btn-generate"' in html, "btn-primary hanya untuk Generate Mesh"
        st, hdr, raw = req(base, "GET", "/app.js")
        assert st == 200 and b"three.module.min.js" in raw and b"/api/graf" in raw
        assert b"./sim-inti.js" in raw and b"langkahPartikel" in raw, "app.js harus memakai web/sim-inti.js"
        assert b"flowform.byok.v1" in raw and b"/chat/completions" in raw, "klien BYOK chat hilang dari app.js"
        assert b"/api/bahan" in raw and b"parseAksiChat" in raw and b"eksekusiAksiChat" in raw, "eksekusi aksi desain chat hilang dari app.js"
        assert b"CLAY_3D" in raw and b"0x9CA3AF" in raw, "clay shading Artistik hilang dari app.js"
        assert b"rgba(22, 24, 29, 0.706)" in raw and b"#2D3139" in raw, "gaya kotak label dimensi T/P/L lama"
        assert b"formatLabelParam" in raw and b"perbaruiLabelDimensi" in raw, "humanizer label / offset label dimensi hilang"
        st, hdr, raw = req(base, "GET", "/sim-inti.js")
        assert st == 200 and b"export function langkahPartikel" in raw and "javascript" in hdr.get("Content-Type", "").lower(), (st, hdr)
        assert b'id="graph-apply"' in req(base, "GET", "/")[2], "tombol Terapkan ke Kanvas hilang"
        assert b'id="graph-kanvas-status"' in req(base, "GET", "/")[2], "status kanvas graf hilang"
        st, hdr, raw = req(base, "GET", "/vendor/three.module.min.js")
        assert st == 200 and len(raw) > 500000, len(raw)
        d = req_json(base, "GET", "/data.json")
        assert len(d["material"]) >= 8 and len(d["skill"]) >= 3, d
        # Fase 5: dataset unsur periodik lengkap + metadata sumber/lisensi.
        assert d["unsur_status"].startswith("Tersedia") and len(d["unsur"]) == 118, len(d["unsur"])
        assert [u["nomor"] for u in d["unsur"]] == list(range(1, 119)), "nomor unsur harus 1..118 berurutan"
        for u in d["unsur"]:
            for k in ("nomor", "simbol", "nama", "kategori", "massa_atom"):
                assert u.get(k) not in (None, ""), (k, u.get("nomor"))
        um = d["unsur_meta"]
        assert um["lisensi"] == "PublicDomain" and "pubchem.ncbi.nlm.nih.gov" in um["sumber"], um
        # Fase 7: registry plugin komunitas + modul ES lokal dapat disajikan.
        reg = d["registry"]
        assert d["registry_status"].startswith("Tersedia") and reg and len(reg["plugin"]) >= 4, reg
        ids = {p["id"] for p in reg["plugin"]}
        assert {"busur-listrik", "referensi-mekanik", "simulasi-vortex", "referensi-wadah"} <= ids, ids
        for p in reg["plugin"]:
            for k in ("id", "nama", "versi", "penulis", "kategori", "deskripsi", "berkas"):
                assert p.get(k), (p.get("id"), k)
            berkas = p["berkas"]
            assert berkas.startswith("./community/plugins/") and berkas.endswith(".js") and ".." not in berkas, berkas
            st, hdr, js = req(base, "GET", "/" + berkas[2:])
            assert st == 200 and b"export default" in js and b"aktifkan" in js, (berkas, st, js[:80])
            assert "javascript" in hdr.get("Content-Type", "").lower(), (berkas, hdr.get("Content-Type"))
        st, hdr, raw = req(base, "GET", "/community/index.json")
        assert st == 200 and [p["id"] for p in json.loads(raw)["plugin"]] == [p["id"] for p in reg["plugin"]]

        # 1b) /api/modul: registry modul Alir murni (ADR 0005) memakai penyaring
        # bersama shell/flowform_murni.c — token terlarang ditolak, komentar/string lolos.
        md = req_json(base, "GET", "/api/modul")
        assert md["ok"] and md["ditolak"] == [], md
        nama_modul = {m["nama"]: m for m in md["modul"]}
        assert {"alat-ukur", "profil"} <= set(nama_modul), nama_modul
        for m in md["modul"]:
            assert m["berkas"].startswith("modul/") and m["murni"] is True and len(m["hash"]) == 64, m
        kotor = ROOT / "modul" / "_uji-kotor.alir"
        try:
            kotor.write_text(
                "# komentar menyebut ambil_env dan tulis_file (harus lolos)\n"
                'publik fungsi uji_teks() -> int { state s: int = 1; /* baca_file */ kembali s; }\n'
                "publik fungsi uji_ambil() -> int { kembali ambil_env(0); }\n",
                encoding="utf-8",
            )
            md2 = req_json(base, "GET", "/api/modul")
            assert {m["nama"] for m in md2["modul"]} == set(nama_modul), md2["modul"]
            assert len(md2["ditolak"]) == 1, md2["ditolak"]
            dk = md2["ditolak"][0]
            assert dk["berkas"] == "modul/_uji-kotor.alir" and dk["token"] == "ambil_env" and dk["baris"] == 3, dk
        finally:
            kotor.unlink(missing_ok=True)
        print("ui-api: statis + data.json + plugin komunitas + /api/modul murni OK")

        # 2) proyek
        p = req_json(base, "GET", "/api/proyek")
        assert p["ok"] and any(x["path"] == "examples/braket.alir" for x in p["desain"]), p
        assert any(x["path"] == "examples/botol.alir" for x in p["desain"]), p
        print("ui-api: /api/proyek OK")

        # 3) param GET
        pr = req_json(base, "GET", "/api/param?desain=" + urllib.parse.quote(DESAIN))
        assert pr["ok"] and pr["desain"] == DESAIN
        nama = [x["nama"] for x in pr["params"]]
        assert nama == ["panjang", "lebar", "tebal", "tinggi", "radius_lubang"], nama
        pj = pr["params"][0]
        assert pj["nilai"] == 80 and pj["min"] == 40 and pj["maks"] == 160 and pj["satuan"] == "mm", pj
        assert pr["sumber"] == asli and pr["ukuran"] == len(asli.encode()), (pr["ukuran"], len(asli))
        print("ui-api: /api/param GET OK")

        # 4) param POST tulis ulang literal
        r = req_json(base, "POST", "/api/param", {"desain": DESAIN, "nama": "panjang", "nilai": 95})
        assert r["ok"] and r["nilai"] == 95.0 and r["params"][0]["nilai"] == 95, r
        teks = DESAIN_ABS.read_text(encoding="utf-8")
        assert "state panjang: float = 95.0;" in teks and "# @param panjang min=40 maks=160 langkah=1 satuan=mm grup=pelat" in teks
        assert teks.replace("state panjang: float = 95.0;", "state panjang: float = 80.0;", 1) == asli, "ubah selain literal!"
        r = req_json(base, "POST", "/api/param", {"desain": DESAIN, "nama": "tebal", "nilai": 6.5})
        assert "state tebal: float = 6.5;" in DESAIN_ABS.read_text(encoding="utf-8")
        # di luar rentang
        st, hdr, raw = req(base, "POST", "/api/param", {"desain": DESAIN, "nama": "panjang", "nilai": 999})
        assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_RENTANG_PARAM", (st, raw)
        assert "state panjang: float = 95.0;" in DESAIN_ABS.read_text(encoding="utf-8")
        st, hdr, raw = req(base, "POST", "/api/param", {"desain": DESAIN, "nama": "tidak_ada", "nilai": 1})
        assert st == 404 and json.loads(raw)["galat"]["kode"] == "E_PARAM_TIDAK_ADA", (st, raw)
        st, hdr, raw = req(base, "POST", "/api/param", raw_body='{"desain":"%s","nama":"panjang","nilai":"abc"}' % DESAIN)
        assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_JSON", (st, raw)
        # kembalikan ke nilai asli
        req_json(base, "POST", "/api/param", {"desain": DESAIN, "nama": "panjang", "nilai": 80})
        req_json(base, "POST", "/api/param", {"desain": DESAIN, "nama": "tebal", "nilai": 6})
        assert DESAIN_ABS.read_text(encoding="utf-8") == asli, "berkas uji tidak kembali identik"
        print("ui-api: /api/param POST (tulis ulang literal + validasi) OK")

        # 4b) bahan POST tulis ulang literal ff_bahan("...") (dipakai aksi chat BYOK)
        rb = req_json(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET"})
        assert rb["ok"] and rb["bahan"] == "PET" and len(rb["hash"]) == 64, rb
        assert 'ff_bahan("PET");' in DESAIN_ABS.read_text(encoding="utf-8")
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET", "hash_diharapkan": "0" * 64})
        assert st == 409 and json.loads(raw)["galat"]["kode"] == "E_KONFLIK", (st, raw)
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "plastik-asing"})
        assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_BAHAN", (st, raw)
        rb2 = req_json(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "aluminium", "hash_diharapkan": rb["hash"]})
        assert rb2["ok"] and rb2["bahan"] == "aluminium", rb2
        assert 'ff_bahan("aluminium");' in DESAIN_ABS.read_text(encoding="utf-8")
        assert DESAIN_ABS.read_text(encoding="utf-8") == asli, "berkas uji tidak kembali identik setelah /api/bahan"
        print("ui-api: /api/bahan POST (ganti bahan kanonik + validasi) OK")

        # 5) pantau
        pn = req_json(base, "GET", "/api/pantau?desain=" + urllib.parse.quote(DESAIN))
        stat = DESAIN_ABS.stat()
        assert pn["ok"] and pn["ukuran"] == stat.st_size and pn["mtime"] > 0, pn
        print("ui-api: /api/pantau OK")

        # 6) ukur == CLI
        u = req_json(base, "POST", "/api/ukur", {"desain": DESAIN, "resolusi": 32})
        assert u["ok"] and u["mesh"]["tertutup"] and u["resolusi"] == 32, u
        cli = subprocess.run(
            [str(ROOT / "bin" / "flowform"), "ukur", DESAIN, "--resolusi", "32"],
            cwd=ROOT, capture_output=True, text=True, timeout=300,
        )
        assert cli.returncode == 0, cli.stderr[:300]
        cj = json.loads(cli.stdout)
        for k in ("volume_mm3", "massa_g", "luas_permukaan_mm2", "tebal_dinding_min_mm"):
            assert abs(u["metrik"][k] - cj["metrik"][k]) < 1e-9, (k, u["metrik"][k], cj["metrik"][k])
        assert u["mesh"]["segitiga"] == cj["mesh"]["segitiga"], (u["mesh"], cj["mesh"])
        print("ui-api: /api/ukur == bin/flowform ukur OK")

        # 7) bangun + mesh
        b = req_json(base, "POST", "/api/bangun", {"desain": DESAIN, "resolusi": 32})
        assert b["ok"] and b["mesh"]["tertutup"], b
        assert b["berkas"]["format"] == "stl" and b["berkas"]["byte"] > 84, b["berkas"]
        st, hdr, raw = req(base, "GET", "/api/mesh")
        assert st == 200 and len(raw) == b["berkas"]["byte"], (st, len(raw), b["berkas"])
        import struct
        nt = struct.unpack_from("<I", raw, 80)[0]
        assert nt == b["mesh"]["segitiga"], (nt, b["mesh"])
        st, hdr, nraw = req(base, "GET", "/api/normal")
        assert st == 200 and nraw[:8] == b"FFNRM1\x00\x00", (st, nraw[:8])
        assert struct.unpack_from("<I", nraw, 8)[0] == nt and len(nraw) == 12 + nt * 36, (nt, len(nraw))
        print("ui-api: /api/bangun + /api/mesh + /api/normal OK")

        # 8) ekspor + unduh
        for fmt, nama_file, magic in [("glb", "mesh.glb", b"glTF"), ("obj", "mesh.obj", b"# Flowform")]:
            e = req_json(base, "POST", "/api/ekspor", {"desain": DESAIN, "resolusi": 32, "format": fmt})
            assert e["ok"] and e["berkas"]["format"] == fmt and e["berkas"]["byte"] > 100, e
            f = ROOT / ".flowform" / "ui" / "ekspor" / nama_file
            assert f.is_file() and f.read_bytes()[:len(magic)] == magic, (f, f.exists())
            st, hdr, raw = req(base, "GET", "/api/unduh?format=" + fmt)
            assert st == 200 and len(raw) == e["berkas"]["byte"] and raw[:len(magic)] == magic, (st, len(raw))
            assert "attachment" in hdr.get("Content-Disposition", ""), hdr
            if fmt == "glb":
                # validasi struktur GLB dengan pembaca uji repo
                v = subprocess.run([sys.executable, str(ROOT / "scripts" / "validasi_ekspor.py"), "glb", str(f)],
                                   capture_output=True, text=True)
                assert v.returncode == 0 and json.loads(v.stdout)["ok"], v.stdout + v.stderr
        print("ui-api: /api/ekspor + /api/unduh OK")

        # 8b) /api/graf: kanvas Graf Node dua arah (kode generator tervalidasi)
        kode_graf = '''# Dihasilkan oleh Node Graph Flowform
impor "../lib/ff_alir.alir";

ff_bahan("PET");

# @param n_n1_w min=1 maks=500 langkah=0.5 satuan=mm grup=graf-n1
state n_n1_w: float = 60.00;
# @param n_n1_d min=1 maks=500 langkah=0.5 satuan=mm grup=graf-n1
state n_n1_d: float = 40.00;
# @param n_n1_h min=1 maks=500 langkah=0.5 satuan=mm grup=graf-n1
state n_n1_h: float = 30.00;
state n_n1: int = ff_sdf_kotak(0.0, 0.0, n_n1_h * 0.5, n_n1_w * 0.5, n_n1_d * 0.5, n_n1_h * 0.5);

ff_bentuk(n_n1);
keluar(ff_cli_main());'''
        g = req_json(base, "POST", "/api/graf", {"kode": kode_graf, "resolusi": 24})
        assert g["ok"] and g["mesh"]["tertutup"] and g["mesh"]["segitiga"] > 0, g
        assert scratch.read_text(encoding="utf-8") == kode_graf
        gp = req_json(base, "GET", "/api/param?desain=" + urllib.parse.quote(".flowform/graf.alir"))
        assert [x["nama"] for x in gp["params"]] == ["n_n1_w", "n_n1_d", "n_n1_h"], gp["params"]
        assert [x["nilai"] for x in gp["params"]] == [60, 40, 30], gp["params"]
        # Slider kanvas → tulis ulang literal @param di .flowform/graf.alir
        rp = req_json(base, "POST", "/api/param", {"desain": ".flowform/graf.alir", "nama": "n_n1_w", "nilai": 75.5})
        assert rp["ok"] and "state n_n1_w: float = 75.5;" in scratch.read_text(encoding="utf-8")
        # Slider → node: kode generator baru dengan nilai sama diterima kanvas.
        kode_graf2 = kode_graf.replace("state n_n1_w: float = 60.00;", "state n_n1_w: float = 75.50;")
        g2 = req_json(base, "POST", "/api/graf", {"kode": kode_graf2, "resolusi": 24})
        assert g2["ok"] and g2["mesh"]["tertutup"], g2
        gp2 = req_json(base, "GET", "/api/param?desain=" + urllib.parse.quote(".flowform/graf.alir"))
        assert gp2["params"][0]["nilai"] == 75.5, gp2["params"]
        st, hdr, raw = req(base, "GET", "/api/mesh")
        assert st == 200 and len(raw) > 84, (st, len(raw))
        # Tolak kode di luar whitelist generator (injeksi / API berbahaya).
        for jahat in (
            kode_graf + '\nkeluar(ambil_env("HOME"));',
            kode_graf.replace('ff_bahan("PET");', 'ff_bahan("PET"); tulis_file("/tmp/x", "y");'),
            kode_graf.replace('ff_bahan("PET");', 'ff_bahan("PET\\"); keluar(1); //");'),
            kode_graf + '\nstate x: int = baca_file("README.md");',
            kode_graf.replace('ff_sdf_kotak(0.0, 0.0, n_n1_h * 0.5, n_n1_w * 0.5, n_n1_d * 0.5, n_n1_h * 0.5)', 'panggil_jahat()'),
        ):
            st, hdr, raw = req(base, "POST", "/api/graf", {"kode": jahat, "resolusi": 16})
            assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_GRAF", (st, raw[:200])
        for res, kode_err in ((4, "E_RESOLUSI"), (161, "E_RESOLUSI"), ("24.5", "E_ARGUMEN")):
            st, hdr, raw = req(base, "POST", "/api/graf", {"kode": kode_graf, "resolusi": res})
            assert st == 400 and json.loads(raw)["galat"]["kode"] == kode_err, (res, st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/graf", {"resolusi": 24})
        assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_JSON", (st, raw[:200])
        print("ui-api: /api/graf (kanvas graf dua arah + whitelist) OK")

        # 9) keamanan jalur & batas
        st, hdr, raw = req(base, "GET", "/api/param?desain=" + urllib.parse.quote("../../etc/passwd"))
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_JALUR", (st, raw)
        st, hdr, raw = req(base, "GET", "/api/param?desain=" + urllib.parse.quote("/etc/passwd"))
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_JALUR", (st, raw)
        st, hdr, raw = req(base, "POST", "/api/bangun", {"desain": "../README.md", "resolusi": 16})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_JALUR", (st, raw)
        for path in ("/%2e%2e/README.md", "/../README.md", "/vendor/..%2f..%2fREADME.md"):
            st, hdr, raw = req(base, "GET", path)
            assert st in (403, 404) and b"# Flowform" not in raw, (path, st, raw[:80])
        # tautan simbolik keluar proyek
        luar = ROOT.parent / "flowform-luar-uji.alir"
        luar.write_text("state x: int = 1;\n", encoding="utf-8")
        link = WORK / "tautan.alir"
        try:
            if link.exists() or link.is_symlink():
                link.unlink()
            link.symlink_to(luar)
            st, hdr, raw = req(base, "GET", "/api/param?desain=" + urllib.parse.quote(".flowform/ui-test/tautan.alir"))
            assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_JALUR", (st, raw)
            print("ui-api: tolak tautan simbolik keluar proyek OK")
        except OSError as e:
            print("ui-api: symlink tidak didukung di sini; dilewati:", e)
        finally:
            luar.unlink(missing_ok=True)
        # body terlalu besar
        st, hdr, raw = req(base, "POST", "/api/param", raw_body=b"{" + b" " * 70000 + b"}")
        assert st == 413 and json.loads(raw)["galat"]["kode"] == "E_BODY_BESAR", (st, raw[:120])
        # JSON rusak
        st, hdr, raw = req(base, "POST", "/api/param", raw_body="{rusak")
        assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_JSON", (st, raw)
        # endpoint tidak dikenal
        st, hdr, raw = req(base, "GET", "/api/tidak-ada")
        assert st == 404 and json.loads(raw)["ok"] is False, (st, raw)
        print("ui-api: batas body, JSON rusak, traversal, dan jalur terlarang OK")

        # 10) Keamanan server lokal (Host/Origin/Content-Type/token) + /api/bahan ketat
        port = urllib.parse.urlparse(base).port
        st, hdr, raw = req(base, "GET", "/api/proyek", headers={"Host": "evil.example"})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_HOST", (st, raw[:200])
        st, hdr, raw = req(base, "GET", "/api/proyek", headers={"Host": f"127.0.0.1:{port + 1}"})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_HOST", (st, raw[:200])
        st, hdr, raw = req(base, "GET", "/api/proyek", headers={"Host": f"localhost:{port}"})
        assert st == 200 and json.loads(raw)["ok"], (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET"},
                           headers={"Origin": "https://evil.example"})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_ORIGIN", (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", raw_body=json.dumps({"desain": DESAIN, "bahan": "PET"}),
                           content_type="text/plain")
        assert st == 415 and json.loads(raw)["galat"]["kode"] == "E_CONTENT_TYPE", (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", raw_body=json.dumps({"desain": DESAIN, "bahan": "PET"}),
                           content_type=None, kirim_token=False)
        assert st == 415, (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET"}, kirim_token=False)
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_TOKEN", (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET"},
                           headers={"X-Flowform-Token": "0" * 64})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_TOKEN", (st, raw[:200])
        # jalur sukses dengan Origin milik server sendiri
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "PET"},
                           headers={"Origin": f"http://127.0.0.1:{port}"})
        assert st == 200 and json.loads(raw)["bahan"] == "PET", (st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": DESAIN, "bahan": "aluminium"})
        assert st == 200 and json.loads(raw)["bahan"] == "aluminium", (st, raw[:200])
        # /api/bahan: validasi JSON ketat + batas ukuran
        for bad in (
            "{\"rusak",
            '{"desain":"%s","bahan":"PET"} trailing' % DESAIN,
            '{"desain":"%s","bahan":"PET","tulis_file":"/tmp/x"}' % DESAIN,
            '{"desain":"%s","bahan":123}' % DESAIN,
            '{"desain":"%s","bahan":"PET","bahan":"ABS"}' % DESAIN,
            '{"desain":"%s","bahan":"PET","hash_diharapkan":null}' % DESAIN,
        ):
            st, hdr, raw = req(base, "POST", "/api/bahan", raw_body=bad)
            assert st == 400 and json.loads(raw)["galat"]["kode"] == "E_JSON", (bad[:80], st, raw[:200])
        st, hdr, raw = req(base, "POST", "/api/bahan", {"desain": "../README.md", "bahan": "PET"})
        assert st == 403 and json.loads(raw)["galat"]["kode"] == "E_JALUR", (st, raw[:200])
        besar = json.dumps({"desain": DESAIN, "bahan": "PET", "hash_diharapkan": "a" * 5000})
        st, hdr, raw = req(base, "POST", "/api/bahan", raw_body=besar)
        assert st == 413 and json.loads(raw)["galat"]["kode"] == "E_BODY_BESAR", (st, raw[:200])
        assert DESAIN_ABS.read_text(encoding="utf-8") == asli, "berkas uji berubah setelah uji keamanan /api/bahan"
        print("ui-api: keamanan Host/Origin/Content-Type/token + /api/bahan ketat OK")

        proc.terminate()
        proc.wait(timeout=5)
        sisa_log = (proc.stdout.read() or "") + (proc.stderr.read() or "")
        assert TOKEN not in sisa_log, "token sesi tidak boleh muncul di log server"
        print("ui-api: SEMUA LULUS")
        return 0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        shutil.rmtree(WORK, ignore_errors=True)
        try:
            if scratch_lama is not None:
                scratch.write_bytes(scratch_lama)
            else:
                scratch.unlink(missing_ok=True)
        except OSError:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
