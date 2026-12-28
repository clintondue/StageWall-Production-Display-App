/* The simpler formats, for StageWall's own converter: HAP and HAP Q, QuickTime Animation, and pictures that aren't packed. Copyright (C) 2026 Clinton Due. */
#include "own.h"
#define memcpy __builtin_memcpy
#define memset __builtin_memset

/* --- HAP: Snappy, unpacked, then the textures become points --- */
static int unhappy(const uint8_t *s, size_t n, uint8_t *o, size_t room)
{
    const uint8_t *e = s + n; size_t want = 0, at = 0; for (int k = 0; s < e; k += 7) { const int c = *s++; want |= (size_t)(c & 127) << k; if (c < 128 || k > 28) break; } if (want > room) return -1;
    while (s < e && at < want) { const int t = *s++; size_t l, back;
        if (!(t & 3)) { l = (t >> 2) + 1; if (l > 60) { const int b = l - 60; if (e - s < b) return -1; l = 0; for (int i = 0; i < b; i++) l |= (size_t)s[i] << (8 * i); l++; s += b; } if (l > (size_t)(e - s) || l > want - at) return -1; memcpy(o + at, s, l); s += l; at += l; continue; }
        if ((t & 3) == 1) { if (s >= e) return -1; l = (t >> 2 & 7) + 4; back = (size_t)(t >> 5) << 8 | *s++; } else if ((t & 3) == 2) { if (e - s < 2) return -1; l = (t >> 2) + 1; back = s[0] | s[1] << 8; s += 2; } else { if (e - s < 4) return -1; l = (t >> 2) + 1; back = RL32(s); s += 4; }
        if (!back || back > at || l > want - at) return -1; if (back >= l) memcpy(o + at, o + at - back, l); else for (size_t i = 0; i < l; i++) o[at + i] = o[at + i - back]; at += l; }
    return at == want ? (int)at : -1;
}
static const uint8_t *part(const uint8_t *s, const uint8_t *e, uint32_t *n, int *kind) { uint32_t k; if (e - s < 4) return 0; k = s[0] | s[1] << 8 | s[2] << 16; *kind = s[3]; s += 4; if (!k) { if (e - s < 4) return 0; k = RL32(s); s += 4; } if (k > (size_t)(e - s)) return 0; *n = k; return s; }
static int texture(const uint8_t *s, uint32_t n, int kind, uint8_t *t, size_t size)
{
    const uint8_t *e = s + n; if ((kind >> 4) == 10) { if (n < size) return -1; memcpy(t, s, size); return 0; } if ((kind >> 4) == 11) return unhappy(s, n, t, size) == (int)size ? 0 : -1; if ((kind >> 4) != 12) return -1;
    { uint32_t in; int k, c = 0; const uint8_t *d = part(s, e, &in, &k), *how = 0, *sz = 0, *of = 0, *p; size_t at = 0; if (!d || k != 1) return -1; p = d + in; for (const uint8_t *q = d; q < d + in;) { uint32_t m; int w; const uint8_t *z = part(q, d + in, &m, &w); if (!z) return -1; if (w == 2) { how = z; c = m; } else if (w == 3) sz = z; else if (w == 4) of = z; q = z + m; } if (!how || !sz) return -1;
      for (int i = 0; i < c; i++) { const uint32_t m = RL32(sz + i * 4); const uint8_t *q = of ? d + in + RL32(of + i * 4) : p; int r; if (q > e || m > (size_t)(e - q)) return -1; if (how[i] == 10) { if (m > size - at) return -1; memcpy(t + at, q, m); r = m; } else if ((r = unhappy(q, m, t + at, size - at)) < 0) return -1; at += r; if (!of) p += m; } return at == size ? 0 : -1; }
}
static void dxt1(const uint8_t *b, uint8_t (*o)[4], int alpha)
{
    const int c0 = b[0] | b[1] << 8, c1 = b[2] | b[3] << 8; int c[4][4]; uint32_t ix = RL32(b + 4); for (int i = 0; i < 2; i++) { const int v = i ? c1 : c0, r = v >> 11, g = v >> 5 & 63, l = v & 31; c[i][0] = r << 3 | r >> 2; c[i][1] = g << 2 | g >> 4; c[i][2] = l << 3 | l >> 2; c[i][3] = 255; }
    for (int k = 0; k < 3; k++) if (c0 > c1 || alpha) { c[2][k] = (2 * c[0][k] + c[1][k] + 1) / 3; c[3][k] = (c[0][k] + 2 * c[1][k] + 1) / 3; } else { c[2][k] = (c[0][k] + c[1][k]) >> 1; c[3][k] = 0; } c[2][3] = c[3][3] = 255;
    for (int p = 0; p < 16; p++, ix >>= 2) for (int k = 0; k < 4; k++) o[p][k] = c[ix & 3][k];
}
static void dxta(const uint8_t *b, uint8_t (*o)[4]) { int a[8]; uint64_t ix = 0; a[0] = b[0]; a[1] = b[1]; if (a[0] > a[1]) for (int i = 1; i < 7; i++) a[i + 1] = ((7 - i) * a[0] + i * a[1] + 3) / 7; else { for (int i = 1; i < 5; i++) a[i + 1] = ((5 - i) * a[0] + i * a[1] + 2) / 5; a[6] = 0; a[7] = 255; } for (int i = 0; i < 6; i++) ix |= (uint64_t)b[2 + i] << (8 * i); for (int p = 0; p < 16; p++, ix >>= 3) o[p][3] = a[ix & 7]; }
/* gives RGBA. Returns 1 when it can be seen through, 0 when not, less when it can't be read */
int hap(const uint8_t *s, size_t n, int w, int h, uint8_t *o, ptrdiff_t st, void *(*room)(size_t))
{
    const int bw = (w + 3) >> 2, bh = (h + 3) >> 2; uint32_t m; int kind, see = 0; const uint8_t *e = s + n, *d = part(s, e, &m, &kind); uint8_t *t; int many = 1; const uint8_t *q = s; if (!d) return -1; if (kind == 13) { q = d; e = d + m; many = 2; }
    t = room((size_t)bw * bh * 16);
    for (int i = 0; i < many && q < e; i++) { int f, one; d = part(q, e, &m, &kind); if (!d) return -1; q = d + m; f = kind & 15; one = f == 11 || f == 1 ? 8 : 16; if (f != 11 && f != 14 && f != 15 && f != 1) return -2; if (texture(d, m, kind, t, (size_t)bw * bh * one)) return -1; if (f == 14 || f == 1) see = 1;
        for (int y = 0; y < bh; y++) for (int x = 0; x < bw; x++) { const uint8_t *b = t + ((size_t)y * bw + x) * one; uint8_t v[16][4]; if (f == 1) { dxta(b, v); } else if (f == 11) dxt1(b, v, 0); else { dxt1(b + 8, v, 1); dxta(b, v); }
            if (f == 15) for (int p = 0; p < 16; p++) { const int sc = (v[p][2] >> 3) + 1, co = (v[p][0] - 128) / sc, cg = (v[p][1] - 128) / sc, Y = v[p][3], r = Y + co - cg, g = Y + cg, l = Y - co - cg; v[p][0] = r < 0 ? 0 : r > 255 ? 255 : r; v[p][1] = g < 0 ? 0 : g > 255 ? 255 : g; v[p][2] = l < 0 ? 0 : l > 255 ? 255 : l; v[p][3] = 255; }
            for (int j = 0; j < 4; j++) { const int Y = y * 4 + j; if (Y >= h) break; for (int k = 0; k < 4; k++) { const int X = x * 4 + k; uint8_t *z; if (X >= w) break; z = o + Y * st + X * 4; if (f == 1) z[3] = v[j * 4 + k][3]; else memcpy(z, v[j * 4 + k], 4); } } } }
    return see;
}

/* --- QuickTime Animation: only what changed since the picture before. o: that picture, RGBA --- */
int animation(const uint8_t *s, size_t n, int w, int h, int depth, uint8_t *o, ptrdiff_t st)
{
    const uint8_t *e = s + n; int y = 0, rows = h, by = depth == 32 ? 4 : depth == 24 ? 3 : 2; if (depth != 16 && depth != 24 && depth != 32) return -2; if (n < 8) return 0; s += 4; if (RB16(s) & 8) { if (n < 14) return 0; y = RB16(s + 2); rows = RB16(s + 6); s += 10; } else s += 2;
#define PUT(q) { uint8_t *z = o + y * st + x * 4; if (by == 4) { z[0] = (q)[1]; z[1] = (q)[2]; z[2] = (q)[3]; z[3] = (q)[0]; } else if (by == 3) { z[0] = (q)[0]; z[1] = (q)[1]; z[2] = (q)[2]; z[3] = 255; } else { const int v = RB16(q), r = v >> 10 & 31, g = v >> 5 & 31, b = v & 31; z[0] = r << 3 | r >> 2; z[1] = g << 3 | g >> 2; z[2] = b << 3 | b >> 2; z[3] = 255; } x++; }
    for (; rows > 0 && y < h; rows--, y++) { int x; if (s >= e || !*s) break; x = *s++ - 1; for (;;) { int c; if (s >= e) return 0; c = (int8_t)*s++; if (c == -1) break; if (!c) { if (s >= e) return 0; x += *s++ - 1; } else if (c < 0) { if (e - s < by || x - c > w) return -1; for (int i = 0; i < -c; i++) PUT(s) s += by; } else { if (e - s < c * by || x + c > w) return -1; for (int i = 0; i < c; i++, s += by) PUT(s) } } }
    return 0;
}

/* --- not packed at all. fmt: 1 BGR24, 2 BGRA32, 3 RGB24, 4 ARGB32, 5 five bits a colour (little), 6 the same (big), all RGBA after this --- */
int bare(const uint8_t *s, size_t n, int w, int h, int fmt, int down, uint8_t *o, ptrdiff_t st)
{
    const int by = fmt == 1 || fmt == 3 ? 3 : fmt >= 5 ? 2 : 4; const size_t line = down >= 0 ? ((size_t)w * by + 3) & ~(size_t)3 : ((size_t)w * by + 1) & ~(size_t)1; if (n < line * (h - 1) + (size_t)w * by) return -1;
    for (int y = 0; y < h; y++) { const uint8_t *q = s + line * (down > 0 ? h - 1 - y : y); uint8_t *z = o + y * st; for (int x = 0; x < w; x++, q += by, z += 4) { if (fmt <= 2) { z[0] = q[2]; z[1] = q[1]; z[2] = q[0]; z[3] = 255; } else if (fmt == 3) { z[0] = q[0]; z[1] = q[1]; z[2] = q[2]; z[3] = 255; } else if (fmt == 4) { z[0] = q[1]; z[1] = q[2]; z[2] = q[3]; z[3] = q[0]; } else { const int v = fmt == 5 ? q[0] | q[1] << 8 : RB16(q), r = v >> 10 & 31, g = v >> 5 & 31, b = v & 31; z[0] = r << 3 | r >> 2; z[1] = g << 3 | g >> 2; z[2] = b << 3 | b >> 2; z[3] = 255; } } }
    return 0;
}
/* YUV in one stream. fmt: 1 UYVY, 2 YUY2, 3 v210 (ten bits). Into planes of 16-bit numbers */
int woven(const uint8_t *s, size_t n, int fmt, Pic *p)
{
    const int w = p->w, h = p->h; const size_t line = fmt == 3 ? (size_t)(w + 47) / 48 * 128 : ((size_t)w * 2 + 3) & ~(size_t)3; if (n < line * h) { if (fmt == 3 || n < (size_t)w * 2 * h) return -1; }
    for (int y = 0; y < h; y++) { const uint8_t *q = s + (n < line * h ? (size_t)w * 2 : line) * y; uint16_t *Y = p->d[0] + y * p->st[0], *U = p->d[1] + y * p->st[1], *V = p->d[2] + y * p->st[2];
        if (fmt < 3) { const int a = fmt == 1; for (int x = 0; x < (w + 1) / 2; x++, q += 4) { Y[2 * x] = q[a]; Y[2 * x + 1] = q[a + 2]; U[x] = q[!a]; V[x] = q[!a + 2]; } }
        else for (int x = 0; x < w; x += 6, q += 16) { const uint32_t a = RL32(q), b = RL32(q + 4), c = RL32(q + 8), d = RL32(q + 12); uint16_t *y6 = Y + x, *u = U + x / 2, *v = V + x / 2; u[0] = a & 1023; y6[0] = a >> 10 & 1023; v[0] = a >> 20 & 1023; y6[1] = b & 1023; u[1] = b >> 10 & 1023; y6[2] = b >> 20 & 1023; v[1] = c & 1023; y6[3] = c >> 10 & 1023; u[2] = c >> 20 & 1023; y6[4] = d & 1023; v[2] = d >> 10 & 1023; y6[5] = d >> 20 & 1023; } }
    return 0;
}
