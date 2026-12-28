#!/usr/bin/env python3
"""Pembaca uji mandiri untuk ekspor Flowform (STL biner/ASCII, OBJ, GLB).

Dipakai tests (unit.sh, e2e.sh). Bukan pemvalidasi glTF resmi; memeriksa
struktur GLB 2.0 minimal: header, chunk JSON/BIN, padding 4 byte, accessor
POSITION float32 + indices uint32, min/max accessor cocok dengan data
float32, indeks valid, dan ukuran buffer konsisten. Batasan ini dicatat di
docs/KELUARAN.md.
"""
import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path


def fail(msg):
    print(json.dumps({"ok": False, "galat": msg}))
    raise SystemExit(1)


def stl_bin(path):
    data = Path(path).read_bytes()
    if len(data) < 84:
        fail("STL terlalu pendek")
    n = struct.unpack_from("<I", data, 80)[0]
    if len(data) != 84 + 50 * n:
        fail(f"ukuran STL {len(data)} != 84+50*{n}")
    tris = []
    off = 84
    for i in range(n):
        vals = struct.unpack_from("<12f", data, off)
        off += 50
        if not all(math.isfinite(v) for v in vals):
            fail(f"nilai tidak terhingga di segitiga {i}")
        tris.append((vals[3:6], vals[6:9], vals[9:12]))
    # tutup & orientasi lewat kunci verteks terkuantisasi
    def key(p):
        return tuple(round(x * 10000) for x in p)
    edges = Counter()
    for a, b, c in tris:
        ka, kb, kc = key(a), key(b), key(c)
        if ka == kb or kb == kc or ka == kc:
            fail("segitiga degenerat di STL")
        edges[(ka, kb)] += 1
        edges[(kb, kc)] += 1
        edges[(kc, ka)] += 1
    closed = True
    for (u, v), cnt in edges.items():
        if cnt != 1 or edges.get((v, u), 0) != 1:
            closed = False
            break
    vol6 = 0.0
    for a, b, c in tris:
        vol6 += (
            a[0] * (b[1] * c[2] - b[2] * c[1])
            + a[1] * (b[2] * c[0] - b[0] * c[2])
            + a[2] * (b[0] * c[1] - b[1] * c[0])
        )
    return {"ok": True, "format": "stl-biner", "segitiga": n, "tertutup": closed,
            "volume_mm3": vol6 / 6.0}


def stl_ascii(path):
    txt = Path(path).read_text(encoding="utf-8", errors="replace")
    lines = [l.strip() for l in txt.splitlines()]
    facets = sum(1 for l in lines if l.startswith("facet normal"))
    verts = sum(1 for l in lines if l.startswith("vertex "))
    ok = txt.lstrip().startswith("solid") and "endsolid" in txt and verts == facets * 3 and facets > 0
    if not ok:
        fail("struktur STL ASCII tidak valid")
    return {"ok": True, "format": "stl-ascii", "segitiga": facets, "vertex": verts}


def obj(path):
    nv = nf = nn = 0
    faces = []
    for l in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        if l.startswith("v "):
            p = l.split()
            if len(p) != 4 or not all(math.isfinite(float(x)) for x in p[1:]):
                fail("baris v tidak valid")
            nv += 1
        elif l.startswith("vn "):
            p = l.split()
            if len(p) != 4 or not all(math.isfinite(float(x)) for x in p[1:]):
                fail("baris vn tidak valid")
            n = [float(x) for x in p[1:]]
            if abs(math.sqrt(sum(x * x for x in n)) - 1.0) > 1e-4:
                fail("vn tidak satuan")
            nn += 1
        elif l.startswith("f "):
            p = l.split()
            if len(p) != 4:
                fail("hanya mendukung f segitiga")
            idx = []
            for tok in p[1:]:
                bagian = tok.split("/")
                if len(bagian) != 3 or bagian[2] == "":
                    fail("f harus berformat v//vn")
                v_i, n_i = int(bagian[0]), int(bagian[2])
                if v_i < 1 or v_i > nv or n_i < 1 or n_i > nn:
                    fail("indeks f/vn tidak valid")
                idx.append(v_i)
            if len(set(idx)) != 3:
                fail("indeks f tidak valid")
            faces.append(idx)
            nf += 1
    if nv == 0 or nf == 0:
        fail("OBJ kosong")
    if nn != nv:
        fail("jumlah vn harus sama dengan jumlah v")
    return {"ok": True, "format": "obj", "titik": nv, "segitiga": nf, "normal": nn}


def glb(path):
    data = Path(path).read_bytes()
    if len(data) < 20:
        fail("GLB terlalu pendek")
    magic, ver, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or ver != 2 or total != len(data):
        fail("header GLB tidak valid")
    off = 12
    chunks = []
    while off < len(data):
        if off + 8 > len(data):
            fail("chunk terpotong")
        clen, ctype = struct.unpack_from("<I4s", data, off)
        off += 8
        if off + clen > len(data) or clen % 4 != 0:
            fail("panjang/padding chunk tidak valid")
        chunks.append((ctype, data[off:off + clen]))
        off += clen
    if len(chunks) < 2 or chunks[0][0] != b"JSON" or chunks[1][0] != b"BIN\x00":
        fail("chunk JSON/BIN tidak ditemukan")
    jtxt = chunks[0][1].decode("utf-8")
    try:
        doc = json.loads(jtxt)
    except Exception as e:
        fail(f"JSON glTF tidak valid: {e}")
    if jtxt.rstrip(" ") != jtxt.rstrip():
        fail("padding JSON bukan spasi")
    binb = chunks[1][1]
    if doc.get("asset", {}).get("version") != "2.0":
        fail("asset.version bukan 2.0")
    if len(doc.get("buffers", [])) != 1:
        fail("harus satu buffer")
    blen = doc["buffers"][0]["byteLength"]
    if blen > len(binb):
        fail("byteLength buffer melebihi chunk BIN")
    prim = doc["meshes"][0]["primitives"][0]
    if prim.get("mode", 4) != 4:
        fail("mode bukan TRIANGLES")
    acc = doc["accessors"]
    bv = doc["bufferViews"]
    pos_a = acc[prim["attributes"]["POSITION"]]
    idx_a = acc[prim["indices"]]
    if pos_a["componentType"] != 5126 or pos_a["type"] != "VEC3":
        fail("POSITION bukan float32 VEC3")
    if idx_a["componentType"] != 5125 or idx_a["type"] != "SCALAR":
        fail("indices bukan uint32 SCALAR")
    pv = bv[pos_a["bufferView"]]
    iv = bv[idx_a["bufferView"]]
    poff = pv.get("byteOffset", 0)
    ioff = iv.get("byteOffset", 0)
    nvp, nvi = pos_a["count"], idx_a["count"]
    if pv["byteLength"] != nvp * 12 or iv["byteLength"] != nvi * 4:
        fail("byteLength bufferView tidak cocok")
    if poff + nvp * 12 > blen or ioff + nvi * 4 > blen:
        fail("bufferView keluar buffer")
    if poff % 4 or ioff % 4:
        fail("byteOffset tidak 4-byte aligned")
    pos = []
    for i in range(nvp):
        p = struct.unpack_from("<3f", binb, poff + i * 12)
        if not all(math.isfinite(v) for v in p):
            fail("posisi tidak terhingga")
        pos.append(p)
    nidx = struct.unpack_from(f"<{nvi}I", binb, ioff)
    if nvi % 3 != 0 or any(i >= nvp for i in nidx):
        fail("indeks tidak valid")
    for ax in range(3):
        amin = min(p[ax] for p in pos)
        amax = max(p[ax] for p in pos)
        if struct.pack("<f", amin) != struct.pack("<f", pos_a["min"][ax]) or struct.pack("<f", amax) != struct.pack("<f", pos_a["max"][ax]):
            fail(f"min/max accessor sumbu {ax} tidak cocok data float32")
    normal_ok = False
    if "NORMAL" in prim["attributes"]:
        nrm_a = acc[prim["attributes"]["NORMAL"]]
        if nrm_a["componentType"] != 5126 or nrm_a["type"] != "VEC3" or nrm_a["count"] != nvp:
            fail("NORMAL bukan float32 VEC3 dengan jumlah sama dengan POSITION")
        nv_bv = bv[nrm_a["bufferView"]]
        noff = nv_bv.get("byteOffset", 0)
        if nv_bv["byteLength"] != nvp * 12 or noff + nvp * 12 > blen or noff % 4:
            fail("bufferView NORMAL tidak valid")
        for i in range(nvp):
            n = struct.unpack_from("<3f", binb, noff + i * 12)
            if not all(math.isfinite(v) for v in n):
                fail("normal tidak terhingga")
            if abs(math.sqrt(sum(v * v for v in n)) - 1.0) > 1e-3:
                fail(f"normal titik {i} tidak satuan")
        normal_ok = True
    return {
        "ok": True, "format": "glb", "titik": nvp, "segitiga": nvi // 3,
        "normal": normal_ok,
        "min": [min(p[i] for p in pos) for i in range(3)],
        "max": [max(p[i] for p in pos) for i in range(3)],
    }


def main():
    if len(sys.argv) != 3:
        print("pemakaian: validasi_ekspor.py <stl-bin|stl-ascii|obj|glb> <berkas>", file=sys.stderr)
        return 2
    mode, path = sys.argv[1], sys.argv[2]
    fn = {"stl-bin": stl_bin, "stl-ascii": stl_ascii, "obj": obj, "glb": glb}.get(mode)
    if fn is None:
        fail(f"mode tidak dikenal: {mode}")
    res = fn(path)
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
