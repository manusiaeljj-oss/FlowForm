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

# Renderer pratinjau deterministik (aritmetika bilangan bulat) — bandingkan
# hash PNG antar-toolchain yang sama dengan CC job CI.
prat_bin="$work/ff-pratinjau"
"${CC:-cc}" -std=c11 -O2 -DFLOWFORM_PRATINJAU_MAIN shell/flowform_pratinjau.c -o "$prat_bin"

hash_satu() {
    nama_h=$1; berkas_h=$2
    if [ ! -f "$berkas_h" ]; then echo "hash-contoh: berkas hilang: $berkas_h" >&2; exit 1; fi
    h=$(sha256sum "$berkas_h" | awk '{print $1}')
    printf '%s  %s\n' "$h" "$nama_h" >> "$hasil"
}

keluaran() {
    desain_k=$1; res_k=$2; dir_k=$3; nama_k=$4
    mkdir -p "$dir_k"
    ./bin/flowform ukur "$desain_k" --resolusi "$res_k" --keluar "$dir_k" > "$dir_k/ukur.json"
    python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert d["ok"] and d["mesh"]["tertutup"], d' "$dir_k/ukur.json"
    ./bin/flowform ekspor "$desain_k" --resolusi "$res_k" --format obj --keluar "$dir_k" > /dev/null
    ./bin/flowform ekspor "$desain_k" --resolusi "$res_k" --format glb --keluar "$dir_k" > /dev/null
    ./bin/flowform bangun "$desain_k" --resolusi "$res_k" --keluar "$dir_k" > /dev/null
    hash_satu "$nama_k/mesh.stl" "$dir_k/mesh.stl"
    hash_satu "$nama_k/mesh.nrm" "$dir_k/mesh.nrm"
    "$prat_bin" "$dir_k/mesh.stl" "$dir_k/pratinjau.png"
    hash_satu "$nama_k/pratinjau.png" "$dir_k/pratinjau.png"
    hash_satu "$nama_k/mesh.obj" "$dir_k/mesh.obj"
    hash_satu "$nama_k/mesh.glb" "$dir_k/mesh.glb"
}

keluaran examples/braket.alir 32 "$work/braket" braket
keluaran examples/botol.alir 64 "$work/botol" botol
keluaran tests/fixtures/pustaka_bentuk.alir 24 "$work/pustaka" pustaka

cat "$hasil"
