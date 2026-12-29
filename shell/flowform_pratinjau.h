/* flowform_pratinjau.h — renderer pratinjau PNG software deterministik.
 * Lisensi: Apache-2.0 (sama dengan repo Flowform).
 */
#ifndef FLOWFORM_PRATINJAU_H
#define FLOWFORM_PRATINJAU_H

/* Render STL biner (mm, Z-atas) ke PNG isometrik 640x480 (RGB 8-bit).
 * Mengembalikan 0 sukses, -1 gagal baca/STL, -2 gagal tulis PNG. */
int flowform_pratinjau_stl(const char *stl_path, const char *png_path,
                           int *lebar, int *tinggi, long long *byte);

#endif
