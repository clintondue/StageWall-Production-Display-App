// WavPack (.wv), True Audio (.tta) and the packets of .ogg and .ogv files, for StageWall's own converter. Copyright (C) 2027 Clinton Due.
// shortcut: no lossy WavPack (hybrid) and no DSD in it: refused, until someone has one
const no = (why) => { throw new Error(why); }, imul = Math.imul;
// bits, the lowest first
class Low { constructor(b, p = 0, e = b.length) { this.b = b; this.p = p * 8; this.e = e * 8; }
  one() { const p = this.p++; if (p >= this.e + 64) no('damaged'); return p < this.e ? this.b[p >> 3] >> (p & 7) & 1 : 0; }
  get(n) { let v = 0, k = 0; while (k < n) { const o = this.p & 7, m = Math.min(8 - o, n - k), q = this.p < this.e ? this.b[this.p >> 3] >> o & (1 << m) - 1 : 0; v += q * 2 ** k; k += m; this.p += m; } if (this.p > this.e + 64) no('damaged'); return v; }
  ones(most) { let n = 0; while (n < most && this.one()) n++; return n; } }

/* True Audio */
const ttaHead = (h) => ({ kind: h.readUInt16LE(4), channels: h.readUInt16LE(6), bits: h.readUInt16LE(8), rate: h.readUInt32LE(10), n: h.readUInt32LE(14) });
// → packet(bytes of one frame, numbers in it) → [the numbers of every channel]
function tta({ channels: C, bits }) {
  const by = bits + 7 >> 3, sh = [10, 9, 10, 12][by - 1], pk = by === 1 ? 4 : 5; if (!sh) no('an unusual kind of sound');
  return { packet(b, n) {
    const B = new Low(b), O = Array.from({ length: C }, () => new Int32Array(n)), S = O.map(() => ({ k0: 10, k1: 10, s0: 1 << 14, s1: 1 << 14, p: 0, e: 0, q: new Int32Array(8), x: new Int32Array(8), l: new Int32Array(8) })), p16 = (k) => 2 ** (k + 4);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < C; c++) { const s = S[c]; let u = B.ones(1 << 24), deep = 0, k = s.k0, v; if (u) { deep = 1; k = s.k1; u--; } v = u * 2 ** k + B.get(k);
        if (deep) { s.s1 += v - Math.floor(s.s1 / 16); if (s.k1 > 0 && s.s1 < p16(s.k1)) s.k1--; else if (s.s1 > p16(s.k1 + 1)) s.k1++; v += 2 ** s.k0; } s.s0 += v - Math.floor(s.s0 / 16); if (s.k0 > 0 && s.s0 < p16(s.k0)) s.k0--; else if (s.s0 > p16(s.k0 + 1)) s.k0++;
        v = v % 2 ? (v + 1) / 2 | 0 : -v / 2 | 0; const { q, x, l } = s; if (s.e < 0) for (let j = 0; j < 8; j++) q[j] -= x[j]; else if (s.e > 0) for (let j = 0; j < 8; j++) q[j] += x[j]; let sum = 1 << (sh - 1); for (let j = 0; j < 8; j++) sum = sum + imul(l[j], q[j]) | 0;
        x[0] = x[1]; x[1] = x[2]; x[2] = x[3]; x[3] = x[4]; x[4] = l[4] >> 30 | 1; x[5] = (l[5] >> 30 | 2) & ~1; x[6] = (l[6] >> 30 | 2) & ~1; x[7] = (l[7] >> 30 | 4) & ~3; s.e = v; v = v + (sum >> sh) | 0;
        l[0] = l[1]; l[1] = l[2]; l[2] = l[3]; l[3] = l[4]; l[4] = -l[5]; l[5] = -l[6]; l[6] = v - l[7]; l[7] = v; l[5] += l[6]; l[4] += l[5];
        v = v + Math.floor((s.p * 2 ** pk - s.p) / 2 ** pk) | 0; s.p = v; O[c][i] = v; }
      if (C > 1) { O[C - 1][i] += O[C - 2][i] / 2 | 0; for (let c = C - 2; c >= 0; c--) O[c][i] = O[c + 1][i] - O[c][i]; } }
    return O; } };
}

/* WavPack */
const EXP = Uint8Array.from({ length: 256 }, (_, i) => Math.round(2 ** (i / 256) * 256) & 255), exp2 = (v) => { const neg = v < 0, a = Math.abs(v), r = EXP[a & 255] | 256, k = a >> 8, q = k > 31 ? 0 : k > 9 ? r * 2 ** (k - 9) | 0 : r >> 9 - k; return neg ? -q : q; };
const mix = (w, a) => Math.floor((w * a + 512) / 1024), lim = (w) => (w < -1024 ? -1024 : w > 1024 ? 1024 : w);
function wvBlock(b) { // one block: one or two channels
  const n = b.readUInt32LE(20), fl = b.readUInt32LE(24), mono = !!(fl & 4), one = mono || !!(fl & 1 << 30), nc = one ? 1 : 2, by = (fl & 3) + 1, O = [new Float64Array(n), one ? null : new Float64Array(n)], T = []; let med = null, bits = null, fint = null, ffl = null; if (fl & 8) no('lossy WavPack'); if (fl & 0x80000000) no('DSD in WavPack');
  for (let p = 32; p + 2 <= b.length;) { const id = b[p]; let l = b[p + 1] * 2, q = p + 2; if (id & 128) { l += b.readUInt16LE(q) * 512; q += 2; } p = q + l; if (id & 64) l--; const t = id & 63, m = b.subarray(q, q + l); if (m.length < l) no('damaged');
    if (t === 2) for (let i = l - 1; i >= 0; i--) T.push({ t: (m[i] & 31) - 5, d: m[i] >> 5, a: 0, b: 0, A: new Float64Array(8), B: new Float64Array(8) }); // (they stand the other way round)
    else if (t === 3) { for (let i = 0, k = T.length - 1; i < l && k >= 0; k--) { const w = () => { const v = (m[i++] << 24 >> 24) * 8; return v > 0 ? v + (v + 64 >> 7) : v; }; T[k].a = w(); if (nc > 1 && i < l) T[k].b = w(); } }
    else if (t === 4) { let i = 0; const v = () => { const r = i + 2 <= l ? exp2(m.readInt16LE(i)) : 0; i += 2; return r; }; for (let k = T.length - 1; k >= 0 && i < l; k--) { const D = T[k]; if (D.t > 8) { D.A[0] = v(); D.A[1] = v(); if (nc > 1) { D.B[0] = v(); D.B[1] = v(); } } else if (D.t < 0) { D.A[0] = v(); D.B[0] = v(); } else for (let j = 0; j < D.t; j++) { D.A[j] = v(); if (nc > 1) D.B[j] = v(); } } }
    else if (t === 5) { med = [0, 1].map((c) => [0, 1, 2].map((j) => (c < nc && (c * 3 + j) * 2 + 2 <= l ? exp2(m.readInt16LE((c * 3 + j) * 2)) : 0))); } else if (t === 9) fint = m; else if (t === 8) ffl = m; else if (t === 10) bits = m; }
  if (!n) return O; if (!med || !bits) no('damaged');
  const B = new Low(bits), un = () => { const t = B.ones(33); return t; }, big = () => { const t = un(); return t < 2 ? t : B.get(t - 1) + 2 ** (t - 1); }; let zeros = 0, zero = 0, hold = 0;
  const num = (c) => { const M = med[c], G = (i) => (M[i] >> 4) + 1, D = (i) => { const k = 128 >> i; M[i] -= Math.trunc((M[i] + k - 2) / k) * 2; }, U = (i) => { const k = 128 >> i; M[i] += Math.trunc((M[i] + k) / k) * 5; }; let t, base, add;
    if (med[0][0] < 2 && med[1][0] < 2 && !zero && !hold) { if (zeros) { if (--zeros) return 0; } else { zeros = big(); if (zeros) { med[0].fill(0); med[1].fill(0); return 0; } } }
    if (zero) { t = 0; zero = 0; } else { t = un(); if (t === 16) t += big(); if (hold) { hold = t & 1; t = (t >> 1) + 1; } else { hold = t & 1; t >>= 1; } zero = hold ? 0 : 1; }
    if (!t) { base = 0; add = G(0) - 1; D(0); } else if (t === 1) { base = G(0); add = G(1) - 1; U(0); D(1); } else if (t === 2) { base = G(0) + G(1); add = G(2) - 1; U(0); U(1); D(2); } else { base = G(0) + G(1) + G(2) * (t - 2); add = G(2) - 1; U(0); U(1); U(2); }
    if (add > 0) { const p = 31 - Math.clz32(add), e = 2 ** (p + 1) - add - 1; let r = B.get(p); if (r >= e) r = r * 2 - e + B.one(); base += r; } return B.one() ? -base - 1 : base; };
  const wt = (w, x, y, d) => (x && y ? ((x < 0) !== (y < 0) ? w - d : w + d) : w); let pos = 0;
  for (let i = 0; i < n; i++) {
    let L = num(0), R = one ? 0 : num(1);
    for (const D of T) { const t = D.t;
      if (t > 0) { let a, c, j; if (t > 8) { if (t & 1) { a = 2 * D.A[0] - D.A[1]; c = 2 * D.B[0] - D.B[1]; } else { a = Math.floor((3 * D.A[0] - D.A[1]) / 2); c = Math.floor((3 * D.B[0] - D.B[1]) / 2); } D.A[1] = D.A[0]; D.B[1] = D.B[0]; j = 0; } else { a = D.A[pos]; c = D.B[pos]; j = pos + t & 7; }
        const l = L + mix(D.a, a); D.a = wt(D.a, a, L, D.d); D.A[j] = L = l; if (!one) { const r = R + mix(D.b, c); D.b = wt(D.b, c, R, D.d); D.B[j] = R = r; } }
      else if (t === -1) { const l = L + mix(D.a, D.A[0]); D.a = lim(wt(D.a, D.A[0], L, D.d)); L = l; const r = R + mix(D.b, L); D.b = lim(wt(D.b, L, R, D.d)); R = r; D.A[0] = R; }
      else { let r = R + mix(D.b, D.B[0]); D.b = lim(wt(D.b, D.B[0], R, D.d)); R = r; if (t === -3) { r = D.A[0]; D.A[0] = R; } const l = L + mix(D.a, r); D.a = lim(wt(D.a, r, L, D.d)); L = l; D.B[0] = L; } }
    pos = pos + 1 & 7; if (fl & 16 && !one) { R -= Math.floor(L / 2); L += R; } O[0][i] = L; if (!one) O[1][i] = R; }
  const s = fl >> 13 & 31; let f; if (fl & 128) { const e = ffl ? ffl[2] : 127, k = ffl ? ffl[1] : 0; f = (v) => v * 2 ** (k + e - 150); } else { const full = 2 ** (by * 8 - 1); let m = 2 ** s, add = 0; if (fl & 256 && fint) { const [v0, v1, v2, v3] = fint; if (v0) m *= 2 ** v0; else if (v1) m *= 2 ** v1; else if (v2) { m *= 2 ** v2; add = 2 ** v2 - 1; } else if (v3) { m *= 2 ** v3; add = -1; } } f = (v) => (v * m + (add < 0 ? (v & 1 ? m / 2 ** s - 1 : 0) : add) * 2 ** s) / full; }
  for (const o of O) if (o) for (let i = 0; i < n; i++) o[i] = f(o[i]); if (one && !mono) O[1] = O[0]; return mono ? [O[0]] : O;
}
const wv = () => ({ packet(b) { const R = []; for (let p = 0; p + 32 <= b.length;) { const l = b.readUInt32LE(p + 4) + 8; R.push(...wvBlock(b.subarray(p, p + l))); p += l; } return R; } });

// the packets of an .ogg, for each stream in it: [{head, packets: [[place, size, place, size, …]], ends: [how far the sound or picture is at the end of a page, or −1]}]
function ogg(fs, fd, total) {
  const S = new Map(), h = Buffer.alloc(27 + 255), L = []; let p = 0;
  while (p + 27 <= total) { fs.readSync(fd, h, 0, h.length, p); if (h.toString('latin1', 0, 4) !== 'OggS') { p++; continue; } const id = h.readUInt32LE(14), n = h[26], more = h[5] & 1, gr = Number(h.readBigInt64LE(6)); let s = S.get(id), q = p + 27 + n; if (!s) { s = { packets: [], ends: [], open: null }; S.set(id, s); L.push(s); } if (!more) s.open = null;
    let at = q, l = 0, lastof = -1; for (let i = 0; i < n; i++) { l += h[27 + i]; q += h[27 + i]; if (h[27 + i] < 255) { const P = s.open || []; if (l || !P.length) P.push(at, l); s.open = null; s.packets.push(P); s.ends.push(-1); lastof = s.ends.length - 1; at = q; l = 0; } } if (l) (s.open = s.open || []).push(at, l); if (lastof >= 0 && gr >= 0) s.ends[lastof] = gr; p = q; }
  const bytes = (P) => { const b = Buffer.alloc(P.reduce((a, v, i) => a + (i & 1 ? v : 0), 0)); for (let i = 0, q = 0; i < P.length; q += P[i + 1], i += 2) fs.readSync(fd, b, q, P[i + 1], P[i]); return b; }; for (const s of L) { s.bytes = bytes; s.head = s.packets.length ? bytes(s.packets[0]) : Buffer.alloc(0); } return L;
}
module.exports = { tta, ttaHead, wv, ogg };
