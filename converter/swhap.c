/* Fast HAP textures for StageWall's converter: every processor (4 blocks at a time), and the choice. LGPL 2.1 or later. */
#include <string.h>
#include "config.h"
#include "libavutil/common.h"
#include "libavutil/cpu.h"
#include "libavutil/intreadwrite.h"
#include "libavutil/thread.h"
#include "swhap.h"
uint8_t sw_one5[256][2], sw_one6[256][2];
#define VW 4
#define SUF _base
#include "swhap_template.h"
/* for one flat colour: the pair of end points whose 2:1 mix comes closest, and of those the nearest to each other
 * (of two as close, the lighter one: some decoders round down) */
static void one(uint8_t t[256][2], int bits)
{
    const int n = 1 << bits;
    for (int c = 0; c < 256; c++) { int best = 1 << 30;
        for (int a = 0; a < n; a++) for (int b = 0; b < n; b++) {
            int x = bits == 5 ? a << 3 | a >> 2 : a << 2 | a >> 4, y = bits == 5 ? b << 3 | b >> 2 : b << 2 | b >> 4;
            int e = 50 * FFABS(4 * x + 2 * y - 6 * c - 1) + 9 * FFABS(x - y); if (e < best) { best = e; t[c][0] = a; t[c][1] = b; } } }
}
static av_cold void tables(void) { one(sw_one5, 5); one(sw_one6, 6); }
av_cold void ff_swhap_init(SwHapDSP *d)
{
    static AVOnce once = AV_ONCE_INIT; ff_thread_once(&once, tables);
    d->dxt_row = dxt_row_base; d->yuv_line = yuv_line_base;
#if ARCH_X86_64
    { int f = av_get_cpu_flags(); if ((f & AV_CPU_FLAG_AVX2) && (f & AV_CPU_FLAG_FMA3)) ff_swhap_init_avx2(d); }
#endif
}
