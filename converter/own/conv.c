/* StageWall's own converter, the part that reckons: a frame of a file in, a frame of HAP out. Copyright (C) 2026 Clinton Due.
 * Runs as WebAssembly in background workers, the same on every computer (chromium/convown.js). To build it: converter/own/build.sh */
#include "own.h"
#define memcpy __builtin_memcpy
#define memset __builtin_memset
static inline void AV_WL32(uint8_t *p, uint32_t v) { memcpy(p, &v, 4); }
typedef struct SwYuv { float ys, yo, rv, gu, gv, bu, co; int sx, sy, wide, mid; } SwYuv;
uint8_t sw_one5[256][2], sw_one6[256][2];
#define VW 4
#define SUF _own
#include "../swhap_template.h"
size_t ff_happy_max(size_t n); size_t ff_happy(const uint8_t *src, size_t n, uint8_t *dst);

/* memory: one pile, emptied for every frame */
#ifdef __wasm__
extern uint8_t __heap_base; static uintptr_t top, base;
void *room(size_t n) { const uintptr_t p = (top + 63) & ~(uintptr_t)63, e = p + n, have = __builtin_wasm_memory_size(0) * 65536ul; if (e > have && __builtin_wasm_memory_grow(0, (e - have + 65535) >> 16) == (size_t)-1) __builtin_trap(); top = e; return (void *)p; }
static void empty(void) { if (!base) base = (uintptr_t)&__heap_base; top = base; }
static void *keep(size_t n) { void *p; empty(); p = room(n); memset(p, 0, n); base = top; return p; } /* stays from frame to frame */
static void *grow(size_t n) { void *p = room(n); memset(p, 0, n); base = top; return p; } /* the same, behind the packet that is being read */
#define OUT(n) __attribute__((export_name(n)))
#else
#include <stdlib.h>
void *room(size_t n) { return aligned_alloc(64, (n + 127) & ~(size_t)63); }
static void empty(void) {}
static void *keep(size_t n) { return calloc(n, 1); }
static void *grow(size_t n) { return calloc(n, 1); }
#define OUT(n)
#endif
#define ABS(x) ((x) < 0 ? -(x) : (x))
/* for one flat colour: the pair of end points whose 2:1 mix comes closest, and of those the nearest to each other */
static void one(uint8_t t[256][2], int bits)
{
    const int n = 1 << bits;
    for (int c = 0; c < 256; c++) { int best = 1 << 30;
        for (int a = 0; a < n; a++) for (int b = 0; b < n; b++) { const int x = bits == 5 ? a << 3 | a >> 2 : a << 2 | a >> 4, y = bits == 5 ? b << 3 | b >> 2 : b << 2 | b >> 4, e = 50 * ABS(4 * x + 2 * y - 6 * c - 1) + 9 * ABS(x - y); if (e < best) { best = e; t[c][0] = a; t[c][1] = b; } } }
}
OUT("start") void start(void) { one(sw_one5, 5); one(sw_one6, 6); empty(); }
/* place for a frame of the file: n bytes and a few zeros behind them */
OUT("place") uint8_t *place(size_t n) { empty(); { uint8_t *p = room(n + 64); memset(p + n, 0, 64); return p; } }

OUT("place2") uint8_t *place2(size_t n) { return room(n); } /* more of it, behind the first */
static int middle; OUT("middle") void middle_(int q) { middle = q; } /* JPEG: colour stands in the middle of its points */
/* which way from YUV to RGB. m: the number the file gives its matrix (1 BT.709, 5 and 6 BT.601, 9 BT.2020) */
static void colours(SwYuv *y, int m, int full, int bits, int sx, int sy, int wide)
{
    const float kr = m == 1 ? .2126f : m == 9 || m == 10 ? .2627f : m == 7 ? .212f : m == 4 ? .3f : .299f, kb = m == 1 ? .0722f : m == 9 || m == 10 ? .0593f : m == 7 ? .087f : m == 4 ? .11f : .114f, kg = 1 - kr - kb, s = 1 << (bits - 8), t = (1 << bits) - 1, cs = (full ? 255 / t : 255 / (224 * s)) / 4;
    y->ys = full ? 255 / t : 255 / (219 * s); y->yo = full ? 0 : -16 * s * y->ys; y->co = 4 * 128 * s; y->rv = 2 * (1 - kr) * cs; y->bu = 2 * (1 - kb) * cs; y->gv = y->rv * kr / kg; y->gu = y->bu * kb / kg; y->sx = sx; y->sy = sy; y->wide = wide; y->mid = middle;
}
/* a picture whose planes have bytes (wide 0) or 16-bit numbers (1) */
typedef struct { Pic p; int wide; const uint8_t *d[4]; ptrdiff_t st[4]; int packed; } Src; /* packed: RGBA already. st in bytes */
/* HDR: the same colours for a usual screen, looked up in 33 × 33 × 33 of them (own.js makes those: hdrTable), and between four of them. Numbers are 64 times as large */
static int hdr_; static int16_t cube[33 * 33 * 33 * 4] __attribute__((aligned(16))); OUT("hdr") int16_t *hdr(void) { hdr_ = 1; return cube; }
static void hdr_line(uint8_t *o, int w)
{
    static uint8_t at[256]; static int16_t in[256]; if (!at[255]) for (int i = 0; i < 256; i++) { const int v = i * 32 * 256 / 255, k = v >> 8 > 31 ? 31 : v >> 8; at[i] = k; in[i] = v - k * 256; }
    enum { RR = 33 * 33 * 4, GG = 33 * 4, BB = 4 }; static const int16_t TO[8][2] = { { BB, BB + GG }, { BB, BB + RR }, { GG, GG + BB }, { BB, BB + RR }, { RR, RR + BB }, { RR, RR + BB }, { GG, GG + RR }, { RR, RR + GG } }; /* which way first, by r ≥ g, g ≥ b, r ≥ b */
    for (int x = 0; x < w; x++, o += 4) {
        const int r = in[o[0]], g = in[o[1]], b = in[o[2]]; const int16_t *q = cube + at[o[0]] * RR + at[o[1]] * GG + at[o[2]] * BB; const int k = (r >= g) | (g >= b) << 1 | (r >= b) << 2, x1 = r > g ? r : g, x0 = r > g ? g : r, a = x1 > b ? x1 : b, z = x0 < b ? x0 : b, m = r + g + b - a - z, A = TO[k][0], M = TO[k][1]; /* from the largest step to the smallest */
#define PT(d, k) wasm_i32x4_mul(wasm_i32x4_load16x4(q + (d)), wasm_i32x4_splat(k))
        { const v128_t s = wasm_i32x4_shr(wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_add(PT(0, 256 - a), PT(A, a - m)), wasm_i32x4_add(PT(M, m - z), PT(RR + GG + BB, z))), wasm_i32x4_splat(8192)), 14), t = wasm_i16x8_narrow_i32x4(s, s); const uint32_t c = wasm_i32x4_extract_lane(wasm_u8x16_narrow_i16x8(t, t), 0); o[0] = c; o[1] = c >> 8; o[2] = c >> 16; }
    }
}
static void line_of(const Src *s, const SwYuv *c, int y, uint8_t *o, int16_t *tmp, int pre)
{
    const int w = s->p.w, h = s->p.h;
    if (s->packed) memcpy(o, s->d[0] + y * s->st[0], w * 4);
    else if (s->p.rgb) { const uint16_t *r = (const uint16_t *)(s->d[0] + y * s->st[0]), *g = (const uint16_t *)(s->d[1] + y * s->st[1]), *b = (const uint16_t *)(s->d[2] + y * s->st[2]); const int k = s->p.bits - 8, u = k ? 1 << (k - 1) : 0; for (int x = 0; x < w; x++) { int R = (r[x] + u) >> k, G = (g[x] + u) >> k, B = (b[x] + u) >> k; o[x * 4] = R > 255 ? 255 : R; o[x * 4 + 1] = G > 255 ? 255 : G; o[x * 4 + 2] = B > 255 ? 255 : B; o[x * 4 + 3] = 255; } }
    else { const int sy = s->p.sy, ch = sy ? (h + 1) >> 1 : h, a = sy ? y >> 1 : y; int n = sy ? y & 1 ? a + 1 : a - 1 : a; if (n < 0) n = 0; if (n >= ch) n = ch - 1; { const uint8_t *U[2] = { s->d[1] + a * s->st[1], s->d[1] + n * s->st[1] }, *V[2] = { s->d[2] + a * s->st[2], s->d[2] + n * s->st[2] }; yuv_line_own(c, s->d[0] + y * s->st[0], (const uint8_t *const *)U, (const uint8_t *const *)V, 3, o, tmp, w); } }
    if (s->p.alpha && !s->packed) { const uint8_t *q = s->d[3] + y * s->st[3]; const int k = s->p.bits - 8; if (s->wide) for (int x = 0; x < w; x++) { const int v = ((const uint16_t *)q)[x] >> k; o[x * 4 + 3] = v; } else for (int x = 0; x < w; x++) o[x * 4 + 3] = q[x]; }
    if (hdr_) hdr_line(o, w);
    if (pre) for (int x = 0; x < w; x++) { const int a = o[x * 4 + 3]; if (a && a < 255) for (int i = 0; i < 3; i++) { const int v = (o[x * 4 + i] * 255 + (a >> 1)) / a; o[x * 4 + i] = v > 255 ? 255 : v; } }
}
static int turn; OUT("turn") void turn_(int q) { turn = q & 3; } /* quarters to the right */
static int got, wrong; /* how long the frame is; how many places of the source couldn't be read */
OUT("got") int got_(void) { return got; }
OUT("wrong") int wrong_(void) { return wrong; }
static int info[8]; OUT("info") int *info_(void) { return info; }

static uint8_t *bundle(const uint8_t *t, size_t tex, int alpha, int chunks)
{
    const int one4 = alpha ? 16 : 8; size_t each, body; int hd; uint8_t *o, *out;
    /* a frame of HAP: its size and kind, how it is packed in how many pieces, the pieces */
    each = tex / one4 / chunks * one4; hd = 8 + 4 + 4 + chunks + 4 + 4 * chunks; o = out = room(hd + (size_t)(chunks + 1) * ff_happy_max(each) + one4 * chunks * 2); body = hd;
    for (int i = 0; i < chunks; i++) { const size_t from = i * each, n = i == chunks - 1 ? tex - from : each; size_t k = ff_happy(t + from, n, out + body); int kind = 11; if (k >= n) { memcpy(out + body, t + from, n); k = n; kind = 10; } out[16 + i] = kind; AV_WL32(out + 16 + chunks + 4 + i * 4, (uint32_t)k); body += k; }
    ZERO(o, 4); o[3] = alpha ? 0xCE : 0xCB; AV_WL32(o + 4, (uint32_t)(body - 8)); { const uint32_t n = 4 + chunks + 4 + 4 * chunks; o[8] = n; o[9] = n >> 8; o[10] = n >> 16; o[11] = 1; } o[12] = chunks; o[13] = o[14] = 0; o[15] = 2; { uint8_t *z = o + 16 + chunks; const int n = 4 * chunks; z[0] = n; z[1] = n >> 8; z[2] = 0; z[3] = 3; }
    got = (int)body; return out;
}
OUT("blocks") uint8_t *blocks(const uint8_t *t, size_t tex, int alpha, int chunks) { return bundle(t, tex, alpha, chunks); } /* textures that the graphics card made */

static int plain_; OUT("plain") void plain(int q) { plain_ = q; } /* 1: the picture comes out in RGBA, for the graphics card to make HAP of */
/* matrix, full: what the file says (−1: what the frame itself says; else by its size). tw, th: how large it comes out (0: as it is) */
static uint8_t *make(Src *s, int alpha, int pre, int chunks, int matrix, int full, int tw, int th)
{
    const int lit = hdr_;
    if (turn) { /* first the whole picture in RGBA, then turned */
        const int w = s->p.w, h = s->p.h, nw = turn & 1 ? h : w, nh = turn & 1 ? w : h; uint32_t *a = room((size_t)w * h * 4 + 64), *b = room((size_t)w * h * 4 + 64); int16_t *t = room((w + 40) * 10); SwYuv c = { 0 }; int m = matrix; if (m <= 0 || m == 2) m = s->p.matrix; if (m <= 0 || m == 2 || m == 3) m = nh >= 720 || nw >= 1280 ? 1 : 6; if (!s->packed && !s->p.rgb) colours(&c, m, full < 0 ? s->p.full : full, s->p.bits, s->p.sx, s->p.sy, s->wide);
        { uint8_t *l = room(w * 4 + 64); for (int y = 0; y < h; y++) { line_of(s, &c, y, l, t, pre); memcpy(a + (size_t)y * w, l, w * 4); } }
        for (int y = 0; y < nh; y++) for (int x = 0; x < nw; x++) b[(size_t)y * nw + x] = turn == 1 ? a[(size_t)(h - 1 - x) * w + y] : turn == 2 ? a[(size_t)(h - 1 - y) * w + w - 1 - x] : a[(size_t)x * w + w - 1 - y];
        ZERO(s, sizeof(*s)); s->p.w = nw; s->p.h = nh; s->packed = 1; s->d[0] = (uint8_t *)b; s->st[0] = nw * 4; pre = 0; hdr_ = 0; /* (both are done) */
    }
    const int w = s->p.w, h = s->p.h, W = tw ? tw : w, H = th ? th : h, bw = (W + 3) >> 2, bh = (H + 3) >> 2, one4 = alpha ? 16 : 8, stride = bw * 16 + 64; const size_t tex = (size_t)bw * bh * one4; SwYuv c = { 0 };
    uint8_t *t = plain_ ? room((size_t)W * 4 * H + 64) : room(tex), *strip = room(stride * 4), *out; int16_t *tmp = room((w + 40) * 10); const int same = W == w && H == h; uint8_t *ln = same ? NULL : room(w * 4 + 64); uint32_t *sum = same ? NULL : room(W * 16 + 64);
    if (matrix <= 0 || matrix == 2) matrix = s->p.matrix; if (matrix <= 0 || matrix == 2 || matrix == 3) matrix = h >= 720 || w >= 1280 ? 1 : 6; if (!s->packed && !s->p.rgb) colours(&c, matrix, full < 0 ? s->p.full : full, s->p.bits, s->p.sx, s->p.sy, s->wide);
    { int have = -1; for (int r = 0; r < bh; r++) {
        for (int k = 0; k < 4; k++) { int y = r * 4 + k; uint8_t *q = plain_ ? t + (size_t)y * W * 4 : strip + k * stride; if (y >= H) { if (plain_) break; y = H - 1; }
            if (same) line_of(s, &c, y, q, tmp, pre);
            else { /* smaller: every point is the mean of those it stands for; larger: the nearest */
                int a = (int)((int64_t)y * h / H), b = (int)((int64_t)(y + 1) * h / H); if (b <= a) b = a + 1; ZERO(sum, W * 16);
                for (int v = a; v < b; v++) { if (v != have) { line_of(s, &c, v, ln, tmp, pre); have = v; } for (int x = 0; x < W; x++) { int m = (int)((int64_t)x * w / W), n = (int)((int64_t)(x + 1) * w / W); uint32_t S[4] = { 0 }; if (n <= m) n = m + 1; for (int i = m; i < n; i++) for (int j = 0; j < 4; j++) S[j] += ln[i * 4 + j]; for (int j = 0; j < 4; j++) sum[x * 4 + j] += S[j] * 16 / (n - m); } }
                for (int x = 0; x < W * 4; x++) q[x] = (sum[x] + (b - a) * 8) / ((b - a) * 16); }
            if (!plain_) for (int x = W; x < bw * 4; x++) memcpy(q + x * 4, q + (W - 1) * 4, 4); }
        if (!plain_) dxt_row_own(strip, stride, t + (size_t)r * bw * one4, bw * 4, alpha); } }
    if (plain_) { got = W * 4 * H; out = t; } else out = bundle(t, tex, alpha, chunks); info[0] = w; info[1] = h; info[2] = alpha; hdr_ = lit; return out;
}
static void planes(Pic *p, Src *s, int big) /* room for a picture of 16-bit numbers, up to whole blocks of `big` */
{
    const int W = (p->w + big - 1) / big * big + 16, H = (p->h + 2 * big - 1) / big * big; for (int k = 0; k < 4; k++) { const int half = (k == 1 || k == 2) && p->sx, low = (k == 1 || k == 2) && p->sy; if (k == 3 && !p->alpha) break; p->st[k] = half ? W / 2 : W; p->d[k] = room((size_t)p->st[k] * (low ? H / 2 : H) * 2); }
    s->p = *p; s->wide = 1; for (int k = 0; k < 4; k++) { s->d[k] = (const uint8_t *)p->d[k]; s->st[k] = p->st[k] * 2; }
}
static int gw, gh, gd, gf; static uint8_t *last; /* what the file says: width, height, depth, which kind of it; the picture before */
OUT("about") void about(int w, int h, int d, int f) { gw = w; gh = h; gd = d; gf = f; last = 0; cfhd_ready(0, 0); }
/* kinds of frames. 1: ProRes, 2: HAP, 3: QuickTime Animation, 4: not packed, RGB (gf: how), 5: not packed, YUV in one stream (gf), 6: the same in planes (gf: 1 I420, 2 YV12, 3 NV12), 7: DNxHD and DNxHR, 8: Notch LC, 9: DV, 10: CineForm, from 11: old.c, 40: DXV High Quality */
static Pic old_; /* kinds from 11 on (old.c): opened with what the file says about them, in front of the first frame. info() has whether it is see-through */
OUT("told") int told(int kind, const uint8_t *in, size_t n, int d) { const int r = old_open(kind, in, n, gw, gh, d, grow, &old_); info[2] = old_.alpha; return r; }
OUT("frame") uint8_t *frame(int kind, const uint8_t *in, size_t n, int alpha, int pre, int chunks, int matrix, int full, int tw, int th)
{
    Src s; Pic p; ZERO(&s, sizeof(s)); ZERO(&p, sizeof(p)); got = wrong = 0;
    if (kind == 1) { static uint8_t H[1024] __attribute__((aligned(16))); if (prores_head(in, n, &p, H) < 0) return 0; planes(&p, &s, 16); wrong = prores(in, n, &p); if (wrong < 0) return 0; }
    else if (kind == 2) { uint8_t *o = room((size_t)gw * gh * 4); ZERO(o, (size_t)gw * gh * 4); wrong = hap(in, n, gw, gh, o, gw * 4, room); if (wrong < 0) return 0; s.p.w = gw; s.p.h = gh; s.p.alpha = wrong; wrong = 0; s.packed = 1; s.d[0] = o; s.st[0] = gw * 4; }
    else if (kind == 3) { if (!last) return 0; if (animation(in, n, gw, gh, gd, last, gw * 4) < 0) return 0; s.p.w = gw; s.p.h = gh; s.p.alpha = gd == 32; s.packed = 1; s.d[0] = last; s.st[0] = gw * 4; }
    else if (kind == 4) { uint8_t *o = room((size_t)gw * gh * 4); if (bare(in, n, gw, gh, gf & 15, (gf >> 4) - 1, o, gw * 4) < 0) return 0; s.p.w = gw; s.p.h = gh; s.p.alpha = (gf & 15) == 4; s.packed = 1; s.d[0] = o; s.st[0] = gw * 4; }
    else if (kind == 5) { p.w = gw; p.h = gh; p.sx = 1; p.bits = gf == 3 ? 10 : 8; planes(&p, &s, 48); if (woven(in, n, gf, &p) < 0) return 0; s.wide = 1; }
    else if (kind == 6) { const int cw = (gw + 1) >> 1, ch = (gh + 1) >> 1; const size_t y = (size_t)gw * gh; if (n < y + 2 * (size_t)cw * ch) return 0; s.p.w = gw; s.p.h = gh; s.p.sx = s.p.sy = 1; s.p.bits = 8; s.d[0] = in; s.st[0] = gw; if (gf == 3) { uint8_t *u = room(2 * (size_t)cw * ch); for (size_t i = 0; i < (size_t)cw * ch; i++) { u[i] = in[y + 2 * i]; u[(size_t)cw * ch + i] = in[y + 2 * i + 1]; } s.d[1] = u; s.d[2] = u + (size_t)cw * ch; } else { s.d[gf == 1 ? 1 : 2] = in + y; s.d[gf == 1 ? 2 : 1] = in + y + (size_t)cw * ch; } s.st[1] = s.st[2] = cw; }
    else if (kind == 7) { if (dnx_head(in, n, &p) < 0) return 0; planes(&p, &s, 16); wrong = dnx(in, n, &p); if (wrong < 0) return 0; }
    else if (kind == 8) { if (notch_head(in, n, gw, gh, &p) < 0) return 0; planes(&p, &s, 16); wrong = notch(in, n, &p, room); if (wrong < 0) return 0; }
    else if (kind == 9) { if (dv_head(in, n, &p) < 0) return 0; planes(&p, &s, 16); wrong = dv(in, n, &p); if (wrong < 0) return 0; }
    else if (kind == 10) { if (cfhd_head(in, n, &p) < 0) return 0; planes(&p, &s, 16); wrong = cfhd(in, n, &p, room); if (wrong < 0) return 0; }
    else if (kind == 40) { uint8_t *o = room((size_t)gw * gh * 4); const int a = dxvhq(in, n, gw, gh, o, gw * 4, room); if (a < 0) return 0; s.p.w = gw; s.p.h = gh; s.p.alpha = a; s.packed = 1; s.d[0] = o; s.st[0] = gw * 4; }
    else if (kind > 10) { p = old_; planes(&p, &s, 16); wrong = old(in, n, &p); if (wrong < 0) return 0; }
    else return 0;
    if (alpha < 0) alpha = s.p.alpha; return make(&s, alpha, pre, chunks, matrix, full, tw, th);
}
/* a picture that something else decoded, in planes. fmt: 0 RGBA, 1 YUV 4:2:0, 2 4:2:2, 3 4:4:4; bits 8…16; o: where each plane begins, l: how long its lines are (bytes) */
OUT("picture") uint8_t *picture(int fmt, int bits, const uint8_t *in, const int *o, const int *l, int w, int h, int alpha, int pre, int chunks, int matrix, int full, int tw, int th)
{
    Src s; ZERO(&s, sizeof(s)); s.p.w = w; s.p.h = h; s.p.bits = bits; s.p.alpha = alpha > 0; s.p.sx = fmt == 1 || fmt == 2; s.p.sy = fmt == 1; s.wide = bits > 8; s.packed = !fmt; for (int k = 0; k < 4; k++) { s.d[k] = in + o[k]; s.st[k] = l[k]; } got = wrong = 0;
    return make(&s, alpha, pre, chunks, matrix, full, tw, th);
}
OUT("first") void first(void) { last = keep((size_t)gw * gh * 4 + 64); cfhd_ready(last, (size_t)gw * gh * 4); } /* before the first frame of a kind that builds on the one before (3, and 10 when its frames lie in pairs) */
OUT("head") int head(int kind, const uint8_t *in, size_t n) /* what a frame says about itself: info() has width, height, see-through */
{
    Pic p; static uint8_t H[1024] __attribute__((aligned(16))); ZERO(&p, sizeof(p)); if (kind == 10) info[5] = cfhd_two(in, n); if (kind == 10 ? cfhd_head(in, n, &p) < 0 : kind == 7 ? dnx_head(in, n, &p) < 0 : kind != 1 || prores_head(in, n, &p, H) < 0) return -1; info[0] = p.w; info[1] = p.h; info[2] = p.alpha; info[3] = p.bits; info[4] = p.matrix; return 0;
}
/* a video whose pictures build on each other, one worker for all of them: opened with what the file says about it, then packet by packet. made: the picture, as YUV 4:2:0; info has which packet it is from. kind: 0 MPEG-4, 1 WMV 9, 2 VC-1 Advanced, 3 MPEG-1 and 2, 4 H.265, 5 H.263, 6 old Flash, 7 Theora, 8 VP6, 9 the early Microsoft ones, 10 and 11 Sorenson 1 and 3 */
static uint8_t about_[1 << 16]; static int sort;
OUT("vopen") int vopen(int kind, int w, int h, const uint8_t *in, size_t n) { sort = kind; if (n > sizeof(about_)) n = sizeof(about_); memcpy(about_, in, n); info[2] = 0; if (kind == 7) return theora_open(w, h, about_, n, keep); if (kind == 8) return vp6_open(w, h, about_, n, keep); if (kind == 11) return svq3_open(w, h, about_, n, keep); if (kind == 10) return svq1_open(w, h, keep); if (kind == 9) return ms_open(w, h, about_, n, keep); if (kind == 4) return hevc_open(w, h, about_, n, grow); return kind == 3 ? mpeg2_open(w, h, about_, n, keep) : kind && kind < 5 ? vc1_open(w, h, about_, n, kind == 2, keep) : mpeg4_open(w, h, about_, n, keep); }
OUT("vframe") int vframe(uint8_t *in, size_t n, int id) { return sort == 11 ? svq3(in, n, id) : sort == 10 ? svq1(in, n, id) : sort == 9 ? ms(in, n, id) : sort == 8 ? vp6(in, n, id) : sort == 7 ? theora(in, n, id) : sort > 4 ? h263(in, n, id, sort == 6) : sort == 4 ? hevc(in, n, id) : sort == 3 ? mpeg2(in, n, id) : sort ? vc1(in, n, id) : mpeg4(in, n, id); }
OUT("vrest") int vrest(void) { return sort ? 0 : (int)mpeg4_rest(); }
OUT("vmore") int vmore(void) { return sort == 4 ? hevc_more(0) : 0; } /* H.265 can have several ready at once */
OUT("vlast") int vlast(void) { return sort == 4 ? hevc_more(1) : sort == 3 ? mpeg2_last() : sort == 11 ? svq3_last() : sort > 4 ? 0 : sort ? vc1_last() : mpeg4_last(); }
OUT("vmade") uint8_t *vmade(void) { return sort == 11 ? svq3_made(info, info + 1, info + 2) : sort == 10 ? svq1_made(info, info + 1, info + 2) : sort == 9 ? ms_made(info, info + 1, info + 2) : sort == 8 ? vp6_made(info, info + 1, info + 2) : sort == 7 ? theora_made(info, info + 1, info + 2) : sort == 4 ? hevc_made(info, info + 1, info + 2) : sort == 3 ? mpeg2_made(info, info + 1, info + 2) : (sort && sort < 5 ? vc1_made : mpeg4_made)(info, info + 1); }
