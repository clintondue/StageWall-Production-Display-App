/*
 * HAP-py: StageWall's own compressor for its converter, writes the Snappy format. Packs the textures of HAP video. Copyright (C) 2026 Clinton Due.
 * LGPL 2.1 or later, like the FFmpeg it is built into.
 *
 * Looks for the last place where the same four bytes stood, up to 64 KB back, and writes "copy n bytes from there"; what repeats nothing
 * is written as it is. Where nothing repeats for a while it looks less and less often, so noise costs little time.
 */
#ifdef __wasm__ /* on its own, for conversion on the graphics card: chromium/hapgpu.js says how to build it */
#include <stddef.h>
#include <stdint.h>
#define memcpy __builtin_memcpy
#define memset __builtin_memset
static inline uint32_t AV_RL32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
static inline uint64_t AV_RL64(const uint8_t *p) { uint64_t v; memcpy(&v, p, 8); return v; }
static inline void AV_WL16(uint8_t *p, uint16_t v) { memcpy(p, &v, 2); }
#else
#include <string.h>
#include "libavutil/intreadwrite.h"
#include "swhap.h"
#endif
#define BITS 14
#define HASH(x) ((x) * 0x9E3779B1u >> (32 - BITS))

size_t ff_happy_max(size_t n) { return 32 + n + n / 6; }

static uint8_t *plain(uint8_t *o, const uint8_t *s, size_t n) /* bytes as they are */
{
    size_t k = n - 1; int nb = 0;
    if (!n) return o;
    if (k < 60) *o++ = k << 2;
    else { uint8_t *tag = o++; while (k) { *o++ = k; k >>= 8; nb++; } *tag = (59 + nb) << 2; }
    memcpy(o, s, n); return o + n;
}

static uint8_t *copy(uint8_t *o, size_t back, size_t n) /* 4 bytes or more, from up to 65535 back */
{
    while (n > 64) { const int k = n < 68 ? 60 : 64; *o++ = (k - 1) << 2 | 2; AV_WL16(o, back); o += 2; n -= k; } /* (4 or more always remain) */
    if (n < 12 && back < 2048) { *o++ = (back >> 8) << 5 | (n - 4) << 2 | 1; *o++ = back; }
    else { *o++ = (n - 1) << 2 | 2; AV_WL16(o, back); o += 2; }
    return o;
}

/* n bytes (less than 4 GB) of src into dst, which has room for ff_happy_max(n). Gives the packed size */
size_t ff_happy(const uint8_t *src, size_t n, uint8_t *dst)
{
    uint32_t last[1 << BITS]; uint8_t *o = dst; size_t p = 1, from = 0, look = 32, v = n;
    while (v > 127) { *o++ = v | 128; v >>= 7; }
    *o++ = v; memset(last, 0, sizeof(last));
    while (p + 12 <= n) {
        const uint32_t x = AV_RL32(src + p), h = HASH(x); const size_t c = last[h]; size_t m;
        last[h] = p;
        if (p - c > 65535 || AV_RL32(src + c) != x) { p += look++ >> 5; continue; }
        for (m = 4; p + m + 8 <= n; m += 8) { const uint64_t d = AV_RL64(src + p + m) ^ AV_RL64(src + c + m); if (d) { m += __builtin_ctzll(d) >> 3; goto found; } }
        while (p + m < n && src[p + m] == src[c + m]) m++;
found:
        o = plain(o, src + from, p - from); o = copy(o, p - c, m);
        from = p += m; look = 32;
        if (p + 4 <= n) last[HASH(AV_RL32(src + p - 2))] = p - 2;
    }
    return plain(o, src + from, n - from) - dst;
}
#ifdef __wasm__
extern uint8_t __heap_base;
__attribute__((export_name("heap"))) uint8_t *heap(void) { return &__heap_base; }
__attribute__((export_name("pack"))) size_t pack(const uint8_t *s, size_t n, uint8_t *d) { return ff_happy(s, n, d); }
#endif
