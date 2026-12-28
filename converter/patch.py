#!/usr/bin/env python3
"""Puts StageWall's fast HAP encoder into the FFmpeg source: patch.py <ffmpeg folder> [win64]"""
import os, shutil, sys
ff, win = sys.argv[1], 'win64' in sys.argv[2:]
here = os.path.dirname(os.path.abspath(__file__)); lc = os.path.join(ff, 'libavcodec')
for f in ('swhap.h', 'swhap.c', 'swhap_avx2.c', 'swhap_template.h', 'swsnappy.c'): shutil.copy(os.path.join(here, f), lc)
# Notch LC: FFmpeg's own later version of its reader, which gets soft transparency right, and files whose transparency it can't find (see there)
shutil.copy(os.path.join(here, 'notchlc.c'), lc)
def edit(name, pairs):
    p = os.path.join(lc, name); s = open(p).read()
    for a, b in pairs:
        assert s.count(a) == 1, (name, a[:60]); s = s.replace(a, b)
    open(p, 'w').write(s)
# (Windows: GCC doesn't keep its stack aligned to 32 bytes there, so vectors are moved without asking for that)
edit('Makefile', [('OBJS-$(CONFIG_HAP_ENCODER)             += hapenc.o hap.o',
  'OBJS-$(CONFIG_HAP_ENCODER)             += hapenc.o hap.o swhap.o swhap_avx2.o swsnappy.o\n'
  '$(SUBDIR)swsnappy.o: CFLAGS += -O3\n'
  '$(SUBDIR)swhap.o: CFLAGS += -O3 -ftree-vectorize -ffp-contract=fast -fno-math-errno -fno-trapping-math -Wno-psabi\n'
  'ifdef ARCH_X86_64\n$(SUBDIR)swhap_avx2.o: CFLAGS += -O3 -mavx2 -mfma -ftree-vectorize -ffp-contract=fast -fno-math-errno -fno-trapping-math' + (' -Wa,-muse-unaligned-vector-move' if win else '') + '\nendif')])
edit('hap.h', [('    TextureDSPThreadContext enc;', '    TextureDSPThreadContext enc;\n    SwHapDSP sw; SwYuv yuv; int is_yuv, opt_matrix, slices; uint8_t *strip; int16_t *line; const struct AVFrame *cur; uint8_t *cdst;'),
  ('#include "texturedsp.h"', '#include "texturedsp.h"\n#include "swhap.h"')])
edit('../configure', [('hap_encoder_deps="libsnappy"\n', '')])
edit('hapenc.c', [
 ('#include "snappy-c.h"\n', ''),
 ('snappy_max_compressed_length(', 'ff_swsnappy_max('),
 ('#include "texturedsp.h"\n', '#include "texturedsp.h"\n#include "libavutil/csp.h"\n#include "libavutil/pixdesc.h"\n'),
 ('static int compress_texture(AVCodecContext *avctx,', r'''/* rows of blocks, shared out over the threads; YUV becomes RGBA four lines at a time, while it is in the cache */
static int sw_rows(AVCodecContext *avctx, void *arg, int job, int thread)
{
    HapContext *ctx = avctx->priv_data; const AVFrame *f = ctx->cur; const int w = avctx->width, rows = avctx->height / 4, alpha = ctx->enc.tex_ratio == 16;
    const int from = rows * job / ctx->slices, to = rows * (job + 1) / ctx->slices, line = w / 4 * ctx->enc.tex_ratio, ss = w * 4 + 64;
    uint8_t *strip = ctx->is_yuv ? ctx->strip + (size_t)job * ss * 4 : NULL; int16_t *tmp = ctx->is_yuv ? ctx->line + (size_t)job * (w + 32) * 5 : NULL;
    for (int r = from; r < to; r++) {
        const uint8_t *src = f->data[0] + (ptrdiff_t)r * 4 * f->linesize[0]; ptrdiff_t stride = f->linesize[0];
        if (ctx->is_yuv) {
            const int ch = ctx->yuv.sy ? avctx->height / 2 : avctx->height;
            for (int k = 0; k < 4; k++) {
                const int y = r * 4 + k, c = ctx->yuv.sy ? y >> 1 : y, n = ctx->yuv.sy ? av_clip(y & 1 ? c + 1 : c - 1, 0, ch - 1) : c;
                const uint8_t *U[2] = { f->data[1] + (ptrdiff_t)c * f->linesize[1], f->data[1] + (ptrdiff_t)n * f->linesize[1] }, *V[2] = { f->data[2] + (ptrdiff_t)c * f->linesize[2], f->data[2] + (ptrdiff_t)n * f->linesize[2] };
                ctx->sw.yuv_line(&ctx->yuv, f->data[0] + (ptrdiff_t)y * f->linesize[0], (const uint8_t *const *)U, (const uint8_t *const *)V, 3, strip + k * ss, tmp, w);
            }
            src = strip; stride = ss;
        }
        ctx->sw.dxt_row(src, stride, ctx->cdst + (size_t)r * line, w, alpha);
    }
    return 0;
}

static void sw_colours(AVCodecContext *avctx, const AVFrame *f)
{
    HapContext *ctx = avctx->priv_data; const AVPixFmtDescriptor *d = av_pix_fmt_desc_get(f->format); const int bits = d->comp[0].depth;
    enum AVColorSpace m = ctx->opt_matrix != AVCOL_SPC_UNSPECIFIED ? ctx->opt_matrix : f->colorspace; const AVLumaCoefficients *k = av_csp_luma_coeffs_from_avcsp(m);
    const int full = f->color_range == AVCOL_RANGE_JPEG || f->format == AV_PIX_FMT_YUVJ420P || f->format == AV_PIX_FMT_YUVJ422P || f->format == AV_PIX_FMT_YUVJ444P;
    const float s = 1 << (bits - 8), top = (1 << bits) - 1; float kr, kb, kg, cs; SwYuv *y = &ctx->yuv;
    if (!k) k = av_csp_luma_coeffs_from_avcsp(avctx->height >= 720 || avctx->width >= 1280 ? AVCOL_SPC_BT709 : AVCOL_SPC_SMPTE170M);
    kr = av_q2d(k->cr); kg = av_q2d(k->cg); kb = av_q2d(k->cb);
    y->ys = full ? 255 / top : 255 / (219 * s); y->yo = full ? 0 : -16 * s * y->ys; cs = (full ? 255 / top : 255 / (224 * s)) / 4; /* chroma comes in quarters */
    y->co = 4 * 128 * s; y->rv = 2 * (1 - kr) * cs; y->bu = 2 * (1 - kb) * cs; y->gv = y->rv * kr / kg; y->gu = y->bu * kb / kg;
    y->sx = d->log2_chroma_w; y->sy = d->log2_chroma_h; y->wide = bits > 8; y->mid = f->chroma_location == AVCHROMA_LOC_CENTER;
}

static int compress_texture(AVCodecContext *avctx,'''),
 ('    ctx->enc.tex_data.out = out;\n', '''    if (ctx->sw.dxt_row) {
        ctx->cur = f; ctx->cdst = out;
        if (ctx->is_yuv) sw_colours(avctx, f);
        return avctx->execute2(avctx, sw_rows, NULL, NULL, ctx->slices);
    }
    ctx->enc.tex_data.out = out;
'''),
 ('/* section_length does not include the header */', '''static int sw_snappy(AVCodecContext *avctx, void *arg, int i, int thread)
{
    HapContext *ctx = avctx->priv_data; HapChunk *chunk = &ctx->chunks[i];
    chunk->uncompressed_size = ctx->tex_size / ctx->chunk_count; chunk->uncompressed_offset = i * chunk->uncompressed_size;
    chunk->compressed_size = ff_swsnappy(ctx->tex_buf + chunk->uncompressed_offset, chunk->uncompressed_size, (uint8_t *)arg + i * ctx->max_snappy);
    return 0;
}

/* section_length does not include the header */'''),
 ('    int i, final_size = 0;\n', '    int i, final_size = 0;\n\n    /* every chunk on its own thread, each to its own place in the packet; then they are moved together */\n    avctx->execute2(avctx, sw_snappy, dst, NULL, ctx->chunk_count);\n'),
 ('''        chunk->uncompressed_size = ctx->tex_size / ctx->chunk_count;
        chunk->uncompressed_offset = i * chunk->uncompressed_size;
        chunk->compressed_size = ctx->max_snappy;
''', ''),
 ('''        ret = snappy_compress(chunk_src, chunk->uncompressed_size,
                              chunk_dst, &chunk->compressed_size);
        if (ret != SNAPPY_OK) {
            av_log(avctx, AV_LOG_ERROR, "Snappy compress error.\\n");
            return AVERROR_BUG;
        }
''', ''),
 ('        uint8_t *chunk_src, *chunk_dst;\n        int ret;\n', '        uint8_t *chunk_src, *chunk_dst;\n'),
 ('            chunk->compressor = HAP_COMP_SNAPPY;\n', '            if (i) memmove(chunk_dst, dst + i * ctx->max_snappy, chunk->compressed_size);\n            chunk->compressor = HAP_COMP_SNAPPY;\n'),
 ('    ff_texturedspenc_init(&dxtc);\n', '''    ff_texturedspenc_init(&dxtc);
    ctx->is_yuv = avctx->pix_fmt != AV_PIX_FMT_RGBA;
    if (ctx->is_yuv && ctx->opt_tex_fmt != HAP_FMT_RGBDXT1) { av_log(avctx, AV_LOG_ERROR, "This format needs RGBA pictures.\\n"); return AVERROR(EINVAL); }
    if (ctx->opt_tex_fmt != HAP_FMT_YCOCGDXT5) ff_swhap_init(&ctx->sw);
    ctx->slices = av_clip(avctx->thread_count * (avctx->thread_count > 1 ? 4 : 1), 1, avctx->height / 4);
    if (ctx->is_yuv && (!(ctx->strip = av_malloc_array(ctx->slices, (avctx->width * 4 + 64) * 4)) || !(ctx->line = av_malloc_array(ctx->slices, (avctx->width + 32) * 5 * sizeof(int16_t))))) return AVERROR(ENOMEM);
'''),
 ('    ff_hap_free_context(ctx);\n\n    return 0;', '    av_freep(&ctx->strip); av_freep(&ctx->line);\n    ff_hap_free_context(ctx);\n\n    return 0;'),
 ('    { "chunks", "chunk count",', '    { "yuvmatrix", "colour matrix of YUV pictures that is used instead of their own (2: their own)", OFFSET(opt_matrix), AV_OPT_TYPE_INT, { .i64 = AVCOL_SPC_UNSPECIFIED }, 0, AVCOL_SPC_NB - 1, FLAGS },\n    { "chunks", "chunk count",'),
 ('    CODEC_PIXFMTS(AV_PIX_FMT_RGBA),', '''    CODEC_PIXFMTS(AV_PIX_FMT_RGBA, AV_PIX_FMT_YUV420P, AV_PIX_FMT_YUV422P, AV_PIX_FMT_YUV444P, AV_PIX_FMT_YUVJ420P, AV_PIX_FMT_YUVJ422P, AV_PIX_FMT_YUVJ444P,
        AV_PIX_FMT_YUV420P10LE, AV_PIX_FMT_YUV422P10LE, AV_PIX_FMT_YUV444P10LE, AV_PIX_FMT_YUV420P12LE, AV_PIX_FMT_YUV422P12LE, AV_PIX_FMT_YUV444P12LE),'''),
])
# See-through HEVC as Apple writes it (the transparency is a second layer with pictures of its own). Two things are not as the standard says:
#  - the first picture of that layer has no slice_pic_order_cnt_lsb although the VPS says that it has. It would be 0, as the pictures belong
#    together; so if something else stands there, or the header doesn't end where it should, it is read again without
#  - the format in the VPS can come without its colours: they are those of 8 bit 4:2:0 then. Before, such a video couldn't be opened at all
edit('hevc/hevcdec.c', [
 ('static int hls_slice_header(SliceHeader *sh, const HEVCContext *s, GetBitContext *gb)\n{', 'static int slice_header_read(SliceHeader *sh, const HEVCContext *s, GetBitContext *gb, int no_lsb)\n{'),
 ('            (s->nuh_layer_id > 0 &&\n', '            (s->nuh_layer_id > 0 && !no_lsb &&\n'),
 ('            sh->pic_order_cnt_lsb = get_bits(gb, sps->log2_max_poc_lsb);\n', '''            sh->pic_order_cnt_lsb = get_bits(gb, sps->log2_max_poc_lsb);
            if (IS_IDR(s) && sh->pic_order_cnt_lsb && !(vps->num_direct_ref_layers[layer_idx]))
                return AVERROR_INVALIDDATA;
'''),
 ('#define CTB(tab, x, y) ((tab)[(y) * sps->ctb_width + (x)])\n', '''static int hls_slice_header(SliceHeader *sh, const HEVCContext *s, GetBitContext *gb)
{
    GetBitContext start = *gb;
    int ret = slice_header_read(sh, s, gb, 0);
    if (ret == AVERROR_INVALIDDATA && s->nuh_layer_id > 0 && IS_IDR(s)) {
        *gb = start;
        ret = slice_header_read(sh, s, gb, 1);
    }
    return ret;
}

#define CTB(tab, x, y) ((tab)[(y) * sps->ctb_width + (x)])
'''),
])
edit('hevc/ps.c', [('''    if (!get_bits1(gb) /* chroma_and_bit_depth_vps_present_flag */) {
        av_log(avctx, AV_LOG_ERROR,
               "chroma_and_bit_depth_vps_present_flag=0 in first rep_format\\n");
        return AVERROR_INVALIDDATA;
    }
    vps->rep_format.chroma_format_idc = get_bits(gb, 2);
    if (vps->rep_format.chroma_format_idc == 3)
        vps->rep_format.separate_colour_plane_flag = get_bits1(gb);
    vps->rep_format.bit_depth_luma   = get_bits(gb, 4) + 8;
    vps->rep_format.bit_depth_chroma = get_bits(gb, 4) + 8;
''', '''    vps->rep_format.chroma_format_idc = 1;
    vps->rep_format.bit_depth_luma = vps->rep_format.bit_depth_chroma = 8;
    if (get_bits1(gb) /* chroma_and_bit_depth_vps_present_flag */) {
        vps->rep_format.chroma_format_idc = get_bits(gb, 2);
        if (vps->rep_format.chroma_format_idc == 3)
            vps->rep_format.separate_colour_plane_flag = get_bits1(gb);
        vps->rep_format.bit_depth_luma   = get_bits(gb, 4) + 8;
        vps->rep_format.bit_depth_chroma = get_bits(gb, 4) + 8;
    }
''')])
