// Dolby TrueHD and MLP (Blu-ray, DVD-Audio, .thd, .mlp), for StageWall's own converter: lossless, up to eight speakers. Copyright (C) 2027 Clinton Due. Written from the known layout of the
// format; the noise table and the rules for it after truehdd (Apache 2.0, Rainbaby). shortcut: the objects of Dolby Atmos aren't read: their sound is also in the eight speakers
const no = (w) => { throw new Error(w); };
const NOISE = [30, 51, 22, 54, 3, 7, -4, 38, 14, 55, 46, 81, 22, 58, -3, 2, 52, 31, -7, 51, 15, 44, 74, 30, 85, -17, 10, 33, 18, 80, 28, 62, 10, 32, 23, 69, 72, 26, 35, 17, 73, 60, 8, 56, 2, 6, -2, -5, 51, 4, 11, 50, 66, 76, 21, 44, 33, 47, 1, 26, 64, 48, 57, 40, 38, 16, -10, -28, 92, 22, -18, 29, -10, 5, -13, 49, 19, 24, 70, 34, 61, 48, 30, 14, -6, 25, 58, 33, 42, 60, 67, 17, 54, 17, 22, 30, 67, 44, -9, 50, -11, 43, 40, 32, 59, 82, 13, 49, -14, 55, 60, 36, 48, 49, 31, 47, 15, 12, 4, 65, 1, 23, 29, 39, 45, -2, 84, 69,
  0, 72, 37, 57, 27, 41, -15, -16, 35, 31, 14, 61, 24, 0, 27, 24, 16, 41, 55, 34, 53, 9, 56, 12, 25, 29, 53, 5, 20, -20, -8, 20, 13, 28, -3, 78, 38, 16, 11, 62, 46, 29, 21, 24, 46, 65, 43, -23, 89, 18, 74, 21, 38, -12, 19, 12, -19, 8, 15, 33, 4, 57, 9, -8, 36, 35, 26, 28, 7, 83, 63, 79, 75, 11, 3, 87, 37, 47, 34, 40, 39, 19, 20, 42, 27, 34, 39, 77, 13, 42, 59, 64, 45, -1, 32, 37, 45, -5, 53, -6, 7, 36, 50, 23, 6, 32, 9, -21, 18, 71, 27, 52, -25, 31, 35, 42, -1, 68, 63, 52, 26, 43, 66, 37, 41, 25, 40, 70];
const RATE = [48000, 96000, 192000, 0, 0, 0, 0, 0, 44100, 88200, 176400];
// which speaker each channel is, in the order of a WAV: 0 left, 1 right, 2 middle, 3 low, 4 and 5 behind, 6 and 7 at the sides, 8… the others
const OLD = ['2', '01', '018', '0167', '013', '0138', '01367', '012', '0128', '01267', '0123', '01238', '012367', '0128', '01267', '0123', '01238', '012367', '01673', '01672', '016723'].map((s) => [...s].map(Number)), GROUP = [[0, 1], [2], [3], [6, 7], [10, 11], [12, 13], [4, 5], [8], [9], [14, 15], [16, 17], [18], [19]];
const marked = (b, p) => p + 8 <= b.length && b.readUInt32BE(p + 4) >>> 1 === 0xf8726fba >>> 1;
// the note at the start of every tenth or so piece: → { rate, each: numbers in a piece, subs, seats: for two, six and eight speakers, head: bytes } or null
function about(b, p) { if (!marked(b, p) || p + 32 > b.length) return null; const thd = b[p + 7] === 0xba, v = b.readUInt32BE(p + 8), r = thd ? v >>> 28 : v >>> 20 & 15, rate = RATE[thd ? r : v >>> 20 & 15 || 0]; if (!rate || b.readUInt16BE(p + 12) !== 0xb752) return null; const six = [], eight = []; if (thd) { for (let i = 0; i < 5; i++) if (v >>> 15 + i & 1) six.push(...GROUP[i]); for (let i = 0; i < 13; i++) if (v >>> i & 1) eight.push(...GROUP[i]); }
  return { rate, each: 40 << (r & 7), subs: b[p + 20] >> 4, seats: thd ? [[0, 1], six, eight] : [OLD[v & 31] || [0, 1], OLD[v & 31] || [0, 1]], head: 28 + (thd && b[p + 29] & 1 ? ((b[p + 30] >> 4) + 1) * 2 : 0) }; }
// a piece at p → { n: bytes, rate, channels, len } (the two last only where it is marked), or null
function find(b, p) { const n = ((b[p] & 15) << 8 | b[p + 1]) * 2; if (n < 8) return null; const a = about(b, p); if (!a) return { n }; const s = a.seats[Math.min(a.subs, a.seats.length) - 1]; return { n, rate: a.rate, channels: s.length, len: a.each, marked: true }; }
class Bits {
  constructor(b) { this.b = b; this.p = 0; this.n = b.length * 8; }
  get(n) { if (!n) return 0; if (this.p + n > this.n) no('damaged'); const b = this.b, q = this.p >> 3, k = this.p & 7; this.p += n; return ((b[q] << 24 | b[q + 1] << 16 | b[q + 2] << 8 | b[q + 3]) << k | (b[q + 4] || 0) >> 8 - k) >>> 32 - n; }
  sign(n) { return n ? this.get(n) << 32 - n >> 32 - n : 0; }
  // the three code books: 1 and some bits, or how many zeros come and on which side
  book(k) { const s = 3 - k; if (this.get(1)) return this.get(s); const up = this.get(1); let z = 0; while (z < 6 && !this.get(1)) z++; if (z === 6) this.p++; return up ? [0, 4, 2, 1][k] + z : -1 - z; }
}
module.exports = () => {
  let A = null, top = 0, seats = null; const S = [0, 1, 2].map(() => ({ ok: false })), X = Array.from({ length: 18 }, () => new Int32Array(160)), low = Array.from({ length: 16 }, () => new Uint8Array(160)), F = new Float64Array(8 + 160), I = new Float64Array(8 + 160);
  const fresh = (s) => { s.flags = 255; s.M = []; s.size = 8; s.C = Array.from({ length: 16 }, () => ({ fir: [], iir: [], fs: 0, is: 0, f: new Float64Array(8), i: new Float64Array(8), off: 0, book: 0, bits: 24, step: 0, shift: 0 })); };
  function filter(R, c, iir) { const n = R.get(4); if (n > (iir ? 4 : 8)) no('damaged'); const o = []; if (n) { const sh = R.get(4), bits = R.get(5), up = R.get(3); for (let i = 0; i < n; i++) o.push(R.sign(bits) * 2 ** up); c[iir ? 'is' : 'fs'] = sh; if (R.get(1)) { if (!iir) no('damaged'); const sb = R.get(4), ss = R.get(4); c.i.fill(0); for (let i = 0; i < n; i++) c.i[i] = R.sign(sb) * 2 ** ss; } } c[iir ? 'iir' : 'fir'] = o; }
  function rules(R, s) { // what changes from this block on
    if (s.flags & 1 && R.get(1)) s.flags = R.get(8); if (s.flags & 128 && R.get(1)) { s.size = R.get(9); if (s.size < 8 || s.size > 160) no('damaged'); }
    if (s.flags & 64 && R.get(1)) { const n = R.get(4); s.M = []; for (let i = 0; i < n; i++) { const out = R.get(4), frac = R.get(4), lsb = R.get(1), c = []; if (out > s.most || frac > 14) no('damaged'); for (let k = 0; k <= s.most + (s.kind ? 0 : 2); k++) c.push(R.get(1) ? R.sign(frac + 2) * 2 ** (14 - frac) : 0); s.M.push({ out, lsb, c, noise: s.kind ? R.get(4) : 0 }); } }
    if (s.flags & 32 && R.get(1)) for (let k = 0; k <= s.most; k++) s.C[k].shift = R.sign(4); if (s.flags & 16 && R.get(1)) for (let k = 0; k <= s.max; k++) s.C[k].step = R.get(4);
    for (let k = s.min; k <= s.max; k++) if (R.get(1)) { const c = s.C[k]; if (s.flags & 8 && R.get(1)) filter(R, c, false); if (s.flags & 4 && R.get(1)) filter(R, c, true); if (s.flags & 2 && R.get(1)) c.off = R.sign(15); c.book = R.get(2); c.bits = R.get(5); if (c.bits > 25) no('damaged'); }
  }
  function part(R, s, last) { // one sub-stream: its blocks, one after the other
    let at = 0; for (let more = true; more;) {
      if (R.get(1)) { if (R.get(1)) { const w = R.get(14); if (w !== 0x31ea && w !== 0x31eb) no('an unusual kind of TrueHD'); s.kind = w & 1; R.get(16); s.min = R.get(4); s.max = R.get(4); s.most = R.get(4); s.nshift = R.get(4); s.seed = R.get(23); R.get(19); s.check = R.get(1); R.get(8); R.get(16); s.seat = []; for (let k = 0; k <= s.most; k++) s.seat.push(R.get(6)); R.get(8); if (s.max > 15 || s.min > s.max + 1 || s.most < s.max || s.most > 15) no('damaged'); fresh(s); s.ok = true; } if (!s.ok) no('damaged'); rules(R, s); }
      if (!s.ok) no('damaged'); const n = s.size, end = s.check ? R.p + R.get(16) : 0; if (at + n > A.each) no('damaged');
      const L = []; for (let k = s.min; k <= s.max; k++) { const c = s.C[k], lsb = c.bits - c.step, sh = lsb + (c.book ? 2 - c.book : -1); if (lsb < 0) no('damaged'); L.push([c, lsb, c.off - (sh >= 0 ? 2 ** sh : 0), X[k]]); }
      for (let i = at; i < at + n; i++) { s.M.forEach((m, j) => { low[j][i] = m.lsb ? R.get(1) : 0; }); for (const [c, lsb, off, x] of L) { let v = c.book ? R.book(c.book) : 0; if (lsb) v = v * 2 ** lsb + R.get(lsb); x[i] = (v + off) * 2 ** c.step; } }
      for (const [c, , , x] of L) { const fn = c.fir.length, i1 = c.iir.length; if (!fn && !i1) { for (let j = 0; j < 8; j++) { c.f[j] = x[at + n - 1 - j]; c.i[j] = x[at + n - 1 - j]; } continue; } const d = 2 ** (fn ? c.fs : c.is), mask = -1 << c.step; for (let j = 0; j < 8; j++) { F[n + j] = c.f[j]; I[n + j] = c.i[j]; }
        for (let i = 0; i < n; i++) { const q = n - i; let a = 0; for (let j = 0; j < fn; j++) a += c.fir[j] * F[q + j]; for (let j = 0; j < i1; j++) a += c.iir[j] * I[q + j]; const pr = Math.floor(a / d), v = x[at + i] + (pr & mask); x[at + i] = v; F[q - 1] = v; I[q - 1] = v - pr; } for (let j = 0; j < 8; j++) { c.f[j] = F[j]; c.i[j] = I[j]; } }
      if (s.check) { if (R.p !== end) no('damaged'); R.get(8); }
      if (last) mix(s, at, n); at += n; more = !R.get(1);
    }
    R.p = R.p + 15 & ~15; if (R.n - R.p >= 32 && R.get(16) === 0xd234) { const v = R.get(16); if (v & 0x2000) at -= Math.min(at, v & 0x1fff); } return at; // (the end: some of the last numbers don't count)
  }
  function mix(s, at, n) {
    if (!s.kind) for (let i = at; i < at + n; i++) { const q = s.seed >>> 7; X[s.most + 1][i] = (s.seed >>> 15 << 24 >> 24) * 2 ** s.nshift; X[s.most + 2][i] = (q << 24 >> 24) * 2 ** s.nshift; s.seed = (q ^ q << 5 ^ s.seed << 16) & 0x7fffff; } else if (!at) { let p = 1; while (p < A.each) p *= 2; s.N = []; for (let i = 0; i < p; i++) { const q = s.seed >>> 15; s.N.push(NOISE[q]); s.seed = (s.seed << 8 ^ q ^ q << 5) & 0x7fffff; } }
    s.M.forEach((m, j) => { const T = m.c.map((v, k) => [v, X[k]]).filter((t) => t[0]), x = X[m.out], mask = -1 << s.C[m.out].step, st = s.M.length - j, up = 2 ** (7 + m.noise); for (let i = at; i < at + n; i++) { let a = 0; for (const [v, y] of T) a += v * y[i]; if (m.noise) a += s.N[st * (2 * i + 1) + i & s.N.length - 1] * up; x[i] = (Math.floor(a / 16384) & mask) + low[j][i]; } });
  }
  return { bits: 24, packet(b) { const O = []; for (let p = 0; p + 4 <= b.length;) { const n = ((b[p] & 15) << 8 | b[p + 1]) * 2; if (n < 8 || p + n > b.length) { if (!O.length) no('damaged'); break; } O.push(piece(b.subarray(p, p + n))); p += n; } if (O.length === 1) return O[0]; return O[0].map((_, c) => { const o = new Int32Array(O.reduce((s, x) => s + x[c].length, 0)); let q = 0; for (const x of O) { o.set(x[c], q); q += x[c].length; } return o; }); } };
  function piece(b) {
    const a = about(b, 0); if (a) { const t = Math.min(a.subs, a.seats.length) - 1; if (A && (t !== top || a.each !== A.each || a.rate !== A.rate)) no('the sound changes its kind'); A = a; top = t; seats = a.seats[t]; } if (!A) no('damaged'); let p = 4 + (a ? a.head : 0); const ends = []; for (let i = 0; i < A.subs; i++) { const v = b.readUInt16BE(p); p += v & 0x8000 ? 4 : 2; ends.push([(v & 4095) * 2, v & 0x2000]); } let from = 0, n = 0;
    for (let i = 0; i <= top; i++) { const s = S[i], [to, crc] = ends[i]; if (to < from || p + to > b.length) no('damaged'); try { n = part(new Bits(b.subarray(p + from, p + to - (crc ? 2 : 0))), s, i === top); } catch (e) { s.ok = false; throw e; } from = to; }
    const s = S[top], O = [], many = s.most + 1; for (let k = 0; k < many; k++) { const x = X[k], o = new Int32Array(n), sh = s.C[k].shift, u = 2 ** sh; for (let i = 0; i < n; i++) o[i] = sh < 0 ? x[i] >> -sh : x[i] * u; O[s.seat[k]] = o; }
    if (seats.length !== many || O.length !== many) return Array.from({ length: seats.length }, (_, k) => O[k] || new Int32Array(n)); return seats.map((c, k) => [c, k]).sort((x, y) => x[0] - y[0]).map(([, k]) => O[k]);
  }
};
module.exports.find = find; module.exports.about = about;
