/* StageWall's own converter: what its parts share. Copyright (C) 2026 Clinton Due. */
#ifndef OWN_H
#define OWN_H
#include <stddef.h>
#include <stdint.h>
typedef float v4 __attribute__((vector_size(16))); typedef int32_t v4i __attribute__((vector_size(16))); typedef float v4u __attribute__((vector_size(16), aligned(4)));
#define S4(x) ((v4){ (x), (x), (x), (x) })
#if defined(__wasm__)
#include <wasm_simd128.h>
#define LD16(p) __builtin_convertvector((v4i)wasm_i32x4_load16x4(p), v4)
#define ST16(p, a, b) wasm_v128_store(p, wasm_i16x8_min(wasm_i16x8_max(wasm_i16x8_narrow_i32x4(wasm_i32x4_relaxed_trunc_f32x4((v128_t)(a)), wasm_i32x4_relaxed_trunc_f32x4((v128_t)(b))), wasm_i16x8_splat(0)), wasm_i16x8_splat(4095)))
#else
static inline v4 LD16(const int16_t *p) { v4i a = { p[0], p[1], p[2], p[3] }; return __builtin_convertvector(a, v4); }
static inline void ST16(uint16_t *o, v4 a, v4 b) { for (int i = 0; i < 4; i++) { float v = a[i], w = b[i]; o[i] = v < 0 ? 0 : v > 4095 ? 4095 : (int)v; o[i + 4] = w < 0 ? 0 : w > 4095 ? 4095 : (int)w; } }
#endif
#define av_unused __attribute__((unused))
#define ZERO(p, n) __builtin_memset(p, 0, n)
#define CPY(d, s, n) __builtin_memcpy(d, s, n)
static inline uint32_t RB16(const uint8_t *p) { return p[0] << 8 | p[1]; }
static inline uint32_t RB32(const uint8_t *p) { return (uint32_t)p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }
static inline uint32_t RL32(const uint8_t *p) { return (uint32_t)p[3] << 24 | p[2] << 16 | p[1] << 8 | p[0]; }
/* a picture: brightness, two colours (or red, green, blue), see-through. st: from line to line, in samples. sx, sy: colour at half width, height */
typedef struct { int w, h, sx, sy, alpha, matrix, full, bits, rgb; uint16_t *d[4]; ptrdiff_t st[4]; } Pic;
int prores_head(const uint8_t *s, size_t n, Pic *p, void *head);
int prores(const uint8_t *s, size_t n, Pic *p);
int dnx_head(const uint8_t *s, size_t n, Pic *p);
int dnx(const uint8_t *s, size_t n, Pic *p);
int mpeg4_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int mpeg4(const uint8_t *s, size_t n, int id);
int mpeg4_last(void);
int h263(const uint8_t *s, size_t n, int id, int flash);
size_t mpeg4_rest(void);
uint8_t *mpeg4_made(int *id, int *bad);
int vc1_open(int w, int h, const uint8_t *head, size_t n, int adv, void *(*keep)(size_t));
int vc1(uint8_t *s, size_t n, int id);
int vc1_last(void);
uint8_t *vc1_made(int *id, int *bad);
int mpeg2_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int mpeg2(const uint8_t *s, size_t n, int id);
int mpeg2_last(void);
uint8_t *mpeg2_made(int *id, int *bad, int *tall);
int theora_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int theora(const uint8_t *s, size_t n, int id);
uint8_t *theora_made(int *id, int *bad, int *tall);
int vp6_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int vp6(const uint8_t *s, size_t n, int id);
uint8_t *vp6_made(int *id, int *bad, int *tall);
int ms_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int ms(const uint8_t *s, size_t n, int id);
uint8_t *ms_made(int *id, int *bad, int *tall);
int svq1_open(int w, int h, void *(*keep)(size_t));
int svq1(uint8_t *s, size_t n, int id);
uint8_t *svq1_made(int *id, int *bad, int *tall);
int svq3_open(int w, int h, const uint8_t *head, size_t n, void *(*keep)(size_t));
int svq3(uint8_t *s, size_t n, int id);
int svq3_last(void);
uint8_t *svq3_made(int *id, int *bad, int *tall);
int hevc_open(int w, int h, const uint8_t *head, size_t n, void *(*room)(size_t));
int hevc(const uint8_t *s, size_t n, int id);
int hevc_more(int all);
uint8_t *hevc_made(int *id, int *bad, int *tall);
int h264_open(int w, int h, const uint8_t *head, size_t n, void *(*room)(size_t));
int h264(const uint8_t *s, size_t n, int id);
int h264_more(int all);
uint8_t *h264_made(int *id, int *bad, int *tall);
int old_open(int kind, const uint8_t *s, size_t n, int w, int h, int d, void *(*keep)(size_t), Pic *shape);
int old(const uint8_t *s, size_t n, Pic *p);
int dv_head(const uint8_t *s, size_t n, Pic *p);
int dv(const uint8_t *s, size_t n, Pic *p);
int cfhd_head(const uint8_t *s, size_t n, Pic *p);
int cfhd_two(const uint8_t *s, size_t n);
void cfhd_ready(void *p, size_t bytes);
int cfhd(const uint8_t *s, size_t n, Pic *p, void *(*room)(size_t));
int notch_head(const uint8_t *s, size_t n, int w, int h, Pic *p);
int notch(const uint8_t *s, size_t n, Pic *p, void *(*room)(size_t));
#endif
#ifndef OWN_PLAIN
#define OWN_PLAIN
int dxvhq(const uint8_t *s, size_t n, int w, int h, uint8_t *o, ptrdiff_t st, void *(*room)(size_t));
int hap(const uint8_t *s, size_t n, int w, int h, uint8_t *o, ptrdiff_t st, void *(*room)(size_t));
int animation(const uint8_t *s, size_t n, int w, int h, int depth, uint8_t *o, ptrdiff_t st);
int bare(const uint8_t *s, size_t n, int w, int h, int fmt, int down, uint8_t *o, ptrdiff_t st);
int woven(const uint8_t *s, size_t n, int fmt, Pic *p);
#endif
