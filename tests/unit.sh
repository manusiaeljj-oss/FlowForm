#!/bin/sh
# Uji unit inti (Fase 1): kompilasi tests/unit_core.alir sekali, jalankan,
# lalu validasi berkas ekspor dengan pembaca uji mandiri.
set -eu
cd "$(dirname "$0")/.."
ALIR_VERSION=$(cat ALIR_VERSION)
ALIR_V3="${ALIR_V3:-$PWD/.toolchain/alir-$ALIR_VERSION/v3/build/alir-v3}"
CC="${CC:-cc}"
[ -x "$ALIR_V3" ] || { echo "unit: compiler tidak ada: $ALIR_V3 (jalankan make toolchain)" >&2; exit 2; }

work="$PWD/.flowform/test"
mkdir -p "$work/bin" "$work/tmp"
tmp="$work/tmp"
rm -f "$tmp"/unit_box*

"$ALIR_V3" --emit-c tests/unit_core.alir > "$work/unit_core.c" 2> "$work/emit.err" || {
    cat "$work/emit.err" >&2
    echo "unit: gagal emit-c unit_core.alir" >&2
    exit 1
}
"$CC" -std=c11 -O2 -Wall -Wextra -Werror "$work/unit_core.c" -o "$work/bin/unit_core"
FF_TMP="$tmp" "$work/bin/unit_core" | tee "$work/unit.log"
grep -q '^UNIT: SEMUA LULUS$' "$work/unit.log"

# Validasi ekspor dengan pembaca uji mandiri.
python3 scripts/validasi_ekspor.py stl-bin "$tmp/unit_box.stl" > "$work/v_stl.json"
python3 scripts/validasi_ekspor.py stl-ascii "$tmp/unit_box_ascii.stl" > "$work/v_ascii.json"
python3 scripts/validasi_ekspor.py obj "$tmp/unit_box.obj" > "$work/v_obj.json"
python3 scripts/validasi_ekspor.py glb "$tmp/unit_box.glb" > "$work/v_glb.json"
python3 - "$tmp/unit_box.json" "$work" <<'PY'
import json, sys
meta = json.load(open(sys.argv[1]))
work = sys.argv[2]
stl = json.load(open(work + "/v_stl.json"))
glb = json.load(open(work + "/v_glb.json"))
obj = json.load(open(work + "/v_obj.json"))
asc = json.load(open(work + "/v_ascii.json"))
assert stl["ok"] and stl["tertutup"], stl
assert stl["segitiga"] == meta["segitiga"], (stl, meta)
assert glb["ok"] and glb["titik"] == meta["titik"] and glb["segitiga"] == meta["segitiga"], (glb, meta)
assert obj["ok"] and obj["titik"] == meta["titik"] and obj["segitiga"] == meta["segitiga"], (obj, meta)
assert obj["normal"] == meta["titik"], (obj, meta)
assert glb["normal"] is True, glb
assert asc["ok"] and asc["segitiga"] == meta["segitiga"], asc
# GLB dalam meter, Y-atas: kotak 30x30x40 mm -> x [-0.015,0.015], y [-0.02,0.02], z [-0.015,0.015]
for i, exp in enumerate([0.015, 0.02, 0.015]):
    assert abs(glb["max"][i] - exp) < 1e-5 and abs(glb["min"][i] + exp) < 1e-5, (glb, exp)
assert abs(stl["volume_mm3"] - meta["volume_mm3"]) / meta["volume_mm3"] < 0.01, (stl, meta)
print("unit: validasi ekspor STL/ASCII/OBJ/GLB OK")
PY
