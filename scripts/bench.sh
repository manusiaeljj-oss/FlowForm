#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
ALIR_VERSION=$(cat ALIR_VERSION)
ALIR_V3="${ALIR_V3:-$PWD/.toolchain/alir-$ALIR_VERSION/v3/build/alir-v3}"
[ -x "$ALIR_V3" ] || { echo "bench: compiler tidak ada: $ALIR_V3" >&2; exit 2; }
export ALIR_V3
mkdir -p .flowform
exec python3 scripts/bench.py
