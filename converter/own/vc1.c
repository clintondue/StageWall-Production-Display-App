/* Windows Media Video 9 and VC-1 (.wmv: WMV3, WVC1), for StageWall's own converter: written after the standard (SMPTE ST 421:2013). Copyright (C) 2026 Clinton Due.
 * Simple, Main and Advanced: I, P, B, BI and skipped pictures, slices, all ways to transform, to smooth and to change the brightness
 * shortcut: no interlaced pictures, no pictures of half the size (RESPIC): such a file is refused and goes the old way, when someone has one */
#include "own.h"
#include "own_wave.h"
#include "vc1_tables.h"

typedef struct { int16_t x, y; } Mv;
typedef struct { uint8_t *d[3]; int id, narrow; } Shot; /* narrow: its points have half the range */
/* a macroblock: what its neighbours build on, and what the smoothing of its edges wants to know. intra: a bit for each block; q, step: how AC and DC were quantised; kind: 0 8×8, 1 8×4, 2 4×8, 3 4×4; sub: which quarters of a block have numbers (1 2 above, 4 8 below) */
typedef struct { int16_t dc[6], row[6][7], col[6][7]; Mv v[4], cv; uint8_t intra, four, q, step, kind[6], sub[6], over; } Cell; /* v: of four blocks; in B pictures forwards and backwards */
enum { I, P, B, BI, SKIP };
static struct {
    int w, h, mw, mh, st, ok, adv, ew, eh; Shot shot[3], *past, *next, *cur; int have, held, out, bad; uint8_t *made; /* ew, eh: beyond them everything is like the edge */
    int filter, multi, fast, far, dquant, vary, overlap, sync, reduce, maxb, quant, interp, post, pull, lace, count, psf, pan, leaky, mapy, mapuv; /* what holds for the whole video */
    int type, pqi, pq, half, uniform, range, bil, quarter, mvtab, cbptab, set[2], dctab, frame_kind, round, num, den, narrow, cond, lum, scale, shift; /* of the picture. frame_kind: −1 when every macroblock says it */
    int dq, dqedge, dqbi, alt; /* dq: 1 at edges (dqedge: left, top, right, bottom), 2 every macroblock */
    int lsz, rsz, top, smooth; uint8_t rawskip, rawtype, rawac, rawover, *skip, *type4, *acp, *over, *cut;
    Cell *cell; Mv *moved; int16_t *res[3];
} V;
typedef struct { uint16_t t[4096]; const uint32_t (*c)[2]; int n; } Vlc;
static Vlc CBPT[5], DCT[4], MVT[4], ACT[8]; static uint8_t RL[8][186][3], LMAX[8][2][64], RMAX[8][2][64]; static int built;
static void vlc(Vlc *v, const uint32_t (*c)[2], int n) { v->c = c; v->n = n; for (int i = 0; i < n; i++) if (c[i][1] <= 12) for (int k = 0; k < 1 << (12 - c[i][1]); k++) v->t[(c[i][0] << (12 - c[i][1])) + k] = c[i][1] << 12 | i; }
static void build(void)
{
    if (built) return; built = 1; for (int i = 0; i < 5; i++) vlc(CBPT + i, CBPC[i], 64); for (int i = 0; i < 4; i++) { vlc(DCT + i, DCC[i], 120); vlc(MVT + i, MVC[i], 73); }
    for (int s = 0; s < 8; s++) { int i = 0; vlc(ACT + s, ACC[s], ACN[s]); for (int last = 0; last < 2; last++) for (int run = 0; run < (last ? 44 : 31); run++) { const int n = last ? ACL[s][run] : ACR[s][run]; LMAX[s][last][run] = n; for (int l = 1; l <= n; l++, i++) { RL[s][i][0] = run; RL[s][i][1] = l; RL[s][i][2] = last; RMAX[s][last][l] = run; } } }
}
static inline int code(Bits *b, const Vlc *v)
{
    int c; fill(b); c = v->t[b->v >> 52]; if (c) { skip(b, c >> 12); return c & 4095; }
    for (int i = 0; i < v->n; i++) if (v->c[i][1] > 12 && b->v >> (64 - v->c[i][1]) == v->c[i][0]) { skip(b, v->c[i][1]); return i; } b->left = -1; return -1;
}
static int few(Bits *b, const uint16_t (*t)[3], int n) { fill(b); for (int i = 0; i < n; i++) if (b->v >> (64 - t[i][1]) == t[i][0]) { skip(b, t[i][1]); return t[i][2]; } b->left = -1; return 0; }
static int zeros(Bits *b, int most) { int n = 0; while (n < most && !get(b, 1)) n++; return n; } /* how many 0 come before a 1 */
static int ones(Bits *b, int most) { int n = 0; while (n < most && get(b, 1)) n++; return n; }
static inline int clip(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
static inline int far(int v) { return v < 0 ? -v : v; }

/* one bit for each macroblock, packed in seven ways. Returns 1 when the macroblocks say it themselves */
static int tile(Bits *b)
{
    static const uint8_t two[15] = { 3, 5, 6, 9, 10, 12, 17, 18, 20, 24, 33, 34, 36, 40, 48 }; int v, flip = 0;
    for (;;) { v = zeros(b, 4); if (!v) { v = 0; break; } if (v == 1 || v == 2) { v = v == 1 ? 4 + get(b, 2) : 2 + get(b, 1); v = 1 << (v - 2); break; } if (v == 4) { v = get(b, 4); if (v == 15) { b->left = -1; return 0; } v = two[v]; break; }
        if (get(b, 1)) { if (flip) { b->left = -1; return 0; } flip = 63; continue; } if (flip) { b->left = -1; return 0; } v = get(b, 5); { int n = 0; for (int i = 0; i < 5; i++) n += v >> i & 1; if (n == 2) v |= 32; } break; } return v ^ flip;
}
static int plane(Bits *b, uint8_t *o)
{
    const int w = V.mw, h = V.mh, inv = get(b, 1); int mode = get(b, 1) ? 1 + get(b, 1) : get(b, 1) ? 3 + get(b, 1) : get(b, 1) ? 5 : get(b, 1) ? 6 : 0, diff = mode > 4; if (!mode) return 1; if (diff) mode -= 4; ZERO(o, w * h);
    if (mode == 1) { int i = w * h & 1; if (i) o[0] = get(b, 1); for (; i < w * h; i += 2) if (get(b, 1)) { const int k = get(b, 1); if (k) o[i] = o[i + 1] = 1; else o[i + get(b, 1)] = 1; } }
    else if (mode == 2) {
        const int tall = h % 3 == 0 && w % 3, tw = tall ? 2 : 3, th = tall ? 3 : 2, cs = w % tw, rs = tall ? 0 : h & 1;
        for (int y = rs; y < h; y += th) for (int x = cs; x < w; x += tw) { const int k = tile(b); for (int i = 0; i < 6; i++) o[(y + i / tw) * w + x + i % tw] = k >> i & 1; }
        for (int x = 0; x < cs; x++) if (get(b, 1)) for (int y = 0; y < h; y++) o[y * w + x] = get(b, 1);
        if (rs && get(b, 1)) for (int x = cs; x < w; x++) o[x] = get(b, 1);
    } else if (mode == 3) { for (int y = 0; y < h; y++) if (get(b, 1)) for (int x = 0; x < w; x++) o[y * w + x] = get(b, 1); }
    else for (int x = 0; x < w; x++) if (get(b, 1)) for (int y = 0; y < h; y++) o[y * w + x] = get(b, 1);
    if (diff) { for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { uint8_t *q = o + y * w + x; *q ^= x && y ? q[-1] != q[-w] ? inv : q[-w] : y ? q[-w] : x ? q[-1] : inv; } } else if (inv) for (int i = 0; i < w * h; i++) o[i] ^= 1;
    return 0;
}

/* back from waves to points, 4 or 8 of them, in whole numbers */
static inline void line8(v4i x[8], int add, int sh)
{
#define N(k) ((v4i){ (k), (k), (k), (k) })
    const v4i a = N(12) * (x[0] + x[4]) + N(add), b = N(12) * (x[0] - x[4]) + N(add), c = N(16) * x[2] + N(6) * x[6], d = N(6) * x[2] - N(16) * x[6], e[4] = { a + c, b + d, b - d, a - c };
    const v4i o[4] = { N(16) * x[1] + N(15) * x[3] + N(9) * x[5] + N(4) * x[7], N(15) * x[1] - N(4) * x[3] - N(16) * x[5] - N(9) * x[7], N(9) * x[1] - N(16) * x[3] + N(4) * x[5] + N(15) * x[7], N(4) * x[1] - N(9) * x[3] + N(15) * x[5] - N(16) * x[7] };
    const v4i up = N(sh == 7); for (int i = 0; i < 4; i++) { x[i] = (e[i] + o[i]) >> N(sh); x[7 - i] = (e[i] - o[i] + up) >> N(sh); }
}
static inline void line4(v4i x[4], int add, int sh) { const v4i a = N(17) * (x[0] + x[2]) + N(add), b = N(17) * (x[0] - x[2]) + N(add), c = N(22) * x[1] + N(10) * x[3], d = N(10) * x[1] - N(22) * x[3]; x[0] = (a + c) >> N(sh); x[1] = (b + d) >> N(sh); x[2] = (b - d) >> N(sh); x[3] = (a - c) >> N(sh); }
static void points(int16_t *c, int w, int h) /* c: eight in a line */
{
    v4i x[8]; for (int r = 0; r < h; r += 4) { for (int k = 0; k < w; k++) x[k] = (v4i){ c[r * 8 + k], c[r * 8 + 8 + k], c[r * 8 + 16 + k], c[r * 8 + 24 + k] }; if (w == 8) line8(x, 4, 3); else line4(x, 4, 3); for (int k = 0; k < w; k++) for (int i = 0; i < 4; i++) c[(r + i) * 8 + k] = x[k][i]; }
    for (int l = 0; l < w; l += 4) { for (int k = 0; k < h; k++) x[k] = (v4i){ c[k * 8 + l], c[k * 8 + l + 1], c[k * 8 + l + 2], c[k * 8 + l + 3] }; if (h == 8) line8(x, 64, 7); else line4(x, 64, 7); for (int k = 0; k < h; k++) for (int i = 0; i < 4; i++) c[k * 8 + l + i] = x[k][i]; }
}

/* the numbers of a block. i, n: from which place, how many; w: how many the scan has in a line */
static int numbers(Bits *b, int set, const uint8_t *scan, int i, int n, int w, int16_t *o)
{
    for (;;) {
        int c = code(b, ACT + set), run, l, last, neg; const int esc = ACN[set] - 1; if (c < 0) return -1;
        if (c != esc) { run = RL[set][c][0]; l = RL[set][c][1]; last = RL[set][c][2]; neg = get(b, 1); }
        else { const int m = zeros(b, 2); if (m < 2) { c = code(b, ACT + set); if (c < 0 || c == esc) return -1; run = RL[set][c][0]; l = RL[set][c][1]; last = RL[set][c][2]; if (m) run += RMAX[set][last][l] + 1; else l += LMAX[set][last][run]; neg = get(b, 1); }
            else { last = get(b, 1); if (!V.lsz) { if (V.pq < 8 || V.dq) { V.lsz = get(b, 3); if (!V.lsz) V.lsz = 8 + get(b, 2); } else V.lsz = 2 + zeros(b, 6); V.rsz = 3 + get(b, 2); } run = get(b, V.rsz); neg = get(b, 1); l = get(b, V.lsz); } }
        i += run; if (i >= n || b->left < 0) return -1; { const int p = scan[i++]; o[p / w * 8 + p % w] = neg ? -l : l; } if (last) return 0;
    }
}
static int DQS(int s) { return ((1 << 18) + (s >> 1)) / s; }
static int step(int q) { return q < 3 ? 2 * q : q < 5 ? 8 : (q >> 1) + 6; }

/* the block before or above: which macroblock, which of its blocks. 0 when there is none, or it was built on another picture */
static const Cell *beside(int x, int y, int k, int dx, int dy, int *n)
{
    int bx = k & 1, by = k >> 1; if (k > 3) { x += dx; y += dy; *n = k; } else { bx += dx; by += dy; if (bx < 0) { bx = 1; x--; } if (by < 0) { by = 1; y--; } *n = by * 2 + bx; }
    if (x < 0 || y < V.top) return 0; { const Cell *c = V.cell + y * V.mw + x; return c->intra >> *n & 1 ? c : 0; }
}
static int dcof(const Cell *n, int k, const Cell *c) { return !n ? 0 : n->step == c->step ? n->dc[k] : (n->dc[k] * n->step * DQS(c->step) + 0x20000) >> 18; }
/* a block that stands for itself. ac: has it more than its DC; acp: its first line or column builds on a neighbour. Returns −1 when it can't be read */
static int alone(Bits *b, int x, int y, int k, int ac, int acp, int mq, int out)
{
    Cell *c = V.cell + y * V.mw + x; const int intra = V.type == I || V.type == BI, main = intra && !V.adv, st = V.st >> (k > 3); int ka, kb, kc, d, up, base = 0; int16_t o[64]; const Cell *A = beside(x, y, k, 0, -1, &ka), *D = beside(x, y, k, -1, -1, &kb), *C = beside(x, y, k, -1, 0, &kc); const uint8_t *scan = SCAN8[intra ? 0 : 3];
    ZERO(o, sizeof(o)); d = code(b, DCT + V.dctab * 2 + (k > 3)); if (d < 0) return -1;
    if (d) { if (d == 119) d = get(b, mq == 1 ? 10 : mq == 2 ? 9 : 8); else if (mq == 1) d = d * 4 + (int)get(b, 2) - 3; else if (mq == 2) d = d * 2 + (int)get(b, 1) - 1; if (get(b, 1)) d = -d; }
    if (main) base = V.overlap && V.pq >= 9 ? 0 : (1024 + (c->step >> 1)) / c->step;
    { const int a = A ? dcof(A, ka, c) : base, e = D ? dcof(D, kb, c) : base, l = C ? dcof(C, kc, c) : base; if (main || (A && C)) up = far(e - a) > far(e - l); else up = !!A; d += up ? a : l; }
    if (acp && intra) scan = SCAN8[up ? 1 : 2]; if (ac && numbers(b, V.set[k > 3], scan, 1, 64, 8, o) < 0) return -1;
    { const Cell *n = up ? A : C; const int kn = up ? ka : kc; if (acp && n) for (int i = 0; i < 7; i++) { int v = up ? n->row[kn][i] : n->col[kn][i]; if (n->q != c->q) v = (v * n->q * DQS(c->q) + 0x20000) >> 18; o[up ? i + 1 : i * 8 + 8] += v; } }
    c->dc[k] = d; for (int i = 0; i < 7; i++) { c->row[k][i] = o[i + 1]; c->col[k][i] = o[i * 8 + 8]; }
    for (int i = 1; i < 64; i++) if (o[i]) o[i] = o[i] * (c->q + 1) + (V.uniform ? 0 : o[i] < 0 ? -mq : mq);
    o[0] = d * c->step; points(o, 8, 8); if (!out) return 0;
    { const int px = k > 3 ? x * 8 : x * 16 + (k & 1) * 8, py = k > 3 ? y * 8 : y * 16 + (k >> 1) * 8, pl = k > 3 ? k - 3 : 0; if (V.smooth) { int16_t *q = V.res[pl] + py * st + px; for (int i = 0; i < 8; i++) CPY(q + i * st, o + i * 8, 16); } else { const int up = main && base ? 0 : 128; uint8_t *q = V.cur->d[pl] + py * st + px; for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) q[i * st + j] = clip(o[i * 8 + j] + up); } }
    return b->left < 0 ? -1 : 0;
}
/* what a block differs from what it was built on. kind: how it is cut, sub: which quarters have numbers */
static int difference(Bits *b, int x, int y, int k, int kind, int sub, int mq)
{
    Cell *c = V.cell + y * V.mw + x; const int st = V.st >> (k > 3), set = V.set[1], w = kind & 2 ? 4 : 8, h = kind & 1 ? 4 : 8, px = k > 3 ? x * 8 : x * 16 + (k & 1) * 8, py = k > 3 ? y * 8 : y * 16 + (k >> 1) * 8; uint8_t *q = V.cur->d[k > 3 ? k - 3 : 0] + py * st + px; const uint8_t *scan = !kind ? SCAN8[3] : kind == 1 ? SCAN84[V.adv] : kind == 2 ? SCAN48[V.adv] : SCAN44[0];
    c->kind[k] = kind; c->sub[k] = sub;
    for (int v = 0; v < 8; v += h) for (int u = 0; u < 8; u += w) if (sub >> (v / 4 * 2 + u / 4) & 1) { int16_t o[64]; ZERO(o, sizeof(o)); if (numbers(b, set, scan, 0, w * h, w, o) < 0) return -1; for (int i = 0; i < 64; i++) if (o[i]) o[i] = o[i] * (c->q + 1) + (V.uniform ? 0 : o[i] < 0 ? -mq : mq); points(o, w, h); for (int i = 0; i < h; i++) for (int j = 0; j < w; j++) { uint8_t *p = q + (v + i) * st + u + j; *p = clip(*p + o[i * 8 + j]); } }
    return 0;
}

/* a piece of a picture to build on: bw, bh points from x, y; what lies outside is like the edge */
static const uint8_t *from(const uint8_t *p, int st, int W, int H, int x, int y, int bw, int bh, uint8_t *t, int *ts)
{
    if (x >= 0 && y >= 0 && x + bw <= W && y + bh <= H) { *ts = st; return p + y * st + x; }
    for (int j = 0; j < bh; j++) { const int v = y + j; const uint8_t *l = p + (v < 0 ? 0 : v >= H ? H - 1 : v) * st; for (int i = 0; i < bw; i++) t[j * 32 + i] = l[x + i < 0 ? 0 : x + i >= W ? W - 1 : x + i]; } *ts = 32; return t;
}
static inline void lay(uint8_t *o, int v, int avg) { *o = avg ? (*o + v + 1) >> 1 : v; } /* avg: mixed half and half with what is there */
static void soft(const uint8_t *p, int st, int W, int H, int x, int y, Mv v, int n, uint8_t *o, int os, int avg) /* between points: the mean of the four around it */
{
    uint8_t t[32 * 20]; int s; const int fx = v.x & 3, fy = v.y & 3, r = 8 - V.round; p = from(p, st, W, H, x + (v.x >> 2), y + (v.y >> 2), n + 1, n + 1, t, &s);
    for (int j = 0; j < n; j++, p += s, o += os) for (int i = 0; i < n; i++) lay(o + i, ((4 - fy) * ((4 - fx) * p[i] + fx * p[i + 1]) + fy * ((4 - fx) * p[i + s] + fx * p[i + s + 1]) + r) >> 4, avg);
}
static void sharp(const uint8_t *p, int st, int W, int H, int x, int y, Mv v, int n, uint8_t *o, int os, int avg) /* four points in each direction */
{
    static const int8_t F[4][4] = { { 0, 1, 0, 0 }, { -4, 53, 18, -3 }, { -1, 9, 9, -1 }, { -3, 18, 53, -4 } }; uint8_t t[32 * 20]; int16_t m[16 * 20]; int s; const int fx = v.x & 3, fy = v.y & 3, r = V.round; const int8_t *f = F[fx], *g = F[fy]; p = from(p, st, W, H, x + (v.x >> 2) - 1, y + (v.y >> 2) - 1, n + 3, n + 3, t, &s) + s + 1;
    if (!fx && !fy) { for (int j = 0; j < n; j++, p += s, o += os) for (int i = 0; i < n; i++) lay(o + i, p[i], avg); return; }
    if (!fx || !fy) { const int8_t *a = fx ? f : g; const int d = fx ? 1 : s, sh = (fx | fy) == 2 ? 4 : 6, q = (1 << (sh - 1)) - (fx ? r : 1 - r); for (int j = 0; j < n; j++, p += s, o += os) for (int i = 0; i < n; i++) lay(o + i, clip((a[0] * p[i - d] + a[1] * p[i] + a[2] * p[i + d] + a[3] * p[i + 2 * d] + q) >> sh), avg); return; }
    { const int sh = fx == 2 && fy == 2 ? 1 : fx == 2 || fy == 2 ? 3 : 5, q = (1 << (sh - 1)) - 1 + r; p--; for (int j = 0; j < n; j++, p += s) for (int i = 0; i < n + 3; i++) m[j * 20 + i] = (g[0] * p[i - s] + g[1] * p[i] + g[2] * p[i + s] + g[3] * p[i + 2 * s] + q) >> sh; }
    for (int j = 0; j < n; j++, o += os) for (int i = 0; i < n; i++) { const int16_t *q = m + j * 20 + i; lay(o + i, clip((f[0] * q[0] + f[1] * q[1] + f[2] * q[2] + f[3] * q[3] + 64 - r) >> 7), avg); }
}
static int halved(int v) { v = (v + ((v & 3) == 3)) >> 1; return V.fast && v & 1 ? v > 0 ? v - 1 : v + 1 : v; } /* a vector for the colours */
static Mv held(Mv v, int x, int y, int n) { const int X = x * n + (v.x >> 2), Y = y * n + (v.y >> 2); if (X < -n) v.x = ((-n - x * n) * 4) + (v.x & 3); else if (X > V.mw * n) v.x = (V.mw * n - x * n) * 4 + (v.x & 3); if (Y < -n) v.y = (-n - y * n) * 4 + (v.y & 3); else if (Y > V.mh * n) v.y = (V.mh * n - y * n) * 4 + (v.y & 3); return v; } /* not further out than one macroblock */
static void colours(const Shot *s, int x, int y, Mv v, int avg) { const int cs = V.st >> 1; for (int c = 1; c < 3; c++) soft(s->d[c], cs, (V.ew + 1) >> 1, (V.eh + 1) >> 1, x * 8, y * 8, v, 8, V.cur->d[c] + y * 8 * cs + x * 8, cs, avg); }
static void copy(const Shot *s, int x, int y, Mv v, int avg) /* a whole macroblock */
{
    Mv c = V.type == B && !V.adv ? held(v, x, y, 16) : v; uint8_t *o = V.cur->d[0] + y * 16 * V.st + x * 16; (V.bil ? soft : sharp)(s->d[0], V.st, V.ew, V.eh, x * 16, y * 16, v, 16, o, V.st, avg);
    c.x = halved(c.x); c.y = halved(c.y); colours(s, x, y, c, avg); if (V.type == P) V.cell[y * V.mw + x].cv = V.adv ? c : held(c, x, y, 8);
}
static int mid3(int a, int b, int c) { return a > b ? b > c ? b : a > c ? c : a : a > c ? a : b > c ? c : b; }
static int mid4(int a, int b, int c, int d) { const int lo = (a < b ? a : b) < (c < d ? c : d) ? (a < b ? a : b) : (c < d ? c : d), hi = (a > b ? a : b) > (c > d ? c : d) ? (a > b ? a : b) : (c > d ? c : d); return (a + b + c + d - lo - hi) / 2; }
static int joined(const Cell *c, Mv *o) /* one vector for four blocks; 0: three or four of them stand for themselves */
{
    Mv v[4]; int n = 0; for (int k = 0; k < 4; k++) if (!(c->intra >> k & 1)) v[n++] = c->v[k]; if (n < 2) return 0;
    if (n == 4) { o->x = mid4(v[0].x, v[1].x, v[2].x, v[3].x); o->y = mid4(v[0].y, v[1].y, v[2].y, v[3].y); } else if (n == 3) { o->x = mid3(v[0].x, v[1].x, v[2].x); o->y = mid3(v[0].y, v[1].y, v[2].y); } else { o->x = (v[0].x + v[1].x) / 2; o->y = (v[0].y + v[1].y) / 2; } return 1;
}

/* where a block (k 0…3) or a macroblock (−1) went, judged by its neighbours. dir: in B pictures 0 forwards, 1 backwards */
static Mv guess(Bits *b, int x, int y, int k, int dir)
{
    const Mv none = { 0, 0 }; const int w = V.mw, up = y > V.top, le = x > 0, ri = x < w - 1, two = V.type == B; const Cell *c = V.cell + y * w + x; const Mv *A = 0, *D = 0, *C = 0; Mv a, d, l, r;
    if (k < 0) { if (up) { A = c[-w].v + (two ? dir : 2); if (ri) D = c[-w + 1].v + (two ? dir : 2); else if (le) D = c[-w - 1].v + (two ? dir : 3); } if (le) C = c[-1].v + (two ? dir : 1); }
    else if (k == 0) { if (up) { A = c[-w].v + 2; D = le ? c[-w - 1].v + 3 : w > 1 ? c[-w].v + 3 : 0; } if (le) C = c[-1].v + 1; }
    else if (k == 1) { if (up) { A = c[-w].v + 3; D = ri ? c[-w + 1].v + 2 : c[-w].v + 2; } C = c->v; } else if (k == 2) { A = c->v; D = c->v + 1; if (le) C = c[-1].v + 3; } else { A = c->v + 1; D = c->v; C = c->v + 2; }
    a = A ? *A : none; d = D ? *D : none; l = C ? *C : none;
    if (A) { if (!C && !D) r = a; else { r.x = mid3(a.x, d.x, l.x); r.y = mid3(a.y, d.y, l.y); } } else r = l;
    if (two && !V.adv) { const int qx = x * 32, qy = y * 32, X = w * 32 - 4, Y = V.mh * 32 - 4; if (qx + r.x < -28) r.x = -28 - qx; else if (qx + r.x > X) r.x = X - qx; if (qy + r.y < -28) r.y = -28 - qy; else if (qy + r.y > Y) r.y = Y - qy; return r; }
    { const int lo = k < 0 ? -60 : -28, qx = x * 64 + (k > 0 ? (k & 1) * 32 : 0), qy = y * 64 + (k > 1 ? 32 : 0), X = w * 64 - 4, Y = V.mh * 64 - 4; if (qx + r.x < lo) r.x = lo - qx; else if (qx + r.x > X) r.x = X - qx; if (qy + r.y < lo) r.y = lo - qy; else if (qy + r.y > Y) r.y = Y - qy; }
    if (!two && A && C && (far(r.x - a.x) + far(r.y - a.y) > 32 || far(r.x - l.x) + far(r.y - l.y) > 32)) return get(b, 1) ? a : l;
    return r;
}
static Mv plus(Mv g, Mv d) { const int rx = 256 << (V.range + (V.range > 1)), ry = 128 << V.range; g.x = ((g.x + d.x + rx) & (2 * rx - 1)) - rx; g.y = ((g.y + d.y + ry) & (2 * ry - 1)) - ry; return g; }
/* how far it went from there. Returns 1: numbers follow, 2: stands for itself; −1: can't be read */
static int vector(Bits *b, Mv *d)
{
    static const uint8_t size[6] = { 0, 2, 3, 4, 5, 8 }, off[6] = { 0, 1, 3, 7, 15, 31 }, kx[4] = { 9, 10, 12, 13 }, ky[4] = { 8, 9, 10, 11 }; const int h = !V.quarter; int i = code(b, MVT + V.mvtab), more = 0; d->x = d->y = 0; if (i < 0) return -1; i++; if (i >= 37) { more = 1; i -= 37; }
    if (i == 36) return more | 2; if (i == 35) { d->x = get(b, kx[V.range] - h); d->y = get(b, ky[V.range] - h); }
    else if (i) { int j = i % 6, v = get(b, size[j] - (h && j == 5)); d->x = (v >> 1) + off[j]; if (v & 1) d->x = -d->x; j = i / 6; v = get(b, size[j] - (h && j == 5)); d->y = (v >> 1) + off[j]; if (v & 1) d->y = -d->y; }
    if (h) { d->x *= 2; d->y *= 2; } return more;
}

/* the quantiser of a macroblock */
static int quant(Bits *b, int x, int y, int may)
{
    int q = V.pq; if (V.dq == 1) { if ((V.dqedge & 1 && !x) || (V.dqedge & 2 && !y) || (V.dqedge & 4 && x == V.mw - 1) || (V.dqedge & 8 && y == V.mh - 1)) q = V.alt; }
    else if (V.dq == 2 && may) { if (V.dqbi) { if (get(b, 1)) q = V.alt; } else { const int d = get(b, 3); q = d == 7 ? (int)get(b, 5) : V.pq + d; } } if (q < 1 || q > 31) { b->left = -1; q = 1; } return q;
}
static void with(Cell *c, int q) { c->step = step(q); c->q = 2 * q - 1 + (q == V.pq ? V.half : 0); }
/* the differences of a macroblock: coded has a bit for each block, those of intra blocks aside */
static int differences(Bits *b, int x, int y, int coded, int intra, int acp, int q)
{
    int kind = V.frame_kind, whole = 1, pat = 0, first = 1; const int rate = V.pq < 5 ? 0 : V.pq < 13 ? 1 : 2; Cell *c = V.cell + y * V.mw + x;
    if (kind < 0 && coded & ~intra) { const int t = few(b, TTM[rate], 16); kind = t >> 2 & 3; whole = t >> 4; pat = t & 3; }
    for (int k = 0; k < 6; k++) {
        if (intra >> k & 1) { c->sub[k] = coded >> k & 1 ? 15 : 0; if (alone(b, x, y, k, coded >> k & 1, acp, q, 1) < 0) return -1; continue; }
        if (!(coded >> k & 1)) continue;
        if (!whole && !first) { const int t = few(b, TTB[rate], 8); kind = t >> 2; pat = t & 3; }
        else if (kind && kind < 3 && (V.frame_kind >= 0 || !first)) pat = get(b, 1) ? get(b, 1) ? 1 : 2 : 3;
        { int sub = 15; if (kind == 1) sub = (pat & 1 ? 3 : 0) | (pat & 2 ? 12 : 0); else if (kind == 2) sub = (pat & 1 ? 5 : 0) | (pat & 2 ? 10 : 0); else if (kind == 3) { const int s = few(b, SUB[rate], 15); sub = s >> 3 | (s >> 1 & 2) | (s << 1 & 4) | (s << 3 & 8); } if (b->left < 0 || difference(b, x, y, k, kind, sub, q) < 0) return -1; } first = 0;
    } return b->left < 0 ? -1 : 0;
}

static int macro_i(Bits *b, int x, int y)
{
    const int w = V.mw, i = y * w + x; Cell *c = V.cell + i; int cb = code(b, CBPT), acp, q, p[4]; if (cb < 0) return -1;
    { const Cell *l = x ? c - 1 : 0, *u = y > V.top ? c - w : 0, *d = l && u ? u - 1 : 0; /* sub: which of the neighbours have numbers */
#define HAS(n, k) ((n) && (n)->sub[k] ? 1 : 0)
        const int l1 = HAS(l, 1), l3 = HAS(l, 3), t2 = HAS(u, 2), t3 = HAS(u, 3), lt = HAS(d, 3); p[0] = (lt == t2 ? l1 : t2) ^ (cb >> 5 & 1); p[1] = (t2 == t3 ? p[0] : t3) ^ (cb >> 4 & 1); p[2] = (l1 == p[0] ? l3 : p[0]) ^ (cb >> 3 & 1); p[3] = (p[0] == p[1] ? p[2] : p[1]) ^ (cb >> 2 & 1); }
    acp = V.rawac ? (int)get(b, 1) : V.acp[i]; if (V.cond == 3) c->over = V.rawover ? (int)get(b, 1) : V.over[i]; q = quant(b, x, y, 1); with(c, q); c->intra = 63;
    for (int k = 0; k < 6; k++) { const int has = k < 4 ? p[k] : cb >> (5 - k) & 1; c->sub[k] = has ? 15 : 0; if (alone(b, x, y, k, has, acp, q, 1) < 0) return -1; } return 0;
}
static int flip6(int c) { return (c >> 5 & 1) | (c >> 3 & 2) | (c >> 1 & 4) | (c << 1 & 8) | (c << 3 & 16) | (c << 5 & 32); } /* so that block 0 is bit 0 */
static int near(int x, int y, int k) { int n; return beside(x, y, k, 0, -1, &n) || beside(x, y, k, -1, 0, &n); }
static int macro_p(Bits *b, int x, int y)
{
    const int i = y * V.mw + x, four = V.rawtype ? (int)get(b, 1) : V.type4[i], skip = V.rawskip ? (int)get(b, 1) : V.skip[i]; Cell *c = V.cell + i; Mv d; int cb = 0, acp = 0, q, f; c->four = four; with(c, V.pq);
    if (!four) {
        f = skip ? 0 : vector(b, &d); if (f < 0) return -1; if (skip) d.x = d.y = 0;
        if (f & 2) { if (f & 1) { acp = get(b, 1); cb = code(b, CBPT + 1 + V.cbptab); if (cb < 0) return -1; q = quant(b, x, y, 1); } else { q = quant(b, x, y, 1); acp = get(b, 1); } with(c, q); c->intra = 63; return differences(b, x, y, flip6(cb), 63, acp, q); }
        d = plus(guess(b, x, y, -1, 0), d); for (int k = 0; k < 4; k++) c->v[k] = d; copy(V.past, x, y, d, 0); if (!(f & 1)) return b->left < 0 ? -1 : 0;
        cb = code(b, CBPT + 1 + V.cbptab); if (cb < 0) return -1; q = quant(b, x, y, 1); with(c, q); return differences(b, x, y, flip6(cb), 0, 0, q);
    }
    { int coded = 0, intra = 0; if (!skip) { cb = code(b, CBPT + 1 + V.cbptab); if (cb < 0) return -1; cb = flip6(cb); coded = cb & 48; }
        for (int k = 0; k < 4; k++) { f = 0; d.x = d.y = 0; if (cb >> k & 1) { f = vector(b, &d); if (f < 0) return -1; } if (f & 1) coded |= 1 << k; if (f & 2) { intra |= 1 << k; continue; } c->v[k] = plus(guess(b, x, y, k, 0), d); }
        { int n = 0; for (int k = 0; k < 4; k++) n += intra >> k & 1; if (n > 2) intra |= 48; } c->intra = intra;
        for (int k = 0; k < 4; k++) if (!(intra >> k & 1)) (V.bil ? soft : sharp)(V.past->d[0], V.st, V.ew, V.eh, x * 16 + (k & 1) * 8, y * 16 + (k >> 1) * 8, c->v[k], 8, V.cur->d[0] + (y * 16 + (k >> 1) * 8) * V.st + x * 16 + (k & 1) * 8, V.st, 0);
        if (!(intra & 16)) { joined(c, &d); d.x = halved(d.x); d.y = halved(d.y); colours(V.past, x, y, d, 0); c->cv = V.adv ? d : held(d, x, y, 8); }
        if (skip || (!coded && !intra)) return b->left < 0 ? -1 : 0; q = quant(b, x, y, 1); with(c, q); for (int k = 0; k < 6; k++) if (intra >> k & 1 && near(x, y, k)) { acp = get(b, 1); break; } return differences(b, x, y, coded, intra, acp, q); }
}
static Mv direct(int x, int y, int back) /* where the macroblock behind it went, for the time in between */
{
    const Mv m = V.moved[y * V.mw + x]; static const int inv[8] = { 256, 128, 85, 64, 51, 43, 37, 32 }; const int s = V.num * inv[V.den - 1] - (back ? 256 : 0), X = V.mw * 64 - 4 - x * 64, Y = V.mh * 64 - 4 - y * 64, u = -60 - x * 64, v = -60 - y * 64; Mv o; int a, e;
    if (V.quarter) { a = (m.x * s + 128) >> 8; e = (m.y * s + 128) >> 8; } else { a = 2 * ((m.x * s + 255) >> 9); e = 2 * ((m.y * s + 255) >> 9); } o.x = a < u ? u : a > X ? X : a; o.y = e < v ? v : e > Y ? Y : e; return o;
}
static int macro_b(Bits *b, int x, int y)
{
    const int i = y * V.mw + x, dir = V.rawtype ? (int)get(b, 1) : V.type4[i], skip = V.rawskip ? (int)get(b, 1) : V.skip[i]; Cell *c = V.cell + i; Mv d = { 0, 0 }, e = { 0, 0 }; int f = 1, kind = 2, cb, acp = 0, q; with(c, V.pq);
    if (!dir) { f = skip ? 0 : vector(b, &d); if (f < 0) return -1; if (f & 2) { if (f & 1) { acp = get(b, 1); cb = code(b, CBPT + 1 + V.cbptab); if (cb < 0) return -1; q = quant(b, x, y, 1); } else { cb = 0; q = quant(b, x, y, 1); acp = get(b, 1); } with(c, q); c->intra = 63; return differences(b, x, y, flip6(cb), 63, acp, q); }
        kind = get(b, 1) ? get(b, 1) ? 2 : V.num * 2 >= V.den ? 0 : 1 : V.num * 2 >= V.den ? 1 : 0; /* 0 forwards, 1 backwards, 2 both */
        if (kind == 2 && f & 1) { e = d; f = vector(b, &d); if (f < 0 || f & 2) return -1; { const Mv t = d; d = e; e = t; } } else if (kind == 2) e.x = e.y = 0; else if (!kind) { e = d; } }
    c->v[0] = dir || kind == 1 ? direct(x, y, 0) : plus(guess(b, x, y, -1, 0), e); c->v[1] = dir || !kind ? direct(x, y, 1) : plus(guess(b, x, y, -1, 1), d);
    if (kind != 1) copy(V.past, x, y, c->v[0], 0); if (kind) copy(V.next, x, y, c->v[1], kind == 2);
    if (skip || !(f & 1)) return b->left < 0 ? -1 : 0; cb = code(b, CBPT + 1 + V.cbptab); if (cb < 0) return -1; q = quant(b, x, y, 1); with(c, q); return differences(b, x, y, flip6(cb), 0, 0, q);
}

/* before the edges are smoothed: neighbours that both stand for themselves flow into each other */
static inline void flow(int16_t *p, int d, int odd) { const int a = p[-2 * d], b = p[-d], c = p[0], e = p[d], r = odd ? 3 : 4, s = 7 - r; p[-2 * d] = (7 * a + e + r) >> 3; p[-d] = (-a + 7 * b + c + e + s) >> 3; p[0] = (a + b + 7 * c - e + r) >> 3; p[d] = (a + 7 * e + s) >> 3; }
static void overlap(void)
{
    const int all = V.cond != 3;
    for (int c = 0; c < 3; c++) { const int st = V.st >> (c > 0), two = c ? 1 : 2, w = V.mw * two, h = V.mh * two;
#define AT(x, y) (V.cell + (y) / two * V.mw + (x) / two)
#define SELF(x, y) (AT(x, y)->intra >> (c ? 3 + c : ((y) & 1) * 2 + ((x) & 1)) & 1)
        for (int y = 0; y < h; y++) for (int x = 1; x < w; x++) if (SELF(x, y) && SELF(x - 1, y) && (all || (AT(x, y)->over && AT(x - 1, y)->over))) for (int i = 0; i < 8; i++) flow(V.res[c] + (y * 8 + i) * st + x * 8, 1, i & 1);
        for (int y = 1; y < h; y++) if (y % two || !V.cut[y / two]) for (int x = 0; x < w; x++) if (SELF(x, y) && SELF(x, y - 1) && (all || (AT(x, y)->over && AT(x, y - 1)->over))) for (int i = 0; i < 8; i++) flow(V.res[c] + y * 8 * st + x * 8 + i, st, i & 1);
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (SELF(x, y)) { const int16_t *q = V.res[c] + y * 8 * st + x * 8; uint8_t *o = V.cur->d[c] + y * 8 * st + x * 8; for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) o[i * st + j] = clip(q[i * st + j] + 128); } }
}
/* the edge between two blocks, four points of it. a: from point to point across it, d: along it */
static inline int soften(uint8_t *p, int a, int q)
{
    const int a0 = (2 * (p[-2 * a] - p[a]) - 5 * (p[-a] - p[0]) + 4) >> 3; int a1, a2, a3, d, c; if (far(a0) >= q) return 0; a1 = far((2 * (p[-4 * a] - p[-a]) - 5 * (p[-3 * a] - p[-2 * a]) + 4) >> 3); a2 = far((2 * (p[0] - p[3 * a]) - 5 * (p[a] - p[2 * a]) + 4) >> 3); a3 = a1 < a2 ? a1 : a2; if (a3 >= far(a0)) return 0;
    d = 5 * ((a0 < 0 ? -a3 : a3) - a0) / 8; c = (p[-a] - p[0]) / 2; if (!c) return 0; if (c > 0) d = d < 0 ? 0 : d > c ? c : d; else d = d > 0 ? 0 : d < c ? c : d; p[-a] -= d; p[0] += d; return 1;
}
static void edge(uint8_t *p, int a, int d) { if (soften(p + 2 * d, a, V.pq)) { soften(p, a, V.pq); soften(p + d, a, V.pq); soften(p + 3 * d, a, V.pq); } }
static int same(Mv a, Mv b) { return a.x == b.x && a.y == b.y; }
static void edges(void)
{
    const int p = V.type == P, all = !V.adv && V.cell->intra & 1; /* (all: Main has its own ways, 8.6.4.1) */
    for (int c = 0; c < 3; c++) { const int st = V.st >> (c > 0), two = c ? 1 : 2, w = V.mw * two, h = V.mh * two;
        for (int pass = 0; pass < 4; pass++) { const int flat = pass < 2, mid = pass & 1; if (mid && !p) continue; /* lines that lie, 8 apart; those between; the same for lines that stand */
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
                const Cell *m = AT(x, y); const int k = c ? 3 + c : (y & 1) * 2 + (x & 1); uint8_t *o = V.cur->d[c] + y * 8 * st + x * 8;
                if (mid) { if (!(m->kind[k] & (flat ? 1 : 2))) continue; for (int i = 0; i < 2; i++) if (m->sub[k] & (flat ? 5 << i : 3 << (2 * i))) { if (flat) edge(o + 4 * st + i * 4, st, 1); else edge(o + 4 + i * 4 * st, 1, st); } continue; }
                if (flat ? !y || (y % two == 0 && V.cut[y / two]) : !x) continue;
                { const int X = flat ? x : x - 1, Y = flat ? y - 1 : y, kn = c ? 3 + c : (Y & 1) * 2 + (X & 1); const Cell *n = AT(X, Y); int yes = !p || (m->intra >> k & 1) || (n->intra >> kn & 1) || !(c ? same(m->cv, n->cv) : same(m->v[k], n->v[kn])), ns = n->sub[kn], nk = n->kind[kn];
                    if (!yes && !V.adv) { if (!c && !flat && k == 3) { ns = n->sub[1]; nk = n->kind[1]; } if (nk == 3 || m->kind[k] == 3 || (all && !m->four)) yes = 1; }
                    for (int i = 0; i < 2; i++) if (yes || (flat ? (ns & 4 << i) | (m->sub[k] & 1 << i) : (ns & 2 << (2 * i)) | (m->sub[k] & 1 << (2 * i)))) { if (flat) edge(o + i * 4, st, 1); else edge(o + i * 4 * st, 1, st); } }
            } } }
}

/* the points of a picture that others build on, changed in place */
static void through(Shot *s, const uint8_t *y, const uint8_t *uv) { const size_t n = (size_t)V.st * V.mh * 16; for (int c = 0; c < 3; c++) { const uint8_t *t = c ? uv : y; uint8_t *p = s->d[c]; for (size_t i = 0; i < (c ? n / 4 : n); i++) p[i] = t[p[i]]; } }
static void as(Shot *s, int narrow) { uint8_t t[256]; if (s->narrow == narrow) return; for (int i = 0; i < 256; i++) t[i] = narrow ? ((i - 128) >> 1) + 128 : clip((i - 128) * 2 + 128); through(s, t, t); s->narrow = narrow; }
static void light(Shot *s)
{
    int a, o; uint8_t y[256], u[256]; if (!V.scale) { a = -64; o = 255 * 64 - V.shift * 128; if (V.shift > 31) o += 128 * 64; } else { a = V.scale + 32; o = V.shift > 31 ? V.shift * 64 - 4096 : V.shift * 64; }
    for (int i = 0; i < 256; i++) { y[i] = clip((a * i + o + 32) >> 6); u[i] = clip((a * (i - 128) + 128 * 64 + 32) >> 6); } through(s, y, u);
}

static void quantisers(Bits *b) /* VOPDQUANT */
{
    if (V.dquant == 2) { V.dq = 1; V.dqedge = 15; } else { static const uint8_t two[4] = { 3, 6, 12, 9 }; if (!get(b, 1)) return; { const int p = get(b, 2); V.dq = 1; if (!p) V.dqedge = 15; else if (p == 1) V.dqedge = two[get(b, 2)]; else if (p == 2) V.dqedge = 1 << get(b, 2); else { V.dq = 2; V.dqbi = get(b, 1); if (!V.dqbi) return; } } }
    { const int d = get(b, 3); V.alt = d == 7 ? (int)get(b, 5) : V.pq + d + 1; }
}
static int acset(Bits *b) { return get(b, 1) ? 1 + get(b, 1) : 0; }
/* what a picture says about itself. −1: can't be read */
static int header(Bits *b)
{
    int again = 0; V.dq = V.dqbi = V.dqedge = V.half = V.cond = V.lum = V.narrow = V.range = 0; V.rawskip = V.rawtype = V.rawac = V.rawover = 0;
    if (V.adv) {
        if (V.lace && get(b, 1)) return -1; V.type = (const int[]){ P, B, I, BI, SKIP }[ones(b, 4)]; if (V.count && V.type != SKIP) get(b, 8); if (V.pull) { if (!V.lace || V.psf) again = get(b, 2); else { get(b, 1); again = get(b, 1); } }
        if (V.pan && get(b, 1)) for (int i = (V.lace && !V.psf ? 2 : 1) + again; i > 0; i--) { get(b, 32); get(b, 32); } if (V.type == SKIP) return 0; V.round = get(b, 1); if (V.lace) get(b, 1); if (V.interp) get(b, 1);
    } else { if (V.interp) get(b, 1); get(b, 2); if (V.reduce) V.narrow = get(b, 1); V.type = get(b, 1) ? P : !V.maxb ? I : get(b, 1) ? I : B; }
    if (V.type == B) { static const uint8_t sh[7][2] = { { 1, 2 }, { 1, 3 }, { 2, 3 }, { 1, 4 }, { 3, 4 }, { 1, 5 }, { 2, 5 } }, lo[14][2] = { { 3, 5 }, { 4, 5 }, { 1, 6 }, { 5, 6 }, { 1, 7 }, { 2, 7 }, { 3, 7 }, { 4, 7 }, { 5, 7 }, { 6, 7 }, { 1, 8 }, { 3, 8 }, { 5, 8 }, { 7, 8 } }; const int f = get(b, 3), g = f == 7 ? (int)get(b, 4) : 0; if (f == 7 && g == 15 && !V.adv) V.type = BI; else if (f == 7 && g > 13) return -1; else { V.num = f < 7 ? sh[f][0] : lo[g][0]; V.den = f < 7 ? sh[f][1] : lo[g][1]; } }
    if (!V.adv) { if (V.type == I || V.type == BI) { get(b, 7); V.round = 1; } else if (V.type == P) V.round ^= 1; }
    V.pqi = get(b, 5); if (!V.pqi) return -1; if (V.pqi <= 8) V.half = get(b, 1); V.uniform = V.quant == 1 ? (int)get(b, 1) : V.quant ? V.quant == 3 : V.pqi <= 8; V.pq = V.quant || V.pqi < 9 ? V.pqi : V.pqi < 29 ? V.pqi - 3 : V.pqi * 2 - 31;
    if (V.adv && V.post) get(b, 2); if (V.far && (!V.adv || V.type == P || V.type == B)) V.range = ones(b, 3); if (V.multi && (V.type == I || V.type == P) && get(b, 2)) return -1;
    if (V.type == I || V.type == BI) {
        if (V.adv) { V.rawac = plane(b, V.acp); if (V.overlap && V.pq <= 8) { V.cond = get(b, 1) ? 2 + get(b, 1) : 0; if (V.cond == 3) V.rawover = plane(b, V.over); } } else V.rawac = 1;
    } else {
        int m; V.quarter = V.bil = 0; if (V.type == P) { m = zeros(b, 3); if (m == 3 && get(b, 1)) { V.lum = 1; m = 0; while (m < 3 && !get(b, 1)) m++; V.scale = get(b, 6); V.shift = get(b, 6); } /* 0…3: one vector and soft, one vector, half points, four */ if (V.pq <= 12) m = (const int[]){ 1, 3, 2, 0 }[m]; } else m = get(b, 1);
        V.quarter = m & 1; V.bil = !m; if (V.type == B) V.rawtype = plane(b, V.type4); else if (m == 3) V.rawtype = plane(b, V.type4); else ZERO(V.type4, V.mw * V.mh); V.rawskip = plane(b, V.skip); V.mvtab = get(b, 2); V.cbptab = get(b, 2);
        if (V.dquant) quantisers(b); V.frame_kind = 0; if (V.vary) V.frame_kind = get(b, 1) ? (int)get(b, 2) : -1;
    }
    { const int c = acset(b), y = V.type == I || V.type == BI ? acset(b) : c; static const uint8_t S[3] = { 2, 0, 4 }; V.set[1] = (c || V.pqi > 8 ? S[c] : 6) + 1; V.set[0] = y || V.pqi > 8 ? S[y] : 6; V.dctab = get(b, 1); }
    if (V.adv && V.dquant && (V.type == I || V.type == BI)) quantisers(b); if (V.dq && !(V.dq == 2 && !V.dqbi) && (V.alt < 1 || V.alt > 31)) return -1;
    return b->left < 0 ? -1 : 0;
}
static void rows(Bits *b, int y, int end) /* lines of macroblocks */
{
    V.lsz = 0; V.top = y; for (; y < end; y++) {
        for (int x = 0; x < V.mw; x++) if (b->left < 0 || (V.type == P ? macro_p(b, x, y) : V.type == B ? macro_b(b, x, y) : macro_i(b, x, y)) < 0) { /* damaged: from here on like the picture before */
            const Mv z = { 0, 0 }; const int t = V.type; V.bad++; for (; y < end; y++, x = 0) for (; x < V.mw; x++) { ZERO(V.cell + y * V.mw + x, sizeof(Cell)); if (V.past || V.next) { V.type = P; copy(V.past ? V.past : V.next, x, y, z, 0); V.type = t; } } return; }
        if (!V.adv && V.sync && y + 1 < end && (V.type == I || V.type == P) && !get(b, 1)) { skip(b, b->left & 7); get(b, 16); for (int i = get(b, 8) == 0xAB ? 11 : 5; i > 0; i--) get(b, 8); } /* a mark in case of damage */
    }
}

static void sequence(Bits *b) /* Advanced: what holds for the whole video */
{
    int w, h; V.ok = 0; if (get(b, 2) != 3) return; get(b, 3); if (get(b, 2) != 1) return; get(b, 8); V.post = get(b, 1); w = 2 * get(b, 12) + 2; h = 2 * get(b, 12) + 2; V.pull = get(b, 1); V.lace = get(b, 1); V.count = get(b, 1); V.interp = get(b, 1); skip(b, 1); V.psf = get(b, 1);
    if (get(b, 1)) { get(b, 28); if (get(b, 1) && get(b, 4) == 15) get(b, 16); if (get(b, 1)) { if (get(b, 1)) get(b, 16); else get(b, 12); } if (get(b, 1)) get(b, 24); } V.leaky = 0; if (get(b, 1)) { V.leaky = get(b, 5); get(b, 8); for (int i = 0; i < V.leaky; i++) get(b, 32); }
    if ((w + 15) >> 4 != V.mw || (h + 15) >> 4 != V.mh) return; V.ew = w; V.eh = h; V.ok = b->left >= 0;
}
static void entry(Bits *b)
{
    if (!V.ok) return; get(b, 2); V.pan = get(b, 1); get(b, 1); V.filter = get(b, 1); V.fast = get(b, 1); V.far = get(b, 1); V.dquant = get(b, 2); V.vary = get(b, 1); V.overlap = get(b, 1); V.quant = get(b, 2); for (int i = 0; i < V.leaky; i++) get(b, 8);
    if (get(b, 1)) { V.ew = 2 * get(b, 12) + 2; V.eh = 2 * get(b, 12) + 2; if ((V.ew + 15) >> 4 != V.mw || (V.eh + 15) >> 4 != V.mh) V.ok = 0; } if (V.far) get(b, 1); V.mapy = get(b, 1) ? 9 + get(b, 3) : 0; V.mapuv = get(b, 1) ? 9 + get(b, 3) : 0; if (b->left < 0) V.ok = 0;
}
int vc1_open(int w, int h, const uint8_t *head, size_t n, int adv, void *(*keep)(size_t))
{
    const int mw = (w + 15) >> 4, mh = (h + 15) >> 4; uint8_t *p; ZERO(&V, sizeof(V)); build(); if (w < 1 || h < 1 || w > 8190 || h > 8190) return -1; V.w = w; V.h = h; V.mw = mw; V.mh = mh; V.st = mw * 16; V.adv = adv; V.ew = mw * 16; V.eh = mh * 16;
    { const size_t y = (size_t)mw * mh * 256, i = (size_t)mw * mh; p = keep(3 * (y * 3 / 2) + y * 3 + i * (sizeof(Cell) + 4 + 4) + mh + (size_t)w * h * 2 + 1024); for (int k = 0; k < 3; k++) { V.shot[k].d[0] = p; V.shot[k].d[1] = p + y; V.shot[k].d[2] = p + y + y / 4; __builtin_memset(p, 16, y); __builtin_memset(p + y, 128, y / 2); p += y * 3 / 2; }
      V.res[0] = (int16_t *)p; V.res[1] = V.res[0] + y; V.res[2] = V.res[1] + y / 4; p += y * 3; V.cell = (Cell *)p; p += i * sizeof(Cell); V.moved = (Mv *)(((uintptr_t)p + 3) & ~(uintptr_t)3); p = (uint8_t *)(V.moved + i); V.skip = p; V.type4 = p + i; V.acp = p + 2 * i; V.over = p + 3 * i; V.cut = p + 4 * i; V.made = V.cut + mh; }
    if (!adv) { Bits b; int pr; if (n < 4) return -1; bits(&b, head, 4); pr = get(&b, 4); if (pr != 0 && pr != 4) return -1; get(&b, 8); V.filter = get(&b, 1); if (get(&b, 1)) return -1; V.multi = get(&b, 1); if (!get(&b, 1)) return -1; V.fast = get(&b, 1); V.far = get(&b, 1); V.dquant = get(&b, 2); V.vary = get(&b, 1); if (get(&b, 1)) return -1; V.overlap = get(&b, 1); V.sync = get(&b, 1); V.reduce = get(&b, 1); V.maxb = get(&b, 3); V.quant = get(&b, 2); V.interp = get(&b, 1); V.ok = 1; return 0; }
    vc1((uint8_t *)head, n, -1); return V.ok ? 0 : -1;
}
static int show(const Shot *s)
{
    uint8_t *o = V.made, t[2][256]; for (int k = 0; k < 2; k++) { const int r = k ? V.mapuv : V.mapy; for (int i = 0; i < 256; i++) t[k][i] = s->narrow ? clip(i * 2 - 128) : r ? clip((((i - 128) * r + 4) >> 3) + 128) : i; }
    for (int c = 0; c < 3; c++) { const int w = c ? (V.w + 1) >> 1 : V.w, h = c ? (V.h + 1) >> 1 : V.h, st = V.st >> (c > 0); if (s->narrow || (c ? V.mapuv : V.mapy)) { for (int y = 0; y < h; y++, o += w) for (int x = 0; x < w; x++) o[x] = t[c > 0][s->d[c][y * st + x]]; } else for (int y = 0; y < h; y++, o += w) CPY(o, s->d[c] + y * st, w); } V.out = s->id; return 1;
}
uint8_t *vc1_made(int *id, int *bad) { *id = V.out; *bad = V.bad; return V.made; }
int vc1_last(void) { if (!V.held) return 0; V.held = 0; return show(V.next); } /* at the end: the one that still waits */

/* the parts of a packet (Advanced): 0 0 1 and what it is; inside, 0 0 3 stands for 0 0. Returns where the next one begins */
static size_t part(uint8_t *s, size_t n, size_t p, int *kind, Bits *b)
{
    size_t e, o; if (p + 4 <= n && !s[p] && !s[p + 1] && s[p + 2] == 1) { *kind = s[p + 3]; p += 4; } else *kind = p ? 0 : 0x0D; for (e = p; e + 3 < n && !(!s[e] && !s[e + 1] && s[e + 2] == 1); e++) {} if (e + 3 >= n) e = n;
    { int z = 0; o = p; for (size_t i = p; i < e; i++) { if (z > 1 && s[i] == 3 && i + 1 < e && s[i + 1] < 4) { z = 0; continue; } z = s[i] ? 0 : z + 1; s[o++] = s[i]; } } bits(b, s + p, (int)(o - p)); return e;
}
/* one picture of the file. id: comes back with it. 1: there is a picture to show (perhaps another), 0: not yet, −1: this can't be read */
int vc1(uint8_t *s, size_t n, int id)
{
    Bits b, c; size_t p = 0, q; int kind = 0, r = 0, y = 0; V.bad = 0; if (V.adv) { for (;;) { p = part(s, n, p, &kind, &b); if (kind == 0x0F) sequence(&b); else if (kind == 0x0E) entry(&b); else if (kind == 0x0D && id >= 0) break; if (p >= n) return id < 0 ? 0 : -1; } } else bits(&b, s, (int)n);
    if (id < 0) return 0; if (!V.ok) return -1; if (!V.adv && n < 2) V.type = SKIP; else if (header(&b) < 0) return -1;
    if ((V.type == P || V.type == SKIP) && !V.have) return -1; if (V.type == B && V.have < 2) return 0;
    if (V.type == SKIP) { if (V.adv || V.maxb) { Shot *t = V.past ? V.past : &V.shot[V.next == V.shot]; if (V.held) r = show(V.next); t->narrow = V.next->narrow; for (int k = 0; k < 3; k++) CPY(t->d[k], V.next->d[k], (size_t)V.st * V.mh * 16 >> (k ? 2 : 0)); ZERO(V.moved, V.mw * V.mh * 4); V.past = V.next; V.next = t; V.have = 2; V.next->id = id; V.held = 1; return r; } V.next->id = id; return show(V.next); }
    if (V.type == P || V.type == I) { if (V.held && (V.adv || V.maxb)) r = show(V.next); V.held = 0; V.past = V.next; V.cur = &V.shot[V.past == V.shot]; } else { V.cur = V.shot; for (int k = 0; k < 3; k++) if (&V.shot[k] != V.past && &V.shot[k] != V.next) V.cur = &V.shot[k]; }
    V.cur->id = id; V.cur->narrow = V.narrow; if (V.type == P || V.type == B) as(V.past, V.narrow); if (V.type == P && V.lum) light(V.past);
    ZERO(V.cell, V.mw * V.mh * sizeof(Cell)); ZERO(V.cut, V.mh); V.smooth = V.overlap && V.type != B && (V.pq >= 9 || (V.adv && V.cond)); if (V.pq >= 9) V.cond = 0;
    for (;;) { int end = V.mh, next = 0; if (V.adv) for (q = p; q < n;) { q = part(s, n, q, &kind, &c); if (kind == 0x0B) { next = get(&c, 9); if (get(&c, 1) && header(&c) < 0) next = 0; if (next <= y || next >= V.mh) { next = 0; continue; } end = next; break; } } rows(&b, y, end); if (!next) break; V.cut[next] = 1; y = next; p = q; b = c; }
    V.top = 0; if (V.smooth) overlap(); if (V.filter) edges();
    if (V.type == B || V.type == BI) return show(V.cur);
    for (int i = 0; i < V.mw * V.mh; i++) { Mv m = { 0, 0 }; const Cell *k = V.cell + i; if (V.type == P) { if (k->four) joined(k, &m); else if (!(k->intra & 1)) m = k->v[0]; } if (!V.adv) { const int x = i % V.mw * 8 + (m.x >> 2), z = i / V.mw * 8 + (m.y >> 2); if (x < -8) m.x -= (x + 8) * 4; else if (x > V.mw * 8) m.x -= (x - V.mw * 8) * 4; if (z < -8) m.y -= (z + 8) * 4; else if (z > V.mh * 8) m.y -= (z - V.mh * 8) * 4; } V.moved[i] = m; }
    V.next = V.cur; if (V.have < 2) V.have++; if (!V.adv && !V.maxb) return show(V.cur); V.held = 1; return r;
}
