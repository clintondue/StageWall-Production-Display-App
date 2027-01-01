/* Sorenson Video 1 (old QuickTime films), for StageWall's own converter. Written after OxideAV svq's description of the format (MIT, Karpeles Lab Inc.: the tables are from
 * there). Copyright (C) 2027 Clinton Due. Every block is the one before (or nothing), a brightness, and up to six of sixteen stored shapes; the colours have a quarter of the size */
#include "own.h"
#include "own_wave.h"
#include "own_vlc.h"
#include "svq1_tables.h"
#define CL(v) ((v) < 0 ? 0 : (v) > 255 ? 255 : (v))
typedef struct { int8_t x, y; } Mv;
static struct { int w, h, aw[2], ah[2], have, out, lost; size_t whole; uint8_t *cur, *past, *made; Mv *mv; } Q;
static Vlc KINDS, MOVE, ALONE, ADD, MANY[2][6]; static int ready;
static const uint8_t SIZE[6][2] = { { 4, 2 }, { 4, 4 }, { 8, 4 }, { 8, 8 }, { 16, 8 }, { 16, 16 } }; static const uint16_t BOOK[4][2] = { { 21504, 22272 }, { 18432, 19968 }, { 12288, 15360 }, { 0, 6144 } };

int svq1_open(int w, int h, void *(*keep)(size_t))
{
    ZERO(&Q, sizeof(Q)); if (w < 4 || h < 4 || w > 4095 || h > 4095) return -1; Q.w = w; Q.h = h; for (int i = 0; i < 2; i++) { Q.aw[i] = ((i ? w / 4 : w) + 15) & ~15; Q.ah[i] = ((i ? h / 4 : h) + 15) & ~15; }
    Q.whole = (size_t)Q.aw[0] * Q.ah[0] + 2 * (size_t)Q.aw[1] * Q.ah[1]; Q.cur = keep(Q.whole); Q.past = keep(Q.whole); Q.mv = keep((size_t)Q.aw[0] * Q.ah[0] / 64 * sizeof(Mv)); Q.made = keep((size_t)w * h + 2 * (size_t)((w + 1) / 2) * ((h + 1) / 2));
    if (!ready) { vlc(&KINDS, S_KIND, 4); vlc(&MOVE, S_MOVE, 64); vlc(&ALONE, S_ALONE, 256); vlc(&ADD, S_ADD, 512); for (int i = 0; i < 12; i++) vlc(&MANY[i / 6][5 - i % 6], S_MANY[i / 6][i % 6], 8); ready = 1; } return 0;
}
static int shapes(Bits *b, uint8_t *o, int st, int add) /* one 16 x 16 block, from big parts to small ones */
{
    uint8_t at[2][32][2] = { { { 0, 0 } } }; int n = 1;
    for (int l = 5; l >= 0 && n; l--) { const int w = SIZE[l][0], h = SIZE[l][1]; int more = 0; uint8_t (*now)[2] = at[!(l & 1)], (*next)[2] = at[l & 1];
        for (int i = 0; i < n; i++) { const int x = now[i][0], y = now[i][1]; uint8_t *d = o + y * st + x;
            if (l && get(b, 1)) { for (int k = 0; k < 2; k++, more++) { next[more][0] = x + (l & 1 ? 0 : k * w / 2); next[more][1] = y + (l & 1 ? k * h / 2 : 0); } continue; }
            { const int k = code(b, &MANY[add][l]) - 1; int m; int16_t v[256]; const int8_t *s; if (b->left < 0 || k > 0 && l > 3) return -1; if (k < 0) { if (!add) for (int j = 0; j < h; j++) ZERO(d + j * st, w); continue; }
              m = add ? code(b, &ADD) - 256 : code(b, &ALONE); if (b->left < 0) return -1; for (int j = 0; j < w * h; j++) v[j] = m;
              for (int j = 0; j < k; j++) { s = S_BOOK + BOOK[l][add] + (j * 16 + get(b, 4)) * w * h; for (int e = 0; e < w * h; e++) v[w == 4 ? e : ((e >> 5) * 4 + (e >> 2 & 3)) * 8 + (e >> 4 & 1) * 4 + (e & 3)] += s[e]; }
              for (int j = 0; j < h; j++) for (int e = 0; e < w; e++) { const int a = (add ? d[j * st + e] : 0) + v[j * w + e]; d[j * st + e] = CL(a); } } }
        n = more; }
    return 0;
}
static int mid(int a, int b, int c) { const int l = a < b ? a : b, h = a < b ? b : a; return c < l ? l : c > h ? h : c; }
static int moved(Bits *b, Mv *o, Mv l, Mv t, Mv r) { const int x = code(b, &MOVE) - 32 + mid(l.x, t.x, r.x), y = code(b, &MOVE) - 32 + mid(l.y, t.y, r.y); o->x = (int8_t)(x << 2) >> 2; o->y = (int8_t)(y << 2) >> 2; return b->left < 0 ? -1 : 0; }
static void from(uint8_t *o, const uint8_t *past, int w, int h, int x, int y, int n, Mv v) /* n x n points from the picture before, half a point exact */
{
    const int ax = -2 * x, bx = 2 * (w - x - n), ay = -2 * y, by = 2 * (h - y - n), mx = v.x < ax ? ax : v.x > bx ? bx : v.x, my = v.y < ay ? ay : v.y > by ? by : v.y, r = mx & 1, u = (my & 1) * w; const uint8_t *s = past + (y + (my >> 1)) * w + x + (mx >> 1); o += y * w + x;
    for (int j = 0; j < n; j++, o += w, s += w) { if (r && u) for (int i = 0; i < n; i++) o[i] = (s[i] + s[i + 1] + s[i + u] + s[i + u + 1] + 2) >> 2; else if (r || u) for (int i = 0; i < n; i++) o[i] = (s[i] + s[i + r + u] + 1) >> 1; else CPY(o, s, n); }
}
static int plane(Bits *b, uint8_t *o, const uint8_t *past, int w, int h, int alone)
{
    const int gw = w / 8; const Mv z = { 0, 0 }; if (!alone) ZERO(Q.mv, (size_t)gw * (h / 8) * sizeof(Mv));
    for (int y = 0; y < h; y += 16) for (int x = 0; x < w; x += 16) { uint8_t *d = o + (size_t)y * w + x; const int k = alone ? 2 : code(b, &KINDS); if (b->left < 0) return -1; if (k == 3) continue; /* (stays as it was) */
        if (k == 2) { if (shapes(b, d, w, 0) < 0) return -1; continue; }
        { Mv *m = Q.mv + (size_t)(y / 8) * gw + x / 8, l = x ? m[-1] : z, t = y ? m[-gw] : l, r = y ? x + 16 < w ? m[2 - gw] : z : l;
          if (!k) { if (moved(b, m, l, t, r) < 0) return -1; m[1] = m[gw] = m[gw + 1] = m[0]; from(o, past, w, h, x, y, 16, m[0]); }
          else { if (moved(b, m, l, t, r) < 0 || moved(b, m + 1, m[0], y ? m[1 - gw] : m[0], y ? r : m[0]) < 0 || moved(b, m + gw, x ? m[gw - 1] : z, m[0], m[1]) < 0 || moved(b, m + gw + 1, m[gw], m[1], m[0]) < 0) return -1; for (int i = 0; i < 4; i++) from(o, past, w, h, x + (i & 1) * 8, y + (i >> 1) * 8, 8, m[(i >> 1) * gw + (i & 1)]); }
          if (shapes(b, d, w, 1) < 0) return -1; } }
    return 0;
}
static void show(void) /* the colours from a quarter of the size to half of it, without steps */
{
    uint8_t *o = Q.made; const uint8_t *s = Q.cur; for (int y = 0; y < Q.h; y++, o += Q.w) CPY(o, s + (size_t)y * Q.aw[0], Q.w); s += (size_t)Q.aw[0] * Q.ah[0];
    for (int p = 0; p < 2; p++, s += (size_t)Q.aw[1] * Q.ah[1]) for (int y = 0; y < (Q.h + 1) / 2; y++) { const int top = Q.h / 4 - 1, far = Q.w / 4 - 1; int a = y >> 1, c = a + (y & 1 ? 1 : -1); a = a > top ? top : a; c = c < 0 ? 0 : c > top ? top : c;
        { const uint8_t *l = s + (size_t)a * Q.aw[1], *k = s + (size_t)c * Q.aw[1]; for (int x = 0; x < (Q.w + 1) / 2; x++) { int e = x >> 1, f = e + (x & 1 ? 1 : -1); e = e > far ? far : e; f = f < 0 ? 0 : f > far ? far : f; *o++ = (9 * l[e] + 3 * l[f] + 3 * k[e] + k[f] + 8) >> 4; } } }
}
int svq1(uint8_t *s, size_t n, int id)
{
    static const uint16_t W[7] = { 160, 128, 176, 352, 704, 240, 320 }, H[7] = { 120, 96, 144, 288, 576, 180, 240 }; Bits b; int c, kind; uint8_t *o = Q.cur; if (!Q.made) return -1;
    if (n) { if (n < 6) return -1; c = s[0] << 14 | s[1] << 6 | s[2] >> 2; if (!(c & 0x60) || c & ~0x7f) return -1;
        if (c != 32) { uint8_t t[16]; if (n < 36) return -1; for (int i = 0; i < 16; i++) t[i] = s[4 + (i ^ 2)] ^ s[4 + (7 - i / 4) * 4 + i % 4]; CPY(s + 4, t, 16); } /* (the beginning is hidden) */
        bits(&b, s, (int)n); get(&b, 30); kind = get(&b, 2); if (kind == 3 || kind && !Q.have) return -1;
        if (!kind) { int i, w, h; if (c == 0x50 || c == 0x60) get(&b, 16); if ((c ^ 0x10) >= 0x50) for (i = get(&b, 8); i; i--) get(&b, 8);
            get(&b, 5); i = get(&b, 3); w = i == 7 ? (int)get(&b, 12) : W[i]; h = i == 7 ? (int)get(&b, 12) : H[i]; if ((w + 15) >> 4 != Q.aw[0] >> 4 || (h + 15) >> 4 != Q.ah[0] >> 4) return -1; }
        if (get(&b, 1)) { get(&b, 2); if (get(&b, 2)) return -1; } if (get(&b, 1)) { get(&b, 8); while (get(&b, 1) && b.left > 0) get(&b, 8); } if (b.left < 0) return -1;
        Q.lost = 0; if (Q.have) CPY(Q.cur, Q.past, Q.whole); /* (what stays, and what a damaged one can't say) */
        for (int p = 0; p < 3 && !Q.lost; p++) { const int i = p > 0; if (plane(&b, o, Q.past + (o - Q.cur), Q.aw[i], Q.ah[i], !kind) < 0) { Q.lost = 1; if (!Q.have) return -1; } o += (size_t)Q.aw[i] * Q.ah[i]; }
        show(); if (kind < 2) { uint8_t *t = Q.cur; Q.cur = Q.past; Q.past = t; Q.have = 1; } } /* (kind 2: nothing builds on it) */
    else if (!Q.have) return -1;
    Q.out = id; return 1;
}
uint8_t *svq1_made(int *id, int *bad, int *tall) { *id = Q.out; *bad = Q.lost; *tall = 0; return Q.made; }
