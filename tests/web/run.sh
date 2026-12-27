#!/bin/sh
# Uji web (Fase 2): API selalu; browser Playwright bila tersedia.
set -eu
cd "$(dirname "$0")/../.."
mkdir -p .flowform

make -s shell
make -s web-data >/dev/null

python3 scripts/cek-kontras.py
python3 tests/web/api.py

if node -e "require.resolve('playwright')" >/dev/null 2>&1; then
    node tests/web/playwright.mjs
else
    echo "ui: Playwright tidak terpasang; uji browser headless dilewati (pasang lewat npm install)."
    if [ "${UI_REQUIRE_PLAYWRIGHT:-0}" = "1" ]; then
        echo "ui: UI_REQUIRE_PLAYWRIGHT=1 tetapi Playwright tidak tersedia" >&2
        exit 1
    fi
fi
