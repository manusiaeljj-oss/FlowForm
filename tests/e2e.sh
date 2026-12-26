#!/bin/sh
# Uji ujung-ke-ujung Fase 1 lewat bin/flowform.
set -eu
cd "$(dirname "$0")/.."
ALIR_VERSION=$(cat ALIR_VERSION)
ALIR_V3="${ALIR_V3:-$PWD/.toolchain/alir-$ALIR_VERSION/v3/build/alir-v3}"
export ALIR_V3
export FLOWFORM_CACHE="${FLOWFORM_CACHE:-$PWD/.flowform/cache-test}"

work="$PWD/.flowform/e2e"
rm -rf "$work"
mkdir -p "$work/out"

fail() { echo "e2e: GAGAL: $*" >&2; exit 1; }

# --- ukur braket ---
./bin/flowform ukur examples/braket.alir --resolusi 48 > "$work/braket.json" || fail "ukur braket exit $?"
python3 - "$work/braket.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True, d
assert d["perintah"] == "ukur" and d["bahan"] == "aluminium"
m = d["metrik"]
assert m["volume_mm3"] > 15000 and m["volume_mm3"] < 32000, m
assert abs(m["massa_g"] - m["volume_mm3"] / 1000.0 * 2.7) < 1e-3, m
assert m["tebal_dinding_min_mm"] > 2.0, m
mesh = d["mesh"]
assert mesh["tertutup"] and mesh["manifold"] and mesh["orientasi_keluar"], mesh
assert mesh["segitiga"] > 1000
assert "berkas" not in d
print("e2e: ukur braket OK", round(m["volume_mm3"], 1), "mm3")
PY

# --- periksa braket ---
./bin/flowform periksa examples/braket.alir --resolusi 32 > "$work/periksa.json" || fail "periksa braket exit $?"
python3 - "$work/periksa.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True and d["lulus"] is True, d
assert d["pemeriksaan"]["mesh_tertutup"] and d["pemeriksaan"]["manifold"], d
print("e2e: periksa braket OK")
PY

# --- bangun STL biner + validasi + bandingkan dengan ukur ---
./bin/flowform bangun examples/braket.alir --resolusi 32 --keluar "$work/out" > "$work/bangun.json" || fail "bangun braket exit $?"
[ -f "$work/out/mesh.stl" ] || fail "mesh.stl tidak dibuat"
python3 scripts/validasi_ekspor.py stl-bin "$work/out/mesh.stl" > "$work/stl.json"
python3 - "$work/bangun.json" "$work/stl.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
v = json.load(open(sys.argv[2]))
assert d["ok"] and d["berkas"]["format"] == "stl" and d["berkas"]["byte"] > 84, d
assert v["ok"] and v["tertutup"], v
assert v["segitiga"] == d["mesh"]["segitiga"], (v, d["mesh"])
assert abs(v["volume_mm3"] - d["metrik"]["volume_mm3"]) / d["metrik"]["volume_mm3"] < 0.01
print("e2e: bangun STL OK", v["segitiga"], "segitiga")
PY

# --- ekspor OBJ, GLB, STL ASCII ---
for fmt in obj glb stl-ascii; do
    ./bin/flowform ekspor examples/braket.alir --resolusi 32 --format "$fmt" --keluar "$work/out" > "$work/ekspor_$fmt.json" || fail "ekspor $fmt exit $?"
done
python3 scripts/validasi_ekspor.py obj "$work/out/mesh.obj" > "$work/v_obj.json"
python3 scripts/validasi_ekspor.py glb "$work/out/mesh.glb" > "$work/v_glb.json"
python3 scripts/validasi_ekspor.py stl-ascii "$work/out/mesh_ascii.stl" > "$work/v_ascii.json"
python3 - "$work" <<'PY'
import json, sys, os
w = sys.argv[1]
d = json.load(open(w + "/bangun.json"))
obj = json.load(open(w + "/v_obj.json")); glb = json.load(open(w + "/v_glb.json")); asc = json.load(open(w + "/v_ascii.json"))
assert obj["ok"] and glb["ok"] and asc["ok"]
assert obj["segitiga"] == d["mesh"]["segitiga"] == glb["segitiga"] == asc["segitiga"]
# GLB memakai meter & Y-atas: braket x 0..0.08, y(z-mm) 0..0.05, z(-y-mm) -0.02..0.02
mx, my, mz = glb["max"]; mnx, mny, mnz = glb["min"]
assert abs(mx - 0.08) < 0.002 and abs(mnx - 0.0) < 0.002, glb
assert abs(my - 0.05) < 0.002 and abs(mny - 0.0) < 0.002, glb
assert abs(mz - 0.02) < 0.002 and abs(mnz + 0.02) < 0.002, glb
print("e2e: ekspor OBJ/GLB/STL-ASCII OK")
PY

# --- botol 128: tertutup, metrik wajar ---
./bin/flowform periksa examples/botol.alir --resolusi 128 > "$work/botol128.json" || fail "periksa botol exit $?"
python3 - "$work/botol128.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True and d["lulus"] is True, d
m = d["metrik"]; mesh = d["mesh"]
assert mesh["tertutup"] and mesh["manifold"], mesh
assert m["volume_mm3"] > 50000 and m["volume_mm3"] < 200000, m
assert abs(m["massa_g"] - m["volume_mm3"] / 1000.0 * 1.38) < 1e-3, m
assert m["kotak_pembatas_mm"]["maks"]["z"] > 180.0, m
print("e2e: periksa botol 128 OK", round(m["volume_mm3"], 1), "mm3", round(m["massa_g"], 1), "g")
PY

# --- kasus galat JSON + kode keluar ---
expect_err() {
    kode_json=$1; kode_exit=$2; shift 2
    set +e
    out=$(./bin/flowform "$@" 2>"$work/err.txt")
    rc=$?
    set -e
    [ "$rc" = "$kode_exit" ] || fail "kode keluar $rc != $kode_exit untuk: $* (out=$out)"
    printf '%s' "$out" | python3 -c 'import sys,json; d=json.load(sys.stdin); assert d["ok"] is False; assert d["galat"]["kode"]==sys.argv[1], d; assert set(["kode","pesan","baris","saran"]) <= set(d["galat"])' "$kode_json" || fail "JSON galat tidak cocok untuk: $* (out=$out)"
}
expect_err E_DESAIN_TIDAK_ADA 3 ukur does-not-exist.alir
expect_err E_PERINTAH 2 hapus examples/braket.alir
expect_err E_ARGUMEN 2 ukur
expect_err E_RESOLUSI 4 ukur examples/braket.alir --resolusi 999
expect_err E_ARGUMEN 2 ukur examples/braket.alir --resolusi abc
expect_err E_OPTION 2 ukur examples/braket.alir --tidak-ada
expect_err E_FORMAT 2 ekspor examples/braket.alir --format 3mf

# desain rusak -> E_KOMPILASI
mkdir -p .flowform/e2e/rusak
cat > .flowform/e2e/rusak/bad.alir <<'EOF'
impor "../../../lib/ff_alir.alir";
state x: int = "bukan int";
keluar(ff_cli_main());
EOF
expect_err E_KOMPILASI 3 ukur .flowform/e2e/rusak/bad.alir

echo "e2e: SEMUA LULUS"
