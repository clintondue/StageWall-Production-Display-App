/*
 * Fast HAP textures for StageWall's converter: YUV to RGB and DXT1/DXT5 compression, VW blocks of 4x4 pixels at a time.
 * Included once per processor level, with VW (lanes) and SUF (name) set. Plain C with the compiler's vector types.
 * Copyright (C) 2026 Clinton Due.
 *
 * Colours: principal axis of the block, as far as its pixels reach along it, as first end points, then two rounds of least
 * squares; the round with the smallest error wins. Flat blocks use the exact best pair of end points.
 */
#include <wasm_simd128.h>
typedef float   vf __attribute__((vector_size(4 * VW)));
typedef int32_t vi __attribute__((vector_size(4 * VW)));
#define CAT_(a, b) a##b
#define CAT(a, b) CAT_(a, b)
#define FN(x) CAT(x, SUF)
#define INL static inline __attribute__((always_inline))
#define F(x) ((vf){0} + (float)(x))
#define SEL(m, a, b) ((vf)(((m) & (vi)(a)) | (~(m) & (vi)(b))))
#define SELI(m, a, b) (((m) & (a)) | (~(m) & (b)))
#define ALL(m) wasm_i32x4_all_true((v128_t)(m))
#define TOI(x) ((vi)wasm_i32x4_relaxed_trunc_f32x4((v128_t)(x))) /* (numbers that fit: the quick way) */
#define TOF(x) __builtin_convertvector((x), vf)
/* smaller and larger of two in one instruction, where the processor has it */
#define VMIN(a, b) ((vf)wasm_f32x4_relaxed_min((v128_t)(a), (v128_t)(b)))
#define VMAX(a, b) ((vf)wasm_f32x4_relaxed_max((v128_t)(a), (v128_t)(b)))

/* a * b + c, and c - a * b, in one instruction where the processor has it */
#define MAD(a, b, c) ((vf)wasm_f32x4_relaxed_madd((v128_t)(a), (v128_t)(b), (v128_t)(c)))
#define NMAD(a, b, c) ((vf)wasm_f32x4_relaxed_nmadd((v128_t)(a), (v128_t)(b), (v128_t)(c)))

#ifndef ROUNDS
#define ROUNDS 2
#endif
typedef struct { vf c[2][3]; vi q[2]; } FN(Ends);

INL void FN(quant)(FN(Ends) *e, const vf in[2][3])
{
    for (int k = 0; k < 2; k++) {
        vi r = TOI(VMIN(VMAX(in[k][0], F(0)), F(255)) * F(31.f / 255) + F(.5f));
        vi g = TOI(VMIN(VMAX(in[k][1], F(0)), F(255)) * F(63.f / 255) + F(.5f));
        vi b = TOI(VMIN(VMAX(in[k][2], F(0)), F(255)) * F(31.f / 255) + F(.5f));
        e->q[k] = (r << 11) | (g << 5) | b;
        e->c[k][0] = TOF((r << 3) | (r >> 2)); e->c[k][1] = TOF((g << 2) | (g >> 4)); e->c[k][2] = TOF((b << 3) | (b >> 2));
    }
}

/* the nearest of the four colours for every pixel, as 0..3 thirds of the way from end 1 to end 0 (k, and two bits each in bits); returns the squared error */
INL vf FN(match)(const FN(Ends) *e, const vf px[3][16], vf k[16], vi *bits)
{
    vf d0 = e->c[0][0] - e->c[1][0], d1 = e->c[0][1] - e->c[1][1], d2 = e->c[0][2] - e->c[1][2], err = F(0);
    vf dd = d0 * d0 + d1 * d1 + d2 * d2, s = SEL(dd > F(0), F(3) / VMAX(dd, F(1)), F(0));
    vf t0 = d0 * F(1.f / 3), t1 = d1 * F(1.f / 3), t2 = d2 * F(1.f / 3), s0 = d0 * s, s1 = d1 * s, s2 = d2 * s;
    vi all = {0};
    for (int p = 0; p < 16; p++) {
        vf a = px[0][p] - e->c[1][0], b = px[1][p] - e->c[1][1], c = px[2][p] - e->c[1][2];
        vf t = VMIN(VMAX(MAD(c, s2, MAD(b, s1, a * s0)), F(0)), F(3)); vi n = TOI(t + F(.5f)); all |= n << (2 * p); t = TOF(n); k[p] = t;
        a = NMAD(t, t0, a); b = NMAD(t, t1, b); c = NMAD(t, t2, c); err = MAD(a, a, MAD(b, b, MAD(c, c, err)));
    }
    *bits = all; return err;
}

static void FN(colour)(const vf px[3][16], uint32_t c0c1[VW], uint32_t bits[VW])
{
    vf mean[3], lo[3], hi[3], cov[6], ax[3], in[2][3], k[16], dmin = F(1e30f), dmax = F(-1e30f), err, best;
    FN(Ends) e; vi q0, q1, flat, sw, eq, idx, now;
    for (int c = 0; c < 3; c++) {
        vf s = px[c][0], a = s, b = s;
        for (int p = 1; p < 16; p++) { s += px[c][p]; a = VMIN(a, px[c][p]); b = VMAX(b, px[c][p]); }
        mean[c] = s * F(1.f / 16); lo[c] = a; hi[c] = b;
    }
    flat = (lo[0] == hi[0]) & (lo[1] == hi[1]) & (lo[2] == hi[2]);
    if (ALL(flat)) { best = F(0); q0 = q1 = idx = (vi){0}; goto done; } /* (black and plain areas: nothing to look for) */
    for (int i = 0; i < 6; i++) cov[i] = F(0);
    for (int p = 0; p < 16; p++) {
        vf r = px[0][p] - mean[0], g = px[1][p] - mean[1], b = px[2][p] - mean[2];
        cov[0] = MAD(r, r, cov[0]); cov[1] = MAD(r, g, cov[1]); cov[2] = MAD(r, b, cov[2]); cov[3] = MAD(g, g, cov[3]); cov[4] = MAD(g, b, cov[4]); cov[5] = MAD(b, b, cov[5]);
    }
    for (int c = 0; c < 3; c++) ax[c] = hi[c] - lo[c];
    for (int i = 0; i < 4; i++) {
        vf r = ax[0] * cov[0] + ax[1] * cov[1] + ax[2] * cov[2], g = ax[0] * cov[1] + ax[1] * cov[3] + ax[2] * cov[4], b = ax[0] * cov[2] + ax[1] * cov[4] + ax[2] * cov[5];
        vf m = VMAX(VMAX(VMAX(r, -r), VMAX(g, -g)), VMAX(b, -b)); vi z = m < F(1e-3f); m = F(1) / SEL(z, F(1), m);
        ax[0] = SEL(z, F(.299f), r * m); ax[1] = SEL(z, F(.587f), g * m); ax[2] = SEL(z, F(.114f), b * m);
    }
    /* how far the pixels reach along the axis, both ways from the mean */
    for (int p = 0; p < 16; p++) {
        vf d = MAD(px[2][p], ax[2], MAD(px[1][p], ax[1], px[0][p] * ax[0]));
        dmax = VMAX(dmax, d); dmin = VMIN(dmin, d);
    }
    { vf n = F(1) / (ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2]); vf m = MAD(mean[2], ax[2], MAD(mean[1], ax[1], mean[0] * ax[0])); dmax = (dmax - m) * n; dmin = (dmin - m) * n; }
    for (int c = 0; c < 3; c++) { in[0][c] = mean[c] + ax[c] * dmax; in[1][c] = mean[c] + ax[c] * dmin; }
    FN(quant)(&e, (const vf (*)[3])in); best = FN(match)(&e, px, k, &idx); q0 = e.q[0]; q1 = e.q[1];
    for (int it = 0; it < ROUNDS; it++) {
        vf a = F(0), b = F(0), c, A[3] = { F(0), F(0), F(0) }, det; vi ok, m;
        for (int p = 0; p < 16; p++) {
            vf w = k[p]; b += w; a = MAD(w, w, a);
            A[0] = MAD(w, px[0][p], A[0]); A[1] = MAD(w, px[1][p], A[1]); A[2] = MAD(w, px[2][p], A[2]);
        }
        b *= F(1.f / 3); a *= F(1.f / 9); c = F(16) - b - b + a; b -= a; /* sums of w*w, w*(1-w) and (1-w)*(1-w) */
        for (int i = 0; i < 3; i++) A[i] *= F(1.f / 3);
        det = a * c - b * b; ok = det > F(1e-3f); det = F(1) / SEL(ok, det, F(1));
        for (int i = 0; i < 3; i++) {
            vf B = mean[i] * F(16) - A[i];
            in[0][i] = SEL(ok, (c * A[i] - b * B) * det, e.c[0][i]); in[1][i] = SEL(ok, (a * B - b * A[i]) * det, e.c[1][i]);
        }
        { const vi p0 = e.q[0], p1 = e.q[1]; FN(quant)(&e, (const vf (*)[3])in); if (ALL((p0 == e.q[0]) & (p1 == e.q[1]))) break; } /* (the same ends again: it has settled) */
        err = FN(match)(&e, px, k, &now); m = err < best;
        best = SEL(m, err, best); q0 = SELI(m, e.q[0], q0); q1 = SELI(m, e.q[1], q1);
        idx = SELI(m, now, idx);
    }
    /* soft gradients: steps of 5 and 6 bits are coarser than the block. Its mean, mixed exactly from two end points, often comes closer */
    {
        vf range = VMAX(VMAX(hi[0] - lo[0], hi[1] - lo[1]), hi[2] - lo[2]); vi soft = range < F(14); int any = 0;
        for (int l = 0; l < VW; l++) any |= soft[l];
        if (any) {
            vf rd[3]; vi m;
            for (int i = 0; i < 3; i++) rd[i] = mean[i] + F(.5f);
            for (int l = 0; l < VW; l++) {
                const uint8_t *r = sw_one5[(int)rd[0][l]], *g = sw_one6[(int)rd[1][l]], *b = sw_one5[(int)rd[2][l]];
                int a = r[0] << 11 | g[0] << 5 | b[0], z = r[1] << 11 | g[1] << 5 | b[1]; e.q[0][l] = a; e.q[1][l] = z;
            }
            for (int i = 0; i < 2; i++) {
                vi r = (e.q[i] >> 11) & 31, g = (e.q[i] >> 5) & 63, b = e.q[i] & 31;
                e.c[i][0] = TOF((r << 3) | (r >> 2)); e.c[i][1] = TOF((g << 2) | (g >> 4)); e.c[i][2] = TOF((b << 3) | (b >> 2));
            }
            err = FN(match)(&e, px, k, &now); m = (err < best) & soft;
            best = SEL(m, err, best); q0 = SELI(m, e.q[0], q0); q1 = SELI(m, e.q[1], q1);
            idx = SELI(m, now, idx);
        }
    }
done:
    /* end 0 has to be the larger number (four colours, no see-through one) */
    sw = q0 < q1; eq = q0 == q1;
    { vi t = SELI(sw, q1, q0); q1 = SELI(sw, q0, q1); q0 = t; }
    /* thirds 3,0,2,1 are stored as 0,1,2,3; with the ends changed round, each pair (0 and 1, 2 and 3) changes places */
    idx = ~idx; { const vi lo = (idx >> 1) & 0x55555555; idx = (((idx ^ lo) & 0x55555555) << 1 | lo) ^ (sw & 0x55555555); }
    idx &= ~eq;
    for (int l = 0; l < VW; l++) {
        if (flat[l]) {
            int r = px[0][0][l], g = px[1][0][l], b = px[2][0][l];
            uint32_t a = sw_one5[r][0] << 11 | sw_one6[g][0] << 5 | sw_one5[b][0], z = sw_one5[r][1] << 11 | sw_one6[g][1] << 5 | sw_one5[b][1];
            c0c1[l] = a >= z ? a | z << 16 : z | a << 16; bits[l] = a == z ? 0 : a > z ? 0xAAAAAAAAu : 0xFFFFFFFFu;
        } else { c0c1[l] = (uint32_t)q0[l] | (uint32_t)q1[l] << 16; bits[l] = idx[l]; }
    }
}

INL void FN(alpha8)(const uint8_t *s, ptrdiff_t stride, uint8_t *o)
{
    int lo = 255, hi = 0; uint64_t b = 0; uint8_t v[16];
    for (int p = 0; p < 16; p++) { v[p] = s[(p >> 2) * stride + (p & 3) * 4 + 3]; if (v[p] < lo) lo = v[p]; if (v[p] > hi) hi = v[p]; }
    o[0] = hi; o[1] = lo;
    if (hi > lo) for (int p = 0, d = hi - lo; p < 16; p++) { int t = ((v[p] - lo) * 14 + d) / (2 * d); b |= (uint64_t)(t == 7 ? 0 : t == 0 ? 1 : 8 - t) << (3 * p); }
    for (int i = 0; i < 6; i++) o[2 + i] = b >> (8 * i);
}

/* one row of blocks, w pixels wide, from RGBA */
static void FN(dxt_row)(const uint8_t *src, ptrdiff_t stride, uint8_t *out, int w, int alpha)
{
    const int n = w / 4, step = alpha ? 16 : 8;
    for (int x = 0; x < n; x += VW) {
        uint32_t t[16][VW], cc[VW], bits[VW]; vf px[3][16]; const int m = n - x < VW ? n - x : VW;
        for (int y = 0; y < 4; y++) for (int l = 0; l < VW; l++) {
            const uint8_t *q = src + y * stride + (x + (l < m ? l : m - 1)) * 16;
            if (!l && m == VW) { const v128_t a = wasm_v128_load(q), b = wasm_v128_load(q + 16), c = wasm_v128_load(q + 32), d = wasm_v128_load(q + 48), e = wasm_i32x4_shuffle(a, b, 0, 4, 1, 5), f = wasm_i32x4_shuffle(c, d, 0, 4, 1, 5), g = wasm_i32x4_shuffle(a, b, 2, 6, 3, 7), h = wasm_i32x4_shuffle(c, d, 2, 6, 3, 7);
                wasm_v128_store(t[y * 4], wasm_i64x2_shuffle(e, f, 0, 2)); wasm_v128_store(t[y * 4 + 1], wasm_i64x2_shuffle(e, f, 1, 3)); wasm_v128_store(t[y * 4 + 2], wasm_i64x2_shuffle(g, h, 0, 2)); wasm_v128_store(t[y * 4 + 3], wasm_i64x2_shuffle(g, h, 1, 3)); break; }
            for (int k = 0; k < 4; k++) memcpy(&t[y * 4 + k][l], q + k * 4, 4);
        }
        for (int p = 0; p < 16; p++) { vi v; memcpy(&v, t[p], sizeof(v)); px[0][p] = TOF(v & 255); px[1][p] = TOF((v >> 8) & 255); px[2][p] = TOF((v >> 16) & 255); }
        FN(colour)((const vf (*)[16])px, cc, bits);
        for (int l = 0; l < m; l++) {
            uint8_t *o = out + (x + l) * step;
            if (alpha) { FN(alpha8)(src + (x + l) * 16, stride, o); o += 8; }
            AV_WL32(o, cc[l]); AV_WL32(o + 4, bits[l]);
        }
    }
}

/* one line of YUV to RGBA. Chroma lies on the left pixel of each pair (as video has it) and between two lines in 4:2:0 */
static void FN(yuv_line)(const SwYuv *c, const uint8_t *Y, const uint8_t *const U[2], const uint8_t *const V[2], int wn, uint8_t *dst, int16_t *tmp, int w)
{
    const int cw = c->sx ? (w + 1) >> 1 : w, wf = 4 - wn; int16_t *restrict y = tmp, *restrict u = y + w + 32, *v = u + w + 32, *restrict cu = v + w + 32, *restrict cv = cu + w + 32;
    const float ys = c->ys, yo = c->yo, rv = c->rv, gu = c->gu, gv = c->gv, bu = c->bu, co = c->co;
#define LOAD(T) { const T *a = (const T *)Y, *u0 = (const T *)U[0], *u1 = (const T *)U[1], *v0 = (const T *)V[0], *v1 = (const T *)V[1]; \
        for (int i = 0; i < w; i++) y[i] = a[i]; \
        if (c->sy) for (int i = 0; i < cw; i++) { cu[i] = u0[i] * wn + u1[i] * wf; cv[i] = v0[i] * wn + v1[i] * wf; } \
        else for (int i = 0; i < cw; i++) { cu[i] = u0[i] * 4; cv[i] = v0[i] * 4; } }
    if (c->wide) LOAD(uint16_t) else LOAD(uint8_t)
    if (c->sx) {
        cu[cw] = cu[cw - 1]; cv[cw] = cv[cw - 1];
        if (c->mid) { /* JPEG and MPEG-1: in the middle of each pair */
            u[0] = cu[0]; v[0] = cv[0];
            for (int i = 0; i < cw; i++) { u[2 * i + 1] = (cu[i] * 3 + cu[i + 1]) >> 2; v[2 * i + 1] = (cv[i] * 3 + cv[i + 1]) >> 2; }
            for (int i = 1; i < cw; i++) { u[2 * i] = (cu[i] * 3 + cu[i - 1]) >> 2; v[2 * i] = (cv[i] * 3 + cv[i - 1]) >> 2; }
        } else {
        /* the pixel between two samples, from the two on either side (keeps colour edges crisp) */
        cu[cw + 1] = cu[cw]; cv[cw + 1] = cv[cw]; u[0] = cu[0]; u[1] = (cu[0] + cu[1]) >> 1; v[0] = cv[0]; v[1] = (cv[0] + cv[1]) >> 1;
        for (int i = 1; i < cw; i++) { u[2 * i] = cu[i]; u[2 * i + 1] = (9 * (cu[i] + cu[i + 1]) - cu[i - 1] - cu[i + 2] + 8) >> 4; }
        for (int i = 1; i < cw; i++) { v[2 * i] = cv[i]; v[2 * i + 1] = (9 * (cv[i] + cv[i + 1]) - cv[i - 1] - cv[i + 2] + 8) >> 4; }
        }
    } else { u = cu; v = cv; }
    { /* eight points at a time, in whole numbers with as many bits behind the point as fit */
        int k = 0; while (ys * (2 << k) < 16384 && k < 20) k++; const float one = 1 << k;
#define I16(x) ((int)((x) * one + ((x) < 0 ? -.5f : .5f)))
#define PAIR(a, b) wasm_i32x4_splat((int)((uint32_t)(I16(a) & 0xffff) | (uint32_t)I16(b) << 16))
#define ADD(v, x) wasm_i32x4_shr(wasm_i32x4_add(v, x), k)
        const v128_t cr = PAIR(ys, rv), cb = PAIR(ys, bu), cg = PAIR(ys, -gv), cu2 = wasm_i16x8_splat(I16(-gu));
        const v128_t r0 = wasm_i32x4_splat(I16(yo + .5f - co * rv)), g0 = wasm_i32x4_splat(I16(yo + .5f + co * (gu + gv))), b0 = wasm_i32x4_splat(I16(yo + .5f - co * bu));
        for (int i = 0; i < w; i += 8) {
            const v128_t Yv = wasm_v128_load(y + i), Uv = wasm_v128_load(u + i), Vv = wasm_v128_load(v + i);
            const v128_t l = wasm_i16x8_shuffle(Yv, Vv, 0, 8, 1, 9, 2, 10, 3, 11), h = wasm_i16x8_shuffle(Yv, Vv, 4, 12, 5, 13, 6, 14, 7, 15), m = wasm_i16x8_shuffle(Yv, Uv, 0, 8, 1, 9, 2, 10, 3, 11), n = wasm_i16x8_shuffle(Yv, Uv, 4, 12, 5, 13, 6, 14, 7, 15);
            const v128_t R = wasm_i16x8_narrow_i32x4(ADD(wasm_i32x4_dot_i16x8(l, cr), r0), ADD(wasm_i32x4_dot_i16x8(h, cr), r0)), B = wasm_i16x8_narrow_i32x4(ADD(wasm_i32x4_dot_i16x8(m, cb), b0), ADD(wasm_i32x4_dot_i16x8(n, cb), b0));
            const v128_t G = wasm_i16x8_narrow_i32x4(ADD(wasm_i32x4_add(wasm_i32x4_dot_i16x8(l, cg), wasm_i32x4_extmul_low_i16x8(Uv, cu2)), g0), ADD(wasm_i32x4_add(wasm_i32x4_dot_i16x8(h, cg), wasm_i32x4_extmul_high_i16x8(Uv, cu2)), g0));
            const v128_t rb = wasm_u8x16_narrow_i16x8(R, B), ga = wasm_v128_or(wasm_u8x16_narrow_i16x8(G, G), wasm_i64x2_make(0, -1)), rg = wasm_i8x16_shuffle(rb, ga, 0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23), ba = wasm_i8x16_shuffle(rb, ga, 8, 24, 9, 25, 10, 26, 11, 27, 12, 28, 13, 29, 14, 30, 15, 31);
            wasm_v128_store(dst + i * 4, wasm_i16x8_shuffle(rg, ba, 0, 8, 1, 9, 2, 10, 3, 11)); wasm_v128_store(dst + i * 4 + 16, wasm_i16x8_shuffle(rg, ba, 4, 12, 5, 13, 6, 14, 7, 15));
        }
    }
}
