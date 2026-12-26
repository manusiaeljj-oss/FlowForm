#!/usr/bin/env python3
"""Fuzz/ketahanan JSON-RPC: baris panjang, JSON bersarang, terpotong,
UTF-8 rusak, id campuran, batch, notifikasi. 0 crash; server tetap hidup."""
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
server = os.environ.get("FLOWFORM_MCP_SERVER") or klien.SERVER

with klien.KlienMCP(ROOT, server=server) as k:
    r = k.initialize("2025-06-18")
    assert "result" in r, r

    kasus = [
        b"{rusak",
        b"[1,2,3]",
        b'"teks"',
        b"null",
        b"true",
        b"123",
        b"{}",
        b'{"jsonrpc":"2.0"}',
        b'{"jsonrpc":"2.0","id":1,"method":123}',
        b'{"jsonrpc":"2.0","id":{"a":1},"method":"ping"}',
        b'{"jsonrpc":"2.0","id":101,"method":"tools/call","params":[]}',
        b'{"jsonrpc":"2.0","id":102,"method":"tools/call","params":{"name":"x","arguments":[]}}',
        b'{"jsonrpc":"2.0","id":"str-id","method":"tidak/ada"}',
        b'{"jsonrpc":"2.0","id":103,"method":"ping","extra":"diabaikan"}',
        b'{"jsonrpc":"2.0","id":104,"method":"ping",}',
        b'{"jsonrpc":"2.0","id":105,"method":"ping"}trailing',
        b'[' * 500,
        b'[' * 500 + b']' * 500,
        (b'{"jsonrpc":"2.0","id":106,"method":"ping","x":' + b'[' * 100 + b']' * 100 + b'}'),
        (b'{"jsonrpc":"2.0","id":107,"method":"ping","x":' + b'[' * 70 + b']' * 70 + b'}'),
        b'\xff\xfe\x00',
        b'{"jsonrpc":"2.0","id":108,"method":"ping","x":"\xff"}',
        b'{"jsonrpc":"2.0","id":109,"method":"ping","x":"\\ud800"}',
        b'{"jsonrpc":"2.0","id":110,"method":"ping","x":"\\ud83d\\ude00"}',
        b'{"jsonrpc":"2.0","id":111,"method":"ping","x":"\\u0000"}',
        b'{"jsonrpc":"2.0","id":112,"method":"ping","x":1e999}',
        b'{"jsonrpc":"2.0","id":1e400,"method":"ping"}',
        b'{"jsonrpc":"2.0","id":113,"method":"ping","x":-0}',
        b'{"jsonrpc":"2.0","id":114,"method":"ping","x":"' + b'a' * 100000 + b'"}',
        b'   ',
    ]
    for b in kasus:
        if b.strip() == b'':
            k.kirim_mentah(b)
            continue
        k.kirim_mentah(b)
        try:
            r = k.baca(timeout=5)
        except Exception as e:
            raise AssertionError("tidak ada respons untuk kasus %r: %s" % (b[:60], e))
        assert isinstance(r, dict), (b[:60], r)
        assert "jsonrpc" in r and ("result" in r or "error" in r), (b[:60], r)

    # baris sangat panjang: 2 MiB string valid -> parse error karena batas 4 MiB? ini < 4 MiB jadi valid request
    besar = b'{"jsonrpc":"2.0","id":200,"method":"ping","x":"' + b'a' * (2 * 1024 * 1024) + b'"}'
    k.kirim_mentah(besar)
    r = k.baca(timeout=15)
    assert r["id"] == 200 and r.get("result") == {}, r

    # baris > 4 MiB harus ditolak parse error dan server tetap hidup
    k.kirim_mentah(b'{"x":"' + b'a' * (4 * 1024 * 1024 + 100) + b'"}')
    r = k.baca(timeout=20)
    assert r["error"]["code"] == -32700, r

    # banyak pesan kecil berturut-turut (id campuran)
    for i in range(100):
        k.kirim({"jsonrpc": "2.0", "id": i if i % 2 == 0 else "id-%d" % i, "method": "ping"})
        r = k.baca(timeout=5)
        harap = i if i % 2 == 0 else "id-%d" % i
        assert r["id"] == harap and r["result"] == {}, (i, r)

    r = k.minta("ping", {}, id="akhir")
    assert r["id"] == "akhir" and r["result"] == {}, r
    k.tutup()
    err = k.proc.stderr.read().decode("utf-8", "replace")
    assert k.proc.returncode == 0, ("exit %s" % k.proc.returncode, err[-500:])
    assert "AddressSanitizer" not in err and "runtime error:" not in err, err[-1000:]

print("mcp-uji fuzz JSON-RPC: 0 crash, server tetap hidup")
