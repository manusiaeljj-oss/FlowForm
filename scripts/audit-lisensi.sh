#!/bin/sh
# Audit lisensi dependensi vendor dan data (ADR 0004).
# - Semua berkas di lib/json, web/vendor, third_party, native/third_party wajib punya penanda lisensi
#   yang diizinkan: MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, CC0-1.0, ISC.
# - lib/unsur/material.alir wajib punya kolom sumber dan lisensi per baris data.
# - Dilarang ada lisensi GPL/LGPL/AGPL pada dependensi bawaan.
set -eu
cd "$(dirname "$0")/.."

gagal=0

izin() {
    case "$1" in
        MIT|Apache-2.0|BSD-2-Clause|BSD-3-Clause|CC0-1.0|ISC|PublicDomain) return 0 ;;
        *) return 1 ;;
    esac
}

# 1) Dependensi vendor: cari berkas LICENSE/NOTICE di dalam direktori vendor.
for d in lib/json third_party native/third_party web/vendor; do
    [ -d "$d" ] || continue
    n=0
    for f in "$d"/LICENSE* "$d"/NOTICE* "$d"/*/LICENSE* "$d"/*/NOTICE* "$d"/*/*.spdx; do
        [ -f "$f" ] || continue
        n=$((n + 1))
        if grep -Eiq 'GNU (Lesser |Affero )?General Public License|GPL-3|GPL-2|LGPL|AGPL' "$f"; then
            echo "audit-lisensi: $f berisi lisensi terlarang (GPL/LGPL/AGPL)" >&2
            gagal=1
        fi
        spdx=$(sed -n 's/^SPDX-License-Identifier:[[:space:]]*//p' "$f" | head -n1)
        if [ -n "$spdx" ]; then
            if ! izin "$spdx"; then
                echo "audit-lisensi: $f SPDX $spdx tidak diizinkan" >&2
                gagal=1
            fi
        elif ! grep -Eiq 'public domain|domain publik' "$f"; then
            echo "audit-lisensi: $f tanpa SPDX yang diizinkan atau pernyataan public domain" >&2
            gagal=1
        fi
    done
    if [ "$n" -eq 0 ]; then
        echo "audit-lisensi: direktori vendor $d tidak punya berkas lisensi" >&2
        gagal=1
    fi
done

# 1b) Font (SIL OFL-1.1): disertakan di web/vendor/fonts dan native/assets/fonts.
#     Wajib ada berkas OFL-*.txt bertuliskan SIL Open Font License di tiap folder
#     font, dan tidak boleh ada lisensi GPL/LGPL/AGPL. (OFL berlaku hanya untuk
#     berkas font; ADR 0004 / ADR 0007 mencatat pengecualian ini.)
for d in web/vendor/fonts native/assets/fonts; do
    [ -d "$d" ] || continue
    n=0
    for f in "$d"/OFL-*.txt; do
        [ -f "$f" ] || continue
        n=$((n + 1))
        if ! grep -Eiq 'SIL OPEN FONT LICENSE' "$f"; then
            echo "audit-lisensi: $f bukan teks SIL Open Font License" >&2
            gagal=1
        fi
    done
    if [ "$n" -eq 0 ]; then
        echo "audit-lisensi: folder font $d tidak punya berkas OFL-*.txt" >&2
        gagal=1
    fi
done

# 2) Data material: setiap baris data (memuat nama bahan dan kerapatan)
#    wajib memuat sumber dan lisensi. Format baris di lib/unsur/material.alir:
#      {"PET", 1.38, "sumber ...", "CC-BY-SA-4.0"},
for f in lib/unsur/*.alir; do
    [ -f "$f" ] || continue
    if ! grep -q '@SUMBER-DATA' "$f"; then
        echo "audit-lisensi: $f tidak punya penanda @SUMBER-DATA" >&2
        gagal=1
    fi
    # Setiap baris literal data (diawali '    {"') harus punya 4 koma dan
    # string sumber/lisensi tidak kosong.
    awk '
        /^[[:space:]]*[{]"[^"]+",[[:space:]]*[0-9]/ {
            n = gsub(/,/, ",")
            if (n < 3) { printf("audit-lisensi: %s:%d baris data kurang kolom sumber/lisensi\n", FILENAME, NR); bad=1 }
            if ($0 ~ /,[[:space:]]*"",/ || $0 ~ /,[[:space:]]*""[[:space:]]*\}/) { printf("audit-lisensi: %s:%d sumber/lisensi kosong\n", FILENAME, NR); bad=1 }
            if ($0 ~ /GPL|AGPL|LGPL/) { printf("audit-lisensi: %s:%d lisensi data terlarang\n", FILENAME, NR); bad=1 }
        }
        END { exit bad }
    ' "$f" || gagal=1
done

# 2b) Dataset unsur periodik (Fase 5): wajib bersumber, berlisensi domain
#     publik, dan berisi 118 unsur (nomor 1..118 diperiksa gen-web-data.py).
if [ ! -f data/unsur.json ]; then
    echo "audit-lisensi: data/unsur.json tidak ada" >&2
    gagal=1
else
    if ! grep -q '"lisensi": "PublicDomain"' data/unsur.json; then
        echo "audit-lisensi: data/unsur.json tanpa lisensi PublicDomain" >&2
        gagal=1
    fi
    if ! grep -q '"sumber": "https://pubchem.ncbi.nlm.nih.gov/' data/unsur.json; then
        echo "audit-lisensi: data/unsur.json tanpa sumber PubChem/NIH" >&2
        gagal=1
    fi
    n_unsur=$(grep -c '"nomor":' data/unsur.json || true)
    if [ "$n_unsur" -ne 118 ]; then
        echo "audit-lisensi: data/unsur.json berisi $n_unsur unsur (harus 118)" >&2
        gagal=1
    fi
fi

# 3) Berkas sumber aplikasi tidak boleh menyatakan lisensi lain di kepala berkas.
if grep -RIl --exclude-dir=.git --exclude-dir=.toolchain --exclude-dir=.cache \
     -E 'SPDX-License-Identifier: (GPL|LGPL|AGPL)' . >/dev/null 2>&1; then
    echo "audit-lisensi: ditemukan penanda SPDX GPL/LGPL/AGPL di pohonkerja" >&2
    gagal=1
fi

if [ "$gagal" -ne 0 ]; then
    echo "audit-lisensi: GAGAL" >&2
    exit 1
fi
echo "audit-lisensi: OK"
