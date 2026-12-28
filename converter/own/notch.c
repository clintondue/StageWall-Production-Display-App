/* Notch LC, for StageWall's own converter. There is no published description of the format: how it is laid out was found by changing files bit by bit. Copyright (C) 2026 Clinton Due.
 * A frame: "1CLN", the size unpacked, the size packed, how (0 LZF, 1 LZ4, 2 not at all). Unpacked, ten numbers of 32 bits, most of them places counted in 4 bytes:
 *   0, 1 width, height; 2 the places of the colour blocks; 3 the brightness blocks; 4 the see-through blocks; 5 colour data; 6 bytes of brightness data (they are the last);
 *   7 how long the colour data is, see-through data comes right behind it; 9 bytes in all. Then for each row of 4 × 4 blocks, where in the brightness data it begins (bytes)
 * Brightness has 12 bits, colour and see-through 8. The picture comes out as 12 bits, 4:4:4, already multiplied with how opaque it is */
#include "own.h"

static size_t lz4(const uint8_t *s, size_t n, uint8_t *o, size_t room)
{
    size_t p = 0, w = 0;
    while (p < n) {
        const int t = s[p++]; size_t l = t >> 4, back; if (l == 15) { int c; do { if (p >= n) return w; c = s[p++]; l += c; } while (c == 255); }
        if (l > n - p || l > room - w) return w; CPY(o + w, s + p, l); w += l; p += l; if (p + 2 > n) return w;
        back = s[p] | s[p + 1] << 8; p += 2; l = t & 15; if (l == 15) { int c; do { if (p >= n) return w; c = s[p++]; l += c; } while (c == 255); }
        l += 4; if (!back || back > w || l > room - w) return w; if (back >= 8 && w + l + 8 <= room) { for (size_t i = 0; i < l; i += 8) CPY(o + w + i, o + w + i - back, 8); w += l; } else while (l--) { o[w] = o[w - back]; w++; }
    }
    return w;
}
static size_t lzf(const uint8_t *s, size_t n, uint8_t *o, size_t room)
{
    size_t p = 0, w = 0;
    while (p < n) {
        const int c = s[p++]; if (c < 32) { const size_t l = c + 1; if (l > n - p || l > room - w) return w; CPY(o + w, s + p, l); p += l; w += l; continue; }
        { size_t l = c >> 5, back; if (l == 7) { if (p >= n) return w; l += s[p++]; } if (p >= n) return w; back = ((size_t)(c & 31) << 8 | s[p++]) + 1; l += 2; if (back > w || l > room - w) return w; while (l--) { o[w] = o[w - back]; w++; } }
    }
    return w;
}

int notch_head(const uint8_t *s, size_t n, int w, int h, Pic *p) { if (n < 56 || RB32(s) != 0x31434C4E || w < 1 || h < 1) return -1; p->w = w; p->h = h; p->alpha = 1; p->full = 1; p->bits = 12; return 0; }
#define WORD(at) RL32(d + (size_t)(at) * 4)
#define WIDE(b) ((b) << 4 | (b) >> 4)
int notch(const uint8_t *s, size_t n, Pic *p, void *(*room)(size_t))
{
    const uint32_t size = RL32(s + 4), packed = RL32(s + 8), how = RL32(s + 12); const uint8_t *d = s + 16; const int w = p->w, h = p->h, bw = (w + 3) >> 2, bh = (h + 3) >> 2, cw = (w + 15) >> 4, ch = (h + 15) >> 4; size_t have = n - 16, words; int bad = 0;
    uint32_t uv, ctl, see, colour, soft, light, base; if (size < 40 || size > (size_t)w * h * 8 + 1048576 || packed > have || how > 2) return -1;
    if (how < 2) { uint8_t *o = room(size + 16); have = how ? lz4(d, packed, o, size) : lzf(d, packed, o, size); if (have < size) return -1; d = o; } else if (have < size) return -1;
    words = size >> 2; uv = WORD(2); ctl = WORD(3); see = WORD(4); colour = WORD(5); light = WORD(9); if (light > size || WORD(6) > light || (int)WORD(0) < w || (int)WORD(1) < h || 10 + (size_t)bh > words || uv > words || ctl > words || see > words || colour > words) return -1;
    have = light; light -= WORD(6); soft = colour + WORD(7); if ((size_t)cw * ch > words - uv || (size_t)bw * bh > words - ctl || soft > words) return -1;
    /* brightness: a lowest and a highest value for each block, and for each of its lines how many bits a point has (1 to 4) */
    for (int y = 0; y < bh; y++) {
        size_t at = light + (size_t)WORD(10 + y); uint64_t v = 0; int k = 0; const uint8_t *q = d + (at < have ? at : have), *e = d + have;
        for (int x = 0; x < bw; x++) {
            const uint32_t c = WORD(ctl + y * bw + x); const int lo = c & 4095, dif = (int)(c >> 12 & 4095) - lo; uint16_t *o = p->d[0] + y * 4 * p->st[0] + x * 4;
            for (int r = 0; r < 4; r++, o += p->st[0]) { const int b = (c >> (24 + 2 * r) & 3) + 1, top = (1 << b) - 1; while (k < 16) { v |= (uint64_t)(q < e ? *q : 0) << k; q++; k += 8; } for (int i = 0; i < 4; i++) { o[i] = lo + (dif * (int)(v & top) * 2 + top) / (2 * top); v >>= b; } k -= 4 * b; }
        }
        if (q > e + 8) bad++;
    }
    /* colour: 16 × 16 points in one piece, or its quarters each in one piece or in four. A piece: two pairs of colours, and 16 times 2 bits which mix of them */
    for (int y = 0; y < ch; y++) for (int x = 0; x < cw; x++) {
        uint64_t at = (uint64_t)colour + (WORD(uv + y * cw + x) & 0x3FFFFFFF); uint32_t mode; if (at >= words) { bad++; for (int c = 1; c < 3; c++) for (int j = 0; j < 16; j++) for (int i = 0; i < 16; i++) p->d[c][(y * 16 + j) * p->st[c] + x * 16 + i] = 2048; continue; } mode = WORD(at++);
        for (int k = 0; k < (mode ? 4 : 1); k++) { const int small = mode && !(mode >> k & 1);
            for (int m = 0; m < (small ? 4 : 1); m++) {
                const int lg = !mode ? 2 : small ? 0 : 1, X = x * 16 + (k & 1) * 8 + (m & 1) * 4, Y = y * 16 + (k >> 1) * 8 + (m >> 1) * 4, side = 4 << lg; uint32_t e = 0x80808080, z = 0; if (small && mode < 65536) e = 0x80808080; else if (at + 2 <= words) { e = WORD(at); z = WORD(at + 1); at += 2; } else bad++;
                for (int c = 0; c < 2; c++) { const int a = e >> (8 * c) & 255, b = e >> (16 + 8 * c) & 255, A = WIDE(a), B = WIDE(b), mix[4] = { A, (2 * A + B + 1) / 3, (A + 2 * B + 1) / 3, B }; uint16_t *o = p->d[1 + c] + Y * p->st[1 + c] + X; for (int j = 0; j < side; j++, o += p->st[1 + c]) for (int i = 0; i < side; i++) o[i] = mix[z >> (2 * ((j >> lg) * 4 + (i >> lg))) & 3]; }
            } }
    }
    /* see-through: for each 4 × 4 points 2 bits: clear, opaque, or two values and 16 times 3 bits which mix of them. In some files this table isn't in front of the colour data but at the
     * start of the see-through data, and says so with the place of the colour data; the places in it are then counted from its start or from its end */
    base = soft;
    if (see == colour) { const size_t t = 2 * (size_t)cw * ch; uint32_t low = -1; see = soft; if (soft * 4u >= light || soft + t > words) see = 0; else { for (size_t i = 0; i < t; i += 2) { const uint32_t m = WORD(see + i); if (m & 0xAAAAAAAA && WORD(see + i + 1) < low) low = WORD(see + i + 1); } if (low < t) base = soft + (uint32_t)t; } }
    if (!see || 2 * (size_t)cw * ch > words - see) { for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) p->d[3][y * p->st[3] + x] = 4095; return bad; }
    for (int y = 0; y < ch; y++) for (int x = 0; x < cw; x++) {
        const uint32_t m = WORD(see + 2 * (y * cw + x)); uint64_t at = (uint64_t)base + WORD(see + 2 * (y * cw + x) + 1);
        for (int k = 0; k < 16; k++) { const int t = m >> (2 * k) & 3; uint16_t *o = p->d[3] + (y * 16 + (k >> 2) * 4) * p->st[3] + x * 16 + (k & 3) * 4; uint64_t z = 0; int A = t == 1 ? 4095 : 0, B = A;
            if (t > 1) { if (t == 2 && at + 2 <= words) { const uint32_t e = WORD(at); A = WIDE(e & 255); B = WIDE(e >> 8 & 255); z = (uint64_t)WORD(at + 1) << 16 | e >> 16; at += 2; } else bad++; }
            for (int j = 0; j < 4; j++, o += p->st[3]) for (int i = 0; i < 4; i++, z >>= 3) o[i] = (A * (7 - (int)(z & 7)) + B * (int)(z & 7) + 3) / 7; }
    }
    return bad;
}
