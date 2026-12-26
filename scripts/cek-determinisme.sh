#!/bin/sh
# Bangun toolchain Alir dengan GCC dan Clang, lalu bandingkan hash keluaran
# STL/OBJ/GLB contoh baku. Membutuhkan kedua compiler tersedia.
set -eu
cd "$(dirname "$0")/.."
ALIR_VERSION=$(cat ALIR_VERSION)
mkdir -p .flowform

ada_gcc=0; ada_clang=0
command -v gcc >/dev/null 2>&1 && ada_gcc=1
command -v clang >/dev/null 2>&1 && ada_clang=1
if [ "$ada_gcc" -eq 0 ] || [ "$ada_clang" -eq 0 ]; then
    echo "determinisme: butuh gcc dan clang (gcc=$ada_gcc clang=$ada_clang); dilewati" >&2
    exit 0
fi

for cc in gcc clang; do
    echo "determinisme: membangun toolchain dengan $cc ..." >&2
    make toolchain CC="$cc" TOOLCHAIN=".toolchain-$cc" >/dev/null
    ALIR_V3="$PWD/.toolchain-$cc/alir-$ALIR_VERSION/v3/build/alir-v3" \
    FLOWFORM_CACHE="$PWD/.flowform/cache-det-$cc" \
        sh scripts/hash-contoh.sh > ".flowform/hash-$cc.txt"
done

if diff -u .flowform/hash-gcc.txt .flowform/hash-clang.txt; then
    echo "determinisme: hash GCC == Clang OK"
else
    echo "determinisme: hash GCC != Clang" >&2
    exit 1
fi
