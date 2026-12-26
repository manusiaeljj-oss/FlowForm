#!/bin/sh
# smoke.sh — uji native Flowform:
#   1. build aplikasi (Alir murni + bridge SDL2/GLES3 + stb_truetype)
#   2. jalankan mode headless (tanpa display/GL) -> ringkasan JSON
#   3. kompilasi + jalankan tests/unit_ui.alir (logika UI murni + input sintetis)
#   4. bila Xvfb tersedia: render nyata OpenGL ES 3.0 2 frame + tangkapan PPM/PNG
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
NATIVE="$ROOT/native"
ALIR_VERSION="$(cat "$ROOT/ALIR_VERSION" 2>/dev/null || echo 3.7.1)"
SEED="${SEED:-$ROOT/.toolchain/alir-$ALIR_VERSION/v3/build/seed}"
CC="${CC:-cc}"
OUT="$ROOT/build/native"
WORK="$ROOT/.flowform/native-build"
FONTS="$NATIVE/assets/fonts"
ART="$ROOT/artifacts/native"
mkdir -p "$ART"

echo "native: [1/4] build"
sh "$NATIVE/build.sh"
LIBS="$(cat "$WORK/link_libs.txt")"

echo "native: [2/4] headless frame"
JSON="$(FLOWFORM_HEADLESS=1 FLOWFORM_FRAMES=3 FLOWFORM_FONTS="$FONTS" "$OUT/flowform-native")"
printf '%s\n' "$JSON"
python3 - "$JSON" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
assert d.get("ok") is True and d.get("mode") == "headless", d
assert d["frames"] == 3, d
assert d["font"] is True, "font Inter/JetBrains Mono tidak termuat: %r" % (d,)
assert d["kotak"] > 300 and d["garis"] > 100 and d["teks"] > 150, d
assert d["tris"] > 500, d
print("native-headless: OK (%d kotak, %d garis, %d teks, %d tris)" % (d["kotak"], d["garis"], d["teks"], d["tris"]))
PY

echo "native: [3/4] unit UI murni"
( cd "$NATIVE" && "$SEED" --fast tests/unit_ui.alir > "$WORK/unit_ui.c" ) 2> "$WORK/unit_ui.err" || {
    cat "$WORK/unit_ui.err" >&2
    echo "native: gagal mengompilasi tests/unit_ui.alir" >&2
    exit 1
}
"$CC" -std=c11 -O2 -w -c "$WORK/unit_ui.c" -o "$WORK/unit_ui.o"
"$CC" "$WORK/unit_ui.o" "$WORK/ffi_os.o" "$WORK/stb_impl.o" $LIBS -lm -o "$OUT/unit-ui"
if FLOWFORM_FONTS="$FONTS" "$OUT/unit-ui" > "$ART/unit-ui.log" 2>&1; then
    cat "$ART/unit-ui.log"
else
    cat "$ART/unit-ui.log" >&2
    echo "native: unit-ui GAGAL" >&2
    exit 1
fi
grep -q '^UNIT-NATIVE: SEMUA LULUS$' "$ART/unit-ui.log"

echo "native: [4/4] render OpenGL ES 3.0 nyata (Xvfb) bila tersedia"
RUN_X=""
if [ -n "${FLOWFORM_XVFB:-}" ] || [ -n "${DISPLAY:-}" ]; then
    if command -v xvfb-run >/dev/null 2>&1; then
        RUN_X="xvfb-run -a -s '-screen 0 1280x800x24'"
    fi
fi
if [ -n "$RUN_X" ]; then
    PPM="$ART/frame-1280x800.ppm"
    PNG="$ART/frame-1280x800.png"
    rm -f "$PPM" "$PNG"
    # shellcheck disable=SC2086
    eval "$RUN_X env FLOWFORM_FONTS='$FONTS' FLOWFORM_FRAMES=2 FLOWFORM_DUMP='$PPM' '$OUT/flowform-native'" > "$ART/render.log" 2>&1
    python3 "$NATIVE/tests/ppm_ke_png.py" "$PPM" "$PNG"
else
    echo "native: Xvfb/xvfb-run tidak tersedia; uji render GL nyata dilewati (headless tetap lulus)"
fi
echo "native: SEMUA LULUS"
