// DXV pictures (Resolume), for StageWall's own converter: unpacked into the textures of a graphics card, which HAP stores too, so nothing is lost. Copyright (C) 2026 Clinton Due.
//   dxv(bytes, w, h) → { alpha, tex: the blocks of w × h } or throws. The High Quality kinds (YCG6, YG10) aren't read
const bad = () => { throw new Error('damaged'); };
// what each picture begins with: {alpha, raw: not packed, old: the first version of it, at: where the rest begins}
function head(b) {
  if (b.length < 12) bad(); const k = b.readUInt32LE(0); for (const [name, tag] of [['DXT1', 0x44585431], ['DXT5', 0x44585435], ['YCG6', 0x59434736], ['YG10', 0x59473130]]) if (k === tag) { if (name[0] === 'Y') throw new Error('the format DXV High Quality'); return { alpha: name === 'DXT5', raw: !!b[6], at: 12 }; }
  const t = b[3]; if (!(t & 0x40) && !(t & 0x20) && (t & 15) !== 2) bad(); return { alpha: !!(t & 0x40), raw: !!(t & 0x80), old: true, at: 4 };
}
// copies of bytes that came before, and new ones (LZF)
function lzf(b, p, o) { let q = 0; while (p < b.length && q < o.length) { const c = b[p++]; if (c < 32) { const n = c + 1; if (p + n > b.length || q + n > o.length) bad(); o.set(b.subarray(p, p + n), q); p += n; q += n; } else { let n = c >> 5; if (n === 7) n += b[p++]; let s = q - ((c & 31) << 8) - b[p++] - 1; n += 2; if (s < 0 || q + n > o.length) bad(); while (n--) o[q++] = o[s++]; } } if (q < o.length) bad(); }
// numbers of 32 bits, each new or a copy; two bits for each say which. Blocks are 2 (DXT1) or 4 (DXT5) numbers
function words(b, p, O, alpha) {
  const step = alpha ? 4 : 2, n = O.length; let at = step, bits = 0, left = 0, run = 0, back = 0;
  const word = () => { if (p + 4 > b.length) bad(); p += 4; return b.readUInt32LE(p - 4); }, short = () => { if (p + 2 > b.length) bad(); p += 2; return b.readUInt16LE(p - 2); }, byte = () => (p < b.length ? b[p++] : bad()), two = () => { if (!left) { bits = word(); left = 16; } const v = bits & 3; bits >>>= 2; left--; return v; };
  const many = (v) => { if (v === 255) { let m; do { m = short(); v += m; } while (m === 65535); } return v; }, from = () => { const k = two(); back = k === 1 ? step : k === 2 ? (byte() + 2) * step : k === 3 ? (short() + 0x102) * step : 0; if (back > at) bad(); return back; }, pair = (d) => { if (d > at || at + 2 > n) bad(); O[at] = O[at - d]; O[at + 1] = O[at + 1 - d]; at += 2; }, one = () => { O[at] = from() ? O[at - back] : word(); at++; };
  for (let i = 0; i < step; i++) O[i] = word();
  while (at + 2 <= n) {
    if (alpha) { // first how solid its points are
      if (run) { run--; pair(4); } else { const k = two(); if (k === 0) { let m = many(byte()) + 1; for (; m && at + 4 <= n; m--) { pair(4); pair(4); } continue; } if (k === 1) { run = many(byte()); pair(4); } else if (k === 2) pair(8 + short()); else { if (at + 2 > n) bad(); O[at++] = word(); O[at++] = word(); } } }
    if (from()) pair(back); else { if (at + 2 > n) bad(); one(); one(); } }
}
module.exports = (b, w, h) => {
  const H = head(b), W = Math.ceil(w / 16) * 4, rows = Math.ceil(h / 16) * 4, size = H.alpha ? 16 : 8, all = W * rows * size, o = new Uint8Array(all);
  if (H.raw) { if (b.length - H.at < all) bad(); o.set(b.subarray(H.at, H.at + all)); } else if (H.old) lzf(b, H.at, o); else words(b, H.at, new Uint32Array(o.buffer), H.alpha);
  // (it is stored in steps of 16 points)
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4); if (bw === W) return { alpha: H.alpha, tex: o.subarray(0, bw * bh * size) }; const t = new Uint8Array(bw * bh * size); for (let y = 0; y < bh; y++) t.set(o.subarray(y * W * size, (y * W + bw) * size), y * bw * size); return { alpha: H.alpha, tex: t };
};
module.exports.head = head;
