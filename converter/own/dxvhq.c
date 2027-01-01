/* DXV 3 in High Quality (Resolume: YCG6, and YG10 with transparency), for StageWall's own converter. Written after the clean-room description of the format
 * of the DXVKit project (github.com/AmritusG/dxvkit, docs/spec/DXV_FORMAT.md, chapters 3, 7 and 8). Copyright (C) 2027 Clinton Due.
 * A picture is planes of BC4 blocks: brightness (and transparency) in full size, two colours in half. They are packed with 18 commands for each block, and
 * those with FSE. The colours come out as Resolume Arena shows them */
#include "own.h"
typedef struct { const uint8_t *p, *e; } In;
static inline int more(const In *b, size_t n) { return (size_t)(b->e - b->p) >= n; }
static inline uint32_t le(const uint8_t *p, int n) { uint32_t v = 0; for (int i = 0; i < n; i++) v |= (uint32_t)p[i] << (8 * i); return v; }

/* the commands of one channel, n of them. → where they end, or 0 */
static const uint8_t *commands(const uint8_t *p, const uint8_t *e, uint8_t *o, uint32_t n)
{
    uint16_t count[256] = { 0 }, next[256], base[1024]; uint8_t sym[1024], take[1024]; if (e - p < 2) return 0;
    if (!(p[0] & 3)) { if ((size_t)(e - p) < (size_t)n + 1) return 0; CPY(o, p + 1, n); return p + 1 + n; }
    if ((p[0] & 3) == 1) { __builtin_memset(o, p[1], n); return p + 2; }
    { uint64_t v; int have = 30, left = 1024, wide = 10, k = 0; if (e - p < 4) return 0; v = le(p, 4) >> 2; p += 4; /* how often each command comes, of 1024 */
      while (left) { int c; if (k > 255) return 0; if (have < wide) { if (e - p < 2) return 0; v |= (uint64_t)le(p, 2) << have; p += 2; have += 16; } c = v & ((1 << wide) - 1); v >>= wide; have -= wide; if (c > left) return 0; count[k++] = c; left -= c; if (left < 1 << (wide - 1)) wide--; } }
    for (int k = 0, t = 0, at = 0; k < 256; k++) for (int c = 0; c < count[k]; c++, t++) { sym[at] = k; at = (at + 641) & 1023; }
    CPY(next, count, sizeof(next)); for (int i = 0; i < 1024; i++) { const int x = next[sym[i]]++, b = 10 - (31 - __builtin_clz(x)); take[i] = b; base[i] = (x << b) - 1024; }
    { uint32_t L, size; int64_t at; int s; if (e - p < 4) return 0; L = le(p, 4); size = L / 8 + (L % 8 > 0); if (size <= 4 || size > (size_t)(e - p)) return 0; at = L;
#define BITS(k) ({ const int k_ = (k); at -= k_; if (at < 0) return 0; const int64_t q_ = at >> 3; uint32_t v_ = 0; for (int i_ = 0; i_ < 3 && q_ + i_ < size; i_++) v_ |= (uint32_t)p[q_ + i_] << (8 * i_); v_ >> (at & 7) & ((1 << k_) - 1); })
      s = BITS(10); for (uint32_t i = 0; i < n; i++) { o[i] = sym[s]; s = base[s] + BITS(take[s]); } return p + size; }
}
/* one channel while its blocks are put together: commands, how often the last block still repeats, and which ends and points came lately */
typedef struct { const uint8_t *op, *oe; uint32_t again; uint8_t ends[256][2], pts[256][3], has[256], hasp[256]; } Chan;
#define HASH(v) ((uint32_t)((v) * 2654435761u) >> 24)
static inline void keepe(Chan *c, const uint8_t *b) { const int h = HASH(le(b, 2)); CPY(c->ends[h], b, 2); c->has[h] = 1; }
static inline void keepi(Chan *c, const uint8_t *b) { const int h = HASH(le(b + 2, 3)); CPY(c->pts[h], b + 2, 3); c->hasp[h] = 1; }
/* block number `at` of a channel, at o; step: from one of its blocks to the next */
static int one(Chan *c, In *in, uint8_t *o, uint32_t at, int step)
{
    const uint8_t *P = o - step, *R = 0, *a = 0; int k;
#define U8 ({ if (!more(in, 1)) return -1; *in->p++; })
#define RAW(d, n) { if (!more(in, n)) return -1; CPY(d, in->p, n); in->p += n; }
#define GROUP(d) { const int h_ = U8; if (!c->hasp[h_]) return -1; CPY(d, c->pts[h_], 3); }
#define BACK { uint32_t d_; if (!more(in, 2)) return -1; d_ = le(in->p, 2) + 1; in->p += 2; if (d_ > at) return -1; R = o - (ptrdiff_t)d_ * step; }
    if (c->again) { c->again--; CPY(o, P, 8); return 0; }
    if (c->op >= c->oe || (k = *c->op++) > 17) return -1;
    if (k < 2) { if (!k) { uint32_t n = U8, m; if (n == 255) do { if (!more(in, 2)) return -1; m = le(in->p, 2); in->p += 2; n += m; } while (m == 65535); c->again = n + 3; } CPY(o, P, 8); return 0; }
    if (k == 2) { BACK CPY(o, R, 8); keepe(c, o); keepi(c, o); return 0; }
    if (k == 3) { RAW(o, 8) keepe(c, o); keepi(c, o); return 0; }
    /* 4 to 7: new ends, 8 to 12: ends from lately, 13 to 17: those of the block before. Then the points, two rows at a time: new ones, from lately, or from a block further back */
    { const int ends = k < 8 ? 0 : k < 13 ? 1 : 2; static const uint8_t HOW[18] = { 0, 0, 0, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4 }; const int how = HOW[k]; uint8_t g[2][3];
      if (ends == 1) { const int h = U8; if (!c->has[h]) return -1; a = c->ends[h]; } else if (ends == 2) a = P;
      if (how == 4) BACK if (how == 1) GROUP(g[0]) if (how == 2) GROUP(g[1]) if (how == 3) { GROUP(g[0]) GROUP(g[1]) }
      if (a) CPY(o, a, 2); else RAW(o, 2)
      if (how == 4) CPY(o + 2, R + 2, 6); else if (how == 3) { CPY(o + 2, g[0], 3); CPY(o + 5, g[1], 3); } else if (how == 1) { CPY(o + 2, g[0], 3); RAW(o + 5, 3) } else if (how == 2) { RAW(o + 2, 3) CPY(o + 5, g[1], 3); } else RAW(o + 2, 6)
      if (!ends) keepe(c, o); if (how == 0 || how == 2 || how == 4) keepi(c, o); return 0; }
}
/* a part: n blocks of one channel or of two. → where it ends, or 0 */
static const uint8_t *part(const uint8_t *s, const uint8_t *e, uint8_t *o, uint32_t n, int two, void *(*room)(size_t))
{
    const int head = two ? 12 : 8, step = two ? 16 : 8; Chan *c = room(2 * sizeof(Chan)); In in; const uint8_t *z; uint32_t off, m[2] = { 0, 0 };
    if (e - s < head + step) return 0; off = le(s, 4); m[0] = le(s + 4, 4); if (two) m[1] = le(s + 8, 4); if (off < (uint32_t)head || off > (size_t)(e - s) || m[0] > n || m[1] > n) return 0;
    ZERO(c, 2 * sizeof(Chan)); z = s + off; for (int k = 0; k <= two; k++) { uint8_t *q = room(m[k] + 16); z = commands(z, e, q, m[k]); if (!z) return 0; c[k].op = q; c[k].oe = q + m[k]; }
    in.p = s + head; in.e = s + off; if (!more(&in, step)) return 0; CPY(o, in.p, step); in.p += step; for (int k = 0; k <= two; k++) { keepe(c + k, o + 8 * k); keepi(c + k, o + 8 * k); }
    for (uint32_t i = 1; i < n; i++) for (int k = 0; k <= two; k++) if (one(c + k, &in, o + (size_t)i * step + 8 * k, i, step) < 0) return 0;
    return z;
}
/* a BC4 block: 16 numbers, as their sevenfold fifth (so that nothing is rounded) */
static inline void sixteen(const uint8_t *b, int16_t o[16])
{
    int16_t t[8]; const int a = b[0], z = b[1]; uint64_t v = (uint64_t)le(b + 2, 4) | (uint64_t)le(b + 6, 2) << 32; t[0] = a * 35; t[1] = z * 35;
    if (a > z) for (int i = 1; i < 7; i++) t[i + 1] = ((7 - i) * a + i * z) * 5; else { for (int i = 1; i < 5; i++) t[i + 1] = ((5 - i) * a + i * z) * 7; t[6] = 0; t[7] = 255 * 35; }
    for (int i = 0; i < 16; i++, v >>= 3) o[i] = t[v & 7];
}
/* → RGBA of w × h. 1: with transparency, 0: without, less: not readable */
int dxvhq(const uint8_t *s, size_t n, int w, int h, uint8_t *o, ptrdiff_t st, void *(*room)(size_t))
{
    const int bw = (w + 15) / 16 * 4, bh = (h + 15) / 16 * 4; const uint32_t N = (uint32_t)bw * bh, size = n < 12 ? 0 : le(s + 8, 4); const int alpha = n >= 12 && le(s, 4) == 0x59473130, one8 = alpha ? 16 : 8; const uint8_t *y, *c, *e = s + 12 + size;
    if (n < 12 || (!alpha && le(s, 4) != 0x59434736) || s[4] < 4 || s[6] > 1 || size > n - 12) return -1;
    if (s[6]) { if (size < N * (size_t)one8 + N * 4) return -1; y = s + 12; c = y + N * (size_t)one8; } /* (not packed) */
    else { uint8_t *a = room(N * (size_t)one8 + 16), *b = room(N * 4 + 16); const uint8_t *q = part(s + 12, e, a, N, alpha, room); if (!q || !part(q, e, b, N / 4, 1, room)) return -1; y = a; c = b; }
    for (int by = 0; by * 4 < h; by++) for (int bx = 0; bx * 4 < w; bx++) {
        int16_t Y[16], A[16], Co[16], Cg[16]; const uint8_t *b = y + ((size_t)by * bw + bx) * one8, *d = c + ((size_t)(by >> 1) * (bw >> 1) + (bx >> 1)) * 16; const int off = (by & 1) * 8 + (bx & 1) * 2; sixteen(b, Y); if (alpha) sixteen(b + 8, A); sixteen(d, Co); sixteen(d + 8, Cg);
        for (int i = 0; i < 16; i++) { const int px = bx * 4 + (i & 3), py = by * 4 + (i >> 2), k = off + (i >> 3) * 4 + ((i & 3) >> 1), full = 255 * 70; uint8_t *q; int co, cg, r, g, l; if (px >= w || py >= h) continue;
            /* in seventieths. What leaves red or blue goes over to the other one, as Arena does it */
            co = 2 * Co[k] - 8925; cg = 2 * Cg[k] - 8925; r = 2 * Y[i] - cg + co; g = 2 * Y[i] + cg; l = 2 * Y[i] - cg - co;
            if (r < 0) { l += r; r = 0; } if (l < 0) { r += l; l = 0; } if (r > full) { l += r - full; r = full; } if (l > full) { r += l - full; l = full; }
#define OUT8(v) ((v) <= 0 ? 0 : (v) >= full ? 255 : ((v) + 35) / 70)
            q = o + py * st + px * 4; q[0] = OUT8(r); q[1] = OUT8(g); q[2] = OUT8(l); q[3] = alpha ? (A[i] + 17) / 35 : 255; } }
    return alpha;
}
