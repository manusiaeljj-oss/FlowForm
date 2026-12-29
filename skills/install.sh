#!/bin/sh
# Pemasang skill inti Flowform untuk OpenCode / Claude Code (Fase 1).
# Mengadaptasi pola skills/install.sh Alir v3.7.1.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
srcroot="$here/core"
mode="proyek"
do_hapus=0
dry=0
agen="semua"
agen_set=0
projdir="."

usage() {
    cat >&2 <<'EOF'
pemakaian: skills/install.sh [--proyek DIR] [--global] [--dry-run] [--hapus]
                             [--agen=opencode|claude|semua]
  --proyek DIR  pasang ke .opencode/skills dan/atau .claude/skills di DIR
                 (bawaan: direktori kerja saat ini)
  --global      pasang ke ~/.config/opencode/skills dan ~/.claude/skills
  --dry-run     tampilkan rencana tanpa menulis
  --hapus       hapus pemasangan skill (hanya direktori bertanda)
  --agen=...    pilih agen (bawaan: semua yang terdeteksi; bila tidak ada
                 terdeteksi dan --agen tidak diberikan, tidak memasang apa pun)
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --proyek)
            mode="proyek"
            if [ $# -ge 2 ] && [ "${2#-}" = "$2" ]; then projdir=$2; shift 2; else shift; fi ;;
        --proyek=*) mode="proyek"; projdir=${1#--proyek=}; shift ;;
        --global) mode="global"; shift ;;
        --dry-run) dry=1; shift ;;
        --hapus) do_hapus=1; shift ;;
        --agen=*) agen=${1#--agen=}; agen_set=1; shift ;;
        --agen) [ $# -ge 2 ] || { usage; exit 2; }; agen=$2; agen_set=1; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) usage; echo "install: opsi tidak dikenal: $1" >&2; exit 2 ;;
    esac
done
case "$agen" in semua|opencode|claude) ;; *) echo "install: agen tidak dikenal: $agen" >&2; exit 2 ;; esac
[ -d "$srcroot" ] || { echo "install: sumber skill tidak ditemukan: $srcroot" >&2; exit 2; }

detect_opencode() { command -v opencode >/dev/null 2>&1; }
detect_claude() { [ -d "${HOME:-}/.claude" ]; }

sel_open=0; sel_claude=0
if [ "$agen_set" -eq 1 ]; then
    case "$agen" in
        opencode) sel_open=1 ;;
        claude) sel_claude=1 ;;
        semua) sel_open=1; sel_claude=1 ;;
    esac
else
    detect_opencode && sel_open=1
    detect_claude && sel_claude=1
    if [ "$sel_open" -eq 0 ] && [ "$sel_claude" -eq 0 ]; then
        echo "install: tidak ada agen terdeteksi (opencode/Claude Code); tidak ada yang dipasang" >&2
        exit 0
    fi
fi

if [ "$mode" = "global" ]; then
    base_open="${HOME:-}/.config/opencode/skills"
    base_claude="${HOME:-}/.claude/skills"
else
    projdir_abs=$(CDPATH='' cd -- "$projdir" 2>/dev/null && pwd) || { echo "install: direktori proyek tidak ada: $projdir" >&2; exit 2; }
    base_open="$projdir_abs/.opencode/skills"
    base_claude="$projdir_abs/.claude/skills"
fi

bases=""
[ "$sel_open" -eq 1 ] && bases="$bases $base_open"
[ "$sel_claude" -eq 1 ] && bases="$bases $base_claude"

same_contents() {
    s=$1; d=$2
    [ -f "$d/SKILL.md" ] || return 1
    cmp -s "$s/SKILL.md" "$d/SKILL.md" || return 1
    if [ -d "$s/references" ]; then
        [ -d "$d/references" ] || return 1
        for f in "$s"/references/*; do
            [ -f "$f" ] || continue
            b=$(basename "$f")
            cmp -s "$f" "$d/references/$b" || return 1
        done
    fi
    return 0
}

for s in "$srcroot"/*; do
    [ -d "$s" ] || continue
    name=$(basename "$s")
    [ -f "$s/SKILL.md" ] || { echo "install: $s tanpa SKILL.md" >&2; exit 1; }
    for base in $bases; do
        t="$base/$name"
        marker="$t/.flowform-skill-$name"
        if [ "$do_hapus" -eq 1 ]; then
            if [ ! -e "$t" ]; then echo "install: belum terpasang: $t"; continue; fi
            if [ ! -f "$marker" ]; then
                echo "install: menolak menghapus direktori tanpa penanda skill: $t" >&2
                exit 1
            fi
            if [ "$dry" -eq 1 ]; then echo "dry-run: hapus $t"; else rm -rf "$t"; echo "install: dihapus $t"; fi
            continue
        fi
        if [ -e "$t" ]; then
            if [ -f "$marker" ] && same_contents "$s" "$t"; then
                echo "install: sudah terpasang (identik): $t"
                continue
            fi
            if [ ! -f "$marker" ]; then
                echo "install: menolak menimpa direktori tanpa penanda skill: $t" >&2
                exit 1
            fi
        fi
        if [ "$dry" -eq 1 ]; then
            echo "dry-run: pasang $name -> $t"
            continue
        fi
        mkdir -p "$t"
        rm -rf "$t/SKILL.md" "$t/references"
        cp "$s/SKILL.md" "$t/SKILL.md"
        if [ -d "$s/references" ]; then cp -R "$s/references" "$t/references"; fi
        printf 'flowform-skill:%s\n' "$name" > "$marker"
        echo "install: dipasang $name -> $t"
    done
done
if [ "$do_hapus" = "1" ] && [ "$mode" = "proyek" ]; then
    for base in $bases; do
        rmdir "$base" 2>/dev/null || true
        rmdir "$(dirname "$base")" 2>/dev/null || true
    done
fi
