/* flowform_pratinjau.c — rasterisasi software STL -> PNG isometrik deterministik.
 * Semua aritmetika render memakai bilangan bulat tetap (Q12/Q14) dan PNG
 * memakai DEFLATE stored + CRC32/Adler32 sendiri, tanpa dependensi luar.
 * Lisensi: Apache-2.0.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "flowform_pratinjau.h"

#define PW 640
#define PH 480
#define Q 4096

typedef struct { int32_t x, y, z; } v3;
typedef struct { v3 a, b, c; } tri;

static int baca_stl(const char *path, tri **out, uint32_t *nt_out) {
    FILE *f = fopen(path, "rb");
    if (!f) return -1;
    unsigned char h[84];
    if (fread(h, 1, 84, f) != 84) { fclose(f); return -1; }
    uint32_t nt = (uint32_t)h[80] | ((uint32_t)h[81] << 8) | ((uint32_t)h[82] << 16) | ((uint32_t)h[83] << 24);
    if (nt == 0 || nt > 600000) { fclose(f); return -1; }
    tri *t = (tri *)malloc((size_t)nt * sizeof(tri));
    if (!t) { fclose(f); return -1; }
    unsigned char rec[50];
    for (uint32_t i = 0; i < nt; i++) {
        if (fread(rec, 1, 50, f) != 50) { free(t); fclose(f); return -1; }
        float v[9];
        memcpy(v, rec + 12, 36);
        v3 *p[3] = { &t[i].a, &t[i].b, &t[i].c };
        for (int k = 0; k < 3; k++) {
            double x = (double)v[k*3] * Q, y = (double)v[k*3+1] * Q, z = (double)v[k*3+2] * Q;
            p[k]->x = (int32_t)(x >= 0 ? x + 0.5 : x - 0.5);
            p[k]->y = (int32_t)(y >= 0 ? y + 0.5 : y - 0.5);
            p[k]->z = (int32_t)(z >= 0 ? z + 0.5 : z - 0.5);
        }
    }
    fclose(f);
    *out = t; *nt_out = nt;
    return 0;
}

/* basis integer Q14: r=(cos30,sin30,0), v=(sin30 cos20,-cos30 cos20,sin20), u=v x r */
static const int64_t BR[3] = {14189, 8192, 0};
static const int64_t BU[3] = {-2802, 4853, 15396};
static const int64_t BV[3] = {7698, -13333, 5604};
static const int64_t LIGHT[3] = {3500, -4200, 15000};

static int64_t dot3(const int64_t a[3], const int64_t b[3]) {
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
}
static int64_t isqrt64(uint64_t n) {
    if (n == 0) return 0;
    uint64_t x = n, y = (x + 1) / 2;
    while (y < x) { x = y; y = (x + n / x) / 2; }
    return (int64_t)x;
}

static uint32_t crc_table[256];
static void init_crc(void) {
    for (uint32_t n = 0; n < 256; n++) {
        uint32_t c = n;
        for (int k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        crc_table[n] = c;
    }
}
static uint32_t adler32_buf(const unsigned char *buf, size_t n) {
    uint32_t a = 1, b = 0;
    for (size_t i = 0; i < n; i++) { a = (a + buf[i]) % 65521; b = (b + a) % 65521; }
    return (b << 16) | a;
}
static void put_be32(unsigned char *p, uint32_t v) {
    p[0] = (unsigned char)(v >> 24); p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8); p[3] = (unsigned char)v;
}
static int tulis_chunk(FILE *f, const char type[4], const unsigned char *data, uint32_t len) {
    unsigned char hdr[8]; put_be32(hdr, len); memcpy(hdr + 4, type, 4);
    if (fwrite(hdr, 1, 8, f) != 8) return -1;
    if (len && fwrite(data, 1, len, f) != len) return -1;
    /* crc of type+data */
    uint32_t c = 0xFFFFFFFFu;
    for (int i = 0; i < 4; i++) c = crc_table[(c ^ (unsigned char)type[i]) & 255] ^ (c >> 8);
    for (uint32_t i = 0; i < len; i++) c = crc_table[(c ^ data[i]) & 255] ^ (c >> 8);
    c ^= 0xFFFFFFFFu;
    unsigned char tail[4]; put_be32(tail, c);
    if (fwrite(tail, 1, 4, f) != 4) return -1;
    return 0;
}

static int tulis_png(const char *path, const unsigned char *rgb, int w, int h) {
    init_crc();
    size_t rawlen = (size_t)h * (1 + (size_t)w * 3);
    unsigned char *raw = (unsigned char *)malloc(rawlen);
    if (!raw) return -1;
    for (int y = 0; y < h; y++) {
        raw[(size_t)y * (1 + (size_t)w * 3)] = 0;
        memcpy(raw + (size_t)y * (1 + (size_t)w * 3) + 1, rgb + (size_t)y * (size_t)w * 3, (size_t)w * 3);
    }
    /* zlib stream stored blocks */
    size_t maxz = rawlen + (rawlen / 65535 + 1) * 5 + 16;
    unsigned char *z = (unsigned char *)malloc(maxz);
    if (!z) { free(raw); return -1; }
    size_t zp = 0;
    z[zp++] = 0x78; z[zp++] = 0x01;
    size_t pos = 0;
    do {
        size_t blk = rawlen - pos;
        if (blk > 65535) blk = 65535;
        int fin = (pos + blk == rawlen) ? 1 : 0;
        z[zp++] = (unsigned char)fin;
        z[zp++] = (unsigned char)(blk & 255);
        z[zp++] = (unsigned char)((blk >> 8) & 255);
        z[zp++] = (unsigned char)((~blk) & 255);
        z[zp++] = (unsigned char)(((~blk) >> 8) & 255);
        memcpy(z + zp, raw + pos, blk);
        zp += blk; pos += blk;
    } while (pos < rawlen);
    uint32_t ad = adler32_buf(raw, rawlen);
    z[zp++] = (unsigned char)(ad >> 24); z[zp++] = (unsigned char)(ad >> 16);
    z[zp++] = (unsigned char)(ad >> 8); z[zp++] = (unsigned char)ad;
    FILE *f = fopen(path, "wb");
    if (!f) { free(raw); free(z); return -1; }
    static const unsigned char sig[8] = {137,80,78,71,13,10,26,10};
    fwrite(sig, 1, 8, f);
    unsigned char ihdr[13];
    put_be32(ihdr, (uint32_t)w); put_be32(ihdr + 4, (uint32_t)h);
    ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    int ok = tulis_chunk(f, "IHDR", ihdr, 13);
    if (ok == 0) ok = tulis_chunk(f, "IDAT", z, (uint32_t)zp);
    if (ok == 0) ok = tulis_chunk(f, "IEND", NULL, 0);
    fclose(f); free(raw); free(z);
    return ok;
}

int flowform_pratinjau_stl(const char *stl, const char *png, int *out_w, int *out_h, long long *out_byte) {
    tri *t = NULL; uint32_t nt = 0;
    if (baca_stl(stl, &t, &nt) != 0) return -1;
    /* projected bounds */
    int64_t minx = INT64_MAX, maxx = INT64_MIN, miny = INT64_MAX, maxy = INT64_MIN;
    for (uint32_t i = 0; i < nt; i++) {
        v3 *vs[3] = { &t[i].a, &t[i].b, &t[i].c };
        for (int k = 0; k < 3; k++) {
            int64_t p[3] = { vs[k]->x, vs[k]->y, vs[k]->z };
            int64_t sx = dot3(p, BR) / 16384;
            int64_t sy = dot3(p, BU) / 16384;
            if (sx < minx) minx = sx;
            if (sx > maxx) maxx = sx;
            if (sy < miny) miny = sy;
            if (sy > maxy) maxy = sy;
        }
    }
    int64_t spanx = maxx - minx;
    if (spanx < 1) spanx = 1;
    int64_t spany = maxy - miny;
    if (spany < 1) spany = 1;
    const int M = 24;
    int64_t availw = PW - 2 * M, availh = PH - 2 * M;
    /* choose uniform-ish scale to fit, preserve aspect */
    const int64_t SCQ = (int64_t)1 << 20;
    int64_t scalex = (availw * SCQ) / spanx, scaley = (availh * SCQ) / spany;
    int64_t sc = scalex < scaley ? scalex : scaley;
    int64_t offx = (PW - (spanx * sc) / SCQ) / 2;
    int64_t offy = (PH - (spany * sc) / SCQ) / 2;
    unsigned char *img = (unsigned char *)malloc((size_t)PW * PH * 3);
    int64_t *zbuf = (int64_t *)malloc((size_t)PW * PH * sizeof(int64_t));
    if (!img || !zbuf) { free(img); free(zbuf); free(t); return -1; }
    for (int i = 0; i < PW * PH; i++) { img[i*3] = 22; img[i*3+1] = 23; img[i*3+2] = 26; zbuf[i] = INT64_MIN; }
    int64_t llen = isqrt64((uint64_t)(LIGHT[0]*LIGHT[0] + LIGHT[1]*LIGHT[1] + LIGHT[2]*LIGHT[2]));
    for (uint32_t i = 0; i < nt; i++) {
        v3 *vs[3] = { &t[i].a, &t[i].b, &t[i].c };
        int64_t sx[3], sy[3], dep[3];
        int64_t p[3][3];
        for (int k = 0; k < 3; k++) {
            p[k][0] = vs[k]->x; p[k][1] = vs[k]->y; p[k][2] = vs[k]->z;
            int64_t wx = dot3(p[k], BR) / 16384;
            int64_t wy = dot3(p[k], BU) / 16384;
            dep[k] = dot3(p[k], BV) / 16384;
            sx[k] = offx + ((wx - minx) * sc) / SCQ;
            sy[k] = offy + ((maxy - wy) * sc) / SCQ;
        }
        /* face normal world */
        int64_t e1[3], e2[3], n[3];
        for (int k = 0; k < 3; k++) { e1[k] = p[1][k] - p[0][k]; e2[k] = p[2][k] - p[0][k]; }
        n[0] = e1[1]*e2[2] - e1[2]*e2[1];
        n[1] = e1[2]*e2[0] - e1[0]*e2[2];
        n[2] = e1[0]*e2[1] - e1[1]*e2[0];
        n[0] /= 4096; n[1] /= 4096; n[2] /= 4096;
        int64_t nn = isqrt64((uint64_t)(n[0]*n[0] + n[1]*n[1] + n[2]*n[2]));
        int64_t dotl = n[0]*LIGHT[0] + n[1]*LIGHT[1] + n[2]*LIGHT[2];
        int intens = 60; /* ambient 60/255 */
        if (nn > 0 && dotl > 0) {
            int64_t v = (dotl * 195) / (nn * llen);
            if (v > 195) v = 195;
            intens = 60 + (int)v;
        }
        int r = (225 * intens) / 255, g = (232 * intens) / 255, b = (242 * intens) / 255;
        int64_t x0 = sx[0], y0 = sy[0], x1 = sx[1], y1 = sy[1], x2 = sx[2], y2 = sy[2];
        int64_t area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (area == 0) continue;
        if (area < 0) {
            x1 = sx[2]; y1 = sy[2]; x2 = sx[1]; y2 = sy[1];
            int64_t tmp = dep[1]; dep[1] = dep[2]; dep[2] = tmp;
            area = -area;
        }
        int64_t bminx = x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2);
        int64_t bmaxx = x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2);
        int64_t bminy = y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2);
        int64_t bmaxy = y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2);
        int ix0 = (int)(bminx < 0 ? 0 : bminx), ix1 = (int)(bmaxx >= PW ? PW - 1 : bmaxx);
        int iy0 = (int)(bminy < 0 ? 0 : bminy), iy1 = (int)(bmaxy >= PH ? PH - 1 : bmaxy);
        int64_t X0 = 2 * x0, Y0 = 2 * y0, X1 = 2 * x1, Y1 = 2 * y1, X2 = 2 * x2, Y2 = 2 * y2;
        int64_t area2 = (X1 - X0) * (Y2 - Y0) - (X2 - X0) * (Y1 - Y0);
        if (area2 <= 0) continue;
        for (int py = iy0; py <= iy1; py++) {
            int64_t y = 2 * py + 1;
            for (int px = ix0; px <= ix1; px++) {
                int64_t x = 2 * px + 1;
                int64_t w0 = (X1 - x) * (Y2 - y) - (X2 - x) * (Y1 - y);
                int64_t w1 = (X2 - x) * (Y0 - y) - (X0 - x) * (Y2 - y);
                int64_t w2 = (X0 - x) * (Y1 - y) - (X1 - x) * (Y0 - y);
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                int64_t z = (w0 * dep[0] + w1 * dep[1] + w2 * dep[2]) / area2;
                int idx = py * PW + px;
                if (z > zbuf[idx]) {
                    zbuf[idx] = z;
                    img[idx*3] = (unsigned char)r; img[idx*3+1] = (unsigned char)g; img[idx*3+2] = (unsigned char)b;
                }
            }
        }
    }
    int rc = tulis_png(png, img, PW, PH);
    free(img); free(zbuf); free(t);
    if (rc == 0) {
        if (out_w) *out_w = PW;
        if (out_h) *out_h = PH;
        if (out_byte) {
            FILE *f = fopen(png, "rb");
            long long n = 0;
            if (f) { if (fseek(f, 0, SEEK_END) == 0) n = ftell(f); fclose(f); }
            *out_byte = n;
        }
    }
    return rc;
}

#ifdef FLOWFORM_PRATINJAU_MAIN
int main(int argc, char **argv) {
    if (argc != 3) return 2;
    return flowform_pratinjau_stl(argv[1], argv[2], NULL, NULL, NULL) == 0 ? 0 : 1;
}
#endif
