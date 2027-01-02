/* H.264 (AVC): Baseline to High 4:4:4, 8 to 14 bits, whole pictures, fields, and both mixed. For computers whose video chip can't read it, and for the kinds that no chip reads (10 bits
 * and 4:2:2 of cameras). Written from the standard (ITU-T H.264). Copyright (C) 2027 Clinton Due.
 * shortcut: no slice groups, switching slices or data partitions (Baseline's and Extended's, never used in files); no colours kept as RGB or in three separate pictures */
#include "own.h"
#include "own_wave.h"
#include "h264_tables.h"
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define CLIP(a, b, x) ((x) < (a) ? (a) : (x) > (b) ? (b) : (x))
#define ABS(x) ((x) < 0 ? -(x) : (x))
#define BIG 0x7fffffff
typedef uint16_t px;
typedef struct { int16_t x, y; } Mv;
enum { M_INTRA = 1, M_NXN = 2, M_16 = 4, M_PCM = 8, M_SKIP = 16, M_DIRECT = 32 }; /* what a macroblock is */
/* a picture. Fields lie in it line by line, and what is known of their macroblocks row by row. mv: for every 4 × 4; ref, rid: for every 8 × 8 (rid: which picture, and 1 top field, 2 bottom field, 3 both) */
typedef struct { px *d[3]; Mv *mv[2]; int8_t *ref[2]; int32_t *rid[2]; uint8_t *kind; /* 1 field, 2 intra */ int serial, poc[2], num, wrap, lnum, sref, lref, got, out, id, bad, used, halves; } Shot; /* halves: it came as two fields */
typedef struct { Shot *s; int par; } Ref;
typedef struct { uint8_t l4[6][16], l8[6][64]; } Lists;
typedef struct { int ok, profile, level, c3, cf, bd[2], bypass, matrix, fn, poct, pocl, zero, nonref, topbot, cyc, off[256], refs, gaps, mw, mh, whole, mbaff, d8, cl, ct, w, h, reo, rgb; Lists L; } Sps;
typedef struct { int ok, sps, cabac, bot, nref[2], wp, wb, qp, cqp[2], dbc, cip, red, t8, matrix; Lists L; } Pps;
typedef struct { const uint8_t *s; size_t n, at; } Rb;
typedef struct { int8_t a, b, dis, cqp[2]; } Edge;
typedef struct { int mb, x, y; } Spot; /* a place beside this macroblock: which one, and where in it. mb −1: there is none */

static struct {
    void *(*room)(size_t); int w, h, len, bad, tall, out, outbad; Sps sps[32]; Pps pps[256]; const Sps *s; const Pps *p; int spsid, scaled; uint8_t *made;
    Shot shot[40]; int nshot, serial; Shot *cur; int struc, second, idc, mmco5;
    int st[3], cw, ch, nmb, cqp[2]; /* lines; size of a macroblock's colour */
    uint8_t *mt, *cbp, *t8, *cpm, *dir, *dcf, (*nz)[48]; int8_t (*ipm)[16], *qp; uint8_t (*mvd[2])[16][2]; int *sln; Edge *eg;
    int32_t S4[6][6][16], S8[6][6][64]; /* what the numbers are multiplied with */
    int prevmsb, prevlsb, prevnum, prevoff, prevref;
    /* the slice */
    int type, sl, num, idr, qps, direct, cinit, n[2], mbaff, lastdq, dis, da, db; Ref list[2][33]; int lwd[2], wt[2][32][3], wo[2][32][3], wuse; int iw[3][32][32], cpoc[3]; int32_t dsf[3][32]; int colbot;
    /* the macroblock */
    int mb, mx, my, mfld, q, qc[2], x8, i16, cmode; px *o[3]; ptrdiff_t os[3]; int32_t co[3][256], dc[3][16]; uint8_t way[16];
    Bits b; const uint8_t *bp, *be; uint64_t v; uint32_t r; int k; uint8_t c[1024];
} D;

static const uint8_t ZZ[2][16] = { { 0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15 }, { 0, 4, 1, 8, 12, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15 } }, BX[16] = { 0, 1, 0, 1, 2, 3, 2, 3, 0, 1, 0, 1, 2, 3, 2, 3 }, BY[16] = { 0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3 }, ORD[16] = { 0, 1, 4, 5, 2, 3, 6, 7, 8, 9, 12, 13, 10, 11, 14, 15 },
  Z8[2][64] = { { 0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 },
    { 0, 8, 16, 1, 9, 24, 32, 17, 2, 25, 40, 48, 56, 33, 10, 3, 18, 41, 49, 57, 26, 11, 4, 19, 34, 42, 50, 58, 27, 12, 5, 20, 35, 43, 51, 59, 28, 13, 6, 21, 36, 44, 52, 60, 29, 14, 22, 37, 45, 53, 61, 30, 7, 15, 38, 46, 54, 62, 23, 31, 39, 47, 55, 63 } },
  ALONE[48] = { 47, 31, 15, 0, 23, 27, 29, 30, 7, 11, 13, 14, 39, 43, 45, 46, 16, 3, 5, 10, 12, 19, 21, 26, 28, 35, 37, 42, 44, 1, 2, 4, 8, 17, 18, 20, 24, 6, 9, 22, 25, 32, 33, 34, 36, 40, 38, 41 }, ADDED[48] = { 0, 16, 1, 2, 4, 8, 32, 3, 5, 10, 12, 15, 47, 7, 11, 13, 14, 6, 9, 31, 35, 37, 42, 44, 33, 34, 36, 40, 39, 43, 45, 46, 17, 18, 20, 24, 19, 21, 26, 28, 23, 27, 29, 30, 22, 25, 38, 41 },
  ALONE1[16] = { 15, 0, 7, 11, 13, 14, 3, 5, 10, 12, 1, 2, 4, 8, 6, 9 }, ADDED1[16] = { 0, 1, 2, 4, 8, 3, 5, 10, 12, 15, 7, 11, 13, 14, 6, 9 },
  QC[22] = { 29, 30, 31, 32, 32, 33, 34, 34, 35, 35, 36, 36, 37, 37, 37, 38, 38, 38, 39, 39, 39, 39 },
  AL[52] = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 4, 5, 6, 7, 8, 9, 10, 12, 13, 15, 17, 20, 22, 25, 28, 32, 36, 40, 45, 50, 56, 63, 71, 80, 90, 101, 113, 127, 144, 162, 182, 203, 226, 255, 255 }, BE[52] = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15, 16, 16, 17, 17, 18, 18 },
  TC[36][3] = { { 0, 0, 0 }, { 0, 0, 1 }, { 0, 0, 1 }, { 0, 0, 1 }, { 0, 0, 1 }, { 0, 1, 1 }, { 0, 1, 1 }, { 1, 1, 1 }, { 1, 1, 1 }, { 1, 1, 1 }, { 1, 1, 1 }, { 1, 1, 2 }, { 1, 1, 2 }, { 1, 1, 2 }, { 1, 1, 2 }, { 1, 2, 3 }, { 1, 2, 3 }, { 2, 2, 3 }, { 2, 2, 4 }, { 2, 3, 4 }, { 2, 3, 4 }, { 3, 3, 5 }, { 3, 4, 6 }, { 3, 4, 6 }, { 4, 5, 7 }, { 4, 5, 8 }, { 4, 6, 9 }, { 5, 7, 10 }, { 6, 8, 11 }, { 6, 8, 13 }, { 7, 10, 14 }, { 8, 11, 16 }, { 9, 12, 18 }, { 10, 13, 20 }, { 11, 15, 23 }, { 13, 17, 25 } }, /* from 16 on */
  N4[6][3] = { { 10, 13, 16 }, { 11, 14, 18 }, { 13, 16, 20 }, { 14, 18, 23 }, { 16, 20, 25 }, { 18, 23, 29 } }, N8[6][6] = { { 20, 18, 32, 19, 25, 24 }, { 22, 19, 35, 21, 28, 26 }, { 26, 23, 42, 24, 33, 31 }, { 28, 25, 45, 26, 35, 33 }, { 32, 28, 51, 30, 40, 38 }, { 36, 32, 58, 34, 46, 43 } },
  F4[2][16] = { { 6, 13, 13, 20, 20, 20, 28, 28, 28, 28, 32, 32, 32, 37, 37, 42 }, { 10, 14, 14, 20, 20, 20, 24, 24, 24, 24, 27, 27, 27, 30, 30, 34 } }, F8[2][64] = { { 6, 10, 10, 13, 11, 13, 16, 16, 16, 16, 18, 18, 18, 18, 18, 23, 23, 23, 23, 23, 23, 25, 25, 25, 25, 25, 25, 25, 27, 27, 27, 27, 27, 27, 27, 27, 29, 29, 29, 29, 29, 29, 29, 31, 31, 31, 31, 31, 31, 33, 33, 33, 33, 33, 36, 36, 36, 36, 38, 38, 38, 40, 40, 42 },
    { 9, 13, 13, 15, 13, 15, 17, 17, 17, 17, 19, 19, 19, 19, 19, 21, 21, 21, 21, 21, 21, 22, 22, 22, 22, 22, 22, 22, 24, 24, 24, 24, 24, 24, 24, 24, 25, 25, 25, 25, 25, 25, 25, 27, 27, 27, 27, 27, 27, 28, 28, 28, 28, 28, 30, 30, 30, 30, 32, 32, 32, 33, 33, 35 } };

/* ---------- code books ---------- */
static uint16_t tok[5][65536]; static uint8_t zer[15][512][2], zer4[3][8][2], zer8[7][32][2], run[7][2048][2]; static int built;
static void book(uint8_t (*t)[2], int bits, const uint16_t (*c)[3], int n) { for (int i = 0; i < n; i++) if (c[i][1]) for (int k = 0; k < 1 << (bits - c[i][1]); k++) { uint8_t *e = t[(c[i][0] << (bits - c[i][1])) + k]; e[0] = c[i][1]; e[1] = c[i][2]; } }
static void build(void)
{
    if (built) return; built = 1;
    for (int k = 0; k < 5; k++) for (int i = 0; i < 62; i++) { const uint16_t *c = TOK[k][i]; if (c[1]) for (int j = 0; j < 1 << (16 - c[1]); j++) tok[k][(c[0] << (16 - c[1])) + j] = c[1] << 8 | c[2]; }
    for (int i = 0; i < 15; i++) book(zer[i], 9, ZEROS[i], 16); for (int i = 0; i < 3; i++) book(zer4[i], 3, ZEROS4[i], 4); for (int i = 0; i < 7; i++) { book(zer8[i], 5, ZEROS8[i], 8); book(run[i], 11, RUNS[i], 15); }
}

/* ---------- the headers ---------- */
static uint32_t u(Rb *b, int n) { uint32_t v = 0; while (n--) { const size_t q = b->at >> 3; v = v << 1 | (q < b->n ? b->s[q] >> (7 - (b->at & 7)) & 1 : 0); b->at++; } return v; }
static uint32_t ue(Rb *b) { int z = 0; while (z < 32 && !u(b, 1)) { z++; if (b->at > b->n * 8 + 64) return 0; } return z > 31 ? 0xffffffffu : (1u << z) - 1 + u(b, z); }
static int se(Rb *b) { const uint32_t v = ue(b); return v & 1 ? (int)((v + 1) >> 1) : -(int)(v >> 1); }
static int list(Rb *b, uint8_t *l, int n) /* −1: as usual */
{
    int v = 8, next = 8; for (int i = 0; i < n; i++) { if (next) { next = (v + se(b) + 256) & 255; if (!i && !next) return -1; } if (next) v = next; l[i] = v; } return 0;
}
static void lists(Rb *b, Lists *L, int n8, const Lists *from) /* from: what the sequence says, for a picture */
{
    for (int i = 0; i < 6; i++) { const uint8_t *back = i % 3 ? L->l4[i - 1] : from ? from->l4[i] : F4[i > 2]; if (!u(b, 1)) CPY(L->l4[i], back, 16); else if (list(b, L->l4[i], 16) < 0) CPY(L->l4[i], F4[i > 2], 16); }
    for (int i = 0; i < 6; i++) { const uint8_t *back = i > 1 ? L->l8[i - 2] : from ? from->l8[i] : F8[i]; if (i >= n8 || !u(b, 1)) CPY(L->l8[i], back, 64); else if (list(b, L->l8[i], 64) < 0) CPY(L->l8[i], F8[i & 1], 64); }
}
static void hrd(Rb *b) { const uint32_t n = ue(b); u(b, 8); for (uint32_t i = 0; i <= n && i < 32; i++) { ue(b); ue(b); u(b, 1); } u(b, 20); }
static int alike(const void *a, const void *b, size_t n) { const uint8_t *p = a, *q = b; while (n--) if (*p++ != *q++) return 0; return 1; }
static void sps(Rb *b)
{
    static Sps S; int id, pr, c; ZERO(&S, sizeof(S)); pr = S.profile = u(b, 8); c = u(b, 8); S.c3 = c >> 4 & 1; S.level = u(b, 8); id = ue(b); if (id < 0 || id > 31) return; S.cf = 1; S.bd[0] = S.bd[1] = 8; __builtin_memset(&S.L, 16, sizeof(S.L));
    if (pr == 100 || pr == 110 || pr == 122 || pr == 244 || pr == 44 || pr == 83 || pr == 86 || pr == 118 || pr == 128) { S.cf = ue(b); if (S.cf > 3 || S.cf < 0 || (S.cf == 3 && u(b, 1))) return; S.bd[0] = ue(b) + 8; S.bd[1] = ue(b) + 8; if (S.bd[0] > 14 || S.bd[1] > 14 || S.bd[0] < 8 || S.bd[1] < 8) return; S.bypass = u(b, 1); if ((S.matrix = u(b, 1))) lists(b, &S.L, S.cf == 3 ? 6 : 2, 0); }
    S.fn = ue(b) + 4; S.poct = ue(b); if (S.fn > 16 || S.fn < 4 || S.poct > 2 || S.poct < 0) return; if (!S.poct) { S.pocl = ue(b) + 4; if (S.pocl > 16 || S.pocl < 4) return; }
    if (S.poct == 1) { S.zero = u(b, 1); S.nonref = se(b); S.topbot = se(b); S.cyc = ue(b); if (S.cyc > 255 || S.cyc < 0) return; for (int i = 0; i < S.cyc; i++) S.off[i] = se(b); }
    S.refs = ue(b); S.gaps = u(b, 1); S.mw = ue(b) + 1; S.mh = ue(b) + 1; if (S.refs > 16 || S.refs < 0 || S.mw < 1 || S.mh < 1 || S.mw > 1024 || S.mh > 1024) return; S.whole = u(b, 1); if (!S.whole) { S.mh *= 2; S.mbaff = u(b, 1); } S.d8 = u(b, 1); S.w = S.mw * 16; S.h = S.mh * 16;
    if (u(b, 1)) { const int x = S.cf == 1 || S.cf == 2 ? 2 : 1, y = (S.cf == 1 ? 2 : 1) * (S.whole ? 1 : 2); int cr, cb; S.cl = ue(b) * x; cr = ue(b) * x; S.ct = ue(b) * y; cb = ue(b) * y; if (S.cl < 0 || cr < 0 || S.ct < 0 || cb < 0 || S.cl > S.w || cr > S.w || S.ct > S.h || cb > S.h || S.cl + cr >= S.w || S.ct + cb >= S.h) return; S.w -= S.cl + cr; S.h -= S.ct + cb; }
    { int most = 184320; if (S.level <= 10) most = 396; else if (S.level == 11) most = 900; else if (S.level <= 20) most = 2376; else if (S.level == 21) most = 4752; else if (S.level <= 30) most = 8100; else if (S.level == 31) most = 18000; else if (S.level == 32) most = 20480; else if (S.level <= 41) most = 32768; else if (S.level == 42) most = 34816; else if (S.level == 50) most = 110400; most /= S.mw * S.mh; S.reo = CLIP(1, 16, most); }
    if (S.poct == 2 || (S.c3 && (pr == 44 || pr == 86 || pr == 100 || pr == 110 || pr == 122 || pr == 244))) S.reo = 0;
    if (u(b, 1)) { if (u(b, 1) && u(b, 8) == 255) u(b, 32); if (u(b, 1)) u(b, 1); if (u(b, 1)) { u(b, 4); if (u(b, 1)) { u(b, 16); S.rgb = u(b, 8) == 0 && S.cf == 3; } } if (u(b, 1)) { ue(b); ue(b); } if (u(b, 1)) { u(b, 32); u(b, 32); u(b, 1); }
        { const int n = u(b, 1); int v; if (n) hrd(b); v = u(b, 1); if (v) hrd(b); if (n || v) u(b, 1); } u(b, 1); if (u(b, 1)) { int r; u(b, 1); ue(b); ue(b); ue(b); ue(b); r = ue(b); if (b->at <= b->n * 8 && r >= 0 && r <= 16) S.reo = r; } }
    S.ok = 1; if (D.sps[id].ok && D.spsid == id && alike(&S, &D.sps[id], sizeof(S))) return; D.sps[id] = S; if (D.spsid == id) D.spsid = -1; for (int i = 0; i < 256; i++) if (D.pps[i].sps == id) D.pps[i].matrix |= 2;
}
static void pps(Rb *b)
{
    static Pps P; int id = ue(b), end; const Sps *S; ZERO(&P, sizeof(P)); if (id < 0 || id > 255) return; P.sps = ue(b); if (P.sps < 0 || P.sps > 31) return; S = &D.sps[P.sps]; P.cabac = u(b, 1); P.bot = u(b, 1); if (ue(b)) return; /* (slice groups) */
    P.nref[0] = ue(b) + 1; P.nref[1] = ue(b) + 1; if (P.nref[0] > 32 || P.nref[1] > 32 || P.nref[0] < 1 || P.nref[1] < 1) return; P.wp = u(b, 1); P.wb = u(b, 2); P.qp = 26 + se(b); se(b); P.cqp[0] = P.cqp[1] = se(b); P.dbc = u(b, 1); P.cip = u(b, 1); P.red = u(b, 1); P.L = S->L;
    for (end = (int)b->n; end > 0 && !b->s[end - 1]; end--) {} if (end) end = end * 8 - 1 - __builtin_ctz(b->s[end - 1]);
    if ((int64_t)b->at < end) { P.t8 = u(b, 1); if (u(b, 1)) lists(b, &P.L, P.t8 ? S->cf == 3 ? 6 : 2 : 0, S->matrix ? &S->L : 0); P.cqp[1] = se(b); } if (P.cqp[0] < -12 || P.cqp[0] > 12 || P.cqp[1] < -12 || P.cqp[1] > 12) return;
    P.ok = 1; D.pps[id] = P; D.scaled = -1;
}
static void scales(const Pps *p)
{
    for (int i = 0; i < 6; i++) for (int q = 0; q < 6; q++) { for (int k = 0; k < 16; k++) { const int z = ZZ[0][k], x = z & 3, y = z >> 2; D.S4[i][q][z] = p->L.l4[i][k] * N4[q][x & y & 1 ? 2 : (x | y) & 1 ? 1 : 0]; }
        for (int k = 0; k < 64; k++) { const int z = Z8[0][k], x = z & 7, y = z >> 3; D.S8[i][q][z] = p->L.l8[i][k] * N8[q][!(x & 3) && !(y & 3) ? 0 : x & 1 && y & 1 ? 1 : (x & 3) == 2 && (y & 3) == 2 ? 2 : (!(x & 3) && y & 1) || (x & 1 && !(y & 3)) ? 3 : (!(x & 3) && (y & 3) == 2) || ((x & 3) == 2 && !(y & 3)) ? 4 : 5]; } }
}

/* ---------- pictures that are kept ---------- */
static int start(const Sps *S, int id)
{
    const int mb = S->mw * S->mh; if (S->cl + D.w > S->mw * 16 || S->ct + D.h > S->mh * 16 || S->rgb) return -1; for (int i = 0; i < D.nshot; i++) if (D.shot[i].out) D.shot[i].out = 2; for (int i = 0; i < D.nshot; i++) D.shot[i].sref = D.shot[i].lref = 0;
    if (!D.s || D.s->mw != S->mw || D.s->mh != S->mh || D.s->cf != S->cf) { if (D.nshot) { for (int i = 0; i < D.nshot; i++) if (D.shot[i].out) return -1; } /* (shortcut: another size in the middle of a video is refused, as the converter does for every format) */
        D.nshot = 0; D.cw = S->cf == 3 ? 16 : S->cf ? 8 : 0; D.ch = S->cf > 1 ? 16 : S->cf ? 8 : 0; D.st[0] = S->mw * 16; D.st[1] = D.st[2] = S->mw * D.cw; D.nmb = mb;
        D.mt = D.room(mb); D.cbp = D.room(mb); D.t8 = D.room(mb); D.cpm = D.room(mb); D.dir = D.room(mb); D.dcf = D.room(mb); D.nz = D.room((size_t)mb * 48); D.ipm = D.room((size_t)mb * 16); D.qp = D.room(mb); D.mvd[0] = D.room((size_t)mb * 32); D.mvd[1] = D.room((size_t)mb * 32); D.sln = D.room((size_t)mb * sizeof(int)); D.eg = D.room((size_t)mb * sizeof(Edge)); }
    D.s = S; D.spsid = id; D.tall = S->cf > 1; D.scaled = -1; return 0;
}
static Shot *fresh(void)
{
    Shot *q = 0; const size_t mb = D.nmb; for (int i = 0; i < D.nshot && !q; i++) { Shot *t = &D.shot[i]; if (!t->sref && !t->lref && !t->out && t != D.cur) q = t; }
    if (!q) { if (D.nshot == 40) return 0; q = &D.shot[D.nshot++]; ZERO(q, sizeof(*q)); q->d[0] = D.room(mb * 512); for (int c = 1; c < 3; c++) q->d[c] = D.cw ? D.room(mb * D.cw * D.ch * 2) : 0; for (int l = 0; l < 2; l++) { q->mv[l] = D.room(mb * 64); q->ref[l] = D.room(mb * 4); q->rid[l] = D.room(mb * 16); } q->kind = D.room(mb); }
    q->serial = ++D.serial; q->poc[0] = q->poc[1] = BIG; q->num = q->wrap = q->lnum = q->sref = q->lref = q->got = q->out = q->bad = 0; q->halves = D.struc != 3; q->id = -1; return q;
}
static int pocof(const Shot *s, int par) { return par == 1 ? s->poc[0] : par == 2 ? s->poc[1] : MIN(s->poc[0], s->poc[1]); }
static void slide(void) /* the oldest makes room */
{
    for (;;) { Shot *q = 0; int n = 0; for (int i = 0; i < D.nshot; i++) { Shot *t = &D.shot[i]; if (t == D.cur || (!t->sref && !t->lref)) continue; n++; if (t->sref && (!q || t->wrap < q->wrap)) q = t; } if (n < MAX(1, D.s->refs) || !q) return; q->sref = 0; }
}
static void wraps(int num) { for (int i = 0; i < D.nshot; i++) { Shot *t = &D.shot[i]; if (t->sref) t->wrap = t->num > num ? t->num - (1 << D.s->fn) : t->num; } }

/* the places of a slice's pictures. In fields each counts by itself */
static int lower(const Ref *a, const Ref *b, int how) /* does a come before b? */
{
    const Shot *s = a->s, *t = b->s; if (how == 0) return s->wrap > t->wrap; if (how == 3) return s->lnum < t->lnum; { const int x = pocof(s, a->par), y = pocof(t, b->par), c = D.cpoc[0], xa = how == 1 ? x <= c : x > c, ya = how == 1 ? y <= c : y > c; if (xa != ya) return xa; return (how == 1) == xa ? x > y : x < y; }
}
static int sorted(Ref *o, int longs, int how)
{
    int n = 0; for (int i = 0; i < D.nshot; i++) { Shot *t = &D.shot[i]; const int m = longs ? t->lref : t->sref; Ref r; int k; if (D.struc == 3 ? m != 3 || t == D.cur : !m) continue; r.s = t; r.par = D.struc == 3 ? 3 : t->got ? t->got & 3 : 3; for (k = n; k > 0 && lower(&r, &o[k - 1], how); k--) if (k < 40) o[k] = o[k - 1]; o[k] = r; if (n < 39) n++; } return n;
}
static int fields(Ref *o, int n, const Ref *in, int m, int longs) /* one of this kind, one of the other, as long as there are both */
{
    int at[2] = { 0, 0 }, par = D.struc; for (;;) { int *i = &at[par != D.struc]; while (*i < m && !((longs ? in[*i].s->lref : in[*i].s->sref) & par)) ++*i; if (*i >= m) break; if (n < 32) { o[n].s = in[*i].s; o[n++].par = par; } ++*i; par ^= 3; }
    par ^= 3; for (int *i = &at[par != D.struc]; *i < m; ++*i) if ((longs ? in[*i].s->lref : in[*i].s->sref) & par && n < 32) { o[n].s = in[*i].s; o[n++].par = par; } return n;
}
static int places(Rb *b) /* −1: damaged */
{
    Ref t[41]; const int most = D.struc == 3 ? 1 << D.s->fn : 2 << D.s->fn, now = D.struc == 3 ? D.num : 2 * D.num + 1; wraps(D.num); ZERO(D.list, sizeof(D.list));
    for (int l = 0; l < (D.type == 1 ? 2 : 1); l++) { Ref *o = D.list[l]; int n = 0, m = sorted(t, 0, D.type == 1 ? l + 1 : 0); if (D.struc == 3) { for (int i = 0; i < m && n < 32; i++) o[n++] = t[i]; m = sorted(t, 1, 3); for (int i = 0; i < m && n < 32; i++) o[n++] = t[i]; } else { n = fields(o, 0, t, m, 0); m = sorted(t, 1, 3); n = fields(o, n, t, m, 1); }
        if (l && n > 1) { int same = 1; for (int i = 0; i < n; i++) if (o[i].s != D.list[0][i].s || o[i].par != D.list[0][i].par) same = 0; if (same) { const Ref q = o[0]; o[0] = o[1]; o[1] = q; } } }
    for (int l = 0; l < (D.type == 1 ? 2 : 1); l++) if (u(b, 1)) { int pred = now, at = 0; Ref *o = D.list[l]; for (;;) { const uint32_t k = ue(b); uint32_t v; Ref r = { 0, 3 }; if (k == 3) break; if (k > 3 || at >= D.n[l]) return -1; v = ue(b);
            if (k < 2) { int want; if (v >= (uint32_t)most) return -1; pred += k ? (int)v + 1 : -(int)v - 1; if (pred < 0) pred += most; if (pred >= most) pred -= most; want = pred > now ? pred - most : pred; if (D.struc != 3) { r.par = want & 1 ? D.struc : D.struc ^ 3; want = (want - (want & 1)) / 2; } for (int i = 0; i < D.nshot; i++) { Shot *q = &D.shot[i]; if ((q->sref & r.par) == r.par && q->wrap == want && (D.struc != 3 || q != D.cur)) r.s = q; } }
            else { int want = v; if (D.struc != 3) { r.par = v & 1 ? D.struc : D.struc ^ 3; want = v >> 1; } for (int i = 0; i < D.nshot; i++) { Shot *q = &D.shot[i]; if ((q->lref & r.par) == r.par && q->lnum == want) r.s = q; } }
            if (!r.s) { D.bad++; continue; } { Ref was = r; for (int i = at; i <= D.n[l] && i < 33; i++) { const Ref q = o[i]; o[i] = was; was = q; if (q.s == r.s && q.par == r.par) break; } } at++; } }
    for (int l = 0; l < (D.type == 1 ? 2 : 1); l++) { Ref any = { 0, 0 }; for (int i = 0; i < 33 && !any.s; i++) any = D.list[l][i]; if (!any.s) { for (int i = 0; i < D.nshot; i++) if (&D.shot[i] != D.cur && D.shot[i].got == 3 && D.shot[i].used) { any.s = &D.shot[i]; any.par = D.struc; } } if (!any.s) return -1; for (int i = 0; i < D.n[l]; i++) if (!D.list[l][i].s) D.list[l][i] = any; }
    return 0;
}
/* what the picture says about those that are kept, for when it is done */
static struct { int n, op[40], a[40], b[40], any, lt, drop; } K;
static void marks(Rb *b) { ZERO(&K, sizeof(K)); if (D.idr) { K.drop = u(b, 1); K.lt = u(b, 1); return; } if ((K.any = u(b, 1))) for (;;) { const int o = ue(b); if (o < 1 || o > 6 || K.n >= 40) break; K.op[K.n] = o; if (o == 1 || o == 3) K.a[K.n] = ue(b); if (o == 2) K.a[K.n] = ue(b); if (o == 3 || o == 6) K.b[K.n] = ue(b); if (o == 4) K.a[K.n] = ue(b); K.n++; } }
static void keep_(void)
{
    Shot *c = D.cur; const int now = D.struc == 3 ? D.num : 2 * D.num + 1; if (!D.idc) return; wraps(D.num); D.mmco5 = 0;
    if (D.idr) { for (int i = 0; i < D.nshot; i++) if (&D.shot[i] != c) D.shot[i].sref = D.shot[i].lref = 0; if (K.lt) { c->lref |= D.struc; c->lnum = 0; } else c->sref |= D.struc; c->wrap = D.num; return; }
    if (!K.any) { if (!(D.second && c->sref)) slide(); c->sref |= D.struc; c->wrap = D.num; return; }
    for (int k = 0; k < K.n; k++) { const int o = K.op[k]; int par = 3, want;
        if (o == 1 || o == 3) { want = now - K.a[k] - 1; if (D.struc != 3) { par = want & 1 ? D.struc : D.struc ^ 3; want = (want - (want & 1)) / 2; } for (int i = 0; i < D.nshot; i++) { Shot *q = &D.shot[i]; if (!(q->sref & par) || q->wrap != want || (D.struc == 3 && q == c)) continue; if (o == 3) { for (int j = 0; j < D.nshot; j++) if (D.shot[j].lref && D.shot[j].lnum == K.b[k] && &D.shot[j] != q) D.shot[j].lref = 0; if (q->lref && q->lnum != K.b[k]) q->lref = 0; q->lref |= par; q->lnum = K.b[k]; } q->sref &= ~par; break; } }
        else if (o == 2) { want = K.a[k]; if (D.struc != 3) { par = want & 1 ? D.struc : D.struc ^ 3; want >>= 1; } for (int i = 0; i < D.nshot; i++) if (D.shot[i].lref && D.shot[i].lnum == want) D.shot[i].lref &= ~par; }
        else if (o == 4) { for (int i = 0; i < D.nshot; i++) if (D.shot[i].lref && D.shot[i].lnum >= K.a[k]) D.shot[i].lref = 0; }
        else if (o == 5) { for (int i = 0; i < D.nshot; i++) if (&D.shot[i] != c || D.struc == 3) D.shot[i].sref = D.shot[i].lref = 0; else c->sref = c->lref = 0; D.mmco5 = 1; }
        else if (o == 6) { for (int i = 0; i < D.nshot; i++) if (D.shot[i].lref && D.shot[i].lnum == K.b[k] && &D.shot[i] != c) D.shot[i].lref = 0; c->lref |= D.struc; c->lnum = K.b[k]; } }
    if (!(c->lref & D.struc)) { if (!(D.second && (c->sref || c->lref))) slide(); c->sref |= D.struc; c->wrap = D.num; }
    if (D.mmco5) { const int t = D.struc == 3 ? MIN(c->poc[0], c->poc[1]) : c->poc[D.struc - 1]; for (int i = 0; i < D.nshot; i++) if (D.shot[i].out && &D.shot[i] != c) D.shot[i].out = 2; if (D.struc & 1) c->poc[0] -= t; if (D.struc & 2) c->poc[1] -= t; c->num = c->wrap = 0; }
}

/* ---------- beside this macroblock ---------- */
static inline int near(int mb) { return mb >= 0 && D.sln[mb] == D.sl ? mb : -1; }
static Spot spot(int x, int y, int W, int H) /* (table 6-4) */
{
    const int w = D.s->mw; Spot s = { -1, x & (W - 1), y }; if (x >= 0 && x < W && y >= 0) { s.mb = D.mb; return s; } if (x >= W && y >= 0) return s;
    if (!D.mbaff) { const int up = D.struc == 3 ? w : 2 * w, top = D.struc == 3 ? D.my > 0 : D.my > 1; if (y >= 0) { if (D.mx) s.mb = near(D.mb - 1); return s; } s.y = y + H; if (!top || (x < 0 && !D.mx) || (x >= W && D.mx == w - 1)) return s; s.mb = near(D.mb - up + (x < 0 ? -1 : x >= W)); return s; }
    { const int low = D.my & 1, pair = D.mb - low * w, f = D.mfld; int a, yy = y;
      if (y >= 0) { if (!D.mx || (a = near(pair - 1)) < 0) return s; { const int g = D.cur->kind[a] & 1; if (f == g) { s.mb = a + low * w; return s; } if (!f) { yy = y + low * H; s.mb = a + (yy & 1) * w; s.y = yy >> 1; } else { yy = 2 * y + low; s.mb = a + (yy >= H) * w; s.y = yy & (H - 1); } return s; } }
      if (low && !f) { if (x >= W) return s; if (x >= 0) { s.mb = D.mb - w; s.y = y + H; return s; } if (!D.mx || (a = near(pair - 1)) < 0) return s; if (D.cur->kind[a] & 1) { s.mb = a + w; s.y = (y + H) >> 1; } else { s.mb = a; s.y = y + H; } return s; }
      if (D.my < 2 || (x < 0 && !D.mx) || (x >= W && D.mx == w - 1)) return s; a = near(pair - 2 * w + (x < 0 ? -1 : x >= W)); if (a < 0) return s;
      if (!f || low) { s.mb = a + w; s.y = y + H; } else if (D.cur->kind[a] & 1) { s.mb = a; s.y = y + H; } else { s.mb = a + w; s.y = 2 * y + H; } return s; }
}

/* ---------- the arithmetic decoder ---------- */
static inline void more(void) { if (D.k < 16) { uint32_t t = 0; for (int i = 0; i < 4; i++) t = t << 8 | (D.bp + i < D.be ? D.bp[i] : 0); D.bp += 4; D.v = D.v << 32 | t; D.k += 32; } }
static void begin(const uint8_t *p, const uint8_t *e) { D.bp = p; D.be = e; D.v = 0; D.k = -9; D.r = 510; more(); }
static inline int bin(int i)
{
    const int c = D.c[i], s = c >> 1, l = LPS[s][D.r >> 6 & 3]; uint64_t t; int v = c & 1; D.r -= l; t = (uint64_t)D.r << D.k;
    if (D.v < t) { if (s < 62) D.c[i] = c + 2; if (D.r < 256) { D.r <<= 1; D.k--; } } else { const int z = __builtin_clz(l) - 23; D.v -= t; D.r = l << z; D.k -= z; D.c[i] = s ? NLPS[s] << 1 | v : !v; v ^= 1; }
    more(); return v;
}
static inline int pass(void) { uint64_t t; D.k--; t = (uint64_t)D.r << D.k; if (D.v >= t) { D.v -= t; more(); return 1; } more(); return 0; }
static int stop(void) { uint64_t t; D.r -= 2; t = (uint64_t)D.r << D.k; if (D.v >= t) return 1; if (D.r < 256) { D.r <<= 1; D.k--; more(); } return 0; }
static void contexts(void)
{
    const int q = CLIP(0, 51, D.qps), w = D.type == 2 ? 0 : D.cinit + 1; for (int i = 0; i < 1024; i++) { const int v = CLIP(1, 126, ((CTX[w][i][0] * q) >> 4) + CTX[w][i][1]); D.c[i] = v < 64 ? (63 - v) << 1 : (v - 64) << 1 | 1; } D.lastdq = 0;
}

/* ---------- the numbers of a block ---------- */
static int cavuev(void) { Bits *b = &D.b; uint64_t v; int z; fill(b); v = b->v; z = v ? __builtin_clzll(v) : 64; if (z > 31) { b->left = -1; return 0; } skip(b, z); fill(b); return (int)(get(b, z + 1) - 1); }
static int cavsev(void) { const uint32_t v = cavuev(); return v & 1 ? (int)((v + 1) >> 1) : -(int)(v >> 1); }
/* → how many. o: where they go, by z; from: the first place; most: how many places */
static int cavlc(int32_t *o, const uint8_t *z, int step, const int32_t *m, int sh, int most, int nc)
{
    Bits *b = &D.b; int32_t lv[16]; int t, n, ones, sl, left, at; fill(b); t = b->v >> 48; if (nc >= 8) { const int c = b->v >> 58; skip(b, 6); ones = c & 3; n = (c >> 2) + 1; if (c == 3) n = ones = 0; } else { t = tok[nc < 0 ? 2 - nc : nc < 2 ? 0 : nc < 4 ? 1 : 2][t]; if (!t) { b->left = -1; return -1; } skip(b, t >> 8); t &= 255; n = t >> 2; ones = t & 3; }
    if (!n) return 0; if (n > most || ones > n) { b->left = -1; return -1; } for (int i = 0; i < ones; i++) lv[i] = get(b, 1) ? -1 : 1; sl = n > 10 && ones < 3;
    for (int i = ones; i < n; i++) { int p, c, s; fill(b); p = b->v ? __builtin_clzll(b->v) : 64; if (p > 30) { b->left = -1; return -1; } skip(b, p + 1); fill(b); s = p == 14 && !sl ? 4 : p >= 15 ? p - 3 : sl; c = MIN(15, p) << sl; if (s) c += get(b, s); if (p >= 15 && !sl) c += 15; if (p >= 16) c += (1 << (p - 3)) - 4096; if (i == ones && ones < 3) c += 2; lv[i] = c & 1 ? (-c - 1) >> 1 : (c + 2) >> 1; if (!sl) sl = 1; if (ABS(lv[i]) > 3 << (sl - 1) && sl < 6) sl++; }
    left = 0; if (n < most) { const uint8_t *e; fill(b); e = most == 4 ? zer4[n - 1][b->v >> 61] : most == 8 ? zer8[n - 1][b->v >> 59] : zer[n - 1][b->v >> 55]; if (!e[0]) { b->left = -1; return -1; } skip(b, e[0]); left = e[1]; if (left + n > most) { b->left = -1; return -1; } } at = left + n - 1;
    for (int i = 0; i < n; i++) { const int p = z[at * step]; o[p] = m ? sh < 0 ? (lv[i] * m[p] + (1 << (-sh - 1))) >> -sh : (int32_t)((uint32_t)(lv[i] * m[p]) << sh) : lv[i]; if (left && i < n - 1) { const uint8_t *e; fill(b); e = run[MIN(left, 7) - 1][b->v >> 53]; if (!e[0]) { b->left = -1; return -1; } skip(b, e[0]); left -= e[1]; if (left < 0) { b->left = -1; return -1; } at -= e[1]; } at--; }
    return b->left < 0 ? -1 : n;
}
static int cabac(int32_t *o, const uint8_t *z, const int32_t *m, int sh, int most, int cat)
{
    static const uint16_t SG[2][14] = { { 105, 105, 105, 105, 105, 402, 484, 484, 484, 660, 528, 528, 528, 718 }, { 277, 277, 277, 277, 277, 436, 776, 776, 776, 675, 820, 820, 820, 733 } }, LA[2][14] = { { 166, 166, 166, 166, 166, 417, 572, 572, 572, 690, 616, 616, 616, 748 }, { 338, 338, 338, 338, 338, 451, 864, 864, 864, 699, 908, 908, 908, 757 } }, AB[14] = { 227, 227, 227, 227, 227, 426, 952, 952, 952, 708, 982, 982, 982, 766 };
    static const uint8_t O1[14] = { 0, 15, 29, 44, 47, 0, 0, 15, 29, 0, 0, 15, 29, 0 }, O2[14] = { 0, 10, 20, 30, 39, 0, 0, 10, 20, 0, 0, 10, 20, 0 };
    const int f = D.mfld, sg = SG[f][cat] + O1[cat], la = LA[f][cat] + O1[cat], ab = AB[cat] + O2[cat], big = most == 64; uint8_t at[64]; int n = 0, i, one = 0, two = 0;
    for (i = 0; i < most - 1; i++) { const int k = cat == 3 ? MIN(i / (most >> 2), 2) : big ? AT8[f][i] : i; if (bin(sg + k)) { at[n++] = i; if (bin(la + (cat == 3 ? k : big ? AT8[2][i] : i))) break; } } if (i == most - 1) at[n++] = i;
    for (int j = n - 1; j >= 0; j--) { int v = 0; const int p = z[at[j]]; if (bin(ab + (two ? 0 : MIN(4, 1 + one)))) { const int c = ab + 5 + MIN(4 - (cat == 3), two); v = 1; while (v < 14 && bin(c)) v++; if (v >= 14) { int k = 0; while (k < 24 && pass()) { v += 1 << k; k++; } while (k--) v += pass() << k; } two++; } else one++; v++; if (pass()) v = -v; o[p] = m ? sh < 0 ? (v * m[p] + (1 << (-sh - 1))) >> -sh : (int32_t)((uint32_t)(v * m[p]) << sh) : v; }
    return n;
}

/* ---------- from waves to points ---------- */
static void add4(px *o, ptrdiff_t st, int32_t *c, int top)
{
    for (int i = 0; i < 4; i++) { int32_t *s = c + i * 4; const int a = s[0] + s[2], b = s[0] - s[2], e = (s[1] >> 1) - s[3], f = s[1] + (s[3] >> 1); s[0] = a + f; s[1] = b + e; s[2] = b - e; s[3] = a - f; }
    for (int i = 0; i < 4; i++) { const int32_t *s = c + i; const int a = s[0] + s[8], b = s[0] - s[8], e = (s[4] >> 1) - s[12], f = s[4] + (s[12] >> 1), v[4] = { a + f, b + e, b - e, a - f }; for (int y = 0; y < 4; y++) { const int x = o[y * st + i] + ((v[y] + 32) >> 6); o[y * st + i] = CLIP(0, top, x); } }
    ZERO(c, 64);
}
static inline void half8(int32_t *s, int k)
{
    const int a = s[0] + s[4 * k], b = s[0] - s[4 * k], c = (s[2 * k] >> 1) - s[6 * k], d = s[2 * k] + (s[6 * k] >> 1), e0 = a + d, e1 = b + c, e2 = b - c, e3 = a - d, f = s[5 * k] - s[3 * k] - s[7 * k] - (s[7 * k] >> 1), g = s[k] + s[7 * k] - s[3 * k] - (s[3 * k] >> 1), h = s[7 * k] - s[k] + s[5 * k] + (s[5 * k] >> 1), i = s[3 * k] + s[5 * k] + s[k] + (s[k] >> 1);
    const int p = f + (i >> 2), q = g + (h >> 2), r = (g >> 2) - h, t = i - (f >> 2); s[0] = e0 + t; s[k] = e1 + r; s[2 * k] = e2 + q; s[3 * k] = e3 + p; s[4 * k] = e3 - p; s[5 * k] = e2 - q; s[6 * k] = e1 - r; s[7 * k] = e0 - t;
}
static void add8(px *o, ptrdiff_t st, int32_t *c, int top) { for (int i = 0; i < 8; i++) half8(c + i * 8, 1); for (int i = 0; i < 8; i++) half8(c + i, 8); for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { const int v = o[y * st + x] + ((c[y * 8 + x] + 32) >> 6); o[y * st + x] = CLIP(0, top, v); } ZERO(c, 256); }
static void exact(px *o, ptrdiff_t st, int32_t *c, int n, int way) /* nothing was lost: the numbers are differences. way 0: from the line above, 1: from the left */
{
    if (!way) for (int y = 1; y < n; y++) for (int x = 0; x < n; x++) c[y * n + x] += c[(y - 1) * n + x]; if (way == 1) for (int y = 0; y < n; y++) for (int x = 1; x < n; x++) c[y * n + x] += c[y * n + x - 1]; for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) o[y * st + x] += c[y * n + x]; ZERO(c, (size_t)n * n * 4);
}

/* ---------- points from those beside them ---------- */
static void fillin(px *o, ptrdiff_t st, int w, int h, int v) { for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) o[y * st + x] = v; }
/* e: the points around, from the lower left over the corner e[n] to the far right. have: 1 left, 2 above, 8 corner */
static int small(px *o, ptrdiff_t st, int n, const int *e, int way, int have, int mid)
{
    const int *t = e + n + 1, *l = e + n - 1, lg = n == 4 ? 2 : 3; /* t[x]: above; l[-y]: left */
    static const uint8_t NEED[9] = { 2, 1, 0, 2, 11, 11, 11, 2, 1 }; if (way > 8 || (have & NEED[way]) != NEED[way]) return -1;
#define PUT(v) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) o[y * st + x] = (v)
#define F3(p) ((e[(p) - 1] + 2 * e[p] + e[(p) + 1] + 2) >> 2)
#define F2(p, q) ((e[p] + e[q] + 1) >> 1)
    switch (way) {
    case 0: PUT(t[x]); break; case 1: PUT(l[-y]); break;
    case 2: { int a = 0, b = 0; for (int i = 0; i < n; i++) { a += t[i]; b += l[-i]; } a = have & 1 && have & 2 ? (a + b + n) >> (lg + 1) : have & 2 ? (a + n / 2) >> lg : have & 1 ? (b + n / 2) >> lg : mid; fillin(o, st, n, n, a); break; }
    case 3: PUT(x + y == 2 * n - 2 ? (t[2 * n - 2] + 3 * t[2 * n - 1] + 2) >> 2 : (t[x + y] + 2 * t[x + y + 1] + t[x + y + 2] + 2) >> 2); break;
    case 4: PUT(F3(n + x - y)); break;
    case 5: PUT(2 * x - y >= 0 ? (2 * x - y) & 1 ? F3(n + x - (y >> 1)) : F2(n + x - (y >> 1), n + x - (y >> 1) + 1) : 2 * x - y == -1 ? F3(n) : F3(n - y + 2 * x + 1)); break;
    case 6: PUT(2 * y - x >= 0 ? (2 * y - x) & 1 ? F3(n - y + (x >> 1)) : F2(n - y + (x >> 1), n - y + (x >> 1) - 1) : 2 * y - x == -1 ? F3(n) : F3(n + x - 2 * y - 1)); break;
    case 7: PUT(y & 1 ? (t[x + (y >> 1)] + 2 * t[x + (y >> 1) + 1] + t[x + (y >> 1) + 2] + 2) >> 2 : (t[x + (y >> 1)] + t[x + (y >> 1) + 1] + 1) >> 1); break;
    default: PUT(x + 2 * y > 2 * n - 3 ? l[1 - n] : x + 2 * y == 2 * n - 3 ? (l[2 - n] + 3 * l[1 - n] + 2) >> 2 : (x & 1) ? (l[-(y + (x >> 1))] + 2 * l[-(y + (x >> 1) + 1)] + l[-(y + (x >> 1) + 2)] + 2) >> 2 : (l[-(y + (x >> 1))] + l[-(y + (x >> 1) + 1)] + 1) >> 1);
    }
    return 0;
}
static int around(const px *o, ptrdiff_t st, int n, int have, int *e) /* have: also 4 above right */
{
    const px *t = o - st; if (have & 1) for (int i = 0; i < n; i++) e[n - 1 - i] = o[i * st - 1]; else for (int i = 0; i < n; i++) e[i] = 0; e[n] = have & 8 ? t[-1] : 0; if (have & 2) { for (int i = 0; i < n; i++) e[n + 1 + i] = t[i]; for (int i = n; i < 2 * n; i++) e[n + 1 + i] = have & 4 ? t[i] : t[n - 1]; } else for (int i = 0; i < 2 * n; i++) e[n + 1 + i] = 0; return 0;
}
static void smooth(int *e, int have) /* 8 × 8: first the points around are made softer */
{
    int s[25]; CPY(s, e, sizeof(s)); if (have & 2) { e[9] = have & 8 ? (s[8] + 2 * s[9] + s[10] + 2) >> 2 : (3 * s[9] + s[10] + 2) >> 2; for (int i = 10; i < 24; i++) e[i] = (s[i - 1] + 2 * s[i] + s[i + 1] + 2) >> 2; e[24] = (s[23] + 3 * s[24] + 2) >> 2; }
    if (have & 8) e[8] = (have & 3) == 3 ? (s[7] + 2 * s[8] + s[9] + 2) >> 2 : have & 2 ? (3 * s[8] + s[9] + 2) >> 2 : have & 1 ? (3 * s[8] + s[7] + 2) >> 2 : s[8];
    if (have & 1) { e[7] = have & 8 ? (s[8] + 2 * s[7] + s[6] + 2) >> 2 : (3 * s[7] + s[6] + 2) >> 2; for (int i = 6; i > 0; i--) e[i] = (s[i + 1] + 2 * s[i] + s[i - 1] + 2) >> 2; e[0] = (s[1] + 3 * s[0] + 2) >> 2; }
}
static int slope(px *o, ptrdiff_t st, int w, int h, int top) /* a plane through the points around */
{
    const px *t = o - st; int H = 0, V = 0, a, b, c; for (int k = 1; k <= w / 2; k++) H += k * (t[w / 2 - 1 + k] - t[w / 2 - 1 - k]); for (int k = 1; k <= h / 2; k++) V += k * (o[(h / 2 - 1 + k) * st - 1] - o[(h / 2 - 1 - k) * st - 1]);
    b = w == 16 ? (5 * H + 32) >> 6 : (34 * H + 32) >> 6; c = h == 16 ? (5 * V + 32) >> 6 : (34 * V + 32) >> 6; a = 16 * (o[(h - 1) * st - 1] + t[w - 1]); for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { const int v = (a + b * (x - w / 2 + 1) + c * (y - h / 2 + 1) + 16) >> 5; o[y * st + x] = CLIP(0, top, v); } return 0;
}
static int whole16(px *o, ptrdiff_t st, int way, int have, int mid, int top)
{
    const px *t = o - st; if (way == 0) { if (!(have & 2)) return -1; for (int y = 0; y < 16; y++) CPY(o + y * st, t, 32); } else if (way == 1) { if (!(have & 1)) return -1; for (int y = 0; y < 16; y++) fillin(o + y * st, st, 16, 1, o[y * st - 1]); }
    else if (way == 2) { int a = 0, b = 0; if (have & 2) for (int i = 0; i < 16; i++) a += t[i]; if (have & 1) for (int i = 0; i < 16; i++) b += o[i * st - 1]; fillin(o, st, 16, 16, (have & 3) == 3 ? (a + b + 16) >> 5 : have & 3 ? (a + b + 8) >> 4 : mid); } else { if ((have & 11) != 11) return -1; slope(o, st, 16, 16, top); } return 0;
}
static int colour(px *o, ptrdiff_t st, int way, int have, int low, int mid, int top) /* 0 even, 1 across, 2 down, 3 plane. low: may the lower half take from the left? */
{
    const int h = D.ch; const px *t = o - st; if (way && !low) have &= ~1; if (way == 1) { if (!(have & 1)) return -1; for (int y = 0; y < h; y++) fillin(o + y * st, st, 8, 1, o[y * st - 1]); } else if (way == 2) { if (!(have & 2)) return -1; for (int y = 0; y < h; y++) CPY(o + y * st, t, 16); } else if (way == 3) { if ((have & 11) != 11) return -1; slope(o, st, 8, h, top); }
    else { int v[8]; for (int i = 0; i < h / 2; i++) { const int x = i & 1, y = i >> 1; int a = 0, b = 0, up = have & 2, l = y < h / 8 ? have & 1 : low; for (int k = 0; k < 4; k++) { if (up) a += t[x * 4 + k]; if (l) b += o[(y * 4 + k) * st - 1]; } if (x && !y && up) l = 0; else if (!x && y && l) up = 0; v[i] = up && l ? (a + b + 4) >> 3 : up ? (a + 2) >> 2 : l ? (b + 2) >> 2 : mid; }
        for (int i = 0; i < h / 2; i++) fillin(o + (i >> 1) * 4 * st + (i & 1) * 4, st, 4, 4, v[i]); } return 0;
}

/* ---------- movement ---------- */
static Ref refof(int l, int i) { Ref r; if (!D.mfld || !D.mbaff) return D.list[l][i]; r = D.list[l][i >> 1]; r.par = (D.my & 1) + 1; if (i & 1) r.par ^= 3; return r; }
static int beside(int l, int x, int y, int z, Mv *m) /* → which picture it comes from; −1 none, −2 it isn't there. z: this block's number, those behind it aren't there yet */
{
    Spot s; int r; m->x = m->y = 0; if (x >= 0 && y >= 0 && x < 16) { if (ORD[(y & 12) + (x >> 2)] >= z) return -2; s.mb = D.mb; s.x = x; s.y = y; } else { s = spot(x, y, 16, 16); if (s.mb < 0) return -2; }
    r = D.cur->ref[l][s.mb * 4 + (s.y >> 3) * 2 + (s.x >> 3)]; if (r < 0) return -1; *m = D.cur->mv[l][s.mb * 16 + (s.y & 12) + (s.x >> 2)]; if (D.mbaff && s.mb != D.mb) { const int g = D.cur->kind[s.mb] & 1; if (g && !D.mfld) { m->y *= 2; r >>= 1; } else if (!g && D.mfld) { m->y /= 2; r *= 2; } } return r;
}
static inline int mid3(int a, int b, int c) { const int lo = MIN(a, b), hi = MAX(a, b); return c < lo ? lo : c > hi ? hi : c; }
static Mv guess(int l, int x, int y, int w, int h, int ref)
{
    Mv a, b, c; const int z = ORD[(y & 12) + (x >> 2)], ra = beside(l, x - 1, y, z, &a), rb = beside(l, x, y - 1, z, &b); int rc = beside(l, x + w, y - 1, z, &c); if (rc == -2) rc = beside(l, x - 1, y - 1, z, &c);
    if (w == 16 && h == 8) { if (!y) { if (rb == ref) return b; } else if (ra == ref) return a; } if (w == 8 && h == 16) { if (!x) { if (ra == ref) return a; } else if (rc == ref) return c; }
    if (rb == -2 && rc == -2 && ra != -2) return a; { const int n = (ra == ref) + (rb == ref) + (rc == ref); if (n == 1) return ra == ref ? a : rb == ref ? b : c; } return (Mv){ mid3(a.x, b.x, c.x), mid3(a.y, b.y, c.y) };
}
static void setmv(int l, int x, int y, int w, int h, Mv v) { Mv *m = D.cur->mv[l] + D.mb * 16; for (int j = y >> 2; j < (y + h) >> 2; j++) for (int i = x >> 2; i < (x + w) >> 2; i++) m[j * 4 + i] = v; }
static void setref(int l, int b8, int r) { D.cur->ref[l][D.mb * 4 + b8] = r; if (r >= 0) { const Ref q = refof(l, r); D.cur->rid[l][D.mb * 4 + b8] = q.s->serial * 4 + q.par; } else D.cur->rid[l][D.mb * 4 + b8] = -1; }
/* what lies at the same place in the first picture of the second list */
typedef struct { Mv mv; int ref, rid, how; } Col; /* how: 0 as here, 1 from a whole picture to a field, 2 the other way */
static Col there(int x, int y)
{
    const Ref q = D.list[1][0]; const Shot *s = q.s; const int w = D.s->mw, field = D.mfld, row = D.my & ~1; Col c; int mb, yy = y, k;
    c.how = 0; { const int g = D.s->whole ? 0 : s->kind[row * w + D.mx] & 1; /* (a pair is all one or all the other) */
        if (field && g) mb = (row + (D.struc == 3 ? D.my & 1 : s->halves ? q.par == 2 : D.struc == 2)) * w + D.mx; else if (field) { mb = (row + (y >> 3)) * w + D.mx; yy = (2 * y) & 15; c.how = 1; } else if (g) { mb = (row + D.colbot) * w + D.mx; yy = 8 * (D.my & 1) + 4 * (y >> 3); c.how = 2; } else mb = D.mb; }
    k = mb * 4 + (yy >> 3) * 2 + (x >> 3); c.ref = -1; c.rid = -1; c.mv = (Mv){ 0, 0 }; if (s->kind[mb] & 2) return c; for (int l = 0; l < 2; l++) if (s->ref[l][k] >= 0) { c.ref = s->ref[l][k]; c.rid = s->rid[l][k]; c.mv = s->mv[l][mb * 16 + (yy & 12) + (x >> 2)]; break; } return c;
}
static void direct(int which) /* which of the four 8 × 8 */
{
    const int step = D.s->d8 ? 8 : 4; if (D.direct) { int r[2]; Mv p[2]; const Ref one = refof(1, 0); const int shortly = !(one.s->lref & one.par);
        for (int l = 0; l < 2; l++) { Mv a, b, c; const int ra = beside(l, -1, 0, 0, &a), rb = beside(l, 0, -1, 0, &b); int rc = beside(l, 16, -1, 0, &c); if (rc == -2) rc = beside(l, -1, -1, 0, &c); r[l] = -1; if (ra >= 0) r[l] = ra; if (rb >= 0 && (r[l] < 0 || rb < r[l])) r[l] = rb; if (rc >= 0 && (r[l] < 0 || rc < r[l])) r[l] = rc; p[l] = (Mv){ 0, 0 }; if (r[l] >= 0) p[l] = guess(l, 0, 0, 16, 16, r[l]); }
        const int none = r[0] < 0 && r[1] < 0; if (none) r[0] = r[1] = 0; for (int i = 0; i < 4; i++) if (which >> i & 1) { setref(0, i, r[0]); setref(1, i, r[1]); for (int y = (i >> 1) * 8; y < (i >> 1) * 8 + 8; y += step) for (int x = (i & 1) * 8; x < (i & 1) * 8 + 8; x += step) { int still = 0; if (shortly && !none && (!r[0] || !r[1])) { const Col c = there(step == 8 ? (x >> 3) * 12 : x, step == 8 ? (y >> 3) * 12 : y); still = !c.ref && c.mv.x >= -1 && c.mv.x <= 1 && c.mv.y >= -1 && c.mv.y <= 1; }
                for (int l = 0; l < 2; l++) setmv(l, x, y, step, step, r[l] < 0 || (!r[l] && still) ? (Mv){ 0, 0 } : p[l]); } } return; }
    for (int i = 0; i < 4; i++) if (which >> i & 1) for (int y = (i >> 1) * 8; y < (i >> 1) * 8 + 8; y += step) for (int x = (i & 1) * 8; x < (i & 1) * 8 + 8; x += step) {
        const Col c = there(step == 8 ? (x >> 3) * 12 : x, step == 8 ? (y >> 3) * 12 : y); int r0 = 0, k = D.mbaff && D.mfld ? 1 + (D.my & 1) : 0; Mv v = c.mv, a, b; if (c.ref >= 0) { int want = c.rid; const int n = k ? D.n[0] * 2 : D.n[0]; if (c.how == 1) want = (want & ~3) | (k ? k : D.struc); if (c.how == 2) want |= 3; for (r0 = 0; r0 < n; r0++) { const Ref q = refof(0, r0); if (q.s->serial * 4 + q.par == want) break; } if (r0 == n) { r0 = 0; D.bad++; } }
        if (c.how == 1) v.y /= 2; if (c.how == 2) v.y *= 2; if (D.dsf[k][r0] == BIG) { a = v; b = (Mv){ 0, 0 }; } else { a.x = (D.dsf[k][r0] * v.x + 128) >> 8; a.y = (D.dsf[k][r0] * v.y + 128) >> 8; b.x = a.x - v.x; b.y = a.y - v.y; } if (!(x & 7) && !(y & 7)) { setref(0, i, r0); setref(1, i, 0); } setmv(0, x, y, step, step, a); setmv(1, x, y, step, step, b); }
}
/* a piece of an earlier picture, in quarters of a point */
static const px *within(const px *s, ptrdiff_t st, int W, int H, int x, int y, int w, int h, px *t, ptrdiff_t *ts) /* (beyond its edge the last points go on) */
{
    if (x >= 0 && y >= 0 && x + w <= W && y + h <= H) { *ts = st; return s + y * st + x; } for (int j = 0; j < h; j++) { const px *l = s + CLIP(0, H - 1, y + j) * st; for (int i = 0; i < w; i++) t[j * 24 + i] = l[CLIP(0, W - 1, x + i)]; } *ts = 24; return t;
}
#define SIX(p, d) ((p)[-2 * (d)] - 5 * (p)[-(d)] + 20 * (p)[0] + 20 * (p)[d] - 5 * (p)[2 * (d)] + (p)[3 * (d)])
static void bright(px *o, const px *s, ptrdiff_t st, int W, int H, int x, int y, int w, int h, int top)
{
    px t[24 * 24]; ptrdiff_t ts; const int fx = x & 3, fy = y & 3; const px *p; x >>= 2; y >>= 2; if (x < -40) x = -40; if (y < -40) y = -40; if (x > W + 24) x = W + 24; if (y > H + 24) y = H + 24; p = within(s, st, W, H, x - 2, y - 2, w + 5, h + 5, t, &ts) + 2 * ts + 2;
    if (!fx && !fy) { for (int j = 0; j < h; j++) CPY(o + j * 16, p + j * ts, (size_t)w * 2); return; } px a[256], b[256]; int two = 0;
#define ALL for (int j = 0; j < h; j++) for (int i = 0; i < w; i++)
    if (fx == 2 && fy || fy == 2 && fx) { int m[21 * 16]; /* the very middle, and the half beside it */
        for (int j = -2; j < h + 3; j++) for (int i = 0; i < w; i++) m[(j + 2) * 16 + i] = SIX(p + j * ts + i, 1); ALL { const int v = (SIX(m + (j + 2) * 16 + i, 16) + 512) >> 10; a[j * 16 + i] = CLIP(0, top, v); } if (fx == 2 && fy != 2) { const int k = 2 + (fy == 3); ALL { const int v = (m[(j + k) * 16 + i] + 16) >> 5; b[j * 16 + i] = CLIP(0, top, v); } two = 1; } else if (fx != 2) { const px *q = p + (fx == 3); ALL { const int v = (SIX(q + j * ts + i, ts) + 16) >> 5; b[j * 16 + i] = CLIP(0, top, v); } two = 1; } }
    else if (fx && fy) { const px *q = p + (fy == 3) * ts, *r = p + (fx == 3); ALL { const int v = (SIX(q + j * ts + i, 1) + 16) >> 5; a[j * 16 + i] = CLIP(0, top, v); } ALL { const int v = (SIX(r + j * ts + i, ts) + 16) >> 5; b[j * 16 + i] = CLIP(0, top, v); } two = 1; }
    else { const ptrdiff_t d = fx ? 1 : ts; const int f = fx | fy; ALL { const int v = (SIX(p + j * ts + i, d) + 16) >> 5; a[j * 16 + i] = CLIP(0, top, v); } if (f != 2) { const px *q = p + (f == 3) * d; ALL b[j * 16 + i] = q[j * ts + i]; two = 1; } }
    if (two) ALL o[j * 16 + i] = (a[j * 16 + i] + b[j * 16 + i] + 1) >> 1; else for (int j = 0; j < h; j++) CPY(o + j * 16, a + j * 16, (size_t)w * 2);
}
static void tint(px *o, const px *s, ptrdiff_t st, int W, int H, int x, int y, int ybits, int w, int h)
{
    px t[24 * 24]; ptrdiff_t ts; const int fx = x & 7, fy = (y & ((1 << ybits) - 1)) << (3 - ybits); const px *p; x >>= 3; y >>= ybits; if (x < -40) x = -40; if (y < -40) y = -40; if (x > W + 24) x = W + 24; if (y > H + 24) y = H + 24; p = within(s, st, W, H, x, y, w + 1, h + 1, t, &ts);
    { const int A = (8 - fx) * (8 - fy), B = fx * (8 - fy), C = (8 - fx) * fy, E = fx * fy; ALL o[j * 16 + i] = (A * p[j * ts + i] + B * p[j * ts + i + 1] + C * p[(j + 1) * ts + i] + E * p[(j + 1) * ts + i + 1] + 32) >> 6; }
}
static void move(int x, int y, int w, int h)
{
    px P[2][3][256] __attribute__((aligned(16))); const int b8 = D.mb * 4 + (y >> 3) * 2 + (x >> 3), cf = D.s->cf, fld = D.struc != 3 || D.mfld, r[2] = { D.cur->ref[0][b8], D.cur->ref[1][b8] }, X = D.mx * 16 + x, Y = (D.struc != 3 ? D.my >> 1 : D.mfld ? D.my >> 1 : D.my) * 16 + y, H = D.s->mh * 16 >> fld;
    for (int l = 0; l < 2; l++) if (r[l] >= 0) { const Ref q = refof(l, r[l]); const Mv v = D.cur->mv[l][D.mb * 16 + (y & 12) + (x >> 2)]; const ptrdiff_t off = q.par == 2, k = fld ? 2 : 1; bright(P[l][0], q.s->d[0] + off * D.st[0], D.st[0] * k, D.st[0], H, X * 4 + v.x, Y * 4 + v.y, w, h, (1 << D.s->bd[0]) - 1);
        if (cf == 3) for (int c = 1; c < 3; c++) bright(P[l][c], q.s->d[c] + off * D.st[c], D.st[c] * k, D.st[c], H, X * 4 + v.x, Y * 4 + v.y, w, h, (1 << D.s->bd[1]) - 1);
        else if (cf) { const int own = D.struc != 3 ? D.struc : D.mfld ? (D.my & 1) + 1 : 3, vy = v.y + (cf == 1 && own != 3 && own != q.par ? own == 1 ? -2 : 2 : 0); for (int c = 1; c < 3; c++) tint(P[l][c], q.s->d[c] + off * D.st[c], D.st[c] * k, D.st[c], cf == 1 ? H >> 1 : H, X * 4 + v.x, (cf == 1 ? Y * 4 : Y * 4) + vy, cf == 1 ? 3 : 2, w >> 1, cf == 1 ? h >> 1 : h); } }
    for (int c = 0; c < (cf ? 3 : 1); c++) { const int cw = c && cf < 3 ? w >> 1 : w, ch = c && cf == 1 ? h >> 1 : h, top = (1 << D.s->bd[c > 0]) - 1, up = D.s->bd[c > 0] - 8; px *o = D.o[c] + (c && cf == 1 ? y >> 1 : y) * D.os[c] + (c && cf < 3 ? x >> 1 : x); const ptrdiff_t os = D.os[c]; const int hf = D.mbaff && D.mfld;
#define EACH for (int j = 0; j < ch; j++) for (int i = 0; i < cw; i++)
        if (r[0] >= 0 && r[1] >= 0) { const px *a = P[0][c], *b = P[1][c]; int w0 = 32, w1 = 32, n = 5, f = 0; if (D.wuse == 1) { const int i = r[0] >> hf, k = r[1] >> hf; w0 = D.wt[0][i][c]; w1 = D.wt[1][k][c]; n = D.lwd[c > 0]; f = ((D.wo[0][i][c] + D.wo[1][k][c]) * (1 << up) + 1) >> 1; } else if (D.wuse == 2) { w1 = D.iw[hf ? 1 + (D.my & 1) : 0][r[0]][r[1]]; w0 = 64 - w1; }
            if (D.wuse && !(w0 == 32 && w1 == 32 && n == 5 && !f)) EACH { const int v = ((a[j * 16 + i] * w0 + b[j * 16 + i] * w1 + (1 << n)) >> (n + 1)) + f; o[j * os + i] = CLIP(0, top, v); } else EACH o[j * os + i] = (a[j * 16 + i] + b[j * 16 + i] + 1) >> 1; }
        else { const int l = r[0] < 0; const px *a = P[l][c]; if (D.wuse == 1) { const int i = r[l] >> hf, wg = D.wt[l][i][c], n = D.lwd[c > 0], f = D.wo[l][i][c] * (1 << up), rd = n ? 1 << (n - 1) : 0; EACH { const int v = ((a[j * 16 + i] * wg + rd) >> n) + f; o[j * os + i] = CLIP(0, top, v); } } else for (int j = 0; j < ch; j++) CPY(o + j * os, a + j * 16, (size_t)cw * 2); } }
}
static int same(int b8, int k) /* are the movements of these 4 × 4 all one? */
{
    static const uint8_t F[4] = { 0, 2, 8, 10 }; for (int l = 0; l < 2; l++) { const Mv *m = D.cur->mv[l] + D.mb * 16; const int8_t *r = D.cur->ref[l] + D.mb * 4; if (k == 16) { for (int i = 1; i < 4; i++) if (r[i] != r[0]) return 0; if (r[0] >= 0) for (int i = 1; i < 16; i++) if (m[i].x != m[0].x || m[i].y != m[0].y) return 0; } else if (r[b8] >= 0) { m += F[b8]; if (m[0].x != m[1].x || m[0].y != m[1].y || m[0].x != m[4].x || m[0].y != m[4].y || m[0].x != m[5].x || m[0].y != m[5].y) return 0; } } return 1;
}
static void moves(void) { if (same(0, 16)) { move(0, 0, 16, 16); return; } for (int i = 0; i < 4; i++) { const int x = (i & 1) * 8, y = (i >> 1) * 8; if (same(i, 8)) move(x, y, 8, 8); else for (int k = 0; k < 4; k++) move(x + (k & 1) * 4, y + (k >> 1) * 4, 4, 4); } }

/* ---------- a macroblock ---------- */
static int count(int c, int x, int y, int W, int H) /* how many numbers the block beside has; −1: it isn't there */
{
    const Spot s = spot(x, y, W, H); return s.mb < 0 ? -1 : D.nz[s.mb][c * 16 + (s.y & 12) + (s.x >> 2)];
}
static inline int nc(int c, int x, int y, int W, int H) { const int a = count(c, x - 1, y, W, H), b = count(c, x, y - 1, W, H); return a >= 0 && b >= 0 ? (a + b + 1) >> 1 : a >= 0 ? a : b >= 0 ? b : 0; }
static int flag(int c, int x, int y, int W, int H, int eight) /* arithmetic: does the block beside have any? */
{
    const Spot s = spot(x, y, W, H); if (s.mb < 0) return D.mt[D.mb] & M_INTRA; if (D.mt[s.mb] & M_PCM) return 1; if (eight && !D.t8[s.mb]) return 0; return D.nz[s.mb][c * 16 + (s.y & 12) + (s.x >> 2)] != 0;
}
static int dcflag(int c) { int r = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); const int v = s.mb < 0 ? D.mt[D.mb] & M_INTRA : D.mt[s.mb] & M_PCM ? 1 : D.dcf[s.mb] >> c & 1; r |= (v != 0) << i; } return r; }
static const uint16_t CB[14] = { 85, 89, 93, 97, 101, 1012, 460, 464, 468, 1016, 472, 476, 480, 1020 };
/* one block. c: which colour; kind: 0 the sixteen middles, 1 the rest of those, 2 four by four, 5 eight by eight; (x, y) in points. o: −1 damaged */
static int numbers(int c, int kind, int32_t *o, const int32_t *m, int sh, int x, int y)
{
    const int C = D.p->cabac, f = D.mfld; uint8_t *nz = D.nz[D.mb] + c * 16; const int at = (y & 12) + (x >> 2); int n;
    static const uint8_t CAT[3][6] = { { 0, 1, 2, 0, 0, 5 }, { 6, 7, 8, 0, 0, 9 }, { 10, 11, 12, 0, 0, 13 } }; const int k = CAT[c][kind];
    if (!C) { if (kind == 5) { int all = 0; for (int i = 0; i < 4; i++) { const int bx = x + (i & 1) * 4, by = y + (i >> 1) * 4; n = cavlc(o, Z8[f] + i, 4, m, sh, 16, nc(c, bx, by, 16, 16)); if (n < 0) return -1; nz[(by & 12) + (bx >> 2)] = n; all += n; } return all; }
        n = cavlc(o, ZZ[f] + (kind == 1), 1, m, sh, kind == 1 ? 15 : 16, nc(c, x, y, 16, 16)); if (n >= 0 && kind) nz[at] = n; return n; }
    if (kind == 5) { if (D.s->cf == 3 && !bin(CB[k] + (flag(c, x - 1, y, 16, 16, 1) != 0) + 2 * (flag(c, x, y - 1, 16, 16, 1) != 0))) return 0; n = cabac(o, Z8[f], m, sh, 64, k); nz[at] = nz[at + 1] = nz[at + 4] = nz[at + 5] = MIN(n, 16); return n; }
    if (!kind) { if (!bin(CB[k] + dcflag(c))) return 0; D.dcf[D.mb] |= 1 << c; return cabac(o, ZZ[f], m, sh, 16, k); }
    if (!bin(CB[k] + (flag(c, x - 1, y, 16, 16, 0) != 0) + 2 * (flag(c, x, y - 1, 16, 16, 0) != 0))) return 0; n = cabac(o, ZZ[f] + (kind == 1), m, sh, kind == 1 ? 15 : 16, k); nz[at] = n; return n;
}
static int chromaq(int c, int q) { const int off = 6 * (D.s->bd[1] - 8), v = CLIP(-off, 51, q + D.cqp[c]); return v < 30 ? v : QC[v - 30]; }
static void setq(void) { const Sps *s = D.s; for (int c = 0; c < 2; c++) D.qc[c] = chromaq(c, D.q) + 6 * (s->bd[1] - 8); }
static int residue(int cbp) /* all numbers of a macroblock, already multiplied */
{
    const Sps *s = D.s; const int cf = s->cf, inter = D.mt[D.mb] & M_INTRA ? 0 : 3, lossless = s->bypass && D.q + 6 * (s->bd[0] - 8) == 0;
    for (int c = 0; c < (cf == 3 ? 3 : 1); c++) { const int q = c ? D.qc[c - 1] : D.q + 6 * (s->bd[0] - 8), sh = q / 6, i4 = c + inter; const int32_t *m4 = lossless ? 0 : D.S4[i4][q % 6], *m8 = lossless ? 0 : D.S8[c * 2 + (inter > 0)][q % 6]; int32_t *o = D.co[c];
        if (D.i16 >= 0) { int32_t *d = D.dc[c]; ZERO(d, 64); if (numbers(c, 0, d, 0, 0, 0, 0) < 0) return -1; } for (int i = 0; i < 16; i++) { const int x = BX[i] * 4, y = BY[i] * 4; if (!(cbp >> (i >> 2) & 1)) continue; if (D.x8) { if (i & 3) continue; if (numbers(c, 5, o + i * 16, m8, sh - 6, x, y) < 0) return -1; } else if (numbers(c, D.i16 >= 0 ? 1 : 2, o + i * 16, m4, sh - 4, x, y) < 0) return -1; }
        if (D.i16 >= 0) { int32_t *d = D.dc[c]; if (lossless) { for (int i = 0; i < 16; i++) o[i * 16] = d[BY[i] * 4 + BX[i]]; continue; } /* (the middles have a transform of their own) */
            for (int i = 0; i < 4; i++) { int32_t *t = d + i * 4; const int a = t[0] + t[1], b = t[0] - t[1], e = t[2] + t[3], f = t[2] - t[3]; t[0] = a + e; t[1] = a - e; t[2] = b - f; t[3] = b + f; } for (int i = 0; i < 4; i++) { int32_t *t = d + i; const int a = t[0] + t[4], b = t[0] - t[4], e = t[8] + t[12], f = t[8] - t[12]; t[0] = a + e; t[4] = a - e; t[8] = b - f; t[12] = b + f; }
            for (int i = 0; i < 16; i++) { const int v = d[BY[i] * 4 + BX[i]] * m4[0]; o[i * 16] = sh >= 6 ? v * (1 << (sh - 6)) : (v + (1 << (5 - sh))) >> (6 - sh); } } }
    if (cf == 1 || cf == 2) { const int nb = cf * 4, C = D.p->cabac; static const uint8_t S2[8] = { 0, 2, 1, 4, 6, 3, 5, 7 }, S1[4] = { 0, 1, 2, 3 }; /* (4:2:2: the order of the eight middles) */
        if (cbp >> 4) for (int c = 1; c < 3; c++) { int32_t *d = D.dc[c]; ZERO(d, 64); if (!C) { if (cavlc(d, cf == 2 ? S2 : S1, 1, 0, 0, nb, cf == 2 ? -2 : -1) < 0) return -1; } else if (bin(97 + dcflag(c))) { D.dcf[D.mb] |= 1 << c; cabac(d, cf == 2 ? S2 : S1, 0, 0, nb, 3); } }
        for (int c = 1; c < 3; c++) { const int q = D.qc[c - 1], sh = q / 6; const int32_t *m = lossless ? 0 : D.S4[c + inter][q % 6]; int32_t *o = D.co[c], *d = D.dc[c]; uint8_t *nz = D.nz[D.mb] + c * 16;
            if (cbp >> 5) for (int i = 0; i < nb; i++) { const int x = (i & 1) * 4, y = (i >> 1) * 4; int n = 0; if (!C) n = cavlc(o + i * 16, ZZ[D.mfld] + 1, 1, m, sh - 4, 15, nc(c, x, y, 8, D.ch)); else if (bin(101 + (flag(c, x - 1, y, 8, D.ch, 0) != 0) + 2 * (flag(c, x, y - 1, 8, D.ch, 0) != 0))) n = cabac(o + i * 16, ZZ[D.mfld] + 1, m, sh - 4, 15, 4); if (n < 0) return -1; nz[(y & 12) + (x >> 2)] = n; }
            if (!(cbp >> 4)) continue; if (lossless) { for (int i = 0; i < nb; i++) o[i * 16] = d[i]; continue; }
            if (cf == 1) { const int a = d[0] + d[1], b = d[0] - d[1], e = d[2] + d[3], f = d[2] - d[3], v[4] = { a + e, b + f, a - e, b - f }; for (int i = 0; i < 4; i++) o[i * 16] = (int32_t)((uint32_t)(v[i] * m[0]) << sh) >> 5; }
            else { const int qd = q + 3, sd = qd / 6, k = D.S4[c + inter][qd % 6][0]; int t[8]; for (int i = 0; i < 2; i++) { const int a = d[i] + d[2 + i], b = d[i] - d[2 + i], e = d[4 + i] + d[6 + i], f = d[4 + i] - d[6 + i]; t[i] = a + e; t[2 + i] = a - e; t[4 + i] = b - f; t[6 + i] = b + f; } for (int i = 0; i < 4; i++) { const int v[2] = { (t[i * 2] + t[i * 2 + 1]) * k, (t[i * 2] - t[i * 2 + 1]) * k }; for (int j = 0; j < 2; j++) o[(i * 2 + j) * 16] = sd >= 6 ? v[j] * (1 << (sd - 6)) : (v[j] + (1 << (5 - sd))) >> (6 - sd); } } } }
    return 0;
}
static int usable(int x, int y) { const Spot s = spot(x, y, 16, 16); return s.mb >= 0 && (!D.p->cip || D.mt[s.mb] & M_INTRA); } /* may points be taken from there? */
static int draw(void) /* the prediction, and the numbers onto it */
{
    const Sps *s = D.s; const int t = D.mt[D.mb], lossless = s->bypass && D.q + 6 * (s->bd[0] - 8) == 0, cf = s->cf; int have = 0, low = 0;
    if (t & M_INTRA) { have = usable(-1, 0) | usable(0, -1) << 1 | usable(16, -1) << 2 | usable(-1, -1) << 3; low = have & 1; if (D.mbaff) { if (D.mfld) low = usable(-1, 8); else if (!usable(-1, 1)) { have &= ~1; low = 0; } } } /* (beside a field two different ones can lie on the left) */ else moves();
    for (int c = 0; c < (cf == 3 ? 3 : 1); c++) { px *o = D.o[c]; const ptrdiff_t st = D.os[c]; const int top = (1 << s->bd[c > 0]) - 1, mid = 1 << (s->bd[c > 0] - 1); int32_t *co = D.co[c]; if (D.i16 >= 0 && whole16(o, st, D.i16, low ? have : have & ~1, mid, top) < 0) return -1;
        if (D.x8) for (int i = 0; i < 4; i++) { const int x = (i & 1) * 8, y = (i >> 1) * 8, k = D.way[i * 4]; px *p = o + y * st + x; if (t & M_NXN) { int e[25], h = (x || (y ? low : have & 1)) | (y || have & 2) << 1 | (i == 0 ? have >> 1 & 1 : i == 1 ? have >> 2 & 1 : i == 2) << 2 | (i == 0 ? have >> 3 : i == 1 ? have >> 1 & 1 : i == 2 ? have & 1 : 1) << 3; around(p, st, 8, h, e); smooth(e, h); if (small(p, st, 8, e, k, h, mid) < 0) return -1; }
                if (D.nz[D.mb][c * 16 + (y >> 2) * 4 + (x >> 2)] | D.nz[D.mb][c * 16 + (y >> 2) * 4 + (x >> 2) + 1] | D.nz[D.mb][c * 16 + (y >> 2) * 4 + (x >> 2) + 4] | D.nz[D.mb][c * 16 + (y >> 2) * 4 + (x >> 2) + 5]) { if (lossless) exact(p, st, co + i * 64, 8, t & M_NXN && k < 2 ? k : 2); else add8(p, st, co + i * 64, top); } }
        else for (int i = 0; i < 16; i++) { const int bx = BX[i], by = BY[i], k = D.way[i]; px *p = o + by * 4 * st + bx * 4; if (t & M_NXN) { int e[13], h = (bx || (by > 1 ? low : have & 1)) | (by || have & 2) << 1, r; r = by ? (bx < 3 && ORD[(by - 1) * 4 + bx + 1] < i) : bx < 3 ? have >> 1 & 1 : have >> 2 & 1; h |= r << 2 | (bx && by ? 1 : bx ? have >> 1 & 1 : by ? (by > 2 ? low : have & 1) : have >> 3) << 3; around(p, st, 4, h, e); if (small(p, st, 4, e, k, h, mid) < 0) return -1; }
                if (D.i16 >= 0 ? co[i * 16] || D.nz[D.mb][c * 16 + by * 4 + bx] : D.nz[D.mb][c * 16 + by * 4 + bx]) { if (!lossless) add4(p, st, co + i * 16, top); else if (D.i16 < 0) exact(p, st, co + i * 16, 4, t & M_NXN && k < 2 ? k : 2); } }
        if (lossless && D.i16 >= 0) { int32_t z[256]; for (int i = 0; i < 16; i++) for (int k = 0; k < 16; k++) z[(BY[i] * 4 + (k >> 2)) * 16 + BX[i] * 4 + (k & 3)] = co[i * 16 + k]; ZERO(co, 1024); exact(o, st, z, 16, D.i16 < 2 ? D.i16 : 2); } }
    if (cf == 1 || cf == 2) for (int c = 1; c < 3; c++) { px *o = D.o[c]; const ptrdiff_t st = D.os[c]; const int top = (1 << s->bd[1]) - 1, mid = 1 << (s->bd[1] - 1); int32_t *co = D.co[c]; if (t & M_INTRA && colour(o, st, D.cmode, have, low, mid, top) < 0) return -1;
        if (!(D.cbp[D.mb] >> 4)) continue; if (lossless && t & M_INTRA && (D.cmode == 1 || D.cmode == 2)) { int32_t z[16][8]; for (int i = 0; i < cf * 4; i++) for (int k = 0; k < 16; k++) z[(i >> 1) * 4 + (k >> 2)][(i & 1) * 4 + (k & 3)] = co[i * 16 + k]; for (int y = 0; y < D.ch; y++) for (int x = 0; x < 8; x++) { if (D.cmode == 1 ? x > 0 : y > 0) z[y][x] += D.cmode == 1 ? z[y][x - 1] : z[y - 1][x]; o[y * st + x] += z[y][x]; } ZERO(co, 1024); continue; }
        for (int i = 0; i < cf * 4; i++) { px *p = o + (i >> 1) * 4 * st + (i & 1) * 4; if (lossless) exact(p, st, co + i * 16, 4, 2); else if (co[i * 16] || D.nz[D.mb][c * 16 + (i >> 1) * 4 + (i & 1)]) add4(p, st, co + i * 16, top); } }
    return 0;
}
static void none(int kind) /* as it begins: nothing of its own */
{
    const int mb = D.mb; D.mt[mb] = kind; D.cbp[mb] = D.t8[mb] = D.cpm[mb] = D.dir[mb] = D.dcf[mb] = 0; ZERO(D.nz[mb], 48); __builtin_memset(D.ipm[mb], 2, 16); ZERO(D.mvd[0][mb], 32); ZERO(D.mvd[1][mb], 32); D.cur->kind[mb] = D.mfld | (kind & M_INTRA) << 1;
    for (int l = 0; l < 2; l++) { ZERO(D.cur->mv[l] + mb * 16, 64); __builtin_memset(D.cur->ref[l] + mb * 4, 255, 4); __builtin_memset(D.cur->rid[l] + mb * 4, 255, 16); } D.x8 = 0; D.i16 = -1; D.qp[mb] = D.q;
}
static void here(void) /* where it lies */
{
    const int f = D.struc != 3 || D.mfld, w = D.s->mw; D.mb = D.my * w + D.mx; for (int c = 0; c < 3; c++) { const int cw = c ? D.cw : 16, ch = c ? D.ch : 16; if (!cw) continue; D.o[c] = D.cur->d[c] + (f ? (ptrdiff_t)(D.my >> 1) * 2 * ch + (D.my & 1) : (ptrdiff_t)D.my * ch) * D.st[c] + D.mx * cw; D.os[c] = (ptrdiff_t)D.st[c] << f; }
}
static void passed(void) /* a macroblock that is left out: as the movement around it says */
{
    none(M_SKIP | (D.type == 1 ? M_DIRECT : 0)); D.sln[D.mb] = D.sl; if (D.type == 1) { D.dir[D.mb] = 15; direct(15); } else { Mv a, b, v = { 0, 0 }; const int ra = beside(0, -1, 0, 0, &a), rb = beside(0, 0, -1, 0, &b); if (ra != -2 && rb != -2 && !(!ra && !a.x && !a.y) && !(!rb && !b.x && !b.y)) v = guess(0, 0, 0, 16, 16, 0); for (int i = 0; i < 4; i++) setref(0, i, 0); setmv(0, 0, 0, 16, 16, v); } moves(); D.lastdq = 0;
}
static int refidx(int l, int b8, int n) /* n: how many there are */
{
    if (!D.p->cabac) { int v; if (n == 2) return !get(&D.b, 1); v = cavuev(); return v < 0 || v >= n || D.b.left < 0 ? -1 : v; } { const int x = (b8 & 1) * 8, y = (b8 >> 1) * 8; int k = 0, r = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? x : x - 1, i ? y - 1 : y, 16, 16); int v; if (s.mb < 0) continue; { const int q = (s.y >> 3) * 2 + (s.x >> 3); if (D.dir[s.mb] >> q & 1) continue; v = D.cur->ref[l][s.mb * 4 + q]; } if (v > (D.mbaff && !D.mfld && D.cur->kind[s.mb] & 1 ? 1 : 0)) k |= 1 << i; } while (bin(54 + k)) { r++; k = (k >> 2) + 4; if (r >= n) return -1; } return r; }
}
static int difference(int l, int x, int y, int w, int h, Mv p) /* reads how far the movement is from the guess, and keeps it */
{
    int d[2]; if (!D.p->cabac) { d[0] = cavsev(); d[1] = cavsev(); if (D.b.left < 0) return -1; }
    else { int sum[2] = { 0, 0 }; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? x : x - 1, i ? y - 1 : y, 16, 16); if (s.mb < 0) continue; { const uint8_t *m = D.mvd[l][s.mb][(s.y & 12) + (s.x >> 2)]; int v = m[1]; if (D.mbaff && s.mb != D.mb) { const int g = D.cur->kind[s.mb] & 1; if (g && !D.mfld) v *= 2; else if (!g && D.mfld) v >>= 1; } sum[0] += m[0]; sum[1] += v; } }
        for (int i = 0; i < 2; i++) { const int b = i ? 47 : 40; int v = 0, k; if (bin(b + (sum[i] < 3 ? 0 : sum[i] > 32 ? 2 : 1))) { v = 1; k = 3; while (v < 9 && bin(b + k)) { v++; if (k < 6) k++; } if (v >= 9) { int e = 3; while (e < 24 && pass()) { v += 1 << e; e++; } while (e--) v += pass() << e; } if (pass()) v = -v; } d[i] = v; }
        for (int j = y >> 2; j < (y + h) >> 2; j++) for (int i = x >> 2; i < (x + w) >> 2; i++) { D.mvd[l][D.mb][j * 4 + i][0] = MIN(ABS(d[0]), 66); D.mvd[l][D.mb][j * 4 + i][1] = MIN(ABS(d[1]), 66); } }
    setmv(l, x, y, w, h, (Mv){ p.x + d[0], p.y + d[1] }); return 0;
}
static int pcm(void)
{
    const Sps *s = D.s; const uint8_t *p; Bits b; none(M_INTRA | M_PCM); if (D.p->cabac) { p = D.bp - (D.k >> 3); } else { const int64_t n = (D.b.p - D.bp) * 8 - D.b.n; p = D.bp + ((n + 7) >> 3); }
    { const int64_t n = ((int64_t)256 * s->bd[0] + 2 * D.cw * D.ch * s->bd[1] + 7) >> 3; if (n > D.be - p) return -1; bits(&b, p, (int)(D.be - p)); for (int c = 0; c < 3; c++) for (int y = 0; y < (c ? D.ch : 16); y++) for (int x = 0; x < (c ? D.cw : 16); x++) D.o[c][y * D.os[c] + x] = get(&b, s->bd[c > 0]); p += n; }
    if (D.p->cabac) begin(p, D.be); else { const int64_t left = D.b.left, was = (D.b.p - D.bp) * 8 - D.b.n, now = (p - D.bp) * 8; D.b.p = p; D.b.v = 0; D.b.n = 0; D.b.left = left - (now - was); fill(&D.b); }
    __builtin_memset(D.nz[D.mb], 16, 48); D.cbp[D.mb] = 0x2f; D.dcf[D.mb] = 7; D.qp[D.mb] = 0; D.lastdq = 0; return 0;
}
static int typeI(int base, int first) /* arithmetic. → as the table of slices of I counts */
{
    int m; if (first) { int k = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); if (s.mb >= 0 && !(D.mt[s.mb] & M_NXN)) k++; } if (!bin(base + k)) return 0; base += 2; } else if (!bin(base)) return 0;
    if (stop()) return 25; m = 1 + 12 * bin(base + 1); if (bin(base + 2)) m += 4 + 4 * bin(base + 2 + first); m += 2 * bin(base + 3 + first); return m + bin(base + 3 + 2 * first);
}
static int typeB(void)
{
    int k = 0, v; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); if (s.mb >= 0 && !(D.mt[s.mb] & M_DIRECT)) k++; } if (!bin(27 + k)) return 0; if (!bin(30)) return 1 + bin(32); v = bin(31) << 3; v |= bin(32) << 2; v |= bin(32) << 1; v |= bin(32); if (v < 8) return v + 3; if (v == 13) return 23 + typeI(32, 0); if (v == 14) return 11; if (v == 15) return 22; v = v << 1 | bin(32); return v - 4;
}
static int subB(void) { int t = 3; if (!bin(36)) return 0; if (!bin(37)) return 1 + bin(39); if (bin(38)) { if (bin(39)) return 11 + bin(39); t += 4; } t += 2 * bin(39); return t + bin(39); }
static int coded(void) /* which parts have numbers */
{
    int v = 0; if (!D.p->cabac) { const uint32_t k = cavuev(); const int in = D.mt[D.mb] & M_INTRA, two = D.s->cf == 1 || D.s->cf == 2; if (k > (two ? 47u : 15u)) return -1; return two ? (in ? ALONE : ADDED)[k] : (in ? ALONE1 : ADDED1)[k]; }
    for (int i = 0; i < 4; i++) { const int x = (i & 1) * 8, y = (i >> 1) * 8; int k = 0; for (int j = 0; j < 2; j++) { const int xx = j ? x : x - 1, yy = j ? y - 1 : y; if (xx >= 0 && yy >= 0) { if (!(v >> ((yy >> 3) * 2 + (xx >> 3)) & 1)) k |= 1 << j; } else { const Spot s = spot(xx, yy, 16, 16); if (s.mb >= 0 && !(D.mt[s.mb] & M_PCM) && !(D.cbp[s.mb] >> ((s.y >> 3) * 2 + (s.x >> 3)) & 1)) k |= 1 << j; } } v |= bin(73 + k) << i; }
    if (D.s->cf == 1 || D.s->cf == 2) { int a = 0, b = 0; for (int j = 0; j < 2; j++) { const Spot s = spot(j ? 0 : -1, j ? -1 : 0, 16, 16); if (s.mb < 0) continue; { const int q = D.cbp[s.mb] >> 4; a |= (q > 0) << j; b |= (q > 1) << j; } } if (bin(77 + a)) v |= 16 << bin(81 + b); } return v;
}
static int macro(void) /* → −1: damaged */
{
    const Pps *p = D.p; const int C = p->cabac, slow = D.type; int t, intra = -1, cbp, sub[4] = { 0, 0, 0, 0 }, small8 = 1; Bits *b = &D.b; static const uint8_t PA[9][2] = { { 1, 1 }, { 2, 2 }, { 1, 2 }, { 2, 1 }, { 1, 3 }, { 2, 3 }, { 3, 1 }, { 3, 2 }, { 3, 3 } };
    D.sln[D.mb] = D.sl; if (C) { D.mt[D.mb] = 0; if (slow == 2) t = typeI(3, 1); else if (slow == 1) t = typeB(); else if (bin(14)) t = 5 + typeI(17, 0); else if (!bin(15)) t = 3 * bin(16); else t = 2 - bin(17); } else { t = cavuev(); if (b->left < 0) return -1; }
    if (slow == 2) intra = t; else if (slow == 0 && t > 4) intra = t - 5; else if (slow == 1 && t > 22) intra = t - 23; if (intra > 25) return -1; if (intra == 25) return pcm();
    if (intra >= 0) { none(M_INTRA | (intra ? M_16 : M_NXN)); if (!intra) { if (p->t8) { if (C) { int k = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); if (s.mb >= 0) k += D.t8[s.mb]; } D.x8 = bin(399 + k); } else D.x8 = get(b, 1); D.t8[D.mb] = D.x8; }
            for (int i = 0; i < 16; i += D.x8 ? 4 : 1) { const int x = BX[i] * 4, y = BY[i] * 4, as = C ? bin(68) : (int)get(b, 1), rem = as ? -1 : C ? (t = bin(69), t |= bin(69) << 1, t | bin(69) << 2) : (int)get(b, 3); int m[2], gone = 0, g; for (int j = 0; j < 2; j++) { const Spot s = spot(j ? x : x - 1, j ? y - 1 : y, 16, 16); m[j] = 2; if (s.mb < 0 || (p->cip && !(D.mt[s.mb] & M_INTRA))) gone = 1; else if (D.mt[s.mb] & M_NXN) m[j] = D.ipm[s.mb][(s.y & 12) + (s.x >> 2)]; } g = gone ? 2 : MIN(m[0], m[1]); if (rem >= 0) g = rem < g ? rem : rem + 1;
                for (int j = 0; j < (D.x8 ? 2 : 1); j++) for (int k = 0; k < (D.x8 ? 2 : 1); k++) D.ipm[D.mb][(y & 12) + (x >> 2) + j * 4 + k] = g; D.way[i] = g; } }
        else D.i16 = (intra - 1) & 3; D.cmode = 0; if (D.s->cf == 1 || D.s->cf == 2) { if (C) { int k = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); if (s.mb >= 0 && D.cpm[s.mb]) k++; } D.cmode = bin(64 + k); if (D.cmode) { D.cmode += bin(67); if (D.cmode == 2) D.cmode += bin(67); } } else D.cmode = cavuev(); if (D.cmode > 3) return -1; D.cpm[D.mb] = D.cmode; } }
    else { const int f = D.mbaff && D.mfld, n[2] = { D.n[0] << f, D.n[1] << f }; none(0);
        if (slow == 1 && !t) { D.mt[D.mb] |= M_DIRECT; D.dir[D.mb] = 15; direct(15); small8 = D.s->d8; }
        else if (slow == 1 ? t == 22 : t > 2) { int pr[4], sh[4]; static const uint8_t BP[13] = { 0, 1, 2, 3, 1, 1, 2, 2, 3, 3, 1, 2, 3 }, BS[13] = { 0, 0, 0, 0, 1, 2, 1, 2, 1, 2, 3, 3, 3 };
            for (int i = 0; i < 4; i++) { if (slow == 1) { sub[i] = C ? subB() : cavuev(); if (sub[i] > 12 || sub[i] < 0) return -1; pr[i] = BP[sub[i]]; sh[i] = BS[sub[i]]; if (!sub[i]) { if (!D.s->d8) small8 = 0; } } else { sub[i] = C ? bin(21) ? 0 : !bin(22) ? 1 : bin(23) ? 2 : 3 : cavuev(); if (sub[i] > 3 || sub[i] < 0) return -1; pr[i] = 1; sh[i] = sub[i]; } if (sh[i]) small8 = 0; }
            if (slow == 1) { int m = 0; for (int i = 0; i < 4; i++) if (!pr[i]) m |= 1 << i; D.dir[D.mb] = m; if (m) direct(m); } int rf[2][4];
            for (int l = 0; l < 2; l++) for (int i = 0; i < 4; i++) { rf[l][i] = -1; if (!(pr[i] >> l & 1)) continue; rf[l][i] = 0; if (n[l] > 1 && !(slow == 0 && t == 4)) { if ((rf[l][i] = refidx(l, i, n[l])) < 0) return -1; } setref(l, i, rf[l][i]); }
            for (int l = 0; l < 2; l++) for (int i = 0; i < 4; i++) { const int W = sh[i] & 2 ? 4 : 8, H = sh[i] & 1 ? 4 : 8; if (!(pr[i] >> l & 1)) continue; for (int y = 0; y < 8; y += H) for (int x = 0; x < 8; x += W) { const int X = (i & 1) * 8 + x, Y = (i >> 1) * 8 + y; if (difference(l, X, Y, W, H, guess(l, X, Y, W, H, rf[l][i])) < 0) return -1; } } }
        else { int pr[2], w = 16, h = 16, parts = 1; if (slow == 1) { if (t < 4) pr[0] = pr[1] = t; else { const uint8_t *q = PA[(t - 4) >> 1]; pr[0] = q[0]; pr[1] = q[1]; if (t & 1) w = 8; else h = 8; parts = 2; } } else { pr[0] = pr[1] = 1; if (t == 1) { h = 8; parts = 2; } if (t == 2) { w = 8; parts = 2; } } int rf[2][2];
            for (int l = 0; l < 2; l++) for (int i = 0; i < parts; i++) { if (!(pr[i] >> l & 1)) continue; rf[l][i] = 0; if (n[l] > 1 && (rf[l][i] = refidx(l, i * (h == 8 ? 2 : 1), n[l])) < 0) return -1; for (int k = 0; k < 4; k++) if (parts == 1 || (h == 8 ? k >> 1 : k & 1) == i) setref(l, k, rf[l][i]); }
            for (int l = 0; l < 2; l++) for (int i = 0; i < parts; i++) { const int x = w == 8 ? i * 8 : 0, y = h == 8 ? i * 8 : 0; if (pr[i] >> l & 1 && difference(l, x, y, w, h, guess(l, x, y, w, h, rf[l][i])) < 0) return -1; } } }
    if (D.i16 >= 0) { cbp = (intra - 1) / 4 % 3 * 16 | (intra > 12 ? 15 : 0); } else { if ((cbp = coded()) < 0) return -1; if (cbp & 15 && p->t8 && intra < 0 && small8) { if (C) { int k = 0; for (int i = 0; i < 2; i++) { const Spot s = spot(i ? 0 : -1, i ? -1 : 0, 16, 16); if (s.mb >= 0) k += D.t8[s.mb]; } D.x8 = bin(399 + k); } else D.x8 = get(b, 1); D.t8[D.mb] = D.x8; } } D.cbp[D.mb] = cbp;
    if (cbp || D.i16 >= 0) { int dq; if (C) { int k = D.lastdq != 0, v = 0; while (bin(60 + k)) { k = 2 + (k >> 1); if (++v > 200) return -1; } dq = v & 1 ? (v + 1) >> 1 : -(v >> 1); } else { dq = cavsev(); if (b->left < 0) return -1; } D.lastdq = dq; if (dq) { const int off = 6 * (D.s->bd[0] - 8), m = 52 + off; if (dq > m || dq < -m) return -1; D.q = (D.q + off + dq + 2 * m) % m - off; setq(); } if (residue(cbp) < 0) { ZERO(D.co, sizeof(D.co)); return -1; } } else D.lastdq = 0;
    D.qp[D.mb] = D.q; if (draw() < 0) { ZERO(D.co, sizeof(D.co)); return -1; } return 0;
}

/* ---------- softer edges between blocks ---------- */
static int filled(int mb, int k) { const uint8_t *n = D.nz[mb]; if (!D.t8[mb]) return n[k]; k &= 10; return n[k] | n[k + 1] | n[k + 4] | n[k + 5]; }
static inline int apart(Mv a, Mv b, int lim) { return ABS(a.x - b.x) >= 4 || ABS(a.y - b.y) >= lim; }
static int strength(int pm, int pk, int qm, int qk, int lim) /* between two blocks that aren't drawn from beside. 0…2 */
{
    const Shot *s = D.cur; if (filled(pm, pk) || filled(qm, qk)) return 2; if (!lim) return 1; { const int pb = pm * 4 + (pk >> 3) * 2 + (pk >> 1 & 1), qb = qm * 4 + (qk >> 3) * 2 + (qk >> 1 & 1), p0 = s->rid[0][pb], p1 = s->rid[1][pb], q0 = s->rid[0][qb], q1 = s->rid[1][qb]; const Mv a0 = s->mv[0][pm * 16 + pk], a1 = s->mv[1][pm * 16 + pk], b0 = s->mv[0][qm * 16 + qk], b1 = s->mv[1][qm * 16 + qk];
        if (!((p0 == q0 && p1 == q1) || (p0 == q1 && p1 == q0))) return 1; if (p0 != p1) return p0 == q0 ? apart(a0, b0, lim) || apart(a1, b1, lim) : apart(a0, b1, lim) || apart(a1, b0, lim); return (apart(a0, b0, lim) || apart(a1, b1, lim)) && (apart(a0, b1, lim) || apart(a1, b0, lim)); }
}
/* n points of an edge that have one strength. d: across it, e: along it */
static void edge(px *q, ptrdiff_t d, ptrdiff_t e, int n, int bs, int qp, const Edge *g, int bd, int chroma)
{
    const int ia = CLIP(0, 51, qp + g->a), ib = CLIP(0, 51, qp + g->b), al = AL[ia] << (bd - 8), be = BE[ib] << (bd - 8), top = (1 << bd) - 1; if (!bs || !al || !be) return; const int t0 = bs < 4 ? TC[ia - 16][bs - 1] << (bd - 8) : 0;
    for (int i = 0; i < n; i++, q += e) { const int p0 = q[-d], p1 = q[-2 * d], q0 = q[0], q1 = q[d]; if (ABS(p0 - q0) >= al || ABS(p1 - p0) >= be || ABS(q1 - q0) >= be) continue;
        if (chroma) { if (bs < 4) { const int t = t0 + 1, x = (((q0 - p0) * 4) + (p1 - q1) + 4) >> 3, v = CLIP(-t, t, x); q[-d] = CLIP(0, top, p0 + v); q[0] = CLIP(0, top, q0 - v); } else { q[-d] = (2 * p1 + p0 + q1 + 2) >> 2; q[0] = (2 * q1 + q0 + p1 + 2) >> 2; } continue; }
        { const int p2 = q[-3 * d], q2 = q[2 * d], ap = ABS(p2 - p0) < be, aq = ABS(q2 - q0) < be; if (bs < 4) { const int t = t0 + ap + aq, x = (((q0 - p0) * 4) + (p1 - q1) + 4) >> 3, v = CLIP(-t, t, x); q[-d] = CLIP(0, top, p0 + v); q[0] = CLIP(0, top, q0 - v); if (ap) { const int y = (p2 + ((p0 + q0 + 1) >> 1) - 2 * p1) >> 1; q[-2 * d] = p1 + CLIP(-t0, t0, y); } if (aq) { const int y = (q2 + ((p0 + q0 + 1) >> 1) - 2 * q1) >> 1; q[d] = q1 + CLIP(-t0, t0, y); } }
          else { const int near_ = ABS(p0 - q0) < (al >> 2) + 2; if (ap && near_) { const int p3 = q[-4 * d]; q[-d] = (p2 + 2 * p1 + 2 * p0 + 2 * q0 + q1 + 4) >> 3; q[-2 * d] = (p2 + p1 + p0 + q0 + 2) >> 2; q[-3 * d] = (2 * p3 + 3 * p2 + p1 + p0 + q0 + 4) >> 3; } else q[-d] = (2 * p1 + p0 + q1 + 2) >> 2; if (aq && near_) { const int q3 = q[3 * d]; q[0] = (p1 + 2 * p0 + 2 * q0 + 2 * q1 + q2 + 4) >> 3; q[d] = (p0 + q0 + q1 + q2 + 2) >> 2; q[2 * d] = (2 * q3 + 3 * q2 + q1 + q0 + p0 + 4) >> 3; } else q[0] = (2 * q1 + q0 + p1 + 2) >> 2; } } }
}
static int qpof(int c, int mb) { return c ? chromaq(c - 1, D.qp[mb]) : D.qp[mb]; }
/* one edge of four parts. down: it lies across (the points above and below it); at: how many points from the macroblock's own edge, in brightness */
static void line(int pm, int at, int down, const uint8_t *bs, int eight, const Edge *g, px *const *o, const ptrdiff_t *os)
{
    const int cf = D.s->cf, e = at >> 2; if (!(bs[0] | bs[1] | bs[2] | bs[3])) return;
    for (int c = 0; c < (cf ? 3 : 1); c++) { const int small = c && cf < 3, w = small ? 8 : 16, h = c ? D.ch : 16, bd = D.s->bd[c > 0], q = (qpof(c, pm) + qpof(c, D.mb) + 1) >> 1, len = (down ? w : h) >> 2; int y = at; if (!small) { if (eight && e & 1) continue; } else if (!down) { if (e & 1) continue; y = at >> 1; } else if (cf == 1) { if (e & 1) continue; y = at >> 1; }
        for (int i = 0; i < 4; i++) { const ptrdiff_t d = down ? os[c] : 1, a = down ? 1 : os[c]; edge(o[c] + y * d + i * len * a, d, a, len, bs[i], q, g, bd, small); } }
}
static void soften(void)
{
    const Sps *s = D.s; const Shot *cur = D.cur; const int w = s->mw, mb = D.mb, f = D.mfld, low = D.my & 1, fieldpic = D.struc != 3, in = D.mt[mb] & M_INTRA, lim = f ? 2 : 4; const Edge g = D.eg[mb]; uint8_t bs[4]; int pm; if (g.dis == 1) return; D.cqp[0] = g.cqp[0]; D.cqp[1] = g.cqp[1];
#define THERE(m) (D.sln[m] >= 0 && (g.dis != 2 || D.sln[m] == D.sln[mb]))
    if (D.mx && THERE(mb - 1)) { const int pf = cur->kind[mb - 1] & 1; if (!D.mbaff || pf == f) { pm = mb - 1; for (int i = 0; i < 4; i++) bs[i] = in || D.mt[pm] & M_INTRA ? 4 : strength(pm, i * 4 + 3, mb, i * 4, lim); line(pm, 0, 0, bs, D.t8[mb], &g, D.o, D.os); }
        else for (int c = 0; c < (s->cf ? 3 : 1); c++) { const int h = c ? D.ch : 16, small = c && s->cf < 3; for (int y = 0; y < h; y++) { /* one of the two is in fields: line by line, with whoever lies beside it */
                    const int at = f ? 2 * y + low : low * h + y, ly = h == 16 ? y : f ? y * 2 : (y >> 1) * 4 + (y & 1), lat = f ? 2 * ly + low : low * 16 + ly, lr = pf ? lat >> 1 : lat & 15; int b; pm = (D.my & ~1) * w + D.mx - 1 + (pf ? at & 1 : at >= h) * w;
                    b = in || D.mt[pm] & M_INTRA ? 4 : strength(pm, (lr >> 2) * 4 + 3, mb, (ly >> 2) * 4, 0); edge(D.o[c] + y * D.os[c], 1, D.os[c], 1, b, (qpof(c, pm) + qpof(c, mb) + 1) >> 1, &g, s->bd[c > 0], small); } } }
    for (int e = 1; e < 4; e++) { if (D.t8[mb] && e & 1) continue; for (int i = 0; i < 4; i++) bs[i] = in ? 3 : strength(mb, i * 4 + e - 1, mb, i * 4 + e, lim); line(mb, e * 4, 0, bs, D.t8[mb], &g, D.o, D.os); }
    if (fieldpic) pm = D.my > 1 ? mb - 2 * w : -1; else if (!D.mbaff) pm = D.my ? mb - w : -1; else if (!f && low) pm = mb - w; else { const int up = D.my > 1 ? (D.my & ~1) * w - 2 * w + D.mx : -1; pm = up < 0 ? -1 : !f || !(cur->kind[up] & 1) ? up + w : up + low * w;
        if (up >= 0 && !f && cur->kind[up] & 1 && THERE(up)) { for (int k = 0; k < 2; k++) { px *o[3]; ptrdiff_t os[3]; const int p = up + k * w; for (int c = 0; c < 3; c++) { o[c] = D.o[c] + k * D.os[c]; os[c] = D.os[c] * 2; } for (int i = 0; i < 4; i++) bs[i] = in || D.mt[p] & M_INTRA ? 3 : strength(p, 12 + i, mb, i, 0); line(p, 0, 1, bs, 0, &g, o, os); } pm = -1; } }
    if (pm >= 0 && THERE(pm)) { const int pf = cur->kind[pm] & 1, mixed = D.mbaff && pf != f; for (int i = 0; i < 4; i++) bs[i] = in || D.mt[pm] & M_INTRA ? f || pf ? 3 : 4 : strength(pm, 12 + i, mb, i, mixed ? 0 : lim); line(pm, 0, 1, bs, 0, &g, D.o, D.os); }
    for (int e = 1; e < 4; e++) { if (D.t8[mb] && e & 1 && s->cf != 2) continue; for (int i = 0; i < 4; i++) bs[i] = in ? 3 : strength(mb, e * 4 - 4 + i, mb, e * 4 + i, lim); line(mb, e * 4, 1, bs, D.t8[mb], &g, D.o, D.os); }
}

/* ---------- a picture begins and ends ---------- */
static struct { int pps, num, struc, idc, idr, idrid, lsb, dbot, d[2]; } Hd; static int act;
static void walk(void (*f)(void)) /* every macroblock of this picture or field, in its order */
{
    const int w = D.s->mw, n = D.struc == 3 ? D.nmb : D.nmb / 2; for (int i = 0; i < n; i++) { if (D.mbaff) { D.mx = (i >> 1) % w; D.my = (i >> 1) / w * 2 + (i & 1); } else { D.mx = i % w; D.my = i / w; if (D.struc != 3) D.my = D.my * 2 + (D.struc == 2); } D.mb = D.my * w + D.mx; D.mfld = D.cur->kind[D.mb] & 1; here(); f(); }
}
static Shot *last(void) { Shot *q = 0; for (int i = 0; i < D.nshot; i++) { Shot *t = &D.shot[i]; if (t != D.cur && t->used && t->got == 3 && (!q || t->serial > q->serial)) q = t; } return q; }
static Shot *from_;
static void patch(void) /* a macroblock that is missing: as it was in the picture before */
{
    if (D.sln[D.mb] >= 0) return; D.bad++; D.cur->bad++; none(0); D.eg[D.mb].dis = 1; D.cur->kind[D.mb] |= 2; if (from_) for (int c = 0; c < 3; c++) { const ptrdiff_t at = D.o[c] - D.cur->d[c]; if (c && !D.cw) break; for (int y = 0; y < (c ? D.ch : 16); y++) CPY(D.o[c] + y * D.os[c], from_->d[c] + at + y * D.os[c], (size_t)(c ? D.cw : 16) * 2); }
}
static void offer(Shot *q) { q->out = 1; q->used = 1; }
static void endpic(void)
{
    Shot *c = D.cur; if (!act) return; act = 0; from_ = last(); walk(patch); walk(soften); keep_(); c->got |= D.struc; c->used = 1;
    if (D.mmco5) { D.prevmsb = 0; D.prevlsb = D.struc == 2 ? 0 : c->poc[0]; D.prevoff = D.prevnum = D.prevref = 0; } else if (D.idc) { D.prevref = D.num; } D.mmco5 = 0; if (c->got == 3) { offer(c); D.cur = 0; }
}
static void alone(void) /* a field whose other half never came: its lines stand for both */
{
    Shot *c = D.cur; if (!c) return; if (c->got != 3) { const int have = c->got == 2; for (int k = 0; k < (D.s->cf ? 3 : 1); k++) { const int h = D.s->mh * (k ? D.ch : 16); for (int y = 0; y < h; y += 2) CPY(c->d[k] + (ptrdiff_t)(y + !have) * D.st[k], c->d[k] + (ptrdiff_t)(y + have) * D.st[k], (size_t)D.st[k] * 2); } for (int i = 0; i < D.nmb; i++) if ((i / D.s->mw & 1) != have) { c->kind[i] = 3; } c->got = 3; offer(c); } D.cur = 0;
}
static void times(int lsb, int dbot, const int *d) /* when it is shown */
{
    const Sps *s = D.s; Shot *c = D.cur; int t, b; const int most = 1 << s->fn;
    if (!s->poct) { const int M = 1 << s->pocl; int msb; if (D.idr) D.prevmsb = D.prevlsb = 0; msb = lsb < D.prevlsb && D.prevlsb - lsb >= M / 2 ? D.prevmsb + M : lsb > D.prevlsb && lsb - D.prevlsb > M / 2 ? D.prevmsb - M : D.prevmsb; t = msb + lsb; b = D.struc == 3 ? t + dbot : msb + lsb; if (D.idc) { D.prevmsb = msb; D.prevlsb = lsb; } }
    else { int off = D.idr ? 0 : D.prevnum > D.num ? D.prevoff + most : D.prevoff; if (s->poct == 2) { t = b = D.idr ? 0 : 2 * (off + D.num) - !D.idc; }
        else { int abs = s->cyc ? off + D.num : 0, e = 0, sum = 0; if (!D.idc && abs > 0) abs--; for (int i = 0; i < s->cyc; i++) sum += s->off[i]; if (abs > 0) { const int n = (abs - 1) / s->cyc, k = (abs - 1) % s->cyc; e = n * sum; for (int i = 0; i <= k; i++) e += s->off[i]; } if (!D.idc) e += s->nonref; t = e + d[0]; b = D.struc == 3 ? t + s->topbot + d[1] : e + s->topbot + d[0]; } D.prevoff = off; D.prevnum = D.num; }
    if (D.struc & 1) c->poc[0] = t; if (D.struc & 2) c->poc[1] = b;
}
static int gaps(void) /* pictures that are left out on purpose, or lost */
{
    const int most = 1 << D.s->fn; int n = D.prevref, k = 0; if (D.idr || D.num == n || D.num == (n + 1) % most) return 0; n = (n + 1) % most; { const int all = (D.num - n + most) % most, keep = MAX(1, D.s->refs); if (all > keep) n = (D.num - keep + most) % most; }
    for (; n != D.num && k < 17; k++) { Shot *was = last(), *q = fresh(); if (!q) return -1; D.cur = q; wraps(n); slide(); q->num = q->wrap = n; q->sref = 3; q->got = 3; q->poc[0] = q->poc[1] = was ? was->poc[0] : 0; for (int i = 0; i < D.nmb; i++) q->kind[i] = 2; for (int l = 0; l < 2; l++) { __builtin_memset(q->ref[l], 255, (size_t)D.nmb * 4); __builtin_memset(q->rid[l], 255, (size_t)D.nmb * 16); } if (was) { for (int c = 0; c < (D.cw ? 3 : 1); c++) CPY(q->d[c], was->d[c], (size_t)D.nmb * (c ? D.cw * D.ch : 256) * 2); q->used = 1; } D.cur = 0; D.prevref = n; D.prevoff += D.prevnum > n ? most : 0; D.prevnum = n; n = (n + 1) % most; } return 0;
}
static int scaled(int cur, int p0, int p1) { const int tb = CLIP(-128, 127, cur - p0), td = CLIP(-128, 127, p1 - p0); int tx; if (!td) return BIG; tx = (16384 + ABS(td / 2)) / td; tx = (tb * tx + 32) >> 6; return CLIP(-1024, 1023, tx); }

/* ---------- a slice ---------- */
static int slice(Rb *b, int type, int idc, int id) /* −1: it can't be read. −2: nor will any other */
{
    int t, pp, first, num, struc = 3, idrid = 0, lsb = 0, dbot = 0, d[2] = { 0, 0 }, low = 0, fresh_; const Pps *p; const Sps *s; const int idr = type == 5; first = ue(b); t = ue(b) % 5; pp = ue(b); if (pp < 0 || pp > 255 || !D.pps[pp].ok) return -1; p = &D.pps[pp]; s = &D.sps[p->sps]; if (!s->ok || t > 2) return -2;
    num = u(b, s->fn); if (!s->whole && u(b, 1)) { low = u(b, 1); struc = 1 + low; } if (idr) idrid = ue(b); if (!s->poct) { lsb = u(b, s->pocl); if (p->bot && struc == 3) dbot = se(b); } if (s->poct == 1 && !s->zero) { d[0] = se(b); if (p->bot && struc == 3) d[1] = se(b); } if (p->red && ue(b)) return 0;
    fresh_ = !act || Hd.num != num || Hd.struc != struc || D.pps[Hd.pps].sps != p->sps || (!Hd.idc) != (!idc) || Hd.idr != idr || (idr && Hd.idrid != idrid) || Hd.lsb != lsb || Hd.dbot != dbot || Hd.d[0] != d[0] || Hd.d[1] != d[1];
    if (fresh_) { const int was = D.struc; endpic(); D.second = D.cur && struc != 3 && D.cur->got == (struc ^ 3) && was != 3 && D.cur->num == num && D.spsid == p->sps && !(idr && !Hd.idr); if (!D.second) alone();
        if (D.spsid != p->sps || !D.s) { if (start(s, p->sps) < 0) return -2; } s = D.s; D.num = num; D.struc = struc; D.idr = idr; D.idc = idc; D.mbaff = s->mbaff && struc == 3; if (!D.second) { if (gaps() < 0) return -1; if (!(D.cur = fresh())) return -1; D.cur->num = num; D.cur->id = id; if (idr) { for (int i = 0; i < D.nshot; i++) if (D.shot[i].out) D.shot[i].out = 2; } }
        Hd.pps = pp; Hd.num = num; Hd.struc = struc; Hd.idc = idc; Hd.idr = idr; Hd.idrid = idrid; Hd.lsb = lsb; Hd.dbot = dbot; Hd.d[0] = d[0]; Hd.d[1] = d[1]; times(lsb, dbot, d); D.sl = -1; act = 1; for (int y = 0; y < s->mh; y++) if (struc == 3 || (y & 1) == (struc == 2)) for (int x = 0; x < s->mw; x++) { D.sln[y * s->mw + x] = -1; D.cur->kind[y * s->mw + x] = struc != 3; } }
    D.p = p; if (D.scaled != pp) { scales(p); D.scaled = pp; } D.type = t; D.sl++; D.direct = t == 1 ? u(b, 1) : 0; D.n[0] = p->nref[0]; D.n[1] = t == 1 ? p->nref[1] : 0; if (t != 2) { if (u(b, 1)) { D.n[0] = ue(b) + 1; if (t == 1) D.n[1] = ue(b) + 1; } if (D.n[0] < 1 || D.n[0] > (struc == 3 ? 16 : 32) || D.n[1] < 0 || D.n[1] > (struc == 3 ? 16 : 32)) return -1; } else D.n[0] = 0;
    D.cpoc[1] = D.cur->poc[0]; D.cpoc[2] = D.cur->poc[1]; D.cpoc[0] = struc == 3 ? MIN(D.cur->poc[0], D.cur->poc[1]) : D.cur->poc[struc - 1]; if (t != 2 && places(b) < 0) return -1; D.wuse = 0;
    if (t == 0 ? p->wp : t == 1 && p->wb == 1) { D.wuse = 1; D.lwd[0] = ue(b); D.lwd[1] = s->cf ? ue(b) : 0; if (D.lwd[0] > 7 || D.lwd[1] > 7 || D.lwd[0] < 0 || D.lwd[1] < 0) return -1; for (int l = 0; l < (t == 1 ? 2 : 1); l++) for (int i = 0; i < D.n[l]; i++) { int on = 0; for (int c = 0; c < 3; c++) { if (c < 2) on = c && !s->cf ? 0 : u(b, 1); D.wt[l][i][c] = on ? se(b) : 1 << D.lwd[c > 0]; D.wo[l][i][c] = on ? se(b) : 0; } } }
    if (idc) marks(b); else ZERO(&K, sizeof(K)); D.cinit = 0; if (p->cabac && t != 2) { D.cinit = ue(b); if (D.cinit > 2 || D.cinit < 0) return -1; } D.cqp[0] = p->cqp[0]; D.cqp[1] = p->cqp[1]; D.qps = p->qp + se(b); if (D.qps < -6 * (s->bd[0] - 8) || D.qps > 51) return -1; D.q = D.qps; setq(); { Edge g = { 0, 0, 0 }; if (p->dbc) { g.dis = ue(b); if (g.dis > 2 || g.dis < 0) return -1; if (g.dis != 1) { const int x = se(b), y = se(b); if (x < -6 || x > 6 || y < -6 || y > 6) return -1; g.a = x * 2; g.b = y * 2; } } D.dis = g.dis; D.da = g.a; D.db = g.b; }
    if (t == 1) { for (int k = 0; k < (D.mbaff ? 3 : 1); k++) { Ref q[2][32]; const int n0 = k ? MIN(32, D.n[0] * 2) : D.n[0], n1 = k ? MIN(32, D.n[1] * 2) : D.n[1]; D.mfld = k > 0; D.my = k == 2; for (int i = 0; i < n0; i++) q[0][i] = refof(0, i); for (int i = 0; i < n1; i++) q[1][i] = refof(1, i);
            for (int i = 0; i < n0; i++) { const int lg = q[0][i].s->lref & q[0][i].par, p0 = pocof(q[0][i].s, q[0][i].par), p1 = pocof(q[1][0].s, q[1][0].par); D.dsf[k][i] = lg || p0 == p1 ? BIG : scaled(D.cpoc[k], p0, p1); if (p->wb == 2) for (int j = 0; j < n1; j++) { const int pj = pocof(q[1][j].s, q[1][j].par), z = lg || q[1][j].s->lref & q[1][j].par || pj == p0 ? BIG : scaled(D.cpoc[k], p0, pj) >> 2; D.iw[k][i][j] = z < -64 || z > 128 ? 32 : z; } } }
        if (p->wb == 2) D.wuse = 2; { const Shot *q = D.list[1][0].s; D.colbot = ABS(q->poc[0] - D.cpoc[0]) >= ABS(q->poc[1] - D.cpoc[0]); } }
    /* the macroblocks */
    { const int w = s->mw, all = struc == 3 ? D.nmb : D.nmb / 2, C = p->cabac; int i = first << D.mbaff, run = -1, skipped = 0, err = 0, nextskip = -1; /* run: how many are still left out */ const uint8_t *e = b->s + b->n; if (first < 0 || i >= all) return -1; while (e > b->s && !e[-1]) e--; D.mfld = struc != 3;
      if (C) { while (b->at & 7) u(b, 1); if (b->at >> 3 >= b->n) return -1; contexts(); begin(b->s + (b->at >> 3), e); } else { const int64_t end = e > b->s ? (e - b->s) * 8 - 1 - __builtin_ctz(e[-1]) : 0; D.bp = b->s; D.be = e; bits(&D.b, b->s + (b->at >> 3), (int)(e - b->s - (b->at >> 3))); D.bp += b->at >> 3; skip(&D.b, b->at & 7); D.b.left = end - (int64_t)b->at; if (D.b.left < 0) return -1; }
      for (; i < all; i++) { const int top = D.mbaff && !(i & 1), lowmb = D.mbaff && i & 1; int sk = 0; if (D.mbaff) { D.mx = (i >> 1) % w; D.my = (i >> 1) / w * 2 + (i & 1); } else { D.mx = i % w; D.my = struc == 3 ? i / w : i / w * 2 + low; } D.mb = D.my * w + D.mx;
          if (top) { const int pair = D.mb; int a = -1; D.mfld = 0; if (D.mx) a = near(pair - 1); if (a < 0 && D.my > 1) a = near(pair - 2 * w); if (a >= 0) D.mfld = D.cur->kind[a] & 1; nextskip = -1; }
          D.eg[D.mb] = (Edge){ D.da, D.db, D.dis, { p->cqp[0], p->cqp[1] } };
          if (t != 2) { if (C) { if (nextskip >= 0) { sk = nextskip; nextskip = -1; } else { int k = 0; for (int j = 0; j < 2; j++) { const Spot q = spot(j ? 0 : -1, j ? -1 : 0, 16, 16); if (q.mb >= 0 && !(D.mt[q.mb] & M_SKIP)) k++; } sk = bin((t == 1 ? 24 : 11) + k); } }
              else { if (run < 0) { run = cavuev(); if (D.b.left < 0 || run > all - i) { err = 1; break; } } if (run > 0) { run--; sk = 1; } else run = -1; } } /* (0: the next one isn't left out) */
          if (sk) { int ahead = 0; if (top) { /* whether the pair is in fields may only be said with its lower half */
                  if (C) { int k = 0; D.sln[D.mb] = D.sl; D.mt[D.mb] = M_SKIP; D.cur->kind[D.mb] = D.mfld; D.my++; D.mb += w; for (int j = 0; j < 2; j++) { const Spot q = spot(j ? 0 : -1, j ? -1 : 0, 16, 16); if (q.mb >= 0 && !(D.mt[q.mb] & M_SKIP)) k++; } nextskip = bin((t == 1 ? 24 : 11) + k); D.my--; D.mb -= w; ahead = !nextskip; } else if (run == 0 && D.b.left > 0) ahead = 1;
                  if (ahead) { if (C) { int k = 0; if (D.mx && near(D.mb - 1) >= 0) k += D.cur->kind[D.mb - 1] & 1; if (D.my > 1 && near(D.mb - 2 * w) >= 0) k += D.cur->kind[D.mb - 2 * w] & 1; D.mfld = bin(70 + k); } else { fill(&D.b); D.mfld = D.b.v >> 63; } } }
              here(); passed(); if (!C && !run && D.b.left <= 0) break; }
          else { if (top || (lowmb && skipped)) { if (C) { if (top) { int k = 0; if (D.mx && near(D.mb - 1) >= 0) k += D.cur->kind[D.mb - 1] & 1; if (D.my > 1 && near(D.mb - 2 * w) >= 0) k += D.cur->kind[D.mb - 2 * w] & 1; D.mfld = bin(70 + k); } } else D.mfld = get(&D.b, 1); } here(); if (macro() < 0) { D.sln[D.mb] = -1; err = 1; break; } }
          skipped = sk; if (C) { if (D.bp > D.be + 16) { err = 1; break; } if (!top && stop()) break; } else if (!sk && D.b.left <= 0) { if (D.b.left < 0) err = 1; break; } }
      if (err) D.bad++; } return 0;
}

/* ---------- one packet of the file ---------- */
static uint8_t *plain8; static size_t plainn;
static int piece(const uint8_t *s, size_t n, int id) /* one unit: its name, then what it holds without the 3s that were put in */
{
    const int type = s[0] & 31, idc = s[0] >> 5 & 3; Rb b; size_t k = 0; if (n < 2 || (type != 1 && type != 5 && type != 7 && type != 8)) return type > 1 && type < 5 ? -1 : 0; if (n + 64 > plainn) { plainn = n + n / 2 + 65536; plain8 = D.room(plainn); }
    for (size_t i = 1; i < n; i++) { if (i + 2 < n && !s[i] && !s[i + 1] && s[i + 2] == 3) { plain8[k++] = 0; plain8[k++] = 0; i += 2; } else plain8[k++] = s[i]; } ZERO(plain8 + k, 32); b.s = plain8; b.n = k; b.at = 0;
    if (type > 6) { endpic(); if (type == 7) sps(&b); else pps(&b); return 0; } return slice(&b, type, idc, id);
}
static int pieces(const uint8_t *s, size_t n, int id, int len)
{
    int r = 0; if (len) for (size_t p = 0; p + len <= n;) { size_t k = 0; for (int i = 0; i < len; i++) k = k << 8 | s[p + i]; p += len; if (k > n - p) { D.bad++; k = n - p; } if (k > 1) { const int q = piece(s + p, k, id); if (q < 0 && (!r || q == -2)) r = q; } p += k; }
    else { size_t p = 0, e; for (;;) { while (p + 3 <= n && (s[p] || s[p + 1] || s[p + 2] != 1)) p++; if (p + 3 > n) break; p += 3; for (e = p; e + 3 <= n && (s[e] || s[e + 1] || s[e + 2] > 1); e++) {} if (e + 3 > n) e = n; if (e - p > 1) { const int q = piece(s + p, e - p, id); if (q < 0 && (!r || q == -2)) r = q; } p = e; } }
    return r;
}
int h264_open(int w, int h, const uint8_t *head, size_t n, void *(*room)(size_t))
{
    ZERO(&D, sizeof(D)); act = 0; plain8 = 0; plainn = 0; build(); if (w < 1 || h < 1 || w > 16384 || h > 16384) return -1; D.w = w; D.h = h; D.room = room; D.spsid = -1; D.made = room((size_t)w * h + 2 * (size_t)((w + 1) >> 1) * h + 64);
    if (n > 6 && head[0] == 1) { size_t p = 6; D.len = (head[4] & 3) + 1; for (int j = 0; j < 2; j++) { int k; if (j) { if (p >= n) break; k = head[p++]; } else k = head[5] & 31; for (; k > 0 && p + 2 <= n; k--) { const size_t l = RB16(head + p); p += 2; if (p + l > n) break; if (l > 1) piece(head + p, l, -1); p += l; } } } else if (n) pieces(head, n, -1, 0); return 0;
}
/* 0: read. −1: it can't be read */
int h264(const uint8_t *s, size_t n, int id) { int r, was; D.bad = 0; r = pieces(s, n, id, D.len); was = act; endpic(); return r == -2 || (r < 0 && !was) ? -1 : 0; }
static int show(Shot *q)
{
    const Sps *S = D.s; uint8_t *o = D.made; q->out = 0; D.out = q->id; D.outbad = q->bad > 0; for (int c = 0; c < 3; c++) { const int w = c ? (D.w + 1) >> 1 : D.w, h = c && !D.tall ? (D.h + 1) >> 1 : D.h, sh = S->bd[c > 0] - 8, rd = sh ? 1 << (sh - 1) : 0, x0 = c && S->cf < 3 ? S->cl >> 1 : S->cl, y0 = c && S->cf == 1 ? S->ct >> 1 : S->ct; if (c && !S->cf) { __builtin_memset(o, 128, (size_t)w * h); o += (size_t)w * h; continue; }
        for (int y = 0; y < h; y++, o += w) { const px *l = q->d[c] + (ptrdiff_t)(y + y0) * D.st[c] + x0; if (c && S->cf == 3) for (int x = 0; x < w; x++) { const int v = (l[2 * x] + l[2 * x + 1 < D.w ? 2 * x + 1 : 2 * x] + 1 + 2 * rd) >> (sh + 1); o[x] = MIN(v, 255); } else for (int x = 0; x < w; x++) { const int v = (l[x] + rd) >> sh; o[x] = v > 255 ? 255 : v; } } }
    return 1;
}
/* the next picture whose turn it is. all: whatever is left */
int h264_more(int all)
{
    Shot *q = 0; int n = 0, old = 0; if (!D.s) return 0; if (all) alone(); for (int i = 0; i < D.nshot; i++) { Shot *t = &D.shot[i]; if (!t->out) continue; n++; if (t->out == 2) old = 1; if (!q || t->out > q->out || (t->out == q->out && pocof(t, 3) < pocof(q, 3))) q = t; } return q && (all || old || n > D.s->reo) ? show(q) : 0;
}
uint8_t *h264_made(int *id, int *bad, int *tall) { *id = D.out; *bad = D.outbad; *tall = D.tall; return D.made; }
