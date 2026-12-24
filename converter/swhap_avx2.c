/* Fast HAP textures for StageWall's converter: processors with AVX2, 8 blocks at a time. LGPL 2.1 or later. */
#include <string.h>
#include "config.h"
#include "libavutil/attributes.h"
#include "libavutil/intreadwrite.h"
#include "swhap.h"
#if ARCH_X86_64
#define VW 8
#define SUF _avx2
#include "swhap_template.h"
av_cold void ff_swhap_init_avx2(SwHapDSP *d) { d->dxt_row = dxt_row_avx2; d->yuv_line = yuv_line_avx2; }
#endif
