#!/bin/sh
# Cetak SHA-256 keluaran contoh baku (STL/OBJ/GLB) untuk perbandingan
# determinisme antar-toolchain. Format: "<hash>  <nama>".
set -eu
cd "$(dirname "$0")/.."
ALIR_VERSION=$(cat ALIR_VERSION)
ALIR_V3="${ALIR_V3:-$PWD/.toolchain/alir-$ALIR_VERSION/v3/build/alir-v3}"
export ALIR_V3
export FLOWFORM_CACHE="${FLOWFORM_CACHE:-$PWD/.flowform/cache-hash}"

work=$(mktemp -d "$PWD/.flowform/hash.XXXXXX" 2>/dev/null) || { mkdir -p .flowform; work=$(mktemp -d "$PWD/.flowform/hash.XXXXXX"); }
trap 'rm -rf "$work"' EXIT INT TERM

hasil="$work/hasil.txt"
: > "$hasil"

hash_satu() {
    label=$1; file=$2
    if [ ! -f "$file" ]; then echo "hash-contoh: berkas hilang: $file" >&2; exit 1; fi
    h=$(sha256sum "$file" | awk '{print $1}')
    printf '%s  %s\n' "$h" "$label" >> "$hasil"
}

keluaran() {
    desain=$1; res=$2; dir=$3; label=$4
    mkdir -p "$dir"
    ./bin/flowform ukur "$desain" --resolusi "$res" --keluar "$dir" > "$dir/ukur.json"
    python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["ok"] and d["mesh"]["tertutup"], d' "$dir/ukur.json"
    ./bin/flowform ekspor "$desain" --resolusi "$res" --format obj --keluar "$dir" > /dev/null
    ./bin/flowform ekspor "$desain" --resolusi "$res" --format glb --keluar "$dir" > /dev/null
    ./bin/flowform bangun "$desain" --resolusi "$res" --keluar "$dir" > /dev/null
    hash_satu "$label/mesh.stl" "$dir/mesh.stl"
    hash_satu "$label/mesh.obj" "$dir/mesh.obj"
    hash_satu "$label/mesh.glb" "$dir/mesh.glb"
}

keluaran examples/braket.alir 32 "$work/braket" braket
keluaran examples/botol.alir 64 "$work/botol" botol

cat "$hasil"
