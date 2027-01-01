/* MPEG-4 Part 2 (DivX, Xvid, and MP4 files of old cameras), for StageWall's own converter: written after the standard (ISO/IEC 14496-2). Copyright (C) 2026 Clinton Due.
 * Simple and Advanced Simple: I, P, B and S pictures, four vectors, quarter points, global motion, interlaced, both ways to quantise, video packets
 * shortcut: no data partitioning, no shapes: such a file is refused and goes the old way, when someone has one */
#include "own.h"
#include "own_wave.h"
#include "mpeg4_tables.h"

typedef struct { int16_t x, y; } Mv;
typedef struct { uint8_t *d[3]; int id; } Shot;
typedef struct { Mv v[4]; Mv f[2]; uint8_t four, field, sel, skip, intra; } Move; /* how a macroblock of the last P picture moved, for the B pictures in front of it */
static struct {
    int w, h, mw, mh, st, ok; Shot shot[3], *past, *next, *cur; int have; /* how many of past and next there are */
    int res, tbits, lace, sprite, points, acc, mpegq, qpel, resync, ver, low; uint8_t qm[2][64];
    int type, round, thr, tff, alt, q, ff, fb; int64_t base, lastbase, time, lasttime; int pp, pb, ppf, pbf, tick; /* pp, pb: how long from P to P, from P to B */
    int off[2][2], del[2][2], sh[2]; int bright; /* global motion */
    Move *mv; int16_t (*dc)[6]; int16_t (*ac)[16]; uint8_t *aq; int *pack; int packet; /* for prediction: DC, first line and column of a block, its quantiser, which video packet */
    uint8_t *made; int bad, out, held, two;
} M;
static uint16_t TC[2][4096], MB_I[512], MB_P[512], PY[64], VEC[4096], DCS[2][4096]; static uint8_t LMAX[2][2][64], RMAX[2][2][64]; static int built;
static void put(uint16_t *t, int bits, int code, int len, int v) { for (int i = 0; i < 1 << (bits - len); i++) t[(code << (bits - len)) + i] = len << 12 | v; }
static void build(void)
{
    if (built) return; built = 1;
    for (int k = 0; k < 2; k++) { int i = 0; for (int last = 0; last < 2; last++) for (int run = 0; run < 64; run++) { const int n = last ? run < 41 ? TCLAST[k][run] : 0 : run < 27 ? TCRUN[k][run] : 0; LMAX[k][last][run] = n; for (int l = 1; l <= n; l++, i++) { put(TC[k], 12, TCODE[k][i][0], TCODE[k][i][1], (last << 11 | run << 5 | l)); if (run > RMAX[k][last][l]) RMAX[k][last][l] = run; } } put(TC[k], 12, 3, 7, 0xFFF); }
    for (int i = 0; i < 9; i++) put(MB_I, 9, MCI[i][0], MCI[i][1], MCI[i][2]); for (int i = 0; i < 21; i++) put(MB_P, 9, MCP[i][0], MCP[i][1], MCP[i][2]); for (int i = 0; i < 16; i++) put(PY, 6, CBPY[i][0], CBPY[i][1], i); for (int i = 0; i < 33; i++) put(VEC, 12, MVD[i][0], MVD[i][1], i); for (int k = 0; k < 2; k++) for (int i = 0; i < 13; i++) put(DCS[k], 12, DCB[k][i][0], DCB[k][i][1], i);
}
static inline int code(Bits *b, const uint16_t *t, int bits) { int c; fill(b); c = t[b->v >> (64 - bits)]; if (!c) { b->left = -1; return -1; } skip(b, c >> 12); return c & 4095; }
static inline uint32_t peek(Bits *b, int k) { fill(b); return b->v >> (64 - k); }

/* from waves to points: a block written, or added to what is there */
static void points(const int16_t *c, uint8_t *o, int st, int add)
{
    v4 L[8], R[8], x[2][8];
    for (int y = 0; y < 8; y++) { L[y] = LD16(c + y * 8) * S4(.125f); R[y] = LD16(c + y * 8 + 4) * S4(.125f); } wave(L); wave(R);
    for (int h = 0; h < 2; h++) { float z[8]; for (int i = 0; i < 4; i++) { x[h][i] = L[h * 4 + i]; x[h][i + 4] = R[h * 4 + i]; } turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]); wave(x[h]); turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]);
        for (int i = 0; i < 4; i++) { uint8_t *q = o + (h * 4 + i) * st; CPY(z, &x[h][i], 16); CPY(z + 4, &x[h][i + 4], 16); for (int k = 0; k < 8; k++) { const int v = (int)(z[k] + 4096.5f) - 4096 + (add ? q[k] : 0); q[k] = v < 0 ? 0 : v > 255 ? 255 : v; } } }
}

/* a piece of a picture to build on. What lies outside of it is its edge; bw, bh points from x, y */
static int field = -1; /* 0, 1: only the lines of this field. Outside, both have the edge of the whole picture */
static const uint8_t *from(const uint8_t *p, int st, int W, int H, int x, int y, int bw, int bh, uint8_t *t, int *ts)
{
    const int f = field >= 0; if (x >= 0 && y >= 0 && x + bw <= W && (y + bh) << f <= H) { *ts = st << f; return p + (f ? y * 2 + field : y) * st + x; }
    for (int j = 0; j < bh; j++) { int v = f ? (y + j) * 2 + field : y + j; v = v < 0 ? 0 : v >= H ? H - 1 : v; const uint8_t *l = p + v * st; for (int i = 0; i < bw; i++) t[j * 32 + i] = l[x + i < 0 ? 0 : x + i >= W ? W - 1 : x + i]; } *ts = 32; return t;
}
/* avg: mixed half and half with what is there (B pictures) */
static inline void lay(uint8_t *o, int v, int avg) { *o = avg ? (*o + v + 1) >> 1 : v; }
static void half(const uint8_t *p, int st, int W, int H, int x, int y, int mx, int my, int bw, int bh, uint8_t *o, int os, int r, int avg)
{
    uint8_t t[32 * 20]; int s; const int fx = mx & 1, fy = my & 1; p = from(p, st, W, H, x + (mx >> 1), y + (my >> 1), bw + fx, bh + fy, t, &s);
    for (int j = 0; j < bh; j++, p += s, o += os) for (int i = 0; i < bw; i++) lay(o + i, !fx && !fy ? p[i] : fx && fy ? (p[i] + p[i + 1] + p[i + s] + p[i + s + 1] + 2 - r) >> 2 : (p[i] + p[i + (fx ? 1 : s)] + 1 - r) >> 1, avg);
}
/* quarter points: eight points decide about the one in the middle; at the edge of the block they are mirrored */
static void eight(const uint8_t *p, int ps, int d, uint8_t *o, int os, int n, int lines, int e, int r) /* d: from point to point along the filter, ps and os: from line to line across it */
{
    for (int j = 0; j < lines; j++, p += ps, o += os) for (int i = 0; i < n; i++) {
#define AT(k) p[((k) < 0 ? -1 - (k) : (k) > n ? 2 * n + 1 - (k) : (k)) * d]
        const int v = (20 * (AT(i) + AT(i + 1)) - 6 * (AT(i - 1) + AT(i + 2)) + 3 * (AT(i - 2) + AT(i + 3)) - (AT(i - 3) + AT(i + 4)) + 16 - r) >> 5; o[i * e] = v < 0 ? 0 : v > 255 ? 255 : v; }
}
static void quarter(const uint8_t *p, int st, int W, int H, int x, int y, int mx, int my, int n, int bh, uint8_t *o, int os, int r, int avg)
{
    uint8_t t[32 * 20], a[17 * 17], b[17 * 17]; int s; const int fx = mx & 3, fy = my & 3; p = from(p, st, W, H, x + (mx >> 2), y + (my >> 2), n + 1, bh + 1, t, &s);
    if (fx) { eight(p, s, 1, a, 17, n, bh + 1, 1, r); if (fx & 1) for (int j = 0; j <= bh; j++) for (int i = 0; i < n; i++) a[j * 17 + i] = (a[j * 17 + i] + p[j * s + i + (fx >> 1)] + 1 - r) >> 1; } else for (int j = 0; j <= bh; j++) CPY(a + j * 17, p + j * s, n);
    if (fy) { eight(a, 1, 17, b, 1, bh, n, 17, r); if (fy & 1) for (int j = 0; j < bh; j++) for (int i = 0; i < n; i++) b[j * 17 + i] = (b[j * 17 + i] + a[(j + (fy >> 1)) * 17 + i] + 1 - r) >> 1; }
    for (int j = 0; j < bh; j++, o += os) for (int i = 0; i < n; i++) lay(o + i, (fy ? b : a)[j * 17 + i], avg);
}
static inline int chroma(int v) { return (v >> 1) | (v & 1); }
static inline int four(int s) { static const uint8_t R[16] = { 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2 }; const int a = s < 0 ? -s : s, v = R[a & 15] + (a >> 3 & ~1); return s < 0 ? -v : v; }
/* builds a macroblock on one other picture */
static void copy(const Shot *s, int x, int y, const Mv *v, int kind, const int *sel, int avg) /* kind: 0 one vector, 1 four, 2 one for each field */
{
    const int st = M.st, W = M.mw * 16, H = M.mh * 16, r = M.type == 2 ? 0 : M.round, cs = st >> 1, cw = W >> 1, ch = H >> 1; uint8_t *Y = M.cur->d[0] + y * 16 * st + x * 16, *U = M.cur->d[1] + y * 8 * cs + x * 8, *V = M.cur->d[2] + y * 8 * cs + x * 8; int cx, cy;
    if (kind == 2) { for (int f = 0; f < 2; f++) { field = sel[f]; if (M.qpel) for (int k = 0; k < 16; k += 8) quarter(s->d[0], st, W, H, x * 16 + k, y * 8, v[f].x, v[f].y, 8, 8, Y + f * st + k, st * 2, r, avg); else half(s->d[0], st, W, H, x * 16, y * 8, v[f].x, v[f].y, 16, 8, Y + f * st, st * 2, r, avg);
            cx = M.qpel ? chroma(v[f].x / 2) : chroma(v[f].x); cy = M.qpel ? chroma(v[f].y >> 1) : chroma(v[f].y); half(s->d[1], cs, cw, ch, x * 8, y * 4, cx, cy, 8, 4, U + f * cs, cs * 2, r, avg); half(s->d[2], cs, cw, ch, x * 8, y * 4, cx, cy, 8, 4, V + f * cs, cs * 2, r, avg); } field = -1; return; }
    if (kind) { cx = cy = 0; for (int k = 0; k < 4; k++) { const int X = x * 16 + (k & 1) * 8, y1 = y * 16 + (k >> 1) * 8; if (M.qpel) quarter(s->d[0], st, W, H, X, y1, v[k].x, v[k].y, 8, 8, Y + (k >> 1) * 8 * st + (k & 1) * 8, st, r, avg); else half(s->d[0], st, W, H, X, y1, v[k].x, v[k].y, 8, 8, Y + (k >> 1) * 8 * st + (k & 1) * 8, st, r, avg); cx += M.qpel ? v[k].x / 2 : v[k].x; cy += M.qpel ? v[k].y / 2 : v[k].y; } cx = four(cx); cy = four(cy); }
    else { if (M.qpel) quarter(s->d[0], st, W, H, x * 16, y * 16, v->x, v->y, 16, 16, Y, st, r, avg); else half(s->d[0], st, W, H, x * 16, y * 16, v->x, v->y, 16, 16, Y, st, r, avg); cx = M.qpel ? chroma(v->x / 2) : chroma(v->x); cy = M.qpel ? chroma(v->y / 2) : chroma(v->y); }
    half(s->d[1], cs, cw, ch, x * 8, y * 8, cx, cy, 8, 8, U, cs, r, avg); half(s->d[2], cs, cw, ch, x * 8, y * 8, cx, cy, 8, 8, V, cs, r, avg);
}
/* global motion: each point has its own place in the picture before */
static void warp(const Shot *s, int x, int y)
{
    const int a = M.acc + 1, one = 1 << a, r = (1 << (2 * a - 1)) - M.round;
    for (int c = 0; c < 3; c++) { const int k = c > 0, n = k ? 8 : 16, st = M.st >> k, W = M.mw * 16 >> k, H = M.mh * 16 >> k, m = k ? 4 : 1; uint8_t *o = M.cur->d[c] + y * n * st + x * n; const uint8_t *p = s->d[c];
        for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
            const int64_t X = x * n + i, Y = y * n + j; int u = (int)((M.off[k][0] + m * (M.del[0][0] * X + M.del[0][1] * Y)) >> M.sh[k]), v = (int)((M.off[k][1] + m * (M.del[1][0] * X + M.del[1][1] * Y)) >> M.sh[k]), fx = u & (one - 1), fy = v & (one - 1), x0 = u >> a, y0 = v >> a, x1, y1;
            x1 = x0 + 1; y1 = y0 + 1; x0 = x0 < 0 ? 0 : x0 >= W ? W - 1 : x0; x1 = x1 < 0 ? 0 : x1 >= W ? W - 1 : x1; y0 = y0 < 0 ? 0 : y0 >= H ? H - 1 : y0; y1 = y1 < 0 ? 0 : y1 >= H ? H - 1 : y1;
            o[j * st + i] = ((one - fy) * ((one - fx) * p[y0 * st + x0] + fx * p[y0 * st + x1]) + fy * ((one - fx) * p[y1 * st + x0] + fx * p[y1 * st + x1]) + r) >> (2 * a); } }
}
static int rshift(int64_t v, int b) { return b < 1 ? (int)(v * (1 << -b)) : (int)((v > 0 ? v + (1 << b >> 1) : v + (1 << b >> 1) - 1) >> b); }
static Mv mean(int x, int y) /* the vector that such a macroblock counts as */
{
    Mv o; int z[2]; const int len = 1 << (M.ff + 4); for (int n = 0; n < 2; n++) { int64_t sum = 0;
        if (M.points < 2) { sum = M.points ? rshift(M.off[0][n], M.acc - M.qpel) : 0; } else { for (int j = 0; j < 16; j++) for (int i = 0; i < 16; i++) { const int64_t X = x * 16 + i, Y = y * 16 + j; sum += ((M.off[0][n] + M.del[n][0] * X + M.del[n][1] * Y) >> M.sh[0]) - ((n ? Y : X) << (M.acc + 1)); } sum = rshift(sum, M.acc + 8 - M.qpel); }
        z[n] = sum < -len ? -len : sum >= len ? len - 1 : (int)sum; } o.x = z[0]; o.y = z[1]; return o;
}
static int64_t rdiv(int64_t a, int64_t b) { return (a >= 0 ? a + (b >> 1) : a - (b >> 1)) / b; }
static void trajectory(Bits *b)
{
    int d[4][2] = { { 0 } }, W = M.w, H = M.h, a = 2 << M.acc, rho = 3 - M.acc, r = 16 / a, al = 0, be = 0; int64_t s[3][2], v[2][2];
    for (int i = 0; i < M.points; i++) for (int k = 0; k < 2; k++) { int n = 0; const uint32_t p = peek(b, 14); if (p >> 12 == 0) skip(b, 2); else if ((p >> 11) < 7) { n = (p >> 11) - 1; skip(b, 3); } else { n = 6; skip(b, 4); if ((p >> 10) == 15) { int q = 9; while (n < 14 && p >> q & 1) { n++; q--; skip(b, 1); } n++; skip(b, 1); } } if (n > 14) { b->left = -1; return; } if (n) { const int x = get(b, n); d[i][k] = x >> (n - 1) ? x : x + 1 - (1 << n); } skip(b, 1); }
    if (M.bright) { b->left = -1; return; }
    while (1 << al < W) al++; while (1 << be < H) be++; { const int w2 = 1 << al, h2 = 1 << be;
    s[0][0] = (a >> 1) * d[0][0]; s[0][1] = (a >> 1) * d[0][1]; s[1][0] = (a >> 1) * (2 * W + d[0][0] + d[1][0]); s[1][1] = (a >> 1) * (d[0][1] + d[1][1]); s[2][0] = (a >> 1) * (d[0][0] + d[2][0]); s[2][1] = (a >> 1) * (2 * H + d[0][1] + d[2][1]);
    v[0][0] = 16 * w2 + rdiv((W - w2) * r * s[0][0] + w2 * (r * s[1][0] - 16 * W), W); v[0][1] = rdiv((W - w2) * r * s[0][1] + w2 * r * s[1][1], W); v[1][0] = rdiv((H - h2) * r * s[0][0] + h2 * r * s[2][0], H); v[1][1] = 16 * h2 + rdiv((H - h2) * r * s[0][1] + h2 * (r * s[2][1] - 16 * H), H);
    ZERO(M.off, sizeof(M.off)); ZERO(M.del, sizeof(M.del));
    if (M.points < 2) { M.del[0][0] = M.del[1][1] = a; M.sh[0] = 0; M.sh[1] = 2; for (int n = 0; n < 2; n++) { M.off[0][n] = (int)s[0][n]; M.off[1][n] = (int)(((s[0][n] >> 1) | (s[0][n] & 1)) << 2); } }
    else if (M.points == 2) { const int k = al + rho; M.del[0][0] = (int)(v[0][0] - r * s[0][0]); M.del[0][1] = (int)(r * s[0][1] - v[0][1]); M.del[1][0] = (int)(v[0][1] - r * s[0][1]); M.del[1][1] = M.del[0][0]; for (int n = 0; n < 2; n++) { M.off[0][n] = (int)((s[0][n] << k) + (1 << (k - 1))); M.off[1][n] = (int)(M.del[n][0] + M.del[n][1] + 2 * (int64_t)w2 * r * s[0][n] - 16 * w2 + (1 << (k + 1))); } M.sh[0] = k; M.sh[1] = k + 2; }
    else { const int m = al < be ? al : be, w3 = w2 >> m, h3 = h2 >> m, k = al + be + rho - m; for (int n = 0; n < 2; n++) { M.del[n][0] = (int)((v[0][n] - r * s[0][n]) * h3); M.del[n][1] = (int)((v[1][n] - r * s[0][n]) * w3); M.off[0][n] = (int)((s[0][n] << k) + (1 << (k - 1))); M.off[1][n] = (int)(M.del[n][0] + M.del[n][1] + 2 * (int64_t)w2 * h3 * r * s[0][n] - 16 * w2 * h3 + (1 << (k + 1))); } M.sh[0] = k; M.sh[1] = k + 2; } }
}

static int one(Bits *b, int p, int f)
{
    int v = code(b, VEC, 12), minus, lim = 32 << (f - 1); if (v < 0) return 0; if (v) { minus = get(b, 1); if (f > 1) { v = ((v - 1) << (f - 1) | get(b, f - 1)) + 1; } if (minus) v = -v; } v += p; return v < -lim ? v + 2 * lim : v >= lim ? v - 2 * lim : v;
}
static inline int mid(int a, int b, int c) { return a > b ? b > c ? b : a > c ? c : a : a > c ? a : b > c ? c : b; }
/* the vector that is expected for part k of a macroblock: the middle one of three neighbours of the same video packet */
static Mv expect(int x, int y, int k)
{
    const int i = y * M.mw + x; const Move *m = M.mv + i; Mv c[3], z = { 0, 0 }; int ok[3], n; const int left = x > 0 && M.pack[i - 1] == M.packet, up = y > 0 && M.pack[i - M.mw] == M.packet, ur = y > 0 && x + 1 < M.mw && M.pack[i - M.mw + 1] == M.packet;
    if (k == 0) { ok[0] = left; ok[1] = up; ok[2] = ur; c[0] = left ? m[-1].v[1] : z; c[1] = up ? m[-M.mw].v[2] : z; c[2] = ur ? m[1 - M.mw].v[2] : z; } else if (k == 1) { ok[0] = 1; ok[1] = up; ok[2] = ur; c[0] = m->v[0]; c[1] = up ? m[-M.mw].v[3] : z; c[2] = ur ? m[1 - M.mw].v[2] : z; }
    else if (k == 2) { ok[0] = left; ok[1] = ok[2] = 1; c[0] = left ? m[-1].v[3] : z; c[1] = m->v[0]; c[2] = m->v[1]; } else return (Mv){ mid(m->v[2].x, m->v[0].x, m->v[1].x), mid(m->v[2].y, m->v[0].y, m->v[1].y) };
    n = ok[0] + ok[1] + ok[2]; if (n == 1) return c[ok[0] ? 0 : ok[1] ? 1 : 2]; if (!n) return z; return (Mv){ mid(c[0].x, c[1].x, c[2].x), mid(c[0].y, c[1].y, c[2].y) };
}

/* the numbers of a block. From place i on; −1 it can't be read, else the last place that isn't 0 */
static int numbers(Bits *b, int16_t *o, int i, int k, const uint8_t *scan)
{
    int end = -1; i--;
    for (;;) {
        int c = code(b, TC[k], 12), last, run, lev; if (c < 0 || b->left < 0) return -2;
        if (c != 0xFFF) { last = c >> 11; run = c >> 5 & 63; lev = c & 31; if (get(b, 1)) lev = -lev; }
        else if (!get(b, 1)) { c = code(b, TC[k], 12); if (c < 0 || c == 0xFFF) return -2; last = c >> 11; run = c >> 5 & 63; lev = (c & 31) + LMAX[k][last][run]; if (get(b, 1)) lev = -lev; }
        else if (!get(b, 1)) { c = code(b, TC[k], 12); if (c < 0 || c == 0xFFF) return -2; last = c >> 11; lev = c & 31; run = (c >> 5 & 63) + RMAX[k][last][lev] + 1; if (get(b, 1)) lev = -lev; }
        else { last = get(b, 1); run = get(b, 6); skip(b, 1); lev = get(b, 12); lev = lev > 2047 ? lev - 4096 : lev; skip(b, 1); }
        i += run + 1; if (i > 63) return -2; o[scan[i]] = lev; end = i; if (last) return end;
    }
}
static inline int clip(int v) { return v < -2048 ? -2048 : v > 2047 ? 2047 : v; }
static void unquant(int16_t *c, int intra, int q)
{
    if (!M.mpegq) { const int add = (q - 1) | 1; for (int i = intra; i < 64; i++) if (c[i]) c[i] = clip(c[i] < 0 ? c[i] * 2 * q - add : c[i] * 2 * q + add); return; }
    if (intra) { for (int i = 1; i < 64; i++) if (c[i]) c[i] = clip(c[i] * q * M.qm[0][i] / 8); } else { int sum = 0; for (int i = 0; i < 64; i++) { if (c[i]) { const int a = c[i] < 0 ? -c[i] : c[i], v = ((2 * a + 1) * q * M.qm[1][i]) >> 4; c[i] = clip(c[i] < 0 ? -v : v); } sum ^= c[i]; } if (!(sum & 1)) c[63] ^= 1; }
}
static int scaleof(int q, int c) { return c ? q < 5 ? 8 : q < 25 ? (q + 13) >> 1 : q - 6 : q < 5 ? 8 : q < 9 ? 2 * q : q < 25 ? q + 8 : 2 * q - 16; }
/* a block that stands for itself. DC and the first line or column are told as the difference to a neighbour. dc: three lines of blocks per plane, one macroblock wider */
static int alone(Bits *b, int x, int y, int k, int coded, int guess, int dcv, int st, uint8_t *o)
{
    static int16_t c[64] __attribute__((aligned(16))); const int i = y * M.mw + x, sc = scaleof(M.q, k > 3), W = M.mw; int na, nb, nc, A = 1024, B = 1024, C = 1024, dc = 0, up, end, ia, ic, ka, kb, kc; const uint8_t *scan;
    /* neighbours: left (a), above left (b), above (c): macroblock and block in it */
    if (k > 3) { ka = kb = kc = k; na = i - 1; nb = i - W - 1; nc = i - W; } else { ka = k ^ 1; kc = k ^ 2; kb = k ^ 3; na = k & 1 ? i : i - 1; nc = k & 2 ? i : i - W; nb = k == 3 ? i : k == 1 ? i - W : k == 2 ? i - 1 : i - W - 1; }
    ia = (na == i || (x > 0 && M.pack[na] == M.packet)) && M.mv[na].intra; ic = (nc == i || (y > 0 && M.pack[nc] == M.packet)) && M.mv[nc].intra;
    if (ia) A = M.dc[na][ka]; if (ic) C = M.dc[nc][kc]; if (nb == i || (((k & 1 && k < 4) || x > 0) && ((k & 2 && k < 4) || y > 0) && M.pack[nb] == M.packet && M.mv[nb].intra)) B = M.dc[nb][kb];
    up = (A > B ? A - B : B - A) < (B > C ? B - C : C - B); ZERO(c, 128);
    if (dcv) { const int n = code(b, DCS[k > 3], 12); if (n < 0) return -1; if (n) { const int v = get(b, n); dc = v >> (n - 1) ? v : v + 1 - (1 << n); if (n > 8) skip(b, 1); } }
    scan = M.alt ? SCAN[2] : guess ? up ? SCAN[1] : SCAN[2] : SCAN[0]; end = -1; if (coded) { end = numbers(b, c, dcv, 0, scan); if (end < -1) return -1; } if (!dcv) dc = c[0];
    if (guess) { const int n = up ? nc : na, kn = up ? kc : ka; if (up ? ic : ia) { const int16_t *p = M.ac[n * 6 + kn] + (up ? 0 : 8); const int q = M.aq[n]; for (int j = 1; j < 8; j++) { const int at = up ? j : j * 8, v = p[j] * q; c[at] += q == M.q ? p[j] : (v >= 0 ? v + (M.q >> 1) : v - (M.q >> 1)) / M.q; } end = 63; } }
    { int16_t *p = M.ac[i * 6 + k]; for (int j = 1; j < 8; j++) { p[j] = c[j]; p[j + 8] = c[j * 8]; } }
    dc += ((up ? C : A) + (sc >> 1)) / sc; dc *= sc; dc = dc < 0 ? 0 : dc > 2047 ? 2047 : dc; M.dc[i][k] = dc;
    if (end > 0) { c[0] = 0; unquant(c, 1, M.q); c[0] = dc; points(c, o, st, 0); } else { const int v = (dc + 4) >> 3, w = v > 255 ? 255 : v; for (int j = 0; j < 8; j++) __builtin_memset(o + j * st, w, 8); } return 0;
}

static int difference(Bits *b, int x, int y, int cbp, int fdct) /* what a macroblock differs from what it was built on */
{
    static int16_t c[64] __attribute__((aligned(16))); const int st = M.st; for (int k = 0; k < 6; k++) if (cbp >> (5 - k) & 1) { ZERO(c, 128); if (numbers(b, c, 0, 1, M.alt ? SCAN[2] : SCAN[0]) < -1) return -1; unquant(c, 0, M.q);
        if (k > 3) points(c, M.cur->d[k - 3] + y * 8 * (st >> 1) + x * 8, st >> 1, 1); else points(c, M.cur->d[0] + y * 16 * st + x * 16 + (k & 1) * 8 + (k >> 1) * (fdct ? st : 8 * st), fdct ? st * 2 : st, 1); } return 0;
}
static inline void quant(Bits *b) { static const int8_t D[4] = { -1, -2, 1, 2 }; int q = M.q + D[get(b, 2)]; M.q = q < 1 ? 1 : q > 31 ? 31 : q; }
static int itself(Bits *b, int x, int y, int cbpc, int more) /* a macroblock that stands for itself, after its kind */
{
    const int i = y * M.mw + x, guess = get(b, 1), py = code(b, PY, 6), st = M.st, dcv = M.q < THR[M.thr]; int cbp, fd = 0; if (py < 0) return -1; cbp = py << 2 | cbpc; if (more) quant(b); if (M.lace) fd = get(b, 1); M.mv[i].intra = 1; M.aq[i] = M.q;
    for (int k = 0; k < 6; k++) if (alone(b, x, y, k, cbp >> (5 - k) & 1, guess, dcv, k > 3 ? st >> 1 : fd ? st * 2 : st, k > 3 ? M.cur->d[k - 3] + y * 8 * (st >> 1) + x * 8 : M.cur->d[0] + y * 16 * st + x * 16 + (k & 1) * 8 + (k >> 1) * (fd ? st : 8 * st)) < 0) return -1; return 0;
}
static int macro_ip(Bits *b, int x, int y)
{
    Move *m = M.mv + y * M.mw + x; int kind, t, c, global = 0, cbp, fd = 0; const int gmc = M.type == 3 && M.sprite == 2; ZERO(m, sizeof(*m)); M.pack[y * M.mw + x] = M.packet;
    if (M.type == 0) { do c = code(b, MB_I, 9); while (c == 32); if (c < 0) return -1; return itself(b, x, y, c & 3, c >> 2 & 1); }
    for (;;) { if (get(b, 1)) { m->skip = !gmc; if (gmc) { const Mv v = mean(x, y); for (int k = 0; k < 4; k++) m->v[k] = v; warp(M.past, x, y); } else copy(M.past, x, y, m->v, 0, 0, 0); return 0; } c = code(b, MB_P, 9); if (c != 32) break; } if (c < 0) return -1;
    t = c >> 2; if (t > 2) return itself(b, x, y, c & 3, t == 4); if (gmc && t < 2) global = get(b, 1); c &= 3; { const int py = code(b, PY, 6); if (py < 0) return -1; cbp = (15 - py) << 2 | c; } if (t == 1) quant(b);
    kind = 0; if (M.lace) { if (cbp) fd = get(b, 1); if (t < 2 && !global && get(b, 1)) { kind = 2; m->field = 1; c = get(b, 1); m->sel = c | get(b, 1) << 1; } }
    if (global) { const Mv v = mean(x, y); for (int k = 0; k < 4; k++) m->v[k] = v; warp(M.past, x, y); }
    else if (t == 2) { m->four = 1; for (int k = 0; k < 4; k++) { const Mv p = expect(x, y, k); m->v[k].x = one(b, p.x, M.ff); m->v[k].y = one(b, p.y, M.ff); } copy(M.past, x, y, m->v, 1, 0, 0); }
    else { const Mv p = expect(x, y, 0); if (kind) { const int sel[2] = { m->sel & 1, m->sel >> 1 }; Mv v; for (int f = 0; f < 2; f++) { m->f[f].x = one(b, p.x, M.ff); m->f[f].y = one(b, p.y / 2, M.ff); } c = m->f[0].x + m->f[1].x; v.x = (c >> 1) | (c & 1); c = m->f[0].y + m->f[1].y; v.y = c; for (int k = 0; k < 4; k++) m->v[k] = v; copy(M.past, x, y, m->f, 2, sel, 0); } else { Mv v; v.x = one(b, p.x, M.ff); v.y = one(b, p.y, M.ff); for (int k = 0; k < 4; k++) m->v[k] = v; copy(M.past, x, y, &v, 0, 0, 0); } }
    return b->left < 0 ? -1 : difference(b, x, y, cbp, fd);
}
static Mv last[2][2]; /* the vectors before, forwards and backwards (B pictures) */
static int macro_b(Bits *b, int x, int y)
{
    static const int zero[2] = { 0, 1 }; const Move *o = M.mv + y * M.mw + x; int cbp = 0, t, none, fd = 0, two = 0, sel[4]; Mv d = { 0, 0 }, v[2][4];
    if (o->skip) { const Mv z = { 0, 0 }; copy(M.past, x, y, &z, 0, 0, 0); return 0; }
    if (get(b, 1)) t = 0; else { none = get(b, 1); t = get(b, 1) ? 0 : get(b, 1) ? 1 : get(b, 1) ? 2 : get(b, 1) ? 3 : 4; if (t > 3) return -1; if (!none) cbp = get(b, 6); if (t && cbp && get(b, 1)) { const int q = M.q + (get(b, 1) ? 2 : -2); M.q = q < 1 ? 1 : q > 31 ? 31 : q; }
        if (M.lace) { if (cbp) fd = get(b, 1); if (t && get(b, 1)) { two = 1; if (t != 2) { sel[0] = get(b, 1); sel[1] = get(b, 1); } if (t != 3) { sel[2] = get(b, 1); sel[3] = get(b, 1); } } }
        if (!t) { d.x = one(b, 0, 1); d.y = one(b, 0, 1); } }
    if (t) { for (int k = 0; k < 2; k++) if (t == 1 || t == (k ? 2 : 3)) { const int f = k ? M.fb : M.ff;
            if (two) { for (int j = 0; j < 2; j++) { last[k][j].x = v[k][j].x = one(b, last[k][j].x, f); v[k][j].y = one(b, last[k][j].y / 2, f); last[k][j].y = v[k][j].y * 2; } } else { v[k][0].x = one(b, last[k][0].x, f); v[k][0].y = one(b, last[k][0].y, f); last[k][0] = last[k][1] = v[k][0]; } }
        if (b->left < 0) return -1; if (t != 2) copy(M.past, x, y, v[0], two ? 2 : 0, sel, 0); if (t != 3) copy(M.next, x, y, v[1], two ? 2 : 0, sel + 2, t == 1); }
    else if (o->field) { /* between the pictures, field by field */
        int s0[2] = { o->sel & 1, o->sel >> 1 }; for (int f = 0; f < 2; f++) { const int late = M.tff ? f - s0[f] : s0[f] - f, P = M.ppf + late, B = M.pbf + late; const Mv c = o->f[f]; v[0][f].x = (P ? c.x * B / P : 0) + d.x; v[0][f].y = (P ? c.y * B / P : 0) + d.y; v[1][f].x = d.x ? v[0][f].x - c.x : P ? c.x * (B - P) / P : 0; v[1][f].y = d.y ? v[0][f].y - c.y : P ? c.y * (B - P) / P : 0; }
        copy(M.past, x, y, v[0], 2, s0, 0); copy(M.next, x, y, v[1], 2, zero, 1); }
    else { const int P = M.pp, B = M.pb; for (int k = 0; k < 4; k++) { const Mv c = o->v[k]; v[0][k].x = c.x * B / P + d.x; v[0][k].y = c.y * B / P + d.y; v[1][k].x = d.x ? v[0][k].x - c.x : c.x * (B - P) / P; v[1][k].y = d.y ? v[0][k].y - c.y : c.y * (B - P) / P; } copy(M.past, x, y, v[0], o->four, 0, 0); copy(M.next, x, y, v[1], o->four, 0, 1); }
    return b->left < 0 ? -1 : cbp ? difference(b, x, y, cbp, fd) : 0;
}

/* is this the end of a video packet? Then a 0 and 1s up to the next whole byte, and a marker */
static int marker(Bits *b) { const int n = (int)(b->left & 7) ? (int)(b->left & 7) : 8, need = M.type == 0 ? 17 : M.type == 2 ? (M.ff > M.fb ? M.ff : M.fb) + 16 < 18 ? 18 : (M.ff > M.fb ? M.ff : M.fb) + 16 : M.ff + 16; Bits c = *b; if (c.left < n + need) return 0; if (get(&c, n) != (1u << (n - 1)) - 1) return 0; if (peek(&c, need) != 1) return 0; skip(&c, need); *b = c; return 1; }
static void picture(Bits *b)
{
    const int all = M.mw * M.mh; int i = 0, was; M.packet = 1; ZERO(M.pack, all * sizeof(int)); ZERO(last, sizeof(last));
    while (i < all) {
        const int x = i % M.mw, y = i / M.mw; if (!x) ZERO(last, sizeof(last));
        if ((M.type == 2 ? macro_b(b, x, y) : macro_ip(b, x, y)) < 0 || b->left < 0) { M.bad++; if (M.type != 2) { const Mv z = { 0, 0 }; while (M.past && i < all) { ZERO(M.mv + i, sizeof(Move)); if (M.type) copy(M.past, i % M.mw, i / M.mw, &z, 0, 0, 0); i++; } } return; } i++;
        if (M.resync && i < all && marker(b)) { int n = 0; while (1 << n < all) n++; was = get(b, n); if (was < i || was >= all) { M.bad++; return; } while (M.type == 2 && i < was && M.mv[i].skip) { macro_b(b, i % M.mw, i / M.mw); i++; } /* (those that take no bits) */ i = was; M.q = get(b, 5); if (get(b, 1)) { while (get(b, 1) && b->left > 0) {} skip(b, 1); (void)get(b, M.tbits); skip(b, 1); (void)get(b, 2); (void)get(b, 3); if (M.type == 3 && M.sprite == 2) trajectory(b); if (M.type) M.ff = get(b, 3); if (M.type == 2) M.fb = get(b, 3); if (M.ff < 1) M.ff = 1; if (M.fb < 1) M.fb = 1; } M.packet++; ZERO(last, sizeof(last)); }
    }
}

static int volume(Bits *b) /* what holds for the whole video */
{
    int v = 1, w, h, sh; skip(b, 9); if (get(b, 1)) { v = get(b, 4); skip(b, 3); } if (get(b, 4) == 15) skip(b, 16); M.low = 0; if (get(b, 1)) { skip(b, 2); M.low = get(b, 1); if (get(b, 1)) { get(b, 32); get(b, 32); get(b, 15); } }
    sh = get(b, 2); if (sh) return -1; skip(b, 1); M.res = get(b, 16); if (!M.res) return -1; M.tbits = 1; while (1 << M.tbits < M.res) M.tbits++; skip(b, 1); if (get(b, 1)) get(b, M.tbits); skip(b, 1); w = get(b, 13); skip(b, 1); h = get(b, 13); skip(b, 1); if ((w + 15) >> 4 != M.mw || (h + 15) >> 4 != M.mh) return -1; /* (the container says another size) */
    M.lace = get(b, 1); skip(b, 1); M.sprite = v == 1 ? (int)get(b, 1) : (int)get(b, 2); M.points = M.bright = 0; if (M.sprite == 1) return -1; if (M.sprite) { M.points = get(b, 6); M.acc = get(b, 2); M.bright = get(b, 1); if (M.points > 3) return -1; } if (get(b, 1)) return -1;
    M.mpegq = get(b, 1); if (M.mpegq) for (int k = 0; k < 2; k++) { CPY(M.qm[k], QM[k], 64); if (get(b, 1)) { int l = 0, i = 0; for (; i < 64; i++) { const int q = get(b, 8); if (!q) break; M.qm[k][SCAN[0][i]] = l = q; } for (; i < 64; i++) M.qm[k][SCAN[0][i]] = l; } }
    M.qpel = v != 1 ? get(b, 1) : 0; if (!get(b, 1)) return -1; M.resync = !get(b, 1); if (get(b, 1)) return -1; if (v != 1) { if (get(b, 1)) return -1; if (get(b, 1)) return -1; } if (get(b, 1)) return -1; M.ok = 1; return b->left < 0 ? -1 : 0;
}

/* room for a video of this size. head: what the file says about it (may be nothing) */
int mpeg4_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t))
{
    const int mw = (w + 15) >> 4, mh = (h + 15) >> 4; uint8_t *p; ZERO(&M, sizeof(M)); build(); if (w < 1 || h < 1 || w > 8190 || h > 8190) return -1; M.w = w; M.h = h; M.mw = mw; M.mh = mh; M.st = mw * 16; { const size_t y = (size_t)mw * mh * 256, i = (size_t)mw * mh, all = 3 * (y * 3 / 2 + 64) + i * (sizeof(Move) + 12 + 6 * 32 + 1 + 4) + (size_t)w * h * 2 + 1024;
    p = keep(all); for (int k = 0; k < 3; k++) { M.shot[k].d[0] = p; M.shot[k].d[1] = p + y; M.shot[k].d[2] = p + y + y / 4; __builtin_memset(p, 16, y); __builtin_memset(p + y, 128, y / 2); p += y * 3 / 2; } p = (uint8_t *)(((uintptr_t)p + 63) & ~(uintptr_t)63); M.pack = (int *)p; p += i * 4; M.mv = (Move *)p; p += i * sizeof(Move); M.dc = (void *)p; p += i * 12; M.ac = (void *)p; p += i * 192; M.aq = p; p += i; M.made = p; }
    if (n) mpeg4(head, n, -1); return 0;
}
static int show(const Shot *s) { if (!s) return 0; { uint8_t *o = M.made; for (int c = 0; c < 3; c++) { const int w = c ? (M.w + 1) >> 1 : M.w, h = c ? (M.h + 1) >> 1 : M.h, st = M.st >> (c > 0); for (int y = 0; y < h; y++, o += w) CPY(o, s->d[c] + y * st, w); } } M.out = s->id; return 1; }
uint8_t *mpeg4_made(int *id, int *bad) { *id = M.out; *bad = M.bad; return M.made; }
int mpeg4(const uint8_t *s, size_t n, int id);
static size_t rest; /* where the next picture of the same packet begins (DivX puts a P and a B into one) */
size_t mpeg4_rest(void) { return rest; }
/* one picture of the file. id: comes back with it. 1: there is a picture to show (perhaps another), 0: not yet, −1: this can't be read */
int mpeg4(const uint8_t *s, size_t n, int id)
{
    size_t p = 0, e; int seen = 0; rest = 0; M.bad = 0;
    for (;;) {
        Bits b; int c; while (p + 4 <= n && !(s[p] == 0 && s[p + 1] == 0 && s[p + 2] == 1)) p++; if (p + 4 > n) return seen ? seen - 1 : id < 0 ? 0 : -1; c = s[p + 3]; if (seen && (c == 0xB6)) { rest = p; M.two = 1; return seen - 1; } p += 4; for (e = p; e + 3 <= n && !(s[e] == 0 && s[e + 1] == 0 && s[e + 2] == 1); e++) {} if (e + 3 > n) e = n; bits(&b, s + p, (int)(e - p));
        if (c >= 0x20 && c < 0x30) { if (volume(&b) < 0) { M.ok = 0; return -1; } } else if (c == 0xB6 && id >= 0) {
            int inc = 0, tick; if (!M.ok) return -1; M.type = get(&b, 2); while (get(&b, 1)) { inc++; if (b.left < 0) return -1; } skip(&b, 1); tick = get(&b, M.tbits); skip(&b, 1);
            if (M.type != 2) { M.lastbase = M.base; M.base += inc; M.time = M.base * M.res + tick; if (get(&b, 1) == 0) { if (M.two) { M.two = 0; seen = 1; p = e; continue; } /* only marks the place of the picture that came along before */ { const int r = M.held ? show(M.next) : 0; if (M.have) { M.next->id = id; M.held = 1; } seen = 1 + r; p = e; continue; } } /* the same picture once more */ M.pp = (int)(M.time - M.lasttime); M.lasttime = M.time; }
            else { M.time = (M.lastbase + inc) * M.res + tick; M.pb = M.pp - (int)(M.lasttime - M.time); if (!get(&b, 1)) { M.two = 0; seen = 1; p = e; continue; } if (M.have < 2) { seen = 1; p = e; continue; } if (!M.tick) M.tick = M.pb > 0 ? M.pb : 1; M.ppf = 2 * (int)(rdiv(M.lasttime, M.tick) - rdiv(M.lasttime - M.pp, M.tick)); M.pbf = 2 * (int)(rdiv(M.time, M.tick) - rdiv(M.lasttime - M.pp, M.tick)); if (M.pp < 1 || M.pb < 1 || M.pb >= M.pp) { if (M.pp < 2) M.pp = 2; M.pb = M.pp / 2; } }
            M.round = M.type == 1 || (M.type == 3 && M.sprite == 2) ? (int)get(&b, 1) : 0; M.thr = get(&b, 3); M.tff = M.alt = 0; if (M.lace) { M.tff = get(&b, 1); M.alt = get(&b, 1); } if (M.type == 3 && M.sprite == 2) trajectory(&b); M.q = get(&b, 5); if (!M.q) M.q = 1; M.ff = M.fb = 1; if (M.type) { M.ff = get(&b, 3); if (!M.ff) return -1; } if (M.type == 2) { M.fb = get(&b, 3); if (!M.fb) return -1; }
            if (M.type && !M.have) return -1; /* needs a picture that isn't there */
            if (M.type == 2) { M.cur = &M.shot[0]; for (int k = 0; k < 3; k++) if (&M.shot[k] != M.past && &M.shot[k] != M.next) M.cur = &M.shot[k]; M.cur->id = id; picture(&b); seen = 1 + show(M.cur); }
            else { int r = 0; if (M.have && !M.low && M.held) r = show(M.next); /* the one that waited for the B pictures in front of it */ M.past = M.next; M.cur = &M.shot[0]; if (M.cur == M.past) M.cur++; M.cur->id = id; picture(&b); M.next = M.cur; if (M.have < 2) M.have++; if (M.low) r = show(M.cur); else M.held = 1; seen = 1 + r; }
        } p = e;
    }
}
/* H.263 (ITU-T H.263: 3GP files of old phones) and the video of old Flash files (Sorenson H.263). Their macroblocks are those of MPEG-4 without its predictions.
 * shortcut: none of the optional tools of H.263 (overlapped blocks, arithmetic coding, PB pictures, its deblocking), until a file with one turns up */
static int plainer(Bits *b, int16_t *c, int i, int flash) /* the numbers of a block */
{
    for (i--;;) { int q = code(b, TC[1], 12), last, run, lev; if (q < 0 || b->left < 0) return -1; if (q != 0xFFF) { last = q >> 11; run = q >> 5 & 63; lev = q & 31; if (get(b, 1)) lev = -lev; }
        else if (flash) { const int k = get(b, 1) ? 11 : 7; last = get(b, 1); run = get(b, 6); lev = get(b, k); if (lev >> (k - 1)) lev -= 1 << k; } else { last = get(b, 1); run = get(b, 6); lev = get(b, 8); if (lev > 127) lev -= 256; if (lev == -128) { lev = get(b, 5); q = get(b, 6); lev |= (q > 31 ? q - 64 : q) * 32; } }
        i += run + 1; if (i > 63) return -1; c[SCAN[0][i]] = lev; if (last) return 0; }
}
static int simple(Bits *b, int x, int y, int flash)
{
    static int16_t c[64] __attribute__((aligned(16))); const int i = y * M.mw + x, st = M.st; Move *m = M.mv + i; int k, t, cbp, py, self = !M.type; ZERO(m, sizeof(*m)); M.pack[i] = M.packet;
    do { if (M.type && get(b, 1)) { m->skip = 1; copy(M.past, x, y, m->v, 0, 0, 0); return 0; } k = M.type ? code(b, MB_P, 9) : code(b, MB_I, 9); } while (k == 32 && b->left > 0); if (k < 0) return -1; if (M.type) { t = k >> 2; self = t > 2; if (self) t = t == 4; } else t = k >> 2 & 1;
    py = code(b, PY, 6); if (py < 0) return -1; cbp = (self ? py : 15 - py) << 2 | (k & 3); if (self ? t : t == 1) quant(b);
    if (self) m->intra = 1; else if (t == 2) { for (int q = 0; q < 4; q++) { const Mv p = expect(x, y, q); m->v[q].x = one(b, p.x, 1); m->v[q].y = one(b, p.y, 1); } copy(M.past, x, y, m->v, 1, 0, 0); } else { const Mv p = expect(x, y, 0); Mv v; v.x = one(b, p.x, 1); v.y = one(b, p.y, 1); for (int q = 0; q < 4; q++) m->v[q] = v; copy(M.past, x, y, m->v, 0, 0, 0); }
    for (int q = 0; q < 6; q++) { const int on = cbp >> (5 - q) & 1; uint8_t *o = q > 3 ? M.cur->d[q - 3] + y * 8 * (st >> 1) + x * 8 : M.cur->d[0] + (y * 16 + (q >> 1) * 8) * st + x * 16 + (q & 1) * 8; int dc = 0; if (!self && !on) continue; ZERO(c, 128); if (self) { dc = get(b, 8); dc = (dc == 255 ? 128 : dc) * 8; } if (on && plainer(b, c, self, flash) < 0) return -1; unquant(c, self, M.q); if (self) c[0] = dc; points(c, o, q > 3 ? st >> 1 : st, !self); }
    return b->left < 0 ? -1 : 0;
}
int h263(const uint8_t *s, size_t n, int id, int flash)
{
    Bits b; int w = 0, h = 0, f, drop = 0, way = 0, per; const Mv z = { 0, 0 }; static const int16_t SZ[2][8][2] = { { { 0 }, { 128, 96 }, { 176, 144 }, { 352, 288 }, { 704, 576 }, { 1408, 1152 } }, { { 0 }, { 0 }, { 352, 288 }, { 176, 144 }, { 128, 96 }, { 320, 240 }, { 160, 120 } } }; M.bad = 0; rest = 0; if (n < 8) return -1; bits(&b, s, (int)n); M.round = 0; M.mpegq = M.qpel = M.lace = M.sprite = 0; M.ff = 1; M.low = 1; M.ok = 1;
    if (flash) { if (get(&b, 17) != 1) return -1; way = get(&b, 5); if (way > 1) return -1; get(&b, 8); f = get(&b, 3); if (f < 2) { w = get(&b, f ? 16 : 8); h = get(&b, f ? 16 : 8); } else { w = SZ[1][f][0]; h = SZ[1][f][1]; } M.type = get(&b, 2); if (M.type == 3) return -1; if (M.type == 2) { M.type = 1; drop = 1; } get(&b, 1); M.q = get(&b, 5); }
    else { if (get(&b, 22) != 32) return -1; get(&b, 8); if (get(&b, 2) != 2) return -1; get(&b, 3); f = get(&b, 3); if (f && f < 6) { w = SZ[0][f][0]; h = SZ[0][f][1]; M.type = get(&b, 1); if (get(&b, 4) & 7) return -1; }
        else if (f == 7) { const int all = get(&b, 3); int own = 0; if (all == 1) { f = get(&b, 3); own = get(&b, 1); if (get(&b, 10) || get(&b, 4) != 8) return -1; M.two = f; } else { if (all) return -1; f = M.two; } M.type = get(&b, 3); if (M.type > 1 || get(&b, 2)) return -1; M.round = get(&b, 1); get(&b, 3); if (get(&b, 1)) return -1; if (all == 1) { if (f == 6) { const int a = get(&b, 4); w = (get(&b, 9) + 1) * 4; get(&b, 1); h = get(&b, 9) * 4; if (a == 15) get(&b, 16); } else if (f && f < 6) { w = SZ[0][f][0]; h = SZ[0][f][1]; } if (own) return -1; } else { w = M.w; h = M.h; } } else return -1;
        M.q = get(&b, 5); if (f != 7 && !M.two && get(&b, 1)) return -1; }
    while (get(&b, 1)) { get(&b, 8); if (b.left < 0) return -1; } if (w != M.w || h != M.h || !M.q || (M.type && !M.next)) return -1;
    M.past = M.next; M.cur = &M.shot[0]; if (M.cur == M.past) M.cur++; M.cur->id = id; M.packet = 1; ZERO(M.pack, (size_t)M.mw * M.mh * sizeof(int)); per = M.h <= 400 ? 1 : M.h <= 800 ? 2 : 4;
    for (int i = 0, lost = 0; i < M.mw * M.mh; i++) { const int x = i % M.mw, y = i / M.mw; if (!x && y && !flash && y % per == 0 && !lost && !peek(&b, 16)) { skip(&b, 16); while (b.left > 0 && !get(&b, 1)) {} if (get(&b, 5) == y / per) { get(&b, 2); M.q = get(&b, 5); if (!M.q) M.q = 1; M.packet++; } else { M.bad++; lost = 1; } }
        if (!lost && simple(&b, x, y, flash && way) < 0) { M.bad++; lost = 1; } if (lost) { ZERO(M.mv + i, sizeof(Move)); if (M.past) copy(M.past, x, y, &z, 0, 0, 0); } }
    { Shot *c = M.cur; if (!drop) M.next = c; show(c); } return 1;
}
int mpeg4_last(void) { if (!M.held) return 0; M.held = 0; return show(M.next); } /* at the end: the one that still waits */
