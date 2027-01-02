// StageWall's own WAV reader. It stands in the place where Electron looks for FFmpeg (libffmpeg.dylib, ffmpeg.dll), so the apps carry no FFmpeg.
// Electron asks that library 45 things. This one answers those that open, read and seek a .wav file; to everything else it says that it can't.
// The sound itself is decoded by Chromium. Nothing here comes from FFmpeg: only the names of the calls, and where Electron looks for each number. Copyright (C) 2027 Clinton Due.
// Those places belong to one version of Electron. Before another one: node tests/app/swwave.test.js (it plays .wav files of every kind), then write its number here.
//   made for Electron 45.8.2
//   Mac: clang -O2 -dynamiclib -install_name @loader_path/libffmpeg.dylib -o libffmpeg.dylib swwave.c    Windows: x86_64-w64-mingw32-gcc -O2 -shared -static -s -o ffmpeg.dll swwave.c
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <malloc.h>
#define OUT __declspec(dllexport)
#else
#define OUT __attribute__((visibility("default")))
#endif
#define AT(type, p, off) (*(type *)((char *)(p) + (off)))
#define NONE INT64_MIN /* a time that isn't known */
#define ENDED (-0x20464f45) /* "EOF " */
#define DAMAGED (-0x41444e49) /* "INDA" */
#define ROOM 64 /* zeros behind everything that is read */
typedef struct { int num, den; } Ratio;
enum { // where Electron looks: in the file…
  F_KIND = 8, F_IO = 32, F_TRACKS = 44, F_TRACK = 48, F_START = 96, F_DUR = 104, F_RATE = 112, F_CODECS = 336, F_FORMATS = 344,
  IO_BUF = 8, IO_SIZE = 16, IO_WHO = 40, IO_READ = 48, IO_SEEK = 64, IO_END = 80, IO_ERR = 84, IO_SEEKS = 144, // …in what it reads with
  T_ABOUT = 16, T_BASE = 32, T_START = 40, T_DUR = 48, T_FRAMES = 56, // …in its one track
  A_TYPE = 0, A_CODEC = 4, A_FORMAT = 44, A_RATE = 48, A_BITS = 56, A_PROFILE = 64, A_ORDER = 128, A_CHANNELS = 132, A_MASK = 136, A_HZ = 152, A_ALIGN = 156, // …in what the track says about itself
  C_TYPE = 12, C_CODEC = 24, C_RATE = 56, C_PROFILE = 688, C_HZ = 344, C_FORMAT = 348, C_ORDER = 352, C_CHANNELS = 356, C_MASK = 360, // …in the decoder's
  P_OWN = 0, P_PTS = 8, P_DTS = 16, P_DATA = 24, P_SIZE = 32, P_TRACK = 36, P_FLAGS = 40, P_DUR = 64, P_POS = 72, P_WHOLE = 104 // …and in a piece of sound
};
typedef struct { char electron[1024], track[512], about[512]; void *track1[1]; int64_t data, frames, now; int each, piece; } File; // what Electron sees comes first
typedef struct { const char *name, *more; char rest[112]; } Kind;
static const Kind WAVE = { "wav", "WAV", { 0 } };

static uint32_t l16(const uint8_t *p) { return p[0] | p[1] << 8; }
static uint32_t l32(const uint8_t *p) { return l16(p) | (uint32_t)l16(p + 2) << 16; }
static uint64_t l64(const uint8_t *p) { return l32(p) | (uint64_t)l32(p + 4) << 32; }

OUT void *av_malloc(size_t n) {
  void *p = NULL; if (!n) n = 1;
#ifdef _WIN32
  p = _aligned_malloc(n, 64);
#else
  if (posix_memalign(&p, 64, n)) p = NULL;
#endif
  return p;
}
OUT void av_free(void *p) {
#ifdef _WIN32
  _aligned_free(p);
#else
  free(p);
#endif
}
static void *zeros(size_t n) { void *p = av_malloc(n); if (p) memset(p, 0, n); return p; }
OUT char *av_strdup(const char *s) { const size_t n = s ? strlen(s) + 1 : 0; char *p = n ? av_malloc(n) : NULL; if (p) memcpy(p, s, n); return p; }

/* ---------- reading ---------- */
static int64_t seek(void *io, int64_t at, int how) { int64_t (*f)(void *, int64_t, int) = AT(void *, io, IO_SEEK); return f ? f(AT(void *, io, IO_WHO), at, how) : -1; }
static int take(void *io, uint8_t *b, int n) { // → how much there was
  int (*f)(void *, uint8_t *, int) = AT(void *, io, IO_READ); int got = 0;
  while (got < n) { const int k = f(AT(void *, io, IO_WHO), b + got, n - got); if (k <= 0) { if (k < 0 && k != ENDED) AT(int, io, IO_ERR) = k; break; } got += k; }
  return got;
}
static int skip(void *io, int64_t n) { // also where it can only go forward
  uint8_t b[4096]; if (!n) return 0; if (AT(int, io, IO_SEEKS)) return seek(io, n, SEEK_CUR) < 0 ? -1 : 0;
  while (n > 0) { const int k = n < (int64_t)sizeof(b) ? (int)n : (int)sizeof(b); if (take(io, b, k) < k) return -1; n -= k; } return 0;
}

static int head(File *f, void *io) {
  static const uint32_t PLACES[9] = { 0, 0x4, 0x3, 0xb, 0x107, 0x37, 0x3f, 0x70f, 0x63f }; // the speakers of 1 to 8 channels, where the file doesn't say
  uint8_t h[64]; int64_t at = 12, wide = 0, all = seek(io, 0, 0x10000); int known = 0, ch = 0, hz = 0, bits = 0, kind = 0, codec = 0, format = 0; uint32_t mask = 0;
  if (take(io, h, 12) < 12 || (memcmp(h, "RIFF", 4) && memcmp(h, "RF64", 4) && memcmp(h, "BW64", 4)) || memcmp(h + 8, "WAVE", 4)) return DAMAGED;
  for (;;) {
    int64_t n; if (take(io, h, 8) < 8) return DAMAGED; n = l32(h + 4); at += 8;
    if (!memcmp(h, "data", 4)) {
      if (!known) return DAMAGED; if (n == 0xffffffff && wide > 0) n = wide;
      if (all > at && (!n || n == 0xffffffff || n > all - at)) n = all - at; // (one that is still being written, or is cut short)
      f->data = at; f->frames = n / f->each; return 0;
    }
    if (!memcmp(h, "ds64", 4) && n >= 24) { if (take(io, h, 24) < 24) return DAMAGED; wide = (int64_t)l64(h + 8); if (skip(io, n + (n & 1) - 24)) return DAMAGED; at += n + (n & 1); continue; }
    if (memcmp(h, "fmt ", 4) || n < 16) { if (skip(io, n + (n & 1))) return DAMAGED; at += n + (n & 1); continue; }
    { const int k = n < 40 ? (int)n : 40; memset(h, 0, sizeof(h)); if (take(io, h, k) < k || skip(io, n + (n & 1) - k)) return DAMAGED; at += n + (n & 1);
      kind = l16(h); ch = l16(h + 2); hz = (int)l32(h + 4); f->each = l16(h + 12); bits = l16(h + 14); if (kind == 0xfffe && k >= 26) { mask = l32(h + 20); kind = l16(h + 24); } }
    if (kind == 1) { bits = (bits + 7) & ~7; codec = bits == 8 ? 0x10005 : bits == 16 ? 0x10000 : bits == 24 ? 0x1000c : bits == 32 ? 0x10008 : 0; format = bits == 8 ? 0 : bits == 16 ? 1 : 2; }
    else if (kind == 3 && bits == 32) { codec = 0x10015; format = 3; } else if ((kind == 6 || kind == 7) && bits == 8) { codec = kind == 6 ? 0x10007 : 0x10006; format = 1; }
    if (!codec || ch < 1 || ch > 64 || hz < 1 || hz > 768000 || f->each != ch * bits / 8) return DAMAGED;
    { int k = 0; for (uint32_t m = mask; m; m &= m - 1) k++; if (k != ch) mask = ch < 9 ? PLACES[ch] : 0; } known = 1;
    AT(int, f->about, A_TYPE) = 1; AT(int, f->about, A_CODEC) = codec; AT(int, f->about, A_FORMAT) = format; AT(int64_t, f->about, A_RATE) = (int64_t)hz * f->each * 8; AT(int, f->about, A_BITS) = bits; AT(int, f->about, A_PROFILE) = -99;
    AT(int, f->about, A_ORDER) = mask ? 1 : 0; AT(int, f->about, A_CHANNELS) = ch; AT(uint64_t, f->about, A_MASK) = mask; AT(int, f->about, A_HZ) = hz; AT(int, f->about, A_ALIGN) = f->each; AT(Ratio, f->track, T_BASE) = (Ratio){ 1, hz };
  }
}

OUT void *avformat_alloc_context(void) { return zeros(sizeof(File)); }
OUT void avformat_free_context(void *f) { if (!f) return; av_free(AT(void *, f, F_CODECS)); av_free(AT(void *, f, F_FORMATS)); av_free(f); }
OUT void avformat_close_input(void **f) { avformat_free_context(*f); *f = NULL; }
OUT void *avio_alloc_context(uint8_t *b, int n, int write, void *who, void *read, void *wr, void *to) {
  void *p = zeros(1024); if (!p) return p; AT(void *, p, IO_BUF) = b; AT(int, p, IO_SIZE) = n; AT(void *, p, IO_WHO) = who; AT(void *, p, IO_READ) = read; AT(void *, p, IO_SEEK) = to; AT(int, p, IO_SEEKS) = to != NULL; return p;
}
OUT int avformat_open_input(void **pf, const char *url, const void *kind, void **more) {
  File *f = *pf; const int r = head(f, AT(void *, f, F_IO)); if (r < 0) { avformat_close_input(pf); return r; }
  f->piece = 4096 / f->each; if (!f->piece) f->piece = 1; f->track1[0] = f->track; AT(void *, f, F_KIND) = (void *)&WAVE; AT(int, f, F_TRACKS) = 1; AT(void *, f, F_TRACK) = f->track1;
  AT(void *, f->track, T_ABOUT) = f->about; AT(int64_t, f->track, T_DUR) = AT(int64_t, f->track, T_FRAMES) = f->frames; AT(int64_t, f, F_RATE) = AT(int64_t, f->about, A_RATE);
  { const int hz = AT(int, f->about, A_HZ); AT(int64_t, f, F_DUR) = f->frames / hz * 1000000 + (f->frames % hz * 1000000 + hz / 2) / hz; } return 0;
}
OUT int avformat_find_stream_info(void *f, void **more) { return 0; }
OUT int64_t av_stream_get_first_dts(const void *track) { return 0; }
OUT int av_seek_frame(void *pf, int track, int64_t to, int how) {
  File *f = pf; void *io = AT(void *, pf, F_IO); to = to < 0 ? 0 : to > f->frames ? f->frames : to; if (seek(io, f->data + to * f->each, SEEK_SET) < 0) return -1; f->now = to; AT(int, io, IO_END) = 0; return 0;
}

/* ---------- pieces of sound ---------- */
OUT void *av_packet_alloc(void) { void *p = zeros(P_WHOLE); if (p) AT(int64_t, p, P_PTS) = AT(int64_t, p, P_DTS) = NONE, AT(int64_t, p, P_POS) = -1; return p; }
OUT void av_packet_unref(void *p) { av_free(AT(void *, p, P_OWN)); memset(p, 0, P_WHOLE); AT(int64_t, p, P_PTS) = AT(int64_t, p, P_DTS) = NONE; AT(int64_t, p, P_POS) = -1; }
OUT void av_packet_free(void **p) { if (!*p) return; av_packet_unref(*p); av_free(*p); *p = NULL; }
OUT int av_new_packet(void *p, int n) { void *b = n < 0 || n > INT32_MAX - ROOM ? NULL : zeros((size_t)n + ROOM); if (!b) return -12; AT(void *, p, P_OWN) = AT(void *, p, P_DATA) = b; AT(int, p, P_SIZE) = n; return 0; }
OUT int av_packet_copy_props(void *to, const void *from) { for (int o = P_PTS; o <= P_DTS; o += 8) AT(int64_t, to, o) = AT(int64_t, from, o); AT(int, to, P_TRACK) = AT(int, from, P_TRACK); AT(int, to, P_FLAGS) = AT(int, from, P_FLAGS); AT(int64_t, to, P_DUR) = AT(int64_t, from, P_DUR); AT(int64_t, to, P_POS) = AT(int64_t, from, P_POS); return 0; }
OUT uint8_t *av_packet_get_side_data(const void *p, int kind, size_t *n) { if (n) *n = 0; return NULL; }
OUT int av_read_frame(void *pf, void *p) {
  File *f = pf; void *io = AT(void *, pf, F_IO); const int64_t left = f->frames - f->now; const int n = left < f->piece ? (int)left : f->piece; int got;
  if (left <= 0) { AT(int, io, IO_END) = 1; return ENDED; } if (av_new_packet(p, n * f->each) < 0) return -12;
  got = take(io, AT(uint8_t *, p, P_DATA), n * f->each) / f->each; if (!got) { const int e = AT(int, io, IO_ERR); av_packet_unref(p); if (!e) AT(int, io, IO_END) = 1; return e ? e : ENDED; }
  AT(int, p, P_SIZE) = got * f->each; AT(int64_t, p, P_PTS) = AT(int64_t, p, P_DTS) = f->now; AT(int64_t, p, P_DUR) = got; AT(int, p, P_FLAGS) = 1; AT(int64_t, p, P_POS) = f->data + f->now * f->each; f->now += got; return 0;
}

/* ---------- what the track says, for the decoder ---------- */
OUT void *avcodec_alloc_context3(const void *c) { void *p = zeros(2048); if (p) { AT(int, p, C_TYPE) = -1; AT(int, p, C_FORMAT) = -1; AT(int, p, C_PROFILE) = -99; } return p; }
OUT void avcodec_free_context(void **p) { av_free(*p); *p = NULL; }
OUT int avcodec_parameters_to_context(void *c, const void *a) {
  AT(int, c, C_TYPE) = AT(int, a, A_TYPE); AT(int, c, C_CODEC) = AT(int, a, A_CODEC); AT(int64_t, c, C_RATE) = AT(int64_t, a, A_RATE); AT(int, c, C_PROFILE) = AT(int, a, A_PROFILE); AT(int, c, C_HZ) = AT(int, a, A_HZ); AT(int, c, C_FORMAT) = AT(int, a, A_FORMAT);
  AT(int, c, C_ORDER) = AT(int, a, A_ORDER); AT(int, c, C_CHANNELS) = AT(int, a, A_CHANNELS); AT(uint64_t, c, C_MASK) = AT(uint64_t, a, A_MASK); return 0;
}
OUT int64_t av_rescale_q(int64_t v, Ratio from, Ratio to) {
  const __int128 d = (__int128)from.den * to.num; __int128 n = (__int128)v * from.num * to.den; if (d <= 0) return NONE; n = (n < 0 ? n - d / 2 : n + d / 2) / d; return n > INT64_MAX || n < INT64_MIN ? NONE : (int64_t)n;
}

/* ---------- what it doesn't do: no decoders, no lists of settings, no pictures ---------- */
OUT const void *avcodec_find_decoder(int id) { return NULL; }
OUT const void *avcodec_descriptor_get(int id) { return NULL; }
OUT int avcodec_open2(void *c, const void *codec, void **more) { return -1; }
OUT int avcodec_send_packet(void *c, const void *p) { return -1; }
OUT int avcodec_receive_frame(void *c, void *f) { return ENDED; }
OUT void avcodec_flush_buffers(void *c) {}
OUT void avcodec_align_dimensions(void *c, int *w, int *h) {}
OUT void avcodec_align_dimensions2(void *c, int *w, int *h, int *l) {}
OUT void *av_dict_get(const void *d, const char *k, const void *last, int how) { return NULL; }
OUT int av_dict_set(void **d, const char *k, const char *v, int how) { return 0; }
OUT void av_dict_free(void **d) { *d = NULL; }
OUT void *av_frame_alloc(void) { return zeros(1024); }
OUT void av_frame_unref(void *f) {}
OUT void av_frame_free(void **f) { av_free(*f); *f = NULL; }
OUT void *av_buffer_create(uint8_t *b, size_t n, void *done, void *who, int how) { return NULL; }
OUT void *av_buffer_get_opaque(const void *b) { return NULL; }
OUT int av_samples_get_buffer_size(int *line, int ch, int n, int format, int align) { return -1; }
OUT int av_image_check_size(unsigned w, unsigned h, int l, void *log) { return -1; }
OUT int av_dynamic_hdr_smpte2094_app5_to_t35(const void *s, uint8_t **b, size_t *n) { return -1; }
OUT int av_strerror(int e, char *b, size_t n) { if (n) { strncpy(b, e == ENDED ? "the end" : "it can't be read", n - 1); b[n - 1] = 0; } return 0; }
OUT int av_get_cpu_flags(void) { return 0; }
OUT void av_log_set_level(int n) {}
OUT void av_max_alloc(size_t n) {}
