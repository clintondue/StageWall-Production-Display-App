// JPEG 2000 pictures (.jp2, .j2k), for StageWall: written after the standard (ISO/IEC 15444-1). Copyright (C) 2026 Clinton Due.
//   jpeg2000(bytes) → {w, h, d}: RGBA, 8 bits
// shortcut: no packed packet headers (PPM, PPT), no change of order in the middle (POC), no regions of interest: such a file is refused
const bad = (t) => { throw new Error(t); };
const QE = [0x5601, 1, 1, 1, 0x3401, 2, 6, 0, 0x1801, 3, 9, 0, 0x0AC1, 4, 12, 0, 0x0521, 5, 29, 0, 0x0221, 38, 33, 0, 0x5601, 7, 6, 1, 0x5401, 8, 14, 0, 0x4801, 9, 14, 0, 0x3801, 10, 14, 0, 0x3001, 11, 17, 0, 0x2401, 12, 18, 0, 0x1C01, 13, 20, 0, 0x1601, 29, 21, 0, 0x5601, 15, 14, 1, 0x5401, 16, 14, 0, 0x5101, 17, 15, 0, 0x4801, 18, 16, 0, 0x3801, 19, 17, 0, 0x3401, 20, 18, 0, 0x3001, 21, 19, 0, 0x2801, 22, 19, 0, 0x2401, 23, 20, 0, 0x2201, 24, 21, 0, 0x1C01, 25, 22, 0, 0x1801, 26, 23, 0, 0x1601, 27, 24, 0, 0x1401, 28, 25, 0, 0x1201, 29, 26, 0, 0x1101, 30, 27, 0, 0x0AC1, 31, 28, 0, 0x09C1, 32, 29, 0, 0x08A1, 33, 30, 0, 0x0521, 34, 31, 0, 0x0441, 35, 32, 0, 0x02A1, 36, 33, 0, 0x0221, 37, 34, 0, 0x0141, 38, 35, 0, 0x0111, 39, 36, 0, 0x0085, 40, 37, 0, 0x0049, 41, 38, 0, 0x0025, 42, 39, 0, 0x0015, 43, 40, 0, 0x0009, 44, 41, 0, 0x0005, 45, 42, 0, 0x0001, 45, 43, 0, 0x5601, 46, 46, 0];
const up = (a, b) => Math.ceil(a / b), up2 = (a, n) => Math.ceil(a / 2 ** n), down2 = (a, n) => Math.floor(a / 2 ** n);

// the arithmetic decoder
export class MQ {
  constructor() { this.I = new Uint8Array(19); this.M = new Uint8Array(19); this.reset(); }
  reset() { this.I.fill(0); this.M.fill(0); this.I[0] = 4; this.I[17] = 3; this.I[18] = 46; }
  start(b, p, e) { this.b = b; this.p = p; this.e = e; this.c = (p < e ? b[p] : 255) << 16; this.ct = 0; this.more(); this.c <<= 7; this.ct -= 7; this.a = 0x8000; }
  more() { const { b, p, e } = this, now = p < e ? b[p] : 255, next = p + 1 < e ? b[p + 1] : 255; if (now === 255) { if (next > 0x8f) { this.c += 0xff00; this.ct = 8; } else { this.p++; this.c += next << 9; this.ct = 7; } } else { this.p++; this.c += next << 8; this.ct = 8; } }
  bit(x) {
    const I = this.I, i = I[x] << 2, q = QE[i]; let d = this.M[x]; this.a -= q;
    if ((this.c >>> 16) < q) { if (this.a < q) I[x] = QE[i + 1]; else { d ^= 1; if (QE[i + 3]) this.M[x] ^= 1; I[x] = QE[i + 2]; } this.a = q; }
    else { this.c -= q << 16; if (this.a & 0x8000) return d; if (this.a < q) { d ^= 1; if (QE[i + 3]) this.M[x] ^= 1; I[x] = QE[i + 2]; } else I[x] = QE[i + 1]; }
    do { if (!this.ct) this.more(); this.a <<= 1; this.c <<= 1; this.ct--; } while (!(this.a & 0x8000)); return d;
  }
}
class Raw { start(b, p, e) { this.b = b; this.p = p; this.e = e; this.n = 0; this.v = 0; } bit() { if (!this.n) { const was = this.v; this.v = this.p < this.e ? this.b[this.p++] : 255; this.n = was === 255 ? 7 : 8; } return this.v >> --this.n & 1; } }

// a block of numbers, plane after plane from the highest, three passes for each
const mq = new MQ(), raw = new Raw();
function block(B, w, h, orient, style, out, ow, ox, half) {
  const W = w + 2, F = new Uint8Array(W * (h + 2)), S = new Uint8Array(W * (h + 2)), M = new Int32Array(w * h), L = new Uint8Array(w * h), causal = style & 8; // F: 1 it counts already, 2 seen in this plane, 4 refined before. S: negative. L: how far it was read
  let bp = B.planes - 1, kind = 2; mq.reset(); if (bp < 0 || bp > 30) return;
  const zc = (i, below) => { const H = (F[i - 1] & 1) + (F[i + 1] & 1), V = (F[i - W] & 1) + (below ? F[i + W] & 1 : 0), D = (F[i - W - 1] & 1) + (F[i - W + 1] & 1) + (below ? (F[i + W - 1] & 1) + (F[i + W + 1] & 1) : 0); if (orient === 3) { const s = H + V; return D > 2 ? 8 : D === 2 ? (s ? 7 : 6) : D === 1 ? (s > 1 ? 5 : s ? 4 : 3) : s > 1 ? 2 : s; } const a = orient === 1 ? V : H, b = orient === 1 ? H : V; return a === 2 ? 8 : a === 1 ? (b ? 7 : D ? 6 : 5) : b === 2 ? 4 : b ? 3 : D > 1 ? 2 : D; };
  const part = (i, d) => (F[i + d] & 1 ? (S[i + d] ? -1 : 1) : 0);
  const sign = (i, below, plain) => { if (plain) return raw.bit(); let H = part(i, -1) + part(i, 1), V = part(i, -W) + (below ? part(i, W) : 0); H = Math.sign(H); V = Math.sign(V); let x = 0; if (H < 0 || !H && V < 0) { H = -H; V = -V; x = 1; } return mq.bit(H ? 12 + V : 9 + V) ^ x; };
  for (const P of B.parts) {
    if (P.passes <= 0) continue; const plain = P.raw; (plain ? raw : mq).start(P.b, 0, P.b.length);
    for (let k = 0; k < P.passes; k++) {
      const one = 2 ** bp;
      for (let y0 = 0; y0 < h; y0 += 4) for (let x = 0; x < w; x++) { let y = y0; const y1 = Math.min(h, y0 + 4);
        if (kind === 2 && y1 - y0 === 4) { let i = (y0 + 1) * W + x + 1, any = 0; for (let r = 0; r < 4; r++, i += W) any |= F[i] || zc(i, !(causal && r === 3)); if (!any) { if (!mq.bit(17)) continue; y = y0 + (mq.bit(18) << 1); y += mq.bit(18); const j = (y + 1) * W + x + 1; S[j] = sign(j, !(causal && y === y0 + 3)); F[j] |= 1; M[y * w + x] = one; L[y * w + x] = bp; y++; } }
        for (; y < y1; y++) { const i = (y + 1) * W + x + 1, below = !(causal && y === y0 + 3), f = F[i], m = y * w + x;
          if (kind === 0) { if (f & 1) continue; const c = zc(i, below); if (!c) continue; F[i] |= 2; if (plain ? raw.bit() : mq.bit(c)) { S[i] = sign(i, below, plain); F[i] |= 1; M[m] = one; } L[m] = bp; }
          else if (kind === 1) { if (!(f & 1) || f & 2) continue; const c = f & 4 ? 16 : zc(i, below) ? 15 : 14; if (plain ? raw.bit() : mq.bit(c)) M[m] += one; F[i] |= 4; L[m] = bp; }
          else { if (f & 3) continue; if (mq.bit(zc(i, below))) { S[i] = sign(i, below); F[i] |= 1; M[m] = one; } L[m] = bp; } } }
      if (kind === 2) { if (style & 32) { mq.bit(18); mq.bit(18); mq.bit(18); mq.bit(18); } for (let i = 0; i < F.length; i++) F[i] &= 5; bp--; kind = 0; } else kind++;
      if (style & 2) mq.reset(); if (bp < 0) { finish(); return; }
    }
  }
  finish();
  function finish() { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = y * w + x; let v = M[m]; if (!v) continue; if (half || L[m]) v += 2 ** L[m] / 2; out[ox + y * ow + x] = S[(y + 1) * W + x + 1] ? -v : v; } }
}

// a tree of small numbers: each says at least how large those below it are
class Tree {
  constructor(w, h) { this.L = []; for (;;) { this.L.push({ w, h, v: new Int32Array(w * h), done: new Uint8Array(w * h) }); if (w <= 1 && h <= 1) break; w = w + 1 >> 1; h = h + 1 >> 1; } }
  // read until the number at x, y is known, or known to be at least `most`
  read(x, y, most, bit) { let low = 0; for (let l = this.L.length - 1; l >= 0; l--) { const T = this.L[l], i = (y >> l) * T.w + (x >> l); if (T.v[i] < low) T.v[i] = low; while (!T.done[i] && T.v[i] < most) if (bit()) T.done[i] = 1; else T.v[i]++; low = T.v[i]; } const T = this.L[0], i = y * T.w + x; return T.done[i] ? T.v[i] : Infinity; }
}

export function jpeg2000(b, plain, inks, most1 = Infinity) { // inks: four colours of print, as they are; most1: more points than this → half as large, or a quarter …
  // plain: its numbers, without its own list of colours ('video': brightness and colour as they are)
  const V = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = (p) => V.getUint16(p), u32 = (p) => V.getUint32(p); let p = 0, cs = 0, pal = null, cmap = null, cdef = null;
  if (u32(0) === 12 || u32(4) === 0x6a502020) { let at = -1; const walk = (q, e) => { while (q + 8 <= e) { let n = u32(q); const t = u32(q + 4); let h = 8; if (n === 1) { n = u32(q + 8) * 2 ** 32 + u32(q + 12); h = 16; } if (n === 0) n = e - q; if (n < h || q + n > e) n = e - q; const o = q + h;
    if (t === 0x6a703263 && at < 0) at = o; else if (t === 0x6a703268) walk(o, q + n); else if (t === 0x636f6c72 && b[o] === 1 && !cs) cs = u32(o + 3); else if (t === 0x70636c72) { const c = u16(o), k = b[o + 2], B = [...b.subarray(o + 3, o + 3 + k)]; let r = o + 3 + k; pal = { k, B, T: [] }; for (let i = 0; i < c; i++) for (let j = 0; j < k; j++) { const two = (B[j] & 127) > 7; pal.T.push(two ? u16(r) : b[r]); r += two ? 2 : 1; } } else if (t === 0x636d6170) { cmap = []; for (let r = o; r + 4 <= q + n; r += 4) cmap.push([u16(r), b[r + 2], b[r + 3]]); } else if (t === 0x63646566) { cdef = []; for (let i = 0, r = o + 2; i < u16(o); i++, r += 6) cdef.push([u16(r), u16(r + 2), u16(r + 4)]); }
    q += n; } }; walk(0, b.length); if (at < 0) bad('it has no picture in it'); p = at; }
  if (u16(p) !== 0xff4f) bad('not such a file'); p += 2;
  const Q = {}, main = { cod: null, coc: [], qcd: null, qcc: [] }, tiles = new Map();
  const spc = (q, o, scod) => { const C = { levels: b[q], cw: (b[q + 1] & 15) + 2, ch: (b[q + 2] & 15) + 2, style: b[q + 3], whole: b[q + 4] === 1, ...o, prec: [] }; for (let r = 0; r <= C.levels; r++) C.prec.push(scod & 1 ? [b[q + 5 + r] & 15, b[q + 5 + r] >> 4] : [15, 15]); if (C.levels > 32) bad('damaged'); return C; };
  const quant = (q, e) => { const s = b[q], T = { kind: s & 31, guard: s >> 5, v: [] }; for (q++; q < e; q += T.kind ? 2 : 1) T.v.push(T.kind ? [u16(q) >> 11, u16(q) & 2047] : [b[q] >> 3, 0]); return T; };
  const marker = (m, q, e, H) => { const two = Q.C > 256; if (m === 0xff52) { const c = b[q]; H.cod = spc(q + 5, { order: b[q + 1], layers: u16(q + 2), mct: b[q + 4], sop: c & 2, eph: c & 4 }, c); } else if (m === 0xff53) { const c = two ? u16(q) : b[q], r = q + (two ? 2 : 1); H.coc[c] = spc(r + 1, {}, b[r]); } else if (m === 0xff5c) H.qcd = quant(q, e); else if (m === 0xff5d) { const c = two ? u16(q) : b[q]; H.qcc[c] = quant(q + (two ? 2 : 1), e); } else if (m === 0xff5f || m === 0xff60 || m === 0xff61 || m === 0xff5e) bad('an unusual kind of JPEG 2000'); };
  while (p + 4 <= b.length) {
    const m = u16(p); if (m === 0xffd9) break; const n = u16(p + 2), q = p + 4, e = p + 2 + n;
    if (m === 0xff51) { Object.assign(Q, { X: u32(q + 2), Y: u32(q + 6), XO: u32(q + 10), YO: u32(q + 14), TX: u32(q + 18), TY: u32(q + 22), TXO: u32(q + 26), TYO: u32(q + 30), C: u16(q + 34), c: [] }); for (let i = 0; i < Q.C; i++) { const o = q + 36 + i * 3; Q.c.push({ bits: (b[o] & 127) + 1, neg: b[o] >> 7, dx: b[o + 1], dy: b[o + 2] }); } if (!Q.C || Q.C > 64 || Q.c.some((c) => !c.dx || !c.dy || c.bits > 31) || !Q.TX || !Q.TY || Q.X <= Q.XO || Q.Y <= Q.YO) bad('damaged'); if (Q.X - Q.XO > 32768 || Q.Y - Q.YO > 32768) bad('it is too large'); }
    else if (m === 0xff90) { if (!Q.C) bad('damaged'); const t = u16(q), len = u32(q + 2) || b.length - p; let r = e; if (!tiles.has(t)) tiles.set(t, { cod: null, coc: [], qcd: null, qcc: [], data: [] }); const T = tiles.get(t); while (u16(r) !== 0xff93) { const k = u16(r + 2); marker(u16(r), r + 4, r + 2 + k, T); r += 2 + k; } T.data.push(b.subarray(r + 2, Math.min(b.length, p + len))); p += len; continue; }
    else marker(m, q, e, main); p = e;
  }
  if (!Q.C || !main.cod || !main.qcd) bad('damaged');
  // how many of the sizes that lie in the file, each twice the last, are left out
  let drop = 0; { const least = Math.min(...[main, ...tiles.values()].flatMap((H) => [H.cod, ...H.coc]).filter(Boolean).map((s) => s.levels)); while (drop < least && (Q.X - Q.XO) * (Q.Y - Q.YO) / 4 ** drop > most1) drop++; }
  const XO = up2(Q.XO, drop), YO = up2(Q.YO, drop), w = up2(Q.X, drop) - XO, h = up2(Q.Y, drop) - YO, nx = up(Q.X - Q.TXO, Q.TX), out = Q.c.map((c) => { const x0 = up2(up(Q.XO, c.dx), drop), y0 = up2(up(Q.YO, c.dy), drop), W = up2(up(Q.X, c.dx), drop) - x0, H = up2(up(Q.Y, c.dy), drop) - y0; return { x0, y0, w: W, h: H, d: new Float32Array(W * H) }; });
  for (const [t, T] of tiles) tile(t, T);
  function tile(t, T) {
    const cod = T.cod || main.cod, tx = t % nx, ty = Math.floor(t / nx), x0 = Math.max(Q.TXO + tx * Q.TX, Q.XO), y0 = Math.max(Q.TYO + ty * Q.TY, Q.YO), x1 = Math.min(Q.TXO + (tx + 1) * Q.TX, Q.X), y1 = Math.min(Q.TYO + (ty + 1) * Q.TY, Q.Y); if (x1 <= x0 || y1 <= y0) return; let D; { let n = 0; for (const d of T.data) n += d.length; D = new Uint8Array(n); n = 0; for (const d of T.data) { D.set(d, n); n += d.length; } }
    // how the numbers of each colour are laid out: sizes (r), kinds of waves, places (precincts), blocks
    const C = Q.c.map((c, ci) => { const S = T.coc[ci] || T.cod || main.coc[ci] || main.cod, G = T.qcc[ci] || T.qcd || main.qcc[ci] || main.qcd, X0 = up(x0, c.dx), Y0 = up(y0, c.dy), X1 = up(x1, c.dx), Y1 = up(y1, c.dy), R = [], N = S.levels;
      for (let r = 0; r <= N; r++) { const k = N - r, rx0 = up2(X0, k), ry0 = up2(Y0, k), rx1 = up2(X1, k), ry1 = up2(Y1, k), [px, py] = S.prec[r], fx = down2(rx0, px), fy = down2(ry0, py), pw = rx1 > rx0 ? up2(rx1, px) - fx : 0, ph = ry1 > ry0 ? up2(ry1, py) - fy : 0, bands = [];
        for (const o of r ? [1, 2, 3] : [0]) { const kb = r ? k + 1 : k, hx = o & 1 ? 2 ** (kb - 1) : 0, hy = o & 2 ? 2 ** (kb - 1) : 0, bx0 = Math.ceil((X0 - hx) / 2 ** kb), by0 = Math.ceil((Y0 - hy) / 2 ** kb), bx1 = Math.ceil((X1 - hx) / 2 ** kb), by1 = Math.ceil((Y1 - hy) / 2 ** kb), bi = r ? 3 * r - 3 + o : 0, [ex, mu] = G.kind === 1 ? [G.v[0][0] - (r ? r - 1 : 0), G.v[0][1]] : G.v[bi] || bad('damaged'), gain = o === 3 ? 2 : o ? 1 : 0, planes = G.guard + ex - 1, stepz = S.whole ? 1 : 2 ** (c.bits + gain - ex) * (1 + mu / 2048), bw = Math.max(0, bx1 - bx0), bh = Math.max(0, by1 - by0), band = { o, x0: bx0, y0: by0, w: bw, h: bh, step: stepz, planes, d: r > N - drop ? null : new Float32Array(bw * bh), P: [] }, qx = r ? px - 1 : px, qy = r ? py - 1 : py, cw = Math.min(S.cw, qx), ch = Math.min(S.ch, qy);
          for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) { const a0 = Math.max(bx0, (fx + i) * 2 ** qx), a1 = Math.min(bx1, (fx + i + 1) * 2 ** qx), c0 = Math.max(by0, (fy + j) * 2 ** qy), c1 = Math.min(by1, (fy + j + 1) * 2 ** qy); if (a1 <= a0 || c1 <= c0) { band.P.push(null); continue; } const gx = down2(a0, cw), gy = down2(c0, ch), nw = up2(a1, cw) - gx, nh = up2(c1, ch) - gy, K = []; for (let v = 0; v < nh; v++) for (let u = 0; u < nw; u++) { const l = Math.max(a0, (gx + u) * 2 ** cw), q0 = Math.max(c0, (gy + v) * 2 ** ch); K.push({ x: l, y: q0, w: Math.min(a1, (gx + u + 1) * 2 ** cw) - l, h: Math.min(c1, (gy + v + 1) * 2 ** ch) - q0, u, v, in: false, planes: 0, lb: 3, passes: 0, parts: [] }); } band.P.push({ nw, nh, K, first: new Tree(nw, nh), empty: new Tree(nw, nh) }); }
          bands.push(band); }
        R.push({ x0: rx0, y0: ry0, x1: rx1, y1: ry1, px, py, pw, ph, fx, fy, bands, layer: new Int32Array(pw * ph) }); }
      return { S, R, c, X0, Y0, X1, Y1 }; });
    let q = 0, over = false; const packet = (ci, r, i, l) => {
      const K = C[ci], R = K.R[r]; if (!R || i >= R.layer.length || over) return; if (q >= D.length) { over = true; return; } if (D[q] === 0xff && D[q + 1] === 0x91) q += 6; let n = 0, v = 0; const bit = () => { if (!n) { const was = v; v = q < D.length ? D[q++] : 255; n = was === 255 ? 7 : 8; } return v >> --n & 1; }, bits = (k) => { let x = 0; while (k-- > 0) x = x << 1 | bit(); return x; }, todo = [];
      if (bit()) for (const B of R.bands) { const P = B.P[i]; if (!P) continue; for (const c of P.K) {
        let yes; if (c.in) yes = bit(); else yes = P.first.read(c.u, c.v, l + 1, bit) <= l; if (!yes) continue; if (!c.in) { c.in = true; let z = 1; while (P.empty.read(c.u, c.v, z, bit) >= z && z < 80) z++; if (z >= 80) { over = true; return; } c.planes = B.planes - (z - 1); }
        let np = 1; if (bit()) { np = 2; if (bit()) { np = 3 + bits(2); if (np === 6) { np = 6 + bits(5); if (np === 37) np = 37 + bits(7); } } } while (bit()) c.lb++;
        const st = K.S.style; while (np > 0) { let room = Infinity, plain = false; if (st & 4) { room = 1; plain = st & 1 && c.passes >= 10 && (c.passes - 10) % 3 < 2; } else if (st & 1) { if (c.passes < 10) room = 10 - c.passes; else { const k = (c.passes - 10) % 3; plain = k < 2; room = plain ? 2 - k : 1; } } const m = Math.min(np, room), len = bits(c.lb + (31 - Math.clz32(m))); const last = c.parts[c.parts.length - 1]; let s; if (last && last.open) s = last; else { s = { passes: 0, raw: !!plain, L: [], open: true }; c.parts.push(s); } s.passes += m; if (st & 4) s.open = false; else if (st & 1) { const e = c.passes + m; s.open = e < 10 || ((e - 10) % 3 === 1); } todo.push([s, len]); c.passes += m; np -= m; } } }
      if (v === 255) q++; if (D[q] === 0xff && D[q + 1] === 0x92) q += 2;
      for (const [s, len] of todo) { s.L.push(D.subarray(q, q + len)); q += len; } R.layer[i]++;
    };
    const most = Math.max(...C.map((k) => k.S.levels)), Lr = cod.layers, all = (ci, r, f) => { const R = C[ci].R[r]; if (R) for (let i = 0; i < R.pw * R.ph; i++) f(i); };
    // the orders by place: which precinct of a size begins at x, y
    const at = (ci, r, x, y) => { const K = C[ci], R = K.R[r]; if (!R || !R.pw || !R.ph) return -1; const k = K.S.levels - r, sx = K.c.dx * 2 ** (R.px + k), sy = K.c.dy * 2 ** (R.py + k); if (!(y % sy === 0 || y === y0 && R.y0 * 2 ** k % 2 ** (R.py + k))) return -1; if (!(x % sx === 0 || x === x0 && R.x0 * 2 ** k % 2 ** (R.px + k))) return -1; return (down2(up(y, K.c.dy * 2 ** k), R.py) - R.fy) * R.pw + down2(up(x, K.c.dx * 2 ** k), R.px) - R.fx; };
    const steps = (L) => { let X = Infinity, Y = Infinity; for (const [ci, r] of L) { const K = C[ci], R = K.R[r]; if (!R) continue; const k = K.S.levels - r; X = Math.min(X, K.c.dx * 2 ** (R.px + k)); Y = Math.min(Y, K.c.dy * 2 ** (R.py + k)); } return [X, Y]; }, places = (L, f) => { const [sx, sy] = steps(L); for (let y = y0; y < y1; y = (Math.floor(y / sy) + 1) * sy) for (let x = x0; x < x1; x = (Math.floor(x / sx) + 1) * sx) f(x, y); };
    const cs_ = Q.c.map((_, i) => i), rs = Array.from({ length: most + 1 }, (_, i) => i), layers = (ci, r, i) => { if (i >= 0) for (let l = 0; l < Lr; l++) packet(ci, r, i, l); };
    if (cod.order === 0) for (let l = 0; l < Lr; l++) for (const r of rs) for (const c of cs_) all(c, r, (i) => packet(c, r, i, l));
    else if (cod.order === 1) for (const r of rs) for (let l = 0; l < Lr; l++) for (const c of cs_) all(c, r, (i) => packet(c, r, i, l));
    else if (cod.order === 2) for (const r of rs) places(cs_.map((c) => [c, r]), (x, y) => { for (const c of cs_) layers(c, r, at(c, r, x, y)); });
    else if (cod.order === 3) places(cs_.flatMap((c) => rs.map((r) => [c, r])), (x, y) => { for (const c of cs_) for (const r of rs) layers(c, r, at(c, r, x, y)); });
    else if (cod.order === 4) for (const c of cs_) places(rs.map((r) => [c, r]), (x, y) => { for (const r of rs) layers(c, r, at(c, r, x, y)); }); else bad('damaged');
    // numbers → waves → points
    const planes = C.map((K) => { const S = K.S; let a = null; for (let r = 0; r <= S.levels - drop; r++) { const R = K.R[r]; for (const B of R.bands) for (const P of B.P) if (P) for (const c of P.K) { for (const s of c.parts) { let n = 0; for (const l of s.L) n += l.length; s.b = new Uint8Array(n); n = 0; for (const l of s.L) { s.b.set(l, n); n += l.length; } } if (c.parts.length) block(c, c.w, c.h, B.o, S.style, B.d, B.w, (c.y - B.y0) * B.w + c.x - B.x0, !S.whole); }
        for (const B of R.bands) if (B.step !== 1) for (let i = 0; i < B.d.length; i++) B.d[i] *= B.step; a = r ? join(a, R, S.whole) : R.bands[0].d; } return a; });
    if (cod.mct && Q.C > 2) { const [A, B, G] = planes; if (B.length === A.length && G.length === A.length) for (let i = 0; i < A.length; i++) { const y = A[i], u = B[i], v = G[i]; if (cod.whole) { const g = y - Math.floor((u + v) / 4); A[i] = v + g; B[i] = g; G[i] = u + g; } else { A[i] = y + 1.402 * v; B[i] = y - .344136 * u - .714136 * v; G[i] = y + 1.772 * u; } } }
    C.forEach((K, i) => { const O = out[i], X0 = up2(K.X0, drop), Y0 = up2(K.Y0, drop), tw = up2(K.X1, drop) - X0, a = planes[i]; for (let y = Y0; y < up2(K.Y1, drop); y++) O.d.set(a.subarray((y - Y0) * tw, (y - Y0 + 1) * tw), (y - O.y0) * O.w + X0 - O.x0); });
  }
  // numbers of the colours → RGBA
  let ch = out.map((o, i) => ({ o, bits: Q.c[i].bits, neg: Q.c[i].neg, dx: Q.c[i].dx, dy: Q.c[i].dy })); const take = (c, x, y) => { const o = c.o, a = Math.max(0, Math.min(o.w - 1, Math.floor((x + XO) / c.dx) - o.x0)), e = Math.max(0, Math.min(o.h - 1, Math.floor((y + YO) / c.dy) - o.y0)); return o.d[e * o.w + a] + (c.neg ? 0 : 2 ** (c.bits - 1)); };
  const get = pal && cmap && !plain ? cmap.map(([c, m, k]) => { const most = 2 ** ((pal.B[k] & 127) + 1) - 1, n = pal.T.length / pal.k; return m ? (x, y) => pal.T[Math.max(0, Math.min(n - 1, Math.round(take(ch[c], x, y)))) * pal.k + k] * 255 / most : (x, y) => take(ch[c], x, y) * 255 / (2 ** ch[c].bits - 1); }) : ch.map((c) => { const k = 255 / (2 ** c.bits - 1), add = c.neg ? 2 ** (c.bits - 1) : 0; return (x, y) => (take(c, x, y) + add) * k; });
  let order = get.map((_, i) => i), al = -1; if (cdef) { for (const [n, ty, as] of cdef) if (ty === 1 && n < get.length) al = n; else if (ty === 0 && as && as <= 3) order[as - 1] = n; } else if (get.length === 4 || get.length === 2) al = get.length - 1; const grey = get.length < 3, d = new Uint8ClampedArray(w * h * 4), yuv = cs === 18 && plain !== 'video';
  if (inks && get.length > 3) { for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) d[o++] = get[k](x, y); return { w, h, d, inks: true }; }
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) { let r = get[order[0]](x, y), g = grey ? r : get[order[1]](x, y), e = grey ? r : get[order[2]](x, y); if (yuv && !grey) { const u = g - 128, v = e - 128; e = r + 1.772 * u; g = r - .344136 * u - .714136 * v; r += 1.402 * v; } d[o] = r; d[o + 1] = g; d[o + 2] = e; d[o + 3] = al >= 0 ? get[al](x, y) : 255; }
  return { w, h, d, most: 2 ** Q.c[0].bits - 1 };
}
// one size and its three kinds of details → the next larger size
function join(a, R, whole) {
  const w = R.x1 - R.x0, h = R.y1 - R.y0, o = new Float32Array(w * h), sx = R.x0 & 1, sy = R.y0 & 1, lw = up2(R.x1, 1) - up2(R.x0, 1), put = (s, n, m, dx, dy) => { for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) o[(y * 2 + dy) * w + x * 2 + dx] = s[y * n + x]; }, [HL, LH, HH] = R.bands;
  if (!w || !h) return o; put(a, lw, up2(R.y1, 1) - up2(R.y0, 1), sx, sy); put(HL.d, HL.w, HL.h, 1 - sx, sy); put(LH.d, LH.w, LH.h, sx, 1 - sy); put(HH.d, HH.w, HH.h, 1 - sx, 1 - sy);
  const X = new Float32Array(Math.max(w, h) + 12); for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) X[x + 6] = o[y * w + x]; line(X, w, sx, whole); for (let x = 0; x < w; x++) o[y * w + x] = X[x + 6]; }
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) X[y + 6] = o[y * w + x]; line(X, h, sy, whole); for (let y = 0; y < h; y++) o[y * w + x] = X[y + 6]; } return o;
}
function line(X, n, odd, whole) { // X[6…]: the points, X[6] stands on an odd place when odd
  if (n === 1) { if (odd) X[6] /= 2; return; } const p = 2 * (n - 1); for (let i = 1; i <= 5; i++) { let a = i % p; if (a >= n) a = p - a; X[6 - i] = X[6 + a]; let c = (n - 1 + i) % p; if (c >= n) c = p - c; X[5 + n + i] = X[6 + c]; }
  // even places hold the lower half, odd ones the details
  const go = (a, f) => { for (let i = a + ((a + odd) & 1); i < n - a; i += 2) f(i + 6); }, go1 = (a, f) => { for (let i = a + ((a + odd + 1) & 1); i < n - a; i += 2) f(i + 6); }, lift = (k) => (i) => { X[i] -= k * (X[i - 1] + X[i + 1]); };
  if (whole) { go(-1, (i) => { X[i] -= Math.floor((X[i - 1] + X[i + 1] + 2) / 4); }); go1(0, (i) => { X[i] += Math.floor((X[i - 1] + X[i + 1]) / 2); }); return; }
  go(-4, (i) => { X[i] *= AK; }); go1(-4, (i) => { X[i] /= AK; }); go(-3, lift(A4)); go1(-2, lift(A3)); go(-1, lift(A2)); go1(0, lift(A1));
}
const A1 = -1.586134342059924, A2 = -.052980118572961, A3 = .882911075530934, A4 = .443506852043971, AK = 1.230174104914001;
