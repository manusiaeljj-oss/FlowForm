#!/usr/bin/env python3
"""Cek kontras WCAG AA token teks utama terhadap permukaan pada web/style.css."""
import re
import sys
from pathlib import Path

CSS = Path(__file__).resolve().parent.parent / "web" / "style.css"


def lum(h):
    h = h.lstrip("#")
    r, g, b = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def rasio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def main():
    css = CSS.read_text(encoding="utf-8")
    root = css[css.index(":root"):css.index("}", css.index(":root"))]
    tok = dict(re.findall(r"(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})", root))

    def resolve(nama):
        v = tok.get(nama)
        if isinstance(v, str) and v.startswith("#"):
            return v
        if v and v.startswith("#"):
            return v
        return v

    def nilai(nama):
        m = re.search(rf"{re.escape(nama)}:\s*var\((--[a-z0-9-]+)\)", root)
        if m:
            return tok.get(m.group(1))
        return tok.get(nama)

    permukaan = ["--bg-2", "--surface-2", "--bg-1"]
    teks = ["--text-primary", "--text-secondary", "--text-muted", "--text-faint"]
    gagal = False
    for t in teks:
        c = nilai(t)
        for p in permukaan:
            bg = nilai(p)
            if not c or not bg:
                continue
            r = rasio(c, bg)
            if r < 4.5:
                print(f"GAGAL kontras {t} ({c}) di {p} ({bg}): {r:.2f} < 4.5")
                gagal = True
    # Token wajib ada
    for wajib in ["--text-primary", "--text-secondary", "--text-muted", "--text-faint",
                  "--bg-2", "--accent", "--blue", "--warn", "--danger", "--font-sans", "--font-mono"]:
        if wajib not in tok and not re.search(rf"{re.escape(wajib)}:", root):
            print(f"GAGAL token hilang: {wajib}")
            gagal = True
    if gagal:
        return 1
    print("cek-kontras: token teks utama memenuhi WCAG AA (>= 4.5:1)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
