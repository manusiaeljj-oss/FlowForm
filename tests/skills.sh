#!/bin/sh
# Uji skill inti + pemasang OpenCode/Claude Code (Fase 10 B6).
set -eu
cd "$(dirname "$0")/.."

[ -x build/flowformd ] || { echo "skills: build/flowformd belum ada; jalankan make shell" >&2; exit 2; }
python3 tests/skill_uji.py

work="$PWD/.flowform/skills-test"
rm -rf "$work"
mkdir -p "$work/proj"
before=$(cd "$work/proj" && find . -mindepth 1 | sort)

sh skills/install.sh --proyek "$work/proj" --agen=opencode >/dev/null
sh skills/install.sh --proyek "$work/proj" --agen=claude >/dev/null
for a in .opencode/skills .claude/skills; do
    for sdir in skills/core/*/; do
        s=$(basename "$sdir")
        [ -f "$sdir/SKILL.md" ] || continue
        [ -f "$work/proj/$a/$s/SKILL.md" ] || { echo "skills: $a/$s tidak terpasang" >&2; exit 1; }
        [ -f "$work/proj/$a/$s/.flowform-skill-$s" ] || { echo "skills: penanda hilang di $a/$s" >&2; exit 1; }
        if [ -d "$sdir/references" ]; then
            for rf in "$sdir"/references/*.md; do
                [ -f "$rf" ] || continue
                b=$(basename "$rf")
                [ -f "$work/proj/$a/$s/references/$b" ] || { echo "skills: referensi $a/$s/$b hilang" >&2; exit 1; }
            done
        fi
    done
done
[ -f "$work/proj/.opencode/skills/merancang-barang/SKILL.md" ] || { echo "skills: merancang-barang tidak terpasang" >&2; exit 1; }
# idempoten
sh skills/install.sh --proyek "$work/proj" --agen=opencode | grep -q 'identik'
# dry-run tidak menulis
mkdir -p "$work/proj2"
sh skills/install.sh --proyek "$work/proj2" --agen=opencode --dry-run | grep -q 'dry-run'
[ ! -e "$work/proj2/.opencode" ] || { echo "skills: dry-run menulis" >&2; exit 1; }
# tolak menimpa direktori asing
mkdir -p "$work/proj/.opencode/skills/material"
rm -f "$work/proj/.opencode/skills/material/.flowform-skill-material"
if sh skills/install.sh --proyek "$work/proj" --agen=opencode >/dev/null 2>&1; then
    echo "skills: seharusnya menolak menimpa direktori tanpa penanda" >&2; exit 1
fi
rm -rf "$work/proj/.opencode/skills/material"
# hapus -> semua skill hilang dan proyek kembali persis
sh skills/install.sh --proyek "$work/proj" --agen=opencode --hapus >/dev/null
sh skills/install.sh --proyek "$work/proj" --agen=claude --hapus >/dev/null
after=$(cd "$work/proj" && find . -mindepth 1 | sort)
[ "$before" = "$after" ] || { echo "skills: hapus tidak mengembalikan persis" >&2; diff -u /dev/null /dev/null; echo "SEBELUM:$before SESUDAH:$after" >&2; exit 1; }

# flowform agen pasang/hapus opencode & claude memasang semua skill
mkdir -p "$work/agen"
./bin/flowform agen pasang opencode --proyek "$work/agen" --ya --json >/dev/null
./bin/flowform agen pasang claude --proyek "$work/agen" --ya --json >/dev/null
for b in .opencode/skills .claude/skills; do
    for sdir in skills/core/*/; do
        s=$(basename "$sdir")
        [ -f "$sdir/SKILL.md" ] || continue
        [ -f "$work/agen/$b/$s/SKILL.md" ] || { echo "skills: agen pasang tidak memasang $b/$s" >&2; exit 1; }
    done
done
./bin/flowform agen hapus opencode --proyek "$work/agen" --ya --json >/dev/null
./bin/flowform agen hapus claude --proyek "$work/agen" --ya --json >/dev/null
for b in .opencode/skills .claude/skills; do
    for sdir in skills/core/*/; do
        s=$(basename "$sdir")
        [ -f "$sdir/SKILL.md" ] || continue
        [ ! -e "$work/agen/$b/$s" ] || { echo "skills: agen hapus meninggalkan $b/$s" >&2; exit 1; }
    done
done

echo "skills: SEMUA LULUS"
