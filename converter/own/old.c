/* Videos of editing and capture programs, and of old computers: HuffYUV, UT Video, MagicYUV, FFV1 (RFC 9043), Cinepak, Microsoft Video 1, 10 bits in RGB. Copyright (C) 2027 Clinton Due. */
#include "own.h"
#define CLIP(a, b, x) ((x) < (a) ? (a) : (x) > (b) ? (b) : (x))
#define MIN(a, b) ((a) < (b) ? (a) : (b))
enum { HUFF = 11, UT, MAGIC, FFV, CINE, CRAM, TEN };
typedef struct { const uint8_t *p, *e; uint64_t v; int n, swap; } In; /* bits, the highest first. swap: the file has them in words of 32, turned round */
static inline void load(In *b) { while (b->n <= 32) { uint32_t w = 0; if (b->e - b->p >= 4) { w = b->swap ? RL32(b->p) : RB32(b->p); } else if (b->p < b->e) { uint8_t t[4] = { 0 }; for (int i = 0; b->p + i < b->e; i++) t[i] = b->p[i]; w = b->swap ? RL32(t) : RB32(t); } b->p += 4; b->v |= (uint64_t)w << (32 - b->n); b->n += 32; } }
static void in(In *b, const uint8_t *p, size_t n, int swap) { b->p = p; b->e = p + n; b->v = 0; b->n = 0; b->swap = swap; }
static inline uint32_t bits(In *b, int k) { uint32_t v; if (!k) return 0; load(b); v = b->v >> (64 - k); b->v <<= k; b->n -= k; return v; }
static inline int past(const In *b) { return b->p - (b->n >> 3) > b->e + 4; }
/* codes of up to 32 bits for up to 4096 things: 12 bits at once, longer ones by search */
typedef struct { uint32_t quick[4096]; uint32_t from[33]; uint16_t sym[4096], at[33]; int most, n; } Code; /* quick: length << 16 | thing. from: the first code of a length, at the top of 32 bits */
static int codes(Code *c, const uint8_t *len, int n, int down) /* the longest codes come first and begin with 0. down: among equals, the last thing first */
{
    uint64_t code = 0; int k = 0; ZERO(c->quick, sizeof(c->quick)); c->most = 0; for (int l = 32; l > 0; l--) { c->from[l] = (uint32_t)code; c->at[l] = k; for (int j = 0; j < n; j++) { const int i = down ? n - 1 - j : j; if (len[i] != l) continue; if (l > c->most) c->most = l; if (code >> 32) return -1; c->sym[k++] = i; if (l <= 12) { const int a = (int)(code >> 20), m = 1 << (12 - l); for (int q = 0; q < m && a + q < 4096; q++) c->quick[a + q] = l << 16 | i; } code += (uint64_t)1 << (32 - l); } } c->n = k; return k ? 0 : -1;
}
static inline int one(In *b, const Code *c)
{
    uint32_t v, q; load(b); v = b->v >> 32; q = c->quick[v >> 20]; if (q) { b->v <<= q >> 16; b->n -= q >> 16; return q & 0xffff; }
    for (int l = 13; l <= c->most; l++) if (v >= c->from[l]) { const uint32_t k = c->at[l] + ((v - c->from[l]) >> (32 - l)); b->v <<= l; b->n -= l; return k < (uint32_t)c->n ? c->sym[k] : 0; } b->v <<= 1; b->n--; return 0;
}
static inline int middle(int a, int b, int c) { return a > b ? b > c ? b : a > c ? c : a : a > c ? a : b > c ? c : b; }

typedef struct { int16_t drift; uint16_t sum; int8_t bias; uint8_t count; } Vlc;
static struct { int kind, w, h, rgb, alpha, lace, pred, deco, bpp, cw, ch, slices, fmt, mode; Code c[4]; uint8_t *pic; void *(*keep)(size_t); int pal[256], depth;
  /* FFV1 */ int ver, micro, ac, space, bits, chroma, hs, vs, nh, nv, nq, ec, key, ready; uint8_t up[256], dn[256], own[256]; int16_t q[8][5][256]; int ctx[8]; uint8_t *init[8]; uint8_t *st[64][3]; Vlc *vl[64][3]; int qi[64][3]; int32_t *ln; } O;

/* ---------- HuffYUV ---------- */
static int huff_open(const uint8_t *s, size_t n)
{
    In b; uint8_t len[256]; if (n < 8) return -1; O.pred = s[0] & 63; O.deco = s[0] >> 6 & 1; O.bpp = s[1]; if (!O.bpp) O.bpp = O.depth & ~7; O.lace = s[2] >> 4 & 3; O.lace = O.lace == 1 ? 1 : O.lace == 2 ? 0 : O.h > 288; if (s[2] & 0x40 || s[3] || O.pred > 2 || (O.bpp != 12 && O.bpp != 16 && O.bpp != 24 && O.bpp != 32)) return -1;
    in(&b, s + 4, n - 4, 0); for (int t = 0; t < 3; t++) { int i = 0; while (i < 256) { int r = bits(&b, 3); const int v = bits(&b, 5); if (!r) r = bits(&b, 8); if (!r || i + r > 256) return -1; while (r--) len[i++] = v; } if (codes(&O.c[t], len, 256, 0) < 0) return -1; } O.rgb = O.bpp >= 24; O.alpha = O.bpp == 32; return past(&b) ? -1 : 0;
}
static int huff(const uint8_t *s, size_t n, Pic *p)
{
    In b; const int w = O.w, h = O.h, step = 1 + O.lace; in(&b, s, n, 1);
    if (O.rgb) { int l[4] = { 255, 0, 0, 0 }; if (O.alpha) l[0] = bits(&b, 8); l[1] = bits(&b, 8); l[2] = bits(&b, 8); l[3] = bits(&b, 8); if (!O.alpha) bits(&b, 8); /* see-through, red, green, blue */
        for (int y = h - 1; y >= 0; y--) { uint16_t *R = p->d[0] + y * p->st[0], *G = p->d[1] + y * p->st[1], *B = p->d[2] + y * p->st[2], *A = O.alpha ? p->d[3] + y * p->st[3] : 0; int x = 0; if (y == h - 1) { R[0] = l[1]; G[0] = l[2]; B[0] = l[3]; if (A) A[0] = l[0]; x = 1; }
            for (; x < w; x++) { int g, bl, r; if (O.deco) { g = one(&b, &O.c[1]); bl = one(&b, &O.c[0]) + g; r = one(&b, &O.c[2]) + g; } else { bl = one(&b, &O.c[0]); g = one(&b, &O.c[1]); r = one(&b, &O.c[2]); } l[2] = (l[2] + g) & 255; l[3] = (l[3] + bl) & 255; l[1] = (l[1] + r) & 255; G[x] = l[2]; B[x] = l[3]; R[x] = l[1]; if (A) { l[0] = (l[0] + one(&b, &O.c[2])) & 255; A[x] = l[0]; } }
            if (O.pred == 1 && y < h - step) for (x = 0; x < w; x++) { R[x] = (R[x] + R[x + step * p->st[0]]) & 255; G[x] = (G[x] + G[x + step * p->st[1]]) & 255; B[x] = (B[x] + B[x + step * p->st[2]]) & 255; if (A) A[x] = (A[x] + A[x + step * p->st[3]]) & 255; } }
        return past(&b); }
    { int l[3], t[3] = { 0, 0, 0 }, cy = 0; uint16_t *F[3] = { p->d[0], p->d[1], p->d[2] }; l[2] = F[2][0] = bits(&b, 8); l[0] = F[0][1] = bits(&b, 8); l[1] = F[1][0] = bits(&b, 8); F[0][0] = bits(&b, 8);
#define PUT(c, x, D) do { int v_ = (D); uint16_t *r_ = r[c]; if (med && (x) >= skip[c]) { const int up = r_[(x) - step * p->st[c]]; if ((x) == skip[c] && !carry) t[c] = r_[(x) - 1 - step * p->st[c]]; l[c] = (middle(l[c], up, (l[c] + up - t[c]) & 255) + v_) & 255; t[c] = up; } else l[c] = (l[c] + v_) & 255; r_[x] = l[c]; } while (0)
      int carry = 0; for (int y = 0; y < h; y++) { const int both = O.bpp == 16 || (O.pred == 2 ? y <= step || 2 * cy <= y : !(y & 1)), med = O.pred == 2 && y >= step, skip[3] = { carry ? 0 : 4, carry ? 0 : 2, carry ? 0 : 2 }; uint16_t *r[3] = { p->d[0] + y * p->st[0], p->d[1] + cy * p->st[1], p->d[2] + cy * p->st[2] };
        if (!both) { for (int x = 0; x < w; x++) PUT(0, x, one(&b, &O.c[0])); }
        else for (int x = y ? 0 : 1; x < w >> 1; x++) { PUT(0, 2 * x, one(&b, &O.c[0])); PUT(1, x, one(&b, &O.c[1])); PUT(0, 2 * x + 1, one(&b, &O.c[0])); PUT(2, x, one(&b, &O.c[2])); }
        if (med) carry = 1;
        if (O.pred == 1) { if (y > O.lace) for (int x = 0; x < w; x++) r[0][x] = (r[0][x] + r[0][x - step * p->st[0]]) & 255; if (both && cy > O.lace) for (int c = 1; c < 3; c++) for (int x = 0; x < w >> 1; x++) r[c][x] = (r[c][x] + r[c][x - step * p->st[c]]) & 255; }
        if (both) cy++; } }
    return past(&b);
}

/* ---------- UT Video ---------- */
static int ut_open(const uint8_t *s, size_t n, int four) { uint32_t f; if (n < 16) return -1; f = RL32(s + 12); if (RL32(s + 8) < 4 || !(f & 1)) return -1; O.slices = (f >> 24) + 1; O.lace = f >> 11 & 1; O.fmt = four & 255; O.rgb = O.fmt == 'G' || O.fmt == 'A'; O.alpha = O.fmt == 'A'; return 0; }
static int ut(const uint8_t *s, size_t n, Pic *p)
{
    const int np = O.alpha ? 4 : 3; size_t at = 0; int pred, bad = 0; if (n < 4) return -1; pred = RL32(s + n - 4) >> 8 & 3;
    for (int c = 0; c < np; c++) {
        const int k = O.rgb ? c == 0 ? 1 : c == 1 ? 2 : c == 2 ? 0 : 3 : c, w = c && !O.rgb ? O.w >> p->sx : O.w, h = c && !O.rgb ? O.h >> p->sy : O.h, mask = !c && p->sy ? O.lace ? ~3 : ~1 : p->sy && O.lace ? ~1 : O.lace ? ~1 : ~0; const uint8_t *len = s + at, *off; uint32_t from = 0; int same = -1; const ptrdiff_t st = p->st[k]; uint8_t L[256];
        if (at + 256 + 4 * O.slices > n) return -1; off = len + 256; at += 256 + 4 * O.slices; for (int i = 0; i < 256; i++) { L[i] = len[i] == 255 ? 0 : len[i]; if (!len[i]) same = i; if (L[i] > 32) return -1; } if (same < 0 && codes(&O.c[0], L, 256, 1) < 0) return -1;
        for (int q = 0; q < O.slices; q++) {
            const uint32_t to = RL32(off + 4 * q); const int y0 = (h * q / O.slices) & mask, y1 = q == O.slices - 1 ? h : (h * (q + 1) / O.slices) & mask, step = 1 + O.lace; In b; int a = 128; if (to < from || at + to > n) return -1; in(&b, s + at + from, to - from, 1); from = to;
            for (int y = y0; y < y1; y++) { uint16_t *d = p->d[k] + y * st; for (int x = 0; x < w; x++) { const int v = same < 0 ? one(&b, &O.c[0]) : same; if (pred == 1) a = (a + v) & 255, d[x] = a; else d[x] = v; } } bad += past(&b);
            if (pred > 1) { int A = 0, C = 0; /* two fields are told as one line of double length */
#define E_(y, x) p->d[k][(y0 + (y) * step + ((x) >= w)) * st + ((x) >= w ? (x) - w : (x))]
                const int W = w * step, H = (y1 - y0) / step; for (int x = 0, v = 128; x < W && H; x++) E_(0, x) = v = (v + E_(0, x)) & 255;
                for (int y = 1; y < H; y++) for (int x = 0; x < W; x++) { const int up = E_(y - 1, x), v = E_(y, x); int r; if (pred == 2) r = x ? v + E_(y, x - 1) + up - E_(y - 1, x - 1) : v + up; else if (y == 1 && !x) r = v + up; else r = v + middle(A, up, (A + up - C) & 255); E_(y, x) = r &= 255; A = r; C = up; } } }
        at += from;
    }
    if (O.rgb) for (int y = 0; y < O.h; y++) { uint16_t *R = p->d[0] + y * p->st[0], *G = p->d[1] + y * p->st[1], *B = p->d[2] + y * p->st[2]; for (int x = 0; x < O.w; x++) { R[x] = (R[x] + G[x] - 128) & 255; B[x] = (B[x] + G[x] - 128) & 255; } }
    return bad;
}

/* ---------- MagicYUV ---------- */
static int magic_kind(const uint8_t *s, size_t n, Pic *p)
{
    int f; if (n < 32 || s[0] != 'M' || s[1] != 'A' || s[2] != 'G' || s[3] != 'Y' || s[8] != 7) return -1; f = s[9]; p->bits = 8; p->sx = p->sy = p->alpha = p->rgb = 0;
    switch (f) { case 0x65: p->rgb = 1; break; case 0x66: p->rgb = p->alpha = 1; break; case 0x67: break; case 0x68: p->sx = 1; break; case 0x69: p->sx = p->sy = 1; break; case 0x6a: p->alpha = 1; break; case 0x6b: O.mode = 1; break; case 0x6c: p->sx = 1; p->bits = 10; break; case 0x76: p->bits = 10; break; case 0x6d: p->rgb = 1; p->bits = 10; break; case 0x6e: p->rgb = p->alpha = 1; p->bits = 10; break; case 0x6f: p->rgb = 1; p->bits = 12; break; case 0x70: p->rgb = p->alpha = 1; p->bits = 12; break; case 0x7b: p->sx = p->sy = 1; p->bits = 10; break; default: return -1; }
    p->w = RL32(s + 16); p->h = RL32(s + 20); p->matrix = p->rgb ? 0 : s[11] == 2 ? 1 : s[11] == 1 ? 6 : 0; p->full = s[12] >> 2 & 1; return 0;
}
static int magic(const uint8_t *s, size_t n, Pic *p)
{
    Pic q; size_t hd, at = 32, t; int sh, ns, np, top, bad = 0; const int lace = n > 12 ? s[12] >> 1 & 1 : 0, step = 1 + lace; static uint8_t len[4096]; ZERO(&q, sizeof(q)); O.mode = 0; if (magic_kind(s, n, &q) < 0 || q.w != p->w || q.h != p->h || q.sx != p->sx || q.sy != p->sy || q.bits != p->bits || q.rgb != p->rgb || q.alpha != p->alpha) return -1;
    hd = RL32(s + 4); if (RL32(s + 24) != (uint32_t)p->w) return -1; sh = RL32(s + 28); if (sh < 1) return -1; np = O.mode ? 1 : 3 + p->alpha; top = 1 << p->bits; ns = (p->h + sh - 1) / sh; at = 36; if (ns > 4096 || at + 4 * (size_t)ns * np + 1 > n || hd > n) return -1; t = at + 4 * (size_t)ns * np + 1 + (size_t)ns * np;
    for (int c = 0; c < np; c++) {
        const int k = p->rgb && c < 3 ? 2 - c : c, w = (c == 1 || c == 2) ? p->w >> p->sx : p->w, H = (c == 1 || c == 2) ? p->h >> p->sy : p->h, one_ = (c == 1 || c == 2) ? sh >> p->sy : sh; int i = 0; const ptrdiff_t st = p->st[k];
        while (i < top) { int l = 1, x; if (t >= n) return -1; x = s[t++]; if (x & 128) { if (t >= n) return -1; l = s[t++] + 1; x &= 127; } if (i + l > top || x > 32) return -1; while (l--) len[i++] = x; } if (codes(&O.c[0], len, top, 0) < 0) return -1;
        for (int j = 0; j < ns; j++) {
            const size_t a = hd + RL32(s + at + 4 * ((size_t)c * ns + j)); size_t e = n; const int y0 = j * one_, y1 = MIN(H, y0 + one_); int pred; In b; if (a + 2 > n) return -1; pred = s[a + 1]; in(&b, s + a + 2, e - a - 2, 0);
            for (int y = y0; y < y1; y++) { uint16_t *d = p->d[k] + y * st; if (s[a] & 1) for (int x = 0; x < w; x++) d[x] = bits(&b, p->bits); else for (int x = 0; x < w; x++) d[x] = one(&b, &O.c[0]); } bad += past(&b);
            for (int y = y0; y < y1; y++) { uint16_t *d = p->d[k] + y * st; const int m = top - 1; if (y < y0 + step || pred == 1) { int v = y < y0 + step ? 0 : d[-st * step]; for (int x = 0; x < w; x++) d[x] = v = (v + d[x]) & m; }
                else if (pred == 2) { int v = 0, c0 = 0; for (int x = 0; x < w; x++) { const int u = d[x - step * st]; v = x ? (d[x] + v + u - c0) & m : (d[x] + u) & m; d[x] = v; c0 = u; } }
                else { int v, c0; d[0] = v = (d[0] + d[-step * st]) & m; c0 = d[-step * st]; for (int x = 1; x < w; x++) { const int u = d[x - step * st]; d[x] = v = (d[x] + middle(v, u, (v + u - c0) & m)) & m; c0 = u; } } } }
    }
    if (O.mode) for (int c = 1; c < 3; c++) for (size_t i = 0; i < (size_t)p->st[c] * p->h; i++) p->d[c][i] = 128;
    if (p->rgb) { const int m = top - 1; for (int y = 0; y < p->h; y++) { uint16_t *R = p->d[0] + y * p->st[0], *G = p->d[1] + y * p->st[1], *B = p->d[2] + y * p->st[2]; for (int x = 0; x < p->w; x++) { R[x] = (R[x] + G[x]) & m; B[x] = (B[x] + G[x]) & m; } } } return bad;
}

/* ---------- FFV1 ---------- */
typedef struct { const uint8_t *p, *e, *s; uint32_t low, range; } Rac;
static void rac(Rac *c, const uint8_t *p, size_t n) { c->s = p; c->e = p + n; c->p = p + 2; c->range = 0xFF00; c->low = n > 1 ? RB16(p) : 0; if (c->low >= 0xFF00) { c->low = 0xFF00; c->e = c->p; } }
static inline int ra(Rac *c, uint8_t *st) { const uint32_t r = c->range * *st >> 8; int v; c->range -= r; if (c->low < c->range) { *st = O.dn[*st]; v = 0; } else { c->low -= c->range; *st = O.up[*st]; c->range = r; v = 1; } if (c->range < 256) { c->range <<= 8; c->low <<= 8; if (c->p < c->e) c->low += *c->p; c->p++; } return v; }
static inline int sym(Rac *c, uint8_t *st, int sign) { if (ra(c, st)) return 0; { int e = 0; unsigned a = 1; while (ra(c, st + 1 + MIN(e, 9))) if (++e > 31) return 0; for (int i = e - 1; i >= 0; i--) a += a + ra(c, st + 22 + MIN(i, 9)); return sign && ra(c, st + 11 + MIN(e, 10)) ? -(int)a : (int)a; } }
static void steps(void)
{
    const int64_t f = 214748364, one_ = (int64_t)1 << 32; int64_t p = one_ / 2; int last = 0; ZERO(O.up, 256); ZERO(O.dn, 256);
    for (int i = 0; i < 128; i++) { int q = (int)((256 * p + one_ / 2) >> 32); if (q <= last) q = last + 1; if (last && last < 256 && q <= 248) O.up[last] = q; p += ((one_ - p) * f + one_ / 2) >> 32; last = q; }
    for (int i = 8; i <= 248; i++) { int q; if (O.up[i]) continue; p = (i * one_ + 128) >> 8; p += ((one_ - p) * f + one_ / 2) >> 32; q = (int)((256 * p + one_ / 2) >> 32); if (q <= i) q = i + 1; if (q > 248) q = 248; O.up[i] = q; }
    for (int i = 1; i < 255; i++) O.dn[i] = 256 - O.up[256 - i];
}
static int quants(Rac *c, int16_t q[5][256]) { int scale = 1; for (int t = 0; t < 5; t++) { uint8_t st[32]; int v = 0; __builtin_memset(st, 128, 32); for (int i = 0; i < 128; v++) { int l = sym(c, st, 0) + 1; if (l < 1 || l > 128 - i) return -1; while (l--) q[t][i++] = scale * v; } for (int i = 1; i < 128; i++) q[t][256 - i] = -q[t][i]; q[t][128] = -q[t][127]; scale *= 2 * v - 1; if (scale > 32768) return -1; } return (scale + 1) / 2; }
static int ffv_head(Rac *c, int out) /* out: what stands outside of the pictures (version 3) */
{
    uint8_t st[32]; __builtin_memset(st, 128, 32); steps(); O.ver = sym(c, st, 0); if (out ? O.ver != 3 : O.ver > 1) return -1; if (O.ver > 2) O.micro = sym(c, st, 0); O.ac = sym(c, st, 0); if (O.ac > 2 || O.ac < 0) return -1;
    if (O.ac == 2) for (int i = 1; i < 256; i++) O.own[i] = sym(c, st, 1) + O.up[i]; /* (they hold from the pictures on, not yet in this head) */
    O.space = sym(c, st, 0); if (O.space > 1) return -1; O.bits = O.ver ? sym(c, st, 0) : 8; if (!O.bits) O.bits = 8; if (O.bits > 16) return -1; O.chroma = ra(c, st); O.hs = sym(c, st, 0); O.vs = sym(c, st, 0); if (O.hs > 1 || O.vs > 1) return -1; O.alpha = ra(c, st); O.nh = O.nv = O.nq = 1; O.ec = 0;
    if (!out) { O.ctx[0] = quants(c, O.q[0]); return O.ctx[0] < 0 ? -1 : 0; }
    O.nh = sym(c, st, 0) + 1; O.nv = sym(c, st, 0) + 1; O.nq = sym(c, st, 0); if (O.nh < 1 || O.nv < 1 || O.nh * O.nv > 64 || O.nq < 1 || O.nq > 8) return -1; for (int i = 0; i < O.nq; i++) if ((O.ctx[i] = quants(c, O.q[i])) < 0) return -1;
    for (int i = 0; i < O.nq; i++) { O.init[i] = 0; if (ra(c, st)) { uint8_t s2[32][32]; __builtin_memset(s2, 128, sizeof(s2)); O.init[i] = O.keep((size_t)O.ctx[i] * 32); for (int j = 0; j < O.ctx[i]; j++) for (int k = 0; k < 32; k++) O.init[i][j * 32 + k] = (j ? O.init[i][(j - 1) * 32 + k] : 128) + sym(c, s2[k], 1); } } O.ec = sym(c, st, 0); return 0;
}
static inline int vlc(In *b, Vlc *s, int n)
{
    int k = 0, i = s->count, v, r; while (i < s->sum) { k++; i += i; } { int z = 0; load(b); while (z < 12 && !(b->v >> 63)) { z++; b->v <<= 1; b->n--; } if (z < 12) { b->v <<= 1; b->n--; v = (z << k) + bits(b, k); } else v = bits(b, n) + 11; } v = (v >> 1) ^ -(v & 1); v ^= (2 * s->drift + s->count) >> 31; r = v + s->bias; r = (int)((uint32_t)r << (32 - n)) >> (32 - n);
    { int d = s->drift + v, e = s->sum + (v < 0 ? -v : v), c = s->count; if (c == 128) { c >>= 1; d >>= 1; e >>= 1; } c++; if (d <= -c) { s->bias = s->bias > -128 ? s->bias - 1 : -128; d = d + c > -c + 1 ? d + c : -c + 1; } else if (d > 0) { s->bias = s->bias < 127 ? s->bias + 1 : 127; d = d - c < 0 ? d - c : 0; } s->drift = d; s->sum = e; s->count = c; } return r;
}
static const uint8_t RUN[41] = { 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24 };
static void ffv_line(Rac *c, In *b, int w, int32_t *s0, int32_t *s1, int sl, int pl, int n, int *ri) /* s0: the line above, s1: this one, still holding the one two above */
{
    int16_t (*q)[256] = O.q[O.qi[sl][pl]]; const int five = q[3][127] || q[4][127], mask = n == 32 ? -1 : (1 << n) - 1; int run = 0, left = 0;
    for (int x = 0; x < w; x++) {
        const int LT = s0[x - 1], T = s0[x], RT = s0[x + 1], L = s1[x - 1]; int k = q[0][(L - LT) & 255] + q[1][(LT - T) & 255] + q[2][(T - RT) & 255], neg = 0, d; if (five) k += q[3][(s1[x - 2] - L) & 255] + q[4][(s1[x] - T) & 255]; if (k < 0) { k = -k; neg = 1; }
        if (O.ac) d = sym(c, O.st[sl][pl] + k * 32, 1);
        else { if (!k && !run) run = 1; if (run) { if (!left && run == 1) { if (bits(b, 1)) { left = 1 << RUN[*ri]; if (x + left <= w) (*ri)++; } else { left = RUN[*ri] ? bits(b, RUN[*ri]) : 0; if (*ri) (*ri)--; run = 2; } } left--; if (left < 0) { run = 0; left = 0; d = vlc(b, O.vl[sl][pl] + k, n); if (d >= 0) d++; } else d = 0; } else d = vlc(b, O.vl[sl][pl] + k, n); }
        s1[x] = (int)((uint32_t)middle(L, L + T - LT, T) + (uint32_t)(neg ? -d : d)) & mask;
    }
}
static void ffv_steps(void) { if (O.ac == 2) for (int i = 1; i < 256; i++) { O.up[i] = O.own[i]; O.dn[256 - i] = 256 - O.own[i]; } }
static int ffv_slice(const uint8_t *s, size_t n, int sl, int first, Pic *p)
{
    Rac c; In b; int x0 = 0, y0 = 0, w = O.w, h = O.h, ri = 0; const int np = 1 + O.chroma + O.alpha, pad = 4, W = O.w + 8; uint8_t key = 128; rac(&c, s, n);
    if (first) { O.key = ra(&c, &key); if (O.key && O.ver < 3) { if (ffv_head(&c, 0) < 0) return -1; for (int i = 0; i < 3; i++) O.qi[0][i] = 0; O.ready = 1; } } if (!O.ready && !O.key) return -1;
    ffv_steps(); if (O.ver > 2) { uint8_t st[32]; int a[4]; __builtin_memset(st, 128, 32); for (int i = 0; i < 4; i++) a[i] = sym(&c, st, 0) + (i > 1); if (a[0] < 0 || a[1] < 0 || a[2] < 1 || a[3] < 1 || a[0] + a[2] > O.nh || a[1] + a[3] > O.nv) return -1; x0 = (int)((int64_t)a[0] * O.w / O.nh); y0 = (int)((int64_t)a[1] * O.h / O.nv); w = (int)((int64_t)(a[0] + a[2]) * O.w / O.nh) - x0; h = (int)((int64_t)(a[1] + a[3]) * O.h / O.nv) - y0; for (int i = 0; i < np; i++) { const int q = sym(&c, st, 0); if (q < 0 || q >= O.nq) return -1; O.qi[sl][i] = q; } sym(&c, st, 0); sym(&c, st, 0); sym(&c, st, 0); }
    if (O.key) for (int i = 0; i < np; i++) { const int q = O.qi[sl][i], k = O.ctx[q]; if (O.ac) { if (!O.st[sl][i]) { int m = 0; for (int j = 0; j < O.nq; j++) m = O.ctx[j] > m ? O.ctx[j] : m; O.st[sl][i] = O.keep((size_t)m * 32); } if (O.init[q]) CPY(O.st[sl][i], O.init[q], (size_t)k * 32); else __builtin_memset(O.st[sl][i], 128, (size_t)k * 32); } else { if (!O.vl[sl][i]) { int m = 0; for (int j = 0; j < O.nq; j++) m = O.ctx[j] > m ? O.ctx[j] : m; O.vl[sl][i] = O.keep(m * sizeof(Vlc)); } for (int j = 0; j < k; j++) { Vlc *v = O.vl[sl][i] + j; v->drift = 0; v->sum = 4; v->bias = 0; v->count = 1; } } } else for (int i = 0; i < np; i++) if (O.ac ? !O.st[sl][i] : !O.vl[sl][i]) return -1;
    if (!O.ac) { size_t at; if (O.ver == 3 && O.micro > 1) { uint8_t t = 129; ra(&c, &t); } at = O.ver > 2 || first ? c.p - c.s - 1 : 0; if (at > n) return -1; in(&b, s + at, n - at, 0); } else in(&b, s, 0, 0);
    if (!O.space) { for (int i = 0; i < 1 + 2 * O.chroma + O.alpha; i++) { const int pl = i == 0 ? 0 : O.chroma && i < 3 ? 1 : O.chroma ? 2 : 1, k = !O.chroma && i ? 3 : i, sx = pl == 1 && O.chroma ? O.hs : 0, sy = pl == 1 && O.chroma ? O.vs : 0, pw = (w + sx) >> sx, ph = (h + sy) >> sy; int32_t *l[2] = { O.ln + pad, O.ln + W + pad }; ZERO(O.ln, 2 * (size_t)W * 4); ri = 0;
            for (int y = 0; y < ph; y++) { int32_t *t = l[0]; l[0] = l[1]; l[1] = t; l[1][-1] = l[0][0]; l[0][pw] = l[0][pw - 1]; ffv_line(&c, &b, pw, l[0], l[1], sl, pl, O.bits, &ri); { uint16_t *o = p->d[k] + ((y0 >> sy) + y) * p->st[k] + (x0 >> sx); for (int x = 0; x < pw; x++) o[x] = l[1][x]; } } } }
    else { const int nc = 3 + O.alpha, off = 1 << O.bits; int32_t *l[4][2]; ZERO(O.ln, 8 * (size_t)W * 4); for (int i = 0; i < 4; i++) { l[i][0] = O.ln + 2 * i * W + pad; l[i][1] = l[i][0] + W; }
        for (int y = 0; y < h; y++) { for (int i = 0; i < nc; i++) { int32_t *t = l[i][0]; l[i][0] = l[i][1]; l[i][1] = t; l[i][1][-1] = l[i][0][0]; l[i][0][w] = l[i][0][w - 1]; ffv_line(&c, &b, w, l[i][0], l[i][1], sl, (i + 1) / 2, O.bits + 1, &ri); }
            { uint16_t *R = p->d[0] + (y0 + y) * p->st[0] + x0, *G = p->d[1] + (y0 + y) * p->st[1] + x0, *B = p->d[2] + (y0 + y) * p->st[2] + x0, *A = O.alpha ? p->d[3] + (y0 + y) * p->st[3] + x0 : 0; for (int x = 0; x < w; x++) { int g = l[0][1][x], bl = l[1][1][x] - off, r = l[2][1][x] - off; g -= (bl + r) >> 2; bl += g; r += g; if (O.bits > 8 && O.bits < 16) { const int t = g; g = bl; bl = t; } /* (so every program writes them) */ R[x] = r; G[x] = g; B[x] = bl; if (A) A[x] = l[3][1][x]; } } } }
    return O.ac ? c.p > c.e + 8 : past(&b);
}
static int ffv(const uint8_t *s, size_t n, Pic *p)
{
    size_t at[65]; int k = 0, bad = 0; if (O.ver < 3) return ffv_slice(s, n, 0, 1, p); { const int t = 3 + 5 * !!O.ec; size_t e = n; while (e > (size_t)t && k < 64) { const uint8_t *q = s + e - t; const size_t z = ((size_t)q[0] << 16 | q[1] << 8 | q[2]) + t; if (z > e) return -1; at[k++] = e; e -= z; } if (e || !k) return -1; at[k] = 0; for (int i = 0; i < k; i++) { const size_t a = at[k - i], z = at[k - 1 - i]; const int r = ffv_slice(s + a, z - a - t, i, !i, p); if (r < 0) return -1; bad += r; } } return bad;
}
static int ffv_open(const uint8_t *s, size_t n) { Rac c; O.ver = 0; if (n < 4) return 0; rac(&c, s, n); O.ready = 1; return ffv_head(&c, 1); }

/* ---------- Cinepak ---------- */
static int cine(const uint8_t *s, size_t n, Pic *p)
{
    static uint8_t B[16][2][256][6]; int ns, y0 = 0, fl; size_t at; (void)p; if (n < 10) return -1; fl = s[0]; ns = RB16(s + 8); { const size_t sz = (size_t)s[1] << 16 | s[2] << 8 | s[3]; if (sz && sz < n) n = sz; } at = 10; if (n > 12 && RB16(s + 10) == 0xFE00) at = 16; if (ns > 16) return -1;
    for (int k = 0; k < ns; k++) {
        size_t e; int top, bot, lx, rx; if (at + 12 > n) return k ? 1 : -1; e = at + ((size_t)s[at + 1] << 16 | s[at + 2] << 8 | s[at + 3]); if (e > n) e = n; top = RB16(s + at + 4); lx = RB16(s + at + 6); bot = RB16(s + at + 8); rx = RB16(s + at + 10); if (!top) { top = y0; bot = y0 + bot; } y0 = bot; if (bot > ((O.h + 3) & ~3)) bot = (O.h + 3) & ~3; if (rx > ((O.w + 3) & ~3)) rx = (O.w + 3) & ~3; if (k && !(fl & 1)) CPY(B[k], B[k - 1], sizeof(B[0])); at += 12;
        while (at + 4 <= e) {
            const int id = s[at]; size_t ce = at + ((size_t)s[at + 1] << 16 | s[at + 2] << 8 | s[at + 3]), q = at + 4; if (ce > e) ce = e; if (ce < q) return 1;
            if (id >= 0x20 && id < 0x28) { const int w1 = id >> 1 & 1, sel = id & 1, sz = id & 4 ? 4 : 6; uint32_t f = 0; int m = 0; for (int i = 0; i < 256; i++) { if (sel) { if (!m) { if (q + 4 > ce) break; f = RB32(s + q); q += 4; m = 32; } m--; if (!(f >> m & 1)) continue; } if (q + sz > ce) break; for (int j = 0; j < 4; j++) B[k][w1][i][j] = s[q + j]; B[k][w1][i][4] = sz == 6 ? s[q + 4] : 0; B[k][w1][i][5] = sz == 6 ? s[q + 5] : 0; q += sz; } }
            else if (id >= 0x30 && id < 0x33) { uint32_t f = 0; int m = 0;
#define FLAG(v) do { if (!m) { if (q + 4 > ce) goto out; f = RB32(s + q); q += 4; m = 32; } m--; v = f >> m & 1; } while (0)
                for (int y = top; y < bot; y += 4) for (int x = lx; x < rx; x += 4) { int go = 1, four = 0; if (id == 0x31) FLAG(go); if (!go) continue; if (id == 0x32) four = 0; else FLAG(four); if (q + (four ? 4 : 1) > ce) goto out;
                    for (int j = 0; j < 4; j++) { const uint8_t *c = B[k][!four][s[q + (four ? j : 0)]]; const int u = (int8_t)c[4], v = (int8_t)c[5]; for (int i = 0; i < 4; i++) { const int Y = four ? c[i] : c[j], r = Y + 2 * v, g = Y - (u >> 1) - v, b = Y + 2 * u, px_ = four ? x + (j & 1) * 2 + (i & 1) : x + (j & 1) * 2 + (i & 1), py = four ? y + (j >> 1) * 2 + (i >> 1) : y + (j >> 1) * 2 + (i >> 1); if (px_ < O.w && py < O.h) { uint8_t *o = O.pic + ((size_t)py * O.w + px_) * 4; o[0] = CLIP(0, 255, r); o[1] = CLIP(0, 255, g); o[2] = CLIP(0, 255, b); } } } q += four ? 4 : 1; }
                out:; }
            at = ce; }
        at = e;
    }
    return 0;
}

/* ---------- Microsoft Video 1 ---------- */
static int cram(const uint8_t *s, size_t n, Pic *p)
{
    const int bw = O.w >> 2, bh = O.h >> 2, hi = O.depth != 8; size_t q = 0; int skip = 0; (void)p;
#define COL(c) do { if (hi) { const int v_ = (c); rgb[0] = (v_ >> 10 & 31) << 3 | (v_ >> 12 & 7); rgb[1] = (v_ >> 5 & 31) << 3 | (v_ >> 7 & 7); rgb[2] = (v_ & 31) << 3 | (v_ >> 2 & 7); } else { rgb[0] = O.pal[c] >> 16 & 255; rgb[1] = O.pal[c] >> 8 & 255; rgb[2] = O.pal[c] & 255; } } while (0)
    for (int by = bh - 1; by >= 0; by--) for (int bx = 0; bx < bw; bx++) {
        int a, b, c[8], k = 0; unsigned f = 0; if (skip) { skip--; continue; } if (q + 2 > n) return q < n; a = s[q++]; b = s[q++]; if (!a && !b && by == 0 && bx == 0) return 0; if ((b & 0xFC) == 0x84) { skip = ((b - 0x84) << 8) + a - 1; continue; }
        if (b < 0x80) { f = b << 8 | a; if (hi) { if (q + 4 > n) return 1; c[0] = RL32(s + q) & 0xffff; c[1] = s[q + 2] | s[q + 3] << 8; q += 4; k = 2; if (c[0] & 0x8000) { if (q + 12 > n) return 1; for (; k < 8; k++, q += 2) c[k] = s[q] | s[q + 1] << 8; } } else { if (q + 2 > n) return 1; c[0] = s[q++]; c[1] = s[q++]; k = 2; } }
        else if (!hi && b >= 0x90) { f = b << 8 | a; if (q + 8 > n) return 1; for (; k < 8; k++) c[k] = s[q++]; } else { k = 1; c[0] = hi ? b << 8 | a : a; }
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++, f >>= 1) { uint8_t rgb[3], *o = O.pic + ((size_t)(by * 4 + 3 - y) * O.w + bx * 4 + x) * 4; const int i = k == 1 ? 0 : k == 2 ? (f & 1) ^ 1 : ((y & 2) << 1) + (x & 2) + ((f & 1) ^ 1); COL(hi ? c[i] & 0x7fff : c[i]); o[0] = rgb[0]; o[1] = rgb[1]; o[2] = rgb[2]; }
    } return 0;
}

/* ---------- doors ---------- */
/* d: bits of a point, as the file says, or the last letter of its name (UT Video). shape: what comes out */
int old_open(int kind, const uint8_t *s, size_t n, int w, int h, int d, void *(*keep)(size_t), Pic *shape)
{
    int r = 0; ZERO(&O, sizeof(O)); ZERO(shape, sizeof(*shape)); O.kind = kind; O.w = w; O.h = h; O.keep = keep; O.depth = d; shape->w = w; shape->h = h; shape->bits = 8;
    if (kind == HUFF) { r = huff_open(s, n); shape->sx = !O.rgb; shape->sy = O.bpp == 12; }
    else if (kind == UT) { r = ut_open(s, n, d & 255); shape->sx = O.fmt == '0' || O.fmt == '2'; shape->sy = O.fmt == '0'; shape->matrix = d >> 8 ? 1 : 6; if (!O.rgb && O.fmt != '0' && O.fmt != '2' && O.fmt != '4') r = -1; }
    else if (kind == MAGIC) { r = magic_kind(s, n, shape); if (shape->w != w || shape->h != h) r = -1; O.rgb = shape->rgb; O.alpha = shape->alpha; }
    else if (kind == FFV) { O.ln = keep(8 * (size_t)(w + 8) * 4 + 64); if (d) { Rac c; uint8_t k = 128; steps(); rac(&c, s, n); r = ra(&c, &k) ? ffv_head(&c, 0) : -1; } else r = ffv_open(s, n); O.ready = !d && O.ver > 2; shape->bits = O.bits; O.rgb = O.space == 1; shape->sx = O.chroma && !O.space && O.hs; shape->sy = O.chroma && !O.space && O.vs; if (!O.chroma) shape->sx = shape->sy = 1; }
    else if (kind == CINE || kind == CRAM) { O.pic = keep((size_t)w * h * 4); O.rgb = 1; if (kind == CRAM && d == 8) for (size_t i = 0; i < 256 && i * 4 + 4 <= n; i++) O.pal[i] = s[i * 4 + 2] << 16 | s[i * 4 + 1] << 8 | s[i * 4]; }
    else if (kind == TEN) { O.rgb = 1; shape->bits = 10; } else r = -1;
    shape->rgb = O.rgb; shape->alpha = O.alpha; return r;
}
int old(const uint8_t *s, size_t n, Pic *p) /* how many places couldn't be read, −1: nothing of it */
{
    int r; switch (O.kind) { case HUFF: return huff(s, n, p); case UT: return ut(s, n, p); case MAGIC: return magic(s, n, p); case FFV: r = ffv(s, n, p); if (r >= 0 && !O.chroma) for (int c = 1; c < 3; c++) for (size_t i = 0; i < (size_t)p->st[c] * ((p->h + 1) >> 1); i++) p->d[c][i] = 1 << (O.bits - 1); return r;
        case CINE: case CRAM: r = O.kind == CINE ? cine(s, n, p) : cram(s, n, p); if (r >= 0) for (int y = 0; y < p->h; y++) for (int x = 0; x < p->w; x++) for (int c = 0; c < 3; c++) p->d[c][y * p->st[c] + x] = O.pic[((size_t)y * p->w + x) * 4 + c]; return r;
        default: { const int le = O.depth, st = (p->w + 63) / 64 * 256, sh = le == 1 ? 1 : le == 2 ? 0 : 2; /* R10k: its lowest two bits are free; r210: its highest */ size_t l = n / p->h >= (size_t)st ? st : p->w * 4; if (n < l * p->h) return -1; for (int y = 0; y < p->h; y++) for (int x = 0; x < p->w; x++) { uint32_t v = RB32(s + y * l + x * 4); if (sh == 2) v >>= 2; p->d[0][y * p->st[0] + x] = v >> 20 & 1023; p->d[1][y * p->st[1] + x] = v >> 10 & 1023; p->d[2][y * p->st[2] + x] = v & 1023; } return 0; } }
}
