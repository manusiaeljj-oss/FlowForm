/* flowform_murni.h — penyaring statis "modul Alir murni" (ADR 0005).
 * Bukan sandbox: analisis leksikal token di luar komentar/string.
 * Lisensi: Apache-2.0. */
#ifndef FLOWFORM_MURNI_H
#define FLOWFORM_MURNI_H

#include <stddef.h>

/* Kembalikan 0 bila sumber hanya memakai token murni; -1 bila menemukan
 * token terlarang (ekstern, unchecked, baca_file, tulis_file, baca_stdin,
 * ambil_env, ada_file). Bila token/baris_ke tidak NULL, diisi nama token
 * pertama dan nomor barisnya. */
int flowform_modul_murni_periksa(const char *src, char *token, size_t tokcap, int *baris_ke);

#endif
