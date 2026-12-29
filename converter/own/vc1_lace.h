/* VC-1 in lines (SMPTE ST 421, chapter 10), a part of vc1.c. Copyright (C) 2026 Clinton Due.
 * Two ways: field_… (a picture of two fields, one after the other) and lines_… (one picture, each macroblock sorted by field or not) */

/* the part of a header that only these pictures have: P and B */
static int laced(Bits *b)
{
    V.quarter = 1; V.bil = 0; V.foursw = 0;
    if (V.fcm == 1) {
        if (V.type == P) { V.foursw = get(b, 1); if (get(b, 1)) { V.lum = 1; V.scale = get(b, 6); V.shift = get(b, 6); } } else { get(b, 1); V.rawtype = plane(b, V.type4); }
        V.rawskip = plane(b, V.skip); V.mbt = get(b, 2); V.imv = get(b, 2); V.icbp = get(b, 3); V.bp2 = get(b, 2); if (V.foursw || V.type == B) V.bp4 = get(b, 2);
    } else {
        int m = zeros(b, 3); if (m == 3 && V.type == P && get(b, 1)) { int both; m = zeros(b, 3); both = get(b, 1); V.lumf = both ? 3 : get(b, 1) ? 2 : 1; for (int k = 0; k < 2; k++) if (V.lumf >> k & 1) { V.lscale[k] = get(b, 6); V.lshift[k] = get(b, 6); } }
        if (V.pq <= 12) m = (const int[]){ 1, 3, 2, 0 }[m]; V.quarter = m & 1; V.bil = !m; V.foursw = m == 3; if (V.type == B) { V.two = 1; V.rawtype = plane(b, V.type4); }
        V.mbt = get(b, 3); V.imv = get(b, V.two ? 3 : 2); V.icbp = get(b, 3); if (V.foursw) V.bp4 = get(b, 2);
    } return b->left < 0 ? -1 : 0;
}
static int blocks6(Bits *b) { const int c = code(b, CBPLT + V.icbp); return c < 0 ? 0 : flip6(c + 1); }
/* a difference between vectors. Returns 1: it means the field that is less likely */
static int step2(Bits *b, Mv *d, int two)
{
    static const uint8_t kx[4] = { 9, 10, 12, 13 }, ky[4] = { 8, 9, 10, 11 }; const int i = code(b, two ? MV2T + V.imv : MV1T + V.imv) + 1; int j, v, f = 0; d->x = d->y = 0; if (!i) return 0;
    if (i == (two ? 126 : 72)) { d->x = get(b, kx[V.range]); v = get(b, ky[V.range]); if (two) { f = v & 1; v = (v + f) >> 1; } d->y = v; return f; }
#define PART(j, more) ((v = get(b, (j) + (more))), (v & 1 ? -1 : 1) * ((v >> 1) + ((more) ? (1 << (j)) - 1 : 1 << ((j) - 1))))
    j = i % 9; if (j) d->x = PART(j, V.ex); j = i / 9; if (two) { f = j & 1; j >>= 1; } if (j) d->y = PART(j, V.ey); return f;
}

/* two fields: vectors are counted in lines of a field, in the steps of the picture (quarters or halves) */
static const uint16_t FAR[3][4][7] = { /* tables 113, 114, 115: to the nearer field, to the farther one (near zero, further out), where that changes and by how much */
    { { 128, 512, 219, 32, 8, 37, 10 }, { 192, 341, 236, 48, 12, 20, 5 }, { 213, 307, 242, 53, 13, 14, 4 }, { 224, 293, 245, 56, 14, 11, 3 } },
    { { 128, 512, 219, 32, 8, 37, 10 }, { 64, 1024, 204, 16, 4, 52, 13 }, { 43, 1536, 200, 11, 3, 56, 14 }, { 32, 2048, 198, 8, 2, 58, 15 } },
    { { 171, 384, 230, 43, 11, 26, 7 }, { 205, 320, 239, 51, 13, 17, 4 }, { 219, 299, 244, 55, 14, 12, 3 }, { 228, 288, 246, 57, 14, 10, 3 } } };
static const int part256[8] = { 256, 128, 85, 64, 51, 43, 37, 32 };
static void zones(void)
{
    int d = V.dist, e = 0; if (V.type == B) { d = (V.num * part256[V.den - 1] * V.apart) >> 8; e = V.apart - d - 1; if (e < 0) e = 0; } else V.apart = V.dist;
    V.zone[0] = FAR[V.second][d > 3 ? 3 : d]; V.zone[1] = FAR[V.second ? 0 : 2][e > 3 ? 3 : e]; /* backwards from the second field it is the other field that lies nearer, as forwards from the first */
}
static int zone1(int n, int lim, const uint16_t *t, int y, int most) { int v; if (far(n) > lim) v = n; else if (far(n) < t[3 + y]) v = (n * t[1]) >> 8; else v = ((n * t[2]) >> 8) + (n < 0 ? -t[5 + y] : t[5 + y]); return v < -most ? -most : v > most - 1 ? most - 1 : v; }
static Mv other(Mv m, int opp, int back) /* what a vector would be in the field of the other kind */
{
    const uint16_t *t = V.zone[back]; const int stretched = back && !V.second ? !opp : opp; if (!stretched) { m.x = (m.x * t[0]) >> 8; m.y = (m.y * t[0]) >> 8; return m; }
    m.x = zone1(m.x, 255, t, 0, 256 << (V.range + (V.range > 1))); m.y = zone1(m.y, 63, t, 1, 64 << V.range); return m;
}
/* the vector of block k (−1: of the macroblock). flag: from step2; *opp: into which field */
static Mv field_guess(Bits *b, int x, int y, int k, int back, int flag, int *opp)
{
    const int w = V.mw, up = y > V.top, le = x > 0, ri = x < w - 1; const Cell *c = V.cell + y * w + x, *n[3] = { 0, 0, 0 }; int i[3] = { 0, 0, 0 }, ns = 0, no = 0, o; Mv s[2][3], r = { 0, 0 }; ZERO(s, sizeof(s));
#define SEE(j, cell, at) (n[j] = (cell), i[j] = (at))
    if (k < 0) { if (up) { SEE(0, c - w, 2); if (ri) SEE(1, c - w + 1, 2); else if (le) SEE(1, c - w - 1, 2); } if (le) SEE(2, c - 1, 1); }
    else if (k == 0) { if (up) { SEE(0, c - w, 2); if (le) SEE(1, c - w - 1, 3); else if (w > 1) SEE(1, c - w, 3); } if (le) SEE(2, c - 1, 1); }
    else if (k == 1) { if (up) { SEE(0, c - w, 3); if (ri) SEE(1, c - w + 1, 2); else SEE(1, c - w, 2); } SEE(2, c, 0); } else if (k == 2) { SEE(0, c, 0); SEE(1, c, 1); if (le) SEE(2, c - 1, 3); } else { SEE(0, c, 1); SEE(1, c, 0); SEE(2, c, 2); }
    for (int j = 0; j < 3; j++) if (n[j] && !n[j]->intra) { const Mv v = (back ? n[j]->b : n[j]->v)[i[j]]; const int q = (back ? n[j]->bopp : n[j]->opp) >> i[j] & 1; if (q) no++; else ns++; if (V.two) { s[q][j] = v; s[!q][j] = other(v, q, back); } else s[0][j] = s[1][j] = v; }
    o = V.two ? (ns <= no) ^ flag : !V.reffield; *opp = o;
    if (ns + no > 1) { r.x = mid3(s[o][0].x, s[o][1].x, s[o][2].x); r.y = mid3(s[o][0].y, s[o][1].y, s[o][2].y); } else if (ns + no) for (int j = 0; j < 3; j++) if (n[j] && !n[j]->intra) r = s[o][j];
    if (V.type == P && n[0] && n[2] && !n[0]->intra && !n[2]->intra) { const int most = V.quarter ? 32 : 16; const Mv a = s[o][0], l = s[o][2]; if (far(r.x - a.x) + far(r.y - a.y) > most || far(r.x - l.x) + far(r.y - l.y) > most) r = get(b, 1) ? a : l; }
    return r;
}
static Mv field_plus(Mv g, Mv d, int opp) { const int rx = 256 << (V.range + (V.range > 1)), ry = (128 << V.range) >> V.two, one = opp && V.f; g.x = ((g.x + d.x + rx) & (2 * rx - 1)) - rx; g.y = ((g.y + d.y - one + ry) & (2 * ry - 1)) - ry + one; return g; }
static int most(const Mv *v, int opp, Mv *o) /* one vector for four blocks, of the field that more of them look at */
{
    Mv a[4]; int n = 0, k = 0, q; for (int i = 0; i < 4; i++) n += opp >> i & 1; q = n > 2; for (int i = 0; i < 4; i++) if ((opp >> i & 1) == q) a[k++] = v[i];
    if (k == 4) { o->x = mid4(a[0].x, a[1].x, a[2].x, a[3].x); o->y = mid4(a[0].y, a[1].y, a[2].y, a[3].y); } else if (k == 3) { o->x = mid3(a[0].x, a[1].x, a[2].x); o->y = mid3(a[0].y, a[1].y, a[2].y); } else { o->x = (a[0].x + a[1].x) / 2; o->y = (a[0].y + a[1].y) / 2; } return q;
}
static const Shot *look(int opp, int back) { V.step = 2; V.par = V.f ^ opp; return back ? V.next : V.second && opp ? V.whole : V.past; } /* the picture and the field to build on */
static Mv even(Mv v) { if (!V.quarter) { v.x *= 2; v.y *= 2; } return v; }
static Mv lean(Mv v, int opp) { if (opp) v.y += V.f ? 2 : -2; return v; } /* the lines of the other field lie half a line apart */
static void field_copy(Cell *c, int x, int y, int back, int avg)
{
    const Mv *v = back ? c->b : c->v; const int opp = back ? c->bopp : c->opp; Mv m = even(v[0]); int q = opp & 1; uint8_t *o = V.cur->d[0] + y * 16 * V.st + x * 16;
    if (!c->four) (V.bil ? soft : sharp)(look(q, back), 0, x * 16, y * 16, lean(m, q), 16, o, V.st, avg);
    else { for (int k = 0; k < 4; k++) { const int p = opp >> k & 1; sharp(look(p, back), 0, x * 16 + (k & 1) * 8, y * 16 + (k >> 1) * 8, lean(v[k], p), 8, o + (k >> 1) * 8 * V.st + (k & 1) * 8, V.st, avg); } q = most(v, opp, &m); }
    m.x = half(m.x); m.y = half(m.y); c->cv = m; c->copp = q; m = c->four ? lean(fast(m), q) : fast(lean(m, q)); colours(look(q, back), x, y, m, avg);
}
static int field_alone(Bits *b, int x, int y, int more) { Cell *c = V.cell + y * V.mw + x; const int q = quant(b, x, y, 1), acp = get(b, 1), cb = more ? blocks6(b) : 0; with(c, q); c->intra = 63; return differences(b, x, y, cb, 63, acp, q); }
static int field_mode(Bits *b) { return V.foursw ? few(b, MODE4[V.mbt], 8) : few(b, MODE1[V.mbt], 6); }
static int field_rest(Bits *b, int x, int y, int more) { Cell *c = V.cell + y * V.mw + x; const int cb = more ? blocks6(b) : 0, q = quant(b, x, y, cb); with(c, q); return differences(b, x, y, cb, 0, 0, q); }
static void field_set(Cell *c, int back, Mv v, int opp) { for (int k = 0; k < 4; k++) (back ? c->b : c->v)[k] = v; if (back) c->bopp = opp ? 15 : 0; else c->opp = opp ? 15 : 0; }
static void field_four(Bits *b, Cell *c, int x, int y, int back) /* four vectors */
{
    const int s = few(b, BP4[V.bp4], 16); c->four = 1; for (int k = 0; k < 4; k++) { Mv d = { 0, 0 }; int f = 0, o; if (s >> (3 - k) & 1) f = step2(b, &d, V.two); d = field_plus(field_guess(b, x, y, k, back, f, &o), d, o); (back ? c->b : c->v)[k] = d; *(back ? &c->bopp : &c->opp) |= o << k; }
}
static int field_p(Bits *b, int x, int y)
{
    Cell *c = V.cell + y * V.mw + x; const int m = field_mode(b); if (m < 2) return field_alone(b, x, y, m);
    if (m > 5) field_four(b, c, x, y, 0); else { Mv d = { 0, 0 }, g; int f = 0, o; if (m & 1) f = step2(b, &d, V.two); g = field_guess(b, x, y, -1, 0, f, &o); field_set(c, 0, field_plus(g, d, o), o); }
    field_copy(c, x, y, 0, 0); return field_rest(b, x, y, m == 4 || m == 5 || m == 7);
}
static Mv between(Mv m, int back) /* a part of the way of the macroblock behind it */
{
    const int s = V.num * part256[V.den - 1] - (back ? 256 : 0); if (V.quarter) { m.x = (m.x * s + 128) >> 8; m.y = (m.y * s + 128) >> 8; } else { m.x = (m.x * s + 255) >> 9; m.y = (m.y * s + 255) >> 9; } return m;
}
static int field_b(Bits *b, int x, int y)
{
    const int i = y * V.mw + x, m = field_mode(b); Cell *c = V.cell + i; int kind = 0, more = 0, o; if (m < 2) return field_alone(b, x, y, m); /* kind: 0 forwards, 1 backwards, 2 both, 3 both as the macroblock behind it */
    if (!(V.rawtype ? (int)get(b, 1) : V.type4[i])) { kind = m > 5 || !get(b, 1) ? 1 : get(b, 1) ? 2 : 3; if (kind == 2) more = get(b, 1); }
    if (kind == 3) { const int j = V.f * V.mw * V.rows + i; field_set(c, 0, between(V.moved[j], 0), V.mopp[j]); field_set(c, 1, between(V.moved[j], 1), V.mopp[j]); }
    else {
        const Mv none = { 0, 0 }; const int one = kind == 1; Mv d = none, e = none, g; int f = 0, h = 0; if (m < 6 && m & 1) f = step2(b, &d, 1); if (more) h = step2(b, &e, 1);
        g = field_guess(b, x, y, -1, !one, h, &o); field_set(c, !one, kind == 2 ? field_plus(g, e, o) : g, o); /* a way it doesn't go is filled with what one would have guessed */
        if (m > 5) field_four(b, c, x, y, one); else { g = field_guess(b, x, y, -1, one, f, &o); field_set(c, one, field_plus(g, d, o), o); }
    }
    if (kind != 1) field_copy(c, x, y, 0, 0); if (kind) field_copy(c, x, y, 1, kind > 1); return field_rest(b, x, y, m == 4 || m == 5 || m == 7);
}

/* one picture in lines. mode of a macroblock: 0 one vector, 1 one for each field, 2 four, 3 two for each field; vectors: left, right of the upper half or field, left, right of the lower */
static int candidate(const Cell *n, int back, int col, int row, int field, Mv *o) /* field: −1 for a vector of whole lines */
{
    const Mv *v = back ? n->b : n->v; if (n->intra) return 0; if (!n->mode) *o = v[0]; else if (n->mode == 2) *o = v[row * 2 + col]; else if (field < 0) { o->x = (v[col].x + v[2 + col].x + 1) >> 1; o->y = (v[col].y + v[2 + col].y + 1) >> 1; } else *o = v[field * 2 + col]; return 1;
}
static Mv lines_guess(int x, int y, int k, int mode, int back)
{
    const int w = V.mw, ri = x < w - 1, col = mode > 1 ? k & 1 : 0, low = k >> 1, field = mode & 1 ? low : -1; const Cell *c = V.cell + y * w + x; const Mv *own = back ? c->b : c->v; Mv a[3] = { { 0, 0 }, { 0, 0 }, { 0, 0 } }, r; int n = 0;
    if (col) a[n++] = own[k - 1]; else if (x) n += candidate(c - 1, back, 1, low, field, a);
    if (mode == 2 && low) { a[n++] = own[0]; a[n++] = own[1]; } else if (y > V.top) { n += candidate(c - w, back, col, 1, field, a + n); if (ri) n += candidate(c - w + 1, back, 0, 1, field, a + n); else if (x) n += candidate(c - w - 1, back, 1, 1, field, a + n); }
    if (n < 2) return a[0];
    if (field < 0) { r.x = mid3(a[0].x, a[1].x, a[2].x); r.y = mid3(a[0].y, a[1].y, a[2].y); return r; }
    { int opp = 0; for (int i = 0; i < n; i++) opp += a[i].y >> 2 & 1; if (n == 3 && (!opp || opp == 3)) { r.x = mid3(a[0].x, a[1].x, a[2].x); r.y = mid3(a[0].y, a[1].y, a[2].y); return r; } opp = opp > n - opp; for (int i = 0; i < n; i++) if ((a[i].y >> 2 & 1) == opp) return a[i]; } return a[0];
}
/* fields: which of them (1 upper, 2 lower), when each has its own vectors */
static void lines_copy(const Cell *c, int x, int y, int back, int avg, int fields)
{
    static const uint8_t R[16] = { 0, 0, 1, 2, 4, 4, 5, 6, 2, 2, 3, 8, 6, 6, 7, 12 }; const Mv *v = back ? c->b : c->v; const Shot *s = back ? V.next : V.past; const int st = V.st, cs = st >> 1; uint8_t *o = V.cur->d[0] + y * 16 * st + x * 16; V.step = 1; V.par = 0;
    if (!c->mode) { Mv m = v[0]; sharp(s, 0, x * 16, y * 16, m, 16, o, st, avg); m.x = half(m.x); m.y = half(m.y); colours(s, x, y, m, avg); return; }
    for (int k = 0; k < 4; k++) { const int col = k & 1, low = k >> 1; Mv m = v[k]; int l; if (c->mode == 2) { sharp(s, 0, x * 16 + col * 8, y * 16 + low * 8, m, 8, o + low * 8 * st + col * 8, st, avg); m.x = half(m.x); m.y = half(m.y); for (int p = 1; p < 3; p++) soft(s, p, x * 8 + col * 4, y * 8 + low * 4, m, 4, V.cur->d[p] + (y * 8 + low * 4) * cs + x * 8 + col * 4, cs, avg); continue; }
        if (!(fields >> low & 1)) continue; V.step = 2; l = y * 16 + low + (m.y >> 2); V.par = l & 1; { const Mv q = { m.x, m.y & 3 }; sharp(s, 0, x * 16 + col * 8, l >> 1, q, 8, o + low * st + col * 8, 2 * st, avg); }
        m.x = half(m.x); m.y = (m.y >> 4) * 8 + R[m.y & 15]; l = y * 8 + low + (m.y >> 2); V.par = l & 1; { const Mv q = { m.x, m.y & 3 }; for (int p = 1; p < 3; p++) soft(s, p, x * 8 + col * 4, l >> 1, q, 4, V.cur->d[p] + (y * 8 + low) * cs + x * 8 + col * 4, 2 * cs, avg); } }
    V.step = 1; V.par = 0;
}
static int lines_alone(Bits *b, int x, int y) { Cell *c = V.cell + y * V.mw + x; int cb = 0, acp, q; c->ftx = get(b, 1); if (get(b, 1)) cb = blocks6(b); acp = get(b, 1); q = quant(b, x, y, 1); with(c, q); c->intra = 63; return differences(b, x, y, cb, 63, acp, q); }
static int lines_rest(Bits *b, int x, int y, int cb) { Cell *c = V.cell + y * V.mw + x; const int q = quant(b, x, y, cb); with(c, q); return differences(b, x, y, cb, 0, 0, q); }
static Mv lines_vector(Bits *b, int x, int y, int k, int mode, int back, int there) { Mv d = { 0, 0 }; if (there) step2(b, &d, 0); return plus(lines_guess(x, y, k, mode, back), d); }
static int lines_p(Bits *b, int x, int y)
{
    const int i = y * V.mw + x, skip = V.rawskip ? (int)get(b, 1) : V.skip[i]; Cell *c = V.cell + i; int m = 32, cb = 0, s; if (!skip) { m = V.foursw ? few(b, FMODE4[V.mbt], 15) : few(b, FMODE1[V.mbt], 9); if ((m & 7) == 4) return lines_alone(b, x, y); }
    c->mode = m & 7; if (m < 32) { cb = blocks6(b); c->ftx = m >> 4; } else c->ftx = m & 1;
    if (!c->mode) { const Mv v = lines_vector(b, x, y, 0, 0, 0, m >> 3 & 1); for (int k = 0; k < 4; k++) c->v[k] = v; }
    else if (c->mode == 1) { s = few(b, BP2[V.bp2], 4); for (int k = 0; k < 4; k += 2) c->v[k] = c->v[k + 1] = lines_vector(b, x, y, k, 1, 0, s >> (k ? 0 : 1) & 1); }
    else { s = few(b, BP4[V.bp4], 16); for (int k = 0; k < 4; k++) c->v[k] = lines_vector(b, x, y, k, c->mode, 0, s >> (3 - k) & 1); }
    lines_copy(c, x, y, 0, 0, 3); if (skip) return b->left < 0 ? -1 : 0; return lines_rest(b, x, y, cb);
}
static int lines_b(Bits *b, int x, int y)
{
    const int i = y * V.mw + x, skip = V.rawskip ? (int)get(b, 1) : V.skip[i], late = V.num * 2 >= V.den; Cell *c = V.cell + i; int m = 32, cb = 0, kind = 3, turn = 0, s = 0; if (!skip) { m = few(b, FMODE1[V.mbt], 9); if ((m & 7) == 4) return lines_alone(b, x, y); }
    c->mode = m & 7; c->ftx = m < 32 ? m >> 4 : m & 1; if (!(V.rawtype ? (int)get(b, 1) : V.type4[i])) { kind = get(b, 1) ? get(b, 1) ? 2 : !late : late; if (c->mode && kind < 2) turn = get(b, 1); } /* turn: the lower field goes the other way */
    if (m < 32) cb = blocks6(b); if (kind == 3) { for (int k = 0; k < 4; k++) { const Mv t = V.moved[(c->mode && k > 1 ? V.mw * V.rows : 0) + i]; c->v[k] = between(t, 0); c->b[k] = between(t, 1); } }
    else {
        if (skip) s = 0; else if (!c->mode) s = kind == 2 ? few(b, BP2[V.bp2], 4) : m >> 3 & 1; else s = kind == 2 ? few(b, BP4[V.bp4], 16) : few(b, BP2[V.bp2], 4);
        if (kind == 2) { const int n = c->mode ? 4 : 2; int j = n; for (int k = 0; k < n; k += 2) for (int back = 0; back < 2; back++) { Mv *v = back ? c->b : c->v; const Mv g = lines_vector(b, x, y, k, c->mode, back, s >> --j & 1); v[k] = v[k + 1] = g; if (!c->mode) v[2] = v[3] = g; } }
        else {
            Mv *v = kind ? c->b : c->v, *u = kind ? c->v : c->b;
            if (!c->mode) { v[0] = lines_vector(b, x, y, 0, 0, kind, s); u[0] = lines_guess(x, y, 0, 1, !kind); for (int k = 1; k < 4; k++) { v[k] = v[0]; u[k] = u[0]; } }
            else { const Mv t = lines_vector(b, x, y, 0, 1, kind, s >> 1), l = lines_vector(b, x, y, 2, 1, turn ? !kind : kind, s & 1), t2 = turn ? l : lines_guess(x, y, 0, 1, !kind), l2 = turn ? l : lines_guess(x, y, 2, 1, !kind); v[0] = v[1] = t; v[2] = v[3] = turn ? t : l; u[0] = u[1] = t2; u[2] = u[3] = l2; }
        }
    }
    if (kind > 1) { lines_copy(c, x, y, 0, 0, 3); lines_copy(c, x, y, 1, 1, 3); } else if (turn) { lines_copy(c, x, y, kind, 0, 1); lines_copy(c, x, y, !kind, 0, 2); } else lines_copy(c, x, y, kind, 0, 3);
    if (skip) return b->left < 0 ? -1 : 0; return lines_rest(b, x, y, cb);
}
