/* VP6 (On2; old Flash videos), for StageWall's own converter. Written after On2's description of the format and NihAV's decoder of it (Kostya Shishkov, MIT: the
 * tables are from there). Copyright (C) 2027 Clinton Due. Transparency (VP6A) is a second video beside the first: each has its own decoder */
#include "own.h"
#include "own_wave.h"
#include "vp6_tables.h"
#define ABS(x) ((x) < 0 ? -(x) : (x))
#define CL(v) ((v) < 0 ? 0 : (v) > 255 ? 255 : (v))
typedef struct { const uint8_t *p, *e; uint64_t v; int n; uint32_t r; } Rc; /* bits with a chance. v: what is left, at the top; n: how many of it are real; r: 128…255 */
static void rc(Rc *c, const uint8_t *p, const uint8_t *e) { c->p = p; c->e = e; c->v = 0; c->n = 0; c->r = 255; }
static inline int yes(Rc *c, int p)
{
    const uint32_t s = 1 + (((c->r - 1) * p) >> 8); int b, k; if (c->n < 16) while (c->n <= 48) { if (c->p < c->e) c->v |= (uint64_t)*c->p << (56 - c->n); c->p++; c->n += 8; }
    b = (c->v >> 56) >= s; if (b) { c->v -= (uint64_t)s << 56; c->r -= s; } else c->r = s; k = __builtin_clz(c->r) - 24; c->r <<= k; c->v <<= k; c->n -= k; return b;
}
static int num(Rc *c, int n) { int v = 0; while (n--) v = v * 2 + yes(c, 128); return v; }
static int chance(Rc *c) { const int v = num(c, 7); return v ? v * 2 : 1; }

typedef struct { int16_t x, y; } Mv;
typedef struct { uint16_t code[12]; uint8_t len[12]; } Huff;
enum { NOMV, INTRA, MV, NEAREST, NEAR, GNOMV, GMV, FOUR, GNEAREST, GNEAR }; /* what a macroblock is made from */
static struct {
    int ok, mw, mh, w, h, flip, ver, prof, lace, out, loop, pm, aut, cubic, alpha, have; uint32_t var, far;
    uint8_t nz[2], sign[2], raw[2][8], tree[2][7], dcv[2][11], ac[2][3][6][11], dct[2][3][5], sent[3][20], mode[3][10][10], zr[2][14]; uint8_t order[64], zig[64];
    Huff hdc[2], hac[2][3][4], hzr[2]; uint8_t *pic[3], *cur, *prev, *gold, *made, *type; Mv *mv; uint8_t *top[3]; int16_t *tdc[3]; uint8_t *tref[2];
} V;
static const uint8_t ZZ[64] = { 0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 };
#define ST (V.mw * 16)
static uint8_t *plane(uint8_t *f, int p, int *st) { *st = p ? V.mw * 8 : V.mw * 16; return f + (p > 0) * (size_t)V.mw * V.mh * 256 + (p > 1) * (size_t)V.mw * V.mh * 64; }

int vp6_open(int w, int h, const uint8_t *s, size_t n, void *(*keep)(size_t)) /* about: how many macroblocks wide and high, 1: from the bottom up */
{
    ZERO(&V, sizeof(V)); if (n < 3) return -1; V.mw = s[0]; V.mh = s[1]; V.flip = s[2]; V.w = w; V.h = h; if (!V.mw || !V.mh || w > ST || h > V.mh * 16 || w < 1 || h < 1) return -1;
    { const size_t mb = (size_t)V.mw * V.mh, f = mb * 384; uint8_t *q = keep(4 * f + w * 4 + 64 + mb * 5 + V.mw * 32 + 256); for (int i = 0; i < 3; i++, q += f) V.pic[i] = q; V.made = q; q += f + w * 2 + 32; q = (uint8_t *)(((uintptr_t)q + 15) & ~(uintptr_t)15); V.mv = (Mv *)q; q += mb * 4;
      for (int p = 0; p < 3; p++) { V.tdc[p] = (int16_t *)q; q += V.mw * 4; } V.type = q; q += mb; for (int p = 0; p < 3; p++) { V.top[p] = q; q += V.mw * 2; } for (int p = 0; p < 2; p++) { V.tref[p] = q; q += V.mw * 2; } }
    V.cur = V.pic[0]; V.prev = V.pic[1]; V.gold = V.pic[2]; V.ok = 1; return 0;
}
static void scan(const uint8_t *o) { int k = 1; if (o != V.order) CPY(V.order, o, 64); V.zig[0] = 0; for (int b = 0; b < 16; b++) for (int i = 1; i < 64; i++) if (V.order[i] == b) V.zig[k++] = ZZ[i]; }
static void plain(const uint8_t *o) { CPY(V.order, o, 64); CPY(V.zig, ZZ, 64); }

/* codes for n things, from how heavy each is */
static int both(int a, int b) { const int w = a * b >> 8; return w ? w : 1; }
typedef struct { int w; int8_t sym; int8_t a, b; } Node;
static void walk(Huff *h, const Node *t, int i, int code, int len) { if (t[i].sym >= 0) { h->code[t[i].sym] = code; h->len[t[i].sym] = len; } else { walk(h, t, t[i].a, code * 2, len + 1); walk(h, t, t[i].b, code * 2 + 1, len + 1); } }
static void tree(Huff *h, const int *w, int n)
{
    Node t[24]; int c = 0, low = 0;
    for (int i = n - 1; i >= 0; i--) { int p = c; for (int k = 0; k < c; k++) if (t[k].w > w[i]) { p = k; break; } for (int k = c; k > p; k--) t[k] = t[k - 1]; t[p] = (Node){ w[i], i, 0, 0 }; c++; }
    for (int i = 1; i < n; i++) { const Node q = { t[low].w + t[low + 1].w, -1, low, low + 1 }; int p; low += 2; p = low; while (p < c && t[p].w < q.w) p++; for (int k = c; k > p; k--) t[k] = t[k - 1]; t[p] = q; c++; }
    ZERO(h, sizeof(*h)); walk(h, t, c - 1, 0, 0);
}
#define NO(p) (255 - (p))
static void tokens(Huff *h, const uint8_t *p)
{
    int w[12]; const int lv = both(NO(p[0]), NO(p[2])), two = both(lv, p[3]), hl = both(lv, NO(p[3])), r34 = both(two, NO(p[4])), c1 = both(hl, p[6]), c34 = both(hl, NO(p[6])), c3 = both(c34, p[8]), c4 = both(c34, NO(p[8]));
    w[11] = both(p[0], p[1]); w[0] = both(p[0], NO(p[1])); w[1] = both(NO(p[0]), p[2]); w[2] = both(two, p[4]); w[3] = both(r34, p[5]); w[4] = both(r34, NO(p[5])); w[5] = both(c1, p[7]); w[6] = both(c1, NO(p[7])); w[7] = both(c3, p[9]); w[8] = both(c3, NO(p[9])); w[9] = both(c4, p[10]); w[10] = both(c4, NO(p[10])); tree(h, w, 12);
}
static void zeros(Huff *h, const uint8_t *p)
{
    int w[9], r = both(p[0], p[1]); w[0] = both(r, p[2]); w[1] = both(r, NO(p[2])); r = both(p[0], NO(p[1])); w[2] = both(r, p[3]); w[3] = both(r, NO(p[3])); r = both(NO(p[0]), p[4]); w[8] = both(NO(p[0]), NO(p[4]));
    { const int a = both(r, p[5]), b = both(r, NO(p[5])); w[4] = both(a, p[6]); w[5] = both(a, NO(p[6])); w[6] = both(b, p[7]); w[7] = both(b, NO(p[7])); } tree(h, w, 9);
}
static int huff(Bits *b, const Huff *h) { int i; fill(b); for (i = 0; i < 12; i++) if (h->len[i] && b->v >> (64 - h->len[i]) == h->code[i]) { skip(b, h->len[i]); return i; } b->left = -1; return 11; }

/* the 64 numbers of a block. → how far they go. ctx: 0…2 of its neighbours have a first number */
typedef struct { Rc *c; Bits *b; int dcq, acq, dz[2], az[2]; } In;
static const uint8_t BASE[6] = { 5, 7, 11, 19, 35, 67 }, MORE[6] = { 1, 2, 3, 4, 5, 11 };
static int token(Rc *c, const uint8_t *p, int p34, const uint8_t *val, int dc, int may) /* 4242: no more */
{
    int v; if (may && !yes(c, p[0])) return dc || yes(c, p[1]) ? 0 : 4242;
    if (!yes(c, p[2])) v = 1; else if (!yes(c, p[3])) v = !yes(c, p[4]) ? 2 : 3 + yes(c, p34);
    else { const int k = !yes(c, val[6]) ? yes(c, val[7]) : !yes(c, val[8]) ? 2 + yes(c, val[9]) : 4 + yes(c, val[10]); int a = 0; for (const uint8_t *q = ADDP[k]; *q != 128; q++) a = a * 2 + yes(c, *q); v = BASE[k] + a; }
    return yes(c, 128) ? -v : v;
}
static int bytree(In *in, int16_t *o, int pl, int ctx)
{
    Rc *c = in->c; int v = token(c, V.dct[pl][ctx], V.dcv[pl][5], V.dcv[pl], 1, 1), i = 1, last = v; o[0] = v;
    while (i < 64) { const uint8_t *p = V.ac[pl][ABS(last) > 1 ? 2 : ABS(last)][BAND[i]]; v = token(c, p, p[5], p, 0, i == 1 || last); if (v == 4242) break; o[V.zig[i]] = v * in->acq; last = v; i++;
        if (!v) { const uint8_t *z = V.zr[i >= 7]; int n; if (!yes(c, z[0])) n = !yes(c, z[1]) ? yes(c, z[2]) : 2 + yes(c, z[3]); else if (!yes(c, z[4])) n = !yes(c, z[5]) ? 4 + yes(c, z[6]) : 6 + yes(c, z[7]); else { n = 8; for (int k = 0; k < 6; k++) n += yes(c, z[8 + k]) << k; } i += n; if (i > 64) i = 64; } }
    return i;
}
static int run(Bits *b) { int v = get(b, 2); return v < 2 ? v : v == 2 ? 2 + get(b, 2) : get(b, 1) ? 10 + get(b, 6) : 6 + get(b, 2); }
static int value(Bits *b, const Huff *h) { int t = huff(b, h); if (!t) return 0; if (t == 11) return 4242; if (t > 4) { const int k = t - 5; t = BASE[k] + get(b, MORE[k]); } return get(b, 1) ? -t : t; }
static int bycode(In *in, int16_t *o, int pl)
{
    Bits *b = in->b; int last = 0, i = 1; if (in->dz[pl]) in->dz[pl]--; else { const int v = value(b, &V.hdc[pl]); if (v == 4242) return b->left < 0 ? -1 : 0; o[0] = last = v; if (!v) in->dz[pl] = run(b); }
    if (in->az[pl]) { in->az[pl]--; return 0; }
    while (i < 64) { const int q = BAND[i] > 3 ? 3 : BAND[i], v = value(b, &V.hac[pl][ABS(last) > 1 ? 2 : ABS(last)][q]); if (v == 4242) { if (i == 1) in->az[pl] = run(b); break; } o[V.zig[i]] = v * in->acq; last = v; i++; if (!v) { int n = huff(b, &V.hzr[i >= 7]); if (n > 7) n = 8 + get(b, 6); i += n; if (i > 64) i = 64; } }
    return b->left < -64 ? -1 : i;
}
#define M16(a, b) ((int32_t)((uint32_t)(a) * (uint32_t)(b)) >> 16)
static inline void eight(const int32_t *s, int k, int32_t *d, int add, int sh)
{
    const int32_t a = M16(64277, s[k]) + M16(12785, s[7 * k]), b = M16(12785, s[k]) - M16(64277, s[7 * k]), c = M16(54491, s[3 * k]) + M16(36410, s[5 * k]), e = M16(54491, s[5 * k]) - M16(36410, s[3 * k]), a1 = M16(46341, a - c), b1 = M16(46341, b - e), c1 = a + c, d1 = b + e,
        x = M16(46341, s[0] + s[4 * k]) + add, y = M16(46341, s[0] - s[4 * k]) + add, g = M16(60547, s[2 * k]) + M16(25080, s[6 * k]), h = M16(25080, s[2 * k]) - M16(60547, s[6 * k]), e1 = x - g, g1 = x + g, a2 = y + a1, f1 = y - a1, b2 = b1 - h, h1 = b1 + h;
    d[0] = (g1 + c1) >> sh; d[7 * k] = (g1 - c1) >> sh; d[k] = (a2 + h1) >> sh; d[2 * k] = (a2 - h1) >> sh; d[3 * k] = (e1 + d1) >> sh; d[4 * k] = (e1 - d1) >> sh; d[5 * k] = (f1 + b2) >> sh; d[6 * k] = (f1 - b2) >> sh;
}
static void points(const int16_t *c, uint8_t *o, ptrdiff_t st, int intra, int more)
{
    int32_t t[64]; if (!more) { const int d = (M16(46341, M16(46341, c[0])) + 8) >> 4; for (int i = 0; i < 64; i++) t[i] = d; } else { for (int i = 0; i < 64; i++) t[i] = c[i]; for (int i = 0; i < 8; i++) eight(t + i * 8, 1, t + i * 8, 0, 0); for (int i = 0; i < 64; i++) t[i] = (int16_t)t[i]; for (int i = 0; i < 8; i++) eight(t + i, 8, t + i, 8, 4); }
    for (int y = 0; y < 8; y++, o += st) for (int x = 0; x < 8; x++) { const int v = t[y * 8 + x] + (intra ? 128 : o[x]); o[x] = CL(v); }
}
static void soft(uint8_t *q, int step, int st, int lim)
{
    for (int i = 0; i < 12; i++, q += st) { int d = (q[-2 * step] - q[step] + 3 * (q[0] - q[-step]) + 4) >> 3; const int a = ABS(d); if (a >= 2 * lim) continue; if (a >= lim) d = d < 0 ? -d - 2 * lim : -d + 2 * lim; { const int u = q[-step] + d, v = q[0] - d; q[-step] = CL(u); q[0] = CL(v); } }
}
/* 8 × 8 points from an earlier picture */
static void from(const uint8_t *f, uint8_t *dst, int p, int x, int y, Mv m, int lim)
{
    uint8_t b[16 * 16]; int st; const uint8_t *s = plane((uint8_t *)f, p, &st); uint8_t *o = plane(dst, p, &st) + (size_t)y * st + x; const int W = st, H = V.mh * (p ? 8 : 16), sh = p ? 3 : 2, sx = m.x >> sh, sy = m.y >> sh, mx = p ? m.x & 7 : (m.x & 3) * 2, my = p ? m.y & 7 : (m.y & 3) * 2, X = x + sx - 2, Y = y + sy - 2, tx = m.x / (1 << sh), ty = m.y / (1 << sh); int cubic = 0;
    if (X >= 0 && Y >= 0 && X + 12 <= W && Y + 12 <= H) for (int j = 0; j < 12; j++) CPY(b + j * 16, s + (size_t)(Y + j) * st + X, 12); else for (int j = 0; j < 12; j++) { int a = Y + j; a = a < 0 ? 0 : a >= H ? H - 1 : a; for (int i = 0; i < 12; i++) { int c = X + i; c = c < 0 ? 0 : c >= W ? W - 1 : c; b[j * 16 + i] = s[(size_t)a * st + c]; } }
    if (V.loop) { if (tx & 7) soft(b + 2 + 8 - (sx & 7), 1, 16, lim); if (ty & 7) soft(b + (2 + 8 - (sy & 7)) * 16, 16, 1, lim); }
    { const uint8_t *q = b + 34; if (!mx && !my) { for (int j = 0; j < 8; j++) CPY(o + (size_t)j * st, q + j * 16, 8); return; }
      if (!p) { cubic = V.prof && !V.aut && V.cubic; if (V.prof && V.aut) { if (ABS(m.x) <= V.far && ABS(m.y) <= V.far) { const uint8_t *r = q + (m.x < 0 && mx) + 16 * (m.y < 0 && my); uint32_t a = 0, c = 0; for (int j = 0; j < 8; j += 2) for (int i = 0; i < 8; i += 2) { const int v = r[j * 16 + i]; a += v; c += v * v; } if ((uint16_t)((c * 16 - a * a) >> 8) >= V.var) cubic = 1; } } }
      if (!cubic) { for (int j = 0; j < 8; j++, o += st, q += 16) for (int i = 0; i < 8; i++) { const int u = (q[i] * (8 - mx) + q[i + 1] * mx + 4) >> 3, v = (q[i + 16] * (8 - mx) + q[i + 17] * mx + 4) >> 3; o[i] = (u * (8 - my) + v * my + 4) >> 3; } return; }
      { const int16_t *h = CUBIC[V.alpha][mx], *v = CUBIC[V.alpha][my]; uint8_t t[11 * 8]; q -= 16; for (int j = 0; j < 11; j++, q += 16) for (int i = 0; i < 8; i++) { if (h[1] == 128) t[j * 8 + i] = q[i]; else { const int a = (q[i - 1] * h[0] + q[i] * h[1] + q[i + 1] * h[2] + q[i + 2] * h[3] + 64) >> 7; t[j * 8 + i] = CL(a); } }
        for (int j = 0; j < 8; j++, o += st) for (int i = 0; i < 8; i++) { const uint8_t *r = t + (j + 1) * 8 + i; if (v[1] == 128) o[i] = r[0]; else { const int a = (r[-8] * v[0] + r[0] * v[1] + r[8] * v[2] + r[16] * v[3] + 64) >> 7; o[i] = CL(a); } } } }
}
static int way(Rc *c, int k) { int v; const uint8_t *t = V.tree[k], *r = V.raw[k]; if (!yes(c, V.nz[k])) v = !yes(c, t[0]) ? !yes(c, t[1]) ? yes(c, t[2]) : 2 + yes(c, t[3]) : !yes(c, t[4]) ? 4 + yes(c, t[5]) : 6 + yes(c, t[6]); else { static const uint8_t O[7] = { 0, 1, 2, 7, 6, 5, 4 }; v = 0; for (int i = 0; i < 7; i++) v |= yes(c, r[O[i]]) << O[i]; if (v & 0xF0) v |= yes(c, r[3]) << 3; else v |= 8; } return v && yes(c, V.sign[k]) ? -v : v; }
#define GOLD(t) ((t) == GNOMV || (t) == GMV || (t) > FOUR)
#define REF(t) ((t) == INTRA ? 0 : GOLD(t) ? 2 : 1)
static int near(int x, int y, int ref, Mv *o) /* → how many; o: nearest, next, where a new one starts from */
{
    static const int8_t P[12][2] = { { -1, 0 }, { 0, -1 }, { -1, -1 }, { -1, 1 }, { -2, 0 }, { 0, -2 }, { -1, -2 }, { -2, -1 }, { -2, 1 }, { -1, 2 }, { -2, -2 }, { -2, 2 } }; int n = 0; ZERO(o, 12);
    for (int i = 0; i < 12; i++) { const int a = y + P[i][0], b = x + P[i][1], k = a * V.mw + b; if (a < 0 || b < 0 || b >= V.mw) continue; { const Mv m = V.mv[k]; if (REF(V.type[k]) != ref || (!m.x && !m.y)) continue; if (!n) { o[0] = m; n = 1; if (i < 2) o[2] = m; } else if (m.x != o[0].x || m.y != o[0].y) { o[1] = m; return 2; } } }
    return n;
}
static int share(int a, int all) { return 255 * a / (1 + all); }
static void modes(Rc *c)
{
    for (int k = 0; k < 3; k++) { uint8_t *s = V.sent[k]; if (yes(c, 174)) { const int i = num(c, 4); for (int j = 0; j < 20; j++) s[j ^ 1] = MODEVQ[k][i][j]; }
        if (yes(c, 254)) for (int j = 0; j < 20; j++) if (yes(c, 205)) { const int neg = yes(c, 128); int d; if (!yes(c, 171)) d = !yes(c, 83) ? 2 : 1; else if (yes(c, 199)) d = num(c, 7); else if (yes(c, 140)) d = 3; else if (yes(c, 125)) d = 4; else d = !yes(c, 104) ? 6 : 5; s[j ^ 1] += neg ? -4 * d : 4 * d; }
        for (int m = 0; m < 10; m++) { uint8_t *p = V.mode[k][m]; int n[10], all = 0; for (int i = 0; i < 10; i++) { n[i] = i == m ? 0 : 100 * s[i * 2]; all += n[i]; } p[9] = 255 - share(s[m * 2 + 1], s[m * 2] + s[m * 2 + 1]);
            { const int a = n[0] + n[2], b = n[3] + n[4], g = n[5] + n[6], e = n[8] + n[9], x = n[1] + n[7]; p[0] = 1 + share(a + b, all); p[1] = 1 + share(a, a + b); p[2] = 1 + share(x, x + g + e); p[3] = 1 + share(n[0], a); p[4] = 1 + share(n[3], b); p[5] = 1 + share(n[1], x); p[6] = 1 + share(g, g + e); p[7] = 1 + share(n[5], g); p[8] = 1 + share(n[8], e); } } }
}
static void numbers(Rc *c, int key)
{
    uint8_t d[11]; __builtin_memset(d, 128, 11); for (int p = 0; p < 2; p++) for (int i = 0; i < 11; i++) if (yes(c, HCOEF[p][i])) V.dcv[p][i] = d[i] = chance(c); else if (key) V.dcv[p][i] = d[i];
    if (yes(c, 128)) { for (int i = 1; i < 64; i++) if (yes(c, HSCAN[i])) V.order[i] = num(c, 4); scan(V.order); }
    for (int k = 0; k < 2; k++) for (int i = 0; i < 14; i++) if (yes(c, HZRUN[k][i])) V.zr[k][i] = chance(c);
    for (int t = 0; t < 3; t++) for (int p = 0; p < 2; p++) for (int g = 0; g < 6; g++) for (int i = 0; i < 11; i++) if (yes(c, HAC[t][p][g][i])) V.ac[p][t][g][i] = d[i] = chance(c); else if (key) V.ac[p][t][g][i] = d[i];
    for (int p = 0; p < 2; p++) for (int i = 0; i < 3; i++) for (int k = 0; k < 5; k++) { const int v = ((V.dcv[p][k] * DCW[k][i][0] + 128) >> 8) + DCW[k][i][1]; V.dct[p][i][k] = v < 1 ? 1 : v > 255 ? 255 : v; }
}
int vp6(const uint8_t *s, size_t n, int id)
{
    Rc c, c2; Bits b2; In in = { 0 }; const uint8_t *e = s + n; int key, q, two, off = 0, at, gold, coded, lace = 0, lastt = NOMV, left[4], ldc[4], lref, old[3][3]; if (!V.ok) return -1; if (n < 5) goto show; /* (an empty one: the picture before stays) */
    key = !(s[0] >> 7); q = s[0] >> 1 & 63; two = s[0] & 1; at = 1; if (key) { V.ver = s[1] >> 3; V.prof = s[1] >> 1 & 3; V.lace = s[1] & 1; at = 2; if (V.ver < 6 || V.ver > 8 || (V.prof && V.prof != 3)) return -1; } else if (!V.have) return -1;
    if (two || !V.prof) { off = RB16(s + at); at += 2; two = 1; if (off < at || off >= (int)n) return -1; } rc(&c, s + at, e); V.loop = 0; gold = key;
    if (key) { const int mh = num(&c, 8), mw = num(&c, 8); num(&c, 16); num(&c, 2); if (mw != V.mw || mh != V.mh) return -1; }
    else { gold = yes(&c, 128); if (V.prof) { V.loop = yes(&c, 128); if (V.loop) yes(&c, 128); if (V.ver == 8) V.pm = yes(&c, 128); } }
    if (V.prof && (key || V.pm)) { V.aut = yes(&c, 128); if (V.aut) { V.var = num(&c, 5); if (V.ver != 8) V.var <<= 5; V.far = 2 << num(&c, 3); } else V.cubic = yes(&c, 128); V.alpha = V.ver == 8 ? num(&c, 4) : 16; }
    coded = yes(&c, 128) && two; if (two) { if (coded) bits(&b2, s + off, n - off); else rc(&c2, s + off, e); }
    if (key) { CPY(V.nz, NZ, 2); V.sign[0] = V.sign[1] = 128; CPY(V.raw, RAW, 16); CPY(V.tree, TREE, 14); CPY(V.zr, ZRUN, 28); CPY(V.sent, MODE0, 60); plain(V.lace ? LORDER : ORDER); }
    else { modes(&c); for (int k = 0; k < 2; k++) { if (yes(&c, HNZ[k])) V.nz[k] = chance(&c); if (yes(&c, HSIGN[k])) V.sign[k] = chance(&c); } for (int k = 0; k < 2; k++) for (int i = 0; i < 7; i++) if (yes(&c, HTREE[k][i])) V.tree[k][i] = chance(&c); for (int k = 0; k < 2; k++) for (int i = 0; i < 8; i++) if (yes(&c, HRAW[k][i])) V.raw[k][i] = chance(&c); }
    numbers(&c, key); if (coded) for (int p = 0; p < 2; p++) { tokens(&V.hdc[p], V.dcv[p]); zeros(&V.hzr[p], V.zr[p]); for (int t = 0; t < 3; t++) for (int g = 0; g < 4; g++) tokens(&V.hac[p][t][g], V.ac[p][t][g]); }
    { const int lp = V.lace ? num(&c, 8) : 0, lim = LIMIT[q]; in.c = two ? &c2 : &c; in.b = &b2; in.dcq = DCQ[q] * 4; in.acq = ACQ[q] * 4; for (int p = 0; p < 3; p++) __builtin_memset(V.top[p], 0, V.mw * 2); for (int p = 0; p < 2; p++) __builtin_memset(V.tref[p], 9, V.mw * 2); ZERO(old, sizeof(old)); old[0][1] = old[0][2] = 128;
      for (int y = 0; y < V.mh; y++) { ZERO(left, sizeof(left)); ZERO(ldc, sizeof(ldc)); lref = 9;
        for (int x = 0; x < V.mw; x++) {
            const int k = y * V.mw + x; Mv m[3] = { 0 }, f[4] = { 0 }; int t = INTRA, ref; if (V.lace) lace = yes(&c, !x ? lp : !lace ? lp + ((256 - lp) >> 1) : lp - (lp >> 1));
            if (!key) { const int ctx = (near(x, y, 1, m) + 1) % 3; const uint8_t *p = V.mode[ctx][lastt]; if (!yes(&c, p[9])) lastt = !yes(&c, p[0]) ? !yes(&c, p[1]) ? !yes(&c, p[3]) ? NOMV : MV : !yes(&c, p[4]) ? NEAREST : NEAR : !yes(&c, p[2]) ? !yes(&c, p[5]) ? INTRA : FOUR : !yes(&c, p[6]) ? !yes(&c, p[7]) ? GNOMV : GMV : !yes(&c, p[8]) ? GNEAREST : GNEAR; t = lastt; }
            ref = REF(t); V.type[k] = t; if (ref == 2) near(x, y, 2, m); { Mv v = { 0, 0 }; if (t == MV || t == GMV) { v.x = m[2].x + way(&c, 0); v.y = m[2].y + way(&c, 1); } else if (t == NEAREST || t == GNEAREST) v = m[0]; else if (t == NEAR || t == GNEAR) v = m[1];
              else if (t == FOUR) { int h[4]; for (int i = 0; i < 4; i++) h[i] = num(&c, 2); for (int i = 0; i < 4; i++) { if (h[i] == 1) { f[i].x = m[2].x + way(&c, 0); f[i].y = m[2].y + way(&c, 1); } else if (h[i]) f[i] = m[h[i] - 2]; } v = f[3]; }
              V.mv[k] = v; if (ref) { const uint8_t *r = ref == 2 ? V.gold : V.prev; for (int i = 0; i < 4; i++) from(r, V.cur, 0, x * 16 + (i & 1) * 8, y * 16 + (i >> 1) * 8, t == FOUR ? f[i] : v, lim); if (t == FOUR) { const int a = f[0].x + f[1].x + f[2].x + f[3].x, b = f[0].y + f[1].y + f[2].y + f[3].y; v.x = (a + (a >= 0 ? 2 : 1)) >> 2; v.y = (b + (b >= 0 ? 2 : 1)) >> 2; } from(r, V.cur, 1, x * 8, y * 8, v, lim); from(r, V.cur, 2, x * 8, y * 8, v, lim); } }
            for (int i = 0; i < 6; i++) {
                int16_t o[64]; const int p = i < 4 ? 0 : i - 3, l = i < 4 ? i >> 1 : i - 2, tx = p ? x : x * 2 + (i & 1); uint8_t *tr = V.tref[p > 0]; int st, d = 0, cnt = 0, more; uint8_t *z = plane(V.cur, p, &st); ZERO(o, 128);
                if (coded) more = bycode(&in, o, p > 0); else { more = bytree(&in, o, p > 0, left[l] + V.top[p][tx]); left[l] = V.top[p][tx] = o[0] != 0; } if (more < 0) return -1;
                if ((!p && (i & 1)) || lref == ref) { d += ldc[l]; cnt++; } if (tr[tx] == ref) { d += V.tdc[p][tx]; cnt++; } if (!cnt) d = old[ref][p]; else if (cnt == 2) d /= 2; o[0] += d; if (i != 4) tr[tx] = ref; if (i == 5) lref = ref; ldc[l] = V.tdc[p][tx] = old[ref][p] = o[0]; o[0] *= in.dcq;
                if (p) z += (size_t)y * 8 * st + x * 8; else z += lace ? ((size_t)y * 16 + (i >> 1)) * st + x * 16 + (i & 1) * 8 : ((size_t)y * 16 + (i >> 1) * 8) * st + x * 16 + (i & 1) * 8; points(o, z, !p && lace ? 2 * st : st, t == INTRA, more > 0 || (!p && lace)); }
            if (c.p > c.e + 16) return -1; } } }
    if (gold) CPY(V.gold, V.cur, (size_t)V.mw * V.mh * 384); { uint8_t *t = V.prev; V.prev = V.cur; V.cur = t; } V.have = 1;
show: if (!V.have) return -1; V.out = id;
    { uint8_t *o = V.made; for (int p = 0; p < 3; p++) { int st; const uint8_t *a = plane(V.prev, p, &st); const int w = p ? (V.w + 1) >> 1 : V.w, h = p ? (V.h + 1) >> 1 : V.h; for (int y = 0; y < h; y++, o += w) CPY(o, a + (size_t)(V.flip ? V.mh * (p ? 8 : 16) - 1 - y : y) * st, w); } } return 1;
}
uint8_t *vp6_made(int *id, int *bad, int *tall) { *id = V.out; *bad = 0; *tall = 0; return V.made; }
