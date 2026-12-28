#!/bin/sh
# Uji UI Fase 2: API selalu; browser Playwright bila tersedia.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .flowform

make -s shell
make -s ui-data >/dev/null

python3 scripts/cek-kontras.py
python3 tests/data_unsur.py
python3 tests/ui_api.py

if command -v node >/dev/null 2>&1; then
    node tests/sim_inti.mjs
else
    echo "ui: Node tidak terpasang; uji inti simulasi partikel dilewati."
fi

if node -e "require.resolve('playwright')" >/dev/null 2>&1; then
    node tests/ui_playwright.mjs
    if [ "${UI_FASE47:-1}" = "1" ]; then
        node tests/ui_fase47_playwright.mjs
    fi
else
    echo "ui: Playwright tidak terpasang; uji browser headless dilewati (pasang lewat npm install)."
    if [ "${UI_REQUIRE_PLAYWRIGHT:-0}" = "1" ]; then
        echo "ui: UI_REQUIRE_PLAYWRIGHT=1 tetapi Playwright tidak tersedia" >&2
        exit 1
    fi
fi
