/* Fast HAP textures for StageWall's converter (see swhap_template.h). LGPL 2.1 or later. */
#ifndef AVCODEC_SWHAP_H
#define AVCODEC_SWHAP_H
#include <stddef.h>
#include <stdint.h>
typedef struct SwYuv { float ys, yo, rv, gu, gv, bu, co; int sx, sy, wide, mid; } SwYuv;
typedef struct SwHapDSP {
    void (*dxt_row)(const uint8_t *src, ptrdiff_t stride, uint8_t *out, int w, int alpha);
    void (*yuv_line)(const SwYuv *c, const uint8_t *Y, const uint8_t *const U[2], const uint8_t *const V[2], int wn, uint8_t *dst, int16_t *tmp, int w);
} SwHapDSP;
extern uint8_t sw_one5[256][2], sw_one6[256][2];
size_t ff_swsnappy_max(size_t n);
size_t ff_swsnappy(const uint8_t *src, size_t n, uint8_t *dst);
void ff_swhap_init(SwHapDSP *d);
void ff_swhap_init_avx2(SwHapDSP *d);
#endif
