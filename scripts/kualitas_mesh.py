#!/usr/bin/env python3
"""Analisis kualitas mesh objektif (Fase 9 A4).

Pemakaian:
  kualitas_mesh.py <mesh.stl> <mesh.obj> <ukur.json> [resolusi]

Mengukur:
- komponen terhubung (harus 1) dan tepi tak-manifold (harus 0)
- genus (Euler V - E + F = 2 - 2g; botol berpegangan = 1)
- sudut antar-normal SDF tetangga di badan silinder (persentil 95)
- dimensi hasil ukur terhadap @param botol (tinggi, diameter, jari-jari,
  dan tonjolan pegangan) dalam toleransi mm.
"""
import json
import math
import struct
import sys
from collections import defaultdict


def gagal(pesan):
    print(json.dumps({"ok": False, "galat": pesan}, ensure_ascii=False))
    raise SystemExit(1)


def baca_stl(path):
    data = open(path, "rb").read()
    if len(data) < 84:
        gagal("STL terlalu pendek")
    n = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + 50 * n:
        gagal(f"ukuran STL {len(data)} != 84+50*{n}")
    tris = []
    off = 84
    for _ in range(n):
        v = struct.unpack_from("<12f", data, off)
        off += 50
        tris.append((v[3:6], v[6:9], v[9:12]))
    return tris


def analisis_topolgi(tris):
    vid = {}
    verts = []
    faces = []

    def idx(p):
        k = (round(p[0], 4), round(p[1], 4), round(p[2], 4))
        if k not in vid:
            vid[k] = len(verts)
            verts.append(p)
        return vid[k]

    for a, b, c in tris:
        faces.append((idx(a), idx(b), idx(c)))
    par = list(range(len(verts)))

    def find(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    def uni(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            par[rb] = ra

    edges = defaultdict(int)
    for a, b, c in faces:
        for u, v in ((a, b), (b, c), (c, a)):
            uni(u, v)
            edges[(u, v) if u < v else (v, u)] += 1
    komponen = len({find(i) for i in range(len(verts))})
    tak_manifold = sum(1 for v in edges.values() if v != 2)
    chi = len(verts) - len(edges) + len(faces)
    genus = (2 - chi) / 2.0 if komponen == 1 and tak_manifold == 0 else None
    return len(verts), len(faces), komponen, tak_manifold, genus


def baca_obj_normals(path):
    vs, ns, faces = [], [], []
    for line in open(path, encoding="utf-8", errors="replace"):
        if line.startswith("v "):
            p = line.split()
            vs.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vn "):
            p = line.split()
            ns.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("f "):
            p = line.split()
            faces.append([int(x.split("//")[0]) - 1 for x in p[1:4]])
    if not ns:
        gagal("OBJ tidak memuat vn (normal gradien SDF belum ada)")
    for i, n in enumerate(ns):
        if abs(math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) - 1.0) > 1e-3:
            gagal(f"vn #{i} tidak satuan")
    return vs, ns, faces


def sudut_normal_badan(vs, ns, faces, r_badan, h_badan):
    sel = set()
    for i, (x, y, z) in enumerate(vs):
        rad = math.hypot(x, y)
        # Badan silinder murni: di atas fillet dasar (z>8) dan di luar
        # daerah tempel pegangan (35.5..89.5).
        if abs(rad - r_badan) < 1.0 and ((8.0 < z < 33.0) or (96.0 < z < h_badan - 5.0)):
            sel.add(i)
    adj = defaultdict(set)
    for a, b, c in faces:
        for u, v in ((a, b), (b, c), (c, a)):
            if u in sel and v in sel:
                adj[u].add(v)
                adj[v].add(u)
    sudut = []
    for u in sel:
        for v in adj[u]:
            if v <= u:
                continue
            d = sum(ns[u][k] * ns[v][k] for k in range(3))
            d = max(-1.0, min(1.0, d))
            sudut.append(math.degrees(math.acos(d)))
    if not sudut:
        gagal("tidak ada sampel normal badan")
    sudut.sort()
    return len(sel), len(sudut), sudut[int(0.95 * (len(sudut) - 1))], sudut[-1]


def main():
    if len(sys.argv) < 4:
        gagal("pemakaian: kualitas_mesh.py <mesh.stl> <mesh.obj> <ukur.json> [resolusi]")
    stl, obj, ukur_path = sys.argv[1], sys.argv[2], sys.argv[3]
    res = int(sys.argv[4]) if len(sys.argv) > 4 else 64
    tris = baca_stl(stl)
    nv, nf, komponen, tak_manifold, genus = analisis_topolgi(tris)
    vs, ns, faces = baca_obj_normals(obj)
    if len(vs) != nv:
        gagal(f"jumlah titik OBJ {len(vs)} != STL {nv}")
    nsel, nedge, p95, pmax = sudut_normal_badan(vs, ns, faces, 36.5, 125.0)
    ambang_p95 = 7.0 if res <= 64 else (5.0 if res <= 96 else 3.5)
    d = json.load(open(ukur_path))
    m = d["metrik"]
    bb = m["kotak_pembatas_mm"]
    tinggi = bb["maks"]["z"] - bb["min"]["z"]
    lebar_y = bb["maks"]["y"] - bb["min"]["y"]
    min_x = bb["min"]["x"]
    maks_x = bb["maks"]["x"]
    # @param bawaan examples/botol.alir
    harap = {
        "tinggi": 125.0 + 35.0 + 25.0,
        "diameter_badan": 2.0 * 36.5,
        "radius_min_x": -36.5,
        "maks_x_pegangan": 36.5 + 20.0 + 7.0,
    }
    tol = 0.6
    cek = {
        "komponen_1": komponen == 1,
        "tanpa_tepi_tak_manifold": tak_manifold == 0,
        "genus_1": genus == 1.0,
        "normal_satuan": True,
        "normal_p95_di_bawah_ambang": p95 < ambang_p95,
        "tinggi_sesuai_param": abs(tinggi - harap["tinggi"]) <= tol,
        "diameter_badan_sesuai_param": abs(lebar_y - harap["diameter_badan"]) <= tol,
        "radius_badan_sesuai_param": abs(min_x - harap["radius_min_x"]) <= tol,
        "pegangan_sesuai_param": abs(maks_x - harap["maks_x_pegangan"]) <= tol,
    }
    lulus = all(cek.values())
    hasil = {
        "ok": lulus,
        "resolusi": res,
        "titik": nv, "segitiga": nf,
        "komponen": komponen,
        "tepi_tak_manifold": tak_manifold,
        "genus": genus,
        "normal_sampel_titik": nsel,
        "normal_sampel_tepi": nedge,
        "normal_p95_derajat": round(p95, 4),
        "normal_maks_derajat": round(pmax, 4),
        "ambang_p95_derajat": ambang_p95,
        "dimensi": {
            "tinggi_mm": round(tinggi, 4),
            "lebar_y_mm": round(lebar_y, 4),
            "min_x_mm": round(min_x, 4),
            "maks_x_mm": round(maks_x, 4),
            "harapan": harap,
            "toleransi_mm": tol,
        },
        "cek": cek,
    }
    print(json.dumps(hasil, ensure_ascii=False))
    if not lulus:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
