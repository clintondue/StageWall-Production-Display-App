/* ProRes, for StageWall's own converter: written after the public description of the format (SMPTE RDD 36). Copyright (C) 2026 Clinton Due.
 * All kinds: Proxy, LT, 422, HQ, 4444 and 4444 XQ, with see-through, progressive and interlaced. The picture comes out as 12 bits a sample */
#include "own.h"
#include "own_wave.h"

/* a number: short ones as Golomb-Rice, long ones as exponential Golomb. How: three numbers in a byte */
static inline uint32_t number(Bits *b, int how)
{
    const int rice = how >> 5, ex = how >> 2 & 7, sw = how & 3; int q; uint32_t r; fill(b);
    q = b->v ? __builtin_clzll(b->v) : 64;
    if (q > sw) { const int k = ex - sw + 2 * q; if (k > 32 || k < 1) { b->left = -1; return 0; } r = b->v >> (64 - k); skip(b, k); return r - (1u << ex) + ((uint32_t)(sw + 1) << rice); }
    skip(b, q + 1); if (!rice) return q; r = b->v >> (64 - rice); skip(b, rice); return (q << rice) + r;
}
static const uint8_t DC[7] = { 0x04, 0x28, 0x28, 0x4D, 0x4D, 0x70, 0x70 }, RUN[16] = { 0x06, 0x06, 0x05, 0x05, 0x04, 0x29, 0x29, 0x29, 0x29, 0x28, 0x28, 0x28, 0x28, 0x28, 0x28, 0x4C }, LEV[10] = { 0x04, 0x0A, 0x05, 0x06, 0x04, 0x28, 0x28, 0x28, 0x28, 0x4C };
/* in which order the 64 numbers of a block stand in the file */
static const uint8_t SCAN[2][64] = {
    { 0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 },
    { 0, 8, 1, 9, 16, 24, 17, 25, 2, 10, 3, 11, 18, 26, 19, 27, 32, 40, 33, 34, 41, 48, 56, 49, 42, 35, 43, 50, 57, 58, 51, 59, 4, 12, 5, 6, 13, 20, 28, 21, 14, 7, 15, 22, 29, 36, 44, 37, 30, 23, 31, 38, 45, 52, 60, 53, 46, 39, 47, 54, 61, 62, 55, 63 } };

typedef struct { int w, h, deep, alpha, lace; const uint8_t *scan; int16_t q[2][64]; } Head;

/* the numbers of all blocks of one colour in a slice. n blocks, always 4, 8, 16 or 32 (or 2, 1) */
static int numbers(Bits *b, int16_t *o, int n, const uint8_t *scan, uint32_t *rich)
{
    const int lg = 31 - __builtin_clz(n), whole = n << 6, mask = n - 1; int dc, sign = 0, run = 4, lev = 2, pos = mask; uint32_t c = number(b, 0xB8);
    dc = (int)(c >> 1) ^ -(int)(c & 1); o[0] = dc; c = 5;
    for (int i = 1; i < n; i++) { c = number(b, DC[c < 6 ? c : 6]); if (c) sign ^= -(int)(c & 1); else sign = 0; dc += ((int)((c + 1) >> 1) ^ sign) - sign; o[i << 6] = dc; }
    for (;;) {
        int v; fill(b); if (b->left <= 0 || (b->left < 64 && !(b->v >> (64 - b->left)))) break;
        run = number(b, RUN[run < 15 ? run : 15]); pos += run + 1; if (pos >= whole || b->left < 0) return -1;
        lev = number(b, LEV[lev < 9 ? lev : 9]) + 1; v = get(b, 1) ? -lev : lev; o[((pos & mask) << 6) + scan[pos >> lg]] = v; *rich |= 1u << (pos & mask);
    }
    return b->left < 0 ? -1 : 0;
}

/* how much one can see through each point: differences, and how often the last one repeats */
static int see(Bits *b, uint16_t *o, int n, int deep)
{
    const int mask = (1 << deep) - 1, small = deep == 16 ? 7 : 4; int v = mask, i = 0;
    do {
        do { int d; if (get(b, 1)) d = get(b, deep); else { d = get(b, small); d = d & 1 ? -((d + 2) >> 1) : (d + 2) >> 1; } v = (v + d) & mask; o[i++] = deep == 16 ? v >> 4 : v << 4 | v >> 4; if (i >= n) return 0; } while (get(b, 1) && b->left > 0);
        { int k = get(b, 4); const uint16_t c = o[i - 1]; if (!k) k = get(b, 11); if (k > n - i) k = n - i; while (k-- > 0) o[i++] = c; }
    } while (i < n && b->left > 0);
    while (i < n) o[i++] = 0; return 0;
}

int prores_head(const uint8_t *s, size_t n, Pic *p, void *head)
{
    Head *H = head; int hs; const uint8_t *q; if (n < 28 || RB32(s + 4) != 0x69637066) return -1;
    s += 8; hs = RB16(s); if (hs < 20 || (size_t)hs + 8 > n) return -1; H->w = RB16(s + 8); H->h = RB16(s + 10); H->deep = (s[12] >> 6) == 3; H->lace = s[12] >> 2 & 3; H->alpha = (s[17] & 15) == 1 ? 8 : (s[17] & 15) == 2 ? 16 : 0;
    if (!H->w || !H->h || (s[12] >> 6) < 2) return -1; H->scan = SCAN[H->lace ? 1 : 0]; q = s + 20;
    for (int c = 0; c < 2; c++) for (int i = 0; i < 64; i++) H->q[c][i] = 4;
    if (s[19] & 2) { if (q + 64 > s + hs) return -1; for (int i = 0; i < 64; i++) H->q[0][i] = H->q[1][i] = q[i]; q += 64; } if (s[19] & 1) { if (q + 64 > s + hs) return -1; for (int i = 0; i < 64; i++) H->q[1][i] = q[i]; }
    p->w = H->w; p->h = H->h; p->sx = !H->deep; p->sy = 0; p->alpha = H->alpha ? 1 : 0; p->matrix = s[16]; p->full = 0; p->bits = 12; return hs + 8;
}
/* the planes need room for whole macroblocks: sizes rounded up to 16 */
int prores(const uint8_t *s, size_t n, Pic *p)
{
    Head H; const int hs = prores_head(s, n, p, &H), mw = (H.w + 15) >> 4; const uint8_t *e = s + n; static int16_t co[32 * 64] __attribute__((aligned(16))); static uint16_t al[8 * 256]; int bad = 0; if (hs < 0) return -1; s += hs;
    for (int f = 0; f < (H.lace ? 2 : 1); f++) {
        const int low = H.lace && (H.lace == 2) != f, hh = H.lace ? low ? H.h >> 1 : (H.h + 1) >> 1 : H.h, mh = (hh + 15) >> 4; int ph, lg, count, per; uint32_t size; const uint8_t *tab, *d;
        if (e - s < 8) return -1; ph = s[0] >> 3; size = RB32(s + 1); lg = s[7] >> 4 & 3; if (ph < 8 || size > (size_t)(e - s) || size < (uint32_t)ph) return -1;
        per = (mw >> lg) + __builtin_popcount(mw & ((1 << lg) - 1)); count = per * mh; tab = s + ph; if (count * 2 > (int)size - ph) return -1; d = tab + count * 2;
        for (int my = 0; my < mh; my++) for (int mx = 0, k = 1 << lg; mx < mw; mx += k) {
            const int len = RB16(tab); const uint8_t *z = d; int h, qs, a, b, c; tab += 2; while (mx + k > mw) k >>= 1; d += len; if (d > s + size || len < 6) { bad++; if (d > s + size) return -1; continue; }
            h = z[0] >> 3; qs = z[1]; qs = qs < 1 ? 1 : qs > 224 ? 224 : qs; if (qs > 128) qs = (qs - 96) << 2; a = RB16(z + 2); b = RB16(z + 4); c = h > 7 ? RB16(z + 6) : len - h - a - b; if (h < 6 || c < 0 || h + a + b + c > len) { bad++; continue; }
            for (int pl = 0; pl < 3; pl++) {
                const int sz = pl == 0 ? a : pl == 1 ? b : c, wide = pl == 0 || H.deep, per4 = wide ? 4 : 2, nb = k * per4; const ptrdiff_t ln = p->st[pl], st = ln << (H.lace ? 1 : 0); Bits B; float q[64]; uint32_t rich = 0; /* which blocks are more than one flat colour */
                uint16_t *o = p->d[pl] + (low ? ln : 0) + my * 16 * st + mx * (wide ? 16 : 8); bits(&B, z + h + (pl > 0 ? a : 0) + (pl > 1 ? b : 0), sz); ZERO(co, nb * 128); if (sz && numbers(&B, co, nb, H.scan, &rich)) bad++;
                for (int i = 0; i < 64; i++) q[i] = H.q[pl > 0][i] * qs * (8.f / 64.f);
                for (int i = 0; i < nb; i++) { const int m = i / per4, r = i % per4; if (wide) block(co + i * 64, q, o + m * 16 + (pl ? r >> 1 : r & 1) * 8 + (pl ? r & 1 : r >> 1) * 8 * st, st, !(rich >> i & 1)); else block(co + i * 64, q, o + m * 8 + r * 8 * st, st, !(rich >> i & 1)); }
            }
            if (p->alpha) { const ptrdiff_t ln = p->st[3], st = ln << (H.lace ? 1 : 0); uint16_t *o = p->d[3] + (low ? ln : 0) + my * 16 * st + mx * 16; Bits B; const int from = h + a + b + c; if (len > from) { bits(&B, z + from, len - from); see(&B, al, k * 256, H.alpha); } else for (int i = 0; i < k * 256; i++) al[i] = 4095; for (int y = 0; y < 16; y++) CPY(o + y * st, al + y * k * 16, k * 32); }
        }
        s += size;
    }
    return bad;
}
