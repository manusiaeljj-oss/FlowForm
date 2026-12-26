#!/bin/sh
# Rakit inti Flowform menjadi satu modul Alir: lib/ff_alir.alir.
# Alasan: Alir 3.7.1 punya bug E2006 untuk panggilan fungsi lintas modul
# transitif (lihat docs/ALIR-FEEDBACK.md A2); satu modul menghindarinya dan
# sekaligus memungkinkan desain mengimpor satu berkas.
# Pemakaian: scripts/gabung-inti.sh [--check]
set -eu
cd "$(dirname "$0")/.."
out="lib/ff_alir.alir"
tmp="${TMPDIR:-/tmp}/ff_alir.$$"
mkdir -p "$(dirname "$tmp")" 2>/dev/null || true
{
    echo "# DIBANGKITKAN oleh scripts/gabung-inti.sh — jangan edit manual."
    echo "# Sumber: lib/src/*.alir + lib/json/json.alir (MIT, lihat lib/json/LICENSE)."
    echo "# Alir 3.7.1: satu modul untuk menghindari bug E2006 impor transitif"
    echo "# (docs/ALIR-FEEDBACK.md A2)."
    echo ""
    for f in lib/src/10_geom.alir lib/src/20_material.alir lib/json/json.alir \
             lib/src/40_mc_tabel.alir lib/src/50_mesh.alir lib/src/60_ekspor.alir \
             lib/src/70_facade.alir lib/src/80_cli.alir; do
        [ -f "$f" ] || continue
        echo ""
        echo "# ===== $f ====="
        cat "$f"
        echo ""
    done
} > "$tmp"
if [ "${1:-}" = "--check" ]; then
    if cmp -s "$tmp" "$out"; then
        rm -f "$tmp"
        echo "gabung-inti: $out mutakhir"
        exit 0
    fi
    rm -f "$tmp"
    echo "gabung-inti: $out TIDAK mutakhir; jalankan scripts/gabung-inti.sh" >&2
    exit 1
fi
mv "$tmp" "$out"
echo "gabung-inti: tulis $out ($(wc -l < "$out") baris)"
