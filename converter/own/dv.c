/* DV and DVCPRO (25 and 50 Mbit/s), for StageWall's own converter: written after the standards (IEC 61834, SMPTE 314M). Copyright (C) 2026 Clinton Due.
 * shortcut: no DVCPRO HD (100 Mbit/s): it goes the old way, when someone has one */
#include "own.h"
#include "own_wave.h"
static const uint8_t PAIR[][2] = { /* how many zeros, how large. The codes stand in their order, so many of each length: SIZE */
    { 0, 1 }, { 0, 2 }, { 99, 0 }, { 1, 1 }, { 0, 3 }, { 0, 4 }, { 2, 1 }, { 1, 2 }, { 0, 5 }, { 0, 6 }, { 3, 1 }, { 4, 1 }, { 0, 7 }, { 0, 8 }, { 5, 1 }, { 6, 1 }, { 2, 2 }, { 1, 3 }, { 1, 4 }, { 0, 9 }, { 0, 10 }, { 0, 11 },
    { 7, 1 }, { 8, 1 }, { 9, 1 }, { 10, 1 }, { 3, 2 }, { 4, 2 }, { 2, 3 }, { 1, 5 }, { 1, 6 }, { 1, 7 }, { 0, 12 }, { 0, 13 }, { 0, 14 }, { 0, 15 }, { 0, 16 }, { 0, 17 }, { 11, 1 }, { 12, 1 }, { 13, 1 }, { 14, 1 }, { 5, 2 }, { 6, 2 }, { 3, 3 }, { 4, 3 }, { 2, 4 }, { 2, 5 }, { 1, 8 }, { 0, 18 }, { 0, 19 }, { 0, 20 }, { 0, 21 }, { 0, 22 },
    { 5, 3 }, { 3, 4 }, { 3, 5 }, { 2, 6 }, { 1, 9 }, { 1, 10 }, { 1, 11 }, { 0, 0 }, { 1, 0 }, { 6, 3 }, { 4, 4 }, { 3, 6 }, { 1, 12 }, { 1, 13 }, { 1, 14 }, { 2, 0 }, { 3, 0 }, { 4, 0 }, { 5, 0 }, { 7, 2 }, { 8, 2 }, { 9, 2 }, { 10, 2 }, { 7, 3 }, { 8, 3 }, { 4, 5 }, { 3, 7 }, { 2, 7 }, { 2, 8 }, { 2, 9 }, { 2, 10 }, { 2, 11 }, { 1, 15 }, { 1, 16 }, { 1, 17 } };
static const uint8_t SIZE[13] = { 0, 0, 1, 1, 4, 4, 4, 8, 16, 16, 7, 8, 20 };
static const uint8_t ZIG[2][64] = { { 0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 },
    { 0, 8, 1, 9, 16, 24, 2, 10, 17, 25, 32, 40, 48, 56, 33, 41, 18, 26, 3, 11, 4, 12, 19, 27, 34, 42, 49, 57, 50, 58, 35, 43, 20, 28, 5, 13, 6, 14, 21, 29, 36, 44, 51, 59, 52, 60, 37, 45, 22, 30, 7, 15, 23, 31, 38, 46, 53, 61, 54, 62, 39, 47, 55, 63 } }; /* the second: lines two by two, a sum and a difference */
static const uint8_t SHIFT[22][4] = { { 3, 3, 4, 4 }, { 3, 3, 4, 4 }, { 2, 3, 3, 4 }, { 2, 3, 3, 4 }, { 2, 2, 3, 3 }, { 2, 2, 3, 3 }, { 1, 2, 2, 3 }, { 1, 2, 2, 3 }, { 1, 1, 2, 2 }, { 1, 1, 2, 2 }, { 0, 1, 1, 2 }, { 0, 1, 1, 2 }, { 0, 0, 1, 1 }, { 0, 0, 1, 1 }, { 0, 0, 0, 1 } };
static struct { uint8_t len, run, amp; } T[8192]; static float WT[2][64]; static int built;
static void build(void)
{
    static const float C[8] = { 1.f, .98078528f, .92387953f, .83146961f, .70710678f, .55557023f, .38268343f, .19509032f }; const float w[8] = { 1, C[4] / (4 * C[7] * C[2]), C[4] / (2 * C[6]), 1 / (2 * C[5]), .875f, C[4] / C[3], C[4] / C[2], C[4] / C[1] }; int at = 0, i = 0;
    if (built) return; for (int l = 2; l < 13; l++) for (int k = 0; k < SIZE[l]; k++, i++) for (int e = at + (1 << (13 - l)); at < e; at++) { T[at].len = l; T[at].run = PAIR[i][0]; T[at].amp = PAIR[i][1]; }
    for (int r = 0; r < 64; r++, at++) { T[at].len = 13; T[at].run = r; T[at].amp = 0; } for (; at < 8192; at++) T[at].len = 15; /* 7 ones: how large in 8 bits */
    for (int k = 0; k < 64; k++) { WT[0][k] = 2 / (w[k & 7] * w[k >> 3]); WT[1][k] = 2 / (w[k & 7] * w[(k >> 4) * 2]); } WT[0][0] = WT[1][0] = 4; built = 1;
}
typedef struct { const uint8_t *p; int at, end; uint32_t v; int n; int i, shift[4], mode; float c[64]; } Block; /* at, end: its own bits; v, n: begun but not whole; i: 64 when it is done */
static inline int bit(const uint8_t *p, int at) { return p[at >> 3] >> (7 - (at & 7)) & 1; }
/* reads on in a stretch of bits: what the block had begun comes first */
static void more(Block *b, const uint8_t *p, int *at, int end)
{
    while (b->i < 64) {
        uint32_t v = b->v; int n = b->n, got = 0, len, amp; while (n + got < 16 && *at + got < end) { v |= (uint32_t)bit(p, *at + got) << (31 - n - got); got++; } n += got;
        { const int c = v >> 19; len = T[c].len; amp = T[c].amp; int run = T[c].run; if (len == 15) { amp = v >> 17 & 255; run = 0; } if (amp || len == 15) len++; if (len > n) { b->v = v; b->n = n; *at += got; return; } *at += len - b->n; b->v = 0; b->n = 0; if (run == 99) { b->i = 64; return; }
        b->i += run + 1; if (b->i > 63) { b->i = 64; return; } if (amp) { const int k = ZIG[b->mode][b->i], area = b->i < 6 ? 0 : b->i < 21 ? 1 : b->i < 43 ? 2 : 3; if (v >> (32 - len) & 1) amp = -amp; b->c[k] = (float)(amp * (1 << b->shift[area])) * WT[b->mode][k]; } }
    }
}
static void points(Block *b, uint16_t *o, ptrdiff_t st) /* out in 12 bits */
{
    v4 L[8], R[8], x[2][8]; const v4u *c = (const v4u *)b->c;
    for (int y = 0; y < 8; y++) { L[y] = c[y * 2] * S4(2.f); R[y] = c[y * 2 + 1] * S4(2.f); }
    if (!b->mode) { wave(L); wave(R); } else for (int h = 0; h < 2; h++) { v4 *q = h ? R : L, s[4], d[4]; /* four and four: half as many waves for the sums and the differences of the lines */
        for (int k = 0; k < 2; k++) { v4 *z = k ? d : s; const v4 a = q[k], e = q[4 + k], f = q[2 + k], g = q[6 + k], m = f * S4(1.306562965f) + g * S4(.5411961f), n = f * S4(.5411961f) - g * S4(1.306562965f); z[0] = a + e + m; z[3] = a + e - m; z[1] = a - e + n; z[2] = a - e - n; } for (int k = 0; k < 4; k++) { q[2 * k] = s[k] + d[k]; q[2 * k + 1] = s[k] - d[k]; } }
    for (int h = 0; h < 2; h++) { for (int i = 0; i < 4; i++) { x[h][i] = L[h * 4 + i]; x[h][i + 4] = R[h * 4 + i]; } turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]); wave(x[h]); turn(&x[h][0], &x[h][1], &x[h][2], &x[h][3]); turn(&x[h][4], &x[h][5], &x[h][6], &x[h][7]);
        for (int i = 0; i < 4; i++) ST16(o + (h * 4 + i) * st, x[h][i] + S4(2048.5f), x[h][i + 4] + S4(2048.5f)); }
}

/* fmt: 0 4:1:1, 1 4:2:0, 2 4:2:2 */
static int kind(const uint8_t *s, size_t n, int *seqs, int *chans, int *fmt)
{
    if (n < 120000 || (s[0] >> 5) || s[1] != (s[1] & 0xF7) || (s[80] >> 5) != 1) return -1; *seqs = s[3] & 0x80 ? 12 : 10; if (n < (size_t)*seqs * 12000) return -1; *chans = n >= (size_t)*seqs * 24000 ? 2 : 1; if ((s[80 * 5 + 48 + 3] & 31) == 0x14 || (s[80 * 5 + 48 + 3] & 31) == 0x18) return -1; if (n >= (size_t)*seqs * 48000) return -1; *fmt = *chans == 2 ? 2 : *seqs == 10 || (s[4] & 7) ? 0 : 1; return 0;
}
int dv_head(const uint8_t *s, size_t n, Pic *p) { int q, c, f; if (kind(s, n, &q, &c, &f) < 0) return -1; p->w = 720; p->h = q * 48; p->sx = 1; p->sy = f == 1; p->matrix = 6; p->bits = 12; return 0; }
int dv(const uint8_t *s, size_t n, Pic *p)
{
    static const uint8_t OFF[5] = { 2, 6, 8, 0, 4 }, COL[5] = { 18, 9, 27, 0, 36 }, START[5] = { 9, 4, 13, 0, 18 }, AREA[6] = { 112, 112, 112, 112, 80, 80 }; static Block b[30]; int seqs, chans, fmt; if (kind(s, n, &seqs, &chans, &fmt) < 0) return -1; build();
    for (int ch = 0; ch < chans; ch++) for (int q = 0; q < seqs; q++) for (int k = 0; k < 27; k++) {
        uint8_t pool[5 * 80 + 8], mine[88]; int len = 0, at = 0; const uint8_t *seq = s + ((size_t)ch * seqs + q) * 12000; ZERO(pool, sizeof(pool));
#define TO(z, m, v) do { if (v) (z)[(m) >> 3] |= 128 >> ((m) & 7); (m)++; } while (0)
        for (int m = 0; m < 5; m++) { /* five macroblocks share what bits they have left */
            const int nr = k * 5 + m; const uint8_t *d = seq + (6 + nr + nr / 15 + 1) * 80 + 3; const int qno = d[0] & 15; int from = 8, n1 = 0, a1 = 0, all = 1; ZERO(mine, sizeof(mine));
            for (int i = 0; i < 6; i++) { Block *x = b + m * 6 + i; int dc = 0, cl; ZERO(x, sizeof(*x)); x->at = from; x->end = from += AREA[i]; for (int j = 0; j < 9; j++) dc = dc << 1 | bit(d, x->at++); if (dc > 255) dc -= 512; x->mode = bit(d, x->at++); cl = bit(d, x->at) << 1 | bit(d, x->at + 1); x->at += 2; { static const uint8_t ADD[4] = { 6, 3, 0, 1 }; for (int j = 0; j < 4; j++) x->shift[j] = SHIFT[qno + ADD[cl]][j] + (cl == 3); } x->c[0] = dc * 4.f; more(x, d, &x->at, x->end); if (x->i > 63) while (x->at < x->end) TO(mine, n1, bit(d, x->at++)); }
            for (int i = 0; i < 6; i++) { Block *x = b + m * 6 + i; if (x->i < 64) more(x, mine, &a1, n1); if (x->i < 64) all = 0; } if (all) while (a1 < n1) TO(pool, len, bit(mine, a1++));
        }
        for (int i = 0; i < 30; i++) if (b[i].i < 64) more(b + i, pool, &at, len);
        for (int m = 0; m < 5; m++) {
            Block *x = b + m * 6; int X, Y; const ptrdiff_t a = p->st[0], c = p->st[1], e = p->st[2];
            if (fmt == 0) { const int r = (q + OFF[m]) % seqs, z = k + (m == 1 || m == 2 ? 3 : 0), row = z % 12 < 6 ? z % 12 : 11 - z % 12, half = (X = START[m] + z / 6) > 21; Y = row + r * 6; if (half) Y = Y * 2 - r * 6;
                { uint16_t *l = p->d[0] + Y * 8 * a + X * 32; if (half) for (int i = 0; i < 4; i++) points(x + i, l + (i & 1) * 8 + (i >> 1) * 8 * a, a); else for (int i = 0; i < 4; i++) points(x + i, l + i * 8, a); }
                for (int i = 0; i < 2; i++) { uint16_t t[64], *l = p->d[2 - i] + Y * 8 * (i ? c : e) + X * 16; const ptrdiff_t st = i ? c : e; points(x + 4 + i, t, 8); /* colour for four points across each: here for two */ if (half) for (int j = 0; j < 16; j++) for (int v = 0; v < 8; v++) l[j * st + v] = t[(j & 7) * 8 + (j >> 3) * 4 + (v >> 1)]; else for (int j = 0; j < 8; j++) for (int v = 0; v < 16; v++) l[j * st + v] = t[j * 8 + (v >> 1)]; } }
            else if (fmt == 1) { X = COL[m] + k / 3; Y = (k % 6 < 3 ? k % 6 : 5 - k % 6) + (q + OFF[m]) % seqs * 3; for (int i = 0; i < 4; i++) points(x + i, p->d[0] + (Y * 16 + (i >> 1) * 8) * a + X * 16 + (i & 1) * 8, a); points(x + 4, p->d[2] + Y * 8 * e + X * 8, e); points(x + 5, p->d[1] + Y * 8 * c + X * 8, c); }
            else { X = COL[m] + k / 3; Y = (k % 6 < 3 ? k % 6 : 5 - k % 6) + ((q + OFF[m]) % seqs * 2 + ch) * 3; points(x, p->d[0] + Y * 8 * a + X * 16, a); points(x + 2, p->d[0] + Y * 8 * a + X * 16 + 8, a); points(x + 4, p->d[2] + Y * 8 * e + X * 8, e); points(x + 5, p->d[1] + Y * 8 * c + X * 8, c); }
        }
    }
    return 0;
}
