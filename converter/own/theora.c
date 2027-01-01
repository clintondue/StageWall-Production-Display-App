/* Theora (.ogv), written after its specification (Xiph.org, Theora I). Lines are kept from the bottom up, as it counts them. Copyright (C) 2027 Clinton Due. */
#include "own.h"
#include "own_wave.h"
#define ABS(x) ((x) < 0 ? -(x) : (x))
typedef struct { int8_t x, y; } Tmv;
typedef struct { uint8_t *d[3]; } Tpic;
static struct {
    int w, h, px, py, fw, fh, fmt, ok, out, bad, tall, have; uint8_t lim[64]; uint16_t ac[64], dc[64]; uint8_t bm[384][64]; int nbm, nqr[2][3]; uint8_t qsz[2][3][63]; uint16_t qbm[2][3][64]; int16_t tree[80][64][2]; /* children: a token | 0x4000, or the next place */
    int bw[3], bh[3], st[3], nb, from[4], nsb, sbs[4], sx, sy, mw, mh; int *order, *sbof; uint8_t *coded, *qii, *mode, *sbp, *ncf, *tis; Tmv *mv; int16_t *co; uint16_t mat[3][2][3][64]; int qis[3], nq; Tpic pic[3], *cur, *prev, *gold; uint8_t *made;
} T;
static const uint8_t ZZ[64] = { 0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 };
static const uint8_t HILB[16][2] = { { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 }, { 0, 2 }, { 0, 3 }, { 1, 3 }, { 1, 2 }, { 2, 2 }, { 2, 3 }, { 3, 3 }, { 3, 2 }, { 3, 1 }, { 2, 1 }, { 2, 0 }, { 3, 0 } };
static int ilog(int v) { int n = 0; while (v) { n++; v >>= 1; } return n; }
static int branch(Bits *b, int t, int *n, int deep) { if (b->left < 0 || deep > 32) return -1; if (get(b, 1)) return get(b, 5) | 0x4000; { const int me = (*n)++; int c; if (me >= 64) return -1; for (int k = 0; k < 2; k++) { c = branch(b, t, n, deep + 1); if (c < 0) return -1; T.tree[t][me][k] = c; } return me; } }
static int setup(Bits *b)
{
    int n = get(b, 3); for (int i = 0; i < 64; i++) T.lim[i] = n ? get(b, n) : 0; n = get(b, 4) + 1; for (int i = 0; i < 64; i++) T.ac[i] = get(b, n); n = get(b, 4) + 1; for (int i = 0; i < 64; i++) T.dc[i] = get(b, n); T.nbm = get(b, 9) + 1; if (T.nbm > 384) return -1; for (int i = 0; i < T.nbm; i++) for (int k = 0; k < 64; k++) T.bm[i][k] = get(b, 8);
    for (int q = 0; q < 2; q++) for (int p = 0; p < 3; p++) { int a = 1; if (q || p) a = get(b, 1);
        if (!a) { int q2, p2; if (q && get(b, 1)) { q2 = q - 1; p2 = p; } else { q2 = (3 * q + p - 1) / 3; p2 = (p + 2) % 3; } T.nqr[q][p] = T.nqr[q2][p2]; CPY(T.qsz[q][p], T.qsz[q2][p2], 63); CPY(T.qbm[q][p], T.qbm[q2][p2], 128); }
        else { int i = 0, k = 0; T.qbm[q][p][0] = get(b, ilog(T.nbm - 1)); do { const int s = get(b, ilog(62 - i)) + 1; if (k > 62) return -1; T.qsz[q][p][k++] = s; i += s; T.qbm[q][p][k] = get(b, ilog(T.nbm - 1)); } while (i < 63 && b->left > 0); if (i != 63) return -1; T.nqr[q][p] = k; for (int j = 0; j <= k; j++) if (T.qbm[q][p][j] >= T.nbm) return -1; } }
    for (int t = 0; t < 80; t++) { int k = 0; const int r = branch(b, t, &k, 0); if (r < 0) return -1; if (r & 0x4000) { T.tree[t][0][0] = T.tree[t][0][1] = r; } } return b->left < 0 ? -1 : 0;
}
int theora_open(int w, int h, const uint8_t *s, size_t n, void *(*keep)(size_t)) /* the first and the third packet of the stream, each after its length (two bytes) */
{
    Bits b; size_t l, at = 0; ZERO(&T, sizeof(T)); if (n < 46) return -1; l = RB16(s); at = 2; if (l < 42 || at + l > n || s[at] != 0x80) return -1; bits(&b, s + at + 10, 32); T.mw = RB16(s + at + 10); T.mh = RB16(s + at + 12); T.fw = T.mw * 16; T.fh = T.mh * 16; T.w = s[at + 14] << 16 | s[at + 15] << 8 | s[at + 16]; T.h = s[at + 17] << 16 | s[at + 18] << 8 | s[at + 19]; T.px = s[at + 20]; T.py = s[at + 21]; T.fmt = s[at + 41] >> 3 & 3;
    if (T.w != w || T.h != h || T.fmt == 1 || !T.fw || !T.fh || T.fw > 8192 || T.fh > 8192 || T.px + w > T.fw || T.py + h > T.fh) return -1; T.sx = T.fmt != 3; T.sy = T.fmt == 0; at += l; if (at + 2 > n) return -1; l = RB16(s + at); at += 2; if (l < 8 || at + l > n || s[at] != 0x82) return -1; bits(&b, s + at + 7, (int)(l - 7)); if (setup(&b) < 0) return -1;
    { uint8_t *q; size_t y = (size_t)T.fw * T.fh, c = (y >> T.sx) >> T.sy, all; for (int p = 0; p < 3; p++) { T.bw[p] = T.fw >> 3 >> (p ? T.sx : 0); T.bh[p] = T.fh >> 3 >> (p ? T.sy : 0); T.st[p] = T.bw[p] * 8; T.from[p + 1] = T.from[p] + T.bw[p] * T.bh[p]; T.sbs[p + 1] = T.sbs[p] + ((T.bw[p] + 3) >> 2) * ((T.bh[p] + 3) >> 2); } T.nb = T.from[3]; T.nsb = T.sbs[3];
      all = 3 * (y + 2 * c) + (size_t)w * h + 2 * (size_t)((w + 1) >> 1) * h + (size_t)T.nb * (8 + 6 + 2 + 128) + T.nsb * 2 + T.mw * T.mh + 1024; q = keep(all); q = (uint8_t *)(((uintptr_t)q + 15) & ~(uintptr_t)15); T.co = (int16_t *)q; q += (size_t)T.nb * 128; T.order = (int *)q; q += T.nb * 4; T.sbof = (int *)q; q += T.nb * 4; T.mv = (Tmv *)q; q += T.nb * 2; T.coded = q; q += T.nb; T.qii = q; q += T.nb; T.ncf = q; q += T.nb; T.tis = q; q += T.nb; T.sbp = q; q += T.nsb; T.mode = q; q += T.mw * T.mh; for (int i = 0; i < 3; i++) { T.pic[i].d[0] = q; T.pic[i].d[1] = q + y; T.pic[i].d[2] = q + y + c; __builtin_memset(q, 128, y + 2 * c); q += y + 2 * c; } T.made = q; }
    { int k = 0, sb = 0; for (int p = 0; p < 3; p++) for (int Y = 0; Y < T.bh[p]; Y += 4) for (int X = 0; X < T.bw[p]; X += 4, sb++) for (int i = 0; i < 16; i++) { const int x = X + HILB[i][0], y = Y + HILB[i][1]; if (x < T.bw[p] && y < T.bh[p]) { T.order[k] = T.from[p] + y * T.bw[p] + x; T.sbof[k++] = sb; } } }
    T.cur = &T.pic[0]; T.prev = &T.pic[1]; T.gold = &T.pic[2]; T.ok = 1; return 0;
}
typedef struct { int bit, left, full; } Run;
static inline int run(Bits *b, Run *r, int small) /* bits told by how long they stay the same */
{
    if (!r->left) { if (r->bit < 0 || r->full) r->bit = get(b, 1); else r->bit ^= 1; r->full = 0; { int k = 0; const int most = small ? 5 : 6; while (k < most && get(b, 1)) k++;
        if (small) { static const uint8_t B[6] = { 1, 3, 5, 7, 11, 15 }, N[6] = { 1, 1, 1, 2, 2, 4 }; r->left = B[k] + get(b, N[k]); } else { static const uint8_t B[7] = { 1, 2, 4, 6, 10, 18, 34 }, N[7] = { 0, 1, 1, 2, 3, 4, 12 }; r->left = B[k] + (N[k] ? get(b, N[k]) : 0); r->full = r->left == 4129; } } } r->left--; return r->bit;
}
static int comp(Bits *b, int raw) { int v; if (raw) { v = get(b, 5); return get(b, 1) ? -v : v; } v = get(b, 3); if (!v) return 0; if (v < 3) return v == 1 ? 1 : -1; if (v < 5) v -= 1; else if (v == 5) v = 4 + get(b, 2); else if (v == 6) v = 8 + get(b, 3); else v = 16 + get(b, 4); return get(b, 1) ? -v : v; }
static int token(Bits *b, int t) { int k = 0; for (int i = 0; i < 34; i++) { k = T.tree[t][k][get(b, 1)]; if (k & 0x4000) return k & 31; } return 0; }
static void matrices(void)
{
    for (int i = 0; i < T.nq; i++) for (int q = 0; q < 2; q++) for (int p = 0; p < 3; p++) { const int qi = T.qis[i]; int a = 0, k = 0; while (k < T.nqr[q][p] - 1 && qi > a + T.qsz[q][p][k]) a += T.qsz[q][p][k++]; { const int s = T.qsz[q][p][k], e = a + s; const uint8_t *A = T.bm[T.qbm[q][p][k]], *B = T.bm[T.qbm[q][p][k + 1]];
        for (int c = 0; c < 64; c++) { const int m = (2 * (e - qi) * A[c] + 2 * (qi - a) * B[c] + s) / (2 * s), least = c ? q ? 16 : 8 : q ? 32 : 16; int v = (c ? T.ac[qi] : T.dc[qi]) * m / 100 * 4; v = v > 4096 ? 4096 : v; T.mat[i][q][p][c] = v < least ? least : v; } } }
}
#define MU(c, x) ((int)(((int64_t)(c) * (x)) >> 16))
static void line(const int32_t *y, int s, int32_t *x, int o)
{
    int t0 = MU(46341, (int16_t)(y[0] + y[4 * s])), t1 = MU(46341, (int16_t)(y[0] - y[4 * s])), t2 = MU(25080, y[2 * s]) - MU(60547, y[6 * s]), t3 = MU(60547, y[2 * s]) + MU(25080, y[6 * s]), t4 = MU(12785, y[s]) - MU(64277, y[7 * s]), t5 = MU(54491, y[5 * s]) - MU(36410, y[3 * s]), t6 = MU(36410, y[5 * s]) + MU(54491, y[3 * s]), t7 = MU(64277, y[s]) + MU(12785, y[7 * s]), r;
    r = t4 + t5; t5 = MU(46341, (int16_t)(t4 - t5)); t4 = r; r = t7 + t6; t6 = MU(46341, (int16_t)(t7 - t6)); t7 = r; r = t0 + t3; t3 = t0 - t3; t0 = r; r = t1 + t2; t2 = t1 - t2; t1 = r; r = t6 + t5; t5 = t6 - t5; t6 = r;
    x[0] = t0 + t7; x[o] = t1 + t6; x[2 * o] = t2 + t5; x[3 * o] = t3 + t4; x[4 * o] = t3 - t4; x[5 * o] = t2 - t5; x[6 * o] = t1 - t6; x[7 * o] = t0 - t7;
}
static void soft(uint8_t *p, int a, int b, int L) { for (int i = 0; i < 8; i++, p += b) { const int r = (p[-2 * a] - 3 * p[-a] + 3 * p[0] - p[a] + 4) >> 3, m = ABS(r); int d, u, v; if (m >= 2 * L || !r) continue; d = m < L ? r : r < 0 ? -r - 2 * L : 2 * L - r; u = p[-a] + d; v = p[0] - d; p[-a] = u < 0 ? 0 : u > 255 ? 255 : u; p[0] = v < 0 ? 0 : v > 255 ? 255 : v; } }
uint8_t *theora_made(int *id, int *bad, int *tall) { *id = T.out; *bad = T.bad; *tall = T.tall; return T.made; }
int theora(const uint8_t *s, size_t n, int id)
{
    Bits b; int self, htl = 0, htc = 0; int64_t eob = 0; static const uint8_t AL[6][8] = { { 3, 4, 2, 0, 1, 5, 6, 7 }, { 3, 4, 0, 2, 1, 5, 6, 7 }, { 3, 2, 4, 0, 1, 5, 6, 7 }, { 3, 2, 0, 4, 1, 5, 6, 7 }, { 0, 3, 4, 2, 1, 5, 6, 7 }, { 0, 5, 3, 4, 2, 1, 6, 7 } }; T.bad = 0; if (!T.ok) return -1; if (!n) { T.out = id; goto show; } /* nothing new */
    bits(&b, s, (int)n); if (get(&b, 1)) return 0; self = !get(&b, 1); if (!self && !T.have) return -1; T.nq = 0; do T.qis[T.nq++] = get(&b, 6); while (T.nq < 3 && get(&b, 1)); if (self) get(&b, 3); matrices();
    if (self) __builtin_memset(T.coded, 1, T.nb);
    else { Run r = { -1, 0, 0 }; int full = 0; for (int i = 0; i < T.nsb; i++) { T.sbp[i] = run(&b, &r, 0); full += !T.sbp[i]; } if (full) { r.bit = -1; r.left = r.full = 0; for (int i = 0; i < T.nsb; i++) if (!T.sbp[i]) T.sbp[i] = run(&b, &r, 0) ? 2 : 0; } r.bit = -1; r.left = r.full = 0; for (int i = 0; i < T.nb; i++) { const int k = T.sbp[T.sbof[i]]; T.coded[T.order[i]] = k == 2 ? 1 : k ? run(&b, &r, 1) : 0; } }
    { /* what each macroblock is built on, and how it moved */
        uint8_t al[8]; int sch = 7, raw = 0; const int W = T.bw[0], MW = T.mw; if (!self) { sch = get(&b, 3); if (!sch) { for (int m = 0; m < 8; m++) al[get(&b, 3)] = m; } else if (sch < 7) CPY(al, AL[sch - 1], 8); }
        for (int pass = 0; pass < 2; pass++) { Tmv l1 = { 0, 0 }, l2 = { 0, 0 }; if (pass && !self) raw = get(&b, 1);
            for (int Y = 0; Y < T.mh; Y += 2) for (int X = 0; X < MW; X += 2) for (int q = 0; q < 4; q++) {
                const int x = X + (q > 1), y = Y + (q == 1 || q == 2), m = y * MW + x; int bl[4], any = 0, md; if (x >= MW || y >= T.mh) continue; for (int i = 0; i < 4; i++) { bl[i] = (2 * y + (i >> 1)) * W + 2 * x + (i & 1); any |= T.coded[bl[i]]; }
                if (!pass) { if (self) T.mode[m] = 1; else if (!any) T.mode[m] = 0; else if (sch == 7) T.mode[m] = get(&b, 3); else { int k = 0; while (k < 7 && get(&b, 1)) k++; T.mode[m] = al[k] & 7; } continue; }
                md = T.mode[m]; { Tmv v = { 0, 0 }, f[4], c[4]; int nn = 1; if (md == 7) { int got = 0; Tmv z = { 0, 0 }; for (int i = 0; i < 4; i++) { if (T.coded[bl[i]]) { f[i].x = comp(&b, raw); f[i].y = comp(&b, raw); z = f[i]; got = 1; } else f[i] = (Tmv){ 0, 0 }; } if (got) { l2 = l1; l1 = z; } }
                    else { if (any) { if (md == 2 || md == 6) { v.x = comp(&b, raw); v.y = comp(&b, raw); if (md == 2) { l2 = l1; l1 = v; } } else if (md == 3) v = l1; else if (md == 4) { v = l2; l2 = l1; l1 = v; } } for (int i = 0; i < 4; i++) f[i] = v; }
                    for (int i = 0; i < 4; i++) T.mv[bl[i]] = f[i];
                    if (T.fmt == 0) { int sx = 0, sy = 0; for (int i = 0; i < 4; i++) { sx += f[i].x; sy += f[i].y; } c[0].x = sx < 0 ? -((-sx + 2) >> 2) : (sx + 2) >> 2; c[0].y = sy < 0 ? -((-sy + 2) >> 2) : (sy + 2) >> 2; } else if (T.fmt == 2) { nn = 2; for (int i = 0; i < 2; i++) { const int sx = f[2 * i].x + f[2 * i + 1].x, sy = f[2 * i].y + f[2 * i + 1].y; c[i].x = sx < 0 ? -((-sx + 1) >> 1) : (sx + 1) >> 1; c[i].y = sy < 0 ? -((-sy + 1) >> 1) : (sy + 1) >> 1; } } else { nn = 4; for (int i = 0; i < 4; i++) c[i] = f[i]; }
                    for (int p = 1; p < 3; p++) for (int i = 0; i < nn; i++) { const int cx = T.sx ? x : 2 * x + (i & 1), cy = T.sy ? y : 2 * y + (nn == 2 ? i : i >> 1); T.mv[T.from[p] + cy * T.bw[p] + cx] = c[i]; } } } }
    }
    ZERO(T.qii, T.nb); for (int q = 0; q < T.nq - 1; q++) { Run r = { -1, 0, 0 }; for (int i = 0; i < T.nb; i++) { const int k = T.order[i]; if (T.coded[k] && T.qii[k] == q) T.qii[k] += run(&b, &r, 0); } }
    ZERO(T.tis, T.nb); ZERO(T.ncf, T.nb); ZERO(T.co, (size_t)T.nb * 128);
    for (int ti = 0; ti < 64; ti++) {
        const int hg = ti == 0 ? 0 : ti < 6 ? 1 : ti < 15 ? 2 : ti < 28 ? 3 : 4; if (ti < 2) { htl = get(&b, 4); htc = get(&b, 4); }
        for (int i = 0; i < T.nb; i++) { const int k = T.order[i]; int16_t *c = T.co + (size_t)k * 64; int t, at = ti, v = 0, z = 0; if (!T.coded[k] || T.tis[k] != ti) continue; T.ncf[k] = ti; if (eob) { T.tis[k] = 64; eob--; continue; } if (b.left < 0) { T.bad++; goto build; } t = token(&b, 16 * hg + (k < T.from[1] ? htl : htc));
            if (t < 7) { eob = t < 3 ? t + 1 : t == 3 ? 4 + get(&b, 2) : t == 4 ? 8 + get(&b, 3) : t == 5 ? 16 + get(&b, 4) : get(&b, 12); if (!eob) eob = (int64_t)1 << 40; T.tis[k] = 64; eob--; continue; }
#define SG(x) (get(&b, 1) ? -(x) : (x))
            if (t == 7) z = get(&b, 3) + 1; else if (t == 8) z = get(&b, 6) + 1; else if (t < 13) v = (t - 7) / 2 * (t & 1 ? 1 : -1); else if (t < 17) v = SG(t - 10); else if (t < 23) { static const uint8_t N[6] = { 1, 2, 3, 4, 5, 9 }, B[6] = { 7, 9, 13, 21, 37, 69 }; const int g = get(&b, 1), m = B[t - 17] + get(&b, N[t - 17]); v = g ? -m : m; } else if (t < 28) { z = t - 22; v = SG(1); } else if (t == 28) { const int g = get(&b, 1); z = 6 + get(&b, 2); v = g ? -1 : 1; } else if (t == 29) { const int g = get(&b, 1); z = 10 + get(&b, 3); v = g ? -1 : 1; } else if (t == 30) { const int g = get(&b, 1), m = 2 + get(&b, 1); z = 1; v = g ? -m : m; } else { const int g = get(&b, 1), m = 2 + get(&b, 1); z = 2 + get(&b, 1); v = g ? -m : m; }
            at += z; if (v) { if (at > 63) { T.bad++; goto build; } c[at++] = v; } T.tis[k] = at > 64 ? 64 : at; if (v || t > 8) T.ncf[k] = at; }
    }
build:
    ;
    for (int p = 0; p < 3; p++) {
        const int W = T.bw[p], H = T.bh[p], st = T.st[p], pw = W * 8, ph = H * 8, L = T.lim[T.qis[0]], sx = p ? T.sx : 0, sy = p ? T.sy : 0; int lastdc[3] = { 0, 0, 0 }; uint8_t *D = T.cur->d[p];
#define RF(k, x, y) (T.mode[(p ? T.sy ? (y) : (y) >> 1 : (y) >> 1) * T.mw + (p ? T.sx ? (x) : (x) >> 1 : (x) >> 1)])
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int k = T.from[p] + y * W + x, md = RF(k, x, y), rf = md == 1 ? 0 : md == 5 || md == 6 ? 2 : 1; int16_t *c = T.co + (size_t)k * 64; if (!T.coded[k]) continue;
            { int a[4] = { 0 }, P = 0, v; static const int8_t WT[16][4] = { { 0 }, { 1 }, { 0, 1 }, { 1 }, { 0, 0, 1 }, { 1, 0, 1 }, { 0, 0, 1 }, { 29, -26, 29 }, { 0, 0, 0, 1 }, { 75, 0, 0, 53 }, { 0, 1, 0, 1 }, { 75, 0, 0, 53 }, { 0, 0, 1 }, { 75, 0, 0, 53 }, { 0, 3, 10, 3 }, { 29, -26, 29 } }; static const uint8_t DV[16] = { 1, 1, 1, 1, 1, 2, 1, 32, 1, 128, 2, 128, 1, 128, 16, 32 };
              for (int i = 0; i < 4; i++) { const int X = x + (i < 2 ? -1 : i - 2), Y = y - (i > 0), j = T.from[p] + Y * W + X; if (X < 0 || Y < 0 || X >= W || !T.coded[j]) continue; { const int m2 = RF(j, X, Y); if ((m2 == 1 ? 0 : m2 == 5 || m2 == 6 ? 2 : 1) != rf) continue; } a[i] = T.co[(size_t)j * 64]; P |= 1 << i; }
              if (!P) v = lastdc[rf]; else { v = 0; for (int i = 0; i < 4; i++) v += WT[P][i] * a[i]; v /= DV[P]; if ((P & 7) == 7) { if (ABS(v - a[2]) > 128) v = a[2]; else if (ABS(v - a[0]) > 128) v = a[0]; else if (ABS(v - a[1]) > 128) v = a[1]; } } c[0] += v; lastdc[rf] = c[0]; } }
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int k = T.from[p] + y * W + x, md = RF(k, x, y); uint8_t *o = D + (size_t)y * 8 * st + x * 8; const int16_t *c = T.co + (size_t)k * 64; const uint8_t *r = (md == 5 || md == 6 ? T.gold : T.prev)->d[p]; uint8_t pr[64]; int32_t q[64], t[64];
            if (!T.coded[k]) { const uint8_t *l = T.prev->d[p] + (size_t)y * 8 * st + x * 8; for (int j = 0; j < 8; j++) CPY(o + j * st, l + j * st, 8); continue; }
            if (md == 1) __builtin_memset(pr, 128, 64); else { const int mx = T.mv[k].x, my = T.mv[k].y, ax = ABS(mx), ay = ABS(my); int x1 = ax >> (1 + sx), x2 = (ax + (1 << (1 + sx)) - 1) >> (1 + sx), y1 = ay >> (1 + sy), y2 = (ay + (1 << (1 + sy)) - 1) >> (1 + sy); if (mx < 0) { x1 = -x1; x2 = -x2; } if (my < 0) { y1 = -y1; y2 = -y2; }
                for (int j = 0; j < 8; j++) { int a = y * 8 + j + y1, e = y * 8 + j + y2; a = a < 0 ? 0 : a >= ph ? ph - 1 : a; e = e < 0 ? 0 : e >= ph ? ph - 1 : e; for (int i = 0; i < 8; i++) { int u = x * 8 + i + x1, v = x * 8 + i + x2; u = u < 0 ? 0 : u >= pw ? pw - 1 : u; v = v < 0 ? 0 : v >= pw ? pw - 1 : v; pr[j * 8 + i] = (r[(size_t)a * st + u] + r[(size_t)e * st + v]) >> 1; } } }
            if (T.ncf[k] < 2) { const int d = (int16_t)((c[0] * T.mat[0][md != 1][p][0] + 15) >> 5); for (int i = 0; i < 64; i++) t[i] = d; }
            else { const uint16_t *m = T.mat[T.qii[k]][md != 1][p]; ZERO(q, 256); q[0] = (int16_t)(c[0] * T.mat[0][md != 1][p][0]); for (int i = 1; i < T.ncf[k]; i++) q[ZZ[i]] = (int16_t)(c[i] * m[ZZ[i]]); { int32_t a[64]; for (int i = 0; i < 8; i++) line(q + i * 8, 1, a + i * 8, 1); for (int i = 0; i < 8; i++) line(a + i, 8, t + i, 8); } for (int i = 0; i < 64; i++) t[i] = (t[i] + 8) >> 4; }
            for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) { const int v = pr[j * 8 + i] + t[j * 8 + i]; o[j * st + i] = v < 0 ? 0 : v > 255 ? 255 : v; } }
        if (L) for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const int k = T.from[p] + y * W + x; uint8_t *o = D + (size_t)y * 8 * st + x * 8; if (!T.coded[k]) continue; if (x) soft(o, 1, st, L); if (y) soft(o, st, 1, L); if (x < W - 1 && !T.coded[k + 1]) soft(o + 8, 1, st, L); if (y < H - 1 && !T.coded[k + W]) soft(o + 8 * st, st, 1, L); }
    }
    { Tpic *c = T.cur; if (self) { for (int p = 0; p < 3; p++) CPY(T.gold->d[p], c->d[p], (size_t)T.st[p] * T.bh[p] * 8); } T.cur = T.prev; T.prev = c; T.have = 1; T.out = id; }
show:
    T.tall = T.fmt > 1; { uint8_t *o = T.made; for (int p = 0; p < 3; p++) { const int sx = p ? T.sx : 0, sy = p ? T.sy : 0, w = p ? (T.w + 1) >> 1 : T.w, h = p && !T.tall ? (T.h + 1) >> 1 : T.h, top = (T.fh - T.py - T.h) >> sy; for (int y = 0; y < h; y++, o += w) { const uint8_t *l = T.prev->d[p] + (size_t)(T.bh[p] * 8 - 1 - top - y) * T.st[p] + (T.px >> sx); if (p && T.fmt == 3) for (int x = 0; x < w; x++) o[x] = (l[2 * x] + l[2 * x + 1 < T.w ? 2 * x + 1 : 2 * x] + 1) >> 1; else CPY(o, l, w); } } } return 1;
}
