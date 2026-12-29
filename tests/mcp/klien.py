#!/usr/bin/env python3
"""Klien MCP tiruan (stdio, JSON-RPC 2.0, framing newline) untuk uji Flowform."""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SERVER = os.path.join(ROOT, "build", "flowformd")

ALAT_WAJIB = [
    "daftar_proyek", "baca_berkas", "tulis_berkas", "bangun", "ukur",
    "periksa", "ekspor", "pratinjau", "atur_param", "daftar_skill", "baca_skill",
]


class KlienMCP:
    def __init__(self, proyek, env=None, server=None, argumen=None):
        self.server = server or SERVER
        cmd = [self.server, "mcp", "--proyek", os.path.abspath(proyek)]
        if argumen:
            cmd = [self.server] + list(argumen)
        e = os.environ.copy()
        if env:
            e.update(env)
        self.proc = subprocess.Popen(
            cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, env=e, cwd=os.path.abspath(proyek),
        )
        self._id = 0
        self.sesi = None

    def kirim_mentah(self, baris):
        if isinstance(baris, str):
            baris = baris.encode("utf-8", "surrogatepass")
        self.proc.stdin.write(baris)
        if not baris.endswith(b"\n"):
            self.proc.stdin.write(b"\n")
        self.proc.stdin.flush()

    def baca(self, timeout=120):
        # baca satu baris respons; None bila EOF
        import select
        fd = self.proc.stdout.fileno()
        buf = b""
        while not buf.endswith(b"\n"):
            r, _, _ = select.select([fd], [], [], timeout)
            if not r:
                raise TimeoutError("timeout menunggu respons MCP")
            ch = os.read(fd, 1)
            if not ch:
                return None
            buf += ch
        return json.loads(buf.decode("utf-8"))

    def kirim(self, obj):
        self.kirim_mentah(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))

    def minta(self, method, params=None, id=None, timeout=120):
        if id is None:
            self._id += 1
            id = self._id
        pesan = {"jsonrpc": "2.0", "id": id, "method": method}
        if params is not None:
            pesan["params"] = params
        self.kirim(pesan)
        return self.baca(timeout)

    def notifikasi(self, method, params=None):
        pesan = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            pesan["params"] = params
        self.kirim(pesan)

    def initialize(self, versi="2025-06-18"):
        r = self.minta("initialize", {
            "protocolVersion": versi,
            "capabilities": {},
            "clientInfo": {"name": "flowform-uji", "version": "0.1"},
        })
        self.notifikasi("notifications/initialized")
        return r

    def panggil(self, nama, argumen=None, timeout=120):
        if argumen is None:
            argumen = {}
        r = self.minta("tools/call", {"name": nama, "arguments": argumen}, timeout=timeout)
        if "error" in r:
            return r
        return r

    def teks_hasil(self, r):
        """Ambil objek JSON dari content[0].text (hasil perangkat)."""
        assert "result" in r, r
        return json.loads(r["result"]["content"][0]["text"])

    def tutup(self):
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=10)
        except Exception:
            self.proc.kill()
            self.proc.wait()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.tutup()


def info(msg):
    print(msg, flush=True)


if __name__ == "__main__":
    print("klien MCP tiruan Flowform; gunakan sebagai modul.")
    sys.exit(0)
