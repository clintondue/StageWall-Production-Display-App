/* Microsoft MPEG-4 versions 1 to 3 (DivX 3) and Windows Media Video 7 and 8, for StageWall's own converter. Copyright (C) 2027 Clinton Due. Written from the known layout of the formats:
 * the tables are those of VC-1 (SMPTE ST 421), of MPEG-4 and ms_tables.h
 * shortcut: no "J" pictures and no smoothing of edges in WMV 8: such a file is refused (on Windows its own decoder reads it), until someone has one on a Mac */
#include "own.h"
#include "own_wave.h"
#include "own_vlc.h"
#include "vc1_tables.h"
#include "mpeg4_tables.h"
#include "ms_tables.h"
#define ABS(x) ((x) < 0 ? -(x) : (x))
typedef struct { int16_t x, y; } Mv;
static struct {
    int ver, w, h, mw, mh, st, have, out, bad; uint8_t *cur, *past, *made, *coded, *skip; Mv *mv; int16_t *dc[3], (*ac[3])[16];
    int type, q, slice, rl, rlc, dctab, mvtab, skips, each, rate, flip, round, aic, lsz, rsz, top, old[3]; /* rl, rlc: which books for brightness and colour; each: every macroblock says it; top: the first line of a slice */
    int mspel, abt, tl, rlbit, cbptab, fine, perabt, abtype; /* WMV 8 */
} W;
static Vlc ACT[6], DCT[4], CBT, MBP[4], MVT[2], V2T, V2C, MC1[2], PYT, MVO, DCO[2]; static uint8_t RL[6][186][3], LMAX[6][2][64], RMAX[6][2][64]; static int built;
static uint32_t own[9][33][2];
static const uint32_t V2MB[8][2] = { { 1, 1 }, { 0, 2 }, { 3, 3 }, { 9, 5 }, { 5, 4 }, { 33, 7 }, { 32, 7 }, { 17, 6 } }, V2CB[4][2] = { { 1, 1 }, { 0, 3 }, { 1, 3 }, { 1, 2 } };
static void build(void)
{
    static const uint8_t from[6] = { 2, 0, 4, 3, 1, 5 }; if (built) return; built = 1; /* (the books in the order of these formats) */
    for (int s = 0; s < 6; s++) { const int k = from[s]; int i = 0; vlc(ACT + s, ACC[k], ACN[k]); for (int last = 0; last < 2; last++) for (int run = 0; run < (last ? 44 : 31); run++) { const int n = last ? ACL[k][run] : ACR[k][run]; LMAX[s][last][run] = n; for (int l = 1; l <= n; l++, i++) { RL[s][i][0] = run; RL[s][i][1] = l; RL[s][i][2] = last; RMAX[s][last][l] = run; } } }
    for (int i = 0; i < 4; i++) vlc(DCT + i, DCC[i], 120); vlc(&CBT, CBPC[0], 64); vlc(MBP + 3, MSP, 128); for (int i = 0; i < 3; i++) vlc(MBP + i, MSP2[i], 128); for (int i = 0; i < 2; i++) { static uint32_t m[2][1100][2]; for (int k = 0; k < 1100; k++) { m[i][k][0] = MSV[i][k] >> 5; m[i][k][1] = MSV[i][k] & 31; } vlc(MVT + i, m[i], 1100); }
    vlc(&V2T, V2MB, 8); vlc(&V2C, V2CB, 4); for (int i = 0; i < 9; i++) if (MCI[i][2] < 4) { own[0][MCI[i][2]][0] = MCI[i][0]; own[0][MCI[i][2]][1] = MCI[i][1]; } vlc(MC1, own[0], 4); for (int i = 0; i < 21; i++) { own[1][i][0] = MCP[i][0]; own[1][i][1] = MCP[i][1]; } vlc(MC1 + 1, own[1], 21);
    for (int i = 0; i < 16; i++) { own[2][i][0] = CBPY[i][0]; own[2][i][1] = CBPY[i][1]; } vlc(&PYT, own[2], 16); for (int i = 0; i < 33; i++) { own[3][i][0] = MVD[i][0]; own[3][i][1] = MVD[i][1]; } vlc(&MVO, own[3], 33); for (int k = 0; k < 2; k++) { for (int i = 0; i < 13; i++) { own[4 + k][i][0] = DCB[k][i][0] ^ ((1 << DCB[k][i][1]) - 1); own[4 + k][i][1] = DCB[k][i][1]; } vlc(DCO + k, own[4 + k], 13); }
}
static int third(Bits *b) { return get(b, 1) ? 1 + get(b, 1) : 0; }
static uint8_t *plane(uint8_t *f, int p, int *st) { const size_t y = (size_t)W.st * W.mh * 16; *st = p ? W.st >> 1 : W.st; return f + (p > 0) * y + (p > 1) * (y >> 2); }

/* the numbers of a block from place i on; more: one zero more where the run is stretched. m, a: what they are multiplied with and how much is added */
static int numbers(Bits *b, int set, const uint8_t *scan, int i, int n, int w, int more, int m, int a, int16_t *o)
{
    for (;;) {
        int c = code(b, ACT + set), run, l, last, neg; const int esc = ACT[set].n - 1; if (c < 0) return -1;
        if (c != esc) { run = RL[set][c][0]; l = RL[set][c][1]; last = RL[set][c][2]; neg = get(b, 1); }
        else { const int k = W.ver == 1 ? 2 : zeros(b, 2); if (k < 2) { c = code(b, ACT + set); if (c < 0 || c == esc) return -1; run = RL[set][c][0]; l = RL[set][c][1]; last = RL[set][c][2]; if (k) run += RMAX[set][last][l] + more; else l += LMAX[set][last][run]; neg = get(b, 1); }
            else if (W.ver < 4) { last = get(b, 1); run = get(b, 6); l = (int8_t)get(b, 8); neg = l < 0; l = ABS(l); }
            else { last = get(b, 1); if (!W.lsz) { if (W.q < 8) { W.lsz = get(b, 3); if (!W.lsz) W.lsz = 8 + get(b, 1); } else W.lsz = 2 + zeros(b, 6); W.rsz = 3 + get(b, 2); } run = get(b, W.rsz); neg = get(b, 1); l = get(b, W.lsz); } }
        i += run; if (i >= n || b->left < 0) return -1; { const int p = scan[i++], v = l * m + a; o[p / w * 8 + p % w] = neg ? -v : v; } if (last) return 0;
    }
}
/* from waves to points. This is the exact arithmetic of these formats */
static void line(int32_t *s, int k, int down)
{
    const int r = down ? 4 : 0, q = down ? 3 : 0, e = down ? 14 : 8, f = 1 << (e - 1);
    const int a1 = (2841 * s[k] + 565 * s[7 * k] + r) >> q, a7 = (565 * s[k] - 2841 * s[7 * k] + r) >> q, a5 = (1609 * s[5 * k] + 2408 * s[3 * k] + r) >> q, a3 = (2408 * s[5 * k] - 1609 * s[3 * k] + r) >> q, a2 = (2676 * s[2 * k] + 1108 * s[6 * k] + r) >> q, a6 = (1108 * s[2 * k] - 2676 * s[6 * k] + r) >> q, a0 = (2048 * s[0] + 2048 * s[4 * k]) >> q, a4 = (2048 * s[0] - 2048 * s[4 * k]) >> q;
    const int s1 = (181 * (a1 - a5 + a7 - a3) + 128) >> 8, s2 = (181 * (a1 - a5 - a7 + a3) + 128) >> 8;
    s[0] = (a0 + a2 + a1 + a5 + f) >> e; s[k] = (a4 + a6 + s1 + f) >> e; s[2 * k] = (a4 - a6 + s2 + f) >> e; s[3 * k] = (a0 - a2 + a7 + a3 + f) >> e; s[4 * k] = (a0 - a2 - a7 - a3 + f) >> e; s[5 * k] = (a4 - a6 - s2 + f) >> e; s[6 * k] = (a4 + a6 - s1 + f) >> e; s[7 * k] = (a0 + a2 - a1 - a5 + f) >> e;
}
static void lay(uint8_t *q, int v, int add) { v += add ? *q : 0; *q = v < 0 ? 0 : v > 255 ? 255 : v; }
static void points(const int16_t *c, uint8_t *o, int st, int add) { int32_t t[64]; for (int i = 0; i < 64; i++) t[i] = c[i]; for (int i = 0; i < 8; i++) line(t + i * 8, 1, 0); for (int i = 0; i < 8; i++) line(t + i, 8, 1); for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) lay(o + y * st + x, t[y * 8 + x], add); }
static void halfblock(const int16_t *c, uint8_t *o, int st, int w, int h) /* 8 × 4 or 4 × 8 points: added */
{
    static float C[2][8][8]; static int ready; float t[8][8]; if (!ready) { static const float cs[17] = { 1, .98078528f, .92387953f, .83146961f, .70710678f, .55557023f, .38268343f, .19509032f, 0, -.19509032f, -.38268343f, -.55557023f, -.70710678f, -.83146961f, -.92387953f, -.98078528f, -1 }; ready = 1; for (int k = 0; k < 2; k++) for (int u = 0; u < 8; u++) for (int x = 0; x < 8; x++) { int a = (2 * x + 1) * u * (k ? 2 : 1) % 32; if (a > 16) a = 32 - a; C[k][u][x] = cs[a] * (u ? 1.41421356f : 1); } }
    for (int v = 0; v < h; v++) for (int x = 0; x < w; x++) { float a = 0; for (int u = 0; u < w; u++) a += c[v * 8 + u] * C[w == 4][u][x]; t[v][x] = a; } for (int x = 0; x < w; x++) for (int y = 0; y < h; y++) { float a = 0; for (int v = 0; v < h; v++) a += t[v][x] * C[h == 4][v][y]; lay(o + y * st + x, (int)(a * .17677670f + 4096.5f) - 4096, 1); }
}

/* a block inside the picture. n: 0…3 brightness, 4, 5 colour */
static int inside(Bits *b, int x, int y, int n, int on, int acp, int way)
{
    static int16_t o[64]; const int p = n < 4 ? 0 : n - 3, s = p ? W.mw + 1 : 2 * W.mw + 2, bx = p ? x : x * 2 + (n & 1), by = p ? y : y * 2 + (n >> 1), at = (by + 1) * s + bx + 1, q = W.q, set = n < 4 ? W.rl : 3 + W.rlc; int st, lev, pred, up = 0; int16_t *D = W.dc[p], (*A)[16] = W.ac[p]; uint8_t *z = plane(W.cur, p, &st) + by * 8 * st + bx * 8;
    static const uint8_t YS[32] = { 0, 8, 8, 8, 8, 10, 12, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39 };
    const int sc = W.ver < 3 ? 8 : W.ver == 3 && !p ? YS[q] : q < 5 ? 8 : p ? (q + 13) >> 1 : (q + 12) >> 1; const uint8_t *scan; ZERO(o, 128);
    if (W.ver < 3) { const int k = code(b, DCO + (p > 0)); if (k < 0 || k > 9) return -1; lev = k ? get(b, k) : 0; if (k && !(lev >> (k - 1))) lev -= (1 << k) - 1; if (k > 8) skip(b, 1); } else { lev = code(b, DCT + W.dctab * 2 + (p > 0)); if (lev < 0) return -1; if (lev == 119) lev = get(b, 8); if (lev && get(b, 1)) lev = -lev; }
    if (W.ver == 1) { pred = W.old[p]; lev += pred; W.old[p] = lev; }
    else { const int edge = W.top && !(n & 2) && W.ver < 4, h = sc >> 1; int a = (D[at - 1] + h) / sc, d = ((edge ? 1024 : D[at - 1 - s]) + h) / sc, c = ((edge ? 1024 : D[at - s]) + h) / sc;
        if (W.ver < 4) up = ABS(a - d) <= ABS(d - c); else if (!W.aic) up = ABS(a - d) < ABS(d - c);
        else if (n == 1) up = 0; else if (n == 2) up = 1; else if (n == 3) up = ABS(a - d) < ABS(d - c); else { const int f = sc * 8; int l = 0, t = 0; if (x) { for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) l += z[j * st + i - 8]; a = (l + (f >> 1)) / f; } else a = (1024 + h) / sc; if (y) { for (int j = 0; j < 8; j++) for (int i = 0; i < 8; i++) t += z[(j - 8) * st + i]; c = (t + (f >> 1)) / f; } else c = (1024 + h) / sc; up = way == 0 ? 0 : way == 1 ? n == 0 : way == 2 ? n != 0 : 1; }
        lev += up ? c : a; D[at] = lev * sc; }
    if (W.ver < 4) scan = acp ? SCAN[up ? 1 : 2] : SCAN[0]; else scan = acp ? SCAN8[up ? 1 : 2] : SCAN8[0]; if (on && numbers(b, set, scan, 1, 64, 8, W.ver > 3, 1, 0, o) < 0) return -1;
    if (acp) { const int16_t *P = up ? (W.top && !(n & 2) && W.ver < 4 ? 0 : A[at - s] + 8) : A[at - 1]; if (P) for (int i = 1; i < 8; i++) o[up ? i : i * 8] += P[i]; } for (int i = 1; i < 8; i++) { A[at][i] = o[i * 8]; A[at][8 + i] = o[i]; }
    for (int i = 1, a = (q - 1) | 1; i < 64; i++) if (o[i]) o[i] = o[i] * 2 * q + (o[i] < 0 ? -a : a); o[0] = lev * sc; points(o, z, st, 0); return 0;
}
static void plain(int x, int y) { for (int p = 0; p < 3; p++) { const int s = p ? W.mw + 1 : 2 * W.mw + 2, m = p ? 1 : 2; for (int j = 0; j < m; j++) for (int i = 0; i < m; i++) { const int at = (y * m + j + 1) * s + x * m + i + 1; W.dc[p][at] = 1024; ZERO(W.ac[p][at], 32); } } } /* not inside the picture: nothing to build on */
/* a block that is added to what moved */
static int added(Bits *b, int x, int y, int n)
{
    static int16_t o[64]; const int p = n < 4 ? 0 : n - 3, a = (W.q - 1) | 1, m = 2 * W.q; int st; uint8_t *z = plane(W.cur, p, &st) + (p ? y * 8 : y * 16 + (n >> 1) * 8) * st + (p ? x * 8 : x * 16 + (n & 1) * 8); ZERO(o, 128);
    if (W.ver == 5 && W.perabt) W.abtype = third(b); if (W.ver < 5 || !W.abtype) { if (numbers(b, 3 + W.rl, W.ver < 4 ? SCAN[0] : SCAN8[3], 0, 64, 8, W.ver != 2, m, a, o) < 0) return -1; points(o, z, st, 1); return 0; }
    { static const uint8_t SUBS[3] = { 2, 3, 1 }; const int s = SUBS[third(b)], tall = W.abtype == 2; for (int k = 0; k < 2; k++) if (s >> k & 1) { ZERO(o, 128); if (numbers(b, 3 + W.rl, tall ? SCAN48[0] : SCAN84[0], 0, 32, tall ? 4 : 8, 1, m, a, o) < 0) return -1; halfblock(o, z + (k ? tall ? 4 : 4 * st : 0), st, tall ? 4 : 8, tall ? 8 : 4); } } return 0;
}
/* what moved */
static const uint8_t *fetch(const uint8_t *s, int st, int w, int h, int x, int y, int bw, int bh, uint8_t *t, int *ts) { if (x >= 0 && y >= 0 && x + bw <= w && y + bh <= h) { *ts = st; return s + (ptrdiff_t)y * st + x; } for (int j = 0; j < bh; j++) { const int v = y + j < 0 ? 0 : y + j >= h ? h - 1 : y + j; for (int i = 0; i < bw; i++) t[j * 24 + i] = s[(ptrdiff_t)v * st + (x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i)]; } *ts = 24; return t; }
static int mid(int a, int b, int c, int d) { const int v = (9 * (b + c) - (a + d) + 8) >> 4; return v < 0 ? 0 : v > 255 ? 255 : v; }
static void moved(int x, int y, Mv v, int shift)
{
    uint8_t t[24 * 24]; int ts, st; for (int p = 0; p < 3; p++) { const uint8_t *s = plane(W.past, p, &st), *f; const int n = p ? 8 : 16, sh = p ? 2 : 1, fx = (v.x & (p ? 3 : 1)) != 0, fy = (v.y & (p ? 3 : 1)) != 0, r = W.round; uint8_t *o = plane(W.cur, p, &ts); const int w = st, h = W.mh * n, X = x * n + (v.x >> sh), Y = y * n + (v.y >> sh), os = ts; o += y * n * os + x * n;
        if (p || !W.fine) { f = fetch(s, st, w, h, X, Y, n + 1, n + 1, t, &ts); for (int j = 0; j < n; j++, o += os, f += ts) for (int i = 0; i < n; i++) o[i] = !fx && !fy ? f[i] : fx && fy ? (f[i] + f[i + 1] + f[i + ts] + f[i + ts + 1] + 2 - r) >> 2 : (f[i] + f[i + (fx ? 1 : ts)] + 1 - r) >> 1; continue; }
        f = fetch(s, st, w, h, X - 1, Y - 1, n + 3, n + 3, t, &ts) + ts + 1; { uint8_t H[19 * 16]; if (fx || (fy && shift)) for (int j = -1; j < n + 2; j++) for (int i = 0; i < n; i++) { const uint8_t *q = f + j * ts + i; H[(j + 1) * 16 + i] = mid(q[-1], q[0], q[1], q[2]); }
            for (int j = 0; j < n; j++, o += os) for (int i = 0; i < n; i++) { const uint8_t *q = f + j * ts + i, *g = H + (j + 1) * 16 + i; if (!fx && !fy) o[i] = q[0]; else if (!fy) o[i] = shift ? (g[0] + q[1] + 1) >> 1 : g[0]; else if (!fx) { const int c = mid(q[-ts], q[0], q[ts], q[2 * ts]); o[i] = shift ? (c + mid(g[-16], g[0], g[16], g[32]) + 1) >> 1 : c; } else { const int c = mid(g[-16], g[0], g[16], g[32]); o[i] = shift ? (c + mid(q[1 - ts], q[1], q[1 + ts], q[1 + 2 * ts]) + 1) >> 1 : c; } } } }
}
static int between(int a, int b, int c) { return a > b ? (b > c ? b : a > c ? c : a) : (a > c ? a : b > c ? c : b); }
static Mv expect(Bits *b, int x, int y) { const Mv z = { 0, 0 }, *m = W.mv + y * W.mw + x, A = x ? m[-1] : z, B = y ? m[-W.mw] : z, C = y && x + 1 < W.mw ? m[1 - W.mw] : z; Mv r;
    if (W.ver == 5 && x && !W.top && !W.fine && W.tl && (ABS(A.x - B.x) >= 8 || ABS(A.y - B.y) >= 8)) return get(b, 1) ? B : A; if (W.top) return A; r.x = between(A.x, B.x, C.x); r.y = between(A.y, B.y, C.y); return r; }
static int differ(Bits *b, int p) { int c = code(b, &MVO); if (c < 0) return 9999; if (!c) return p; if (get(b, 1)) c = -c; c += p; return c <= -64 ? c + 64 : c >= 64 ? c - 64 : c; }
static int motion(Bits *b, Mv *v) { int c, x, y; if (W.ver < 3) { x = differ(b, v->x); y = differ(b, v->y); if (x == 9999 || y == 9999) return -1; } else { c = code(b, MVT + W.mvtab); if (c < 0) return -1; if (c == 1099) { x = get(b, 6); y = get(b, 6); } else { x = MSD[W.mvtab][0][c]; y = MSD[W.mvtab][1][c]; } x += v->x - 32; y += v->y - 32; if (x <= -64) x += 64; else if (x >= 64) x -= 64; if (y <= -64) y += 64; else if (y >= 64) y -= 64; } v->x = x; v->y = y; return 0; }

static int macro(Bits *b, int x, int y)
{
    const int i = y * W.mw + x; const Mv z = { 0, 0 }; int c, in = !W.type, cbp, acp = 0, way = 0;
    if (W.type) { if (W.ver == 5 ? W.skip[i] : W.skips && get(b, 1)) { W.mv[i] = z; plain(x, y); moved(x, y, z, 0); return 0; } }
    if (W.ver < 3) { int py; if (W.type) { c = code(b, W.ver == 2 ? &V2T : MC1 + 1); if (c < 0) return -1; if (W.ver == 1) { c = MCP[c][2]; if (c > 15 || (c > 3 && c < 12)) return -1; in = c > 11; } else in = c >> 2; cbp = c & 3; } else { cbp = code(b, W.ver == 2 ? &V2C : MC1); if (cbp < 0) return -1; } if (in && W.ver == 2) acp = get(b, 1); py = code(b, &PYT); if (py < 0) return -1; cbp |= py << 2; if (!in ? W.ver == 1 || (cbp & 3) != 3 : W.ver == 1 && W.type) cbp ^= 0x3C; }
    else if (W.type) { c = code(b, MBP + (W.ver == 5 ? W.cbptab : 3)); if (c < 0) return -1; in = !(c & 64); cbp = c & 63; }
    else { const int s = 2 * W.mw + 1; c = code(b, &CBT); if (c < 0) return -1; cbp = c & 3; for (int k = 0; k < 4; k++) { uint8_t *q = W.coded + (y * 2 + (k >> 1) + 1) * s + x * 2 + (k & 1) + 1; const int l = q[-1], d = q[-1 - s], t = q[-s]; *q = (c >> (5 - k) & 1) ^ (d == t ? l : t); cbp |= *q << (5 - k); } }
    if (!in) { Mv v; int shift = 0; plain(x, y); if (W.ver == 4 && W.each && cbp) W.rl = W.rlc = third(b); v = expect(b, x, y); if (W.ver == 5 && cbp) { if (W.each) W.rl = W.rlc = third(b); if (W.abt > 1) { W.perabt = get(b, 1); if (!W.perabt) W.abtype = third(b); } else W.perabt = 0; } if (motion(b, &v) < 0) return -1; if (W.ver == 5 && W.fine && ((v.x | v.y) & 1)) shift = get(b, 1); W.mv[i] = v; moved(x, y, v, shift); for (int n = 0; n < 6; n++) if (cbp >> (5 - n) & 1) if (added(b, x, y, n) < 0) return -1; return b->left < 0 ? -1 : 0; }
    W.mv[i] = z; if (W.ver > 2) acp = get(b, 1); if (W.aic) { way = get(b, 1) ? get(b, 1) ? 2 + get(b, 1) : 1 : 0; } if (W.each && cbp) W.rl = W.rlc = third(b); for (int n = 0; n < 6; n++) if (inside(b, x, y, n, cbp >> (5 - n) & 1, acp, way) < 0) return -1; return b->left < 0 ? -1 : 0;
}

/* about: which one (1, 2, 3, 4: WMV 7, 5: WMV 8), then what the file says about it */
int ms_open(int w, int h, const uint8_t *s, size_t n, void *(*keep)(size_t))
{
    const int mw = (w + 15) >> 4, mh = (h + 15) >> 4; ZERO(&W, sizeof(W)); build(); if (n < 1 || s[0] < 1 || s[0] > 5 || w < 1 || h < 1 || w > 8190 || h > 8190) return -1; W.ver = s[0]; W.w = w; W.h = h; W.mw = mw; W.mh = mh; W.st = mw * 16; W.slice = mh;
    if (W.ver == 5) { Bits b; int c; if (n < 5) return -1; bits(&b, s + 1, 4); get(&b, 16); W.mspel = get(&b, 1); if (get(&b, 1)) return -1; W.abt = get(&b, 1); W.bad = get(&b, 1); W.tl = get(&b, 1); W.rlbit = get(&b, 1); c = get(&b, 3); if (!c) return -1; W.slice = mh / c; }
    { const size_t f = (size_t)mw * mh * 384, y = (size_t)(2 * mw + 2) * (2 * mh + 1), c = (size_t)(mw + 1) * (mh + 1), m = (size_t)mw * mh; uint8_t *q = keep(2 * f + (size_t)(w + 1) * (h + 1) * 2 + (y + 2 * c) * 34 + m * 5 + y + 64); W.cur = q; q += f; W.past = q; q += f; __builtin_memset(W.cur, 128, 2 * f); for (int p = 0; p < 3; p++) { const size_t k = p ? c : y; W.ac[p] = (void *)q; q += k * 32; ZERO(W.ac[p], k * 32); } for (int p = 0; p < 3; p++) { const size_t k = p ? c : y; W.dc[p] = (int16_t *)q; q += k * 2; for (size_t i = 0; i < k; i++) W.dc[p][i] = 1024; } W.mv = (Mv *)q; q += m * 4; W.skip = q; q += m; W.coded = q; q += y; W.made = q; } return 0;
}
static int header(Bits *b)
{
    const int was = W.have; int c; if (W.ver == 1) { get(b, 32); get(b, 5); }
    if (W.ver == 5) { W.type = get(b, 1); if (!W.type) get(b, 7); } else { c = get(b, 2); if (c > 1) return -1; W.type = c; } W.q = get(b, 5); if (!W.q || (W.type && !was)) return -1; W.lsz = W.rsz = 0; W.each = W.aic = 0;
    if (!W.type) { W.round = 1;
        if (W.ver == 5) { if (W.bad && get(b, 1)) return -1; W.each = W.rlbit ? get(b, 1) : 0; W.fine = 0; } else { c = get(b, 5); if (W.ver == 1) { if (!c || c > W.mh) return -1; W.slice = c; } else { if (c < 23) return -1; W.slice = W.mh / (c - 22); } }
        if (W.ver < 3) { W.rl = W.rlc = 2; W.dctab = 0; return 0; } if (W.ver == 4) { get(b, 5); W.rate = get(b, 11); W.flip = get(b, 1); W.each = W.rate > 50 ? get(b, 1) : 0; }
        if (!W.each) { W.rlc = third(b); W.rl = third(b); } W.dctab = get(b, 1); return 0; }
    if (W.ver < 3) { W.skips = W.ver == 1 ? 1 : get(b, 1); W.rl = W.rlc = 2; W.dctab = W.mvtab = 0; W.round = W.flip ? !W.round : 0; return 0; }
    if (W.ver == 5) { static const uint8_t MAP[3][3] = { { 0, 2, 1 }, { 1, 0, 2 }, { 2, 1, 0 } }; const int all = W.mw * W.mh, k = get(b, 2), runs = k == 2 ? W.mh : W.mw; if (!k) ZERO(W.skip, all); else if (k == 1) for (int i = 0; i < all; i++) W.skip[i] = get(b, 1); else for (int i = 0; i < runs; i++) { const int whole = get(b, 1); for (int j = 0; j < (k == 2 ? W.mw : W.mh); j++) W.skip[k == 2 ? i * W.mw + j : j * W.mw + i] = whole ? 1 : get(b, 1); } if (b->left < 0) return -1;
        W.cbptab = MAP[(W.q > 10) + (W.q > 20)][third(b)]; W.fine = W.mspel ? get(b, 1) : 0; W.abtype = W.perabt = 0; if (W.abt) { W.abt = 1 + !get(b, 1); if (W.abt == 1) W.abtype = third(b); } W.each = W.rlbit ? get(b, 1) : 0; if (!W.each) W.rl = W.rlc = third(b); W.dctab = get(b, 1); W.mvtab = get(b, 1); W.round = !W.round; return 0; }
    W.skips = get(b, 1); if (W.ver == 4 && W.rate > 50) W.each = get(b, 1); if (!W.each) W.rl = W.rlc = third(b); W.dctab = get(b, 1); W.mvtab = get(b, 1); if (W.ver == 4) W.aic = W.w * W.h < 320 * 240 && W.rate <= 128; W.round = W.flip ? !W.round : 0; return 0;
}
int ms(const uint8_t *s, size_t n, int id)
{
    Bits b; int lost = 0; const int all = W.mw * W.mh; const Mv z = { 0, 0 }; if (!W.ver) return -1; if (n) { bits(&b, s, (int)n); if (header(&b) < 0) return -1; }
    else if (!W.have) return -1; if (n) { for (int i = 0; i < all; i++) { const int x = i % W.mw, y = i / W.mw; if (!x) { W.top = W.slice ? y % W.slice == 0 : !y; W.old[0] = W.old[1] = W.old[2] = 128; } if (!lost && macro(&b, x, y) < 0) { lost = 1; if (!W.have) return -1; } if (lost) { W.mv[i] = z; plain(x, y); moved(x, y, z, 0); } }
        if (!W.type && W.ver < 4) { const int k = W.ver == 3 ? 17 : 16; if (!lost && b.left >= k && b.left < k + 8) { get(&b, 16); W.flip = k == 17 ? get(&b, 1) : 0; } else if (b.left < k + 8) W.flip = 0; } { uint8_t *t = W.past; W.past = W.cur; W.cur = t; } W.have = 1; }
    W.out = id; W.skips = 0; { uint8_t *o = W.made; for (int p = 0; p < 3; p++) { int st; const uint8_t *a = plane(W.past, p, &st); const int w = p ? (W.w + 1) >> 1 : W.w, h = p ? (W.h + 1) >> 1 : W.h; for (int y = 0; y < h; y++, o += w) CPY(o, a + (size_t)y * st, w); } } W.lsz = lost; return 1;
}
uint8_t *ms_made(int *id, int *bad, int *tall) { *id = W.out; *bad = W.lsz; *tall = 0; return W.made; }
