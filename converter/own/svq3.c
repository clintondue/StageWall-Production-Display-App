/* Sorenson Video 3 (QuickTime 5 to 7), for StageWall's own converter. Written after OxideAV svq's description of the format (MIT, Karpeles Lab Inc.: the tables are from
 * there); pictures between two others are after what their films show. Copyright (C) 2027 Clinton Due. An early H.264 with other codes, transform and steps of a third of a point */
#include "own.h"
#include "own_wave.h"
#include "svq3_tables.h"
#define CL(v) ((v) < 0 ? 0 : (v) > 255 ? 255 : (v))
#define IN(v, a, b) ((v) < (a) ? (a) : (v) > (b) ? (b) : (v))
typedef struct { int16_t x, y; } Mv;
typedef struct { uint8_t *d; Mv *mv; uint8_t *part; int id; } Shot; /* mv: for every 4 x 4; part: how each 16 x 16 was cut */
static struct { int w, h, mw, mh, st, half, third, late, mark, have, held, out, lost, type, q, each, num, was, gap; uint8_t *map; Mv *back; Shot s[3], *cur, *past, *next; uint8_t *made; size_t whole; } S; /* late: pictures between others can come */
static const uint8_t CUT[7][2] = { { 16, 16 }, { 8, 16 }, { 16, 8 }, { 8, 8 }, { 4, 8 }, { 8, 4 }, { 4, 4 } }, ZZ[16] = { 0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15 }, ALT[16] = { 0, 1, 2, 6, 10, 3, 7, 11, 4, 8, 5, 9, 12, 13, 14, 15 }, CELL[16] = { 0, 1, 4, 5, 2, 3, 6, 7, 8, 9, 12, 13, 10, 11, 14, 15 },
    ALONE[48] = { 47, 31, 15, 0, 23, 27, 29, 30, 7, 11, 13, 14, 39, 43, 45, 46, 16, 3, 5, 10, 12, 19, 21, 26, 28, 35, 37, 42, 44, 1, 2, 4, 8, 17, 18, 20, 24, 6, 9, 22, 25, 32, 33, 34, 36, 40, 38, 41 }, ADDED[48] = { 0, 16, 1, 2, 4, 8, 32, 3, 5, 10, 12, 15, 47, 7, 11, 13, 14, 6, 9, 31, 35, 37, 42, 44, 33, 34, 36, 40, 39, 43, 45, 46, 17, 18, 20, 24, 19, 21, 26, 28, 23, 27, 29, 30, 22, 25, 38, 41 },
    CQ[32] = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 17, 18, 19, 20, 20, 21, 22, 22, 23, 23, 24, 24, 25, 25 };
static const uint32_t STEP[32] = { 3881, 4351, 4890, 5481, 6154, 6914, 7761, 8718, 9781, 10987, 12339, 13828, 15523, 17435, 19561, 21873, 24552, 27656, 30847, 34870, 38807, 43747, 49103, 54683, 61694, 68745, 77615, 89113, 100253, 109366, 126635, 141533 };
/* {how big, how many 0 before it}, each once as + and once as −; above them by rule */
static const uint8_t NEAR[15][2] = { { 1, 0 }, { 1, 1 }, { 1, 2 }, { 2, 0 }, { 1, 3 }, { 1, 4 }, { 1, 5 }, { 3, 0 }, { 2, 1 }, { 2, 2 }, { 1, 6 }, { 1, 7 }, { 1, 8 }, { 1, 9 }, { 4, 0 } }, TWO[15][2] = { { 1, 0 }, { 1, 1 }, { 2, 0 }, { 1, 2 }, { 3, 0 }, { 4, 0 }, { 5, 0 }, { 1, 3 }, { 1, 4 }, { 2, 1 }, { 3, 1 }, { 6, 0 }, { 7, 0 }, { 8, 0 }, { 9, 0 } },
    FOUR[11][2] = { { 1, 0 }, { 2, 0 }, { 1, 1 }, { 3, 0 }, { 2, 1 }, { 1, 2 }, { 1, 3 }, { 4, 0 }, { 3, 1 }, { 2, 2 }, { 2, 3 } }, BIG[16] = { 5, 3, 3, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1 }, BIG2[8] = { 10, 4, 2, 2, 2, 1, 1, 1 }, BIG4[4] = { 7, 17, 27, 29 };

static uint32_t uc(Bits *b) { uint64_t v; uint32_t k = 1; int n = 1; fill(b); v = b->v; for (; !(v >> 63); v <<= 2, n += 2) { if (n > 48) { b->left = -1; return 0; } k = k * 2 + (v >> 62); } skip(b, n); return k - 1; }
static int sc(Bits *b) { const uint32_t k = uc(b); return k & 1 ? (int)(k + 1) >> 1 : -(int)((k + 1) >> 1); }
static int list(Bits *b, int32_t *o, const uint8_t *scan, int at, int end, int book) /* book: 0 usual, 1 in two halves, 2 the four of a colour */
{
    for (;;) { const uint32_t k = uc(b); uint32_t run; int v; if (b->left < 0) return -1; if (!k) return 0; if (k < (book == 2 ? 23 : 31)) { const uint8_t *e = (book == 2 ? FOUR : book ? TWO : NEAR)[(k - 1) >> 1]; v = e[0]; run = e[1]; }
        else { run = (k + 1) >> 1 & (book == 2 ? 3 : book ? 7 : 15); v = book == 2 ? ((k - BIG4[run]) >> 3) + 3 : book ? ((k - 31) >> 4) + BIG2[run] : ((k - 31) >> 5) + BIG[run]; }
        at += run; if (at >= end) return -1; o[scan ? scan[at] : at] = k & 1 ? v : -v; at++; }
}
static void add(uint8_t *o, int st, const int32_t *c, uint32_t q, uint32_t dc) /* the transform, and onto what is there */
{
    int32_t t[16]; for (int i = 0; i < 4; i++) { const int32_t *s = c + i * 4; const int32_t a = 13 * (s[0] + s[2]), e = 13 * (s[0] - s[2]), f = 7 * s[1] - 17 * s[3], g = 17 * s[1] + 7 * s[3]; t[i * 4] = a + g; t[i * 4 + 1] = e + f; t[i * 4 + 2] = e - f; t[i * 4 + 3] = a - g; }
    dc += 0x80000; for (int i = 0; i < 4; i++) { const int32_t *s = t + i; const int32_t a = 13 * (s[0] + s[8]), e = 13 * (s[0] - s[8]), f = 7 * s[4] - 17 * s[12], g = 17 * s[4] + 7 * s[12], v[4] = { a + g, e + f, e - f, a - g }; for (int j = 0; j < 4; j++) { const int x = o[j * st + i] + ((int32_t)((uint32_t)v[j] * q + dc) >> 20); o[j * st + i] = CL(x); } }
}
static uint8_t *plane(const Shot *s, int p) { return s->d + (p > 0) * (size_t)S.mw * S.mh * 256 + (p > 1) * (size_t)S.mw * S.mh * 64; }

/* what a part is moved by: from the picture before (way 0) or after (1). fine: 0 whole points, 1 halves, 2 thirds */
static void fetch(uint8_t *o, const uint8_t *s, int st, int pw, int ph, int x, int y, int n, int m, int fine, int fx, int fy, int mix)
{
    static const int16_t W[3][3][3][7] = { { { { 1, 0, 0, 0, 0, 1, 0 } } }, { { { 1, 0, 0, 0, 0, 1, 0 }, { 1, 1, 0, 0, 1, 1, 1 } }, { { 1, 0, 1, 0, 1, 1, 1 }, { 1, 1, 1, 1, 2, 1, 2 } } },
        { { { 1, 0, 0, 0, 0, 1, 0 }, { 2, 1, 0, 0, 1, 683, 11 }, { 1, 2, 0, 0, 1, 683, 11 } }, { { 2, 0, 1, 0, 1, 683, 11 }, { 4, 3, 3, 2, 6, 2731, 15 }, { 3, 4, 2, 3, 6, 2731, 15 } }, { { 1, 0, 2, 0, 1, 683, 11 }, { 3, 2, 4, 3, 6, 2731, 15 }, { 2, 3, 3, 4, 6, 2731, 15 } } } };
    const int16_t *k = W[fine][fy][fx]; const int a = k[0], b = k[1], c = k[2], d = k[3], r = k[4], u = k[5], z = k[6]; uint8_t t[17 * 17]; int from = st; const uint8_t *q = s + (ptrdiff_t)y * st + x;
    if (x < 0 || y < 0 || x + n >= pw || y + m >= ph) { for (int j = 0; j <= m; j++) for (int i = 0; i <= n; i++) t[j * 17 + i] = s[IN(y + j, 0, ph - 1) * st + IN(x + i, 0, pw - 1)]; q = t; from = 17; }
#ifdef JUDGE /* (another decoder forgets to mix when a part is 2 wide: only to compare with it) */
    if (n == 2 && fx && fy && fine == 1) mix = 0;
#endif
    for (int j = 0; j < m; j++, o += st, q += from) for (int i = 0; i < n; i++) { const int v = ((a * q[i] + b * q[i + 1] + c * q[i + from] + d * q[i + from + 1] + r) * u) >> z; o[i] = mix ? (o[i] + v + 1) >> 1 : v; }
}
static int mid(int a, int b, int c) { const int l = a < b ? a : b, h = a < b ? b : a; return c < l ? l : c > h ? h : c; }
static int moves(Bits *b, int mx, int my, int cut, int how, int way, int mix) /* how: 0…2 as above, 3: as in the picture after, by time */
{
    const int n = CUT[cut][0], m = CUT[cut][1], g = S.mw * 4, room = how == 3 ? 96 : 0; const Shot *from = S.type == 1 && way ? S.next : S.past; Mv *mv = way ? S.back : S.cur->mv;
    for (int y = my * 16; y < my * 16 + 16; y += m) for (int x = mx * 16; x < mx * 16 + 16; x += n) { const int at = y / 4 * g + x / 4; int px, py, fx = 0, fy = 0, ix, iy;
        if (how == 3) { const Mv v = S.next->mv[at]; const int t = way ? S.num - S.gap : S.num; px = (v.x * 2 * t / S.gap + 1) >> 1; py = (v.y * 2 * t / S.gap + 1) >> 1; }
        else { const int l = x && S.map[at - 1], u = y && S.map[at - g]; int c = u && x + n < S.mw * 16 && S.map[at - g + n / 4], e = at - g + n / 4, k; Mv A = { 0, 0 }, B = A, C = A; if (!c) { const int in = y & 15; /* (beside the picture counts as standing still) */ c = x && y && S.map[at - g - 1]; e = at - g - 1; if (!c && in && !(x & 15)) { c = 1; e = -1; } }
            if (l) A = mv[at - 1]; if (u) B = mv[at - g]; if (c && e >= 0) C = mv[e]; k = 1 + u + c; if (k == 1) { px = A.x + B.x + C.x; py = A.y + B.y + C.y; } else { px = mid(A.x, B.x, C.x); py = mid(A.y, B.y, C.y); } }
        px = IN(px, -room - 6 * x, 6 * (S.mw * 16 - n) + room - 6 * x); py = IN(py, -room - 6 * y, 6 * (S.mh * 16 - m) + room - 6 * y);
        { int dx = 0, dy = 0; if (how < 3) { dy = sc(b); dx = sc(b); if (b->left < 0) return -1; if (dx > 8191 || dx < -8191 || dy > 8191 || dy < -8191) return -1; }
#define FL(v, k) (((v) + 0x30000 * (k)) / (k) - 0x30000)
          if (how == 2) { px = ((px + 1) >> 1) + dx; py = ((py + 1) >> 1) + dy; ix = FL(px, 3); iy = FL(py, 3); fx = px - 3 * ix; fy = py - 3 * iy; px *= 2; py *= 2; }
          else if (how) { px = FL(px + 1, 3) + dx; py = FL(py + 1, 3) + dy; ix = px >> 1; iy = py >> 1; fx = px & 1; fy = py & 1; px *= 3; py *= 3; }
          else { ix = px = FL(px + 3, 6) + dx; iy = py = FL(py + 3, 6) + dy; px *= 6; py *= 6; } }
        ix = IN(ix + x, -16, S.mw * 16 - n + 15); iy = IN(iy + y, -16, S.mh * 16 - m + 15);
        for (int p = 0; p < 3; p++) { const int st = S.st >> (p > 0), X = p ? x / 2 : x, Y = p ? y / 2 : y, H = p ? (iy + (iy < y)) >> 1 : iy, V = p ? (ix + (ix < x)) >> 1 : ix, fine = how == 3 ? 1 : how; fetch(plane(S.cur, p) + Y * st + X, plane(from, p), st, st, S.mh * (p ? 8 : 16), V, H, p ? n / 2 : n, p ? m / 2 : m, fine, fx, fy, mix); }
        for (int j = 0; j < m / 4; j++) for (int i = 0; i < n / 4; i++) { mv[at + j * g + i] = (Mv){ px, py }; if (how < 3) S.map[at + j * g + i] = 1; } }
    return 0;
}

static int even(const uint8_t *s, int step, int n) { int v = 0; while (n--) v += s[n * step]; return v; }
static void flat(uint8_t *o, int st, int n, int v) { for (int y = 0; y < n; y++) __builtin_memset(o + y * st, v, n); }
static int dc(const uint8_t *o, int st, int n, int up, int left) { const int a = up ? even(o - st, 1, n) : 0, b = left ? even(o - 1, st, n) : 0, k = up + left; return k ? (a + b + n * k / 2) / (n * k) : 128; }
static int small(uint8_t *o, int st, int way, int up, int left) /* a 4 x 4 from its neighbours */
{
    const uint8_t *t = o - st; if (way == 1 ? !up : way == 2 ? !left : way > 2 && !(up && left)) return -1;
    if (!way) flat(o, st, 4, dc(o, st, 4, up, left)); else if (way == 1) for (int y = 0; y < 4; y++) CPY(o + y * st, t, 4); else if (way == 2) for (int y = 0; y < 4; y++) __builtin_memset(o + y * st, o[y * st - 1], 4);
    else if (way == 3) { uint8_t e[9]; for (int i = 0; i < 4; i++) { e[3 - i] = o[i * st - 1]; e[5 + i] = t[i]; } e[4] = t[-1]; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { const uint8_t *k = e + 4 + x - y; o[y * st + x] = (k[-1] + 2 * k[0] + k[1] + 2) >> 2; } }
    else { int v[4]; for (int i = 1; i < 4; i++) v[i] = (t[i] + o[i * st - 1]) >> 1; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) o[y * st + x] = v[x + y > 2 ? 3 : x + y + 1]; }
    return 0;
}
static int big(uint8_t *o, int st, int way, int up, int left)
{
    const uint8_t *t = o - st; if (way == 1 ? !up : way == 2 ? !left : way > 2 && !(up && left)) return -1;
    if (!way) flat(o, st, 16, dc(o, st, 16, up, left)); else if (way == 1) for (int y = 0; y < 16; y++) CPY(o + y * st, t, 16); else if (way == 2) for (int y = 0; y < 16; y++) __builtin_memset(o + y * st, o[y * st - 1], 16);
    else { int h = 0, v = 0, a; for (int k = 1; k < 9; k++) { h += k * (t[7 + k] - t[7 - k]); v += k * (o[(7 + k) * st - 1] - o[(7 - k) * st - 1]); } h = 5 * (h / 4) / 16; v = 5 * (v / 4) / 16; a = 16 * (o[15 * st - 1] + t[15] + 1) - 7 * (v + h); for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) { const int q = (a + h * y + v * x) >> 5; o[y * st + x] = CL(q); } }
    return 0;
}
static void marks(int at, const uint8_t *way, int a, int b) /* this 16 x 16 is there now; a, b: it has no movement of its own from before, after */
{
    const int g = S.mw * 4; for (int i = 0; i < 16; i++) { const int k = at + i / 4 * g + i % 4; S.map[k] = way ? way[i] + 1 : 1; if (a) S.cur->mv[k] = (Mv){ 0, 0 }; if (b) S.back[k] = (Mv){ 0, 0 }; }
}
static int macro(Bits *b, int mx, int my)
{
    const int g = S.mw * 4, at = my * 4 * g + mx * 4, st = S.st, here = my * S.mw + mx, kinds = S.type == 2 ? 0 : S.type ? 4 : 8; /* (after those it is made alone) */
    uint8_t *o = S.cur->d + my * 16 * st + mx * 16, way[16]; int32_t c[24][16], d[16], e[2][4]; int up = my > 0, left = mx > 0, t = uc(b), cbp = 0, ac = 1, whole = 0, mode = 0; uint32_t n; if (b->left < 0) return -1; S.cur->part[here] = 0;
    if (t < kinds && !t) { /* nothing new: as before, or between the two others */
        if (S.type) { const int k = S.next->part[here]; if (moves(b, mx, my, k, 3, 0, 0) < 0 || moves(b, mx, my, k, 3, 1, 1) < 0) return -1; }
        else for (int p = 0; p < 3; p++) { const int w = p ? 8 : 16, l = st >> (p > 0); const size_t k = (size_t)my * w * l + mx * w; for (int y = 0; y < w; y++) CPY(plane(S.cur, p) + k + y * l, plane(S.past, p) + k + y * l, w); }
        marks(at, 0, !S.type, !S.type); if (!S.type) return 0; if ((n = uc(b)) > 47) return -1; cbp = ADDED[n]; }
    else if (t < kinds) { const int how = S.third && S.half ? get(b, 1) ? !get(b, 1) : 2 : S.half ? get(b, 1) : S.third ? 2 * get(b, 1) : 0;
        if (!S.type) { S.cur->part[here] = t - 1; if (moves(b, mx, my, t - 1, how, 0, 0) < 0) return -1; } else if (t != 2 && moves(b, mx, my, 0, how, 0, 0) < 0 || t != 1 && moves(b, mx, my, 0, how, 1, t == 3) < 0) return -1;
        marks(at, 0, S.type && t == 2, S.type && t == 1); if ((n = uc(b)) > 47) return -1; cbp = ADDED[n]; }
    else { t -= kinds; if (t > 24 && (t > 25 || S.type)) return -1;
        if (!t) { uint8_t r[16]; for (int i = 0; i < 16; i += 2) { if ((n = uc(b)) > 24) return -1; r[i] = PAIR[n][0]; r[i + 1] = PAIR[n][1]; }
            for (int i = 0; i < 16; i++) { const int k = CELL[i], a = k > 3 ? way[k - 4] + 1 : up ? S.map[at - g + k] : 0, l = k & 3 ? way[k - 1] + 1 : left ? S.map[at + k / 4 * g - 1] : 0; if ((way[k] = GUESS[a][l][r[i]]) > 4) return -1; }
            up = up && S.map[at - g]; left = left && S.map[at - 1]; }
        if (t && t < 25) { mode = (t - 1) % 4; cbp = (t - 1) / 4 % 3 * 16 | 15; ac = (t - 1) / 12; whole = 1; } else { if ((n = uc(b)) > 47) return -1; cbp = ALONE[n]; } marks(at, t ? 0 : way, 1, 1); t += 8; }
    if (whole || S.type != 2 && S.each && cbp) { S.q += sc(b); if (S.q < 0 || S.q > 31) return -1; } ZERO(c, sizeof(c)); ZERO(d, sizeof(d)); ZERO(e, sizeof(e)); if (whole && list(b, d, ZZ, 0, 16, 0) < 0) return -1;
    for (int i = 0; i < 16 && ac; i++) if (cbp >> (i / 4) & 1) { int32_t *k = c[whole ? i : CELL[i]]; if ((t == 8 || t == 33) && S.q < 24) { if (list(b, k, ALT, 0, 8, 1) < 0 || list(b, k, ALT, 8, 16, 1) < 0) return -1; } else if (list(b, k, ZZ, whole, 16, 0) < 0) return -1; }
    if (cbp > 15) for (int i = 0; i < 2; i++) if (list(b, e[i], 0, 0, 4, 2) < 0) return -1; if (cbp > 31) for (int i = 16; i < 24; i++) if (list(b, c[i], ZZ, 1, 16, 0) < 0) return -1;
    if (whole) { int32_t k[16]; ZERO(k, sizeof(k)); if (big(o, st, mode, up, left) < 0) return -1; /* (the sixteen middles have their own transform: on a picture of 0, at 1538 each) */
        { int32_t t[16]; for (int i = 0; i < 4; i++) { const int32_t *s = d + i * 4; const int32_t a = 13 * (s[0] + s[2]), e = 13 * (s[0] - s[2]), f = 7 * s[1] - 17 * s[3], h = 17 * s[1] + 7 * s[3]; t[i * 4] = a + h; t[i * 4 + 1] = e + f; t[i * 4 + 2] = e - f; t[i * 4 + 3] = a - h; }
          for (int i = 0; i < 4; i++) { const int32_t *s = t + i; const int32_t a = 13 * (s[0] + s[8]), e = 13 * (s[0] - s[8]), f = 7 * s[4] - 17 * s[12], h = 17 * s[4] + 7 * s[12], v[4] = { a + h, e + f, e - f, a - h }; for (int j = 0; j < 4; j++) k[j * 4 + i] = (int32_t)((uint32_t)v[j] * STEP[S.q] + 0x80000) >> 20; } }
        for (int i = 0; i < 16; i++) add(o + i / 4 * 4 * st + i % 4 * 4, st, c[i], STEP[S.q], 169u * 1538u * (uint32_t)k[i]); }
    else for (int i = 0; i < 16; i++) { const int k = CELL[i]; uint8_t *u = o + k / 4 * 4 * st + k % 4 * 4; if (t == 8 && small(u, st, way[k], k > 3 || up, k & 3 || left) < 0) return -1; if (t == 33) flat(u, st, 4, 128); if (cbp >> (i / 4) & 1) add(u, st, c[k], STEP[S.q], 0); }
    for (int p = 1; p < 3; p++) { const int l = st >> 1, *s = e[p - 1], v[4] = { s[0] + s[1] + s[2] + s[3], s[0] - s[1] + s[2] - s[3], s[0] + s[1] - s[2] - s[3], s[0] - s[1] - s[2] + s[3] }; uint8_t *u = plane(S.cur, p) + my * 8 * l + mx * 8;
        if (t == 33) flat(u, l, 8, 128); else if (t >= 8) { const int up = my > 0, left = mx > 0; /* (also across the parts of a picture, unlike above) */ int q[4]; for (int i = 0; i < 4; i++) { const uint8_t *a = u + (i & 1) * 4, *f = u + (i >> 1) * 4 * l; const int A = up ? even(a - l, 1, 4) : 0, L = left ? even(f - 1, l, 4) : 0; /* above and left; the two off the corner prefer one of them */
                q[i] = i == 1 && up ? (A + 2) >> 2 : i == 2 && left ? (L + 2) >> 2 : up && left ? (A + L + 4) >> 3 : up || left ? (A + L + 2) >> 2 : 128; } for (int i = 0; i < 4; i++) flat(u + (i >> 1) * 4 * l + (i & 1) * 4, l, 4, q[i]); }
        if (cbp > 15) for (int i = 0; i < 4; i++) { const uint32_t q = STEP[CQ[S.q]]; add(u + (i >> 1) * 4 * l + (i & 1) * 4, l, c[12 + p * 4 + i], q, 169u * (uint32_t)((int32_t)(q * (uint32_t)v[i]) / 2)); } }
    return 0;
}

int svq3_open(int w, int h, const uint8_t *s, size_t n, void *(*keep)(size_t))
{
    Bits b; size_t at = 0; ZERO(&S, sizeof(S)); S.w = w; S.h = h; S.mw = (w + 15) >> 4; S.mh = (h + 15) >> 4; if (w < 1 || h < 1 || w > 8190 || h > 8190) return -1; S.st = S.mw * 16; S.half = S.third = S.late = 1;
    while (at + 8 < n && RB32(s + at) != 0x53455148) at++; /* "SEQH": what the file says about all of it */
    if (at + 8 < n) { static const uint16_t W[7] = { 160, 128, 176, 352, 704, 240, 320 }, H[7] = { 120, 96, 144, 288, 576, 180, 240 }; size_t k = RB32(s + at + 4); int c, x, y; if (k > n - at - 8) k = n - at - 8; bits(&b, s + at + 8, (int)k); c = get(&b, 3); x = c == 7 ? (int)get(&b, 12) : W[c]; y = c == 7 ? (int)get(&b, 12) : H[c];
        if ((x + 15) >> 4 != S.mw || (y + 15) >> 4 != S.mh) return -1; S.half = get(&b, 1); S.third = get(&b, 1); get(&b, 4); S.late = !get(&b, 1); get(&b, 1); while (get(&b, 1)) { get(&b, 8); if (b.left < 0) return -1; } if (get(&b, 1)) return -1; } /* (a watermark hides the codes) */
    { const size_t mb = (size_t)S.mw * S.mh; S.whole = mb * 384; for (int i = 0; i < 3; i++) { S.s[i].d = keep(S.whole); S.s[i].mv = keep(mb * 16 * sizeof(Mv)); S.s[i].part = keep(mb); } S.back = keep(mb * 16 * sizeof(Mv)); S.map = keep(mb * 16); S.made = keep((size_t)w * h + 2 * (size_t)((w + 1) >> 1) * ((h + 1) >> 1)); }
    S.cur = S.s; S.past = S.s + 1; S.next = S.s + 2; return 0;
}
static int show(const Shot *s) { uint8_t *o = S.made; for (int p = 0; p < 3; p++) { const int w = p ? (S.w + 1) >> 1 : S.w, h = p ? (S.h + 1) >> 1 : S.h; const uint8_t *a = plane(s, p); for (int y = 0; y < h; y++, o += w, a += S.st >> (p > 0)) CPY(o, a, w); } S.out = s->id; return 1; }
int svq3_last(void) { if (!S.held) return 0; S.held = 0; return show(S.next); }
/* the head of a part of a picture. s: where it begins, moved on behind it. -1: there is none */
static int slice(Bits *b, uint8_t **s, const uint8_t *e, int at)
{
    uint8_t *p = *s; int k, l = 0, t, num, q; if (p >= e) return -1; k = p[0] >> 5 & 3; if (((p[0] & 0x9f) != 1 && (p[0] & 0x9f) != 2) || !k || e - p <= k) return -1; for (int i = 1; i <= k; i++) l = l << 8 | p[i]; if (l < k || l > e - p - 1 - k) return -1; *s = p + 1 + k + l;
    for (int i = 0; i < k - 1; i++) p[2 + i] = p[2 + l + i]; /* (its first bytes stand at its end) */ bits(b, p + 2, l); t = uc(b); if (t > 2) return -1; if ((p[0] & 31) == 2) { int n = 6; const int all = S.mw * S.mh; while (all > 1 << n) n++; get(b, n); } else get(b, 1);
    num = get(b, 8); q = get(b, 5); S.each = get(b, 1); get(b, 1); get(b, 1); get(b, 2); while (get(b, 1)) { get(b, 8); if (b->left < 0) return -1; } if (b->left < 0) return -1; S.q = q; if (at) return t == S.type ? 0 : -1;
    S.type = t; S.num = num; return 0;
}
int svq3(uint8_t *s, size_t n, int id)
{
    Bits b; const uint8_t *e = s + n; const int all = S.mw * S.mh; int k = 0; if (!S.made) return -1; S.lost = 0; if (!n || slice(&b, &s, e, 0) < 0) return -1; if (S.type != 2 && !S.have) return -1;
    if (S.type == 1) { S.num = (S.num - S.was) & 255; if (S.have < 2) return 0; if (!S.num || S.num >= S.gap) return -1; }
    else { Shot *t = S.past; S.past = S.next; S.next = t; S.was = S.mark; S.mark = S.num; S.gap = (S.mark - S.was) & 255; }
    ZERO(S.map, (size_t)all * 16); for (;;) { const int x = k % S.mw, y = k / S.mw; if (macro(&b, x, y) < 0) break; if (++k == all) break;
        if (b.left < 8 && (b.left <= 0 || !(fill(&b), b.v >> (64 - b.left)))) { if (b.left < 0 || slice(&b, &s, e, k) < 0) break; ZERO(S.map, (size_t)all * 16); } }
    if (k < all) { S.lost = 1; if (!S.have) return -1; for (; k < all; k++) for (int p = 0; p < 3; p++) { const int w = p ? 8 : 16, l = S.st >> (p > 0); const size_t at = (size_t)(k / S.mw) * w * l + k % S.mw * w; for (int y = 0; y < w; y++) CPY(plane(S.cur, p) + at + y * l, plane(S.past, p) + at + y * l, w); if (!p) { S.cur->part[k] = 0; marks(k / S.mw * 4 * S.mw * 4 + k % S.mw * 4, 0, 1, 0); } } }
    S.cur->id = id; if (S.type == 1) return show(S.cur); { Shot *t = S.cur; S.cur = S.next; S.next = t; } if (S.have < 2) S.have++; if (!S.late) return show(S.next); { const int r = S.held; S.held = 1; return r ? show(S.past) : 0; }
}
uint8_t *svq3_made(int *id, int *bad, int *tall) { *id = S.out; *bad = S.lost; *tall = 0; return S.made; }
