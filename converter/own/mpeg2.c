/* MPEG-1 and MPEG-2 video (DVD, television, XDCAM, IMX, HDV), for StageWall's own converter: written after the standards (ISO/IEC 11172-2 and 13818-2). Copyright (C) 2026 Clinton Due.
 * I, P and B pictures, whole or as two fields, all ways to move, colour at half (4:2:0) or full height (4:2:2)
 * shortcut: no 4:4:4 and no scalable streams: such a file is refused */
#include "own.h"
#include "own_wave.h"
#include "mpeg2_tables.h"

typedef struct { uint8_t *d[3]; int id; } Shot;
static struct {
    int w, h, mw, mh, st, ok, one, prog, tall, low; Shot shot[3], *past, *next, *cur; int have, held, out, bad, half; uint8_t *made; uint8_t qm[4][64]; /* one: MPEG-1. tall: colour at full height. half: the first field is there, the second not yet. qm: bright and colour, inside a picture and between pictures */
    int type, f[2][2], full[2], prec, shape, tff, plain, hidden, steps, vlc, alt, matrix; /* shape: 1 the upper field, 2 the lower, 3 the whole picture */
    int q, dc[3], pmv[2][2][2], from; /* from: how the macroblock before was built */
} E;
static uint16_t TA[2][65536], TM[2048], TK[2][64], TP[512], TF[2048], TD[2][1024]; static int built;
static void put(uint16_t *t, int bits, const uint16_t (*c)[3], int n) { for (int i = 0; i < n; i++) for (int k = 0; k < 1 << (bits - c[i][1]); k++) t[(c[i][0] << (bits - c[i][1])) + k] = i + 1; }
#define PUT(t, bits, c) put(t, bits, c, sizeof(c) / 6)
static void build(void) { if (built) return; built = 1; PUT(TA[0], 16, WA); PUT(TA[1], 16, WB); PUT(TM, 11, MBA); PUT(TK[0], 6, KP); PUT(TK[1], 6, KB); PUT(TP, 9, PAT); PUT(TF, 11, FAR); PUT(TD[0], 10, DCL); PUT(TD[1], 10, DCC); }
static inline int code(Bits *b, const uint16_t *t, int bits, const uint16_t (*c)[3]) { int i; fill(b); i = t[b->v >> (64 - bits)]; if (!i) { b->left = -1; return -1; } skip(b, c[i - 1][1]); return c[i - 1][2]; }

/* from waves to points: written, or added to what is there */
static void points(const int16_t *c, uint8_t *o, int st, int add)
{
    v4 L[8], R[8], x[2][8];
    for (int y = 0; y < 8; y++) { L[y] = LD16(c + y * 8) * S4(.125f); R[y] = LD16(c + y * 8 + 4) * S4(.125f); } wave(L); wave(R);
    for (int h = 0; h < 2; h++) { float z[8]; for (int i = 0; i < 4; i++) { x[h][i] = L[h * 4 + i]; x[h][i + 4] = R[h * 4 + i]; } turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]); wave(x[h]); turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]);
        for (int i = 0; i < 4; i++) { uint8_t *q = o + (h * 4 + i) * st; CPY(z, &x[h][i], 16); CPY(z + 4, &x[h][i + 4], 16); for (int k = 0; k < 8; k++) { const int v = (int)(z[k] + 4096.5f) - 4096 + (add ? q[k] : 0); q[k] = v < 0 ? 0 : v > 255 ? 255 : v; } } }
}
/* the numbers of a block */
static int numbers(Bits *b, int16_t *o, int intra, int c, const uint8_t *m)
{
    const int alt = intra && E.vlc; const uint16_t (*C)[3] = alt ? WB : WA; const uint8_t *scan = SCAN[E.alt]; int i = 0, sum = 0; ZERO(o, 128);
    if (intra) { int n = code(b, TD[c > 0], 10, c ? DCC : DCL), d; if (n < 0) return -1; d = get(b, n); if (n && !(d >> (n - 1))) d -= (1 << n) - 1; E.dc[c] += d; o[0] = sum = E.dc[c] * (E.one ? 8 : 8 >> E.prec); i = 1; }
    for (;;) {
        int run, l, k; fill(b); if (!i && b->v >> 63) { run = 0; l = 1; skip(b, 1); if (get(b, 1)) l = -1; }
        else { k = code(b, TA[alt], 16, C); if (k < 0) return -1; if (k == 4095) break; if (k == 4094) { run = get(b, 6); if (E.one) { l = (int8_t)get(b, 8); if (!l) l = get(b, 8); else if (l == -128) l = (int)get(b, 8) - 256; } else l = (int)(get(b, 12) << 20) >> 20; } else { run = k >> 6; l = k & 63; if (get(b, 1)) l = -l; } }
        i += run; if (i > 63 || b->left < 0) return -1; k = scan[i++];
        if (E.one) { l = intra ? 2 * l * E.q * m[k] / 16 : (2 * l + (l < 0 ? -1 : 1)) * E.q * m[k] / 16; if (!(l & 1)) l += l < 0 ? 1 : l > 0 ? -1 : 0; } else l = intra ? 2 * l * E.q * m[k] / 32 : (2 * l + (l < 0 ? -1 : 1)) * E.q * m[k] / 32;
        l = l < -2048 ? -2048 : l > 2047 ? 2047 : l; o[k] = l; sum += l;
    }
    if (!E.one && !(sum & 1)) o[63] ^= 1; return 0;
}

/* a piece of a picture to build on, half and half with what is there when avg. field: only the lines of this field (−1: all). x, y, mv in the points of that field */
static void build_on(const Shot *s, int field, int x, int y, int bh, const int *v, int avg, int into) /* 16 wide. into: the field that is built (−1: all lines) */
{
    for (int c = 0; c < 3; c++) {
        const int st = E.st >> (c > 0), low = c && !E.tall, f = field >= 0, W = E.mw * (c ? 8 : 16), H = (E.mh * 16 >> low) >> f, n = c ? 8 : 16, m = bh >> low, mx = c ? v[0] / 2 : v[0], my = low ? v[1] / 2 : v[1], fx = mx & 1, fy = my & 1, ps = st << f, os = st << (into >= 0); int px = (c ? x >> 1 : x) + (mx >> 1), py = (y >> low) + (my >> 1);
        const uint8_t *p = s->d[c] + (f ? field * st : 0); uint8_t *o = E.cur->d[c] + (into >= 0 ? into * st : 0) + (y >> low) * os + (c ? x >> 1 : x), t[17 * 32]; int ts = ps;
        if (px < 0 || py < 0 || px + n + fx > W || py + m + fy > H) { for (int j = 0; j < m + fy; j++) { const int l = py + j; const uint8_t *q = p + (l < 0 ? 0 : l >= H ? H - 1 : l) * ps; for (int i = 0; i < n + fx; i++) { const int k = px + i; t[j * 32 + i] = q[k < 0 ? 0 : k >= W ? W - 1 : k]; } } p = t; ts = 32; } else p += py * ps + px;
        for (int j = 0; j < m; j++, p += ts, o += os) for (int i = 0; i < n; i++) { const int a = !fx && !fy ? p[i] : fx && fy ? (p[i] + p[i + 1] + p[i + ts] + p[i + ts + 1] + 2) >> 2 : (p[i] + p[i + (fx ? 1 : ts)] + 1) >> 1; o[i] = avg ? (o[i] + a + 1) >> 1 : a; }
    }
}
static int far(Bits *b, int guess, int f) /* one part of a vector */
{
    const int r = f - 1, k = code(b, TF, 11, FAR), lim = 16 << r; int d; if (k < 0) return 0; if (!k) return guess; { const int neg = get(b, 1); d = r ? ((k - 1) << r) + (int)get(b, r) + 1 : k; if (neg) d = -d; } d += guess; if (d < -lim) d += 2 * lim; else if (d >= lim) d -= 2 * lim; return d;
}
static int small(Bits *b) { return get(b, 1) ? get(b, 1) ? -1 : 1 : 0; }
static const Shot *source(int s, int field) /* which picture a field is taken from: the second field of a P builds on the first one of its own picture */
{
    return s ? E.next : !E.past || (E.type == 2 && E.shape != 3 && E.half && field != E.shape - 1) ? E.cur : E.past;
}
static void vectors(Bits *b, int x, int y, int s, int kind, int avg)
{
    int (*P)[2][2] = E.pmv; const int whole = E.shape == 3, own = E.shape - 1;
    if (whole && kind == 2) { int v[2]; for (int t = 0; t < 2; t++) v[t] = P[0][s][t] = P[1][s][t] = far(b, P[0][s][t], E.f[s][t]); if (E.full[s]) { v[0] *= 2; v[1] *= 2; } build_on(source(s, 0), -1, x, y, 16, v, avg, -1); return; }
    if (kind == 3) { /* dual prime: one vector for both fields, and a small difference */
        int v[2], d[2], u[2]; v[0] = far(b, P[0][s][0], E.f[s][0]); d[0] = small(b); v[1] = far(b, whole ? P[0][s][1] >> 1 : P[0][s][1], E.f[s][1]); d[1] = small(b); P[0][s][0] = P[1][s][0] = v[0]; P[0][s][1] = P[1][s][1] = whole ? v[1] * 2 : v[1];
        if (whole) for (int f = 0; f < 2; f++) { const int m = (f ? E.tff : !E.tff) ? 3 : 1; build_on(E.past, f, x, y >> 1, 8, v, 0, f); u[0] = ((v[0] * m + (v[0] > 0)) >> 1) + d[0]; u[1] = ((v[1] * m + (v[1] > 0)) >> 1) + d[1] + (f ? 1 : -1); build_on(E.past, !f, x, y >> 1, 8, u, 1, f); }
        else { build_on(source(0, own), own, x, y, 16, v, 0, own); u[0] = ((v[0] + (v[0] > 0)) >> 1) + d[0]; u[1] = ((v[1] + (v[1] > 0)) >> 1) + d[1] + (own ? 1 : -1); build_on(source(0, !own), !own, x, y, 16, u, 1, own); } return; }
    if (whole) { for (int r = 0; r < 2; r++) { const int f = get(b, 1); int v[2]; v[0] = P[r][s][0] = far(b, P[r][s][0], E.f[s][0]); v[1] = far(b, P[r][s][1] >> 1, E.f[s][1]); P[r][s][1] = v[1] * 2; build_on(source(s, f), f, x, y >> 1, 8, v, avg, r); } return; }
    if (kind == 1) { const int f = get(b, 1); int v[2]; for (int t = 0; t < 2; t++) v[t] = P[0][s][t] = P[1][s][t] = far(b, P[0][s][t], E.f[s][t]); build_on(source(s, f), f, x, y, 16, v, avg, own); return; }
    for (int r = 0; r < 2; r++) { const int f = get(b, 1); int v[2]; for (int t = 0; t < 2; t++) v[t] = P[r][s][t] = far(b, P[r][s][t], E.f[s][t]); build_on(source(s, f), f, x, y + r * 8, 8, v, avg, own); } /* two halves */
}
static void again(int x, int y) /* a macroblock that only moves like the one before (B), or not at all (P) */
{
    static const int z[2] = { 0, 0 }; const int own = E.shape == 3 ? -1 : E.shape - 1; if (E.type != 3) { ZERO(E.pmv, sizeof(E.pmv)); build_on(source(0, own), own, x, y, 16, z, 0, own); return; }
    int avg = 0; for (int s = 0; s < 2; s++) if (E.from >> s & 1) { int v[2] = { E.pmv[0][s][0], E.pmv[0][s][1] }; if (E.full[s]) { v[0] *= 2; v[1] *= 2; } build_on(s ? E.next : E.past, own, x, y, 16, v, avg, own); avg = 1; }
}
#define NEXT_ROW { if (!E.one || ++row >= rows) return -1; x -= E.mw; } /* (in MPEG-1 a slice goes on in the next line) */
static int slice(Bits *b, int row)
{
    const int whole = E.shape == 3, rows = whole ? E.mh : E.mh >> 1; int x = -1, first = 1; if (!E.one && E.mh * 16 > 2800) row += get(b, 3) << 7; if (row >= rows) return -1;
    E.q = get(b, 5); E.q = E.one ? E.q : E.steps ? STEPS[E.q] : E.q * 2; if (!E.q) return -1; while (get(b, 1)) { get(b, 8); if (b->left < 0) return -1; } for (int i = 0; i < 3; i++) E.dc[i] = 128 << E.prec; ZERO(E.pmv, sizeof(E.pmv)); E.from = 0;
    for (;;) {
        int n = 0, k, t, kind = 2, inter = 0, pat = 0; for (;;) { k = code(b, TM, 11, MBA); if (k < 0) return -1; if (k == 34) n += 33; else if (k < 34) { n += k; break; } }
        if (first) { x += n; first = 0; } else { if (n > 1) { for (int i = 0; i < 3; i++) E.dc[i] = 128 << E.prec; if (E.type == 1) return -1; } while (--n > 0) { if (++x >= E.mw) NEXT_ROW; again(x * 16, row * 16); } x++; } while (x >= E.mw) NEXT_ROW;
        if (E.type == 1) t = get(b, 1) ? 16 : get(b, 1) ? 17 : -1; else t = code(b, TK[E.type - 2], 6, E.type == 2 ? KP : KB); if (t < 0) return -1;
        if (t & 6) { kind = whole && (E.one || E.plain) ? 2 : (int)get(b, 2); if (!kind) return -1; } else if (!whole) kind = 1; if (whole && !E.one && !E.plain && t & 24) inter = get(b, 1); if (t & 1) { E.q = get(b, 5); E.q = E.one ? E.q : E.steps ? STEPS[E.q] : E.q * 2; if (!E.q) return -1; }
        if (t & 16) { if (E.hidden) { /* a vector in case of damage */ const int s = 0; if (!whole) get(b, 1); for (int i = 0; i < 2; i++) E.pmv[0][s][i] = E.pmv[1][s][i] = far(b, E.pmv[0][s][i], E.f[s][i]); skip(b, 1); } else ZERO(E.pmv, sizeof(E.pmv)); E.from = 0; }
        else { for (int i = 0; i < 3; i++) E.dc[i] = 128 << E.prec; if (t & 6) { if (t & 2) vectors(b, x * 16, row * 16, 0, kind, 0); if (t & 4) vectors(b, x * 16, row * 16, 1, kind, t >> 1 & 1); E.from = t >> 1 & 3; } else { if (E.type != 2) return -1; again(x * 16, row * 16); } }
        if (b->left < 0) return -1; if (t & 8) { pat = code(b, TP, 9, PAT); if (pat < 0) return -1; if (E.tall) pat = pat << 2 | get(b, 2); } else if (t & 16) pat = E.tall ? 255 : 63;
        for (int i = 0, all = E.tall ? 8 : 6; i < all; i++) if (pat >> (all - 1 - i) & 1) {
            int16_t o[64] __attribute__((aligned(16))); const int c = i < 4 ? 0 : 1 + (i & 1), intra = t & 16; int st = E.st >> (c > 0), w; uint8_t *d = E.cur->d[c]; if (numbers(b, o, intra, c, E.qm[(intra ? 0 : 1) + (c && E.tall ? 2 : 0)]) < 0) return -1;
            { const int bh = c && !E.tall ? 8 : 16, lower = c ? i > 5 : i > 1; int l = st; if (!whole) { d += (E.shape - 1) * st; l = st * 2; } d += row * bh * l + x * (c ? 8 : 16) + (c ? 0 : (i & 1) * 8); if (inter && bh == 16) { d += lower * st; w = st * 2; } else { d += lower * 8 * l; w = l; } } points(o, d, w, !intra);
        }
        if (b->left < 0) return -1; fill(b); if (!(b->v >> 41)) return 0; /* 23 zeros: the end of the slice */
        if (b->left < 1) return 0;
    }
}

static int sequence(Bits *b)
{
    static const uint8_t flat = 16; int w = get(b, 12), h = get(b, 12); get(b, 8); get(b, 18); skip(b, 1); get(b, 10); skip(b, 1); if ((w + 15) >> 4 != E.mw || (h + 15) >> 4 > E.mh) return E.ok = 0; E.one = 1; E.prog = 1; E.tall = 0; E.low = 0;
    for (int k = 0; k < 2; k++) { if (get(b, 1)) for (int i = 0; i < 64; i++) E.qm[k][SCAN[0][i]] = get(b, 8); else for (int i = 0; i < 64; i++) E.qm[k][i] = k ? flat : QI[i]; CPY(E.qm[k + 2], E.qm[k], 64); } return E.ok = b->left >= 0;
}
static void more(Bits *b) /* extensions */
{
    const int k = get(b, 4); if (k == 1) { E.one = 0; get(b, 8); E.prog = get(b, 1); { const int c = get(b, 2); if (c != 1 && c != 2) { E.ok = 0; return; } E.tall = c == 2; } if (get(b, 4)) E.ok = 0; get(b, 12); skip(b, 1); get(b, 8); E.low = get(b, 1); }
    else if (k == 2) { get(b, 3); if (get(b, 1)) { get(b, 16); E.matrix = get(b, 8); } }
    else if (k == 3) { static const uint8_t to[4] = { 0, 1, 2, 3 }; for (int i = 0; i < 4; i++) if (get(b, 1)) for (int j = 0; j < 64; j++) { const int v = get(b, 8); E.qm[to[i]][SCAN[0][j]] = v; if (i < 2) E.qm[i + 2][SCAN[0][j]] = v; } }
    else if (k == 8) { for (int i = 0; i < 4; i++) { const int v = get(b, 4); E.f[i >> 1][i & 1] = v > 9 || !v ? 1 : v; } E.prec = get(b, 2); E.shape = get(b, 2); if (!E.shape) E.shape = 3; E.tff = get(b, 1); E.plain = get(b, 1); E.hidden = get(b, 1); E.steps = get(b, 1); E.vlc = get(b, 1); E.alt = get(b, 1); }
    else if (k == 5 || k == 9 || k == 10) E.ok = 0; /* scalable */
}
int mpeg2(const uint8_t *s, size_t n, int id);
int mpeg2_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t))
{
    const int mw = (w + 15) >> 4, mh = (h + 31) >> 5 << 1; const size_t y = (size_t)mw * mh * 256; uint8_t *p; ZERO(&E, sizeof(E)); build(); if (w < 1 || h < 1 || w > 8190 || h > 8190) return -1; E.w = w; E.h = h; E.mw = mw; E.mh = mh; E.st = mw * 16;
    p = keep(3 * y * 2 + (size_t)(w + 1) * h * 2 + 256); for (int k = 0; k < 3; k++) { E.shot[k].d[0] = p; E.shot[k].d[1] = p + y; E.shot[k].d[2] = p + y + y / 2; __builtin_memset(p, 16, y); __builtin_memset(p + y, 128, y); p += 2 * y; } E.made = p; E.matrix = 0; if (n) mpeg2(head, n, -1); return 0;
}
static int show(const Shot *s) { uint8_t *o = E.made; for (int c = 0; c < 3; c++) { const int w = c ? (E.w + 1) >> 1 : E.w, h = c && !E.tall ? (E.h + 1) >> 1 : E.h, st = E.st >> (c > 0); for (int y = 0; y < h; y++, o += w) CPY(o, s->d[c] + y * st, w); } E.out = s->id; return 1; }
uint8_t *mpeg2_made(int *id, int *bad, int *tall) { *id = E.out; *bad = E.bad; *tall = E.tall; return E.made; }
int mpeg2_last(void) { if (!E.held) return 0; E.held = 0; return show(E.next); }
/* one picture of the file (or two fields, together or one after the other). 1: there is a picture to show, 0: not yet, −1: this can't be read */
int mpeg2(const uint8_t *s, size_t n, int id)
{
    size_t p = 0, e; int r = -1, live = 0, start = 0; E.bad = 0;
    for (;;) {
        Bits b; int c; while (p + 4 <= n && !(s[p] == 0 && s[p + 1] == 0 && s[p + 2] == 1)) p++; if (p + 4 > n) break; c = s[p + 3]; p += 4; for (e = p; e + 3 <= n && !(s[e] == 0 && s[e + 1] == 0 && s[e + 2] == 1); e++) {} if (e + 3 > n) e = n; bits(&b, s + p, (int)(e - p)); p = e;
        if (c == 0xB3) sequence(&b); else if (c == 0xB5) more(&b);
        else if (c == 0 && id >= 0) { if (!E.ok) return -1; if (live && E.shape != 3) E.half = !E.half; get(&b, 10); E.type = get(&b, 3); get(&b, 16); live = 0; if (E.type < 1 || E.type > 3) { E.bad++; E.type = 1; start = 0; continue; } E.full[0] = E.full[1] = 0; E.shape = 3; E.prec = 0; E.plain = E.one; E.hidden = E.steps = E.vlc = E.alt = 0; for (int i = 0; i < E.type - 1; i++) { E.full[i] = get(&b, 1); E.f[i][0] = E.f[i][1] = get(&b, 3); if (E.one && !E.f[i][0]) { E.bad++; E.f[i][0] = E.f[i][1] = 1; } if (!E.one) E.full[i] = 0; } start = 1; }
        else if (c > 0 && c < 0xB0 && id >= 0) {
            if (start) { /* the first slice of a picture or a field */
                start = 0; if (!E.ok) return -1; if (E.shape == 3) E.half = 0;
                if (!E.half) { if (E.type > 1 && !E.have) return -1; if (E.type == 3 && E.have < 2) { if (r < 0) r = 0; continue; }
                    if (E.type == 3) { for (int k = 0; k < 3; k++) if (&E.shot[k] != E.past && &E.shot[k] != E.next) E.cur = &E.shot[k]; } else { if (r < 1) r = 0; if (E.held) { r = show(E.next); E.held = 0; } E.past = E.next; E.cur = &E.shot[E.past == E.shot]; if (E.past) for (int k = 0; k < 3; k++) CPY(E.cur->d[k], E.past->d[k], (size_t)E.mh * 16 * (E.st >> (k > 0)) >> (k && !E.tall)); } E.cur->id = id; }
                live = 1; }
            if (live) { if (slice(&b, c - 1) < 0) E.bad++; }
        }
    }
    if (id < 0) return 0; if (!live) return r < 0 ? (E.have ? 0 : -1) : r;
    if (E.shape != 3) { E.half = !E.half; if (E.half) return r < 0 ? 0 : r; }
    if (E.bad < 3) E.bad = E.bad > 0; if (E.type == 3) return show(E.cur); E.next = E.cur; if (E.have < 2) E.have++; if (E.low) return show(E.cur); E.held = 1; return r < 0 ? 0 : r;
}
