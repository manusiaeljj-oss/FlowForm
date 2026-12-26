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

# --- botol 64 & 128: konvergen, tertutup, tanpa peringatan dinding tipis ---
./bin/flowform ukur examples/botol.alir --resolusi 64 > "$work/botol64.json" || fail "ukur botol 64 exit $?"
./bin/flowform periksa examples/botol.alir --resolusi 128 > "$work/botol128.json" || fail "periksa botol exit $?"
python3 - "$work/botol64.json" "$work/botol128.json" <<'PY'
import json, sys
d64 = json.load(open(sys.argv[1]))
d128 = json.load(open(sys.argv[2]))
assert d64["ok"] is True and d128["ok"] is True and d128["lulus"] is True, (d64, d128)
m, mesh = d128["metrik"], d128["mesh"]
assert mesh["tertutup"] and mesh["manifold"], mesh
assert m["volume_mm3"] > 150000 and m["volume_mm3"] < 260000, m
assert abs(m["massa_g"] - m["volume_mm3"] / 1000.0 * 1.38) < 1e-3, m
assert m["kotak_pembatas_mm"]["maks"]["z"] > 180.0, m
assert d64["peringatan"] == [] and d128["peringatan"] == [], (d64["peringatan"], d128["peringatan"])
assert d128["pemeriksaan"]["tanpa_peringatan_dinding_tipis"] is True, d128["pemeriksaan"]
v64, v128 = d64["metrik"]["volume_mm3"], m["volume_mm3"]
rel = abs(v64 - v128) / v128
assert rel <= 0.025, (v64, v128, rel)
print("e2e: botol 64/128 konvergen OK", round(v64, 1), round(v128, 1), "selisih", f"{rel*100:.2f}%")
PY

# --- peringatan dinding tipis: cangkang 0.6 mm pada resolusi rendah ---
./bin/flowform ukur tests/fixtures/tipis.alir --resolusi 24 > "$work/tipis24.json" || fail "ukur tipis 24 exit $?"
python3 - "$work/tipis24.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True, d
p = d["peringatan"]
assert len(p) == 1 and p[0]["kode"] == "W_DINDING_TIPIS", p
assert p[0]["resolusi_saran"] > 24 and p[0]["tebal_min_mm"] < p[0]["sel_mm"], p
print("e2e: peringatan W_DINDING_TIPIS pada resolusi rendah OK", p[0]["resolusi_saran"])
PY
set +e
./bin/flowform periksa tests/fixtures/tipis.alir --resolusi 24 > "$work/tipis24_periksa.json"
rc=$?
set -e
[ "$rc" = "6" ] || fail "periksa tipis 24 seharusnya kode 6, dapat $rc"
python3 - "$work/tipis24_periksa.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True and d["lulus"] is False and len(d["peringatan"]) == 1, d
assert d["pemeriksaan"]["tanpa_peringatan_dinding_tipis"] is False, d
PY
./bin/flowform periksa tests/fixtures/tipis.alir --resolusi 96 > "$work/tipis96.json" || fail "periksa tipis 96 exit $?"
python3 - "$work/tipis96.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["ok"] is True and d["lulus"] is True and d["peringatan"] == [], d
print("e2e: dinding tipis lulus pada resolusi saran (96) OK")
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
