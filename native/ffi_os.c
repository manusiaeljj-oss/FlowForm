/* ffi_os.c — bridge C tipis untuk Flowform Native CAD (tahap awal).
 *
 * Tanggung jawab HANYA lapisan OS/GPU/font:
 *   - SDL2: jendela, event mouse/sentuh/papan tunjuk
 *   - OpenGL ES 3.0: batch quad 2D + atlas glyph stb_truetype, pipeline 3D
 *     sederhana (grid lantai + mesh lathe placeholder)
 *   - stb_truetype.h: rasterisasi Inter & JetBrains Mono ke atlas R8
 *   - mode headless (tanpa display/GL) untuk CI: merekam statistik gambar
 *
 * Seluruh keputusan UI (layout, warna, teks, hit-test, slider, state) ada di
 * ui_obsidian.alir (Alir murni). Lihat docs/adr/0007-native-cad-sdl.md.
 *
 * Semua simbol ffios_* memakai ABI int64_t (argumen & balik) karena seed
 * v0.2 memanggil `ekstern fungsi ... -> int` dengan int64_t; nilai balik
 * dipotong ke int32 oleh kode hasil generate, jadi semua return < 2^31.
 * Parameter `teks` dari Alir berupa int64_t berisi pointer char* NUL-final.
 */
#define _POSIX_C_SOURCE 200809L

#ifdef __ANDROID__
#include <SDL_main.h>
#endif
#include <SDL.h>
#include <GLES3/gl3.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include "stb_truetype.h"

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define ATLAS_W 1024
#define ATLAS_H 1024
#define FONT_COUNT 5
#define GLYPH_SLOTS 4096
#define VERT_KAP 65536
#define V3_KAP 8192
#define I3_KAP 49152
#define GRID_KAP 4096

/* =====================================================================
 * Status global
 * ===================================================================== */
static int g_w = 1280, g_h = 800;
static int g_fb_w = 1280, g_fb_h = 800;
static int g_headless = 0;
static int g_mode_uji = 0;
static int g_frame = 0;
static int g_max_frames = 3;
static int g_selesai = 0;
static int g_sdl_aktif = 0;
static int g_gl_aktif = 0;
static int g_font_ok = 0;
static int g_debug = 0;
#define DBG(...) do { if (g_debug) { fprintf(stderr, "dbg: " __VA_ARGS__); fflush(stderr); } } while (0)

static SDL_Window *g_window = NULL;
static SDL_GLContext g_glctx = NULL;

/* Input */
static int g_mx = 0, g_my = 0;
static int g_mdown = 0, g_mclick = 0, g_mrelease = 0, g_mwheel = 0;
static int g_keys[512];
static int g_mdown_sebelum = 0;

/* Statistik (headless / uji) */
static int g_stat_kotak = 0;
static int g_stat_garis = 0;
static int g_stat_teks = 0;
static int g_stat_tris = 0;
static int g_stat_frame = 0;

/* =====================================================================
 * Font & atlas glyph
 * ===================================================================== */
static const char *FONT_NAMES[FONT_COUNT] = {
    "Inter-Regular.ttf",
    "Inter-Medium.ttf",
    "Inter-SemiBold.ttf",
    "JetBrainsMono-Regular.ttf",
    "JetBrainsMono-Medium.ttf",
};

static unsigned char *g_font_data[FONT_COUNT];
static int g_font_size[FONT_COUNT];
static stbtt_fontinfo g_font[FONT_COUNT];

static unsigned char g_atlas[ATLAS_W * ATLAS_H];
static int g_atlas_x = 2, g_atlas_y = 0, g_atlas_rowh = 0;
static int g_atlas_dirty = 1;

typedef struct {
    int used;
    uint32_t key_font;
    uint32_t key_px;
    uint32_t key_cp;
    int w, h;
    int xoff, yoff;
    float xadv;
    float u0, v0, u1, v1;
} Glyph;

static Glyph g_glyphs[GLYPH_SLOTS];

static int baca_berkas(const char *path, unsigned char **out, int *out_len) {
    FILE *f = fopen(path, "rb");
    long n;
    unsigned char *buf;
    if (!f) return -1;
    if (fseek(f, 0, SEEK_END) != 0) { fclose(f); return -1; }
    n = ftell(f);
    if (n <= 0 || n > 8 * 1024 * 1024) { fclose(f); return -1; }
    if (fseek(f, 0, SEEK_SET) != 0) { fclose(f); return -1; }
    buf = (unsigned char *)malloc((size_t)n);
    if (!buf) { fclose(f); return -1; }
    if (fread(buf, 1, (size_t)n, f) != (size_t)n) { free(buf); fclose(f); return -1; }
    fclose(f);
    *out = buf;
    *out_len = (int)n;
    return 0;
}

static int cari_font(const char *nama, char *out, size_t cap) {
    const char *env = getenv("FLOWFORM_FONTS");
    const char *dirs[6];
    int i;
    dirs[0] = env;
    dirs[1] = "native/assets/fonts";
    dirs[2] = "assets/fonts";
    dirs[3] = "../native/assets/fonts";
    dirs[4] = "../../native/assets/fonts";
    dirs[5] = "../assets/fonts";
    for (i = 0; i < 6; i++) {
        if (!dirs[i] || !dirs[i][0]) continue;
        snprintf(out, cap, "%s/%s", dirs[i], nama);
        if (access(out, R_OK) == 0) return 0;
    }
    return -1;
}

static void muat_font(void) {
    int i, ok = 1;
    memset(g_font_data, 0, sizeof(g_font_data));
    memset(g_font_size, 0, sizeof(g_font_size));
    memset(g_font, 0, sizeof(g_font));
    for (i = 0; i < FONT_COUNT; i++) {
        char path[1024];
        if (cari_font(FONT_NAMES[i], path, sizeof(path)) != 0 ||
            baca_berkas(path, &g_font_data[i], &g_font_size[i]) != 0) {
            fprintf(stderr, "flowform-native: font tidak ditemukan: %s (set FLOWFORM_FONTS)\n", FONT_NAMES[i]);
            ok = 0;
            continue;
        }
        if (!stbtt_InitFont(&g_font[i], g_font_data[i], stbtt_GetFontOffsetForIndex(g_font_data[i], 0))) {
            fprintf(stderr, "flowform-native: gagal membaca font: %s\n", path);
            ok = 0;
        }
    }
    g_font_ok = ok;
    memset(g_glyphs, 0, sizeof(g_glyphs));
    memset(g_atlas, 0, sizeof(g_atlas));
    g_atlas[0] = 255; /* piksel putih untuk quad solid */
    g_atlas_x = 2;
    g_atlas_y = 0;
    g_atlas_rowh = 0;
    g_atlas_dirty = 1;
}

static void bersihkan_font(void) {
    int i;
    for (i = 0; i < FONT_COUNT; i++) {
        free(g_font_data[i]);
        g_font_data[i] = NULL;
    }
}

static uint32_t utf8_next(const unsigned char **pp) {
    const unsigned char *p = *pp;
    unsigned int c = *p++;
    uint32_t cp;
    int n;
    if (c < 0x80) { *pp = p; return c; }
    if ((c & 0xE0) == 0xC0) { cp = c & 0x1F; n = 1; }
    else if ((c & 0xF0) == 0xE0) { cp = c & 0x0F; n = 2; }
    else if ((c & 0xF8) == 0xF0) { cp = c & 0x07; n = 3; }
    else { *pp = p; return '?'; }
    while (n-- > 0 && (*p & 0xC0) == 0x80) {
        cp = (cp << 6) | (*p++ & 0x3F);
    }
    *pp = p;
    return cp;
}

static int atlas_pesan(int w, int h, int *ax, int *ay) {
    if (w <= 0 || h <= 0) return -1;
    if (g_atlas_x + w + 1 > ATLAS_W) {
        g_atlas_x = 1;
        g_atlas_y += g_atlas_rowh + 1;
        g_atlas_rowh = 0;
    }
    if (g_atlas_y + h + 1 > ATLAS_H) return -1;
    *ax = g_atlas_x;
    *ay = g_atlas_y;
    g_atlas_x += w + 1;
    if (h > g_atlas_rowh) g_atlas_rowh = h;
    return 0;
}

static Glyph *ambil_glyph(int font, int px, uint32_t cp) {
    static Glyph dummy;
    uint32_t h;
    int probe;
    Glyph *g;
    if (font < 0 || font >= FONT_COUNT) font = 0;
    if (px < 6) px = 6;
    if (px > 96) px = 96;
    h = (cp * 2654435761u) ^ ((uint32_t)font * 97u) ^ ((uint32_t)px * 31u);
    h &= (GLYPH_SLOTS - 1);
    for (probe = 0; probe < GLYPH_SLOTS; probe++) {
        g = &g_glyphs[(h + (uint32_t)probe) & (GLYPH_SLOTS - 1)];
        if (!g->used) break;
        if (g->key_font == (uint32_t)font && g->key_px == (uint32_t)px && g->key_cp == cp) return g;
    }
    if (probe >= GLYPH_SLOTS) return &dummy;
    g = &g_glyphs[(h + (uint32_t)probe) & (GLYPH_SLOTS - 1)];
    memset(g, 0, sizeof(*g));
    g->used = 1;
    g->key_font = (uint32_t)font;
    g->key_px = (uint32_t)px;
    g->key_cp = cp;
    if (!g_font_ok) {
        g->xadv = (cp == ' ') ? (float)px * 0.28f : (float)px * 0.56f;
        return g;
    }
    {
        float scale = stbtt_ScaleForPixelHeight(&g_font[font], (float)px);
        int adv = 0, lsb = 0;
        int x0 = 0, y0 = 0, x1 = 0, y1 = 0;
        int w, hh, ax = 0, ay = 0;
        stbtt_GetCodepointHMetrics(&g_font[font], (int)cp, &adv, &lsb);
        g->xadv = (float)adv * scale;
        if (cp == ' ' || cp == '\t' || cp == '\n' || cp == '\r') return g;
        stbtt_GetCodepointBitmapBox(&g_font[font], (int)cp, scale, scale, &x0, &y0, &x1, &y1);
        w = x1 - x0;
        hh = y1 - y0;
        if (w <= 0 || hh <= 0) return g;
        if (atlas_pesan(w, hh, &ax, &ay) != 0) return g;
        stbtt_MakeCodepointBitmap(&g_font[font], g_atlas + (size_t)ay * ATLAS_W + (size_t)ax,
                                  w, hh, ATLAS_W, scale, scale, (int)cp);
        g->w = w;
        g->h = hh;
        g->xoff = x0;
        g->yoff = y0;
        g->u0 = (float)ax / (float)ATLAS_W;
        g->v0 = (float)ay / (float)ATLAS_H;
        g->u1 = (float)(ax + w) / (float)ATLAS_W;
        g->v1 = (float)(ay + hh) / (float)ATLAS_H;
        g_atlas_dirty = 1;
    }
    return g;
}

/* =====================================================================
 * Vertex 2D & primitif gambar (batching)
 * ===================================================================== */
typedef struct {
    float x, y;
    float u, v;
    uint8_t r, g, b, a;
} Vertex;

static Vertex *g_v = NULL;
static int g_vn = 0;
static int g_vcap = 0;

static int pastikan_vertex(int n) {
    if (g_vn + n <= g_vcap) return 0;
    {
        int cap = g_vcap ? g_vcap : 4096;
        Vertex *baru;
        while (cap < g_vn + n) cap *= 2;
        baru = (Vertex *)realloc(g_v, (size_t)cap * sizeof(Vertex));
        if (!baru) return -1;
        g_v = baru;
        g_vcap = cap;
    }
    return 0;
}

static void dorong_v(float x, float y, float u, float v, uint32_t rgb, float a) {
    Vertex *t;
    if (pastikan_vertex(1) != 0) return;
    t = &g_v[g_vn++];
    t->x = x; t->y = y; t->u = u; t->v = v;
    t->r = (uint8_t)((rgb >> 16) & 255);
    t->g = (uint8_t)((rgb >> 8) & 255);
    t->b = (uint8_t)(rgb & 255);
    t->a = (uint8_t)(a * 255.0f + 0.5f);
}

static void emit_quad(float x0, float y0, float x1, float y1,
                      float u0, float v0, float u1, float v1,
                      uint32_t rgb, float a) {
    dorong_v(x0, y0, u0, v0, rgb, a);
    dorong_v(x1, y0, u1, v0, rgb, a);
    dorong_v(x1, y1, u1, v1, rgb, a);
    dorong_v(x0, y0, u0, v0, rgb, a);
    dorong_v(x1, y1, u1, v1, rgb, a);
    dorong_v(x0, y1, u0, v1, rgb, a);
}

static void emit_putih(float x0, float y0, float x1, float y1, uint32_t rgb, float a) {
    const float u = 0.5f / (float)ATLAS_W, v = 0.5f / (float)ATLAS_H;
    emit_quad(x0, y0, x1, y1, u, v, u, v, rgb, a);
}

static int lebar_teks_ukur(const char *s, int px, int font) {
    const unsigned char *p;
    int w = 0;
    if (!s) return 0;
    p = (const unsigned char *)s;
    while (*p) {
        uint32_t cp = utf8_next(&p);
        if (cp == '\n' || cp == '\r') continue;
        w += (int)lroundf(ambil_glyph(font, px, cp)->xadv);
    }
    return w;
}

static int gambar_teks_raw(int x, int y, const char *s, int px, uint32_t rgb, int rata, int font) {
    const unsigned char *p;
    int w, startx, pen, baseline = y;
    if (!s) return 0;
    if (font < 0 || font >= FONT_COUNT) font = 0;
    w = lebar_teks_ukur(s, px, font);
    startx = x;
    if (rata == 1) startx = x - w / 2;
    else if (rata == 2) startx = x - w;
    if (g_font_ok) {
        float scale = stbtt_ScaleForPixelHeight(&g_font[font], (float)px);
        int asc = 0, desc = 0, gap = 0;
        stbtt_GetFontVMetrics(&g_font[font], &asc, &desc, &gap);
        baseline = y + (int)lroundf((float)asc * scale);
    } else {
        baseline = y + px;
    }
    pen = startx;
    p = (const unsigned char *)s;
    while (*p) {
        uint32_t cp = utf8_next(&p);
        Glyph *g = ambil_glyph(font, px, cp);
        if (g->used && g->w > 0 && g->h > 0) {
            int gx = pen + g->xoff;
            int gy = baseline + g->yoff;
            emit_quad((float)gx, (float)gy, (float)(gx + g->w), (float)(gy + g->h),
                      g->u0, g->v0, g->u1, g->v1, rgb, 1.0f);
        }
        pen += (int)lroundf(g->xadv);
    }
    return w;
}

/* =====================================================================
 * 3D: mesh lathe placeholder + grid lantai
 * ===================================================================== */
typedef struct {
    float x, y, z;
    float nx, ny, nz;
} V3;

static V3 g_mesh_v[V3_KAP];
static uint16_t g_mesh_i[I3_KAP];
static uint16_t g_mesh_l[I3_KAP];
static int g_mesh_nv = 0, g_mesh_ni = 0, g_mesh_nl = 0;
static V3 g_grid_v[GRID_KAP];
static int g_grid_nv = 0;
static int g_grid_minor_n = 0;   /* [0, minor) = grid minor 2mm */
static int g_grid_major_end = 0; /* [minor, major_end) = grid mayor 10mm; lalu 4 vertex sumbu */

static int g_3d_aktif = 0;
static int g_3d_x = 0, g_3d_y = 0, g_3d_w = 0, g_3d_h = 0;
static int g_3d_param[9];
static int g_3d_theta = 30000, g_3d_phi = 14000, g_3d_zoom = 1000, g_3d_mode = 0;
static int g_3d_material_rgb = 0xDCE8F2; /* PET; diganti Alir sesuai bahan aktif */

static int v3_tambah(float x, float y, float z, float nx, float ny, float nz) {
    V3 *v;
    if (g_mesh_nv >= V3_KAP) return 0;
    v = &g_mesh_v[g_mesh_nv];
    v->x = x; v->y = y; v->z = z;
    v->nx = nx; v->ny = ny; v->nz = nz;
    return g_mesh_nv++;
}

static void i3_tri(uint16_t a, uint16_t b, uint16_t c) {
    if (g_mesh_ni + 3 > I3_KAP) return;
    g_mesh_i[g_mesh_ni++] = a;
    g_mesh_i[g_mesh_ni++] = b;
    g_mesh_i[g_mesh_ni++] = c;
    if (g_mesh_nl + 6 <= I3_KAP) {
        g_mesh_l[g_mesh_nl++] = a; g_mesh_l[g_mesh_nl++] = b;
        g_mesh_l[g_mesh_nl++] = b; g_mesh_l[g_mesh_nl++] = c;
        g_mesh_l[g_mesh_nl++] = c; g_mesh_l[g_mesh_nl++] = a;
    }
}

/* Profil lathe di bidang XY (radius r, tinggi y) diputar mengelilingi sumbu Y.
 * Normal dihitung halus per titik profil (rata-rata segmen bersebelahan). */
static void lathe_tambah(const float *pr, const float *py, int n, int seg) {
    float sr[32], sy[32], nr[32], ny[32];
    int s, j, i;
    if (n < 2 || n > 32) return;
    for (s = 0; s + 1 < n; s++) {
        float dr = pr[s + 1] - pr[s];
        float dy = py[s + 1] - py[s];
        float len = sqrtf(dr * dr + dy * dy);
        if (len < 1e-6f) { sr[s] = 0.0f; sy[s] = 1.0f; }
        else { sr[s] = dy / len; sy[s] = -dr / len; }
    }
    for (i = 0; i < n; i++) {
        float ar, ay, len;
        if (i == 0) { ar = sr[0]; ay = sy[0]; }
        else if (i == n - 1) { ar = sr[n - 2]; ay = sy[n - 2]; }
        else { ar = sr[i - 1] + sr[i]; ay = sy[i - 1] + sy[i]; }
        len = sqrtf(ar * ar + ay * ay);
        if (len < 1e-5f) { int k = (i < n - 1) ? i : n - 2; ar = sr[k]; ay = sy[k]; len = 1.0f; }
        nr[i] = ar / len;
        ny[i] = ay / len;
    }
    if (g_mesh_nv + n * (seg + 1) > V3_KAP) return;
    {
        int base = g_mesh_nv;
        for (i = 0; i < n; i++) {
            for (j = 0; j <= seg; j++) {
                float a = (float)j * 2.0f * (float)M_PI / (float)seg;
                float c = cosf(a), sn = sinf(a);
                v3_tambah(pr[i] * c, py[i], pr[i] * sn, nr[i] * c, ny[i], nr[i] * sn);
            }
        }
        for (i = 0; i + 1 < n; i++) {
            for (j = 0; j < seg; j++) {
                uint16_t a0 = (uint16_t)(base + i * (seg + 1) + j);
                uint16_t a1 = (uint16_t)(base + i * (seg + 1) + j + 1);
                uint16_t b0 = (uint16_t)(base + (i + 1) * (seg + 1) + j);
                uint16_t b1 = (uint16_t)(base + (i + 1) * (seg + 1) + j + 1);
                i3_tri(a0, a1, b1);
                i3_tri(a0, b1, b0);
            }
        }
    }
}

/* Torus pada bidang XY (pegangan botol) di pusat (cx, cy). */
static void torus_xy_tambah(float cx, float cy, float R, float r, int su, int sv) {
    int i, j, base;
    if (g_mesh_nv + (su + 1) * (sv + 1) > V3_KAP) return;
    base = g_mesh_nv;
    for (i = 0; i <= su; i++) {
        float u = (float)i * 2.0f * (float)M_PI / (float)su;
        float cu = cosf(u), su_ = sinf(u);
        for (j = 0; j <= sv; j++) {
            float v = (float)j * 2.0f * (float)M_PI / (float)sv;
            float cv = cosf(v), sv_ = sinf(v);
            float rr = R + r * cv;
            v3_tambah(cx + rr * cu, cy + rr * su_, r * sv_,
                      cv * cu, cv * su_, sv_);
        }
    }
    for (i = 0; i < su; i++) {
        for (j = 0; j < sv; j++) {
            uint16_t a = (uint16_t)(base + i * (sv + 1) + j);
            uint16_t b = (uint16_t)(base + (i + 1) * (sv + 1) + j);
            uint16_t c = (uint16_t)(base + (i + 1) * (sv + 1) + j + 1);
            uint16_t d = (uint16_t)(base + i * (sv + 1) + j + 1);
            i3_tri(a, b, c);
            i3_tri(a, c, d);
        }
    }
}

/* Cincin tipis mengelilingi sumbu Y (ulir leher). */
static void cincin_y_tambah(float y0, float R, float r, int su, int sv) {
    int i, j, base;
    if (g_mesh_nv + (su + 1) * (sv + 1) > V3_KAP) return;
    base = g_mesh_nv;
    for (i = 0; i <= su; i++) {
        float u = (float)i * 2.0f * (float)M_PI / (float)su;
        float cu = cosf(u), su_ = sinf(u);
        for (j = 0; j <= sv; j++) {
            float v = (float)j * 2.0f * (float)M_PI / (float)sv;
            float cv = cosf(v), sv_ = sinf(v);
            float rr = R + r * cv;
            v3_tambah(rr * cu, y0 + r * sv_, rr * su_,
                      cv * cu, sv_, cv * su_);
        }
    }
    for (i = 0; i < su; i++) {
        for (j = 0; j < sv; j++) {
            uint16_t a = (uint16_t)(base + i * (sv + 1) + j);
            uint16_t b = (uint16_t)(base + (i + 1) * (sv + 1) + j);
            uint16_t c = (uint16_t)(base + (i + 1) * (sv + 1) + j + 1);
            uint16_t d = (uint16_t)(base + i * (sv + 1) + j + 1);
            i3_tri(a, b, c);
            i3_tri(a, c, d);
        }
    }
}

/* Bangun mesh placeholder dari 9 parameter (mili-mm): botol lathe berongga
 * dengan bahu membulat, bibir leher, ulir, dan pegangan torus. */
static void bangun_mesh_3d(void) {
    float r = (float)g_3d_param[0] / 1000.0f;
    float h = (float)g_3d_param[1] / 1000.0f;
    float tw = (float)g_3d_param[2] / 1000.0f;
    float rn = (float)g_3d_param[3] / 1000.0f;
    float hn = (float)g_3d_param[4] / 1000.0f;
    float hb = (float)g_3d_param[5] / 1000.0f;
    float lp = (float)g_3d_param[6] / 1000.0f;
    float tp = (float)g_3d_param[7] / 1000.0f;
    float tu = (float)g_3d_param[8] / 1000.0f;
    float pr[24], py[24];
    int n = 0;
    float top, inner_r, inner_y;
    if (r < 4.0f) r = 4.0f;
    if (h < 4.0f) h = 4.0f;
    if (rn < 1.5f) rn = 1.5f;
    if (hn < 2.0f) hn = 2.0f;
    if (hb < 1.0f) hb = 1.0f;
    if (tw < 0.8f) tw = 0.8f;
    if (tw > rn * 0.32f) tw = rn * 0.32f;
    if (tw > r * 0.30f) tw = r * 0.30f;
    if (tw < 0.6f) tw = 0.6f;
    top = h + hb + hn;
    inner_r = r - tw;
    if (inner_r < 1.0f) inner_r = 1.0f;
    inner_y = tw + 1.6f;

    pr[n] = 0.0f; py[n] = 0.0f; n++;
    pr[n] = r - 3.2f; py[n] = 0.0f; n++;
    pr[n] = r; py[n] = 3.0f; n++;
    pr[n] = r; py[n] = h; n++;
    pr[n] = r * 0.84f + rn * 0.16f; py[n] = h + hb * 0.40f; n++;
    pr[n] = r * 0.45f + rn * 0.55f; py[n] = h + hb * 0.80f; n++;
    pr[n] = rn; py[n] = h + hb; n++;
    pr[n] = rn; py[n] = top - 2.8f; n++;
    pr[n] = rn + 1.1f; py[n] = top - 1.1f; n++;
    pr[n] = rn + 1.1f; py[n] = top; n++;
    pr[n] = rn + 1.1f - tw; py[n] = top; n++;
    pr[n] = rn + 1.1f - tw; py[n] = top - 6.5f; n++;
    pr[n] = rn - tw * 0.55f; py[n] = h + hb + 2.6f; n++;
    pr[n] = inner_r; py[n] = h + 1.6f; n++;
    pr[n] = inner_r; py[n] = inner_y; n++;
    pr[n] = 0.0f; py[n] = inner_y; n++;

    g_mesh_nv = 0; g_mesh_ni = 0; g_mesh_nl = 0;
    lathe_tambah(pr, py, n, 64);
    if (tu > 0.05f) {
        cincin_y_tambah(h + hb + hn * 0.34f, rn + tu * 0.12f, tu * 0.42f, 28, 10);
        cincin_y_tambah(h + hb + hn * 0.68f, rn + tu * 0.12f, tu * 0.42f, 28, 10);
    }
    if (lp > 0.5f && tp > 0.1f) {
        float R = lp * 0.58f;
        float rt = tp * 0.52f;
        if (rt > R * 0.6f) rt = R * 0.6f;
        torus_xy_tambah(r + R * 0.55f, h * 0.47f, R, rt, 40, 18);
    }
    /* Setara computeVertexNormals(): pastikan semua normal verteks ternormalisasi
     * sehingga shading permukaan halus dan tidak bergerigi. */
    {
        int i;
        for (i = 0; i < g_mesh_nv; i++) {
            float nx = g_mesh_v[i].nx, ny = g_mesh_v[i].ny, nz = g_mesh_v[i].nz;
            float len = sqrtf(nx * nx + ny * ny + nz * nz);
            if (len > 1e-6f) {
                g_mesh_v[i].nx = nx / len;
                g_mesh_v[i].ny = ny / len;
                g_mesh_v[i].nz = nz / len;
            } else {
                g_mesh_v[i].nx = 0.0f; g_mesh_v[i].ny = 1.0f; g_mesh_v[i].nz = 0.0f;
            }
        }
    }
}

static void grid_tambah_garis(float x1, float z1, float x2, float z2, float y) {
    if (g_grid_nv + 2 > GRID_KAP) return;
    g_grid_v[g_grid_nv++] = (V3){x1, y, z1, 0.0f, 1.0f, 0.0f};
    g_grid_v[g_grid_nv++] = (V3){x2, y, z2, 0.0f, 1.0f, 0.0f};
}

/* Grid lantai dua lapis: minor 2mm (#24272E), mayor 10mm (#353942),
 * lalu sumbu X (#EF4444) dan Z (#3B82F6) presisi di bidang XZ. */
static void bangun_grid_3d(void) {
    float r = (float)g_3d_param[0] / 1000.0f;
    float h = (float)g_3d_param[1] / 1000.0f;
    float ext = (h > r * 2.0f ? h : r * 2.0f) * 1.25f;
    int n, i;
    float start, len;
    if (ext < 20.0f) ext = 20.0f;
    g_grid_nv = 0;

    n = (int)(ext / 2.0f);
    if (n > 140) n = 140;
    if (n < 10) n = 10;
    start = -(float)n * 2.0f;
    for (i = -n; i <= n; i++) {
        float p = (float)i * 2.0f;
        grid_tambah_garis(p, start, p, -start, 0.0f);
        grid_tambah_garis(start, p, -start, p, 0.0f);
    }
    g_grid_minor_n = g_grid_nv;

    n = (int)(ext / 10.0f);
    if (n > 28) n = 28;
    if (n < 2) n = 2;
    start = -(float)n * 10.0f;
    for (i = -n; i <= n; i++) {
        float p = (float)i * 10.0f;
        grid_tambah_garis(p, start, p, -start, 0.02f);
        grid_tambah_garis(start, p, -start, p, 0.02f);
    }
    g_grid_major_end = g_grid_nv;

    len = (float)n * 10.0f;
    grid_tambah_garis(-len, 0.0f, len, 0.0f, 0.04f);
    grid_tambah_garis(0.0f, -len, 0.0f, len, 0.04f);
}

/* =====================================================================
 * Matematika mat4 (kolom-mayor)
 * ===================================================================== */
static void mat4_persp(float m[16], float fovy_deg, float aspect, float zn, float zf) {
    float f = 1.0f / tanf(fovy_deg * (float)M_PI / 360.0f);
    int i;
    for (i = 0; i < 16; i++) m[i] = 0.0f;
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (zf + zn) / (zn - zf);
    m[11] = -1.0f;
    m[14] = (2.0f * zf * zn) / (zn - zf);
}

static void mat4_look(float m[16], float ex, float ey, float ez,
                      float tx, float ty, float tz) {
    float fx = tx - ex, fy = ty - ey, fz = tz - ez;
    float fl = sqrtf(fx * fx + fy * fy + fz * fz);
    float sx, sy, sz, sl;
    float ux = 0.0f, uy = 1.0f, uz = 0.0f;
    float ux2, uy2, uz2;
    if (fl < 1e-6f) fl = 1.0f;
    fx /= fl; fy /= fl; fz /= fl;
    sx = fy * uz - fz * uy;
    sy = fz * ux - fx * uz;
    sz = fx * uy - fy * ux;
    sl = sqrtf(sx * sx + sy * sy + sz * sz);
    if (sl < 1e-6f) { sx = 1.0f; sy = 0.0f; sz = 0.0f; } else { sx /= sl; sy /= sl; sz /= sl; }
    ux2 = sy * fz - sz * fy;
    uy2 = sz * fx - sx * fz;
    uz2 = sx * fy - sy * fx;
    m[0] = sx; m[1] = ux2; m[2] = -fx; m[3] = 0.0f;
    m[4] = sy; m[5] = uy2; m[6] = -fy; m[7] = 0.0f;
    m[8] = sz; m[9] = uz2; m[10] = -fz; m[11] = 0.0f;
    m[12] = -(sx * ex + sy * ey + sz * ez);
    m[13] = -(ux2 * ex + uy2 * ey + uz2 * ez);
    m[14] = (fx * ex + fy * ey + fz * ez);
    m[15] = 1.0f;
}

static void mat4_mul(float o[16], const float a[16], const float b[16]) {
    float t[16];
    int c, r;
    for (c = 0; c < 4; c++) {
        for (r = 0; r < 4; r++) {
            t[c * 4 + r] = a[0 * 4 + r] * b[c * 4 + 0] +
                           a[1 * 4 + r] * b[c * 4 + 1] +
                           a[2 * 4 + r] * b[c * 4 + 2] +
                           a[3 * 4 + r] * b[c * 4 + 3];
        }
    }
    memcpy(o, t, sizeof(t));
}

/* =====================================================================
 * OpenGL ES 3.0
 * ===================================================================== */
static GLuint g_prog2d = 0, g_prog3d = 0, g_progShadow = 0;
static GLuint g_vao2d = 0, g_vbo2d = 0, g_tex = 0;
static GLuint g_vao3d = 0, g_vbo3d = 0, g_ebo3d = 0;
static GLuint g_vaoShadow = 0, g_vboShadow = 0;
static GLint g_u2d_view = -1, g_u2d_tex = -1;
static GLint g_u3d_mvp = -1, g_u3d_warna = -1, g_u3d_terang = -1, g_u3d_bias = -1;
static GLint g_u3d_rough = -1, g_u3d_clearcoat = -1;
static GLint g_us_mvp = -1, g_us_pusat = -1, g_us_radius = -1;

static const char *VS2D =
    "#version 300 es\n"
    "layout(location=0) in vec2 a_pos;\n"
    "layout(location=1) in vec4 a_col;\n"
    "layout(location=2) in vec2 a_uv;\n"
    "uniform vec2 u_view;\n"
    "out vec4 v_col; out vec2 v_uv;\n"
    "void main() {\n"
    "  vec2 ndc = vec2(a_pos.x / u_view.x * 2.0 - 1.0, 1.0 - a_pos.y / u_view.y * 2.0);\n"
    "  gl_Position = vec4(ndc, 0.0, 1.0);\n"
    "  v_col = a_col; v_uv = a_uv;\n"
    "}\n";

static const char *FS2D =
    "#version 300 es\n"
    "precision mediump float;\n"
    "in vec4 v_col; in vec2 v_uv;\n"
    "uniform sampler2D u_tex;\n"
    "out vec4 o;\n"
    "void main() {\n"
    "  float a = texture(u_tex, v_uv).r;\n"
    "  o = vec4(v_col.rgb, v_col.a * a);\n"
    "}\n";

static const char *VS3D =
    "#version 300 es\n"
    "layout(location=0) in vec3 a_pos;\n"
    "layout(location=1) in vec3 a_nrm;\n"
    "uniform mat4 u_mvp;\n"
    "uniform float u_bias;\n"
    "out vec3 v_n;\n"
    "void main() {\n"
    "  vec4 p = u_mvp * vec4(a_pos, 1.0);\n"
    "  gl_Position = vec4(p.xyz - vec3(0.0, 0.0, u_bias * p.w), p.w);\n"
    "  v_n = a_nrm;\n"
    "}\n";

static const char *FS3D =
    "#version 300 es\n"
    "precision mediump float;\n"
    "in vec3 v_n;\n"
    "uniform vec3 u_warna;\n"
    "uniform float u_terang;\n"
    "uniform float u_rough;\n"
    "uniform float u_clearcoat;\n"
    "out vec4 o;\n"
    "void main() {\n"
    "  vec3 n = normalize(v_n);\n"
    "  if (u_terang > 0.99) { o = vec4(u_warna, 1.0); return; }\n"
    "  vec3 V = normalize(vec3(0.0, 0.35, 1.0));\n"
    "  vec3 key = normalize(vec3(0.60, 0.80, 0.45));\n"
    "  vec3 fill = normalize(vec3(-0.65, 0.32, 0.45));\n"
    "  vec3 rim = normalize(vec3(-0.55, 0.45, -0.80));\n"
    "  float dk = max(dot(n, key), 0.0);\n"
    "  float df = max(dot(n, fill), 0.0);\n"
    "  float dr = max(dot(n, rim), 0.0);\n"
    "  float rough = clamp(u_rough, 0.04, 1.0);\n"
    "  float shin = mix(180.0, 18.0, rough);\n"
    "  float spec = pow(max(dot(n, normalize(key + V)), 0.0), shin) * (1.0 - rough * 0.5);\n"
    "  float coat_shin = mix(260.0, 60.0, rough);\n"
    "  float coat = pow(max(dot(n, normalize(key + V)), 0.0), coat_shin) * u_clearcoat;\n"
    "  float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0) * (0.18 + 0.55 * u_clearcoat);\n"
    "  vec3 base = u_warna * (0.13 + 0.80 * dk + 0.30 * df + 0.24 * dr);\n"
    "  base += vec3(1.0) * (spec * 0.40 + coat * 0.65 + fres * 0.20);\n"
    "  o = vec4(base, 1.0);\n"
    "}\n";

static const char *VS_SHADOW =
    "#version 300 es\n"
    "layout(location=0) in vec2 a_uv;\n"
    "uniform mat4 u_mvp;\n"
    "uniform vec3 u_pusat;\n"
    "uniform float u_radius;\n"
    "out vec2 v_uv;\n"
    "void main() {\n"
    "  vec3 wp = vec3(u_pusat.x + a_uv.x * u_radius, u_pusat.y, u_pusat.z + a_uv.y * u_radius);\n"
    "  gl_Position = u_mvp * vec4(wp, 1.0);\n"
    "  v_uv = a_uv;\n"
    "}\n";

static const char *FS_SHADOW =
    "#version 300 es\n"
    "precision mediump float;\n"
    "in vec2 v_uv;\n"
    "out vec4 o;\n"
    "void main() {\n"
    "  float d = length(v_uv);\n"
    "  float a = smoothstep(1.0, 0.0, d);\n"
    "  a = a * a * 0.62;\n"
    "  o = vec4(0.03, 0.035, 0.045, a);\n"
    "}\n";

static GLuint kompilasi(GLenum jenis, const char *src) {
    GLuint s = glCreateShader(jenis);
    GLint ok = 0;
    glShaderSource(s, 1, &src, NULL);
    glCompileShader(s);
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char log[1024];
        glGetShaderInfoLog(s, (GLsizei)sizeof(log), NULL, log);
        fprintf(stderr, "flowform-native: shader error: %s\n", log);
        glDeleteShader(s);
        return 0;
    }
    return s;
}

static GLuint buat_program(const char *vs, const char *fs) {
    GLuint v = kompilasi(GL_VERTEX_SHADER, vs);
    GLuint f = kompilasi(GL_FRAGMENT_SHADER, fs);
    GLuint p;
    GLint ok = 0;
    if (!v || !f) { if (v) glDeleteShader(v); if (f) glDeleteShader(f); return 0; }
    p = glCreateProgram();
    glAttachShader(p, v);
    glAttachShader(p, f);
    glLinkProgram(p);
    glGetProgramiv(p, GL_LINK_STATUS, &ok);
    glDeleteShader(v);
    glDeleteShader(f);
    if (!ok) {
        char log[1024];
        glGetProgramInfoLog(p, (GLsizei)sizeof(log), NULL, log);
        fprintf(stderr, "flowform-native: link error: %s\n", log);
        glDeleteProgram(p);
        return 0;
    }
    return p;
}

static int siapkan_gl(void) {
    g_prog2d = buat_program(VS2D, FS2D);
    g_prog3d = buat_program(VS3D, FS3D);
    g_progShadow = buat_program(VS_SHADOW, FS_SHADOW);
    if (!g_prog2d || !g_prog3d || !g_progShadow) return -1;
    g_u2d_view = glGetUniformLocation(g_prog2d, "u_view");
    g_u2d_tex = glGetUniformLocation(g_prog2d, "u_tex");
    g_u3d_mvp = glGetUniformLocation(g_prog3d, "u_mvp");
    g_u3d_warna = glGetUniformLocation(g_prog3d, "u_warna");
    g_u3d_terang = glGetUniformLocation(g_prog3d, "u_terang");
    g_u3d_bias = glGetUniformLocation(g_prog3d, "u_bias");
    g_u3d_rough = glGetUniformLocation(g_prog3d, "u_rough");
    g_u3d_clearcoat = glGetUniformLocation(g_prog3d, "u_clearcoat");
    g_us_mvp = glGetUniformLocation(g_progShadow, "u_mvp");
    g_us_pusat = glGetUniformLocation(g_progShadow, "u_pusat");
    g_us_radius = glGetUniformLocation(g_progShadow, "u_radius");

    glGenVertexArrays(1, &g_vao2d);
    glGenBuffers(1, &g_vbo2d);
    glBindVertexArray(g_vao2d);
    glBindBuffer(GL_ARRAY_BUFFER, g_vbo2d);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(Vertex), (const void *)0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 4, GL_UNSIGNED_BYTE, GL_TRUE, sizeof(Vertex), (const void *)(uintptr_t)16);
    glEnableVertexAttribArray(2);
    glVertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, sizeof(Vertex), (const void *)(uintptr_t)8);
    glBindVertexArray(0);

    glGenVertexArrays(1, &g_vao3d);
    glGenBuffers(1, &g_vbo3d);
    glGenBuffers(1, &g_ebo3d);
    glBindVertexArray(g_vao3d);
    glBindBuffer(GL_ARRAY_BUFFER, g_vbo3d);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, g_ebo3d);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(V3), (const void *)0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(V3), (const void *)(uintptr_t)12);
    glBindVertexArray(0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);

    /* quad bayangan kontak (2D unit quad di bidang XZ) */
    {
        static const float quad[12] = {-1.0f, -1.0f, 1.0f, -1.0f, 1.0f, 1.0f,
                                       -1.0f, -1.0f, 1.0f, 1.0f, -1.0f, 1.0f};
        glGenVertexArrays(1, &g_vaoShadow);
        glGenBuffers(1, &g_vboShadow);
        glBindVertexArray(g_vaoShadow);
        glBindBuffer(GL_ARRAY_BUFFER, g_vboShadow);
        glBufferData(GL_ARRAY_BUFFER, sizeof(quad), quad, GL_STATIC_DRAW);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), (const void *)0);
        glBindVertexArray(0);
    }

    DBG("gl setup done, textures...\n");
    glGenTextures(1, &g_tex);
    glBindTexture(GL_TEXTURE_2D, g_tex);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    DBG("glTexImage2D...\n");
    glTexImage2D(GL_TEXTURE_2D, 0, GL_R8, ATLAS_W, ATLAS_H, 0, GL_RED, GL_UNSIGNED_BYTE, g_atlas);
    DBG("glTexImage2D ok glerr=%d\n", (int)glGetError());
    g_atlas_dirty = 0;

    glDisable(GL_CULL_FACE);
    glDisable(GL_DEPTH_TEST);
    g_gl_aktif = 1;
    return 0;
}

static void hancurkan_gl(void) {
    if (!g_gl_aktif) return;
    if (g_vao2d) glDeleteVertexArrays(1, &g_vao2d);
    if (g_vbo2d) glDeleteBuffers(1, &g_vbo2d);
    if (g_vao3d) glDeleteVertexArrays(1, &g_vao3d);
    if (g_vbo3d) glDeleteBuffers(1, &g_vbo3d);
    if (g_ebo3d) glDeleteBuffers(1, &g_ebo3d);
    if (g_tex) glDeleteTextures(1, &g_tex);
    if (g_prog2d) glDeleteProgram(g_prog2d);
    if (g_prog3d) glDeleteProgram(g_prog3d);
    if (g_progShadow) glDeleteProgram(g_progShadow);
    if (g_vaoShadow) glDeleteVertexArrays(1, &g_vaoShadow);
    if (g_vboShadow) glDeleteBuffers(1, &g_vboShadow);
    g_vao2d = g_vbo2d = g_vao3d = g_vbo3d = g_ebo3d = g_tex = 0;
    g_vaoShadow = g_vboShadow = 0;
    g_prog2d = g_prog3d = g_progShadow = 0;
    g_gl_aktif = 0;
}

static void dump_ppm(const char *path) {
    int x, y;
    unsigned char *px;
    FILE *f;
    if (!g_fb_w || !g_fb_h) return;
    px = (unsigned char *)malloc((size_t)g_fb_w * (size_t)g_fb_h * 4u);
    if (!px) return;
    glReadPixels(0, 0, g_fb_w, g_fb_h, GL_RGBA, GL_UNSIGNED_BYTE, px);
    f = fopen(path, "wb");
    if (!f) { free(px); return; }
    fprintf(f, "P6\n%d %d\n255\n", g_fb_w, g_fb_h);
    for (y = g_fb_h - 1; y >= 0; y--) {
        for (x = 0; x < g_fb_w; x++) {
            fwrite(px + ((size_t)y * (size_t)g_fb_w + (size_t)x) * 4u, 1, 3, f);
        }
    }
    fclose(f);
    free(px);
}

static void gambar_3d(void) {
    float mvp[16], proj[16], view[16];
    float r = (float)g_3d_param[0] / 1000.0f;
    float h = (float)g_3d_param[1] / 1000.0f;
    float hn = (float)g_3d_param[4] / 1000.0f;
    float hb = (float)g_3d_param[5] / 1000.0f;
    float top = h + hb + hn;
    float ext = (top > r * 2.0f ? top : r * 2.0f);
    float theta, phi, zoom, dist, ex, ey, ez, ty;
    int sx, sy, sw, sh;
    if (ext < 20.0f) ext = 20.0f;
    DBG("3d: bangun grid/mesh\n");
    bangun_grid_3d();
    bangun_mesh_3d();
    g_stat_tris = g_mesh_ni / 3;
    DBG("3d: nv=%d ni=%d nl=%d\n", g_mesh_nv, g_mesh_ni, g_mesh_nl);

    sx = (int)((int64_t)g_3d_x * g_fb_w / g_w);
    sw = (int)((int64_t)g_3d_w * g_fb_w / g_w);
    sh = (int)((int64_t)g_3d_h * g_fb_h / g_h);
    sy = g_fb_h - (int)((int64_t)(g_3d_y + g_3d_h) * g_fb_h / g_h);
    if (sx < 0) sx = 0;
    if (sy < 0) sy = 0;
    glEnable(GL_SCISSOR_TEST);
    glScissor(sx, sy, sw, sh);
    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glDepthMask(GL_TRUE);
    glClear(GL_DEPTH_BUFFER_BIT);

    theta = (float)g_3d_theta * (float)M_PI / 180000.0f;
    phi = (float)g_3d_phi * (float)M_PI / 180000.0f;
    if (phi < -1.35f) phi = -1.35f;
    if (phi > 1.45f) phi = 1.45f;
    zoom = (float)g_3d_zoom / 1000.0f;
    if (zoom < 0.25f) zoom = 0.25f;
    if (zoom > 6.0f) zoom = 6.0f;
    dist = ext * 2.6f / zoom;
    ty = top * 0.5f;
    ex = dist * cosf(phi) * sinf(theta);
    ey = ty + dist * sinf(phi);
    ez = dist * cosf(phi) * cosf(theta);
    mat4_persp(proj, 38.0f, (float)sw / (float)(sh > 0 ? sh : 1), ext * 0.04f, ext * 12.0f + 200.0f);
    mat4_look(view, ex, ey, ez, 0.0f, ty, 0.0f);
    mat4_mul(mvp, proj, view);
    DBG("3d: mvp siap, scissor %d %d %d %d\n", sx, sy, sw, sh);

    glUseProgram(g_prog3d);
    glUniformMatrix4fv(g_u3d_mvp, 1, GL_FALSE, mvp);
    /* Material fisik CAD: roughness 0.22, clearcoat 0.80 (sesuai web). */
    glUniform1f(g_u3d_rough, 0.22f);
    glUniform1f(g_u3d_clearcoat, 0.80f);
    glBindVertexArray(g_vao3d);
    glBindBuffer(GL_ARRAY_BUFFER, g_vbo3d);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, g_ebo3d);

    /* grid lantai dua lapis + sumbu X/Z presisi (tidak kena cahaya) */
    glLineWidth(1.0f);
    glUniform1f(g_u3d_terang, 1.0f);
    glUniform1f(g_u3d_bias, 0.0f);
    DBG("3d: grid draw n=%d minor=%d major=%d\n", g_grid_nv, g_grid_minor_n, g_grid_major_end - g_grid_minor_n);
    glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_grid_nv * sizeof(V3)), g_grid_v, GL_STREAM_DRAW);
    glUniform3f(g_u3d_warna, 0x24 / 255.0f, 0x27 / 255.0f, 0x2E / 255.0f);
    glDrawArrays(GL_LINES, 0, g_grid_minor_n);
    glUniform3f(g_u3d_warna, 0x35 / 255.0f, 0x39 / 255.0f, 0x42 / 255.0f);
    glDrawArrays(GL_LINES, g_grid_minor_n, g_grid_major_end - g_grid_minor_n);
    glUniform3f(g_u3d_warna, 0xEF / 255.0f, 0x44 / 255.0f, 0x44 / 255.0f);
    glDrawArrays(GL_LINES, g_grid_major_end, 2);
    glUniform3f(g_u3d_warna, 0x3B / 255.0f, 0x82 / 255.0f, 0xF6 / 255.0f);
    glDrawArrays(GL_LINES, g_grid_major_end + 2, 2);
    glUniform3f(g_u3d_warna, 0.56f, 0.60f, 0.66f);
    DBG("3d: grid ok err=%d\n", (int)glGetError());

    /* bayangan kontak lembut di lantai */
    {
        float r0 = (float)g_3d_param[0] / 1000.0f;
        float rad = r0 * 1.55f + 6.0f;
        if (rad < 12.0f) rad = 12.0f;
        glUseProgram(g_progShadow);
        glUniformMatrix4fv(g_us_mvp, 1, GL_FALSE, mvp);
        glUniform3f(g_us_pusat, 0.0f, 0.15f, 0.0f);
        glUniform1f(g_us_radius, rad);
        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
        glDepthMask(GL_FALSE);
        glBindVertexArray(g_vaoShadow);
        glDrawArrays(GL_TRIANGLES, 0, 6);
        glDepthMask(GL_TRUE);
        glDisable(GL_BLEND);
        glUseProgram(g_prog3d);
        glBindVertexArray(g_vao3d);
        glBindBuffer(GL_ARRAY_BUFFER, g_vbo3d);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, g_ebo3d);
    }

    /* mesh */
    if (g_mesh_nv > 0) {
        glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_mesh_nv * sizeof(V3)), g_mesh_v, GL_STREAM_DRAW);
        DBG("3d: mesh draw mode=%d\n", g_3d_mode);
        if (g_3d_mode == 1) {
            glLineWidth(1.0f);
            glUniform3f(g_u3d_warna, 0.80f, 0.83f, 0.88f);
            glUniform1f(g_u3d_terang, 1.0f);
            glUniform1f(g_u3d_bias, 0.0004f);
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_mesh_nl * sizeof(uint16_t)), g_mesh_l, GL_STREAM_DRAW);
            glDrawElements(GL_LINES, g_mesh_nl, GL_UNSIGNED_SHORT, (const void *)0);
        } else {
            float mr = (float)((g_3d_material_rgb >> 16) & 255) / 255.0f;
            float mg = (float)((g_3d_material_rgb >> 8) & 255) / 255.0f;
            float mb = (float)(g_3d_material_rgb & 255) / 255.0f;
            glUniform3f(g_u3d_warna, mr, mg, mb);
            glUniform1f(g_u3d_terang, 0.20f);
            glUniform1f(g_u3d_bias, 0.0f);
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_mesh_ni * sizeof(uint16_t)), g_mesh_i, GL_STREAM_DRAW);
            glDrawElements(GL_TRIANGLES, g_mesh_ni, GL_UNSIGNED_SHORT, (const void *)0);
            if (g_3d_mode == 2) {
                glLineWidth(1.0f);
                glUniform3f(g_u3d_warna, 0.16f, 0.17f, 0.19f);
                glUniform1f(g_u3d_terang, 1.0f);
                glUniform1f(g_u3d_bias, 0.0005f);
                glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_mesh_nl * sizeof(uint16_t)), g_mesh_l, GL_STREAM_DRAW);
                glDrawElements(GL_LINES, g_mesh_nl, GL_UNSIGNED_SHORT, (const void *)0);
            }
        }
    }
    DBG("3d: selesai err=%d\n", (int)glGetError());
    glBindVertexArray(0);
    glDisable(GL_DEPTH_TEST);
    glDisable(GL_SCISSOR_TEST);
}

static void gambar_2d(void) {
    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(g_prog2d);
    glUniform2f(g_u2d_view, (float)g_w, (float)g_h);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, g_tex);
    glUniform1i(g_u2d_tex, 0);
    if (g_atlas_dirty) {
        glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, ATLAS_W, ATLAS_H, GL_RED, GL_UNSIGNED_BYTE, g_atlas);
        g_atlas_dirty = 0;
    }
    glBindVertexArray(g_vao2d);
    glBindBuffer(GL_ARRAY_BUFFER, g_vbo2d);
    if (g_vn > 0) {
        glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)((size_t)g_vn * sizeof(Vertex)), g_v, GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, 0, g_vn);
    }
    glBindVertexArray(0);
    glDisable(GL_BLEND);
}

static void render_frame(void) {
    if (!g_gl_aktif) return;
    glViewport(0, 0, g_fb_w, g_fb_h);
    glDisable(GL_SCISSOR_TEST);
    glDisable(GL_DEPTH_TEST);
    glClearColor(0x16 / 255.0f, 0x17 / 255.0f, 0x1A / 255.0f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    DBG("render 3d=%d vn=%d\n", g_3d_aktif, g_vn);
    if (g_3d_aktif) gambar_3d();
    DBG("render 2d\n");
    gambar_2d();
    DBG("render selesai\n");
    {
        const char *dump = getenv("FLOWFORM_DUMP");
        if (dump && dump[0]) dump_ppm(dump);
    }
    SDL_GL_SwapWindow(g_window);
}

/* =====================================================================
 * Implementasi simbol FFI (dipanggil dari Alir)
 * ===================================================================== */
static int siapkan_headless(int w, int h, int mode_uji) {
    g_headless = 1;
    g_mode_uji = mode_uji;
    g_w = w > 0 ? w : 1280;
    g_h = h > 0 ? h : 800;
    g_fb_w = g_w;
    g_fb_h = g_h;
    g_frame = 0;
    g_selesai = 0;
    g_max_frames = 1000000;
    if (!mode_uji) {
        const char *fm = getenv("FLOWFORM_FRAMES");
        g_max_frames = fm ? atoi(fm) : 3;
        if (g_max_frames < 1) g_max_frames = 1;
    }
    g_3d_param[0] = 36500;
    g_3d_param[1] = 125000;
    g_3d_param[2] = 5000;
    g_3d_param[3] = 14000;
    g_3d_param[4] = 25000;
    g_3d_param[5] = 35000;
    g_3d_param[6] = 20000;
    g_3d_param[7] = 7000;
    g_3d_param[8] = 2200;
    muat_font();
    return 0;
}

int64_t ffios_init(int64_t w, int64_t h, int64_t judul) {
    const char *hl = getenv("FLOWFORM_HEADLESS");
    g_debug = getenv("FLOWFORM_DEBUG") != NULL;
    DBG("init %dx%d\n", (int)w, (int)h);
    if (hl && (strcmp(hl, "1") == 0 || strcmp(hl, "true") == 0 || strcmp(hl, "ya") == 0)) {
        return siapkan_headless((int)w, (int)h, 0);
    }
    DBG("SDL_Init...\n");
    if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_EVENTS) != 0) {
        fprintf(stderr, "flowform-native: SDL_Init gagal: %s\n", SDL_GetError());
        return -1;
    }
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_ES);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 0);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    SDL_GL_SetAttribute(SDL_GL_RED_SIZE, 8);
    SDL_GL_SetAttribute(SDL_GL_GREEN_SIZE, 8);
    SDL_GL_SetAttribute(SDL_GL_BLUE_SIZE, 8);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);
    DBG("CreateWindow...\n");
    g_window = SDL_CreateWindow((const char *)(intptr_t)judul,
                                SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
                                (int)w, (int)h,
                                SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI);
    if (!g_window) {
        fprintf(stderr, "flowform-native: SDL_CreateWindow gagal: %s\n", SDL_GetError());
        SDL_Quit();
        return -2;
    }
    SDL_SetWindowMinimumSize(g_window, 980, 640);
    DBG("GL_CreateContext...\n");
    g_glctx = SDL_GL_CreateContext(g_window);
    DBG("GL_CreateContext=%p\n", (void *)g_glctx);
    if (!g_glctx) {
        fprintf(stderr, "flowform-native: konteks OpenGL ES 3.0 gagal: %s\n", SDL_GetError());
        SDL_DestroyWindow(g_window);
        g_window = NULL;
        SDL_Quit();
        return -3;
    }
    SDL_GL_MakeCurrent(g_window, g_glctx);
    SDL_GL_SetSwapInterval(1);
    SDL_GetWindowSize(g_window, &g_w, &g_h);
    SDL_GL_GetDrawableSize(g_window, &g_fb_w, &g_fb_h);
    g_sdl_aktif = 1;
    g_3d_param[0] = 36500;
    g_3d_param[1] = 125000;
    g_3d_param[2] = 5000;
    g_3d_param[3] = 14000;
    g_3d_param[4] = 25000;
    g_3d_param[5] = 35000;
    g_3d_param[6] = 20000;
    g_3d_param[7] = 7000;
    g_3d_param[8] = 2200;
    DBG("muat_font...\n");
    muat_font();
    DBG("siapkan_gl...\n");
    if (siapkan_gl() != 0) {
        fprintf(stderr, "flowform-native: gagal menyiapkan pipeline OpenGL ES 3.0\n");
        SDL_GL_DeleteContext(g_glctx);
        SDL_DestroyWindow(g_window);
        g_glctx = NULL;
        g_window = NULL;
        g_sdl_aktif = 0;
        SDL_Quit();
        return -4;
    }
    g_headless = 0;
    g_frame = 0;
    g_selesai = 0;
    {
        const char *fm = getenv("FLOWFORM_FRAMES");
        g_max_frames = fm ? atoi(fm) : 0;
        if (g_max_frames < 0) g_max_frames = 0;
    }
    DBG("init selesai\n");
    return 0;
}

int64_t ffios_shutdown(void) {
    if (g_headless) {
        if (!g_mode_uji) {
            printf("{\"ok\":true,\"mode\":\"headless\",\"frames\":%d,\"kotak\":%d,\"garis\":%d,\"teks\":%d,\"tris\":%d,\"font\":%s}\n",
                   g_stat_frame, g_stat_kotak, g_stat_garis, g_stat_teks, g_stat_tris,
                   g_font_ok ? "true" : "false");
            fflush(stdout);
        }
    } else {
        hancurkan_gl();
        if (g_glctx) SDL_GL_DeleteContext(g_glctx);
        if (g_window) SDL_DestroyWindow(g_window);
        g_glctx = NULL;
        g_window = NULL;
        if (g_sdl_aktif) SDL_Quit();
        g_sdl_aktif = 0;
    }
    bersihkan_font();
    free(g_v);
    g_v = NULL;
    g_vn = 0;
    g_vcap = 0;
    return 0;
}

int64_t ffios_begin_frame(void) {
    if (g_headless) {
        if (g_frame >= g_max_frames) return 0;
        g_mclick = 0;
        g_mrelease = 0;
        g_mwheel = 0;
        memset(g_keys, 0, sizeof(g_keys));
        g_frame++;
        return 1;
    }
    g_mclick = 0;
    g_mrelease = 0;
    g_mwheel = 0;
    memset(g_keys, 0, sizeof(g_keys));
    {
        SDL_Event ev;
        while (SDL_PollEvent(&ev)) {
            switch (ev.type) {
                case SDL_QUIT:
                    g_selesai = 1;
                    break;
                case SDL_KEYDOWN:
                    if (!ev.key.repeat) {
                        int sc = ev.key.keysym.scancode;
                        if (sc >= 0 && sc < 512) g_keys[sc] = 1;
                        if (sc == SDL_SCANCODE_ESCAPE) g_selesai = 1;
                    }
                    break;
                case SDL_MOUSEBUTTONDOWN:
                    if (ev.button.button == SDL_BUTTON_LEFT) {
                        g_mx = ev.button.x; g_my = ev.button.y;
                        g_mdown = 1; g_mclick = 1;
                    }
                    break;
                case SDL_MOUSEBUTTONUP:
                    if (ev.button.button == SDL_BUTTON_LEFT) {
                        g_mx = ev.button.x; g_my = ev.button.y;
                        g_mdown = 0; g_mrelease = 1;
                    }
                    break;
                case SDL_MOUSEMOTION:
                    g_mx = ev.motion.x; g_my = ev.motion.y;
                    break;
                case SDL_MOUSEWHEEL:
                    g_mwheel += ev.wheel.y;
                    break;
                case SDL_FINGERDOWN:
                    g_mx = (int)(ev.tfinger.x * (float)g_w);
                    g_my = (int)(ev.tfinger.y * (float)g_h);
                    g_mdown = 1; g_mclick = 1;
                    break;
                case SDL_FINGERUP:
                    g_mdown = 0; g_mrelease = 1;
                    break;
                case SDL_FINGERMOTION:
                    g_mx = (int)(ev.tfinger.x * (float)g_w);
                    g_my = (int)(ev.tfinger.y * (float)g_h);
                    break;
                case SDL_WINDOWEVENT:
                    if (ev.window.event == SDL_WINDOWEVENT_SIZE_CHANGED ||
                        ev.window.event == SDL_WINDOWEVENT_RESIZED) {
                        SDL_GetWindowSize(g_window, &g_w, &g_h);
                        SDL_GL_GetDrawableSize(g_window, &g_fb_w, &g_fb_h);
                    }
                    break;
                default:
                    break;
            }
        }
    }
    if (g_selesai) return 0;
    if (g_max_frames > 0 && g_frame >= g_max_frames) return 0;
    g_frame++;
    DBG("frame %d mulai\n", g_stat_frame);
    SDL_GetWindowSize(g_window, &g_w, &g_h);
    SDL_GL_GetDrawableSize(g_window, &g_fb_w, &g_fb_h);
    if (g_w < 64) g_w = 64;
    if (g_h < 64) g_h = 64;
    return 1;
}

int64_t ffios_end_frame(void) {
    g_stat_frame++;
    if (!g_headless) render_frame();
    else if (g_3d_aktif) {
        bangun_mesh_3d();
        g_stat_tris = g_mesh_ni / 3;
    }
    g_vn = 0;
    g_3d_aktif = 0;
    return 0;
}

int64_t ffios_width(void) { return g_w; }
int64_t ffios_height(void) { return g_h; }

int64_t ffios_waktu_ms(void) {
    if (g_headless) return (int64_t)g_frame * 16;
    return (int64_t)SDL_GetTicks();
}

int64_t ffios_mouse_x(void) { return g_mx; }
int64_t ffios_mouse_y(void) { return g_my; }
int64_t ffios_mouse_down(void) { return g_mdown; }
int64_t ffios_mouse_clicked(void) { return g_mclick; }
int64_t ffios_mouse_released(void) { return g_mrelease; }
int64_t ffios_mouse_wheel(void) { return g_mwheel; }

int64_t ffios_key_pressed(int64_t scancode) {
    if (scancode < 0 || scancode >= 512) return 0;
    return g_keys[(int)scancode];
}

int64_t ffios_kotak(int64_t x, int64_t y, int64_t w, int64_t h, int64_t warna) {
    g_stat_kotak++;
    if (w <= 0 || h <= 0) return 0;
    if (!g_headless) {
        emit_putih((float)x, (float)y, (float)(x + w), (float)(y + h), (uint32_t)warna, 1.0f);
    }
    return 0;
}

int64_t ffios_garis(int64_t x1, int64_t y1, int64_t x2, int64_t y2, int64_t warna) {
    g_stat_garis++;
    if (g_headless) return 0;
    if (y1 == y2) {
        int64_t a = x1 < x2 ? x1 : x2;
        int64_t b = x1 < x2 ? x2 : x1;
        if (b > a) emit_putih((float)a, (float)y1, (float)b, (float)(y1 + 1), (uint32_t)warna, 1.0f);
    } else if (x1 == x2) {
        int64_t a = y1 < y2 ? y1 : y2;
        int64_t b = y1 < y2 ? y2 : y1;
        if (b > a) emit_putih((float)x1, (float)a, (float)(x1 + 1), (float)b, (uint32_t)warna, 1.0f);
    } else {
        float dx = (float)(x2 - x1), dy = (float)(y2 - y1);
        float len = sqrtf(dx * dx + dy * dy);
        float nx = -dy / len * 0.5f, ny = dx / len * 0.5f;
        float ax = (float)x1 + nx, ay = (float)y1 + ny;
        float bx = (float)x2 + nx, by = (float)y2 + ny;
        float cx = (float)x2 - nx, cy = (float)y2 - ny;
        float ex = (float)x1 - nx, ey = (float)y1 - ny;
        const float u = 0.5f / (float)ATLAS_W, v = 0.5f / (float)ATLAS_H;
        dorong_v(ax, ay, u, v, (uint32_t)warna, 1.0f);
        dorong_v(bx, by, u, v, (uint32_t)warna, 1.0f);
        dorong_v(cx, cy, u, v, (uint32_t)warna, 1.0f);
        dorong_v(ax, ay, u, v, (uint32_t)warna, 1.0f);
        dorong_v(cx, cy, u, v, (uint32_t)warna, 1.0f);
        dorong_v(ex, ey, u, v, (uint32_t)warna, 1.0f);
    }
    return 0;
}

int64_t ffios_teks(int64_t x, int64_t y, int64_t s, int64_t px, int64_t warna, int64_t rata, int64_t font) {
    const char *str = (const char *)(intptr_t)s;
    int w;
    g_stat_teks++;
    if (!str) return 0;
    w = lebar_teks_ukur(str, (int)px, (int)font);
    if (!g_headless) {
        gambar_teks_raw((int)x, (int)y, str, (int)px, (uint32_t)warna, (int)rata, (int)font);
    }
    return w;
}

int64_t ffios_lebar_teks(int64_t s, int64_t px, int64_t font) {
    const char *str = (const char *)(intptr_t)s;
    if (!str) return 0;
    return lebar_teks_ukur(str, (int)px, (int)font);
}

int64_t ffios_3d_viewport(int64_t x, int64_t y, int64_t w, int64_t h) {
    g_3d_aktif = 1;
    g_3d_x = (int)x; g_3d_y = (int)y; g_3d_w = (int)w; g_3d_h = (int)h;
    return 0;
}

int64_t ffios_3d_param(int64_t idx, int64_t nilai) {
    if (idx >= 0 && idx < 9) g_3d_param[(int)idx] = (int)nilai;
    return 0;
}

int64_t ffios_3d_kamera(int64_t theta_mdeg, int64_t phi_mdeg, int64_t zoom_milli) {
    g_3d_theta = (int)theta_mdeg;
    g_3d_phi = (int)phi_mdeg;
    g_3d_zoom = (int)zoom_milli;
    return 0;
}

int64_t ffios_3d_mode(int64_t mode) {
    g_3d_mode = (int)mode;
    return 0;
}

int64_t ffios_3d_material(int64_t warna) {
    g_3d_material_rgb = (int)(warna & 0xFFFFFF);
    return 0;
}

/* ---------- kait uji headless (dipakai tests/unit_ui.alir) ---------- */
int64_t ffios_uji_init(int64_t w, int64_t h) {
    return siapkan_headless((int)w, (int)h, 1);
}

int64_t ffios_uji_set_mouse(int64_t x, int64_t y, int64_t down, int64_t clicked) {
    g_mx = (int)x;
    g_my = (int)y;
    g_mrelease = (g_mdown_sebelum && !down) ? 1 : 0;
    g_mdown = down ? 1 : 0;
    g_mclick = clicked ? 1 : 0;
    g_mdown_sebelum = g_mdown;
    return 0;
}

int64_t ffios_uji_set_wheel(int64_t delta) {
    g_mwheel = (int)delta;
    return 0;
}

int64_t ffios_uji_bersihkan_input(void) {
    g_mdown = 0;
    g_mdown_sebelum = 0;
    g_mclick = 0;
    g_mrelease = 0;
    g_mwheel = 0;
    return 0;
}

int64_t ffios_uji_stat(int64_t q) {
    switch ((int)q) {
        case 0: return g_stat_kotak;
        case 1: return g_stat_garis;
        case 2: return g_stat_teks;
        case 3: return g_stat_tris;
        case 4: return g_stat_frame;
        case 5: return g_font_ok;
        default: return 0;
    }
}
