/* StageWall's own converter: reading bits, and blocks of 8 × 8 waves back to points (ProRes, DNxHD). Copyright (C) 2026 Clinton Due. */
typedef struct { const uint8_t *p, *e; uint64_t v; int n; int64_t left; } Bits; /* v: the next bits, from the top; left: how many the file still has */
static inline void fill(Bits *b) { while (b->n <= 56) { b->v |= (uint64_t)(b->p < b->e ? *b->p : 0) << (56 - b->n); b->p++; b->n += 8; } }
static av_unused void bits(Bits *b, const uint8_t *p, int n) { b->p = p; b->e = p + n; b->v = 0; b->n = 0; b->left = (int64_t)n * 8; fill(b); }
static inline void skip(Bits *b, int k) { b->v <<= k; b->n -= k; b->left -= k; }
static inline uint32_t get(Bits *b, int k) { uint32_t r; if (!k) return 0; fill(b); r = b->v >> (64 - k); skip(b, k); return r; }
/* back from waves to points, first along the lines, then down. k: what the numbers of the block are multiplied with */
static inline void wave(v4 x[8])
{
    const v4 a = x[0] + x[4], b = x[0] - x[4], c = x[2] * S4(1.306562965f) + x[6] * S4(.5411961f), d = x[2] * S4(.5411961f) - x[6] * S4(1.306562965f), e0 = a + c, e1 = b + d, e2 = b - d, e3 = a - c;
    const v4 o0 = x[1] * S4(1.387039845f) + x[3] * S4(1.175875602f) + x[5] * S4(.785694958f) + x[7] * S4(.275899379f), o1 = x[1] * S4(1.175875602f) - x[3] * S4(.275899379f) - x[5] * S4(1.387039845f) - x[7] * S4(.785694958f);
    const v4 o2 = x[1] * S4(.785694958f) - x[3] * S4(1.387039845f) + x[5] * S4(.275899379f) + x[7] * S4(1.175875602f), o3 = x[1] * S4(.275899379f) - x[3] * S4(.785694958f) + x[5] * S4(1.175875602f) - x[7] * S4(1.387039845f);
    x[0] = e0 + o0; x[7] = e0 - o0; x[1] = e1 + o1; x[6] = e1 - o1; x[2] = e2 + o2; x[5] = e2 - o2; x[3] = e3 + o3; x[4] = e3 - o3;
}
static inline void turn(v4 *a, v4 *b, v4 *c, v4 *d)
{
    const v4 p = __builtin_shufflevector(*a, *b, 0, 4, 1, 5), q = __builtin_shufflevector(*a, *b, 2, 6, 3, 7), r = __builtin_shufflevector(*c, *d, 0, 4, 1, 5), s = __builtin_shufflevector(*c, *d, 2, 6, 3, 7);
    *a = __builtin_shufflevector(p, r, 0, 1, 4, 5); *b = __builtin_shufflevector(p, r, 2, 3, 6, 7); *c = __builtin_shufflevector(q, s, 0, 1, 4, 5); *d = __builtin_shufflevector(q, s, 2, 3, 6, 7);
}
static void block(const int16_t *in, const float *k, uint16_t *o, ptrdiff_t st, int flat)
{
    v4 L[8], R[8], x[2][8]; /* the left and the right half of the eight lines */
    if (flat) { float v = in[0] * k[0] + 2048.5f; const uint16_t q = v < 0 ? 0 : v > 4095 ? 4095 : (int)v; for (int y = 0; y < 8; y++) for (int i = 0; i < 8; i++) o[y * st + i] = q; return; }
    for (int y = 0; y < 8; y++) { L[y] = LD16(in + y * 8) * *(const v4u *)(k + y * 8); R[y] = LD16(in + y * 8 + 4) * *(const v4u *)(k + y * 8 + 4); }
    wave(L); wave(R);
    for (int h = 0; h < 2; h++) { for (int i = 0; i < 4; i++) { x[h][i] = L[h * 4 + i]; x[h][i + 4] = R[h * 4 + i]; } turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]); wave(x[h]); turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]);
        for (int i = 0; i < 4; i++) ST16(o + (h * 4 + i) * st, x[h][i] + S4(2048.5f), x[h][i + 4] + S4(2048.5f)); }
}

