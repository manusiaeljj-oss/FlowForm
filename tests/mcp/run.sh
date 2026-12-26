#!/bin/sh
# Runner uji MCP Flowform (Fase 3). Panggil dari mana saja.
#   sh tests/mcp/run.sh          -> semua uji uji_*.py, keamanan.py, fuzz_rpc.py
#   sh tests/mcp/run.sh --asan   -> bangun build/flowformd-asan lalu fuzz dengan itu
set -eu
ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$ROOT"
ASAN=0
[ "${1:-}" = "--asan" ] && ASAN=1
if [ ! -x build/flowformd ]; then
    echo "mcp: build/flowformd belum ada; jalankan make shell" >&2
    exit 2
fi
for t in tests/mcp/uji_*.py; do
    [ -f "$t" ] || continue
    echo "mcp: $t"
    python3 "$t"
done
[ -f tests/mcp/keamanan.py ] && { echo "mcp: tests/mcp/keamanan.py"; python3 tests/mcp/keamanan.py; }
if [ -f tests/mcp/fuzz_rpc.py ]; then
    if [ "$ASAN" -eq 1 ]; then
        echo "mcp: fuzz_rpc.py (ASan/UBSan)"
        FLOWFORM_MCP_SERVER="$ROOT/build/flowformd-asan" python3 tests/mcp/fuzz_rpc.py
    else
        echo "mcp: tests/mcp/fuzz_rpc.py"
        python3 tests/mcp/fuzz_rpc.py
    fi
fi
echo "mcp: SEMUA LULUS"
