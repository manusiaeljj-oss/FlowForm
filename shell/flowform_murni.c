/* flowform_murni.c — penyaring statis "modul Alir murni" (ADR 0005).
 *
 * Dipakai bersama oleh shell/flowform_mcp.c (tulis/atur_param/bangun MCP) dan
 * shell/flowformd.c (registry modul/ lewat /api/modul). Penyaring ini murni
 * leksikal: melewati komentar #, //, komentar blok, dan literal string, lalu
 * menolak identifier terlarang. Bukan pengganti sandbox OS.
 *
 * Lisensi: Apache-2.0 (sama dengan repo Flowform).
 */
#include "flowform_murni.h"

#include <ctype.h>
#include <string.h>

int flowform_modul_murni_periksa(const char *src, char *token, size_t tokcap, int *baris_ke) {
    static const char *LARANG[] = {
        "ekstern", "unchecked", "baca_file", "tulis_file",
        "baca_stdin", "ambil_env", "ada_file", NULL
    };
    const char *p = src;
    int baris = 1;
    while (*p) {
        if (*p == '#') { while (*p && *p != '\n') p++; continue; }
        if (p[0] == '/' && p[1] == '/') { while (*p && *p != '\n') p++; continue; }
        if (p[0] == '/' && p[1] == '*') {
            p += 2;
            while (*p && !(p[0] == '*' && p[1] == '/')) { if (*p == '\n') baris++; p++; }
            if (*p) p += 2;
            continue;
        }
        if (*p == '"') {
            p++;
            while (*p && *p != '"') {
                if (*p == '\\' && p[1]) p += 2;
                else { if (*p == '\n') baris++; p++; }
            }
            if (*p) p++;
            continue;
        }
        if (isalpha((unsigned char)*p) || *p == '_') {
            const char *awal = p;
            size_t n;
            while (isalnum((unsigned char)*p) || *p == '_') p++;
            n = (size_t)(p - awal);
            for (int i = 0; LARANG[i]; i++) {
                if (strlen(LARANG[i]) == n && strncmp(awal, LARANG[i], n) == 0) {
                    if (token && tokcap) {
                        size_t m = n < tokcap - 1 ? n : tokcap - 1;
                        memcpy(token, awal, m);
                        token[m] = '\0';
                    }
                    if (baris_ke) *baris_ke = baris;
                    return -1;
                }
            }
            continue;
        }
        if (*p == '\n') baris++;
        p++;
    }
    return 0;
}
