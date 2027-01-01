/* H.265 (HEVC): Main, Main 10 and 12, 4:0:0, 4:2:2 and 4:4:4, for computers whose video chip can't read it. Written from the standard (ITU-T H.265). Copyright (C) 2027 Clinton Due. */
#include "own.h"
#include "hevc_tables.h"
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
#define CLIP(a, b, x) ((x) < (a) ? (a) : (x) > (b) ? (b) : (x))
#define ABS(x) ((x) < 0 ? -(x) : (x))
typedef uint16_t px;
typedef struct { int16_t v[2]; } Mv;
typedef struct { Mv mv[2]; int8_t ref[2]; uint8_t pf, lt; int32_t poc[2]; } Mvf; /* pf: bit 0 list 0, bit 1 list 1. lt: the same, for long-term pictures */
typedef struct { px *d[3]; Mvf *col; int poc, ref, lt, out, id, bad, used; } Shot; /* ref: it is needed by later ones. out: still to be shown */
typedef struct { int neg, pos; int d[32]; uint8_t use[32]; } Rps; /* those before, then those after */
typedef struct { uint8_t l[4][6][64], dc[4][6]; } Lists;
typedef struct {
  int ok, cf, sx, sy, w, h, cl, cr, ct, cb, bd[2], pocb, lat, reo, buf, mincb, ctb, mintb, maxtb, dinter, dintra, sl, amp, sao, pcm, pcmb[2], pcmmin, pcmmax, pcmlf, nrps, ltp, nlt, ltpoc[33], ltuse[33], tmvp, strong, rot, tctx, irdpcm, erdpcm, nosm, hiprec, rice;
  Rps rps[65]; Lists lists; } Sps;
typedef struct { int ok, sps, dep, outp, extra, hide, cinit, nref[2], qp, cip, ts, cuqp, qpdepth, cbo, cro, sco, wp, wb, tqb, tiles, wpp, tc, tr, uni, lfat, lfas, dbc, dbo, dbd, beta, tcoff, sl, lmod, pml, hext, maxts, cross, cql, cqd, cqn, cqb[6], cqr[6], saol, saoc; uint16_t tcw[64], trh[64]; Lists lists; } Pps;
typedef struct { int8_t type[3], cls[3], band[3]; int16_t off[3][4]; } Sao;
typedef struct { int8_t beta, tc, cb, cr; uint8_t nodb, across; int addr; } Ctb; /* what the filters must know of the slice */
typedef struct { const uint8_t *s; size_t n, at; } Rb;
typedef struct { uint8_t st[C_N], stat[4]; } Ctx;
typedef struct { int w[2][16][3], o[2][16][3], dl, dc; } Wt;
static struct {
  void *(*room)(size_t); int w, h, len, ok, bad, tall, out, skipra, prevpoc, started, lastid;
  Sps sps[16]; Pps pps[64]; const Sps *s; const Pps *p; int spsid;
  Shot shot[18]; int nshot; Shot *cur; uint8_t *made;
  int st[3], W4, H4, wc, hc, log, nc; /* the picture in points, in 4×4s, in coding tree blocks */
  Mvf *mf; uint8_t *cbf, *mode, *ipm, *nofilt, *skip, *depth, *bsv, *bsh; int8_t *qp; Ctb *ct; Sao *sao; int *zs; int zw; uint16_t *r2t, *t2r, *tile; px *tmp[3]; int anysao, anynofilt;
  const uint8_t *bp, *be; uint64_t v; uint32_t r; int bits; Ctx c, wppc, depc; /* the arithmetic decoder */
  int type, tmvp, slu, slc, n[2], lmvz, cinit, colist, colref, mrg, qps, cbo, cro, cuco, nodb, beta, tcoff, across, addr, dep, back; Shot *list[2][16]; int lpoc[2][16], llt[2][16]; Wt wt;
  int tree, qpy, qplast, qppred, qpdone, qpdelta, cqdone, cqo[2], byp, intra, x0, y0, clog, part, firstqg; /* the coding unit at hand */
  int lm[4], cm[4], cm4[4], ichroma[4], resy;
} E;
static int16_t M32[32][32]; static uint8_t D4[16][2], D8[64][2], D2[4][2], H8[4][2], V8[4][2], H4s[16][2], V4s[16][2]; static int built;
static int32_t coef[32 * 32] __attribute__((aligned(16))), resi[32 * 32] __attribute__((aligned(16))), resl[32 * 32] __attribute__((aligned(16)));

static void build(void)
{
    if (built) return; built = 1;
    for (int k = 0; k < 32; k++) for (int n = 0; n < 32; n++) { int a = k * (2 * n + 1) % 128, s = 1, v; if (a > 64) a = 128 - a; if (a > 32) { a = 64 - a; s = -1; } /* cos(a·π/64) */ v = !k ? 64 : a == 32 ? 0 : a == 0 ? 64 : a == 16 ? 64 : a & 1 ? ODD32[a >> 1] : a & 2 ? ODD16[a >> 2] : a & 4 ? ODD8[a >> 3] : a == 8 ? 83 : 36; M32[k][n] = s * v; }
    { int i = 0; for (int s = 0; s < 15; s++) for (int y = MIN(s, 7), x = s - y; y >= 0 && x < 8; y--, x++) { D8[i][0] = x; D8[i++][1] = y; } i = 0; for (int s = 0; s < 7; s++) for (int y = MIN(s, 3), x = s - y; y >= 0 && x < 4; y--, x++) { D4[i][0] = x; D4[i++][1] = y; } i = 0; for (int s = 0; s < 3; s++) for (int y = MIN(s, 1), x = s - y; y >= 0 && x < 2; y--, x++) { D2[i][0] = x; D2[i++][1] = y; } }
    for (int i = 0; i < 16; i++) { H4s[i][0] = i & 3; H4s[i][1] = i >> 2; V4s[i][0] = i >> 2; V4s[i][1] = i & 3; } for (int i = 0; i < 4; i++) { H8[i][0] = i & 1; H8[i][1] = i >> 1; V8[i][0] = i >> 1; V8[i][1] = i & 1; }
}

/* ---------- the headers ---------- */
static uint32_t u(Rb *b, int n) { uint32_t v = 0; while (n--) { const size_t q = b->at >> 3; v = v << 1 | (q < b->n ? b->s[q] >> (7 - (b->at & 7)) & 1 : 0); b->at++; } return v; }
static uint32_t ue(Rb *b) { int z = 0; while (z < 32 && !u(b, 1)) { z++; if (b->at > b->n * 8 + 64) return 0; } return z > 31 ? 0xffffffffu : (1u << z) - 1 + u(b, z); }
static int se(Rb *b) { const uint32_t v = ue(b); return v & 1 ? (int)((v + 1) >> 1) : -(int)(v >> 1); }
static int lg(int n) { int k = 0; while ((1 << k) < n) k++; return k; }
static void flat(Lists *L) { for (int s = 0; s < 4; s++) for (int m = 0; m < 6; m++) { L->dc[s][m] = 16; for (int i = 0; i < 64; i++) L->l[s][m][s ? D8[i][1] * 8 + D8[i][0] : i] = s ? (m < 3 ? SL_I : SL_P)[i] : 16; } }
static void lists(Rb *b, Lists *L, int cf)
{
    flat(L);
    for (int s = 0; s < 4; s++) for (int m = 0; m < 6; m += s == 3 ? 3 : 1) {
        if (!u(b, 1)) { int d = ue(b) * (s == 3 ? 3 : 1); if (d && d <= m) { CPY(L->l[s][m], L->l[s][m - d], 64); L->dc[s][m] = L->dc[s][m - d]; } else { Lists F; flat(&F); CPY(L->l[s][m], F.l[s][m], 64); L->dc[s][m] = 16; } }
        else { int v = 8, n = s ? 64 : 16; if (s > 1) { v = se(b) + 8; L->dc[s][m] = v; } for (int i = 0; i < n; i++) { v = (v + se(b) + 256) & 255; if (s) L->l[s][m][D8[i][1] * 8 + D8[i][0]] = v; else L->l[s][m][D4[i][1] * 4 + D4[i][0]] = v; } } }
    if (cf == 3 || cf < 0) for (int m = 0; m < 6; m++) if (m % 3) { CPY(L->l[3][m], L->l[2][m], 64); L->dc[3][m] = L->dc[2][m]; }
}
static int rps(Rb *b, Rps *R, const Rps *all, int idx, int num)
{
    Rps N; ZERO(&N, sizeof(N));
    if (idx && u(b, 1)) {
        int back = 1, sign, d, n; const Rps *q; uint8_t used[33], uses[33]; if (idx == num) back = ue(b) + 1; if (back > idx || back < 1) return -1; q = all + idx - back; sign = u(b, 1); d = ue(b) + 1; if (sign) d = -d; n = q->neg + q->pos;
        for (int j = 0; j <= n; j++) { used[j] = u(b, 1); uses[j] = used[j] ? 1 : u(b, 1); }
        int D[2][17], k[2] = { 0, 0 }; uint8_t U[2][17];
#define PUT(s, v, j) do { if (k[s] < 16) { D[s][k[s]] = v; U[s][k[s]++] = used[j]; } } while (0)
        for (int j = q->pos - 1; j >= 0; j--) { const int v = q->d[q->neg + j] + d; if (v < 0 && uses[q->neg + j]) PUT(0, v, q->neg + j); } if (d < 0 && uses[n]) PUT(0, d, n); for (int j = 0; j < q->neg; j++) { const int v = q->d[j] + d; if (v < 0 && uses[j]) PUT(0, v, j); }
        for (int j = q->neg - 1; j >= 0; j--) { const int v = q->d[j] + d; if (v > 0 && uses[j]) PUT(1, v, j); } if (d > 0 && uses[n]) PUT(1, d, n); for (int j = 0; j < q->pos; j++) { const int v = q->d[q->neg + j] + d; if (v > 0 && uses[q->neg + j]) PUT(1, v, q->neg + j); }
        N.neg = k[0]; N.pos = k[1]; if (k[0] + k[1] > 16) return -1; for (int s = 0, o = 0; s < 2; s++) for (int i = 0; i < k[s]; i++, o++) { N.d[o] = D[s][i]; N.use[o] = U[s][i]; }
    } else { N.neg = ue(b); N.pos = ue(b); if (N.neg < 0 || N.pos < 0 || N.neg > 16 || N.pos > 16 || N.neg + N.pos > 16) return -1; for (int s = 0, o = 0; s < 2; s++) for (int i = 0, v = 0; i < (s ? N.pos : N.neg); i++, o++) { v += ue(b) + 1; N.d[o] = s ? v : -v; N.use[o] = u(b, 1); } }
    *R = N; return 0;
}
static void hrd(Rb *b, int subs)
{
    const int nal = u(b, 1), vcl = u(b, 1); int sub = 0; if (nal || vcl) { sub = u(b, 1); if (sub) u(b, 19); u(b, 8); if (sub) u(b, 4); u(b, 15); }
    for (int i = 0; i <= subs; i++) { int fix = u(b, 1), low = 0, n = 1; if (!fix) fix = u(b, 1); if (fix) ue(b); else low = u(b, 1); if (!low) n = ue(b) + 1; for (int k = 0; k < nal + vcl; k++) for (int j = 0; j < n && j < 64; j++) { ue(b); ue(b); if (sub) { ue(b); ue(b); } u(b, 1); } }
}
static void sps(Rb *b)
{
    static Sps S; int subs, id, v; ZERO(&S, sizeof(S)); u(b, 4); subs = u(b, 3); u(b, 1); u(b, 32); u(b, 32); u(b, 32); { uint8_t p[8], l[8]; for (int i = 0; i < subs; i++) { p[i] = u(b, 1); l[i] = u(b, 1); } if (subs) for (int i = subs; i < 8; i++) u(b, 2); for (int i = 0; i < subs; i++) { if (p[i]) { u(b, 32); u(b, 32); u(b, 24); } if (l[i]) u(b, 8); } }
    id = ue(b); if (id < 0 || id > 15) return; S.cf = ue(b); if (S.cf > 3 || S.cf < 0 || S.cf == 3 && u(b, 1)) return; S.sx = S.cf == 1 || S.cf == 2; S.sy = S.cf == 1; S.w = ue(b); S.h = ue(b); if (u(b, 1)) { S.cl = ue(b) << S.sx; S.cr = ue(b) << S.sx; S.ct = ue(b) << S.sy; S.cb = ue(b) << S.sy; } S.bd[0] = ue(b) + 8; S.bd[1] = ue(b) + 8; if (S.bd[0] > 12 || S.bd[1] > 12 || S.bd[0] < 8 || S.bd[1] < 8 || S.w < 8 || S.h < 8 || S.w > 16384 || S.h > 16384) return;
    S.pocb = ue(b) + 4; if (S.pocb > 16) return; v = u(b, 1); for (int i = v ? 0 : subs; i <= subs; i++) { S.buf = ue(b) + 1; S.reo = ue(b); S.lat = ue(b); } S.mincb = ue(b) + 3; S.ctb = S.mincb + ue(b); S.mintb = ue(b) + 2; S.maxtb = S.mintb + ue(b); if (S.ctb > 6 || S.ctb < 4 || S.mincb > S.ctb || S.maxtb > 5 || S.mintb >= S.mincb || S.w & ((1 << S.mincb) - 1) || S.h & ((1 << S.mincb) - 1)) return; S.dinter = ue(b); S.dintra = ue(b);
    if ((S.sl = u(b, 1))) { if (u(b, 1)) lists(b, &S.lists, S.cf); else flat(&S.lists); } S.amp = u(b, 1); S.sao = u(b, 1); if ((S.pcm = u(b, 1))) { S.pcmb[0] = u(b, 4) + 1; S.pcmb[1] = u(b, 4) + 1; S.pcmmin = ue(b) + 3; S.pcmmax = S.pcmmin + ue(b); S.pcmlf = u(b, 1); if (S.pcmb[0] > S.bd[0] || S.pcmb[1] > S.bd[1]) return; }
    S.nrps = ue(b); if (S.nrps > 64 || S.nrps < 0) return; for (int i = 0; i < S.nrps; i++) if (rps(b, &S.rps[i], S.rps, i, S.nrps) < 0) return; if ((S.ltp = u(b, 1))) { S.nlt = ue(b); if (S.nlt > 32 || S.nlt < 0) return; for (int i = 0; i < S.nlt; i++) { S.ltpoc[i] = u(b, S.pocb); S.ltuse[i] = u(b, 1); } } S.tmvp = u(b, 1); S.strong = u(b, 1);
    if (u(b, 1)) { if (u(b, 1) && u(b, 8) == 255) u(b, 32); if (u(b, 1)) u(b, 1); if (u(b, 1)) { u(b, 4); if (u(b, 1)) u(b, 24); } if (u(b, 1)) { ue(b); ue(b); } u(b, 3); if (u(b, 1)) for (int i = 0; i < 4; i++) ue(b); if (u(b, 1)) { u(b, 32); u(b, 32); if (u(b, 1)) ue(b); if (u(b, 1)) hrd(b, subs); } if (u(b, 1)) { u(b, 3); for (int i = 0; i < 5; i++) ue(b); } }
    if (u(b, 1)) { const int r = u(b, 1); u(b, 7); if (r) { int ext; S.rot = u(b, 1); S.tctx = u(b, 1); S.irdpcm = u(b, 1); S.erdpcm = u(b, 1); ext = u(b, 1); S.nosm = u(b, 1); S.hiprec = u(b, 1); S.rice = u(b, 1); if (ext || u(b, 1)) return; } }
    S.ok = 1; if (E.cur && E.s == &E.sps[id]) return; E.sps[id] = S; if (E.spsid == id) E.spsid = -1;
}
static void pps(Rb *b)
{
    static Pps P; int id; ZERO(&P, sizeof(P)); id = ue(b); if (id > 63 || id < 0) return; P.sps = ue(b); if (P.sps > 15 || P.sps < 0) return; P.dep = u(b, 1); P.outp = u(b, 1); P.extra = u(b, 3); P.hide = u(b, 1); P.cinit = u(b, 1); P.nref[0] = ue(b) + 1; P.nref[1] = ue(b) + 1; P.qp = 26 + se(b); P.cip = u(b, 1); P.ts = u(b, 1); if ((P.cuqp = u(b, 1))) P.qpdepth = ue(b); P.cbo = se(b); P.cro = se(b); P.sco = u(b, 1); P.wp = u(b, 1); P.wb = u(b, 1); P.tqb = u(b, 1); P.tiles = u(b, 1); P.wpp = u(b, 1); P.tc = P.tr = 1; P.uni = 1; P.lfat = 1; P.maxts = 2;
    if (P.tiles) { P.tc = ue(b) + 1; P.tr = ue(b) + 1; if (P.tc > 64 || P.tr > 64 || P.tc < 1 || P.tr < 1) return; if (!(P.uni = u(b, 1))) { for (int i = 0; i < P.tc - 1; i++) P.tcw[i] = ue(b) + 1; for (int i = 0; i < P.tr - 1; i++) P.trh[i] = ue(b) + 1; } P.lfat = u(b, 1); }
    P.lfas = u(b, 1); if ((P.dbc = u(b, 1))) { P.dbo = u(b, 1); P.dbd = u(b, 1); if (!P.dbd) { P.beta = se(b) * 2; P.tcoff = se(b) * 2; } } if ((P.sl = u(b, 1))) lists(b, &P.lists, -1); P.lmod = u(b, 1); P.pml = ue(b) + 2; P.hext = u(b, 1);
    if (u(b, 1)) { const int r = u(b, 1); u(b, 7); if (r) { if (P.ts) P.maxts = ue(b) + 2; P.cross = u(b, 1); if ((P.cql = u(b, 1))) { P.cqd = ue(b); P.cqn = ue(b) + 1; if (P.cqn > 6 || P.cqn < 1) return; for (int i = 0; i < P.cqn; i++) { P.cqb[i] = se(b); P.cqr[i] = se(b); } } P.saol = ue(b); P.saoc = ue(b); } }
    P.ok = 1; E.pps[id] = P; if (E.p == &E.pps[id]) E.p = 0;
}

/* ---------- the arithmetic decoder ---------- */
static inline void more(void) { while (E.bits < 32) { E.v = E.v << 8 | (E.bp < E.be ? *E.bp : 0); E.bp++; E.bits += 8; } }
static void begin(void) { E.r = 510; E.v = 0; E.bits = -9; more(); }
static void aligned(void) { E.bp -= E.bits >> 3; } /* the next whole byte behind what was read */
static void fresh(void) { const uint8_t *t = INIT[E.type == 2 ? 0 : E.type == 1 ? E.cinit ? 2 : 1 : E.cinit ? 1 : 2]; const int q = CLIP(0, 51, E.qps); for (int i = 0; i < C_N; i++) { const int v = t[i], m = (v >> 4) * 5 - 45, n = ((v & 15) << 3) - 16, s = CLIP(1, 126, ((m * q) >> 4) + n); E.c.st[i] = s <= 63 ? (63 - s) << 1 : (s - 64) << 1 | 1; } ZERO(E.c.stat, 4); }
static inline int bin(int i)
{
    uint8_t *q = &E.c.st[i]; const int s = *q, st = s >> 1; int b = s & 1; const uint32_t l = LPS[st][E.r >> 6 & 3]; if (E.bits < 16) more(); E.r -= l; { const uint64_t x = (uint64_t)E.r << E.bits; if (E.v < x) { if (st < 62) *q = s + 2; if (E.r < 256) { E.r <<= 1; E.bits--; } } else { const int k = __builtin_clz(l) - 23; E.v -= x; E.r = l << k; E.bits -= k; b ^= 1; *q = st ? NLPS[st] << 1 | (s & 1) : s ^ 1; } } return b;
}
static inline int raw(void) { if (E.bits < 16) more(); E.bits--; { const uint64_t x = (uint64_t)E.r << E.bits; if (E.v >= x) { E.v -= x; return 1; } } return 0; }
static inline int raws(int n) { int v = 0; while (n--) v = v << 1 | raw(); return v; }
static int stop(void) { if (E.bits < 16) more(); E.r -= 2; { const uint64_t x = (uint64_t)E.r << E.bits; if (E.v >= x) return 1; } if (E.r < 256) { E.r <<= 1; E.bits--; } return 0; }

/* ---------- pictures ---------- */
static Shot *fresh_shot(void)
{
    Shot *q = 0; const Sps *S = E.s; for (int i = 0; i < E.nshot; i++) if (!E.shot[i].ref && !E.shot[i].out) { q = &E.shot[i]; break; }
    if (!q) { if (E.nshot == 18) { for (int i = 0; i < 18; i++) if (!E.shot[i].out && (!q || E.shot[i].poc < q->poc)) q = &E.shot[i]; if (!q) q = &E.shot[0]; } else { uint8_t *p; const size_t y = (size_t)E.st[0] * S->h, c = S->cf ? (size_t)E.st[1] * (S->h >> S->sy) : 0, m = (size_t)((S->w + 15) >> 4) * ((S->h + 15) >> 4); q = &E.shot[E.nshot++]; p = E.room((y + 2 * c) * 2 + m * sizeof(Mvf) + 64); q->d[0] = (px *)p; q->d[1] = q->d[0] + y; q->d[2] = q->d[1] + c; q->col = (Mvf *)(p + (((y + 2 * c) * 2 + 15) & ~(size_t)15)); } }
    q->ref = q->lt = q->out = q->bad = 0; q->id = -1; return q;
}
static void grey(Shot *q) { const Sps *S = E.s; for (int c = 0; c < (S->cf ? 3 : 1); c++) { const size_t n = (size_t)E.st[c] * (c ? S->h >> S->sy : S->h); const px v = 1 << (S->bd[c > 0] - 1); for (size_t i = 0; i < n; i++) q->d[c][i] = v; } ZERO(q->col, (size_t)((S->w + 15) >> 4) * ((S->h + 15) >> 4) * sizeof(Mvf)); }
static int start(const Sps *S, const Pps *P) /* places for a video of this size, and the order of its blocks */
{
    if (E.s != S || E.spsid != P->sps) {
        size_t n4, m; uint8_t *q; if (S->w - S->cl - S->cr != E.w || S->h - S->ct - S->cb != E.h) return -1; if (E.ok && (E.s && (E.W4 != (S->w + 3) >> 2 || E.H4 != (S->h + 3) >> 2 || E.log != S->ctb))) return -1; E.s = S; E.spsid = P->sps; E.p = 0;
        if (!E.ok) { E.log = S->ctb; E.W4 = (S->w + 3) >> 2; E.H4 = (S->h + 3) >> 2; E.wc = (S->w + (1 << E.log) - 1) >> E.log; E.hc = (S->h + (1 << E.log) - 1) >> E.log; E.nc = E.wc * E.hc; E.st[0] = (S->w + 31) & ~15; E.st[1] = E.st[2] = S->cf ? E.st[0] >> S->sx : 0; n4 = (size_t)E.W4 * E.H4; E.zw = E.wc << (E.log - 2); m = (size_t)E.zw * (E.hc << (E.log - 2)); q = E.room(n4 * sizeof(Mvf) + 9 * n4 + m * 4 + E.nc * (sizeof(Ctb) + sizeof(Sao) + 6) + ((size_t)E.st[0] * S->h + 2 * (size_t)E.st[1] * S->h) * 2 + 4096);
#define TAKE(v, T, n) (v) = (T *)q; q += (((n) * sizeof(T)) + 15) & ~(size_t)15
            TAKE(E.mf, Mvf, n4); TAKE(E.cbf, uint8_t, n4); TAKE(E.mode, uint8_t, n4); TAKE(E.ipm, uint8_t, n4); TAKE(E.nofilt, uint8_t, n4); TAKE(E.skip, uint8_t, n4); TAKE(E.depth, uint8_t, n4); TAKE(E.bsv, uint8_t, n4); TAKE(E.bsh, uint8_t, n4); TAKE(E.qp, int8_t, n4); TAKE(E.zs, int, m); TAKE(E.ct, Ctb, E.nc); TAKE(E.sao, Sao, E.nc); TAKE(E.r2t, uint16_t, E.nc); TAKE(E.t2r, uint16_t, E.nc); TAKE(E.tile, uint16_t, E.nc); TAKE(E.tmp[0], px, (size_t)E.st[0] * S->h); TAKE(E.tmp[1], px, (size_t)E.st[1] * S->h); E.tmp[2] = E.tmp[1] + (size_t)E.st[1] * (S->h >> S->sy); q += (size_t)E.st[1] * S->h * 2; E.ok = 1; }
    }
    if (E.p != P) {
        int cb[65], rb[65], t = 0, k = 0; E.p = P; cb[0] = rb[0] = 0; if (P->tc > E.wc || P->tr > E.hc) return -1;
        if (P->uni) { for (int i = 1; i <= P->tc; i++) cb[i] = i * E.wc / P->tc; for (int i = 1; i <= P->tr; i++) rb[i] = i * E.hc / P->tr; } else { for (int i = 1; i < P->tc; i++) cb[i] = cb[i - 1] + P->tcw[i - 1]; cb[P->tc] = E.wc; for (int i = 1; i < P->tr; i++) rb[i] = rb[i - 1] + P->trh[i - 1]; rb[P->tr] = E.hc; if (cb[P->tc - 1] >= E.wc || rb[P->tr - 1] >= E.hc) return -1; }
        for (int r = 0; r < P->tr; r++) for (int c = 0; c < P->tc; c++, t++) for (int y = rb[r]; y < rb[r + 1]; y++) for (int x = cb[c]; x < cb[c + 1]; x++, k++) { E.r2t[y * E.wc + x] = k; E.t2r[k] = y * E.wc + x; E.tile[y * E.wc + x] = t; }
        { const int l = E.log - 2, H = E.hc << l; for (int y = 0; y < H; y++) for (int x = 0; x < E.zw; x++) { int v = E.r2t[(y >> l) * E.wc + (x >> l)] << (2 * l); for (int i = 0; i < l; i++) v |= (x >> i & 1) << (2 * i) | (y >> i & 1) << (2 * i + 1); E.zs[y * E.zw + x] = v; } }
    }
    return 0;
}
static inline int zs(int x, int y) { return E.zs[(y >> 2) * E.zw + (x >> 2)]; }
static inline int ctbof(int x, int y) { return (y >> E.log) * E.wc + (x >> E.log); }
static int there(int xc, int yc, int xn, int yn) /* is the block at n decoded already, in this slice and tile? */
{
    int a, c; if (xn < 0 || yn < 0 || xn >= E.s->w || yn >= E.s->h || zs(xn, yn) > zs(xc, yc)) return 0; a = ctbof(xn, yn); c = ctbof(xc, yc); return a == c || (E.ct[a].addr == E.addr && E.tile[a] == E.tile[c]);
}

/* ---------- what is left after prediction ---------- */
static void dct(const int32_t *s, int32_t *o, int n, int nx, int ny, int sh) /* columns; the result lies on its side */
{
    const int step = 32 / n, h = n >> 1, add = 1 << (sh - 1);
    for (int x = 0; x < nx; x += 4) {
        v4i ev[16], od[16], a; for (int i = 0; i < h; i++) { ev[i] = (v4i){ 0 }; od[i] = (v4i){ 0 }; }
        for (int k = 0; k < ny; k++) { const int16_t *m = M32[k * step]; CPY(&a, s + k * n + x, 16); if (k & 1) for (int i = 0; i < h; i++) od[i] += a * (int32_t)m[i]; else for (int i = 0; i < h; i++) ev[i] += a * (int32_t)m[i]; }
        for (int i = 0; i < h; i++) { const v4i p = (ev[i] + od[i] + add) >> sh, q = (ev[i] - od[i] + add) >> sh; for (int j = 0; j < 4; j++) { o[(x + j) * n + i] = CLIP(-32768, 32767, p[j]); o[(x + j) * n + n - 1 - i] = CLIP(-32768, 32767, q[j]); } }
    }
}
static void dst(const int32_t *s, int32_t *o, int sh)
{
    const int add = 1 << (sh - 1); for (int x = 0; x < 4; x++) { const int a = s[x], b = s[4 + x], c = s[8 + x], d = s[12 + x]; const int r[4] = { 29 * a + 74 * b + 84 * c + 55 * d, 55 * a + 74 * b - 29 * c - 84 * d, 74 * a - 74 * c + 74 * d, 84 * a - 74 * b + 55 * c - 29 * d }; for (int i = 0; i < 4; i++) { const int v = (r[i] + add) >> sh; o[x * 4 + i] = CLIP(-32768, 32767, v); } }
}
static int chromaqp(int c) { const int o = c == 1 ? E.p->cbo + E.cbo + E.cqo[0] : E.p->cro + E.cro + E.cqo[1], bo = 6 * (E.s->bd[1] - 8); int q = CLIP(-bo, 57, E.qpy + o); if (E.s->cf == 1) q = q < 30 ? q : q >= 44 ? q - 6 : QC[q - 30]; else q = MIN(q, 51); return q + bo; }
static int left(int lx) { const int n = (lx >> 1) - 1; return lx > 3 ? (1 << n) * (2 + (lx & 1)) + raws(n) : lx; }
/* the numbers of one block, read, brought to size and transformed: into resi. → 1 */
static void residual(int log, int c, int mode)
{
    const Sps *S = E.s; const Pps *P = E.p; const int n = 1 << log, bd = S->bd[c > 0]; int ts = 0, ex = 0, exd = 0, scan = 0, lx, ly, ls, lp, g1c = 1, mx = 0, my = 0, first = 1, hidden; const uint8_t (*sb)[2], (*sp)[2]; uint8_t cs[8][8];
    ZERO(coef, n * n * 4); ZERO(cs, 64);
    if (P->ts && !E.byp && log <= P->maxts) ts = bin(C_TS + (c > 0)); if (!E.intra && S->erdpcm && (ts || E.byp)) { ex = bin(C_RDF + (c > 0)); if (ex) exd = bin(C_RDD + (c > 0)); }
    { const int off = c ? 15 : 3 * (log - 2) + ((log - 1) >> 2), sh = c ? log - 2 : (log + 1) >> 2, m = 2 * log - 1; lx = ly = 0; while (lx < m && bin(C_LASTX + off + (lx >> sh))) lx++; while (ly < m && bin(C_LASTY + off + (ly >> sh))) ly++; lx = left(lx); ly = left(ly); }
    if (E.intra && (log == 2 || log == 3 && (!c || S->cf == 3))) { if (mode >= 6 && mode <= 14) scan = 2; else if (mode >= 22 && mode <= 30) scan = 1; } if (scan == 2) { const int t = lx; lx = ly; ly = t; } if (lx >= n || ly >= n) { E.bad++; return; }
    sp = scan == 0 ? D4 : scan == 1 ? H4s : V4s; sb = log == 2 ? D2 : log == 3 ? (scan == 0 ? D2 : scan == 1 ? H8 : V8) : log == 4 ? D4 : D8;
    for (ls = 0; sb[ls][0] != lx >> 2 || sb[ls][1] != ly >> 2; ls++) {} for (lp = 0; sp[lp][0] != (lx & 3) || sp[lp][1] != (ly & 3); lp++) {}
    hidden = P->hide && !(E.byp || (E.intra && S->irdpcm && ts && (mode == 10 || mode == 26)) || ex);
    { const int qp = c ? chromaqp(c) : E.qpy + 6 * (bd - 8), sh = bd + log - 5; static const uint8_t LS[6] = { 40, 45, 51, 57, 64, 72 }; const int sc = LS[qp % 6] << (qp / 6), useq = S->sl && !(ts && n > 4), mat = (E.intra ? 0 : 3) + c; const Lists *L = P->sl ? &P->lists : &S->lists; const int64_t add = (int64_t)1 << (sh - 1);
    for (int i = ls; i >= 0; i--) {
        const int xs = sb[i][0], ys = sb[i][1]; int pos[16], k = 0, prev = 0, infer = 0, set, big = 0, rice, sum = 0, hide, signs, gn, g2at = -1, firstrem = 1; int lev[16];
        if (xs < 7) prev |= cs[ys][xs + 1]; if (ys < 7) prev |= cs[ys + 1][xs] << 1;
        if (i < ls && i > 0) { if (!bin(C_CSB + (prev ? 1 : 0) + (c ? 2 : 0))) continue; infer = 1; } cs[ys][xs] = 1;
        if (i == ls) pos[k++] = lp;
        for (int q = i == ls ? lp - 1 : 15; q >= 0; q--) {
            const int x = sp[q][0], y = sp[q][1]; int s;
            if (q > 0 || !infer) {
                if (!q && i == ls && !k) { pos[k++] = 0; break; }
                if (S->tctx && (ts || E.byp)) s = c ? 16 : 42; else if (log == 2) s = SIG4[y * 4 + x]; else if (!(x | y | xs | ys)) s = 0;
                else { s = prev == 0 ? (x + y == 0 ? 2 : x + y < 3 ? 1 : 0) : prev == 1 ? (y == 0 ? 2 : y == 1 ? 1 : 0) : prev == 2 ? (x == 0 ? 2 : x == 1 ? 1 : 0) : 2; if (!c) { if (xs | ys) s += 3; s += log == 3 ? (scan ? 15 : 9) : 21; } else s += log == 3 ? 9 : 12; }
                if (bin(C_SIG + (c ? 27 : 0) + s)) { pos[k++] = q; infer = 0; }
            } else pos[k++] = 0;
        }
        if (!k) continue;
        set = i == 0 || c ? 0 : 2; if (!first && g1c == 0) set++; first = 0; g1c = 1; gn = MIN(k, 8);
        for (int q = 0; q < gn; q++) { const int f = bin(C_G1 + (c ? 16 : 0) + set * 4 + g1c); lev[q] = 1 + f; if (f) { g1c = 0; if (g2at < 0) g2at = q; } else if (g1c > 0 && g1c < 3) g1c++; } for (int q = gn; q < k; q++) lev[q] = 1;
        if (g2at >= 0) lev[g2at] += bin(C_G2 + (c ? 4 : 0) + set); hide = hidden && pos[0] - pos[k - 1] > 3; signs = raws(k - hide) << (16 - k + hide);
        { const int kind = (c ? 0 : 2) + (ts || E.byp); rice = S->rice ? E.c.stat[kind] >> 2 : 0;
        for (int q = 0; q < k; q++) {
            int v = lev[q]; if (v == (q < 8 ? (q == g2at || g2at < 0 ? (q == g2at ? 3 : 2) : (q < g2at ? 2 : 2)) : 1)) {
                int pre = 0, r; while (pre < 32 && raw()) pre++; if (pre <= 3) r = (pre << rice) + raws(rice); else if (pre < 29) r = (((1 << (pre - 3)) + 3 - 1) << rice) + raws(pre - 3 + rice); else { E.bad++; return; }
                v += r; if (v > 3 * (1 << rice)) rice = S->rice ? rice + 1 : MIN(rice + 1, 4);
                if (S->rice && firstrem) { const int t = E.c.stat[kind]; if (r >= 3 << (t >> 2)) E.c.stat[kind]++; else if (2 * r < 1 << (t >> 2) && t > 0) E.c.stat[kind]--; } firstrem = 0; }
            sum += v; big = v; if (signs & 0x8000) big = -v; signs <<= 1; if (hide && q == k - 1 && sum & 1) big = -big;
            { const int x = xs * 4 + sp[pos[q]][0], y = ys * 4 + sp[pos[q]][1]; if (!E.byp) { int m = 16; if (useq) { m = log == 2 ? L->l[0][mat][y * 4 + x] : x | y || log == 3 ? L->l[log - 2][mat][(y >> (log - 3)) * 8 + (x >> (log - 3))] : L->dc[log - 2][mat]; } { const int64_t t = ((int64_t)big * m * sc + add) >> sh; big = t < -32768 ? -32768 : t > 32767 ? 32767 : (int)t; } } coef[y * n + x] = big; if (x > mx) mx = x; if (y > my) my = y; }
        } }
    } }
    if (S->rot && n == 4 && E.intra && (ts || E.byp)) for (int i = 0; i < 8; i++) { const int t = coef[i]; coef[i] = coef[15 - i]; coef[15 - i] = t; }
    { const int sh = 20 - bd; if (E.byp) CPY(resi, coef, n * n * 4); else if (ts) { for (int i = 0; i < n * n; i++) resi[i] = ((coef[i] << (5 + log)) + (1 << (sh - 1))) >> sh; }
      else if (E.intra && !c && n == 4) { int32_t t[16]; dst(coef, t, 7); dst(t, resi, sh); }
      else if (!mx && !my) { const int v = (((64 * coef[0] + 64) >> 7) * 64 + (1 << (sh - 1))) >> sh; for (int i = 0; i < n * n; i++) resi[i] = v; }
      else { static int32_t t[32 * 32] __attribute__((aligned(16))); const int nx = (mx + 4) & ~3; dct(coef, t, n, nx, my + 1, 7); dct(t, resi, n, n, nx, sh); } }
    if (ex || (E.intra && S->irdpcm && (ts || E.byp) && (mode == 10 || mode == 26))) { const int v = ex ? exd : mode == 26; if (v) for (int i = n; i < n * n; i++) resi[i] += resi[i - n]; else for (int y = 0; y < n; y++) for (int x = 1; x < n; x++) resi[y * n + x] += resi[y * n + x - 1]; }
}
static void addto(int x, int y, int log, int c) { const int n = 1 << log, st = E.st[c], top = (1 << E.s->bd[c > 0]) - 1; px *d = E.cur->d[c] + (size_t)y * st + x; const int32_t *r = resi; for (int j = 0; j < n; j++, d += st, r += n) for (int i = 0; i < n; i++) { const int v = d[i] + r[i]; d[i] = v < 0 ? 0 : v > top ? top : v; } }

/* ---------- prediction from the picture itself. x, y, n: in points of this colour ---------- */
static void intra(int x, int y, int log, int c, int mode)
{
    const Sps *S = E.s; const int n = 1 << log, sx = c ? S->sx : 0, sy = c ? S->sy : 0, st = E.st[c], bd = S->bd[c > 0], cx = x << sx, cy = y << sy; px *d = E.cur->d[c] + (size_t)y * st + x; int buf[2][129 + 8], *p = buf[0] + 64, any = 0; uint8_t ok[129]; /* p[-1-i]: left, going down; p[0]: the corner; p[1+i]: above */
#define GOOD(X, Y) (there(cx, cy, X, Y) && (!E.p->cip || E.mode[((Y) >> 2) * E.W4 + ((X) >> 2)] == 1))
    { const int ux = MAX(1, 4 >> sx), uy = MAX(1, 4 >> sy);
      for (int i = 0; i < 2 * n; i += uy) { const int g = GOOD(cx - 1, cy + (i << sy)); for (int k = 0; k < uy; k++) { ok[64 - 1 - i - k] = g; if (g) p[-1 - i - k] = d[(ptrdiff_t)(i + k) * st - 1]; } any |= g; }
      { const int g = GOOD(cx - 1, cy - 1); ok[64] = g; if (g) p[0] = d[-st - 1]; any |= g; }
      for (int i = 0; i < 2 * n; i += ux) { const int g = GOOD(cx + (i << sx), cy - 1); for (int k = 0; k < ux; k++) { ok[64 + 1 + i + k] = g; if (g) p[1 + i + k] = d[-st + i + k]; } any |= g; } }
    if (!any) for (int i = -2 * n; i <= 2 * n; i++) p[i] = 1 << (bd - 1);
    else { int i = -2 * n; if (!ok[64 + i]) { int k = i; while (!ok[64 + k]) k++; p[i] = p[k]; } for (i++; i <= 2 * n; i++) if (!ok[64 + i]) p[i] = p[i - 1]; }
    if ((!c || S->cf == 3) && mode != 1 && n != 4 && !S->nosm) { const int dist = MIN(ABS(mode - 26), ABS(mode - 10)); if (dist > (n == 8 ? 7 : n == 16 ? 1 : 0)) { int *f = buf[1] + 64, a = p[-2 * n], m = p[0], z = p[2 * n];
        if (S->strong && !c && n == 32 && ABS(m + z - 2 * p[n]) < 1 << (bd - 5) && ABS(m + a - 2 * p[-n]) < 1 << (bd - 5)) { f[-64] = a; f[0] = m; f[64] = z; for (int i = 1; i < 64; i++) { f[-i] = ((64 - i) * m + i * a + 32) >> 6; f[i] = ((64 - i) * m + i * z + 32) >> 6; } }
        else { f[-2 * n] = a; f[2 * n] = z; for (int i = -2 * n + 1; i < 2 * n; i++) f[i] = (p[i - 1] + 2 * p[i] + p[i + 1] + 2) >> 2; } p = f; } }
    if (mode == 0) { const int tr = p[n + 1], bl = p[-n - 1]; for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) d[j * st + i] = ((n - 1 - i) * p[-1 - j] + (i + 1) * tr + (n - 1 - j) * p[1 + i] + (j + 1) * bl + n) >> (log + 1); }
    else if (mode == 1) { int v = n; for (int i = 1; i <= n; i++) v += p[i] + p[-i]; v >>= log + 1; for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) d[j * st + i] = v; if (!c && n < 32) { d[0] = (p[-1] + 2 * v + p[1] + 2) >> 2; for (int i = 1; i < n; i++) { d[i] = (p[1 + i] + 3 * v + 2) >> 2; d[i * st] = (p[-1 - i] + 3 * v + 2) >> 2; } } }
    else {
        const int a = ANG[mode], up = mode >= 18, top = (1 << bd) - 1; int R[64 + 65 + 8], *r = R + 64; const int s = up ? 1 : -1; /* from above, or from the left with both directions exchanged */
        for (int i = 0; i <= n; i++) r[i] = p[s * i]; if (a < 0) { const int last = (n * a) >> 5, inv = INV[mode - 11]; for (int i = -1; i >= last; i--) r[i] = p[-s * ((i * inv + 128) >> 8)]; } else for (int i = n + 1; i <= 2 * n; i++) r[i] = p[s * i];
        for (int j = 0; j < n; j++) { const int q = (j + 1) * a, k = q >> 5, f = q & 31; if (up) { px *o = d + j * st; if (f) for (int i = 0; i < n; i++) o[i] = ((32 - f) * r[i + k + 1] + f * r[i + k + 2] + 16) >> 5; else for (int i = 0; i < n; i++) o[i] = r[i + k + 1]; } else { px *o = d + j; if (f) for (int i = 0; i < n; i++) o[i * st] = ((32 - f) * r[i + k + 1] + f * r[i + k + 2] + 16) >> 5; else for (int i = 0; i < n; i++) o[i * st] = r[i + k + 1]; } }
        if (!a && !c && n < 32 && !(S->irdpcm && E.byp)) for (int i = 0; i < n; i++) { const int v = p[s] + ((p[-s * (1 + i)] - p[0]) >> 1); d[up ? i * st : i] = CLIP(0, top, v); }
    }
}

/* ---------- prediction from other pictures ---------- */
static int16_t mid[2][64 * 64 + 16] __attribute__((aligned(16)));
#if defined(__wasm__)
/* eight points at once. k: from one point of the filter to the next, in samples; taps: 8 or 4, the first stands b before */
static inline void taps(const int16_t *s, int16_t *o, int w, ptrdiff_t k, const int *f, int n, int sh)
{
    v128_t F[4]; const int m = n >> 1; for (int j = 0; j < m; j++) F[j] = wasm_i32x4_splat((f[2 * j] & 0xffff) | (int)((uint32_t)f[2 * j + 1] << 16));
    for (int i = 0; i < w; i += 8) { v128_t a = wasm_i32x4_splat(0), b = a; for (int j = 0; j < m; j++) { const v128_t x = wasm_v128_load(s + i + 2 * j * k), y = wasm_v128_load(s + i + (2 * j + 1) * k); a = wasm_i32x4_add(a, wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(x, y, 0, 8, 1, 9, 2, 10, 3, 11), F[j])); b = wasm_i32x4_add(b, wasm_i32x4_dot_i16x8(wasm_i16x8_shuffle(x, y, 4, 12, 5, 13, 6, 14, 7, 15), F[j])); } wasm_v128_store(o + i, wasm_i16x8_narrow_i32x4(wasm_i32x4_shr(a, sh), wasm_i32x4_shr(b, sh))); }
}
#else
static inline void taps(const int16_t *s, int16_t *o, int w, ptrdiff_t k, const int *f, int n, int sh) { for (int i = 0; i < w; i++) { int v = 0; for (int j = 0; j < n; j++) v += f[j] * s[i + j * k]; o[i] = v >> sh; } }
#endif
static void fetch(const Shot *q, int c, int x, int y, int w, int h, int fx, int fy, int16_t *o) /* o: 64 wide, 14 bits. fx, fy: the part between the points, in quarters (brightness) or eighths */
{
    const Sps *S = E.s; const int W = c ? S->w >> S->sx : S->w, H = c ? S->h >> S->sy : S->h, bd = S->bd[c > 0], b = c ? 1 : 3, a = c ? 2 : 4, s1 = bd - 8, s3 = 14 - bd; int st = E.st[c]; const px *s; static px ed[72 * 80 + 16]; static int16_t t[64 * 72 + 16] __attribute__((aligned(16)));
    if (x - b < 0 || y - b < 0 || x + w + a > W || y + h + a > H) { for (int j = 0; j < h + b + a; j++) { const int yy = CLIP(0, H - 1, y - b + j); const px *l = q->d[c] + (size_t)yy * st; for (int i = 0; i < w + b + a; i++) { const int xx = x - b + i; ed[j * 72 + i] = l[CLIP(0, W - 1, xx)]; } } s = ed + b * 72 + b; st = 72; } else s = q->d[c] + (size_t)y * st + x;
    if (!fx && !fy) { for (int j = 0; j < h; j++, s += st, o += 64) for (int i = 0; i < w; i++) o[i] = s[i] << s3; return; }
    { int f[8], g[8]; if (c) for (int i = 0; i < 4; i++) { f[i] = CF[fx][i]; g[i] = CF[fy][i]; } else for (int i = 0; i < 8; i++) { f[i] = LF[fx][i]; g[i] = LF[fy][i]; }
      { const int n = c ? 4 : 8; const int16_t *p = (const int16_t *)s;
        if (!fy) { for (int j = 0; j < h; j++, p += st, o += 64) taps(p - b, o, w, 1, f, n, s1); return; }
        if (!fx) { for (int j = 0; j < h; j++, p += st, o += 64) taps(p - (ptrdiff_t)b * st, o, w, st, g, n, s1); return; }
        p -= (ptrdiff_t)b * st; { int16_t *q2 = t; for (int j = 0; j < h + b + a; j++, p += st, q2 += 64) taps(p - b, q2, w, 1, f, n, s1); }
        for (int j = 0; j < h; j++, o += 64) taps(t + j * 64, o, w, 64, g, n, 6); } }
}
static void inter(int x0, int y0, int w0, int h0, const Mvf *m)
{
    const Sps *S = E.s; const int weigh = E.type == 1 ? E.p->wp : E.p->wb;
    for (int c = 0; c < (S->cf ? 3 : 1); c++) {
        const int sx = c ? S->sx : 0, sy = c ? S->sy : 0, x = x0 >> sx, y = y0 >> sy, w = w0 >> sx, h = h0 >> sy, bd = S->bd[c > 0], top = (1 << bd) - 1, s1 = 14 - bd, st = E.st[c]; px *d = E.cur->d[c] + (size_t)y * st + x; const int16_t *a = mid[0], *b = mid[1];
        for (int l = 0; l < 2; l++) if (m->pf >> l & 1) { const int mx = m->mv[l].v[0], my = m->mv[l].v[1]; if (c) fetch(E.list[l][m->ref[l]], c, x + (mx >> (2 + sx)), y + (my >> (2 + sy)), w, h, (mx & ((4 << sx) - 1)) << (1 - sx), (my & ((4 << sy) - 1)) << (1 - sy), mid[l]); else fetch(E.list[l][m->ref[l]], 0, x + (mx >> 2), y + (my >> 2), w, h, mx & 3, my & 3, mid[l]); }
        if (m->pf == 3) {
            if (weigh) { const int r0 = m->ref[0], r1 = m->ref[1], wd = (c ? E.wt.dc : E.wt.dl) + s1, w0_ = E.wt.w[0][r0][c], w1 = E.wt.w[1][r1][c], o = (E.wt.o[0][r0][c] + E.wt.o[1][r1][c] + 1) << wd; for (int j = 0; j < h; j++, d += st, a += 64, b += 64) for (int i = 0; i < w; i++) { const int v = (a[i] * w0_ + b[i] * w1 + o) >> (wd + 1); d[i] = CLIP(0, top, v); } }
            else { const int s2 = s1 + 1, o = 1 << (s2 - 1); for (int j = 0; j < h; j++, d += st, a += 64, b += 64) for (int i = 0; i < w; i++) { const int v = (a[i] + b[i] + o) >> s2; d[i] = CLIP(0, top, v); } }
        } else { const int l = m->pf == 2; if (l) a = b;
            if (weigh) { const int r = m->ref[l], wd = (c ? E.wt.dc : E.wt.dl) + s1, W = E.wt.w[l][r][c], o = E.wt.o[l][r][c], rd = wd > 0 ? 1 << (wd - 1) : 0; for (int j = 0; j < h; j++, d += st, a += 64) for (int i = 0; i < w; i++) { const int v = ((a[i] * W + rd) >> wd) + o; d[i] = CLIP(0, top, v); } }
            else { const int o = s1 ? 1 << (s1 - 1) : 0; for (int j = 0; j < h; j++, d += st, a += 64) for (int i = 0; i < w; i++) { const int v = (a[i] + o) >> s1; d[i] = CLIP(0, top, v); } } }
    }
}
static inline Mvf *at(int x, int y) { return &E.mf[(y >> 2) * E.W4 + (x >> 2)]; }
static const Mvf *near(int xp, int yp, int w, int h, int idx, int xn, int yn) /* the movement at n, if it can be known */
{
    const int cs = 1 << E.clog; const Mvf *m; if (xn >= E.x0 && yn >= E.y0 && xn < E.x0 + cs && yn < E.y0 + cs) { if (w << 1 == cs && h << 1 == cs && idx == 1 && E.y0 + h <= yn && E.x0 + w > xn) return 0; } else if (!there(xp, yp, xn, yn)) return 0;
    if (E.mode[(yn >> 2) * E.W4 + (xn >> 2)] != 2) return 0; m = at(xn, yn); return m->pf ? m : 0;
}
static int same(const Mvf *a, const Mvf *b) { if (a->pf != b->pf) return 0; for (int l = 0; l < 2; l++) if (a->pf >> l & 1 && (a->ref[l] != b->ref[l] || a->mv[l].v[0] != b->mv[l].v[0] || a->mv[l].v[1] != b->mv[l].v[1])) return 0; return 1; }
static Mv scaled(Mv m, int td, int tb) { int tx, f; td = CLIP(-128, 127, td); tb = CLIP(-128, 127, tb); if (!td) return m; tx = (16384 + (ABS(td) >> 1)) / td; f = (tb * tx + 32) >> 6; f = CLIP(-4096, 4095, f); for (int i = 0; i < 2; i++) { const int p = f * m.v[i], v = p < 0 ? -((-p + 127) >> 8) : (p + 127) >> 8; m.v[i] = CLIP(-32768, 32767, v); } return m; }
static int later(int x, int y, int l, int ref, Mv *o) /* from the other picture that the slice names */
{
    const Shot *q = E.list[E.colist][E.colref]; const Mvf *m = &q->col[(y >> 4) * ((E.s->w + 15) >> 4) + (x >> 4)]; int k, a, b; if (!m->pf) return 0; k = m->pf == 1 ? 0 : m->pf == 2 ? 1 : E.back ? l : !E.colist;
    if ((m->lt >> k & 1) != E.llt[l][ref]) return 0; a = q->poc - m->poc[k]; b = E.cur->poc - E.lpoc[l][ref]; *o = m->mv[k]; if (!E.llt[l][ref] && a != b) *o = scaled(*o, a, b); return 1;
}
static int temporal(int x, int y, int w, int h, int l, int ref, Mv *o)
{
    const int xb = x + w, yb = y + h; if (!E.tmvp) return 0; if (y >> E.log == yb >> E.log && yb < E.s->h && xb < E.s->w && later(xb, yb, l, ref, o)) return 1; return later(x + (w >> 1), y + (h >> 1), l, ref, o);
}
static void merge(int x, int y, int w, int h, int idx, int want, Mvf *o)
{
    Mvf L[6]; int n = 0, part = E.part; const int pl = E.p->pml, w0 = w, h0 = h; const Mvf *a1 = 0, *b1 = 0, *b0, *a0, *b2; if (pl > 2 && E.clog == 3) { x = E.x0; y = E.y0; w = h = 8; idx = 0; part = 0; } ZERO(L, sizeof(L));
#define APART(X, Y) (x >> pl != (X) >> pl || y >> pl != (Y) >> pl)
    if (APART(x - 1, y + h - 1) && !(idx == 1 && (part == 2 || part == 6 || part == 7))) a1 = near(x, y, w, h, idx, x - 1, y + h - 1); if (a1) L[n++] = *a1;
    if (APART(x + w - 1, y - 1) && !(idx == 1 && (part == 1 || part == 4 || part == 5))) b1 = near(x, y, w, h, idx, x + w - 1, y - 1); if (b1 && !(a1 && same(a1, b1))) L[n++] = *b1;
    b0 = APART(x + w, y - 1) ? near(x, y, w, h, idx, x + w, y - 1) : 0; if (b0 && !(b1 && same(b1, b0))) L[n++] = *b0; a0 = APART(x - 1, y + h) ? near(x, y, w, h, idx, x - 1, y + h) : 0; if (a0 && !(a1 && same(a1, a0))) L[n++] = *a0;
    if (n < 4) { b2 = APART(x - 1, y - 1) ? near(x, y, w, h, idx, x - 1, y - 1) : 0; if (b2 && !(a1 && same(a1, b2)) && !(b1 && same(b1, b2))) L[n++] = *b2; }
    if (n > want) goto done;
    if (n < E.mrg) { Mvf t; ZERO(&t, sizeof(t)); if (temporal(x, y, w, h, 0, 0, &t.mv[0])) t.pf = 1; if (E.type == 0 && temporal(x, y, w, h, 1, 0, &t.mv[1])) t.pf |= 2; if (t.pf) L[n++] = t; }
    if (n > want) goto done;
    if (E.type == 0 && n > 1 && n < E.mrg) { static const uint8_t A[12] = { 0, 1, 0, 2, 1, 2, 0, 3, 1, 3, 2, 3 }, B[12] = { 1, 0, 2, 0, 2, 1, 3, 0, 3, 1, 3, 2 }; const int m = n; for (int k = 0; k < m * (m - 1) && n < E.mrg; k++) { const Mvf *a = &L[A[k]], *b = &L[B[k]]; if (a->pf & 1 && b->pf & 2 && (E.lpoc[0][a->ref[0]] != E.lpoc[1][b->ref[1]] || a->mv[0].v[0] != b->mv[1].v[0] || a->mv[0].v[1] != b->mv[1].v[1])) { Mvf t = *a; t.pf = 3; t.mv[1] = b->mv[1]; t.ref[1] = b->ref[1]; L[n++] = t; } } }
    { const int r = E.type == 1 ? E.n[0] : MIN(E.n[0], E.n[1]); for (int z = 0; n <= want && n < 5; z++) { Mvf t; ZERO(&t, sizeof(t)); t.pf = E.type == 1 ? 1 : 3; t.ref[0] = t.ref[1] = z < r ? z : 0; L[n++] = t; } }
done:
    *o = L[want]; if (o->pf == 3 && w0 + h0 == 12) o->pf = 1;
}
static Mv foretold(int x, int y, int w, int h, int idx, int l, int ref, int which)
{
    const int poc = E.lpoc[l][ref], lt = E.llt[l][ref], xa[2] = { x - 1, x - 1 }, ya[2] = { y + h, y + h - 1 }, xb[3] = { x + w, x + w - 1, x - 1 }, yb[3] = { y - 1, y - 1, y - 1 }; const Mvf *A[2], *B[3]; Mv a = { { 0, 0 } }, b = { { 0, 0 } }, t, L[3] = { { { 0, 0 } } }; int fa = 0, fb = 0, sc, n = 0;
#define TRY(m, out, ok) for (int k = 0; k < 2 && !ok; k++) { const int q = k ? !l : l; if ((m)->pf >> q & 1 && (m)->poc[q] == poc) { out = (m)->mv[q]; ok = 1; } }
#define TRY2(m, out, ok) for (int k = 0; k < 2 && !ok; k++) { const int q = k ? !l : l; if ((m)->pf >> q & 1 && ((m)->lt >> q & 1) == lt) { out = (m)->mv[q]; ok = 1; if (!lt && (m)->poc[q] != poc) out = scaled(out, E.cur->poc - (m)->poc[q], E.cur->poc - poc); } }
    for (int i = 0; i < 2; i++) A[i] = near(x, y, w, h, idx, xa[i], ya[i]); sc = A[0] || A[1]; for (int i = 0; i < 2; i++) if (A[i]) TRY(A[i], a, fa) for (int i = 0; i < 2; i++) if (A[i]) TRY2(A[i], a, fa)
    for (int i = 0; i < 3; i++) B[i] = near(x, y, w, h, idx, xb[i], yb[i]); for (int i = 0; i < 3; i++) if (B[i]) TRY(B[i], b, fb)
    if (!sc) { if (fb) { a = b; fa = 1; } fb = 0; for (int i = 0; i < 3; i++) if (B[i]) TRY2(B[i], b, fb) }
    if (fa) L[n++] = a; if (fb && !(fa && a.v[0] == b.v[0] && a.v[1] == b.v[1])) L[n++] = b; if (n < 2 && n <= which && temporal(x, y, w, h, l, ref, &t)) L[n++] = t; return L[which];
}
static Mv mvd(void)
{
    int g[2], h[2] = { 0, 0 }; Mv m; g[0] = bin(C_MVD0); g[1] = bin(C_MVD0); if (g[0]) h[0] = bin(C_MVD1); if (g[1]) h[1] = bin(C_MVD1);
    for (int i = 0; i < 2; i++) { int v = g[i]; if (h[i]) { int k = 1; v = 2; while (k < 16 && raw()) v += 1 << k++; v += raws(k); } if (v && raw()) v = -v; m.v[i] = v; } return m;
}
static int refidx(int n) { int i = 0; while (i < n - 1 && i < 2 && bin(C_REF + i)) i++; if (i == 2) while (i < n - 1 && raw()) i++; return i; }
static void unit(int x, int y, int w, int h, int idx, int skip, int ctd, int *merged)
{
    Mvf m; int mg = skip || bin(C_MRG); ZERO(&m, sizeof(m)); if (merged) *merged = mg;
    if (mg) { int i = 0; if (E.mrg > 1 && bin(C_MRGI)) { i = 1; while (i < E.mrg - 1 && raw()) i++; } merge(x, y, w, h, idx, i, &m); }
    else { Mv d[2] = { { { 0, 0 } } }; int f[2] = { 0, 0 }; m.pf = 1; if (E.type == 0) { if (w + h != 12 && bin(C_IDC + ctd)) m.pf = 3; else m.pf = bin(C_IDC + 4) ? 2 : 1; } for (int l = 0; l < 2; l++) if (m.pf >> l & 1) { m.ref[l] = refidx(E.n[l]); if (!(l && E.lmvz && m.pf == 3)) d[l] = mvd(); f[l] = bin(C_MVP); } for (int l = 0; l < 2; l++) if (m.pf >> l & 1) { const Mv p = foretold(x, y, w, h, idx, l, m.ref[l], f[l]); m.mv[l].v[0] = p.v[0] + d[l].v[0]; m.mv[l].v[1] = p.v[1] + d[l].v[1]; } }
    m.lt = 0; for (int l = 0; l < 2; l++) if (m.pf >> l & 1) { if (m.ref[l] >= E.n[l]) { m.ref[l] = 0; E.bad++; } m.poc[l] = E.lpoc[l][m.ref[l]]; m.lt |= E.llt[l][m.ref[l]] << l; } else { m.ref[l] = -1; m.poc[l] = 0; m.mv[l].v[0] = m.mv[l].v[1] = 0; }
    { Mvf *q = at(x, y); for (int j = 0; j < h >> 2; j++, q += E.W4) for (int i = 0; i < w >> 2; i++) q[i] = m; } inter(x, y, w, h, &m);
}

/* ---------- which edges are softened, and how much ---------- */
static int moved(const Mvf *a, const Mvf *b)
{
#define FAR(p, q) (ABS((p).v[0] - (q).v[0]) >= 4 || ABS((p).v[1] - (q).v[1]) >= 4)
    if ((a->pf == 3) != (b->pf == 3)) return 1;
    if (a->pf == 3) { const int a0 = a->poc[0], a1 = a->poc[1], b0 = b->poc[0], b1 = b->poc[1]; if (!((a0 == b0 && a1 == b1) || (a0 == b1 && a1 == b0))) return 1; if (a0 != a1) return a0 == b0 ? FAR(a->mv[0], b->mv[0]) || FAR(a->mv[1], b->mv[1]) : FAR(a->mv[0], b->mv[1]) || FAR(a->mv[1], b->mv[0]); return (FAR(a->mv[0], b->mv[0]) || FAR(a->mv[1], b->mv[1])) && (FAR(a->mv[0], b->mv[1]) || FAR(a->mv[1], b->mv[0])); }
    { const int i = a->pf == 2, j = b->pf == 2; return a->poc[i] != b->poc[j] || FAR(a->mv[i], b->mv[j]); }
}
static void edge(int x, int y, int n, int down, int tu) /* down: an edge that goes down, at its left. tu: also where numbers were sent */
{
    const int p = down ? x : y; if (p & 7 || !p || E.nodb) return;
    if (!(p & ((1 << E.log) - 1))) { const int a = ctbof(x, y), b = down ? a - 1 : a - E.wc; if (!E.across && E.ct[b].addr != E.addr) return; if (!E.p->lfat && E.tile[a] != E.tile[b]) return; }
    for (int i = 0; i < n; i += 4) { const int X = down ? x : x + i, Y = down ? y + i : y, k = (Y >> 2) * E.W4 + (X >> 2), q = down ? k - 1 : k - E.W4; uint8_t *o = (down ? E.bsv : E.bsh) + k; if (*o) continue; *o = E.mode[k] == 1 || E.mode[q] == 1 ? 2 : tu && (E.cbf[k] || E.cbf[q]) ? 1 : moved(&E.mf[k], &E.mf[q]); }
}
static void fill(uint8_t *m, int x, int y, int n, int v) { m += (y >> 2) * E.W4 + (x >> 2); for (int j = 0; j < n >> 2; j++, m += E.W4) __builtin_memset(m, v, n >> 2); }

/* ---------- coding units ---------- */
static void setqp(void) { const int bo = 6 * (E.s->bd[0] - 8); E.qpy = (E.qppred + E.qpdelta + 52 + 2 * bo) % (52 + bo) - bo; }
static void tu(int x, int y, int xb, int yb, int log, int blk, int cbl, int cbc, int cu4) /* cbc: bits 0, 1 blue, 2, 3 red */
{
    const Sps *S = E.s; const int lc = S->cf == 3 ? log : MAX(2, log - 1), n = 1 << log, two = S->cf == 2;
    if (E.intra) intra(x, y, log, 0, E.lm[cu4]);
    fill(E.cbf, x, y, n, cbl); edge(x, y, n, 1, 1); edge(x, y, n, 0, 1); E.resy = 0;
    if (cbl || cbc) {
        if (E.p->cuqp && !E.qpdone) { int v = 0; if (bin(C_QPD)) { v = 1; while (v < 5 && bin(C_QPD + 1)) v++; if (v == 5) { int k = 0; while (k < 8 && raw()) v += 1 << k++; v += raws(k); } } if (v && raw()) v = -v; E.qpdone = 1; { const int most = 26 + 3 * (S->bd[0] - 8); E.qpdelta = CLIP(-most, most, v); setqp(); } }
        if (E.cuco && cbc && !E.byp && !E.cqdone) { E.cqdone = 1; if (bin(C_CQF)) { int i = 0; while (i < E.p->cqn - 1 && bin(C_CQI)) i++; E.cqo[0] = E.p->cqb[i]; E.cqo[1] = E.p->cqr[i]; } else E.cqo[0] = E.cqo[1] = 0; }
        if (cbl) { residual(log, 0, E.lm[cu4]); if (S->cf == 3 && E.p->cross) { CPY(resl, resi, n * n * 4); E.resy = 1; } addto(x, y, log, 0); }
    }
    if (!S->cf) return;
    if (log > 2 || S->cf == 3) {
        const int X = x >> S->sx, Y = y >> S->sy, nc = 1 << lc;
        for (int c = 1; c < 3; c++) { int rs = 0; if (E.p->cross && cbl && (!E.intra || E.ichroma[cu4] == 4)) { int v = 0; while (v < 4 && bin(C_RES + 4 * (c - 1) + v)) v++; if (v) { rs = 1 << (v - 1); if (bin(C_RESS + c - 1)) rs = -rs; } }
            for (int t = 0; t < 1 + two; t++) { const int cb = cbc >> (2 * (c - 1) + t) & 1; if (E.intra) intra(X, Y + t * nc, lc, c, E.cm[cu4]); if (cb) residual(lc, c, E.cm[cu4]); if (rs && E.resy) { if (!cb) ZERO(resi, nc * nc * 4); for (int i = 0; i < nc * nc; i++) resi[i] += (rs * ((resl[i] << S->bd[1]) >> S->bd[0])) >> 3; } if (cb || (rs && E.resy)) addto(X, Y + t * nc, lc, c); } }
    } else if (blk == 3) { const int X = xb >> S->sx, Y = yb >> S->sy; for (int c = 1; c < 3; c++) for (int t = 0; t < 1 + two; t++) { const int cb = cbc >> (2 * (c - 1) + t) & 1; if (E.intra) intra(X, Y + t * 4, 2, c, E.cm[0]); if (cb) { residual(2, c, E.cm[0]); addto(X, Y + t * 4, 2, c); } } }
}
static void tree(int x, int y, int xb, int yb, int log, int d, int blk, int cbc, int most, int cu4)
{
    const Sps *S = E.s; const int nn = E.intra && E.part == 3; int sp, c2 = 0;
    if (log <= S->maxtb && log > S->mintb && d < most && !(nn && !d)) sp = bin(C_TSPL + 5 - log); else sp = log > S->maxtb || (nn && !d) || (!S->dinter && !E.intra && E.part && !d);
    if ((log > 2 && S->cf) || S->cf == 3) for (int c = 0; c < 2; c++) { if (cbc >> (2 * c) & 3) { c2 |= bin(C_CBFC + d) << (2 * c); if (S->cf == 2 && (!sp || log == 3)) c2 |= bin(C_CBFC + d) << (2 * c + 1); } } else if (log == 2 && S->cf) c2 = cbc;
    if (sp) { const int h = 1 << (log - 1); for (int i = 0; i < 4; i++) tree(x + (i & 1) * h, y + (i >> 1) * h, x, y, log - 1, d + 1, i, c2, most, nn && !d ? i : cu4); }
    else { const int l = E.intra || d || c2 ? bin(C_CBFL + !d) : 1; tu(x, y, xb, yb, log, blk, l, c2, cu4); }
}
static void qpstart(int x, int y) /* the strength of a group of units is told from its neighbours */
{
    const int xq = x & -(1 << (E.log - E.p->qpdepth)), yq = y & -(1 << (E.log - E.p->qpdepth)), c = ctbof(x, y); int a, b, prev = E.firstqg ? E.qps : E.qplast;
    a = there(x, y, xq - 1, yq) && ctbof(xq - 1, yq) == c ? E.qp[(yq >> 2) * E.W4 + ((xq - 1) >> 2)] : prev; b = there(x, y, xq, yq - 1) && ctbof(xq, yq - 1) == c ? E.qp[((yq - 1) >> 2) * E.W4 + (xq >> 2)] : prev; E.qppred = (a + b + 1) >> 1;
}
static void cu(int x, int y, int log, int ctd)
{
    const Sps *S = E.s; const int n = 1 << log, k = (y >> 2) * E.W4 + (x >> 2); int skip = 0, pcm = 0, coded = 1; E.x0 = x; E.y0 = y; E.clog = log; E.part = 0; E.intra = 1; setqp();
    E.byp = E.p->tqb && bin(C_BYP);
    if (E.type != 2) { int c = 0; if (there(x, y, x - 1, y)) c += E.skip[k - 1]; if (there(x, y, x, y - 1)) c += E.skip[k - E.W4]; skip = bin(C_SKIP + c); } fill(E.skip, x, y, n, skip); fill(E.depth, x, y, n, ctd);
    if (skip) { E.intra = 0; fill(E.mode, x, y, n, 2); fill(E.ipm, x, y, n, 1); unit(x, y, n, n, 0, 1, ctd, 0); coded = 0; }
    else {
        int mg = 0; if (E.type != 2) E.intra = bin(C_PRED);
        if (!E.intra || log == S->mincb) { if (E.intra) E.part = bin(C_PART) ? 0 : 3; else if (!bin(C_PART)) { if (log == S->mincb) { if (bin(C_PART + 1)) E.part = 1; else if (log == 3) E.part = 2; else E.part = bin(C_PART + 2) ? 2 : 3; } else { const int h = bin(C_PART + 1); if (!S->amp || bin(C_PART + 3)) E.part = h ? 1 : 2; else E.part = (h ? 4 : 6) + raw(); } } } /* 1 2N×N, 2 N×2N, 3 N×N, 4 2N×nU, 5 2N×nD, 6 nL×2N, 7 nR×2N */
        fill(E.mode, x, y, n, E.intra ? 1 : 2);
        if (E.intra) {
            { Mvf *m = at(x, y); for (int j = 0; j < n >> 2; j++, m += E.W4) for (int i = 0; i < n >> 2; i++) m[i].pf = 0; }
            if (!E.part && S->pcm && log >= S->pcmmin && log <= S->pcmmax) pcm = stop();
            if (pcm) { Rb b; aligned(); b.s = E.bp; b.n = E.bp < E.be ? E.be - E.bp : 0; b.at = 0; for (int c = 0; c < (S->cf ? 3 : 1); c++) { const int X = c ? x >> S->sx : x, Y = c ? y >> S->sy : y, w = c ? n >> S->sx : n, h = c ? n >> S->sy : n, pb = S->pcmb[c > 0], sh = S->bd[c > 0] - pb; for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) E.cur->d[c][(size_t)(Y + j) * E.st[c] + X + i] = u(&b, pb) << sh; } E.bp += (b.at + 7) >> 3; begin(); fill(E.ipm, x, y, n, 1); coded = 0; }
            else {
                const int parts = E.part ? 4 : 1, pn = E.part ? n >> 1 : n; int prev[4], mi[4]; for (int i = 0; i < parts; i++) prev[i] = bin(C_IPM); for (int i = 0; i < parts; i++) if (prev[i]) { mi[i] = raw(); if (mi[i]) mi[i] += raw(); } else mi[i] = raws(5);
                for (int i = 0; i < parts; i++) { const int X = x + (i & 1) * pn, Y = y + (i >> 1) * pn, q = (Y >> 2) * E.W4 + (X >> 2); int a = there(X, Y, X - 1, Y) ? E.mode[q - 1] == 1 ? E.ipm[q - 1] : 1 : 1, b = there(X, Y, X, Y - 1) && Y & ((1 << E.log) - 1) ? E.mode[q - E.W4] == 1 ? E.ipm[q - E.W4] : 1 : 1, c[3], m;
                    if (a == b) { if (a < 2) { c[0] = 0; c[1] = 1; c[2] = 26; } else { c[0] = a; c[1] = 2 + ((a + 29) & 31); c[2] = 2 + ((a - 2 + 1) & 31); } } else { c[0] = a; c[1] = b; c[2] = a && b ? 0 : a != 1 && b != 1 ? 1 : 26; }
                    if (prev[i]) m = c[mi[i]]; else { int t; if (c[0] > c[1]) { t = c[0]; c[0] = c[1]; c[1] = t; } if (c[0] > c[2]) { t = c[0]; c[0] = c[2]; c[2] = t; } if (c[1] > c[2]) { t = c[1]; c[1] = c[2]; c[2] = t; } m = mi[i]; for (t = 0; t < 3; t++) if (m >= c[t]) m++; }
                    E.lm[i] = m; fill(E.ipm, X, Y, pn, m); } for (int i = parts; i < 4; i++) E.lm[i] = E.lm[0];
                if (S->cf) { const int cp = S->cf == 3 ? parts : 1; for (int i = 0; i < cp; i++) { static const uint8_t T[4] = { 0, 26, 10, 1 }; const int v = bin(C_ICH) ? raws(2) : 4; int m = v == 4 ? E.lm[i] : T[v] == E.lm[i] ? 34 : T[v]; if (S->cf == 2) m = M422[m]; E.ichroma[i] = v; E.cm[i] = m; } for (int i = cp; i < 4; i++) { E.cm[i] = E.cm[0]; E.ichroma[i] = E.ichroma[0]; } }
            }
        } else { const int h = n >> 1, q = n >> 2; fill(E.ipm, x, y, n, 1);
            switch (E.part) { case 0: unit(x, y, n, n, 0, 0, ctd, &mg); break; case 1: unit(x, y, n, h, 0, 0, ctd, 0); unit(x, y + h, n, h, 1, 0, ctd, 0); break; case 2: unit(x, y, h, n, 0, 0, ctd, 0); unit(x + h, y, h, n, 1, 0, ctd, 0); break; case 4: unit(x, y, n, q, 0, 0, ctd, 0); unit(x, y + q, n, n - q, 1, 0, ctd, 0); break; case 5: unit(x, y, n, n - q, 0, 0, ctd, 0); unit(x, y + n - q, n, q, 1, 0, ctd, 0); break; case 6: unit(x, y, q, n, 0, 0, ctd, 0); unit(x + q, y, n - q, n, 1, 0, ctd, 0); break; case 7: unit(x, y, n - q, n, 0, 0, ctd, 0); unit(x + n - q, y, q, n, 1, 0, ctd, 0); break; default: for (int i = 0; i < 4; i++) unit(x + (i & 1) * h, y + (i >> 1) * h, h, h, i, 0, ctd, 0); }
            if (!(!E.part && mg)) coded = bin(C_ROOT); }
    }
    { const int nf = E.byp || (pcm && S->pcmlf); if (nf) E.anynofilt = 1; fill(E.nofilt, x, y, n, nf); }
    if (coded) tree(x, y, x, y, log, 0, 0, 15, E.intra ? S->dintra + (E.part == 3) : S->dinter, 0); else { fill(E.cbf, x, y, n, 0); edge(x, y, n, 1, 1); edge(x, y, n, 0, 1); }
    if (!E.intra && E.part) { const int h = n >> 1, q = n >> 2, p = E.part; if (p == 2 || p == 3) edge(x + h, y, n, 1, 0); if (p == 1 || p == 3) edge(x, y + h, n, 0, 0); if (p == 4) edge(x, y + q, n, 0, 0); if (p == 5) edge(x, y + n - q, n, 0, 0); if (p == 6) edge(x + q, y, n, 1, 0); if (p == 7) edge(x + n - q, y, n, 1, 0); }
    fill((uint8_t *)E.qp, x, y, n, (uint8_t)E.qpy); E.qplast = E.qpy; E.firstqg = 0;
}
static void quad(int x, int y, int log, int d)
{
    const Sps *S = E.s; const int n = 1 << log, k = (y >> 2) * E.W4 + (x >> 2); int sp; if (x + n <= S->w && y + n <= S->h && log > S->mincb) { int c = 0; if (there(x, y, x - 1, y)) c += E.depth[k - 1] > d; if (there(x, y, x, y - 1)) c += E.depth[k - E.W4] > d; sp = bin(C_SPLIT + c); } else sp = log > S->mincb;
    if (log >= E.log - E.p->qpdepth) { E.qpdone = 0; E.qpdelta = 0; qpstart(x, y); } if (E.cuco && log >= E.log - E.p->cqd) E.cqdone = 0;
    if (sp) { const int h = n >> 1; for (int i = 0; i < 4; i++) { const int X = x + (i & 1) * h, Y = y + (i >> 1) * h; if (X < S->w && Y < S->h) quad(X, Y, log - 1, d + 1); } } else cu(x, y, log, d);
}
static void sao(int rx, int ry)
{
    Sao *o = &E.sao[ry * E.wc + rx]; const int a = ry * E.wc + rx; ZERO(o, sizeof(*o)); if (!E.slu && !E.slc) return; E.anysao = 1;
    if (rx && E.ct[a - 1].addr == E.addr && E.tile[a - 1] == E.tile[a] && bin(C_SAOM)) { *o = o[-1]; return; } if (ry && E.ct[a - E.wc].addr == E.addr && E.tile[a - E.wc] == E.tile[a] && bin(C_SAOM)) { *o = E.sao[a - E.wc]; return; }
    for (int c = 0; c < (E.s->cf ? 3 : 1); c++) { int v[4]; const int bd = E.s->bd[c > 0], m = (1 << (MIN(bd, 10) - 5)) - 1, sc = c ? E.p->saoc : E.p->saol; if (!(c ? E.slc : E.slu)) continue; if (c == 2) { o->type[2] = o->type[1]; o->cls[2] = o->cls[1]; } else o->type[c] = bin(C_SAOT) ? raw() ? 2 : 1 : 0; if (!o->type[c]) continue;
        for (int i = 0; i < 4; i++) { v[i] = 0; while (v[i] < m && raw()) v[i]++; } if (o->type[c] == 1) { for (int i = 0; i < 4; i++) if (v[i] && raw()) v[i] = -v[i]; o->band[c] = raws(5); } else { v[2] = -v[2]; v[3] = -v[3]; if (c < 2) o->cls[c] = raws(2); } for (int i = 0; i < 4; i++) o->off[c][i] = v[i] * (1 << sc); }
}

/* ---------- the two filters, over the whole picture ---------- */
static void soften(int down)
{
    const Sps *S = E.s; const uint8_t *bs = down ? E.bsv : E.bsh; const int st = E.st[0], a = down ? 1 : st, b = down ? st : 1, bd = S->bd[0], top = (1 << bd) - 1;
    for (int y = 0; y < E.H4; y += down ? 1 : 2) for (int x = 0; x < E.W4; x += down ? 2 : 1) {
        const int k = y * E.W4 + x, s = bs[k], kp = down ? k - 1 : k - E.W4; if (!s) continue; const Ctb *C = &E.ct[ctbof(x << 2, y << 2)]; const int q = (E.qp[k] + E.qp[kp] + 1) >> 1, be = BETA[CLIP(0, 51, q + C->beta)] << (bd - 8), tc = TC[CLIP(0, 53, q + 2 * (s - 1) + C->tc)] << (bd - 8); px *p = E.cur->d[0] + (size_t)(y << 2) * st + (x << 2);
#define P_(i, l) p[-(i + 1) * a + (l) * b]
#define Q_(i, l) p[(i) * a + (l) * b]
        const int dp0 = ABS(P_(2, 0) - 2 * P_(1, 0) + P_(0, 0)), dp3 = ABS(P_(2, 3) - 2 * P_(1, 3) + P_(0, 3)), dq0 = ABS(Q_(2, 0) - 2 * Q_(1, 0) + Q_(0, 0)), dq3 = ABS(Q_(2, 3) - 2 * Q_(1, 3) + Q_(0, 3)), d0 = dp0 + dq0, d3 = dp3 + dq3; if (d0 + d3 >= be) continue;
        const int np = E.anynofilt && E.nofilt[kp], nq = E.anynofilt && E.nofilt[k];
#define STRONG(l, dd) (2 * (dd) < be >> 2 && ABS(P_(3, l) - P_(0, l)) + ABS(Q_(0, l) - Q_(3, l)) < be >> 3 && ABS(P_(0, l) - Q_(0, l)) < (5 * tc + 1) >> 1)
        if (STRONG(0, d0) && STRONG(3, d3)) for (int l = 0; l < 4; l++) { const int p0 = P_(0, l), p1 = P_(1, l), p2 = P_(2, l), p3 = P_(3, l), q0 = Q_(0, l), q1 = Q_(1, l), q2 = Q_(2, l), q3 = Q_(3, l), t2 = 2 * tc;
#define HOLD(o, v) CLIP((o) - t2, (o) + t2, v)
            if (!np) { int v = (p2 + 2 * p1 + 2 * p0 + 2 * q0 + q1 + 4) >> 3; P_(0, l) = HOLD(p0, v); v = (p2 + p1 + p0 + q0 + 2) >> 2; P_(1, l) = HOLD(p1, v); v = (2 * p3 + 3 * p2 + p1 + p0 + q0 + 4) >> 3; P_(2, l) = HOLD(p2, v); }
            if (!nq) { int v = (p1 + 2 * p0 + 2 * q0 + 2 * q1 + q2 + 4) >> 3; Q_(0, l) = HOLD(q0, v); v = (p0 + q0 + q1 + q2 + 2) >> 2; Q_(1, l) = HOLD(q1, v); v = (p0 + q0 + q1 + 3 * q2 + 2 * q3 + 4) >> 3; Q_(2, l) = HOLD(q2, v); } }
        else { const int side = (be + (be >> 1)) >> 3, ep = dp0 + dp3 < side, eq = dq0 + dq3 < side; for (int l = 0; l < 4; l++) { const int p0 = P_(0, l), p1 = P_(1, l), p2 = P_(2, l), q0 = Q_(0, l), q1 = Q_(1, l), q2 = Q_(2, l); int d = (9 * (q0 - p0) - 3 * (q1 - p1) + 8) >> 4; if (ABS(d) >= tc * 10) continue; d = CLIP(-tc, tc, d);
            if (!np) { P_(0, l) = CLIP(0, top, p0 + d); if (ep) { int e = (((p2 + p0 + 1) >> 1) - p1 + d) >> 1; e = CLIP(-(tc >> 1), tc >> 1, e); P_(1, l) = CLIP(0, top, p1 + e); } } if (!nq) { Q_(0, l) = CLIP(0, top, q0 - d); if (eq) { int e = (((q2 + q0 + 1) >> 1) - q1 - d) >> 1; e = CLIP(-(tc >> 1), tc >> 1, e); Q_(1, l) = CLIP(0, top, q1 + e); } } } }
    }
    if (S->cf) for (int c = 1; c < 3; c++) { /* colour: only beside blocks predicted from the picture itself, every 8 points of its own */
        const int sc = E.st[c], a2 = down ? 1 : sc, b2 = down ? sc : 1, bc = S->bd[1], tp = (1 << bc) - 1, step = 2 << (down ? S->sx : S->sy), len = 4 >> (down ? S->sy : S->sx);
        for (int y = 0; y < E.H4; y += down ? 1 : step) for (int x = 0; x < E.W4; x += down ? step : 1) { const int k = y * E.W4 + x, kp = down ? k - 1 : k - E.W4; if (bs[k] != 2) continue; const Ctb *C = &E.ct[ctbof(x << 2, y << 2)]; int q = ((E.qp[k] + E.qp[kp] + 1) >> 1) + (c == 1 ? E.p->cbo : E.p->cro), tc; if (S->cf == 1) q = q < 30 ? q : q >= 44 ? q - 6 : QC[q - 30]; else q = MIN(q, 51); tc = TC[CLIP(0, 53, q + 2 + C->tc)] << (bc - 8); if (!tc) continue;
            px *p = E.cur->d[c] + (size_t)((y << 2) >> S->sy) * sc + ((x << 2) >> S->sx); const int np = E.anynofilt && E.nofilt[kp], nq = E.anynofilt && E.nofilt[k]; for (int l = 0; l < len; l++, p += b2) { const int p0 = p[-a2], q0 = p[0]; int d = ((((q0 - p0) * 4) + p[-2 * a2] - p[a2] + 4) >> 3); d = CLIP(-tc, tc, d); if (!np) p[-a2] = CLIP(0, tp, p0 + d); if (!nq) p[0] = CLIP(0, tp, q0 - d); } } }
}
static void offsets(void)
{
    const Sps *S = E.s; static const int8_t DX[4] = { 1, 0, 1, -1 }, DY[4] = { 0, 1, 1, 1 };
    for (int c = 0; c < (S->cf ? 3 : 1); c++) {
        const int sx = c ? S->sx : 0, sy = c ? S->sy : 0, W = S->w >> sx, H = S->h >> sy, st = E.st[c], bd = S->bd[c > 0], top = (1 << bd) - 1, bw = (1 << E.log) >> sx, bh = (1 << E.log) >> sy; int any = 0; for (int i = 0; i < E.nc && !any; i++) any = E.sao[i].type[c]; if (!any) continue; CPY(E.tmp[c], E.cur->d[c], (size_t)st * H * 2);
        for (int ry = 0; ry < E.hc; ry++) for (int rx = 0; rx < E.wc; rx++) {
            const int a = ry * E.wc + rx; const Sao *o = &E.sao[a]; const int X = rx * bw, Y = ry * bh, w = MIN(bw, W - X), h = MIN(bh, H - Y); const px *s = E.tmp[c] + (size_t)Y * st + X; px *d = E.cur->d[c] + (size_t)Y * st + X; if (!o->type[c]) continue;
            if (o->type[c] == 1) { int T[32]; const int sh = bd - 5; ZERO(T, sizeof(T)); for (int i = 0; i < 4; i++) T[(o->band[c] + i) & 31] = o->off[c][i]; for (int y = 0; y < h; y++, s += st, d += st) for (int x = 0; x < w; x++) { const int v = s[x] + T[s[x] >> sh]; d[x] = CLIP(0, top, v); } }
            else { const int dx = DX[o->cls[c]], dy = DY[o->cls[c]], T[5] = { o->off[c][0], o->off[c][1], 0, o->off[c][2], o->off[c][3] }; const ptrdiff_t q = (ptrdiff_t)dy * st + dx; uint8_t ok[9]; /* which blocks around may be looked at */
                for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { const int nx = rx + i, ny = ry + j, b = ny * E.wc + nx; int g = nx >= 0 && ny >= 0 && nx < E.wc && ny < E.hc; if (g && b != a) { if (E.ct[b].addr != E.ct[a].addr && !(E.r2t[b] < E.r2t[a] ? E.ct[a].across : E.ct[b].across)) g = 0; if (!E.p->lfat && E.tile[a] != E.tile[b]) g = 0; } ok[(j + 1) * 3 + i + 1] = g; }
                for (int y = 0; y < h; y++, s += st, d += st) {
                    int x0 = 0, x1 = w; if (dx) { /* the first and the last point by themselves */ for (int e = 0; e < 2; e++) { const int x = e ? w - 1 : 0; int g = 1; for (int n = -1; n < 2; n += 2) { const int px_ = X + x + n * dx, py = Y + y + n * dy; if (px_ < 0 || py < 0 || px_ >= W || py >= H) { g = 0; continue; } { const int i = x + n * dx < 0 ? 0 : x + n * dx >= w ? 2 : 1, j = y + n * dy < 0 ? 0 : y + n * dy >= h ? 2 : 1; if (!ok[j * 3 + i]) g = 0; } } if (g) { const int z = s[x], v = z + T[2 + (z > s[x - q]) - (z < s[x - q]) + (z > s[x + q]) - (z < s[x + q])]; (void)v; { const int i2 = 2 - ((z < s[x - q]) - (z > s[x - q])) - ((z < s[x + q]) - (z > s[x + q])); const int v2 = z + T[i2]; d[x] = CLIP(0, top, v2); } } if (w == 1) break; } x0 = 1; x1 = w - 1; }
                    if (dy && ((!y && !ok[1]) || (y == h - 1 && (!ok[7] || Y + h >= H)))) continue;
                    for (int x = x0; x < x1; x++) { const int z = s[x], m = s[x - q], n = s[x + q], v = z + T[2 + (z > m) - (z < m) + (z > n) - (z < n)]; d[x] = CLIP(0, top, v); } } }
            if (E.anynofilt) { const int ux = 4 >> sx, uy = 4 >> sy; for (int y = 0; y < h; y += uy) for (int x = 0; x < w; x += ux) if (E.nofilt[(((Y + y) << sy) >> 2) * E.W4 + (((X + x) << sx) >> 2)]) for (int j = 0; j < uy; j++) for (int i = 0; i < ux; i++) E.cur->d[c][(size_t)(Y + y + j) * st + X + x + i] = E.tmp[c][(size_t)(Y + y + j) * st + X + x + i]; }
        }
    }
}
static void finish(void)
{
    int w16; if (!E.cur) return; w16 = (E.s->w + 15) >> 4; soften(1); soften(0); if (E.anysao) offsets(); for (int y = 0; y < E.H4; y += 4) for (int x = 0; x < E.W4; x += 4) { const int k = y * E.W4 + x; Mvf *o = &E.cur->col[(y >> 2) * w16 + (x >> 2)]; *o = E.mf[k]; if (E.mode[k] != 2) o->pf = 0; }
    for (int i = 0; i < E.nc; i++) if (E.ct[i].addr < 0) { E.bad++; break; } E.cur->bad = E.bad; E.cur = 0;
}

/* ---------- slices ---------- */
static int small(Rb *b) { const int v = se(b); return CLIP(-65536, 65535, v); }
static void weights(Rb *b)
{
    const Sps *S = E.s; E.wt.dl = ue(b); E.wt.dc = E.wt.dl; if (S->cf) E.wt.dc += se(b); if (E.wt.dl > 7 || E.wt.dc > 7 || E.wt.dc < 0) { E.bad++; E.wt.dl = E.wt.dc = 0; }
    for (int l = 0; l < (E.type == 0 ? 2 : 1); l++) { uint8_t y[16], c[16] = { 0 }; for (int i = 0; i < E.n[l]; i++) y[i] = u(b, 1); if (S->cf) for (int i = 0; i < E.n[l]; i++) c[i] = u(b, 1);
        for (int i = 0; i < E.n[l]; i++) { E.wt.w[l][i][0] = 1 << E.wt.dl; E.wt.o[l][i][0] = 0; if (y[i]) { E.wt.w[l][i][0] += small(b); E.wt.o[l][i][0] = small(b) * (1 << (S->hiprec ? 0 : S->bd[0] - 8)); } for (int k = 1; k < 3; k++) { E.wt.w[l][i][k] = 1 << E.wt.dc; E.wt.o[l][i][k] = 0; if (c[i]) { const int half = S->hiprec ? 1 << (S->bd[1] - 1) : 128; int o; E.wt.w[l][i][k] += small(b); o = small(b); o = half + o - ((half * E.wt.w[l][i][k]) >> E.wt.dc); E.wt.o[l][i][k] = CLIP(-half, half - 1, o) * (1 << (S->hiprec ? 0 : S->bd[1] - 8)); } } } }
}
static Shot *find(int poc, int mask) { for (int i = 0; i < E.nshot; i++) if (&E.shot[i] != E.cur && E.shot[i].ref && (E.shot[i].poc & mask) == (poc & mask)) return &E.shot[i]; return 0; }
static Shot *lost(int poc) { Shot *q = fresh_shot(), *n = 0; for (int i = 0; i < E.nshot; i++) { Shot *t = &E.shot[i]; if (t != q && t != E.cur && t->ref && (!n || ABS(t->poc - poc) < ABS(n->poc - poc))) n = t; } if (n) for (int c = 0; c < (E.s->cf ? 3 : 1); c++) CPY(q->d[c], n->d[c], (size_t)E.st[c] * (c ? E.s->h >> E.s->sy : E.s->h) * 2); else grey(q); ZERO(q->col, (size_t)((E.s->w + 15) >> 4) * ((E.s->h + 15) >> 4) * sizeof(Mvf)); q->poc = poc; q->ref = 1; E.bad++; return q; }
static int slice(Rb *b, int nal, int tid, int id)
{
    const int firstin = u(b, 1), irap = nal >= 16 && nal <= 23; int pid, segaddr = 0, outp = 1; const Pps *P; const Sps *S; static Shot *set[3][16]; static int ns[3]; if (irap) u(b, 1); pid = ue(b); if (pid < 0 || pid > 63 || !E.pps[pid].ok) return -1; P = &E.pps[pid]; if (!E.sps[P->sps].ok) return -1; S = &E.sps[P->sps];
    if (firstin) { finish(); if (start(S, P) < 0) return -2; } else if (!E.cur || S != E.s) return -1; else if (P != E.p && start(S, P) < 0) return -2;
    E.dep = 0; if (!firstin) { if (P->dep) E.dep = u(b, 1); segaddr = u(b, lg(E.nc)); if (segaddr >= E.nc) return -1; }
    if (!E.dep) {
        Rps R; int lsb = 0, lts[33], ltu[33], ltm[33], nl = 0, total = 0; ZERO(&R, sizeof(R)); u(b, P->extra); E.type = ue(b); if (E.type > 2) return -1; if (P->outp) outp = u(b, 1); E.addr = segaddr;
        if (nal != 19 && nal != 20) { lsb = u(b, S->pocb); if (!u(b, 1)) { if (rps(b, &R, S->rps, S->nrps, S->nrps) < 0) return -1; } else { const int i = S->nrps > 1 ? (int)u(b, lg(S->nrps)) : 0; if (i >= S->nrps) return -1; R = S->rps[i]; }
            if (S->ltp) { int a = S->nlt ? ue(b) : 0, c = ue(b), cyc = 0; if (a < 0 || c < 0 || a + c > 16) return -1; nl = a + c; for (int i = 0; i < nl; i++) { if (i < a) { const int k = S->nlt > 1 ? (int)u(b, lg(S->nlt)) : 0; lts[i] = S->ltpoc[k]; ltu[i] = S->ltuse[k]; } else { lts[i] = u(b, S->pocb); ltu[i] = u(b, 1); } ltm[i] = u(b, 1); if (i == 0 || i == a) cyc = 0; if (ltm[i]) cyc += ue(b); if (ltm[i]) lts[i] -= cyc * (1 << S->pocb); } } }
        E.tmvp = nal != 19 && nal != 20 && S->tmvp ? u(b, 1) : 0;
        if (firstin) { /* a new picture: what it is called, and which of the others stay */
            const int big = 1 << S->pocb; int poc, msb; const int norasl = irap && (nal != 21 || !E.started || E.skipra == 2); if (irap) E.skipra = norasl && nal >= 16 && nal <= 21 ? 1 : 0; if (!E.started && !irap) return -3; if (E.skipra && (nal == 8 || nal == 9)) return -3; E.started = 1;
            if (norasl) msb = 0; else { const int pl = E.prevpoc & (big - 1), pm = E.prevpoc - pl; msb = lsb < pl && pl - lsb >= big / 2 ? pm + big : lsb > pl && lsb - pl > big / 2 ? pm - big : pm; } poc = msb + lsb; if (!tid && !(nal >= 6 && nal <= 9) && !(nal < 16 && !(nal & 1))) E.prevpoc = poc;
            if (norasl) for (int i = 0; i < E.nshot; i++) { E.shot[i].ref = 0; if (E.shot[i].out) E.shot[i].out = 2; } /* (2: of a sequence before, shown first) */
            ns[0] = ns[1] = ns[2] = 0; { uint8_t stay[18] = { 0 }; Shot *q; int pocs[16], use[16], n = 0, lt[16]; for (int i = 0; i < nl; i++) { pocs[n] = ltm[i] ? poc - lsb + lts[i] : lts[i]; lt[n] = ltm[i] ? 2 : 1; use[n++] = ltu[i]; }
                Shot *L[16]; for (int i = 0; i < n; i++) { q = find(pocs[i], lt[i] == 2 ? -1 : big - 1); L[i] = q; if (q) stay[q - E.shot] = 1; } for (int i = 0; i < R.neg + R.pos; i++) { q = find(poc + R.d[i], -1); if (q) stay[q - E.shot] = 1; }
                for (int i = 0; i < E.nshot; i++) if (!stay[i]) E.shot[i].ref = 0;
                E.cur = 0; E.bad = 0; for (int i = 0; i < R.neg + R.pos; i++) if (R.use[i]) { q = find(poc + R.d[i], -1); if (!q) q = lost(poc + R.d[i]); q->lt = 0; if (ns[i >= R.neg] < 16) set[i >= R.neg][ns[i >= R.neg]++] = q; } for (int i = 0; i < n; i++) if (use[i]) { q = L[i]; if (!q) q = lost(pocs[i]); q->lt = 1; if (ns[2] < 16) set[2][ns[2]++] = q; } }
            E.cur = fresh_shot(); E.cur->poc = poc; E.cur->ref = 1; E.cur->id = id; E.cur->out = outp && !(E.skipra && (nal == 8 || nal == 9)); E.anysao = E.anynofilt = 0; for (int i = 0; i < E.nc; i++) E.ct[i].addr = -1; ZERO(E.sao, E.nc * sizeof(Sao)); { const size_t m = (size_t)E.W4 * E.H4; ZERO(E.bsv, m); ZERO(E.bsh, m); ZERO(E.nofilt, m); ZERO(E.mode, m); }
        }
        total = ns[0] + ns[1] + ns[2]; E.slu = E.slc = 0; if (S->sao) { E.slu = u(b, 1); if (S->cf) E.slc = u(b, 1); } E.n[0] = E.n[1] = 0; E.lmvz = E.cinit = 0; E.colist = E.colref = 0; E.back = 1;
        if (E.type != 2) {
            int mod[2] = { 0, 0 }, ent[2][16]; E.n[0] = P->nref[0]; E.n[1] = E.type == 0 ? P->nref[1] : 0; if (u(b, 1)) { E.n[0] = ue(b) + 1; if (E.type == 0) E.n[1] = ue(b) + 1; } if (E.n[0] > 16 || E.n[1] > 16 || E.n[0] < 1) return -1; if (!total) return -1;
            if (P->lmod && total > 1) for (int l = 0; l < (E.type == 0 ? 2 : 1); l++) if ((mod[l] = u(b, 1))) for (int i = 0; i < E.n[l]; i++) { ent[l][i] = u(b, lg(total)); if (ent[l][i] >= total) return -1; }
            if (E.type == 0) E.lmvz = u(b, 1); if (P->cinit) E.cinit = u(b, 1); if (E.tmvp) { if (E.type == 0) E.colist = !u(b, 1); if (E.n[E.colist] > 1) E.colref = ue(b); if (E.colref >= E.n[E.colist] || E.colref < 0) return -1; }
            for (int l = 0; l < (E.type == 0 ? 2 : 1); l++) { Shot *T[48]; int k = 0; for (int i = 0; i < ns[l]; i++) T[k++] = set[l][i]; for (int i = 0; i < ns[!l]; i++) T[k++] = set[!l][i]; for (int i = 0; i < ns[2]; i++) T[k++] = set[2][i]; for (int i = 0; i < E.n[l]; i++) { Shot *q = T[mod[l] ? ent[l][i] : i % total]; E.list[l][i] = q; E.lpoc[l][i] = q->poc; E.llt[l][i] = q->lt; if (q->poc > E.cur->poc) E.back = 0; } }
            if (E.type == 1 ? P->wp : P->wb) weights(b); E.mrg = 5 - (int)ue(b); if (E.mrg < 1 || E.mrg > 5) return -1;
        }
        E.qps = P->qp + se(b); E.qps = CLIP(-6 * (S->bd[0] - 8), 51, E.qps); E.cbo = E.cro = 0; if (P->sco) { E.cbo = se(b); E.cro = se(b); } E.cuco = P->cql ? u(b, 1) : 0; E.nodb = P->dbd; E.beta = P->beta; E.tcoff = P->tcoff; if (P->dbo && u(b, 1)) { E.nodb = u(b, 1); if (!E.nodb) { E.beta = se(b) * 2; E.tcoff = se(b) * 2; } } E.across = P->lfas; if (P->lfas && (E.slu || E.slc || !E.nodb)) E.across = u(b, 1);
    }
    if (P->tiles || P->wpp) { const int n = ue(b); if (n > 0) { const int l = ue(b) + 1; if (n > 20000 || l > 32) return -1; for (int i = 0; i < n; i++) u(b, l); } } if (P->hext) { const int n = ue(b); if (n > 256) return -1; for (int i = 0; i < n; i++) u(b, 8); } u(b, 1); b->at = (b->at + 7) & ~(size_t)7; if (b->at >> 3 >= b->n) return -1;
    E.bp = b->s + (b->at >> 3); E.be = b->s + b->n; begin(); E.firstqg = 1; E.cqo[0] = E.cqo[1] = 0; if (E.dep) E.c = E.depc; else fresh(); E.qpdelta = 0;
    for (int ts = E.r2t[segaddr], first = 1; ts < E.nc; ts++, first = 0) {
        const int a = E.t2r[ts], rx = a % E.wc, ry = a / E.wc, newtile = !ts || E.tile[a] != E.tile[E.t2r[ts - 1]], rowstart = P->wpp && (!rx || E.tile[a] != E.tile[a - 1]); Ctb *C = &E.ct[a];
        if (!first && ((newtile && P->tiles) || rowstart)) { stop(); aligned(); begin(); }
        C->addr = E.addr; if (newtile) { if (!first || E.dep) fresh(); E.firstqg = 1; } else if (rowstart) { const int up = a - E.wc, ur = up + 1; E.firstqg = 1; if (ry && rx + 1 < E.wc && E.tile[ur] == E.tile[a] && E.ct[ur].addr == E.addr) E.c = E.wppc; else if (ry && !(rx + 1 < E.wc && E.tile[ur] == E.tile[a]) && 0) E.c = E.wppc; else fresh(); }
        C->beta = E.beta; C->tc = E.tcoff; C->nodb = E.nodb; C->across = E.across; sao(rx, ry); quad(rx << E.log, ry << E.log, E.log, 0);
        if (P->wpp && (rx == 1 || (rx > 1 && E.tile[a] != E.tile[a - 2])) && (rx < 1 || E.tile[a] == E.tile[a - 1])) E.wppc = E.c;
        if (stop()) break; if (E.bp > E.be + 16) { E.bad++; break; }
    }
    E.depc = E.c; return 0;
}

/* ---------- one packet of the file ---------- */
static uint8_t *plain8; static size_t plainn;
static int piece(const uint8_t *s, size_t n, int id) /* one unit: its name, then what it holds without the 3s that were put in */
{
    const int nal = s[0] >> 1 & 63, layer = (s[0] & 1) << 5 | s[1] >> 3, tid = (s[1] & 7) - 1; Rb b; size_t k = 0; if (n < 3 || layer || (nal > 9 && nal < 16) || (nal > 21 && nal < 33) || nal > 37 || nal == 35) return 0; if (n + 64 > plainn) { plainn = n + n / 2 + 65536; plain8 = E.room(plainn); }
    if (nal >= 36) { if (E.cur) finish(); E.skipra = 2; return 0; }
    for (size_t i = 2; i < n; i++) { if (i + 2 < n && !s[i] && !s[i + 1] && s[i + 2] == 3) { plain8[k++] = 0; plain8[k++] = 0; i += 2; } else plain8[k++] = s[i]; } ZERO(plain8 + k, 32); b.s = plain8; b.n = k; b.at = 0;
    if (nal == 33) { sps(&b); return 0; } if (nal == 34) { pps(&b); return 0; } return slice(&b, nal, tid, id);
}
static int pieces(const uint8_t *s, size_t n, int id, int len)
{
    int r = 0; if (len) for (size_t p = 0; p + len <= n;) { size_t k = 0; for (int i = 0; i < len; i++) k = k << 8 | s[p + i]; p += len; if (k > n - p) { E.bad++; k = n - p; } if (k > 2) { const int q = piece(s + p, k, id); if (q < 0 && (!r || q == -2)) r = q; } p += k; }
    else { size_t p = 0, e; for (;;) { while (p + 3 <= n && (s[p] || s[p + 1] || s[p + 2] != 1)) p++; if (p + 3 > n) break; p += 3; for (e = p; e + 3 <= n && (s[e] || s[e + 1] || s[e + 2] > 1); e++) {} if (e + 3 > n) e = n; if (e - p > 2) { const int q = piece(s + p, e - p, id); if (q < 0 && (!r || q == -2)) r = q; } p = e; } }
    return r;
}
int hevc_open(int w, int h, const uint8_t *head, size_t n, void *(*room)(size_t))
{
    ZERO(&E, sizeof(E)); plain8 = 0; plainn = 0; build(); if (w < 1 || h < 1 || w > 16384 || h > 16384) return -1; E.w = w; E.h = h; E.room = room; E.spsid = -1; E.made = room((size_t)w * h + 2 * (size_t)((w + 1) >> 1) * h + 64);
    if (n > 22 && head[0] == 1) { size_t p = 23; E.len = (head[21] & 3) + 1; for (int a = head[22]; a > 0 && p + 3 <= n; a--) { int k = RB16(head + p + 1); for (p += 3; k > 0 && p + 2 <= n; k--) { const size_t l = RB16(head + p); p += 2; if (p + l > n) break; if (l > 2) piece(head + p, l, -1); p += l; } } } else if (n) pieces(head, n, -1, 0); return 0;
}
/* 0: read. −1: it can't be read */
int hevc(const uint8_t *s, size_t n, int id) { int r, was; E.bad = 0; r = pieces(s, n, id, E.len); was = E.cur != 0; finish(); return r == -3 ? 0 : r < 0 && !was ? -1 : r == -2 ? -1 : 0; }
static int show(Shot *q)
{
    const Sps *S = E.s; uint8_t *o = E.made; q->out = 0; E.out = q->id; E.lastid = q->bad > 0; E.tall = S->cf > 1;
    for (int c = 0; c < 3; c++) { const int w = c ? (E.w + 1) >> 1 : E.w, h = c && !E.tall ? (E.h + 1) >> 1 : E.h, sh = S->bd[c > 0] - 8, rd = sh ? 1 << (sh - 1) : 0; if (c && !S->cf) { __builtin_memset(o, 128, (size_t)w * h); o += (size_t)w * h; continue; }
        for (int y = 0; y < h; y++, o += w) { const px *l = q->d[c] + (size_t)(y + (c ? S->ct >> S->sy : S->ct)) * E.st[c] + (c ? S->cl >> S->sx : S->cl); if (c && S->cf == 3) for (int x = 0; x < w; x++) { const int v = (l[2 * x] + l[2 * x + 1 < E.w ? 2 * x + 1 : 2 * x] + 1 + 2 * rd) >> (sh + 1); o[x] = MIN(v, 255); } else for (int x = 0; x < w; x++) { const int v = (l[x] + rd) >> sh; o[x] = v > 255 ? 255 : v; } } }
    return 1;
}
/* the next picture whose turn it is. all: whatever is left */
int hevc_more(int all)
{
    Shot *q = 0; int n = 0, old = 0; if (!E.s) return 0; for (int i = 0; i < E.nshot; i++) { Shot *t = &E.shot[i]; if (!t->out) continue; n++; if (t->out == 2) old = 1; if (!q || t->out > q->out || (t->out == q->out && t->poc < q->poc)) q = t; }
    return q && (all || old || n > E.s->reo) ? show(q) : 0;
}
uint8_t *hevc_made(int *id, int *bad, int *tall) { *id = E.out; *bad = E.lastid; *tall = E.tall; return E.made; }
