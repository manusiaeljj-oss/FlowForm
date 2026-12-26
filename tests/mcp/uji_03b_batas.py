#!/usr/bin/env python3
"""F3.3 — batas sumber daya: waktu_habis, sibuk, klien putus tanpa anak yatim."""
import fcntl
import json
import os
import shutil
import sys
import tempfile
import threading
import time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import klien

ROOT = klien.ROOT
tmp = tempfile.mkdtemp(prefix="ffmcp-batas-")
try:
    os.makedirs(os.path.join(tmp, "lib"))
    os.makedirs(os.path.join(tmp, "examples"))
    shutil.copy(os.path.join(ROOT, "lib/ff_alir.alir"), os.path.join(tmp, "lib/ff_alir.alir"))
    shutil.copy(os.path.join(ROOT, "examples/braket.alir"), os.path.join(tmp, "examples/braket.alir"))
    open(os.path.join(tmp, "examples/lambat.alir"), "w").write(
        'impor "../lib/ff_alir.alir";\nstate i: int = 0;\nselama (1 == 1) { i = i + 1; }\n'
        'ff_bahan("PET");\nstate akar: int = ff_sdf_bola(0.0, 0.0, 0.0, 10.0);\nff_bentuk(akar);\nkeluar(ff_cli_main());\n')
    lockpath = os.path.join(tmp, ".flowform", "mcp-bangun.lock")

    def kunci_bebas():
        if not os.path.exists(lockpath):
            return True
        fd = os.open(lockpath, os.O_RDWR)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(fd, fcntl.LOCK_UN)
            return True
        except BlockingIOError:
            return False
        finally:
            os.close(fd)

    # A: ukur lambat (timeout 10 dtk). B: panggilan kedua -> sibuk.
    a = klien.KlienMCP(tmp)
    b = klien.KlienMCP(tmp)
    a.initialize()
    b.initialize()
    t0 = time.time()
    a.kirim({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
             "params": {"name": "ukur", "arguments": {"berkas": "examples/lambat.alir", "resolusi": 24}}})
    time.sleep(0.5)
    assert not kunci_bebas(), "kunci bangun seharusnya dipegang proses A"
    rb = b.panggil("ukur", {"berkas": "examples/lambat.alir", "resolusi": 24}, timeout=10)
    db = b.teks_hasil(rb)
    assert rb["result"]["isError"] is True and db["galat"]["kode"] == "sibuk", db
    ra = a.baca(timeout=25)
    selang = time.time() - t0
    da = a.teks_hasil(ra)
    assert ra["result"]["isError"] is True and da["galat"]["kode"] == "waktu_habis", da
    assert 9.0 <= selang <= 20.0, selang
    # server tetap hidup setelah timeout dan kunci dilepas
    ra2 = a.minta("ping", {})
    assert ra2.get("result") == {}, ra2
    time.sleep(0.2)
    assert kunci_bebas(), "kunci bangun tidak dilepas setelah waktu_habis"
    b.tutup()
    a.tutup()
    print("ok    waktu_habis + sibuk + kunci dilepas (%.1fs)" % selang, flush=True)

    # C: klien mengirim panggilan lambat lalu menutup stdin -> server berhenti bersih & anak dibunuh
    c = klien.KlienMCP(tmp)
    c.initialize()
    c.kirim({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
             "params": {"name": "ukur", "arguments": {"berkas": "examples/lambat.alir", "resolusi": 24}}})
    time.sleep(0.7)
    assert not kunci_bebas(), "kunci seharusnya dipegang anak saat klien C aktif"
    tc = time.time()
    c.proc.stdin.close()
    try:
        c.proc.wait(timeout=5)
    except Exception as e:
        raise AssertionError("server tidak berhenti setelah stdin ditutup: %s" % e)
    waktu_henti = time.time() - tc
    assert c.proc.returncode == 0, ("exit", c.proc.returncode, c.proc.stderr.read())
    time.sleep(0.3)
    assert kunci_bebas(), "anak yatim masih memegang kunci setelah klien putus"
    assert waktu_henti < 4.0, "server terlalu lama berhenti: %.2fs" % waktu_henti
    print("ok    klien putus -> server berhenti bersih dalam %.2fs, kunci dilepas" % waktu_henti, flush=True)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("mcp-uji F3.3 batas sumber daya: SEMUA LULUS")
