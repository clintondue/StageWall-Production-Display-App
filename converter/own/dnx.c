/* DNxHD and DNxHR, for StageWall's own converter: written after the published standard (SMPTE ST 2019-1, VC-3). Copyright (C) 2026 Clinton Due.
 * All kinds: 8, 10 and 12 bits, 4:2:2 and 4:4:4, progressive and interlaced. The picture comes out as 12 bits a sample
 * shortcut: a see-through part (DNxHR only, rare) isn't read, when someone has such a file */
#include "own.h"
#include "own_wave.h"
#include "dnx_tables.h"

static const struct { short id; uint8_t set, weight, p, full; } KIND[20] = { /* full: 4:4:4 */
    { 1235, 0, 0, 8, 0 }, { 1237, 1, 1, 32, 0 }, { 1238, 2, 2, 32, 0 }, { 1241, 0, 3, 8, 0 }, { 1242, 1, 4, 32, 0 }, { 1243, 2, 5, 32, 0 }, { 1244, 1, 6, 32, 0 }, { 1250, 3, 7, 8, 0 }, { 1251, 4, 8, 32, 0 }, { 1252, 5, 9, 32, 0 },
    { 1253, 1, 1, 32, 0 }, { 1256, 0, 10, 32, 1 }, { 1258, 5, 9, 32, 0 }, { 1259, 1, 1, 32, 0 }, { 1260, 1, 6, 32, 0 }, { 1270, 0, 10, 32, 1 }, { 1271, 0, 0, 32, 0 }, { 1272, 2, 2, 32, 0 }, { 1273, 1, 1, 32, 0 }, { 1274, 1, 1, 32, 0 } };
static const uint8_t ZIG[64] = { 0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63 };

/* rgb: 1 green, blue, red (as some programs write it, marked as not RGB); after the standard red, green, blue: 2 with all levels, 3 with the levels of video */
typedef struct { int k, w, h, fields, bits, rgb, matrix, lines; const uint8_t *body; } Head;
static int head(const uint8_t *s, size_t n, Head *H)
{
    int id, hs; if (n < 640 || s[0] || s[1] || s[4] < 1 || s[4] > 3) return -1; hs = RB16(s + 2); id = (int)RB32(s + 0x28);
    for (H->k = 0; H->k < 20 && KIND[H->k].id != id; H->k++) {} if (H->k == 20) return -1;
    H->fields = (s[5] & 3) > 1 ? s[5] & 3 : 0; H->h = RB16(s + 0x18); H->w = RB16(s + 0x1a); H->bits = 6 + 2 * (s[0x21] >> 5); H->rgb = !KIND[H->k].full ? 0 : !(s[0x2c] & 1) ? 1 : (s[0x2c] & 6) == 6 ? 2 : 3; H->matrix = (s[0x2c] >> 1 & 3) == 0 ? 1 : (s[0x2c] >> 1 & 3) < 3 ? 9 : 0;
    if (!H->w || !H->h || H->bits < 8 || H->bits > 12 || (H->bits == 8) != (KIND[H->k].set != 0 && KIND[H->k].set != 3)) return -1;
    if (id == 1260) H->fields = 0; H->lines = (H->h + 15) >> 4; if (hs < 0x170 + 4 * H->lines || (size_t)hs > n) return -1; H->body = s + hs; return 0;
}
/* tables to look up codes: by their first 10 bits, the rare long ones by all 16 */
static uint16_t quick[1024], whole[65536], runs[1024], flat[128]; static int ready = -1;
static void table(uint16_t *t, int bits, const uint16_t *c, int n) { uint32_t at = 0; for (int i = 0; i < n; i++) { const int len = c[i] >> 9; if (len > bits) { at += 1u << (16 - len); continue; } for (uint32_t e = at + (1u << (16 - len)); at < e; at += 1u << (16 - bits)) t[at >> (16 - bits)] = c[i]; } }
static void prepare(int set) { if (ready == set) return; ready = set; ZERO(quick, sizeof(quick)); table(quick, 10, AMP[set], 257); table(whole, 16, AMP[set], 257); table(runs, 10, RUNS[set], 62); if (set == 0 || set == 3) table(flat, 7, FLAT[1], 14); else table(flat, 7, FLAT[0], 12); }

/* the numbers of one block: 0 it is one flat colour, 1 it is more, −1 it can't be read */
static inline int numbers(Bits *b, int16_t *o, int *dc, int high)
{
    int c, len, r = 0; fill(b); c = flat[b->v >> 57]; skip(b, c >> 9); len = c & 511; if (len) { const int v = b->v >> (64 - len); skip(b, len); *dc += v >> (len - 1) ? v : v + 1 - (1 << len); } o[0] = *dc;
    for (;;) {
        int a, minus; fill(b); c = quick[b->v >> 54]; if (!c) c = whole[b->v >> 48]; skip(b, c >> 9); if (c & 256) return b->left < 0 ? -1 : r > 0;
        a = (c & 63) + 1; minus = b->v >> 63; skip(b, 1); if (c & 64) { a += (int)(b->v >> (64 - high)) << 6; skip(b, high); }
        if (c & 128) { const int z = runs[b->v >> 54]; skip(b, z >> 9); r += z & 511; } if (++r > 63 || b->left < 0) return -1; o[ZIG[r]] = minus ? -2 * a - 1 : 2 * a + 1;
    }
}

int dnx_head(const uint8_t *s, size_t n, Pic *p) { Head H; if (head(s, n, &H) < 0) return -1; p->w = H.w; p->h = H.fields ? H.h * 2 : H.h; p->sx = !KIND[H.k].full; p->sy = 0; p->alpha = 0; p->rgb = H.rgb > 0; p->matrix = H.matrix; p->full = 0; p->bits = 12; return 0; }
/* the planes need room for whole macroblocks: sizes rounded up to 16, of each field */
int dnx(const uint8_t *s, size_t n, Pic *p)
{
    int bad = 0; const uint8_t *e = s + n;
    for (int f = 0; f < 2; f++) {
        static int16_t co[64] __attribute__((aligned(16))); Head H; int low; size_t lens;
        if (head(s, e - s, &H) < 0 || H.w != p->w || (H.fields ? H.h * 2 : H.h) != p->h) return f ? bad + 1 : -1;
        const int full = KIND[H.k].full, mw = (H.w + 15) >> 4, nb = full ? 12 : 8, high = H.bits == 8 ? 4 : 6, mixed = KIND[H.k].id == 1260 && s[6] & 0x20; const float one = H.bits == 8 ? 2 : .5f; /* 12 bits are kept at the scale of 10 */
        prepare(KIND[H.k].set); low = H.fields == 3; lens = e - H.body;
        for (int my = 0; my < H.lines; my++) {
            const uint32_t from = RB32(s + 0x170 + 4 * my), to = my + 1 < H.lines ? RB32(s + 0x174 + 4 * my) : lens; Bits b; int dc[3] = { 0 }, had = -1; float q[2][64]; if (from >= lens) { bad++; continue; }
            bits(&b, H.body + from, (int)((to > from && to <= lens ? to : lens) - from));
            for (int mx = 0; mx < mw; mx++) {
                const int split = mixed ? get(&b, 1) : 0, qs = get(&b, mixed ? 10 : 11), flag = get(&b, 1); /* split: lines of the two fields apart */
                if (qs != had) { had = qs; for (int c = 0; c < 2; c++) for (int i = 0; i < 64; i++) q[c][ZIG[i]] = i ? WEIGHT[KIND[H.k].weight][c][i] * qs * one / (2 * KIND[H.k].p) : one; }
                for (int i = 0; i < nb; i++) {
                    const int c = full ? i % 6 >> 1 : (i & 2) ? 1 + (i & 1) : 0, right = full || !c ? i & 1 : 0, under = full ? i > 5 : i > 3, at = H.rgb == 1 ? (c + 1) % 3 : c; int t; const ptrdiff_t ln = p->st[at], st = ln << (H.fields ? 1 : 0); uint16_t *o = p->d[at] + (low ? ln : 0) + my * 16 * st + mx * (c && !full ? 8 : 16) + right * 8;
                    ZERO(co, sizeof(co)); t = numbers(&b, co, &dc[c], high); if (t < 0) { bad++; goto next; }
                    if (split) block(co, q[c > 0], o + under * ln, 2 * ln, !t); else block(co, q[c > 0], o + under * 8 * st, st, !t);
                }
                if (H.rgb == 3) for (int y = 0; y < 16; y++) { /* flag: these were kept as brightness and colour (BT.709). Then to all levels */
                    uint16_t *d[3]; for (int c = 0; c < 3; c++) d[c] = p->d[c] + (low ? p->st[c] : 0) + (my * 16 + y) * (p->st[c] << (H.fields ? 1 : 0)) + mx * 16;
                    for (int x = 0; x < 16; x++) { const float l = d[0][x], u = flag ? (d[1][x] - 2048.f) * (219 / 224.f) : 0, v = flag ? (d[2][x] - 2048.f) * (219 / 224.f) : 0, o[3] = { l + 1.5748f * v, flag ? l - .187324f * u - .468124f * v : d[1][x], flag ? l + 1.8556f * u : d[2][x] };
                        for (int c = 0; c < 3; c++) { const float z = (o[c] - 256) * (4095 / 3504.f); d[c][x] = z < 0 ? 0 : z > 4095 ? 4095 : z + .5f; } } }
            }
            next:;
        }
        if (!H.fields) break;
        { /* the second field: right behind the first */ const uint8_t *z = s + 640; while (z + 640 <= e && !(z[0] == 0x60 && z[1] == 0x0d && z[2] == 0xc0 && z[3] == 0xde && !z[4] && !z[5] && z[6] == 2 && z[7] == 0x80)) z += 4; if (z + 640 > e) { if (!f) bad++; break; } s = z + 4; }
    }
    return bad;
}
