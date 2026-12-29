#!/usr/bin/env python3
"""F3.1 — handshake MCP, tools/list, galat JSON-RPC, notifikasi, id."""
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT

with klien.KlienMCP(ROOT) as k:
    # tools/list sebelum initialize ditolak -32002; ping tetap boleh
    r = k.minta("ping", {})
    assert r.get("result") == {}, r
    r = k.minta("tools/list")
    assert r["error"]["code"] == -32002, r

    r = k.initialize("2025-06-18")
    assert "result" in r, r
    res = r["result"]
    assert res["protocolVersion"] in ("2025-06-18", "2025-11-25"), res
    assert "tools" in res["capabilities"], res
    assert res["serverInfo"]["name"] == "flowform", res
    assert isinstance(res.get("instructions"), str) and "DATA" in res["instructions"], res

    # notifikasi initialized tidak menghasilkan respons; tools/list jawaban berikutnya
    r = k.minta("ping", {})
    assert r.get("result") == {} and r.get("id") == r.get("id"), r

    r = k.minta("tools/list")
    tools = r["result"]["tools"]
    nama = [t["name"] for t in tools]
    assert nama == klien.ALAT_WAJIB, nama
    for t in tools:
        assert t.get("description"), t
        sk = t["inputSchema"]
        assert sk.get("type") == "object" and sk.get("additionalProperties") is False, t["name"]
        assert isinstance(sk.get("properties"), dict), t["name"]
    by = {t["name"]: t["inputSchema"] for t in tools}
    assert by["baca_berkas"]["required"] == ["path"], by["baca_berkas"]
    assert set(by["tulis_berkas"]["required"]) == {"path", "isi"}, by["tulis_berkas"]
    assert by["bangun"]["properties"]["resolusi"]["minimum"] == 16
    assert by["bangun"]["properties"]["resolusi"]["maximum"] == 256
    assert by["ekspor"]["properties"]["format"]["enum"] == ["stl", "stl-ascii", "obj", "glb"]
    assert by["pratinjau"]["properties"] == {} and by["pratinjau"]["additionalProperties"] is False
    assert by["tulis_berkas"]["properties"]["hash_diharapkan"]["pattern"] == "^[0-9a-f]{64}$"

    # tools/call: perangkat tidak dikenal = -32602; dikenal = stub belum_tersedia
    r = k.panggil("tidak_ada", {})
    assert r["error"]["code"] == -32602, r
    r = k.panggil("daftar_proyek", {})
    assert "result" in r and isinstance(r["result"]["content"], list), r
    assert isinstance(r["result"]["isError"], bool), r
    g = k.teks_hasil(r)
    assert "durasi_ms" in g, g

    # params salah tipe
    r = k.minta("tools/call", {"name": "daftar_proyek", "arguments": []})
    assert r["error"]["code"] == -32602, r
    r = k.minta("tools/call", {"name": 5, "arguments": {}})
    assert r["error"]["code"] == -32602, r
    r = k.minta("tools/call", "bukan-objek")
    assert r["error"]["code"] == -32600, r

    # method tidak dikenal, id string dipertahankan
    r = k.minta("tidak/ada", {}, id="abc-1")
    assert r["id"] == "abc-1" and r["error"]["code"] == -32601, r

    # JSON rusak -> parse error id null
    k.kirim_mentah(b"{rusak")
    r = k.baca()
    assert r["id"] is None and r["error"]["code"] == -32700, r

    # batch array ditolak -32600
    k.kirim_mentah('[{"jsonrpc":"2.0","id":1,"method":"ping"}]')
    r = k.baca()
    assert r["id"] is None and r["error"]["code"] == -32600, r

    # invalid request: tanpa method, id dipertahankan bila valid
    k.kirim_mentah('{"jsonrpc":"2.0","id":"x9"}')
    r = k.baca()
    assert r["id"] == "x9" and r["error"]["code"] == -32600, r

    # jsonrpc salah
    k.kirim_mentah('{"jsonrpc":"1.0","id":4,"method":"ping"}')
    r = k.baca()
    assert r["id"] == 4 and r["error"]["code"] == -32600, r

    # notifikasi tak dikenal tidak dibalas
    k.notifikasi("notifications/tidak_ada", {})
    r = k.minta("ping", {}, id=77)
    assert r["id"] == 77 and r["result"] == {}, r

    # id null eksplisit tetap dijawab
    k.kirim_mentah('{"jsonrpc":"2.0","id":null,"method":"ping"}')
    r = k.baca()
    assert r["id"] is None and r["result"] == {}, r

    k.tutup()
    assert k.proc.returncode == 0, ("exit", k.proc.returncode, k.proc.stderr.read())

# bandingkan versi 2025-11-25 diminta -> server boleh menjawab 2025-06-18
with klien.KlienMCP(ROOT) as k2:
    r = k2.initialize("2025-11-25")
    assert r["result"]["protocolVersion"] in ("2025-06-18", "2025-11-25"), r
    r2 = k2.initialize("2099-01-01")
    assert r2["result"]["protocolVersion"] == "2025-06-18", r2

# bin/flowform meneruskan mcp ke build/flowformd
import subprocess
p = subprocess.run([os.path.join(ROOT, "bin", "flowform"), "mcp", "--proyek", ROOT],
                   input=b'{"jsonrpc":"2.0","id":1,"method":"ping"}\n',
                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15)
assert p.returncode == 0, p.stderr
assert json.loads(p.stdout.splitlines()[0])["result"] == {}, p.stdout

print("mcp-uji F3.1: handshake, tools/list, galat JSON-RPC OK")
