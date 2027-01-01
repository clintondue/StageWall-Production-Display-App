/* StageWall's own converter: code books of pairs {code, length}, also long ones (VC-1, Windows Media Video 7 and 8). Copyright (C) 2026 Clinton Due. */
typedef struct { uint16_t t[4096]; const uint32_t (*c)[2]; int n; } Vlc;
static void vlc(Vlc *v, const uint32_t (*c)[2], int n) { v->c = c; v->n = n; for (int i = 0; i < n; i++) if (c[i][1] <= 12) for (int k = 0; k < 1 << (12 - c[i][1]); k++) v->t[(c[i][0] << (12 - c[i][1])) + k] = c[i][1] << 12 | i; }
static inline int code(Bits *b, const Vlc *v)
{
    int c; fill(b); c = v->t[b->v >> 52]; if (c) { skip(b, c >> 12); return c & 4095; }
    for (int i = 0; i < v->n; i++) if (v->c[i][1] > 12 && b->v >> (64 - v->c[i][1]) == v->c[i][0]) { skip(b, v->c[i][1]); return i; } b->left = -1; return -1;
}
static int few(Bits *b, const uint16_t (*t)[3], int n) { fill(b); for (int i = 0; i < n; i++) if (b->v >> (64 - t[i][1]) == t[i][0]) { skip(b, t[i][1]); return t[i][2]; } b->left = -1; return 0; }
static int zeros(Bits *b, int most) { int n = 0; while (n < most && !get(b, 1)) n++; return n; } /* how many 0 come before a 1 */
