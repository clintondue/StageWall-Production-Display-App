/* CineForm (GoPro CineForm HD, .mov and .avi), for StageWall's own converter: written after what GoPro has published about it. Copyright (C) 2026 Clinton Due.
 * A frame is a list of words with a number each (16 + 16 bits), and between them what is left of the picture after three times taking the difference of neighbours
 * (wavelets): a tiny picture, and for each size the differences across, down and both. Two frames can also lie together in the first one, as their sum and their difference.
 * 10 bits YUV 4:2:2, or 12 bits RGB with or without transparency. shortcut: no raw pictures of a camera (Bayer) and no frames that aren't packed: refused, when someone has one */
#include "own.h"
#include "cfhd_tables.h"

typedef struct { int w, h; int16_t *b[4]; } Wave; /* the bands: the smaller picture, differences across, down, both */
typedef struct { int kind, w, h, show, form, bits, group, laced, second, color; } Head; /* form: 1 YUV, 3 RGB, 4 RGB and transparency */
static uint32_t BOOK[2][268]; static uint16_t FAST[2][4096]; static int16_t CUBE[256], OLD[256]; static int built;
static void build(void)
{
    if (built) return; built = 1;
    for (int k = 0; k < 2; k++) { const uint16_t (*t)[2] = k ? CODES : OLDCODES; const int n = k ? (int)(sizeof(CODES) / 4) : (int)(sizeof(OLDCODES) / 4); uint32_t c = 0; for (int i = 0; i < n; i++) { const int l = t[i][0]; BOOK[k][i] = c; if (l <= 12) for (uint32_t j = 0; j < 1u << (12 - l); j++) FAST[k][(c >> 20) + j] = i + 1; c += 1u << (32 - l); } }
    for (int i = 0; i < 256; i++) { int v = i; CUBE[i] = i + (int)((int64_t)i * i * i * 768 >> 24); if (v >= 40) { if (v >= 54) v = (v - 54) * 4 + 54; v = (v - 40) * 4 + 40; } OLD[i] = v; }
}

/* the differences of one band. Returns how many bytes they take, −1: damaged */
static ptrdiff_t band(const uint8_t *s, size_t n, int book, int q, int diff, int16_t *o, int w, int h, const uint8_t *peak, size_t peaks, int level)
{
    const int k = book > 0; const uint16_t (*t)[2] = k ? CODES : OLDCODES; const int N = k ? (int)(sizeof(CODES) / 4) : (int)(sizeof(OLDCODES) / 4); const int wide = (w + 7) & ~7; const size_t all = (size_t)wide * h; size_t at = 0, x0 = 0, y0 = 0, p = 0; uint64_t v = 0; int have = 0;
    ZERO(o, (size_t)w * h * 2); /* (its lines are filled up to eights) */
    for (;;) {
        while (have <= 56) { v |= (uint64_t)(p < n ? s[p] : 0) << (56 - have); p++; have += 8; } if (p > n + 16) return -1;
        { const uint32_t top = (uint32_t)(v >> 32); int i = FAST[k][top >> 20], c; if (i) i--; else { int a = 0, b = N; while (b - a > 1) { const int m = (a + b) >> 1; if (BOOK[k][m] <= top) a = m; else b = m; } i = a; }
            c = t[i][1]; v <<= t[i][0]; have -= t[i][0]; if (c == 0) { at++; continue; } if (c > 265) { if (c > 266) return -1; break; } if (c > 255) { at += RUNS[c - 256]; continue; }
            { const int neg = v >> 63; int x = book == 1 ? CUBE[c] : book ? c : OLD[c]; v <<= 1; have--; x *= q; if (neg) x = -x; if (level && (x > level || x < -level) && peaks >= 2) { x = (int16_t)(peak[0] | peak[1] << 8); peak += 2; peaks -= 2; } if (at < all) { while (at >= (y0 + 1) * wide) y0++; x0 = at - y0 * wide; if (x0 < (size_t)w) o[y0 * w + x0] = x < -32768 ? -32768 : x > 32767 ? 32767 : x; } at++; } } }
    if (diff) for (int y = 0; y < h; y++) { int16_t *l = o + (size_t)y * w; for (int x = 1; x < w; x++) l[x] += l[x - 1]; }
    return (ptrdiff_t)(((p - have / 8) + 3) & ~(size_t)3);
}
static inline int fit(int v) { return v < -32768 ? -32768 : v > 32767 ? 32767 : v; }
/* two lines and their differences, across → one line twice as long. up: how far the numbers were moved down before */
static void across(const int16_t *l, const int16_t *d, int w, int16_t *o, int up)
{
#define TWO(e, f, x) { const int a_ = (e), b_ = (f); o[2 * (x)] = fit(up ? (a_ + d[x]) * (1 << up) >> 1 : (a_ + d[x]) >> 1); o[2 * (x) + 1] = fit(up ? (b_ - d[x]) * (1 << up) >> 1 : (b_ - d[x]) >> 1); }
    if (w < 3) { for (int x = 0; x < w; x++) TWO(l[x], l[x], x); return; }
    TWO((11 * l[0] - 4 * l[1] + l[2] + 4) >> 3, (5 * l[0] + 4 * l[1] - l[2] + 4) >> 3, 0);
    for (int x = 1; x < w - 1; x++) TWO(((l[x - 1] - l[x + 1] + 4) >> 3) + l[x], ((l[x + 1] - l[x - 1] + 4) >> 3) + l[x], x);
    TWO((5 * l[w - 1] + 4 * l[w - 2] - l[w - 3] + 4) >> 3, (11 * l[w - 1] - 4 * l[w - 2] + l[w - 3] + 4) >> 3, w - 1);
}
/* the same down, for a line of the smaller picture: its two lines (a: the picture, c: what differs) */
static void down(const int16_t *p, const int16_t *d, int w, int h, int y, int16_t *a, int16_t *b)
{
    const int16_t *m = p + (size_t)y * w; d += (size_t)y * w;
    if (h < 3) { for (int x = 0; x < w; x++) { a[x] = (m[x] + d[x]) >> 1; b[x] = (m[x] - d[x]) >> 1; } return; }
    if (!y || y == h - 1) { const ptrdiff_t s = y ? -w : w; for (int x = 0; x < w; x++) { const int e = (11 * m[x] - 4 * m[x + s] + m[x + 2 * s] + 4) >> 3, f = (5 * m[x] + 4 * m[x + s] - m[x + 2 * s] + 4) >> 3; a[x] = fit(((y ? f : e) + d[x]) >> 1); b[x] = fit(((y ? e : f) - d[x]) >> 1); } return; }
    for (int x = 0; x < w; x++) { const int g = m[x - w] - m[x + w]; a[x] = fit((((g + 4) >> 3) + m[x] + d[x]) >> 1); b[x] = fit((((4 - g) >> 3) + m[x] - d[x]) >> 1); }
}
static void grow(const Wave *W, int16_t *o, ptrdiff_t st, int up, int laced, int16_t *t)
{
    const int w = W->w, h = W->h; int16_t *a = t, *b = t + w, *c = t + 2 * w, *e = t + 3 * w;
    for (int y = 0; y < h; y++, o += 2 * st) {
        if (laced) { const size_t i = (size_t)y * w; int16_t *p = t + 4 * w, *q = p + 2 * w; across(W->b[0] + i, W->b[1] + i, w, p, 0); across(W->b[2] + i, W->b[3] + i, w, q, 0); for (int x = 0; x < 2 * w; x++) { o[x] = fit((p[x] - q[x]) >> 1); o[st + x] = fit((p[x] + q[x]) >> 1); } continue; }
        down(W->b[0], W->b[2], w, h, y, a, b); down(W->b[1], W->b[3], w, h, y, c, e); across(a, c, w, o, up); across(b, e, w, o + st, up);
    }
}

static int word(const uint8_t *s, int *v) { const int t = (int16_t)RB16(s); *v = RB16(s + 2); return t < 0 ? -t : t; }
static int head(const uint8_t *s, size_t n, Head *H)
{
    int chans = 0; ZERO(H, sizeof(*H)); H->bits = 10; H->laced = 1; if (n > 3 && RB32(s) == 0x10007) return -1; /* (what holds for the whole video, no picture) */ H->group = 1; for (size_t p = 0; p + 4 <= n;) { int v, t = word(s + p, &v); p += 4;
        if (t == 1) { if (!H->kind) H->kind = v; } else if (t == 2) p += (size_t)v * 4; else if (t == 11) H->group = v; else if (t == 12) chans = v; else if (t == 20) H->w = v; else if (t == 21) H->h = v; else if (t == 85) H->show = v; else if (t == 70) H->bits = v; else if (t == 84) H->form = v; else if (t == 91) H->color = v; else if (t == 68) H->laced = !(v & 1);
        else if ((t & 0xff00) == 0x2300) return -1; else if (t & 0x4000) p += 4 * (size_t)(t & 0x2000 ? (t & 255) << 16 | v : v); else if (t == 4 || t == 55) break; }
    if (H->kind == 1) { H->second = 1; return 0; } if (!H->form) H->form = chans == 3 ? 1 : chans == 4 ? 4 : 0; if (H->form == 4 && chans == 3) H->form = 3;
    if (H->w < 16 || H->h < 16 || H->w > 16384 || H->h > 16384 || (H->form != 1 && H->form != 3 && H->form != 4) || chans != (H->form == 4 ? 4 : 3) || (H->bits != 8 && H->bits != 10 && H->bits != 12)) return -1; return 0;
}
static Pic held; static int16_t *after; static size_t held_n, after_n; /* the second picture of a pair waits here */
int cfhd_two(const uint8_t *s, size_t n) { Head H; return head(s, n, &H) < 0 ? -1 : H.group > 1; }
int cfhd_head(const uint8_t *s, size_t n, Pic *p)
{
    Head H; if (head(s, n, &H) < 0) return -1; if (H.second) { if (!held_n) return -1; *p = held; return 0; }
    p->w = H.w; p->h = H.show > 0 && H.show <= H.h ? H.show : H.h; p->bits = H.form == 1 ? 10 : 12; p->rgb = H.form != 1; p->sx = H.form == 1; p->alpha = H.form == 4; p->full = p->rgb; p->matrix = p->rgb ? 0 : H.color & 1 ? 6 : H.color & 2 ? 1 : 0; return 0;
}
static size_t whole(const Pic *p) { return (size_t)(p->w + (p->sx ? (p->w + 1) >> 1 << 1 : 2 * p->w) + (p->alpha ? p->w : 0)) * p->h; }
/* room for the second picture of a pair: from the caller, as it stays from frame to frame */
void cfhd_ready(void *p, size_t bytes) { after = p; after_n = bytes; held_n = 0; }
int cfhd(const uint8_t *s, size_t n, Pic *p, void *(*room)(size_t))
{
    static const uint8_t W1[10] = { 2, 2, 2, 2, 1, 1, 1, 0, 0, 0 }, B1[10] = { 0, 1, 2, 3, 1, 2, 3, 1, 2, 3 }, W2[17] = { 5, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 1, 1, 1, 0, 0, 0 }, B2[17] = { 0, 1, 2, 3, 1, 2, 3, 0, 1, 2, 3, 1, 2, 3, 1, 2, 3 };
    Head H; Wave W[4][6]; int up[8] = { 0 }, bad = 0, ch = 0, bw = 0, bh = 0, sub = 0, enc = 3, q = 1, book = 0, diff = 0, lw = 0, lh = 0, level = 0; size_t po = 0; const uint8_t *peak = 0; build(); if (head(s, n, &H) < 0) return -1;
    const int chans = H.form == 4 ? 4 : 3, two = H.group > 1, order[2][4] = { { 0, 2, 1, 3 }, { 1, 0, 2, 3 } }; const int *to = order[H.form != 1];
    if (two && (!after || whole(p) * 2 > after_n)) return -1; if (H.second) { for (int c = 0; c < (p->alpha ? 4 : 3); c++) { const int w = c && c < 3 && p->sx ? (p->w + 1) >> 1 : p->w; size_t i = 0; for (int k = 0; k < c; k++) i += (size_t)(k && k < 3 && p->sx ? (p->w + 1) >> 1 : p->w) * p->h; for (int y = 0; y < p->h; y++) CPY(p->d[c] + y * p->st[c], (uint16_t *)after + i + (size_t)y * w, w * 2); } held_n = 0; return 0; }
    if (H.bits >= 10) { if (two) { up[4] = 2; if (H.bits > 10) { up[3] = up[4] = up[5] = 2; } else { up[3] = 0; } } else { up[1] = 2; if (H.bits > 10) up[2] = 2; } }
    ZERO(W, sizeof(W)); for (int c = 0; c < chans; c++) { const int half = H.form == 1 && c; int w = (half ? H.w / 2 : H.w), h = H.h; for (int i = 0; i < (two ? 6 : 3); i++) { const int lev = two ? (const int[]){ 1, 1, 1, 2, 2, 3 }[i] : i + 1; Wave *k = &W[c][i]; k->w = w >> lev; k->h = h >> lev; if (k->w < 1 || k->h < 1) return -1; for (int j = two && i == 2 ? 2 : 0; j < 4; j++) { k->b[j] = room((size_t)k->w * k->h * 2 + 64); ZERO(k->b[j], (size_t)k->w * k->h * 2); } if (two && i == 2) { k->b[0] = room((size_t)k->w * k->h * 2 + 64); k->b[1] = room((size_t)k->w * k->h * 2 + 64); } } }
    int seen = 0; for (size_t at = 0; at + 4 <= n;) { int v; const int t = word(s + at, &v); at += 4;
        if (t == 1 && v == 3) ch++; else if (t == 62) { if (v < chans) ch = v; } else if (t == 2) at += (size_t)v * 4; else if (t == 27) lw = v; else if (t == 28) lh = v; else if (t == 49) bw = v; else if (t == 50) bh = v; else if (t == 51) sub = v; else if (t == 52) enc = v; else if (t == 53) q = v;
        else if (t == 72) { book = v & 15; diff = v >> 4 & 1; } else if (t == 75) { po = (po & ~(size_t)0xffff) | v; peak = s + at; level = 0; } else if (t == 76) { po = (po & 0xffff) | (size_t)v << 16; level = 0; } else if (t == 74) { level = v; if (peak && po <= (size_t)(s + n - peak)) peak += po; else level = 0; }
        else if (t == 83) { for (int i = 0; i < 8; i++) up[i] = v >> (14 - 2 * i) & 3; }
        else if (t == 4 && v == 0x0f0f) { Wave *k; if (ch >= chans) return -1; k = &W[ch][two ? 5 : 2]; if (lw != k->w || lh != k->h || at + (size_t)lw * lh * 2 > n) return -1; { int16_t *o = k->b[0]; for (size_t i = 0; i < (size_t)lw * lh; i++) { const int x = RB16(s + at + i * 2); o[i] = x > 32767 ? 32767 : x; } } at += ((size_t)lw * lh * 2 + 3) & ~(size_t)3; seen++; }
        else if (t == 55) { if (sub >= (two ? 17 : 10)) continue; if (ch >= chans) return -1; { Wave *k = &W[ch][two ? W2[sub] : W1[sub]]; int16_t *o = k->b[two ? B2[sub] : B1[sub]]; if (bw != k->w || bh != k->h) return -1;
                if (enc == 3) { const ptrdiff_t m = book > 2 ? -1 : band(s + at, n - at, book, q, diff, o, bw, bh, peak, peak ? (size_t)(s + n - peak) : 0, level); if (m < 0) { bad += bw * bh; while (at + 4 <= n && RB32(s + at) != 0x00380000) at += 4; } else at += m; }
                else if (enc == 4) { if (at + (size_t)bw * bh * 2 > n) return -1; for (size_t i = 0; i < (size_t)bw * bh; i++) o[i] = fit((int16_t)RB16(s + at + i * 2) * q); at += ((size_t)bw * bh * 2 + 3) & ~(size_t)3; } else return -1; } book = diff = level = 0; peak = 0; seen++; }
        else if (t < 0x2000 || !(t & 0x4000)) continue; else at += 4 * (size_t)(t & 0x2000 ? (t & 255) << 16 | v : v); }
    if (seen < chans) return -1;
    for (int c = 0; c < chans; c++) {
        Wave *w = W[c]; int16_t *t = room((size_t)H.w * 16 + 256), *o; const int cw = w[0].w * 2; const ptrdiff_t st = cw;
        if (two) { grow(&w[5], w[4].b[0], w[4].w, up[5], 0, t); grow(&w[4], w[2].b[0], w[2].w, up[4], 0, t); grow(&w[3], w[2].b[1], w[2].w, up[3], 0, t); for (size_t i = 0; i < (size_t)w[2].w * w[2].h; i++) { const int a = w[2].b[0][i], d = w[2].b[1][i]; w[0].b[0][i] = fit((a - d) >> 1); w[1].b[0][i] = fit((a + d) >> 1); } }
        else { grow(&w[2], w[1].b[0], w[1].w, up[2], 0, t); grow(&w[1], w[0].b[0], w[0].w, up[1], 0, t); }
        o = room((size_t)cw * w[0].h * 4 + 64); for (int f = 0; f <= two; f++) { grow(&w[f], o, st, up[0], H.laced, t); { const int P = to[c], most = (1 << p->bits) - 1, pw = c && p->sx ? (p->w + 1) >> 1 : p->w; uint16_t *d; ptrdiff_t ds; if (f) { size_t i = 0; if (!c) { held = *p; held_n = whole(p); } for (int k = 0; k < P; k++) i += (size_t)(k && k < 3 && p->sx ? (p->w + 1) >> 1 : p->w) * p->h; d = (uint16_t *)after + i; ds = pw; } else { d = p->d[P]; ds = p->st[P]; }
            for (int y = 0; y < p->h; y++) for (int x = 0; x < pw; x++) { int v = o[y * st + x]; if (P == 3) v = (v - 256) * 9400 >> 13; /* (the ends of transparency were moved inwards) */ d[y * ds + x] = v < 0 ? 0 : v > most ? most : v; } } }
    }
    return bad;
}
