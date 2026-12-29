#!/bin/sh
# Uji skill inti + pemasang OpenCode/Claude Code.
set -eu
cd "$(dirname "$0")/.."

for d in skills/core/geometri-sdf skills/core/material skills/core/desain-cetak skills/core/agen-mcp; do
    f="$d/SKILL.md"
    [ -f "$f" ] || { echo "skills: hilang $f" >&2; exit 1; }
    head -n 1 "$f" | grep -q '^---$' || { echo "skills: $f tanpa frontmatter" >&2; exit 1; }
    grep -q '^name: ' "$f" || { echo "skills: $f tanpa name" >&2; exit 1; }
    grep -q '^description: .\+' "$f" || { echo "skills: $f tanpa description" >&2; exit 1; }
done
[ -f skills/core/LICENSE ] || { echo "skills: LICENSE hilang" >&2; exit 1; }
grep -q 'CC0-1.0' skills/core/LICENSE || { echo "skills: lisensi bukan CC0" >&2; exit 1; }
grep -q 'pratinjau' skills/core/agen-mcp/SKILL.md || { echo "skills: agen-mcp tidak menyebut pratinjau" >&2; exit 1; }
grep -q 'pratinjau' skills/core/agen-mcp/references/tools.md || { echo "skills: tools.md tidak memuat pratinjau" >&2; exit 1; }
grep -q 'Pakai MCP bila tersedia' skills/core/agen-mcp/SKILL.md || { echo "skills: aturan pemilihan jalur MCP hilang" >&2; exit 1; }
grep -q 'flowform ... --json' skills/core/agen-mcp/SKILL.md || { echo "skills: fallback CLI --json hilang" >&2; exit 1; }
grep -q 'Jangan memakai shell bebas untuk mengubah berkas proyek' skills/core/agen-mcp/SKILL.md || { echo "skills: larangan shell bebas hilang" >&2; exit 1; }
grep -q 'tanpa sandbox MCP' docs/KEAMANAN.md || { echo "docs/KEAMANAN.md tidak memuat batas CLI" >&2; exit 1; }

work="$PWD/.flowform/skills-test"
rm -rf "$work"
mkdir -p "$work/proj"
sh skills/install.sh --proyek "$work/proj" --agen=opencode >/dev/null
sh skills/install.sh --proyek "$work/proj" --agen=claude >/dev/null
for a in .opencode/skills .claude/skills; do
    for s in geometri-sdf material desain-cetak agen-mcp; do
        [ -f "$work/proj/$a/$s/SKILL.md" ] || { echo "skills: $a/$s tidak terpasang" >&2; exit 1; }
        [ -f "$work/proj/$a/$s/.flowform-skill-$s" ] || { echo "skills: penanda hilang di $a/$s" >&2; exit 1; }
    done
    [ -f "$work/proj/$a/agen-mcp/references/tools.md" ] || { echo "skills: referensi agen-mcp tidak tersalin" >&2; exit 1; }
done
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
# hapus
sh skills/install.sh --proyek "$work/proj" --agen=claude --hapus >/dev/null
[ ! -e "$work/proj/.claude/skills/geometri-sdf" ] || { echo "skills: hapus gagal" >&2; exit 1; }

echo "skills: SEMUA LULUS"
