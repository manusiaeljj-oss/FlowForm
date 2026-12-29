/*
 * flowformd — cangkang HTTP lokal tipis Flowform (Fase 2).
 *
 * Tanggung jawab (tanpa logika domain CAD):
 *   - server HTTP 127.0.0.1 (port acak/parameter) penyaji web/ statis;
 *   - meneruskan /api/bangun, /api/ukur, /api/ekspor ke CLI inti
 *     (bin/flowform) dan mengembalikan JSON apa adanya;
 *   - /api/param: baca/tulis literal nilai @param di sumber .alir sesuai
 *     konvensi ADR 0003 (tanpa mengurai seluruh Alir);
 *   - /api/mesh & /api/unduh: menyajikan berkas hasil bangun/ekspor;
 *   - /api/pantau: polling mtime+ukuran untuk pengawas berkas;
 *   - batas jalur: hanya berkas .alir di dalam folder proyek (kanonikalisasi
 *     realpath, tolak .. dan tautan simbolik keluar).
 *
 * Lisensi: Apache-2.0 (sama dengan repo Flowform).
 */
#define _XOPEN_SOURCE 700
#define _DEFAULT_SOURCE

#include <arpa/inet.h>
#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <netinet/in.h>
#include <signal.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#include "flowform_murni.h"

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

int flowform_subperintah(int argc, char **argv);
void flowform_sha256_hex(const void *data, size_t n, char out[65]);
static const char *bin_flowform_ui(const char *root_real);

#define MAX_HEADER      32768
#define MAX_BODY        65536

/* Keamanan server lokal (Bagian B): token sesi acak + port aktif. */
static char g_token[65];
static int g_server_port = 0;
#define MAX_SUMBER      (1024 * 1024)
#define MAX_ANAK_OUT    (8 * 1024 * 1024)
#define MAX_PARAM       64
#define MAX_DESAIN_LIST 64

/* ---------- string builder ---------- */

typedef struct {
    char *buf;
    size_t len;
    size_t cap;
} sb_t;

static void sb_init(sb_t *s) {
    s->cap = 256;
    s->len = 0;
    s->buf = (char *)malloc(s->cap);
    if (!s->buf) { perror("malloc"); exit(1); }
    s->buf[0] = '\0';
}

static void sb_free(sb_t *s) {
    free(s->buf);
    s->buf = NULL;
    s->len = s->cap = 0;
}

static void sb_reserve(sb_t *s, size_t tambah) {
    if (s->len + tambah + 1 <= s->cap) return;
    size_t ncap = s->cap ? s->cap : 256;
    while (ncap < s->len + tambah + 1) {
        if (ncap > (size_t)1 << 30) { fprintf(stderr, "flowformd: buffer terlalu besar\n"); exit(1); }
        ncap *= 2;
    }
    char *nb = (char *)realloc(s->buf, ncap);
    if (!nb) { perror("realloc"); exit(1); }
    s->buf = nb;
    s->cap = ncap;
}

static void sb_append(sb_t *s, const char *data, size_t n) {
    sb_reserve(s, n);
    memcpy(s->buf + s->len, data, n);
    s->len += n;
    s->buf[s->len] = '\0';
}

static void sb_puts(sb_t *s, const char *str) {
    sb_append(s, str, strlen(str));
}

static void sb_printf(sb_t *s, const char *fmt, ...) {
    char tmp[1024];
    va_list ap;
    va_start(ap, fmt);
    int n = vsnprintf(tmp, sizeof(tmp), fmt, ap);
    va_end(ap);
    if (n < 0) return;
    if ((size_t)n < sizeof(tmp)) {
        sb_append(s, tmp, (size_t)n);
    } else {
        char *big = (char *)malloc((size_t)n + 1);
        if (!big) return;
        va_start(ap, fmt);
        vsnprintf(big, (size_t)n + 1, fmt, ap);
        va_end(ap);
        sb_append(s, big, (size_t)n);
        free(big);
    }
}

/* Tambahkan teks sebagai string JSON (dengan tanda kutip dan escape). */
static void sb_json_str(sb_t *s, const char *str) {
    sb_puts(s, "\"");
    for (const unsigned char *p = (const unsigned char *)str; *p; p++) {
        unsigned char c = *p;
        switch (c) {
            case '"':  sb_puts(s, "\\\""); break;
            case '\\': sb_puts(s, "\\\\"); break;
            case '\b': sb_puts(s, "\\b"); break;
            case '\f': sb_puts(s, "\\f"); break;
            case '\n': sb_puts(s, "\\n"); break;
            case '\r': sb_puts(s, "\\r"); break;
            case '\t': sb_puts(s, "\\t"); break;
            default:
                if (c < 0x20) sb_printf(s, "\\u%04x", c);
                else sb_append(s, (const char *)p, 1);
        }
    }
    sb_puts(s, "\"");
}

/* ---------- util ---------- */

static int tulis_semua(int fd, const char *buf, size_t len) {
    while (len > 0) {
        ssize_t n = write(fd, buf, len);
        if (n < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        buf += n;
        len -= (size_t)n;
    }
    return 0;
}

static void salin_teks(char *dst, size_t cap, const char *src) {
    if (!cap) return;
    size_t n = strlen(src);
    if (n >= cap) n = cap - 1;
    memcpy(dst, src, n);
    dst[n] = '\0';
}

static char *jalur_gabung_dua(const char *a, const char *b) {
    size_t la = strlen(a), lb = strlen(b);
    char *out = (char *)malloc(la + lb + 1);
    if (!out) { perror("malloc"); exit(1); }
    memcpy(out, a, la);
    memcpy(out + la, b, lb + 1);
    return out;
}

static char *baca_berkas_penuh(const char *path, size_t maks, size_t *ukuran) {
    int fd = open(path, O_RDONLY);
    if (fd < 0) return NULL;
    struct stat st;
    if (fstat(fd, &st) != 0 || !S_ISREG(st.st_mode) || (uint64_t)st.st_size > (uint64_t)maks) {
        close(fd);
        return NULL;
    }
    size_t n = (size_t)st.st_size;
    char *buf = (char *)malloc(n + 1);
    if (!buf) { close(fd); return NULL; }
    size_t got = 0;
    while (got < n) {
        ssize_t r = read(fd, buf + got, n - got);
        if (r < 0) {
            if (errno == EINTR) continue;
            free(buf); close(fd); return NULL;
        }
        if (r == 0) break;
        got += (size_t)r;
    }
    close(fd);
    buf[got] = '\0';
    if (ukuran) *ukuran = got;
    return buf;
}

static int tulis_berkas_atomik(const char *path, const char *data, size_t len, int mode) {
    char tmp[PATH_MAX];
    if (snprintf(tmp, sizeof(tmp), "%s.tmp.%ld", path, (long)getpid()) >= (int)sizeof(tmp)) return -1;
    int fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC, mode ? mode : 0644);
    if (fd < 0) return -1;
    int ok = tulis_semua(fd, data, len);
    if (ok == 0 && fsync(fd) != 0) ok = -1;
    close(fd);
    if (ok != 0) { unlink(tmp); return -1; }
    if (rename(tmp, path) != 0) { unlink(tmp); return -1; }
    return 0;
}

static int ada_komponen_dotdot(const char *rel) {
    const char *p = rel;
    while (*p) {
        const char *q = strchr(p, '/');
        size_t n = q ? (size_t)(q - p) : strlen(p);
        if (n == 2 && p[0] == '.' && p[1] == '.') return 1;
        if (!q) break;
        p = q + 1;
    }
    return 0;
}

static int berakhir_dengan(const char *s, const char *suf) {
    size_t ls = strlen(s), lf = strlen(suf);
    return ls >= lf && strcmp(s + ls - lf, suf) == 0;
}

static int url_decode(const char *src, size_t n, char *dst, size_t cap, int plus_spasi) {
    size_t di = 0;
    for (size_t i = 0; i < n; i++) {
        unsigned char c = (unsigned char)src[i];
        if (c == '%') {
            if (i + 2 >= n) return -1;
            int hi = isxdigit((unsigned char)src[i + 1]) ? (isdigit((unsigned char)src[i + 1]) ? src[i + 1] - '0' : (tolower((unsigned char)src[i + 1]) - 'a' + 10)) : -1;
            int lo = isxdigit((unsigned char)src[i + 2]) ? (isdigit((unsigned char)src[i + 2]) ? src[i + 2] - '0' : (tolower((unsigned char)src[i + 2]) - 'a' + 10)) : -1;
            if (hi < 0 || lo < 0) return -1;
            c = (unsigned char)((hi << 4) | lo);
            i += 2;
        } else if (c == '+' && plus_spasi) {
            c = ' ';
        }
        if (c == '\0') return -1;
        if (di + 1 >= cap) return -1;
        dst[di++] = (char)c;
    }
    dst[di] = '\0';
    return 0;
}

static int query_get(const char *query, const char *key, char *out, size_t cap) {
    if (!query) return 0;
    size_t klen = strlen(key);
    const char *p = query;
    while (*p) {
        const char *amp = strchr(p, '&');
        size_t seg = amp ? (size_t)(amp - p) : strlen(p);
        const char *eq = memchr(p, '=', seg);
        if (eq && (size_t)(eq - p) == klen && strncmp(p, key, klen) == 0) {
            size_t vlen = seg - (size_t)(eq - p) - 1;
            if (url_decode(eq + 1, vlen, out, cap, 1) != 0) return -1;
            return 1;
        }
        if (!amp) break;
        p = amp + 1;
    }
    return 0;
}

/* ---------- batas jalur proyek ---------- */

/*
 * Kembalikan 0 sukses dan isi `out` dengan jalur kanonik (realpath).
 * -1 = jalur tidak sah/keluar proyek, -2 = tidak ada/bukan berkas biasa.
 * Bila wajib_alir=1, nama harus berakhiran .alir.
 */
static int jalur_proyek_berkas(const char *root_real, const char *rel,
                               char *out, size_t cap, int wajib_alir) {
    if (!rel || rel[0] == '\0' || rel[0] == '/' || strlen(rel) > 1024) return -1;
    if (ada_komponen_dotdot(rel)) return -1;
    if (wajib_alir && !berakhir_dengan(rel, ".alir")) return -1;
    char cand[PATH_MAX];
    if (snprintf(cand, sizeof(cand), "%s/%s", root_real, rel) >= (int)sizeof(cand)) return -1;
    char rp[PATH_MAX];
    if (!realpath(cand, rp)) return -2;
    size_t rl = strlen(root_real);
    if (strncmp(rp, root_real, rl) != 0 || (rp[rl] != '/' && rp[rl] != '\0')) return -1;
    struct stat st;
    if (stat(rp, &st) != 0 || !S_ISREG(st.st_mode)) return -2;
    if (strlen(rp) + 1 > cap) return -1;
    strcpy(out, rp);
    return 0;
}

/* Daftar berkas .alir di <root>/examples untuk pohon kode UI. */
static int daftar_contoh(const char *root_real, char nama[][128], int maks) {
    char dirp[PATH_MAX];
    if (snprintf(dirp, sizeof(dirp), "%s/examples", root_real) >= (int)sizeof(dirp)) return 0;
    DIR *d = opendir(dirp);
    if (!d) return 0;
    int n = 0;
    struct dirent *e;
    while ((e = readdir(d)) != NULL && n < maks) {
        if (e->d_name[0] == '.') continue;
        if (!berakhir_dengan(e->d_name, ".alir")) continue;
        if (strlen(e->d_name) + 1 > 128) continue;
        strcpy(nama[n], e->d_name);
        n++;
    }
    closedir(d);
    for (int i = 0; i < n; i++) {
        for (int j = i + 1; j < n; j++) {
            if (strcmp(nama[i], nama[j]) > 0) {
                char tmp[128];
                strcpy(tmp, nama[i]);
                strcpy(nama[i], nama[j]);
                strcpy(nama[j], tmp);
            }
        }
    }
    return n;
}

/* ---------- keamanan server lokal: token & validasi header ---------- */
static const char *lewati_ws(const char *p);

static int buat_token_acak(char out[65]) {
    unsigned char raw[32];
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd < 0) return -1;
    size_t got = 0;
    while (got < sizeof(raw)) {
        ssize_t r = read(fd, raw + got, sizeof(raw) - got);
        if (r < 0) {
            if (errno == EINTR) continue;
            close(fd);
            return -1;
        }
        if (r == 0) break;
        got += (size_t)r;
    }
    close(fd);
    if (got != sizeof(raw)) return -1;
    for (int i = 0; i < 32; i++) snprintf(out + i * 2, 3, "%02x", raw[i]);
    out[64] = '\0';
    return 0;
}

/* Ambil header (case-insensitive). 1 ditemukan, 0 tidak ada, -1 terlalu panjang. */
static int ambil_header(const char *req, const char *hdr_end, const char *nama, char *out, size_t cap) {
    size_t nlen = strlen(nama);
    const char *p = strstr(req, "\r\n");
    if (!p || p >= hdr_end) return 0;
    p += 2;
    while (p < hdr_end) {
        const char *le = strstr(p, "\r\n");
        if (!le || le > hdr_end) le = hdr_end;
        const char *colon = (const char *)memchr(p, ':', (size_t)(le - p));
        if (colon && (size_t)(colon - p) == nlen && strncasecmp(p, nama, nlen) == 0) {
            const char *v = colon + 1;
            while (v < le && (*v == ' ' || *v == '\t')) v++;
            const char *ve = le;
            while (ve > v && (ve[-1] == ' ' || ve[-1] == '\t' || ve[-1] == '\r')) ve--;
            size_t vl = (size_t)(ve - v);
            if (vl + 1 > cap) return -1;
            memcpy(out, v, vl);
            out[vl] = '\0';
            return 1;
        }
        p = le + 2;
    }
    return 0;
}

static int host_sah(const char *host) {
    char a[64], b[64];
    snprintf(a, sizeof(a), "127.0.0.1:%d", g_server_port);
    snprintf(b, sizeof(b), "localhost:%d", g_server_port);
    return strcasecmp(host, a) == 0 || strcasecmp(host, b) == 0;
}

static int origin_sah(const char *origin) {
    char a[80], b[80];
    snprintf(a, sizeof(a), "http://127.0.0.1:%d", g_server_port);
    snprintf(b, sizeof(b), "http://localhost:%d", g_server_port);
    return strcasecmp(origin, a) == 0 || strcasecmp(origin, b) == 0;
}

static int content_type_json(const char *ct) {
    const char *p = ct;
    while (*p == ' ' || *p == '\t') p++;
    if (strncasecmp(p, "application/json", 16) != 0) return 0;
    char c = p[16];
    return c == '\0' || c == ';' || c == ' ' || c == '\t';
}

/* Validator JSON ketat untuk objek datar berisi string saja (dipakai /api/bahan). */
static int json_lewati_string_ketat(const char *p, const char **end) {
    if (*p != '"') return -1;
    p++;
    while (*p && *p != '"') {
        unsigned char c = (unsigned char)*p;
        if (c < 0x20) return -1;
        if (c == '\\') {
            p++;
            if (!*p) return -1;
            if (*p == 'u') {
                for (int i = 1; i <= 4; i++) {
                    if (!isxdigit((unsigned char)p[i])) return -1;
                }
                p += 5;
                continue;
            }
            if (!strchr("\"\\/bfnrt", *p)) return -1;
        }
        p++;
    }
    if (*p != '"') return -1;
    *end = p + 1;
    return 0;
}

/* 0 sah; -1 format salah; -2 kunci tidak diizinkan/ganda; -3 nilai bukan string. */
static int json_objek_string_sah(const char *body, const char *const *izin, int nizin, char *asing, size_t cap_asing) {
    if (!body) return -1;
    const char *p = lewati_ws(body);
    if (*p != '{') return -1;
    p++;
    int jumlah = 0, hitung = 0;
    while (1) {
        p = lewati_ws(p);
        if (*p == '}') { p++; break; }
        if (jumlah > 0) {
            if (*p != ',') return -1;
            p = lewati_ws(p + 1);
        }
        if (*p == '}') return -1;
        if (*p != '"') return -1;
        const char *ks = p + 1;
        const char *ke = NULL;
        if (json_lewati_string_ketat(p, &ke) != 0) return -1;
        size_t klen = (size_t)(ke - 1 - ks);
        if (klen >= 64) return -2;
        char kunci[64];
        /* kunci di sini tidak berisi escape kompleks; decode sederhana */
        size_t ki = 0;
        for (const char *q = ks; q < ke - 1 && ki + 1 < sizeof(kunci); q++) {
            if (*q == '\\' && q + 1 < ke - 1) { q++; kunci[ki++] = *q; }
            else kunci[ki++] = *q;
        }
        kunci[ki] = '\0';
        int ada = -1, diizinkan = 0;
        for (int i = 0; i < nizin; i++) {
            if (strcmp(kunci, izin[i]) == 0) { diizinkan = 1; ada = i; break; }
        }
        if (!diizinkan) {
            if (asing && cap_asing) salin_teks(asing, cap_asing, kunci);
            return -2;
        }
        if (ada >= 0 && ada < 31) {
            if (jumlah & (1 << ada)) return -2;
            jumlah |= (1 << ada);
        }
        p = lewati_ws(ke);
        if (*p != ':') return -1;
        p = lewati_ws(p + 1);
        if (*p != '"') return -3;
        const char *ve = NULL;
        if (json_lewati_string_ketat(p, &ve) != 0) return -1;
        p = lewati_ws(ve);
        hitung++;
        if (hitung > nizin) return -2;
    }
    p = lewati_ws(p);
    return *p == '\0' ? 0 : -1;
}

/* ---------- parsing JSON datar sederhana ---------- */

static const char *lewati_ws(const char *p) {
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    return p;
}

/* Cari nilai untuk kunci pada objek JSON datar. Kembalikan pointer ke awal nilai. */
static const char *json_cari_nilai(const char *body, const char *key) {
    const char *p = body;
    if (!p) return NULL;
    p = lewati_ws(p);
    if (*p != '{') return NULL;
    p++;
    size_t klen = strlen(key);
    while (1) {
        p = lewati_ws(p);
        if (*p == '}') return NULL;
        if (*p != '"') return NULL;
        p++;
        const char *ks = p;
        while (*p && *p != '"') {
            if (*p == '\\' && p[1]) p++;
            p++;
        }
        if (*p != '"') return NULL;
        size_t n = (size_t)(p - ks);
        p++;
        p = lewati_ws(p);
        if (*p != ':') return NULL;
        p = lewati_ws(p + 1);
        if (n == klen && strncmp(ks, key, klen) == 0) return p;
        /* lewati nilai (string/number/true/false/null) */
        if (*p == '"') {
            p++;
            while (*p && *p != '"') { if (*p == '\\' && p[1]) p++; p++; }
            if (*p != '"') return NULL;
            p++;
        } else {
            while (*p && *p != ',' && *p != '}' && !isspace((unsigned char)*p)) p++;
        }
        p = lewati_ws(p);
        if (*p == ',') { p++; continue; }
        return NULL;
    }
}

/* 1 ditemukan & string valid; 0 tidak ada; -1 tipe/escape tidak didukung. */
static int json_ambil_teks(const char *body, const char *key, char *out, size_t cap) {
    const char *p = json_cari_nilai(body, key);
    if (!p) return 0;
    if (*p != '"') return -1;
    p++;
    size_t o = 0;
    while (*p && *p != '"') {
        unsigned char c = (unsigned char)*p++;
        if (c == '\\') {
            char e = *p++;
            switch (e) {
                case '"': c = '"'; break;
                case '\\': c = '\\'; break;
                case '/': c = '/'; break;
                case 'b': c = '\b'; break;
                case 'f': c = '\f'; break;
                case 'n': c = '\n'; break;
                case 'r': c = '\r'; break;
                case 't': c = '\t'; break;
                case 'u': {
                    /* dukung ASCII \u00XX saja */
                    unsigned v = 0;
                    for (int i = 0; i < 4; i++) {
                        char h = p[i];
                        if (!isxdigit((unsigned char)h)) return -1;
                        v = v * 16 + (unsigned)(isdigit((unsigned char)h) ? h - '0' : tolower((unsigned char)h) - 'a' + 10);
                    }
                    if (v > 0x7f) return -1;
                    c = (unsigned char)v;
                    p += 4;
                    break;
                }
                default: return -1;
            }
        }
        if (c == '\0') return -1;
        if (o + 1 >= cap) return -1;
        out[o++] = (char)c;
    }
    if (*p != '"') return -1;
    out[o] = '\0';
    return 1;
}

/* Ambil token angka JSON mentah (mis. "64", "6.5", "-2"); 1/0/-1. */
static int json_ambil_angka_mentah(const char *body, const char *key, char *out, size_t cap) {
    const char *p = json_cari_nilai(body, key);
    if (!p) return 0;
    if (*p != '-' && !isdigit((unsigned char)*p)) return -1;
    const char *s = p;
    if (*p == '-') p++;
    while (isdigit((unsigned char)*p)) p++;
    if (*p == '.') { p++; while (isdigit((unsigned char)*p)) p++; }
    if (*p == 'e' || *p == 'E') {
        p++;
        if (*p == '+' || *p == '-') p++;
        while (isdigit((unsigned char)*p)) p++;
    }
    size_t n = (size_t)(p - s);
    if (n == 0 || n + 1 > cap) return -1;
    memcpy(out, s, n);
    out[n] = '\0';
    return 1;
}

/* Validasi body kasar: objek JSON seimbang tanpa parser penuh. */
static int body_tampak_objek(const char *body) {
    const char *p = lewati_ws(body);
    if (*p != '{') return 0;
    size_t len = strlen(body);
    while (len > 0 && isspace((unsigned char)body[len - 1])) len--;
    return len >= 2 && body[len - 1] == '}';
}

/* ---------- parser @param ---------- */

typedef struct {
    char nama[64];
    int jenis; /* 0=float, 1=int */
    char literal[72];
    double nilai;
    int ada_min, ada_maks, ada_langkah;
    double min, maks, langkah;
    char satuan[48];
    int baris;         /* 1-based */
    size_t lit_start;  /* offset absolut di sumber */
    size_t lit_end;
} param_t;

typedef struct {
    param_t p[MAX_PARAM];
    int n;
} daftar_param_t;

static int literal_sah(const char *s, int jenis) {
    const char *p = s;
    if (!*p) return 0;
    if (*p == '-') p++;
    if (!isdigit((unsigned char)*p)) return 0;
    int ada_titik = 0, ada_digit = 0, ada_eksp = 0;
    while (isdigit((unsigned char)*p)) { p++; ada_digit = 1; }
    if (*p == '.') {
        ada_titik = 1;
        p++;
        if (!isdigit((unsigned char)*p)) return 0;
        while (isdigit((unsigned char)*p)) p++;
    }
    if (!ada_digit) return 0;
    if (*p == 'e' || *p == 'E') {
        ada_eksp = 1;
        p++;
        if (*p == '+' || *p == '-') p++;
        if (!isdigit((unsigned char)*p)) return 0;
        while (isdigit((unsigned char)*p)) p++;
    }
    if (*p != '\0') return 0;
    if (jenis == 1) return !ada_titik && !ada_eksp;
    return ada_titik || ada_eksp;
}

static const char *lewati_spasi(const char *p) {
    while (*p == ' ' || *p == '\t') p++;
    return p;
}

static int salin_token(const char *p, char *out, size_t cap, size_t *panjang) {
    p = lewati_spasi(p);
    size_t n = 0;
    while (*p && *p != ' ' && *p != '\t' && *p != '\r' && *p != '\n') {
        if (n + 1 < cap) out[n] = *p;
        n++;
        p++;
    }
    if (n == 0 || n + 1 > cap) { if (cap) out[cap - 1] = '\0'; return -1; }
    out[n] = '\0';
    if (panjang) *panjang = n;
    return 0;
}

static int parse_param(const char *src, daftar_param_t *dp) {
    dp->n = 0;
    size_t len = strlen(src);
    size_t pos = 0;
    int baris = 1;
    while (pos <= len) {
        size_t ls = pos;
        size_t le = ls;
        while (le < len && src[le] != '\n') le++;
        /* salin baris untuk pemeriksaan */
        size_t ll = le - ls;
        char line[1024];
        if (ll >= sizeof(line)) ll = sizeof(line) - 1;
        memcpy(line, src + ls, ll);
        line[ll] = '\0';
        if (ll > 0 && line[ll - 1] == '\r') line[ll - 1] = '\0';

        const char *p = lewati_spasi(line);
        if (*p == '#') {
            const char *at = strstr(p, "@param");
            if (at) {
                char nama[64];
                const char *q = lewati_spasi(at + 6);
                if (salin_token(q, nama, sizeof(nama), NULL) == 0 && nama[0] != '\0') {
                    param_t pt;
                    memset(&pt, 0, sizeof(pt));
                    strcpy(pt.nama, nama);
                    if (strlen(nama) >= sizeof(pt.nama)) continue;
                    /* opsi */
                    q = lewati_spasi(q);
                    /* maju melewati nama */
                    while (*q && *q != ' ' && *q != '\t') q++;
                    while (*q) {
                        char key[64], val[64];
                        q = lewati_spasi(q);
                        if (!*q) break;
                        const char *ke = q;
                        while (*ke && *ke != ' ' && *ke != '\t') ke++;
                        size_t kn = (size_t)(ke - q);
                        if (kn >= sizeof(key)) break;
                        memcpy(key, q, kn); key[kn] = '\0';
                        char *eq = strchr(key, '=');
                        if (eq) {
                            *eq = '\0';
                            salin_teks(val, sizeof(val), eq + 1);
                            if (strcmp(key, "min") == 0) { pt.ada_min = 1; pt.min = strtod(val, NULL); }
                            else if (strcmp(key, "maks") == 0) { pt.ada_maks = 1; pt.maks = strtod(val, NULL); }
                            else if (strcmp(key, "langkah") == 0) { pt.ada_langkah = 1; pt.langkah = strtod(val, NULL); }
                            else if (strcmp(key, "satuan") == 0) { salin_teks(pt.satuan, sizeof(pt.satuan), val); }
                        }
                        q = ke;
                    }
                    /* cari deklarasi state setelah baris ini */
                    size_t p2 = (le < len) ? le + 1 : len + 1;
                    int baris2 = baris + 1;
                    while (p2 <= len) {
                        size_t s2 = p2, e2 = s2;
                        while (e2 < len && src[e2] != '\n') e2++;
                        size_t l2 = e2 - s2;
                        char ln2[512];
                        if (l2 >= sizeof(ln2)) l2 = sizeof(ln2) - 1;
                        memcpy(ln2, src + s2, l2); ln2[l2] = '\0';
                        if (l2 > 0 && ln2[l2 - 1] == '\r') ln2[l2 - 1] = '\0';
                        const char *t = lewati_spasi(ln2);
                        if (*t == '\0') { p2 = (e2 < len) ? e2 + 1 : len + 1; baris2++; continue; }
                        if (*t == '#') {
                            if (strstr(t, "@param")) break; /* anotasi lain tanpa state */
                            p2 = (e2 < len) ? e2 + 1 : len + 1; baris2++; continue;
                        }
                        /* harus "state <nama>: <tipe> = <literal>;" */
                        if (strncmp(t, "state", 5) == 0 && isspace((unsigned char)t[5])) {
                            t = lewati_spasi(t + 5);
                            char nm2[64];
                            const char *q2 = t;
                            size_t nn = 0;
                            while (*q2 && (isalnum((unsigned char)*q2) || *q2 == '_')) { if (nn + 1 < sizeof(nm2)) nm2[nn] = *q2; nn++; q2++; }
                            if (nn < sizeof(nm2)) nm2[nn] = '\0'; else nm2[0] = '\0';
                            if (strcmp(nm2, nama) == 0) {
                                q2 = lewati_spasi(q2);
                                if (*q2 == ':') {
                                    q2 = lewati_spasi(q2 + 1);
                                    char tipe[16];
                                    size_t tn = 0;
                                    while (*q2 && (isalnum((unsigned char)*q2) || *q2 == '_')) { if (tn + 1 < sizeof(tipe)) tipe[tn] = *q2; tn++; q2++; }
                                    if (tn < sizeof(tipe)) tipe[tn] = '\0'; else tipe[0] = '\0';
                                    int jenis = -1;
                                    if (strcmp(tipe, "float") == 0) jenis = 0;
                                    else if (strcmp(tipe, "int") == 0) jenis = 1;
                                    if (jenis >= 0) {
                                        q2 = lewati_spasi(q2);
                                        if (*q2 == '=') {
                                            q2 = lewati_spasi(q2 + 1);
                                            /* literal di baris asli (offset absolut) */
                                            size_t lit_rel = (size_t)(q2 - ln2);
                                            size_t abs_start = s2 + lit_rel;
                                            size_t rel_end = lit_rel;
                                            while (rel_end < l2 && ln2[rel_end] != ';' && !isspace((unsigned char)ln2[rel_end])) rel_end++;
                                            size_t litlen = rel_end - lit_rel;
                                            if (litlen > 0 && litlen < sizeof(pt.literal)) {
                                                memcpy(pt.literal, src + abs_start, litlen);
                                                pt.literal[litlen] = '\0';
                                                if (literal_sah(pt.literal, jenis)) {
                                                    pt.jenis = jenis;
                                                    pt.nilai = strtod(pt.literal, NULL);
                                                    pt.baris = baris2;
                                                    pt.lit_start = abs_start;
                                                    pt.lit_end = abs_start + litlen;
                                                    if (dp->n < MAX_PARAM) dp->p[dp->n++] = pt;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        break;
                    }
                }
            }
        }
        if (le >= len) break;
        pos = le + 1;
        baris++;
    }
    return dp->n;
}

/* Tulis array params ke builder JSON (tanpa koma awal/akhir). */
static void tulis_params_json(sb_t *out, const daftar_param_t *dp) {
    sb_puts(out, "[");
    for (int i = 0; i < dp->n; i++) {
        const param_t *p = &dp->p[i];
        if (i) sb_puts(out, ",");
        sb_puts(out, "{\"nama\":");
        sb_json_str(out, p->nama);
        sb_puts(out, ",\"nilai\":");
        sb_puts(out, p->literal); /* literal numerik sah = angka JSON valid */
        sb_printf(out, ",\"jenis\":\"%s\"", p->jenis == 1 ? "int" : "float");
        if (p->ada_min) { sb_puts(out, ",\"min\":"); sb_printf(out, "%.12g", p->min); }
        if (p->ada_maks) { sb_puts(out, ",\"maks\":"); sb_printf(out, "%.12g", p->maks); }
        if (p->ada_langkah) { sb_puts(out, ",\"langkah\":"); sb_printf(out, "%.12g", p->langkah); }
        if (p->satuan[0]) { sb_puts(out, ",\"satuan\":"); sb_json_str(out, p->satuan); }
        sb_printf(out, ",\"baris\":%d}", p->baris);
    }
    sb_puts(out, "]");
}

/* ---------- respon HTTP ---------- */

static void kirim_respons(int fd, int status, const char *status_text,
                          const char *ctype, const char *extra_header,
                          const char *body, size_t blen) {
    char hdr[1024];
    int n = snprintf(hdr, sizeof(hdr),
                     "HTTP/1.1 %d %s\r\n"
                     "Content-Type: %s\r\n"
                     "Content-Length: %zu\r\n"
                     "Cache-Control: no-store\r\n"
                     "X-Content-Type-Options: nosniff\r\n"
                     "Connection: close\r\n"
                     "%s\r\n",
                     status, status_text, ctype, blen, extra_header ? extra_header : "");
    if (n > 0) tulis_semua(fd, hdr, (size_t)n < sizeof(hdr) ? (size_t)n : sizeof(hdr) - 1);
    if (body && blen > 0) tulis_semua(fd, body, blen);
}

static void kirim_json_galat(int fd, int status, const char *status_text,
                             const char *kode, const char *pesan, const char *saran) {
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":false,\"galat\":{\"kode\":");
    sb_json_str(&out, kode);
    sb_puts(&out, ",\"pesan\":");
    sb_json_str(&out, pesan);
    sb_puts(&out, ",\"baris\":0,\"saran\":");
    sb_json_str(&out, saran);
    sb_puts(&out, "}}");
    kirim_respons(fd, status, status_text, "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

/* ---------- menjalankan CLI inti ---------- */

static int jalankan_cli(const char *root_real, char *const argv_child[],
                        sb_t *out, int *kode_keluar) {
    int pfd[2];
    if (pipe(pfd) != 0) return -1;
    pid_t pid = fork();
    if (pid < 0) { close(pfd[0]); close(pfd[1]); return -1; }
    if (pid == 0) {
        close(pfd[0]);
        dup2(pfd[1], STDOUT_FILENO);
        close(pfd[1]);
        if (chdir(root_real) != 0) _exit(127);
        execv(argv_child[0], argv_child);
        _exit(127);
    }
    close(pfd[1]);
    char buf[8192];
    while (1) {
        ssize_t r = read(pfd[0], buf, sizeof(buf));
        if (r < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (r == 0) break;
        if (out->len + (size_t)r > MAX_ANAK_OUT) {
            sb_append(out, "\n", 1);
            break;
        }
        sb_append(out, buf, (size_t)r);
    }
    close(pfd[0]);
    int st = 0;
    while (waitpid(pid, &st, 0) < 0 && errno == EINTR) {}
    if (WIFEXITED(st)) *kode_keluar = WEXITSTATUS(st);
    else *kode_keluar = 128 + (WIFSIGNALED(st) ? WTERMSIG(st) : 0);
    return 0;
}

static void penangan_cli(int fd, const char *root_real, const char *perintah,
                         const char *desain_rel, const char *resolusi,
                         const char *format, const char *keluar_rel) {
    char bin[PATH_MAX];
    salin_teks(bin, sizeof(bin), bin_flowform_ui(root_real));
    char arg_cmd[32], arg_res[32], arg_fmt[32], arg_keluar[PATH_MAX + 32];
    salin_teks(arg_cmd, sizeof(arg_cmd), perintah);
    salin_teks(arg_res, sizeof(arg_res), resolusi);
    salin_teks(arg_fmt, sizeof(arg_fmt), format ? format : "stl");
    char *argv_child[16];
    int ai = 0;
    argv_child[ai++] = bin;
    argv_child[ai++] = arg_cmd;
    argv_child[ai++] = (char *)desain_rel;
    argv_child[ai++] = "--resolusi";
    argv_child[ai++] = arg_res;
    if (keluar_rel) {
        salin_teks(arg_keluar, sizeof(arg_keluar), keluar_rel);
        argv_child[ai++] = "--keluar";
        argv_child[ai++] = arg_keluar;
    }
    if (format) {
        argv_child[ai++] = "--format";
        argv_child[ai++] = arg_fmt;
    }
    argv_child[ai] = NULL;

    sb_t out;
    sb_init(&out);
    int kode = 0;
    if (jalankan_cli(root_real, argv_child, &out, &kode) != 0) {
        sb_free(&out);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "gagal menjalankan CLI inti", "periksa izin eksekusi bin/flowform");
        return;
    }
    if (out.len == 0) {
        sb_free(&out);
        sb_t m;
        sb_init(&m);
        sb_printf(&m, "{\"ok\":false,\"galat\":{\"kode\":\"E_INTERNAL\",\"pesan\":\"CLI inti tidak mengeluarkan JSON (kode keluar %d)\",\"baris\":0,\"saran\":\"periksa log server / jalankan bin/flowform manual\"}}", kode);
        kirim_respons(fd, 500, "Internal Server Error", "application/json; charset=utf-8", NULL, m.buf, m.len);
        sb_free(&m);
        return;
    }
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

/* ---------- endpoint API ---------- */

static void api_proyek(int fd, const char *root_real) {
    char nama[MAX_DESAIN_LIST][128];
    int n = daftar_contoh(root_real, nama, MAX_DESAIN_LIST);
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"versi\":\"0.2.0\",\"alir\":\"3.7.1\",\"desain\":[");
    for (int i = 0; i < n; i++) {
        char rel[160];
        size_t nlen = strlen(nama[i]);
        if (sizeof("examples/") - 1 + nlen >= sizeof(rel)) continue;
        memcpy(rel, "examples/", sizeof("examples/") - 1);
        memcpy(rel + sizeof("examples/") - 1, nama[i], nlen + 1);
        if (i) sb_puts(&out, ",");
        sb_puts(&out, "{\"path\":");
        sb_json_str(&out, rel);
        sb_puts(&out, ",\"nama\":");
        sb_json_str(&out, nama[i]);
        sb_puts(&out, "}");
    }
    sb_puts(&out, "]}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

static void api_param_get(int fd, const char *root_real, const char *query) {
    char desain[512];
    int q = query_get(query, "desain", desain, sizeof(desain));
    if (q <= 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "parameter desain tidak diberikan", "contoh: /api/param?desain=examples/braket.alir");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r == -1) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur desain di luar folder proyek atau bukan .alir", "pakai jalur relatif di dalam proyek");
        return;
    }
    if (r == -2) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak ditemukan", "periksa nama berkas di pohon kode");
        return;
    }
    size_t ukuran = 0;
    char *src = baca_berkas_penuh(path, MAX_SUMBER, &ukuran);
    if (!src) {
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BERKAS_BESAR", "berkas desain melebihi 1 MiB atau tidak dapat dibaca", "perkecil berkas desain");
        return;
    }
    daftar_param_t dp;
    parse_param(src, &dp);
    struct stat st;
    long long mtime_ms = 0;
    if (stat(path, &st) == 0) {
#ifdef __APPLE__
        mtime_ms = (long long)st.st_mtimespec.tv_sec * 1000 + st.st_mtimespec.tv_nsec / 1000000;
#else
        mtime_ms = (long long)st.st_mtim.tv_sec * 1000 + st.st_mtim.tv_nsec / 1000000;
#endif
    }
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"desain\":");
    sb_json_str(&out, desain);
    sb_printf(&out, ",\"ukuran\":%zu,\"mtime\":%lld,\"params\":", ukuran, mtime_ms);
    tulis_params_json(&out, &dp);
    {
        char hash[65];
        flowform_sha256_hex(src, ukuran, hash);
        sb_puts(&out, ",\"hash\":");
        sb_json_str(&out, hash);
    }
    sb_puts(&out, ",\"sumber\":");
    sb_json_str(&out, src);
    sb_puts(&out, "}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
    free(src);
}

static void api_param_post(int fd, const char *root_real, const char *body) {
    if (!body_tampak_objek(body)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "body bukan objek JSON yang valid", "kirim {\"desain\":\"...\",\"nama\":\"...\",\"nilai\":angka}");
        return;
    }
    char desain[512], nama[64], raw[80];
    if (json_ambil_teks(body, "desain", desain, sizeof(desain)) != 1 ||
        json_ambil_teks(body, "nama", nama, sizeof(nama)) != 1 ||
        json_ambil_angka_mentah(body, "nilai", raw, sizeof(raw)) != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "field desain/nama/nilai tidak lengkap atau salah tipe", "kirim {\"desain\":\"...\",\"nama\":\"...\",\"nilai\":angka}");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r == -1) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur desain di luar folder proyek atau bukan .alir", "pakai jalur relatif di dalam proyek");
        return;
    }
    if (r == -2) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak ditemukan", "periksa nama berkas");
        return;
    }
    size_t ukuran = 0;
    char *src = baca_berkas_penuh(path, MAX_SUMBER, &ukuran);
    if (!src) {
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BERKAS_BESAR", "berkas desain melebihi 1 MiB atau tidak dapat dibaca", "perkecil berkas desain");
        return;
    }
    {
        char hash_harap[96];
        int hq = json_ambil_teks(body, "hash_diharapkan", hash_harap, sizeof(hash_harap));
        if (hq == 1) {
            char hash_now[65];
            flowform_sha256_hex(src, ukuran, hash_now);
            if (strcmp(hash_now, hash_harap) != 0) {
                free(src);
                kirim_json_galat(fd, 409, "Conflict", "E_KONFLIK", "berkas berubah di luar UI sejak terakhir dimuat (hash tidak cocok)", "muat ulang berkas sebelum menyimpan perubahan");
                return;
            }
        } else if (hq < 0) {
            free(src);
            kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "hash_diharapkan bukan string yang valid", "sertakan hash dari GET /api/param");
            return;
        }
    }
    daftar_param_t dp;
    parse_param(src, &dp);
    int idx = -1;
    for (int i = 0; i < dp.n; i++) {
        if (strcmp(dp.p[i].nama, nama) == 0) { idx = i; break; }
    }
    if (idx < 0) {
        free(src);
        kirim_json_galat(fd, 404, "Not Found", "E_PARAM_TIDAK_ADA", "parameter @param tidak ditemukan di berkas desain", "periksa nama parameter pada komentar @param");
        return;
    }
    param_t *pt = &dp.p[idx];
    /* normalisasi literal sesuai jenis */
    char lit[96];
    if (strlen(raw) >= sizeof(lit) - 3) {
        free(src);
        kirim_json_galat(fd, 400, "Bad Request", "E_NILAI_TIDAK_VALID", "nilai terlalu panjang", "pakai angka sederhana");
        return;
    }
    strcpy(lit, raw);
    if (pt->jenis == 0) {
        int ada = 0;
        for (const char *c = lit; *c; c++) if (*c == '.' || *c == 'e' || *c == 'E') { ada = 1; break; }
        if (!ada) strcat(lit, ".0");
        if (!literal_sah(lit, 0)) {
            free(src);
            kirim_json_galat(fd, 400, "Bad Request", "E_NILAI_TIDAK_VALID", "nilai bukan literal float Alir yang valid", "contoh: 80 atau 6.5");
            return;
        }
    } else {
        if (strchr(lit, '.') || strchr(lit, 'e') || strchr(lit, 'E') || !literal_sah(lit, 1)) {
            free(src);
            kirim_json_galat(fd, 400, "Bad Request", "E_NILAI_TIDAK_VALID", "parameter int hanya menerima bilangan bulat", "pakai bilangan bulat tanpa titik desimal");
            return;
        }
    }
    errno = 0;
    char *akhir = NULL;
    double v = strtod(lit, &akhir);
    if (errno != 0 || !akhir || *akhir != '\0' || !(v == v) || v > 1.0e300 || v < -1.0e300) {
        free(src);
        kirim_json_galat(fd, 400, "Bad Request", "E_NILAI_TIDAK_VALID", "nilai bukan angka berhingga", "pakai angka yang wajar");
        return;
    }
    if (pt->ada_min && v < pt->min) {
        free(src);
        char pesan[160];
        snprintf(pesan, sizeof(pesan), "nilai %.12g di bawah batas min %.12g", v, pt->min);
        kirim_json_galat(fd, 400, "Bad Request", "E_RENTANG_PARAM", pesan, "pakai nilai dalam rentang @param");
        return;
    }
    if (pt->ada_maks && v > pt->maks) {
        free(src);
        char pesan[160];
        snprintf(pesan, sizeof(pesan), "nilai %.12g di atas batas maks %.12g", v, pt->maks);
        kirim_json_galat(fd, 400, "Bad Request", "E_RENTANG_PARAM", pesan, "pakai nilai dalam rentang @param");
        return;
    }
    size_t litlen = strlen(lit);
    size_t old_litlen = pt->lit_end - pt->lit_start;
    size_t newlen = ukuran - old_litlen + litlen;
    char *baru = (char *)malloc(newlen + 1);
    if (!baru) {
        free(src);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "alokasi memori gagal", "coba lagi");
        return;
    }
    memcpy(baru, src, pt->lit_start);
    memcpy(baru + pt->lit_start, lit, litlen);
    memcpy(baru + pt->lit_start + litlen, src + pt->lit_end, ukuran - pt->lit_end);
    baru[newlen] = '\0';
    struct stat st;
    int mode = (stat(path, &st) == 0) ? (int)(st.st_mode & 0777) : 0644;
    if (tulis_berkas_atomik(path, baru, newlen, mode) != 0) {
        free(baru); free(src);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "gagal menulis berkas desain", "periksa izin tulis berkas");
        return;
    }
    daftar_param_t dp2;
    parse_param(baru, &dp2);
    long long mtime_ms = 0;
    if (stat(path, &st) == 0) {
#ifdef __APPLE__
        mtime_ms = (long long)st.st_mtimespec.tv_sec * 1000 + st.st_mtimespec.tv_nsec / 1000000;
#else
        mtime_ms = (long long)st.st_mtim.tv_sec * 1000 + st.st_mtim.tv_nsec / 1000000;
#endif
    }
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"desain\":");
    sb_json_str(&out, desain);
    sb_puts(&out, ",\"nama\":");
    sb_json_str(&out, nama);
    sb_puts(&out, ",\"nilai\":");
    sb_puts(&out, lit);
    sb_printf(&out, ",\"ukuran\":%zu,\"mtime\":%lld,\"params\":", newlen, mtime_ms);
    tulis_params_json(&out, &dp2);
    {
        char hash[65];
        flowform_sha256_hex(baru, newlen, hash);
        sb_puts(&out, ",\"hash\":");
        sb_json_str(&out, hash);
    }
    sb_puts(&out, ",\"sumber\":");
    sb_json_str(&out, baru);
    sb_puts(&out, "}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
    free(baru);
    free(src);
}

/* Ganti literal ff_bahan("...") pada berkas desain. Daftar bahan mengikuti
 * lib/unsur/material.alir (9 bahan inti); nama dinormalkan ke ejaan kanonik. */
static int bahan_kanonik(const char *in, char *out, size_t cap) {
    static const char *SAH[9] = {"PET", "ABS", "PLA", "PETG", "aluminium", "baja", "titanium", "air", "kaca"};
    int i;
    for (i = 0; i < 9; i++) {
        if (strcasecmp(in, SAH[i]) == 0) {
            snprintf(out, cap, "%s", SAH[i]);
            return 0;
        }
    }
    return -1;
}

static void api_bahan_post(int fd, const char *root_real, const char *body) {
    if (strlen(body) > 4096) {
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BODY_BESAR", "body JSON /api/bahan melebihi 4 KiB", "kirim hanya desain, bahan, dan hash_diharapkan");
        return;
    }
    {
        static const char *IZIN[3] = {"desain", "bahan", "hash_diharapkan"};
        char asing[64] = "";
        int js = json_objek_string_sah(body, IZIN, 3, asing, sizeof(asing));
        if (js != 0) {
            if (js == -2) kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "kunci JSON tidak diizinkan/ganda pada /api/bahan", "hanya izinkan desain, bahan, hash_diharapkan");
            else if (js == -3) kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "nilai field /api/bahan harus string", "kirim desain/bahan/hash_diharapkan berupa string");
            else kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "body /api/bahan bukan objek JSON string yang valid", "kirim {\"desain\":\"...\",\"bahan\":\"aluminium\"}");
            return;
        }
    }
    if (!body_tampak_objek(body)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "body bukan objek JSON yang valid", "kirim {\"desain\":\"...\",\"bahan\":\"aluminium\"}");
        return;
    }
    char desain[512], bahan_in[64], bahan[64];
    if (json_ambil_teks(body, "desain", desain, sizeof(desain)) != 1 ||
        json_ambil_teks(body, "bahan", bahan_in, sizeof(bahan_in)) != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "field desain/bahan tidak lengkap atau salah tipe", "kirim {\"desain\":\"...\",\"bahan\":\"aluminium\"}");
        return;
    }
    if (bahan_kanonik(bahan_in, bahan, sizeof(bahan)) != 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_BAHAN", "bahan tidak dikenal", "pakai salah satu bahan inti: PET, ABS, PLA, PETG, aluminium, baja, titanium, air, kaca");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r == -1) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur desain di luar folder proyek atau bukan .alir", "pakai jalur relatif di dalam proyek");
        return;
    }
    if (r == -2) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak ditemukan", "periksa nama berkas");
        return;
    }
    size_t ukuran = 0;
    char *src = baca_berkas_penuh(path, MAX_SUMBER, &ukuran);
    if (!src) {
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BERKAS_BESAR", "berkas desain melebihi 1 MiB atau tidak dapat dibaca", "perkecil berkas desain");
        return;
    }
    {
        char hash_harap[96];
        int hq = json_ambil_teks(body, "hash_diharapkan", hash_harap, sizeof(hash_harap));
        if (hq == 1) {
            char hash_now[65];
            flowform_sha256_hex(src, ukuran, hash_now);
            if (strcmp(hash_now, hash_harap) != 0) {
                free(src);
                kirim_json_galat(fd, 409, "Conflict", "E_KONFLIK", "berkas berubah di luar UI sejak terakhir dimuat (hash tidak cocok)", "muat ulang berkas sebelum menyimpan perubahan");
                return;
            }
        } else if (hq < 0) {
            free(src);
            kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "hash_diharapkan bukan string yang valid", "sertakan hash dari GET /api/param");
            return;
        }
    }
    size_t gstart = 0, gend = 0;
    int ketemu = 0;
    size_t pos = 0;
    while (pos < ukuran) {
        size_t ls = pos, le = ls;
        while (le < ukuran && src[le] != '\n') le++;
        size_t t = ls;
        while (t < le && (src[t] == ' ' || src[t] == '\t' || src[t] == '\r')) t++;
        if (t < le && src[t] != '#' && le - t >= 10 && memcmp(src + t, "ff_bahan(\"", 10) == 0) {
            size_t q = t + 10, e = q;
            while (e < le && src[e] != '"') e++;
            if (e < le) {
                if (ketemu) {
                    free(src);
                    kirim_json_galat(fd, 400, "Bad Request", "E_BAHAN_GANDA", "berkas punya lebih dari satu ff_bahan(...)", "sisakan satu pemanggilan ff_bahan");
                    return;
                }
                ketemu = 1;
                gstart = q;
                gend = e;
            }
        }
        if (le >= ukuran) break;
        pos = le + 1;
    }
    if (!ketemu) {
        free(src);
        kirim_json_galat(fd, 404, "Not Found", "E_BAHAN_TIDAK_ADA", "berkas desain tidak punya pemanggilan ff_bahan(\"...\")", "tambahkan ff_bahan(\"PET\"); di berkas desain");
        return;
    }
    size_t blen = strlen(bahan);
    size_t oldlen = gend - gstart;
    size_t newlen = ukuran - oldlen + blen;
    char *baru = (char *)malloc(newlen + 1);
    if (!baru) {
        free(src);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "alokasi memori gagal", "coba lagi");
        return;
    }
    memcpy(baru, src, gstart);
    memcpy(baru + gstart, bahan, blen);
    memcpy(baru + gstart + blen, src + gend, ukuran - gend);
    baru[newlen] = '\0';
    struct stat st;
    int mode = (stat(path, &st) == 0) ? (int)(st.st_mode & 0777) : 0644;
    if (tulis_berkas_atomik(path, baru, newlen, mode) != 0) {
        free(baru); free(src);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "gagal menulis berkas desain", "periksa izin tulis berkas");
        return;
    }
    long long mtime_ms = 0;
    if (stat(path, &st) == 0) {
#ifdef __APPLE__
        mtime_ms = (long long)st.st_mtimespec.tv_sec * 1000 + st.st_mtimespec.tv_nsec / 1000000;
#else
        mtime_ms = (long long)st.st_mtim.tv_sec * 1000 + st.st_mtim.tv_nsec / 1000000;
#endif
    }
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"desain\":");
    sb_json_str(&out, desain);
    sb_puts(&out, ",\"bahan\":");
    sb_json_str(&out, bahan);
    sb_printf(&out, ",\"ukuran\":%zu,\"mtime\":%lld,\"hash\":", newlen, mtime_ms);
    {
        char hash[65];
        flowform_sha256_hex(baru, newlen, hash);
        sb_json_str(&out, hash);
    }
    sb_puts(&out, ",\"sumber\":");
    sb_json_str(&out, baru);
    sb_puts(&out, "}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
    free(baru);
    free(src);
}

static void api_pantau(int fd, const char *root_real, const char *query) {
    char desain[512];
    int q = query_get(query, "desain", desain, sizeof(desain));
    if (q <= 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "parameter desain tidak diberikan", "contoh: /api/pantau?desain=examples/braket.alir");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r == -1) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur desain di luar folder proyek atau bukan .alir", "pakai jalur relatif di dalam proyek");
        return;
    }
    if (r == -2) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak ditemukan", "periksa nama berkas");
        return;
    }
    struct stat st;
    if (stat(path, &st) != 0) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak dapat dibaca", "periksa izin berkas");
        return;
    }
    long long mtime_ms;
#ifdef __APPLE__
    mtime_ms = (long long)st.st_mtimespec.tv_sec * 1000 + st.st_mtimespec.tv_nsec / 1000000;
#else
    mtime_ms = (long long)st.st_mtim.tv_sec * 1000 + st.st_mtim.tv_nsec / 1000000;
#endif
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"desain\":");
    sb_json_str(&out, desain);
    sb_printf(&out, ",\"ukuran\":%lld,\"mtime\":%lld}", (long long)st.st_size, mtime_ms);
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

/* ---------- /api/modul: registry modul Alir murni (ADR 0005) ---------- */

static void api_modul(int fd, const char *root_real) {
    char cand[PATH_MAX], dir_real[PATH_MAX];
    if (snprintf(cand, sizeof(cand), "%s/modul", root_real) >= (int)sizeof(cand) ||
        !realpath(cand, dir_real)) {
        /* Folder modul/ belum ada -> registry kosong (bukan galat server). */
        static const char kosong[] = "{\"ok\":true,\"modul\":[],\"ditolak\":[]}";
        kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL,
                      kosong, strlen(kosong));
        return;
    }
    size_t rl = strlen(root_real);
    if (strncmp(dir_real, root_real, rl) != 0 || (dir_real[rl] != '/' && dir_real[rl] != '\0')) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "folder modul di luar folder proyek", "pakai folder modul/ di dalam proyek");
        return;
    }
    struct stat dst;
    if (stat(dir_real, &dst) != 0 || !S_ISDIR(dst.st_mode)) {
        static const char kosong[] = "{\"ok\":true,\"modul\":[],\"ditolak\":[]}";
        kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL,
                      kosong, strlen(kosong));
        return;
    }
    char nama[64][128];
    int n = 0;
    DIR *d = opendir(dir_real);
    if (d) {
        struct dirent *e;
        while ((e = readdir(d)) != NULL && n < 64) {
            if (e->d_name[0] == '.' || !berakhir_dengan(e->d_name, ".alir")) continue;
            if (strlen(e->d_name) >= sizeof(nama[0])) continue;
            salin_teks(nama[n++], sizeof(nama[0]), e->d_name);
        }
        closedir(d);
    }
    for (int i = 0; i < n; i++) {
        for (int j = i + 1; j < n; j++) {
            if (strcmp(nama[i], nama[j]) > 0) {
                char tmpn[128];
                memcpy(tmpn, nama[i], sizeof(tmpn));
                memcpy(nama[i], nama[j], sizeof(tmpn));
                memcpy(nama[j], tmpn, sizeof(tmpn));
            }
        }
    }
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"modul\":[");
    int nmurni = 0;
    sb_t ditolak;
    sb_init(&ditolak);
    sb_puts(&ditolak, "[");
    int nditolak = 0;
    for (int i = 0; i < n; i++) {
        char path[PATH_MAX], rel[192];
        if (snprintf(path, sizeof(path), "%s/%s", dir_real, nama[i]) >= (int)sizeof(path)) continue;
        {
            size_t nlen = strlen(nama[i]);
            if (sizeof("modul/") - 1 + nlen >= sizeof(rel)) continue;
            memcpy(rel, "modul/", sizeof("modul/") - 1);
            memcpy(rel + sizeof("modul/") - 1, nama[i], nlen + 1);
        }
        struct stat lst;
        if (lstat(path, &lst) != 0 || !S_ISREG(lst.st_mode)) {
            if (nditolak++) sb_puts(&ditolak, ",");
            sb_puts(&ditolak, "{\"berkas\":");
            sb_json_str(&ditolak, rel);
            sb_puts(&ditolak, ",\"token\":null,\"baris\":0,\"alasan\":\"bukan berkas biasa (symlink/direktori ditolak)\"}");
            continue;
        }
        size_t ukuran = 0;
        char *src = baca_berkas_penuh(path, MAX_SUMBER, &ukuran);
        if (!src) {
            if (nditolak++) sb_puts(&ditolak, ",");
            sb_puts(&ditolak, "{\"berkas\":");
            sb_json_str(&ditolak, rel);
            sb_puts(&ditolak, ",\"token\":null,\"baris\":0,\"alasan\":\"terlalu besar atau tidak terbaca\"}");
            continue;
        }
        char tok[64] = "";
        int baris_tok = 0;
        if (flowform_modul_murni_periksa(src, tok, sizeof(tok), &baris_tok) != 0) {
            if (nditolak++) sb_puts(&ditolak, ",");
            sb_puts(&ditolak, "{\"berkas\":");
            sb_json_str(&ditolak, rel);
            sb_puts(&ditolak, ",\"token\":");
            sb_json_str(&ditolak, tok);
            sb_printf(&ditolak, ",\"baris\":%d,\"alasan\":\"token tidak murni\"}", baris_tok);
            free(src);
            continue;
        }
        if (nmurni++) sb_puts(&out, ",");
        sb_puts(&out, "{\"berkas\":");
        sb_json_str(&out, rel);
        sb_puts(&out, ",\"nama\":");
        size_t nl = strlen(nama[i]);
        if (nl > 5) nl -= 5;
        char id[128];
        memcpy(id, nama[i], nl);
        id[nl] = '\0';
        sb_json_str(&out, id);
        sb_printf(&out, ",\"ukuran\":%zu,\"murni\":true,\"hash\":\"", ukuran);
        char hash[65];
        flowform_sha256_hex(src, ukuran, hash);
        sb_puts(&out, hash);
        sb_puts(&out, "\"}");
        free(src);
    }
    sb_puts(&out, "],\"ditolak\":");
    sb_puts(&out, ditolak.buf);
    sb_puts(&out, "]}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&ditolak);
    sb_free(&out);
}

/* ---------- /api/graf: kanvas Graf Node (kode generator tervalidasi) ---------- */

static int graf_ident_sah(const char *s, size_t n) {
    if (n == 0 || n > 48) return 0;
    if (!(isalpha((unsigned char)s[0]) || s[0] == '_')) return 0;
    for (size_t i = 1; i < n; i++) {
        if (!(isalnum((unsigned char)s[i]) || s[i] == '_')) return 0;
    }
    return 1;
}

static int graf_nama_ff_sdf(const char *s, size_t n) {
    static const char *daftar[] = {
        "ff_sdf_kotak", "ff_sdf_silinder", "ff_sdf_bola", "ff_sdf_geser",
        "ff_sdf_ulang", "ff_sdf_gabung", "ff_sdf_kurang"
    };
    for (size_t i = 0; i < sizeof(daftar) / sizeof(daftar[0]); i++) {
        if (strlen(daftar[i]) == n && strncmp(daftar[i], s, n) == 0) return 1;
    }
    return 0;
}

static int graf_literal_float(const char *s, size_t n) {
    size_t i = 0;
    if (i < n && (s[i] == '+' || s[i] == '-')) i++;
    if (i >= n || !isdigit((unsigned char)s[i])) return 0;
    while (i < n && isdigit((unsigned char)s[i])) i++;
    if (i < n && s[i] == '.') {
        i++;
        if (i >= n || !isdigit((unsigned char)s[i])) return 0;
        while (i < n && isdigit((unsigned char)s[i])) i++;
    }
    return i == n;
}

static int graf_literal_int(const char *s, size_t n) {
    size_t i = 0;
    if (i < n && (s[i] == '+' || s[i] == '-')) i++;
    if (i >= n) return 0;
    while (i < n && isdigit((unsigned char)s[i])) i++;
    return i == n;
}

/* Hanya ungkapan SDF dari generator yang diterima: angka, operator, fungsi
 * ff_sdf_*, dan state bernama n_*. Tidak ada string, kutip, atau panggilan lain. */
static int graf_ekspresi_int_sah(const char *s, size_t n) {
    size_t i = 0;
    while (i < n) {
        unsigned char c = (unsigned char)s[i];
        if (c == ' ' || c == '\t') { i++; continue; }
        if (isdigit(c)) {
            while (i < n && isdigit((unsigned char)s[i])) i++;
            if (i < n && s[i] == '.') {
                i++;
                while (i < n && isdigit((unsigned char)s[i])) i++;
            }
            continue;
        }
        if (isalpha(c) || c == '_') {
            size_t awal = i;
            while (i < n && (isalnum((unsigned char)s[i]) || s[i] == '_')) i++;
            size_t ln = i - awal;
            int state_n = (ln > 2 && s[awal] == 'n' && s[awal + 1] == '_' && graf_ident_sah(s + awal, ln));
            if (!state_n && !graf_nama_ff_sdf(s + awal, ln)) return 0;
            continue;
        }
        if (strchr("(),.+-*/", (int)c)) { i++; continue; }
        return 0;
    }
    return n > 0;
}

static int graf_state_sah(const char *s) {
    const char *p = s + 6; /* lewati "state " */
    while (*p == ' ' || *p == '\t') p++;
    const char *id = p;
    while (isalnum((unsigned char)*p) || *p == '_') p++;
    if (!graf_ident_sah(id, (size_t)(p - id))) return 0;
    while (*p == ' ' || *p == '\t') p++;
    if (*p != ':') return 0;
    p++;
    while (*p == ' ' || *p == '\t') p++;
    int jenis = -1;
    if (strncmp(p, "int", 3) == 0 && !isalnum((unsigned char)p[3]) && p[3] != '_') { jenis = 1; p += 3; }
    else if (strncmp(p, "float", 5) == 0 && !isalnum((unsigned char)p[5]) && p[5] != '_') { jenis = 0; p += 5; }
    else return 0;
    while (*p == ' ' || *p == '\t') p++;
    if (*p != '=') return 0;
    p++;
    while (*p == ' ' || *p == '\t') p++;
    size_t rl = strlen(p);
    if (rl < 2 || p[rl - 1] != ';') return 0;
    rl--;
    if (jenis == 0) return graf_literal_float(p, rl);
    if (graf_literal_int(p, rl)) return 1;
    return graf_ekspresi_int_sah(p, rl);
}

/* Validasi whitelist kode graf yang dihasilkan UI (bukan compiler Alir). */
static int kode_graf_sah(const char *kode) {
    size_t len = strlen(kode);
    if (len == 0 || len > 48000) return 0;
    size_t pos = 0;
    while (pos <= len) {
        const char *nl = (pos < len) ? memchr(kode + pos, '\n', len - pos) : NULL;
        size_t ll = nl ? (size_t)(nl - (kode + pos)) : len - pos;
        if (ll >= 1024) return 0;
        char baris[1024];
        memcpy(baris, kode + pos, ll);
        baris[ll] = '\0';
        while (ll > 0 && (baris[ll - 1] == '\r' || baris[ll - 1] == ' ' || baris[ll - 1] == '\t')) baris[--ll] = '\0';
        const char *s = baris;
        while (*s == ' ' || *s == '\t') s++;
        if (*s == '\0' || *s == '#') {
            /* komentar / anotasi @param aman (tidak dieksekusi) */
        } else if (strcmp(s, "impor \"../lib/ff_alir.alir\";") == 0) {
            /* impor pustaka inti tetap */
        } else if (strcmp(s, "keluar(ff_cli_main());") == 0) {
            /* penutup program */
        } else if (strncmp(s, "ff_bahan(\"", 10) == 0) {
            const char *q = s + 10;
            size_t n = 0;
            while (*q && *q != '"') {
                if (!(isalnum((unsigned char)*q) || *q == ' ' || *q == '_' || *q == '-')) return 0;
                q++; n++;
                if (n > 32) return 0;
            }
            if (n == 0 || strcmp(q, "\");") != 0) return 0;
        } else if (strncmp(s, "ff_bentuk(", 10) == 0) {
            const char *q = s + 10;
            const char *id = q;
            while (isalnum((unsigned char)*q) || *q == '_') q++;
            if (!graf_ident_sah(id, (size_t)(q - id)) || strcmp(q, ");") != 0) return 0;
        } else if (strncmp(s, "state ", 6) == 0) {
            if (!graf_state_sah(s)) return 0;
        } else {
            return 0;
        }
        if (!nl) break;
        pos = (size_t)(nl - kode) + 1;
    }
    return 1;
}

static void api_graf_post(int fd, const char *root_real, const char *body) {
    if (!body_tampak_objek(body)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "body bukan objek JSON yang valid", "kirim {\"kode\":\"...\",\"resolusi\":48}");
        return;
    }
    char kode[49152];
    int kt = json_ambil_teks(body, "kode", kode, sizeof(kode));
    if (kt != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "field kode tidak ada, bukan string, atau terlalu panjang", "kirim kode hasil generator Graf Node (maks 48 KiB)");
        return;
    }
    if (!kode_graf_sah(kode)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_GRAF", "kode graf tidak sesuai format generator (hanya SDF kotak/silinder/bola/geser/ulang/gabung/kurang)", "gunakan tombol Generate .alir di editor Graf Node");
        return;
    }
    char resraw[32];
    int ra = json_ambil_angka_mentah(body, "resolusi", resraw, sizeof(resraw));
    if (ra < 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "resolusi bukan angka", "pakai bilangan bulat 8..160");
        return;
    }
    if (ra == 0) strcpy(resraw, "48");
    for (const char *c = resraw; *c; c++) {
        if (!isdigit((unsigned char)*c)) {
            kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "resolusi harus bilangan bulat", "pakai bilangan bulat 8..160");
            return;
        }
    }
    long rv = strtol(resraw, NULL, 10);
    if (rv < 8 || rv > 160) {
        kirim_json_galat(fd, 400, "Bad Request", "E_RESOLUSI", "resolusi di luar rentang 8..160", "pakai --resolusi antara 8 dan 160");
        return;
    }
    char dir[PATH_MAX], path[PATH_MAX];
    if (snprintf(dir, sizeof(dir), "%s/.flowform", root_real) >= (int)sizeof(dir) || mkdir(dir, 0755) != 0) {
        if (errno != EEXIST) {
            kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "gagal menyiapkan folder .flowform", "periksa izin folder proyek");
            return;
        }
    }
    if (snprintf(path, sizeof(path), "%s/.flowform/graf.alir", root_real) >= (int)sizeof(path)) {
        kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "jalur kanvas graf terlalu panjang", "perkecil folder proyek");
        return;
    }
    if (tulis_berkas_atomik(path, kode, strlen(kode), 0644) != 0) {
        kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "gagal menulis kanvas graf ke .flowform/graf.alir", "periksa izin tulis proyek");
        return;
    }
    penangan_cli(fd, root_real, "bangun", ".flowform/graf.alir", resraw, NULL, ".flowform/ui/last");
}

static void api_cli_post(int fd, const char *root_real, const char *body, const char *perintah) {
    if (!body_tampak_objek(body)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "body bukan objek JSON yang valid", "kirim {\"desain\":\"...\",\"resolusi\":64}");
        return;
    }
    char desain[512], resraw[32], format[32];
    if (json_ambil_teks(body, "desain", desain, sizeof(desain)) != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "field desain tidak ada atau bukan string", "kirim {\"desain\":\"examples/braket.alir\"}");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r == -1) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur desain di luar folder proyek atau bukan .alir", "pakai jalur relatif di dalam proyek");
        return;
    }
    if (r == -2) {
        kirim_json_galat(fd, 404, "Not Found", "E_DESAIN_TIDAK_ADA", "berkas desain tidak ditemukan", "periksa nama berkas di pohon kode");
        return;
    }
    int ra = json_ambil_angka_mentah(body, "resolusi", resraw, sizeof(resraw));
    if (ra < 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "resolusi bukan angka", "pakai bilangan bulat 8..160");
        return;
    }
    if (ra == 0) strcpy(resraw, "48");
    for (const char *c = resraw; *c; c++) {
        if (!isdigit((unsigned char)*c)) {
            kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "resolusi harus bilangan bulat", "pakai bilangan bulat 8..160");
            return;
        }
    }
    long rv = strtol(resraw, NULL, 10);
    if (rv < 8 || rv > 160) {
        kirim_json_galat(fd, 400, "Bad Request", "E_RESOLUSI", "resolusi di luar rentang 8..160", "pakai --resolusi antara 8 dan 160");
        return;
    }
    if (strcmp(perintah, "ekspor") == 0) {
        int ft = json_ambil_teks(body, "format", format, sizeof(format));
        if (ft == -1) {
            kirim_json_galat(fd, 400, "Bad Request", "E_JSON", "format bukan string", "format: stl, stl-ascii, obj, glb");
            return;
        }
        if (ft == 0) strcpy(format, "stl");
        if (strcmp(format, "stl") != 0 && strcmp(format, "stl-ascii") != 0 &&
            strcmp(format, "obj") != 0 && strcmp(format, "glb") != 0) {
            kirim_json_galat(fd, 400, "Bad Request", "E_FORMAT", "format ekspor tidak dikenal", "format: stl, stl-ascii, obj, glb");
            return;
        }
        penangan_cli(fd, root_real, "ekspor", desain, resraw, format, ".flowform/ui/ekspor");
    } else if (strcmp(perintah, "bangun") == 0) {
        penangan_cli(fd, root_real, "bangun", desain, resraw, NULL, ".flowform/ui/last");
    } else if (strcmp(perintah, "ukur") == 0) {
        penangan_cli(fd, root_real, "ukur", desain, resraw, NULL, NULL);
    } else {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "endpoint tidak dikenal", "pakai /api/bangun, /api/ukur, /api/ekspor");
    }
}

static void sajikan_berkas_ui(int fd, const char *ui_root_real, const char *rel) {
    if (!rel || rel[0] == '\0') rel = "index.html";
    if (strlen(rel) > 1024 || rel[0] == '/' || ada_komponen_dotdot(rel)) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur berkas UI tidak sah", "akses hanya berkas di web/");
        return;
    }
    char cand[PATH_MAX];
    if (snprintf(cand, sizeof(cand), "%s/%s", ui_root_real, rel) >= (int)sizeof(cand)) {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "jalur berkas UI terlalu panjang", "akses hanya berkas di web/");
        return;
    }
    char rp[PATH_MAX];
    if (!realpath(cand, rp)) {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "berkas UI tidak ditemukan", "periksa jalur");
        return;
    }
    size_t ul = strlen(ui_root_real);
    if (strncmp(rp, ui_root_real, ul) != 0 || rp[ul] != '/') {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "berkas UI di luar folder web/", "akses hanya berkas di web/");
        return;
    }
    struct stat st;
    if (stat(rp, &st) != 0 || !S_ISREG(st.st_mode)) {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "berkas UI tidak ditemukan", "periksa jalur");
        return;
    }
    size_t n = 0;
    char *data = baca_berkas_penuh(rp, 4 * 1024 * 1024, &n);
    if (!data) {
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "gagal membaca berkas UI", "periksa izin berkas");
        return;
    }
    if (strcmp(rel, "index.html") == 0) {
        const char *tutup = strstr(data, "</head>");
        sb_t out;
        sb_init(&out);
        if (tutup) {
            sb_append(&out, data, (size_t)(tutup - data));
            sb_printf(&out, "  <meta name=\"flowform-token\" content=\"%s\">\n", g_token);
            sb_puts(&out, tutup);
        } else {
            sb_printf(&out, "<meta name=\"flowform-token\" content=\"%s\">\n", g_token);
            sb_append(&out, data, n);
        }
        kirim_respons(fd, 200, "OK", "text/html; charset=utf-8", NULL, out.buf, out.len);
        sb_free(&out);
        free(data);
        return;
    }
    const char *ct = "application/octet-stream";
    if (berakhir_dengan(rp, ".html")) ct = "text/html; charset=utf-8";
    else if (berakhir_dengan(rp, ".js")) ct = "text/javascript; charset=utf-8";
    else if (berakhir_dengan(rp, ".css")) ct = "text/css; charset=utf-8";
    else if (berakhir_dengan(rp, ".json")) ct = "application/json; charset=utf-8";
    else if (berakhir_dengan(rp, ".svg")) ct = "image/svg+xml";
    else if (berakhir_dengan(rp, ".png")) ct = "image/png";
    else if (berakhir_dengan(rp, ".jpg") || berakhir_dengan(rp, ".jpeg")) ct = "image/jpeg";
    else if (berakhir_dengan(rp, ".ico")) ct = "image/x-icon";
    else if (berakhir_dengan(rp, ".ttf")) ct = "font/ttf";
    else if (berakhir_dengan(rp, ".woff2")) ct = "font/woff2";
    else if (berakhir_dengan(rp, ".woff")) ct = "font/woff";
    kirim_respons(fd, 200, "OK", ct, NULL, data, n);
    free(data);
}

static void sajikan_berkas_hasil(int fd, const char *root_real, const char *rel,
                                 const char *ctype, const char *disposition) {
    char cand[PATH_MAX];
    if (snprintf(cand, sizeof(cand), "%s/%s", root_real, rel) >= (int)sizeof(cand)) {
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "jalur terlalu panjang", "coba lagi");
        return;
    }
    char rp[PATH_MAX];
    if (!realpath(cand, rp)) {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "berkas hasil belum tersedia", "jalankan bangun/ekspor terlebih dahulu");
        return;
    }
    size_t rl = strlen(root_real);
    if (strncmp(rp, root_real, rl) != 0 || rp[rl] != '/') {
        kirim_json_galat(fd, 403, "Forbidden", "E_JALUR", "berkas hasil di luar proyek", "jalankan bangun/ekspor ulang");
        return;
    }
    size_t n = 0;
    char *data = baca_berkas_penuh(rp, 64 * 1024 * 1024, &n);
    if (!data) {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "berkas hasil tidak dapat dibaca", "jalankan bangun/ekspor terlebih dahulu");
        return;
    }
    char extra[512] = "";
    if (disposition) snprintf(extra, sizeof(extra), "Content-Disposition: attachment; filename=\"%s\"\r\n", disposition);
    kirim_respons(fd, 200, "OK", ctype, extra, data, n);
    free(data);
}

/* ---------- penanganan permintaan ---------- */

/* ---------- API Agen (Fase 3.6): status, aktivitas, pasang/hapus, urungkan ---------- */
static const char *bin_flowform_ui(const char *root_real) {
    static char p[PATH_MAX + 48];
    if (snprintf(p, sizeof(p), "%s/bin/flowform", root_real) < (int)sizeof(p) && access(p, X_OK) == 0) return p;
    char exe[PATH_MAX];
    ssize_t n = readlink("/proc/self/exe", exe, sizeof(exe) - 1);
    if (n > 0) {
        exe[n] = '\0';
        char *s1 = strrchr(exe, '/');
        if (s1) {
            *s1 = '\0';
            char *s2 = strrchr(exe, '/');
            if (s2) *s2 = '\0';
            if (snprintf(p, sizeof(p), "%s/bin/flowform", exe) < (int)sizeof(p)) return p;
        }
    }
    snprintf(p, sizeof(p), "%s/bin/flowform", root_real);
    return p;
}

static void api_agen_status(int fd, const char *root_real) {
    char *argv_child[8];
    int ai = 0;
    argv_child[ai++] = (char *)bin_flowform_ui(root_real);
    argv_child[ai++] = (char *)"agen";
    argv_child[ai++] = (char *)"status";
    argv_child[ai++] = (char *)"--proyek";
    argv_child[ai++] = (char *)root_real;
    argv_child[ai] = NULL;
    sb_t out;
    sb_init(&out);
    int kode = 0;
    if (jalankan_cli(root_real, argv_child, &out, &kode) != 0 || out.len == 0) {
        sb_free(&out);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "gagal menjalankan flowform agen status", "pastikan build/flowformd dan bin/flowform tersedia");
        return;
    }
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

static void api_agen_aksi(int fd, const char *root_real, const char *body, const char *aksi) {
    char agen[32];
    if (json_ambil_teks(body, "agen", agen, sizeof(agen)) != 1 ||
        (strcmp(agen, "opencode") != 0 && strcmp(agen, "claude") != 0)) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "agen harus opencode atau claude", "kirim {\"agen\":\"opencode\",\"dry_run\":true}");
        return;
    }
    const char *dv = json_cari_nilai(body, "dry_run");
    int dry = dv && *lewati_ws(dv) == 't';
    char *argv_child[10];
    int ai = 0;
    argv_child[ai++] = (char *)bin_flowform_ui(root_real);
    argv_child[ai++] = (char *)"agen";
    argv_child[ai++] = (char *)aksi;
    argv_child[ai++] = agen;
    argv_child[ai++] = (char *)"--proyek";
    argv_child[ai++] = (char *)root_real;
    if (dry) argv_child[ai++] = (char *)"--dry-run";
    else if (strcmp(aksi, "pasang") == 0) argv_child[ai++] = (char *)"--ya";
    argv_child[ai] = NULL;
    sb_t out;
    sb_init(&out);
    int kode = 0;
    if (jalankan_cli(root_real, argv_child, &out, &kode) != 0 || out.len == 0) {
        sb_free(&out);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_INTERNAL", "gagal menjalankan perintah agen", "periksa konfigurasi agen");
        return;
    }
    kirim_respons(fd, kode == 0 ? 200 : 400, kode == 0 ? "OK" : "Bad Request", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

static void api_agen_aktivitas(int fd, const char *root_real) {
    char path[PATH_MAX + 64];
    snprintf(path, sizeof(path), "%s/.flowform/aktivitas.jsonl", root_real);
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"aktivitas\":[");
    FILE *f = fopen(path, "r");
    int total = 0;
    if (f) {
        char **baris = NULL;
        int n = 0, cap = 0;
        char *line = NULL;
        size_t lcap = 0;
        ssize_t r;
        while ((r = getline(&line, &lcap, f)) > 0) {
            while (r > 0 && (line[r - 1] == '\n' || line[r - 1] == '\r')) line[--r] = '\0';
            if (r <= 0) continue;
            total++;
            if (n == cap) {
                cap = cap ? cap * 2 : 32;
                char **nb = (char **)realloc(baris, (size_t)cap * sizeof(char *));
                if (!nb) break;
                baris = nb;
            }
            baris[n++] = strdup(line);
        }
        free(line);
        fclose(f);
        int mulai = n > 100 ? n - 100 : 0;
        for (int i = mulai; i < n; i++) {
            const char *q = baris[i];
            while (*q == ' ') q++;
            if (*q == '{') {
                if (out.buf[out.len - 1] != '[') sb_puts(&out, ",");
                sb_puts(&out, baris[i]);
            }
            free(baris[i]);
        }
        free(baris);
    }
    sb_printf(&out, "],\"total\":%d}", total);
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
}

static void datar_riwayat_ui(const char *rel, char *out, size_t cap) {
    size_t j = 0;
    for (size_t i = 0; rel[i] && j + 1 < cap; i++) {
        char c = rel[i];
        if (c == '/') { if (j + 2 < cap) { out[j++] = '_'; out[j++] = '_'; } }
        else if (isalnum((unsigned char)c) || c == '.' || c == '-' || c == '_') out[j++] = c;
        else out[j++] = '_';
    }
    out[j] = '\0';
}

static void api_agen_urungkan(int fd, const char *root_real, const char *body) {
    char desain[512], hash_harap[96];
    if (json_ambil_teks(body, "desain", desain, sizeof(desain)) != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "field desain wajib diisi", "kirim {\"desain\":\"examples/botol.alir\",\"hash_diharapkan\":\"...\"}");
        return;
    }
    if (json_ambil_teks(body, "hash_diharapkan", hash_harap, sizeof(hash_harap)) != 1) {
        kirim_json_galat(fd, 400, "Bad Request", "E_ARGUMEN", "hash_diharapkan wajib untuk melindungi edit pengguna", "ambil hash dari GET /api/param");
        return;
    }
    char path[PATH_MAX];
    int r = jalur_proyek_berkas(root_real, desain, path, sizeof(path), 1);
    if (r != 0) {
        kirim_json_galat(fd, 403, "Forbidden", r == -2 ? "E_DESAIN_TIDAK_ADA" : "E_JALUR", "jalur desain tidak valid atau hilang", "pakai jalur .alir relatif di dalam proyek");
        return;
    }
    size_t uk = 0;
    char *src = baca_berkas_penuh(path, MAX_SUMBER, &uk);
    if (!src) {
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BERKAS_BESAR", "berkas desain tidak dapat dibaca", "periksa izin berkas");
        return;
    }
    char hash_now[65];
    flowform_sha256_hex(src, uk, hash_now);
    if (strcmp(hash_now, hash_harap) != 0) {
        free(src);
        kirim_json_galat(fd, 409, "Conflict", "E_KONFLIK", "berkas berubah sejak dimuat; Urungkan dibatalkan agar edit pengguna tidak tertimpa", "muat ulang berkas lalu periksa riwayat");
        return;
    }
    char dir[PATH_MAX + 64], datar[512];
    snprintf(dir, sizeof(dir), "%s/.flowform/riwayat", root_real);
    datar_riwayat_ui(desain, datar, sizeof(datar));
    DIR *d = opendir(dir);
    char best[768] = "";
    if (d) {
        size_t plen = strlen(datar);
        struct dirent *e;
        while ((e = readdir(d)) != NULL) {
            if (strncmp(e->d_name, datar, plen) == 0 && e->d_name[plen] == '.') {
                if (strcmp(e->d_name, best) > 0) salin_teks(best, sizeof(best), e->d_name);
            }
        }
        closedir(d);
    }
    if (!best[0]) {
        free(src);
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "tidak ada riwayat untuk berkas ini", "tidak ada yang dapat diurungkan");
        return;
    }
    char bpath[PATH_MAX * 2 + 64];
    snprintf(bpath, sizeof(bpath), "%s/%s", dir, best);
    size_t buk = 0;
    char *backup = baca_berkas_penuh(bpath, MAX_SUMBER, &buk);
    if (!backup) {
        free(src);
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "berkas riwayat tidak dapat dibaca", "periksa .flowform/riwayat");
        return;
    }
    struct stat st;
    int mode = (stat(path, &st) == 0) ? (int)(st.st_mode & 0777) : 0644;
    if (tulis_berkas_atomik(path, backup, buk, mode) != 0) {
        free(src); free(backup);
        kirim_json_galat(fd, 500, "Internal Server Error", "E_TULIS", "gagal memulihkan berkas dari riwayat", "periksa izin menulis");
        return;
    }
    char hash_rest[65];
    flowform_sha256_hex(backup, buk, hash_rest);
    sb_t out;
    sb_init(&out);
    sb_puts(&out, "{\"ok\":true,\"desain\":");
    sb_json_str(&out, desain);
    sb_puts(&out, ",\"hash_sebelum\":");
    sb_json_str(&out, hash_now);
    sb_puts(&out, ",\"hash_sesudah\":");
    sb_json_str(&out, hash_rest);
    sb_puts(&out, ",\"riwayat\":\".flowform/riwayat/");
    sb_puts(&out, best);
    sb_puts(&out, "\"}");
    kirim_respons(fd, 200, "OK", "application/json; charset=utf-8", NULL, out.buf, out.len);
    sb_free(&out);
    free(backup);
    free(src);
}

static void tangani_klien(int fd, const char *root_real, const char *ui_root_real) {
    char *req = (char *)malloc(MAX_HEADER + MAX_BODY + 2);
    if (!req) return;
    size_t got = 0;
    char *hdr_end = NULL;
    while (got < MAX_HEADER) {
        ssize_t r = recv(fd, req + got, MAX_HEADER - got, 0);
        if (r < 0) { if (errno == EINTR) continue; free(req); return; }
        if (r == 0) break;
        got += (size_t)r;
        req[got] = '\0';
        hdr_end = strstr(req, "\r\n\r\n");
        if (hdr_end) break;
    }
    if (!hdr_end) {
        kirim_json_galat(fd, 400, "Bad Request", "E_HTTP", "header HTTP tidak lengkap atau terlalu besar", "kirim permintaan HTTP/1.1 standar");
        free(req);
        return;
    }
    size_t header_len = (size_t)(hdr_end - req) + 4;
    size_t content_len = 0;
    int ada_cl = 0;
    /* parse baris permintaan */
    char method[16] = "", target[2048] = "";
    if (sscanf(req, "%15s %2047s", method, target) != 2) {
        kirim_json_galat(fd, 400, "Bad Request", "E_HTTP", "baris permintaan tidak valid", "gunakan GET/POST");
        free(req);
        return;
    }
    /* header content-length (case-insensitive) */
    {
        const char *h = req;
        while ((h = strstr(h, "\r\n")) != NULL && h < hdr_end) {
            h += 2;
            if (strncasecmp(h, "Content-Length:", 15) == 0) {
                content_len = (size_t)strtoul(h + 15, NULL, 10);
                ada_cl = 1;
                break;
            }
        }
    }
    if (content_len > MAX_BODY) {
        /* Buang sisa body (hingga 2 MiB) sebelum membalas agar klien tidak
         * menerima RST saat masih menulis; body raksasa langsung ditolak. */
        if (content_len <= 2 * 1024 * 1024) {
            size_t sudah = (got > header_len) ? (got - header_len) : 0;
            size_t sisa = (content_len > sudah) ? (content_len - sudah) : 0;
            char buang[8192];
            while (sisa > 0) {
                size_t mau = sisa < sizeof(buang) ? sisa : sizeof(buang);
                ssize_t r = recv(fd, buang, mau, 0);
                if (r <= 0) break;
                sisa -= (size_t)r;
            }
        }
        kirim_json_galat(fd, 413, "Payload Too Large", "E_BODY_BESAR", "body JSON melebihi 64 KiB", "kirim body lebih kecil");
        free(req);
        return;
    }
    /* baca sisa body */
    size_t body_got = (got > header_len) ? (got - header_len) : 0;
    if (body_got > content_len) body_got = content_len;
    while (body_got < content_len) {
        ssize_t r = recv(fd, req + header_len + body_got, content_len - body_got, 0);
        if (r < 0) { if (errno == EINTR) continue; break; }
        if (r == 0) break;
        body_got += (size_t)r;
    }
    req[header_len + body_got] = '\0';
    const char *body = req + header_len;
    (void)ada_cl;
    /* Keamanan server lokal (B1–B4): Host, Origin, Content-Type, token sesi. */
    {
        char h_host[256] = "", h_origin[512] = "", h_ct[128] = "", h_token[160] = "";
        int rh = ambil_header(req, hdr_end, "Host", h_host, sizeof(h_host));
        if (rh != 1 || !host_sah(h_host)) {
            kirim_json_galat(fd, 403, "Forbidden", "E_HOST", "Host tidak diizinkan (hanya 127.0.0.1/localhost dengan port server)", "buka lewat URL FLOWFORM_URL yang dicetak server");
            free(req);
            return;
        }
        int non_get = strcmp(method, "GET") != 0 && strcmp(method, "HEAD") != 0;
        if (non_get) {
            int ro = ambil_header(req, hdr_end, "Origin", h_origin, sizeof(h_origin));
            if (ro < 0 || (ro == 1 && !origin_sah(h_origin))) {
                kirim_json_galat(fd, 403, "Forbidden", "E_ORIGIN", "Origin tidak sama dengan origin server lokal", "kirim permintaan hanya dari origin server ini");
                free(req);
                return;
            }
            if (strcmp(method, "POST") == 0 || strcmp(method, "PUT") == 0) {
                int rc = ambil_header(req, hdr_end, "Content-Type", h_ct, sizeof(h_ct));
                if (rc != 1 || !content_type_json(h_ct)) {
                    kirim_json_galat(fd, 415, "Unsupported Media Type", "E_CONTENT_TYPE", "Content-Type wajib application/json", "kirim header Content-Type: application/json");
                    free(req);
                    return;
                }
            }
            int rt = ambil_header(req, hdr_end, "X-Flowform-Token", h_token, sizeof(h_token));
            if (rt != 1 || strcmp(h_token, g_token) != 0) {
                kirim_json_galat(fd, 403, "Forbidden", "E_TOKEN", "token sesi tidak ada atau salah", "muat ulang halaman dari server lokal ini");
                free(req);
                return;
            }
        }
    }

    /* pisahkan target path dan query */
    char pathraw[2048], query[2048] = "";
    {
        char *q = strchr(target, '?');
        if (q) {
            size_t pl = (size_t)(q - target);
            if (pl >= sizeof(pathraw)) pl = sizeof(pathraw) - 1;
            memcpy(pathraw, target, pl); pathraw[pl] = '\0';
            salin_teks(query, sizeof(query), q + 1);
        } else {
            salin_teks(pathraw, sizeof(pathraw), target);
        }
    }
    char pathdec[2048];
    if (url_decode(pathraw, strlen(pathraw), pathdec, sizeof(pathdec), 0) != 0) {
        kirim_json_galat(fd, 400, "Bad Request", "E_HTTP", "path URL tidak valid", "periksa encoding URL");
        free(req);
        return;
    }

    int is_get = strcmp(method, "GET") == 0;
    int is_post = strcmp(method, "POST") == 0;

    if (strcmp(pathdec, "/api/proyek") == 0 && is_get) {
        api_proyek(fd, root_real);
    } else if (strcmp(pathdec, "/api/param") == 0 && is_get) {
        api_param_get(fd, root_real, query);
    } else if (strcmp(pathdec, "/api/param") == 0 && is_post) {
        api_param_post(fd, root_real, body);
    } else if (strcmp(pathdec, "/api/bahan") == 0 && is_post) {
        api_bahan_post(fd, root_real, body);
    } else if (strcmp(pathdec, "/api/pantau") == 0 && is_get) {
        api_pantau(fd, root_real, query);
    } else if (strcmp(pathdec, "/api/modul") == 0 && is_get) {
        api_modul(fd, root_real);
    } else if (strcmp(pathdec, "/api/graf") == 0 && is_post) {
        api_graf_post(fd, root_real, body);
    } else if (strcmp(pathdec, "/api/bangun") == 0 && is_post) {
        api_cli_post(fd, root_real, body, "bangun");
    } else if (strcmp(pathdec, "/api/ukur") == 0 && is_post) {
        api_cli_post(fd, root_real, body, "ukur");
    } else if (strcmp(pathdec, "/api/ekspor") == 0 && is_post) {
        api_cli_post(fd, root_real, body, "ekspor");
    } else if (strcmp(pathdec, "/api/mesh") == 0 && is_get) {
        sajikan_berkas_hasil(fd, root_real, ".flowform/ui/last/mesh.stl", "model/stl", NULL);
    } else if (strcmp(pathdec, "/api/normal") == 0 && is_get) {
        sajikan_berkas_hasil(fd, root_real, ".flowform/ui/last/mesh.nrm", "application/octet-stream", NULL);
    } else if (strcmp(pathdec, "/api/unduh") == 0 && is_get) {
        char fmt[32];
        int q = query_get(query, "format", fmt, sizeof(fmt));
        const char *rel = NULL, *disp = NULL, *ct = "application/octet-stream";
        if (q <= 0 || strcmp(fmt, "stl") == 0) { rel = ".flowform/ui/ekspor/mesh.stl"; disp = "mesh.stl"; ct = "model/stl"; }
        else if (strcmp(fmt, "stl-ascii") == 0) { rel = ".flowform/ui/ekspor/mesh_ascii.stl"; disp = "mesh_ascii.stl"; }
        else if (strcmp(fmt, "obj") == 0) { rel = ".flowform/ui/ekspor/mesh.obj"; disp = "mesh.obj"; }
        else if (strcmp(fmt, "glb") == 0) { rel = ".flowform/ui/ekspor/mesh.glb"; disp = "mesh.glb"; }
        if (!rel) kirim_json_galat(fd, 400, "Bad Request", "E_FORMAT", "format unduhan tidak dikenal", "format: stl, stl-ascii, obj, glb");
        else sajikan_berkas_hasil(fd, root_real, rel, ct, disp);
    } else if (strcmp(pathdec, "/api/agen/status") == 0 && is_get) {
        api_agen_status(fd, root_real);
    } else if (strcmp(pathdec, "/api/agen/aktivitas") == 0 && is_get) {
        api_agen_aktivitas(fd, root_real);
    } else if (strcmp(pathdec, "/api/agen/pasang") == 0 && is_post) {
        api_agen_aksi(fd, root_real, body, "pasang");
    } else if (strcmp(pathdec, "/api/agen/hapus") == 0 && is_post) {
        api_agen_aksi(fd, root_real, body, "hapus");
    } else if (strcmp(pathdec, "/api/agen/urungkan") == 0 && is_post) {
        api_agen_urungkan(fd, root_real, body);
    } else if (strncmp(pathdec, "/api/", 5) == 0) {
        kirim_json_galat(fd, 404, "Not Found", "E_TIDAK_DITEMUKAN", "endpoint API tidak dikenal", "lihat README bagian API");
    } else if (is_get) {
        const char *rel = pathdec;
        while (*rel == '/') rel++;
        sajikan_berkas_ui(fd, ui_root_real, rel);
    } else {
        kirim_json_galat(fd, 405, "Method Not Allowed", "E_METODE", "metode tidak didukung untuk berkas statis", "gunakan GET");
    }
    free(req);
}

/* ---------- main ---------- */

static volatile sig_atomic_t berhenti = 0;
static void tangani_sinyal(int sig) { (void)sig; berhenti = 1; }

static void usage(void) {
    fprintf(stderr,
            "pemakaian: flowformd [--root DIR] [--web DIR] [--port N]\n"
            "  --root DIR  akar proyek Flowform (bawaan: induk direktori biner)\n"
            "  --web DIR   direktori web statis (bawaan: <root>/web); --ui = alias lama\n"
            "  --port N    port 127.0.0.1; 0 = port acak (bawaan 0)\n"
            "Mencetak satu baris FLOWFORM_URL=http://127.0.0.1:<port>/ ke stdout.\n");
}

int flowform_subperintah(int argc, char **argv);
void flowform_sha256_hex(const void *data, size_t n, char out[65]);

int main(int argc, char **argv) {
    if (argc >= 2 && (strcmp(argv[1], "mcp") == 0 || strcmp(argv[1], "agen") == 0 || strcmp(argv[1], "pratinjau") == 0)) {
        return flowform_subperintah(argc - 1, argv + 1);
    }
    const char *root_arg = NULL, *ui_arg = NULL;
    int port = 0;
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--root") == 0 && i + 1 < argc) root_arg = argv[++i];
        else if ((strcmp(argv[i], "--web") == 0 || strcmp(argv[i], "--ui") == 0) && i + 1 < argc) ui_arg = argv[++i];
        else if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) port = atoi(argv[++i]);
        else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) { usage(); return 0; }
        else { usage(); return 2; }
    }
    char root_cand[PATH_MAX];
    if (!root_arg) {
        char exe[PATH_MAX];
        ssize_t n = readlink("/proc/self/exe", exe, sizeof(exe) - 1);
        if (n > 0) {
            exe[n] = '\0';
            /* exe = <root>/build/flowformd */
            char *s1 = strrchr(exe, '/');
            if (s1) { *s1 = '\0'; char *s2 = strrchr(exe, '/'); if (s2) { *s2 = '\0'; salin_teks(root_cand, sizeof(root_cand), exe); } else salin_teks(root_cand, sizeof(root_cand), "."); }
            else snprintf(root_cand, sizeof(root_cand), ".");
        } else {
            if (!getcwd(root_cand, sizeof(root_cand))) strcpy(root_cand, ".");
        }
    } else {
        salin_teks(root_cand, sizeof(root_cand), root_arg);
    }
    char root_real[PATH_MAX];
    if (!realpath(root_cand, root_real)) { fprintf(stderr, "flowformd: root tidak ditemukan: %s\n", root_cand); return 1; }

    char *ui_cand = NULL;
    if (ui_arg) {
        if (ui_arg[0] == '/') {
            ui_cand = jalur_gabung_dua("", ui_arg);
        } else {
            char *tmp_ui = jalur_gabung_dua(root_real, "/");
            ui_cand = jalur_gabung_dua(tmp_ui, ui_arg);
            free(tmp_ui);
        }
    } else {
        ui_cand = jalur_gabung_dua(root_real, "/web");
    }
    char ui_root_real[PATH_MAX];
    if (!realpath(ui_cand, ui_root_real)) { fprintf(stderr, "flowformd: direktori UI tidak ditemukan: %s\n", ui_cand); free(ui_cand); return 1; }
    free(ui_cand);
    struct stat ust;
    if (stat(ui_root_real, &ust) != 0 || !S_ISDIR(ust.st_mode)) { fprintf(stderr, "flowformd: UI bukan direktori: %s\n", ui_root_real); return 1; }

    int srv = socket(AF_INET, SOCK_STREAM, 0);
    if (srv < 0) { perror("socket"); return 1; }
    int satu = 1;
    setsockopt(srv, SOL_SOCKET, SO_REUSEADDR, &satu, sizeof(satu));
    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons((uint16_t)(port < 0 || port > 65535 ? 0 : port));
    if (bind(srv, (struct sockaddr *)&addr, sizeof(addr)) != 0) { perror("bind"); close(srv); return 1; }
    if (listen(srv, 16) != 0) { perror("listen"); close(srv); return 1; }
    socklen_t alen = sizeof(addr);
    if (getsockname(srv, (struct sockaddr *)&addr, &alen) != 0) { perror("getsockname"); close(srv); return 1; }
    int actual_port = ntohs(addr.sin_port);
    g_server_port = actual_port;
    if (buat_token_acak(g_token) != 0) {
        fprintf(stderr, "flowformd: gagal membaca /dev/urandom untuk token sesi\n");
        close(srv);
        return 1;
    }

    {
        struct sigaction sa;
        memset(&sa, 0, sizeof(sa));
        sa.sa_handler = tangani_sinyal;
        sigemptyset(&sa.sa_mask);
        sa.sa_flags = 0; /* tanpa SA_RESTART agar accept() terputus saat sinyal */
        sigaction(SIGINT, &sa, NULL);
        sigaction(SIGTERM, &sa, NULL);
        signal(SIGPIPE, SIG_IGN);
    }

    printf("FLOWFORM_URL=http://127.0.0.1:%d/\n", actual_port);
    fflush(stdout);

    while (!berhenti) {
        struct sockaddr_in cli;
        socklen_t clen = sizeof(cli);
        int cfd = accept(srv, (struct sockaddr *)&cli, &clen);
        if (cfd < 0) {
            if (errno == EINTR) continue;
            break;
        }
        tangani_klien(cfd, root_real, ui_root_real);
        close(cfd);
    }
    close(srv);
    return 0;
}
