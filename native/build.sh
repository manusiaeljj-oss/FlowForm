#!/bin/sh
# build.sh — bangun aplikasi native Flowform (Alir murni + bridge SDL2/GLES3).
#
# Pemakaian:
#   sh native/build.sh            # bangun build/native/flowform-native
#   sh native/build.sh --clean    # hapus artefak build native
#
# Prasyarat:
#   - toolchain Alir terkunci sudah ada (make toolchain)
#   - SDL2, OpenGL ES 3.0 + EGL headers/libs:
#       Termux : pkg install sdl2 mesa-dev
#       Debian : sudo apt-get install libsdl2-dev libgles2-mesa-dev libegl1-mesa-dev
#
# Android NDK (lihat native/README.md): panggil skrip ini dengan CC, CFLAGS,
# dan LDFLAGS dari NDK toolchain yang menunjuk SDL2/GLES3 Android.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
NATIVE="$ROOT/native"
OUT="${OUT:-$ROOT/build/native}"
WORK="${WORK:-$ROOT/.flowform/native-build}"
ALIR_VERSION="$(cat "$ROOT/ALIR_VERSION" 2>/dev/null || echo 3.7.1)"
SEED="${SEED:-$ROOT/.toolchain/alir-$ALIR_VERSION/v3/build/seed}"
CC="${CC:-cc}"

if [ "${1:-}" = "--clean" ]; then
    rm -rf "$OUT" "$WORK"
    echo "native: bersih"
    exit 0
fi

if [ ! -x "$SEED" ]; then
    echo "native: compiler seed tidak ada: $SEED (jalankan make toolchain)" >&2
    exit 2
fi

mkdir -p "$OUT" "$WORK"

# --- flag SDL2 / GLES3 / EGL ---
SDL_CFLAGS=""
SDL_LIBS=""
if command -v pkg-config >/dev/null 2>&1 && pkg-config --exists sdl2 2>/dev/null; then
    SDL_CFLAGS="$(pkg-config --cflags sdl2)"
    SDL_LIBS="$(pkg-config --libs sdl2)"
else
    PREFIX_DIR="${PREFIX:-/usr}"
    SDL_CFLAGS="-I$PREFIX_DIR/include/SDL2"
    SDL_LIBS="-lSDL2"
fi
GL_CFLAGS=""
GL_LIBS=""
if command -v pkg-config >/dev/null 2>&1 && pkg-config --exists glesv2 2>/dev/null; then
    GL_CFLAGS="$(pkg-config --cflags glesv2 2>/dev/null || true)"
    GL_LIBS="$(pkg-config --libs glesv2 2>/dev/null || true)"
    if pkg-config --exists egl 2>/dev/null; then
        GL_LIBS="$GL_LIBS $(pkg-config --libs egl 2>/dev/null || true)"
    else
        GL_LIBS="$GL_LIBS -lEGL"
    fi
else
    GL_LIBS="-lGLESv2 -lEGL"
fi
EXTRA_CFLAGS="${CFLAGS:-}"
EXTRA_LDFLAGS="${LDFLAGS:-}"

# --- 1. Alir murni -> C (seed v0.2; impor teks relatif direktori berkas) ---
( cd "$NATIVE" && "$SEED" --fast app.alir > "$WORK/flowform_native.c" ) 2> "$WORK/alir.err" || {
    cat "$WORK/alir.err" >&2
    echo "native: gagal mengompilasi app.alir dengan seed" >&2
    exit 1
}

# --- 2. kompilasi: C hasil Alir (tanpa -Werror; kode generated) ---
"$CC" -std=c11 -O2 -w ${EXTRA_CFLAGS:-} -c "$WORK/flowform_native.c" -o "$WORK/flowform_native.o"

# --- 3. bridge C tipis + stb_truetype ---
"$CC" -std=c11 -O2 -Wall -Wextra -Werror $SDL_CFLAGS $GL_CFLAGS ${EXTRA_CFLAGS:-} \
    -I"$ROOT/native/third_party/stb" -c "$NATIVE/ffi_os.c" -o "$WORK/ffi_os.o"
"$CC" -std=c11 -O2 -w ${EXTRA_CFLAGS:-} \
    -I"$ROOT/native/third_party/stb" -c "$NATIVE/stb_impl.c" -o "$WORK/stb_impl.o"

# --- 4. link ---
"$CC" "$WORK/flowform_native.o" "$WORK/ffi_os.o" "$WORK/stb_impl.o" \
    $SDL_LIBS $GL_LIBS -lm ${EXTRA_LDFLAGS:-} -o "$OUT/flowform-native"

printf '%s\n' "$SDL_LIBS $GL_LIBS" > "$WORK/link_libs.txt"
printf '%s\n' "$SDL_CFLAGS $GL_CFLAGS" > "$WORK/cflags.txt"

echo "native: siap -> $OUT/flowform-native"
