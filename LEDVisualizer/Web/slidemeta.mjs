// Pictures in the old formats of Windows (WMF and EMF), for StageWall's slide renderer (slideplayer.mjs). Copyright (C) 2026 Clinton Due.
// Such a file is a list of drawing commands: they are done again on a canvas. drawMeta(bytes, longest side in pixels) → canvas. Throws at what isn't known here
const RAD = Math.PI / 180, SETS = { 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
// the font Symbol, letter by letter
const SYM = {}; [[0x41, 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'], [0x61, 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'], [0x22, '∀'], [0x24, '∃'], [0x27, '∍'], [0x2a, '∗'], [0x2d, '−'], [0x40, '≅'], [0x5c, '∴'], [0x5e, '⊥'], [0x7e, '∼'], [0xa1, 'ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪'], [0xf1, '〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭']].forEach(([a, s]) => [...s].forEach((c, i) => (SYM[a + i] = c)));
const rgb = (c) => `rgb(${c & 255},${c >> 8 & 255},${c >> 16 & 255})`, canvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));

// a bitmap without a file round it: the head and what follows, or head and pixels apart. alpha: its see-through parts count
async function dib(head, bits, alpha) {
  const V = new DataView(head.buffer, head.byteOffset, head.byteLength), n = V.getUint32(0, true), old = n === 12, w = old ? V.getUint16(4, true) : V.getInt32(4, true), h = old ? V.getUint16(6, true) : V.getInt32(8, true), bpp = V.getUint16(old ? 10 : 14, true), comp = old ? 0 : V.getUint32(16, true), used = old ? 0 : V.getUint32(32, true), at = n + (bpp <= 8 ? (used || 1 << bpp) * (old ? 3 : 4) : used * 4) + (comp === 3 && n === 40 ? 12 : 0);
  if (!(w > 0 && h && w * Math.abs(h) < 1e8)) throw new Error('an unreadable bitmap'); bits = bits || head.subarray(at);
  if (comp === 4 || comp === 5) return createImageBitmap(new Blob([bits]));
  if (bpp === 32 && comp === 0) { const H = Math.abs(h), I = new ImageData(w, H), d = I.data; if (bits.length < w * H * 4) throw new Error('an unreadable bitmap'); for (let y = 0; y < H; y++) for (let x = 0, s = (h > 0 ? H - 1 - y : y) * w * 4, o = y * w * 4; x < w; x++, s += 4, o += 4) { const a = alpha ? bits[s + 3] : 255, k = alpha && a ? 255 / a : 1; d[o] = bits[s + 2] * k; d[o + 1] = bits[s + 1] * k; d[o + 2] = bits[s] * k; d[o + 3] = a; } return createImageBitmap(I); }
  const f = new Uint8Array(14), F = new DataView(f.buffer), H1 = head.subarray(0, Math.min(at, head.length)); f[0] = 66; f[1] = 77; F.setUint32(2, 14 + H1.length + bits.length, true); F.setUint32(10, 14 + H1.length, true);
  try { return await createImageBitmap(new Blob([f, H1, bits], { type: 'image/bmp' })); } catch (e) { throw new Error('an unreadable bitmap'); }
}

// what is drawn on: coordinates as the file has them, through M onto the canvas
class Board {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); this.M = new DOMMatrix(); this.s = { pen: { st: 0, w: 0, c: 0 }, brush: { st: 0, c: 0xffffff }, font: { h: -12, w: 0, esc: 0, bold: false, it: false, u: false, k: false, set: 0, face: 'Arial' }, tc: 0, bk: 0xffffff, clear: false, al: 0, even: true, rop: 13, x: 0, y: 0, clip: [] }; this.stack = []; this.path = null; this.done = null; this.mask = null; }
  save() { this.stack.push([{ ...this.s }, this.M, this.more && this.more.get()]); }
  back(n) { let q; for (n = n < 0 ? -n : this.stack.length - n + 1; n > 0 && this.stack.length; n--) q = this.stack.pop(); if (q) { this.s = q[0]; this.M = q[1]; if (this.more) this.more.set(q[2]); } }
  at(x, y) { const m = this.M; return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; }
  get k() { const m = this.M; return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1; }
  on(f) { const g = this.g; g.save(); for (const [p, r] of this.s.clip) g.clip(p, r); try { f(g); } finally { g.restore(); } }
  clip(p, r = 'nonzero', fresh) { this.s.clip = [...(fresh ? [] : this.s.clip), [p, r]]; }
  // f draws a figure; it goes into the path that is being made, or is painted at once
  fig(f, fill = true, line = true) { const p = this.path || new Path2D(); f(p); if (!this.path) this.ink(p, fill, line); }
  style(b, g) { if (b.st === 1) return null; if (b.st === 2) { const c = canvas(8, 8), q = c.getContext('2d'); if (!this.s.clear) { q.fillStyle = rgb(this.s.bk); q.fillRect(0, 0, 8, 8); } q.strokeStyle = rgb(b.c); q.beginPath(); const L = { 0: [[0, 4, 8, 4]], 1: [[4, 0, 4, 8]], 2: [[-1, -1, 9, 9]], 3: [[-1, 9, 9, -1]], 4: [[0, 4, 8, 4], [4, 0, 4, 8]], 5: [[-1, -1, 9, 9], [-1, 9, 9, -1]] }[b.h] || []; for (const [x, y, u, v] of L) { q.moveTo(x, y); q.lineTo(u, v); } q.stroke(); return g.createPattern(c, 'repeat'); } if (b.pic) return g.createPattern(b.pic, 'repeat'); return rgb(b.c); }
  ink(p, fill, line) {
    const { pen, brush, even, rop } = this.s; if (rop === 11) return;
    this.on((g) => { if (fill) { const s = this.style(brush, g); if (s) { g.fillStyle = s; g.fill(p, even ? 'evenodd' : 'nonzero'); } }
      if (line && (pen.st & 15) !== 5) { const w = Math.max(pen.w * this.k, 1), d = { 1: [3, 1], 2: [1, 1], 3: [3, 1, 1, 1], 4: [3, 1, 1, 1, 1, 1] }[pen.st & 15]; g.strokeStyle = rgb(pen.c); g.lineWidth = w; g.lineCap = { 0x100: 'square', 0x200: 'butt' }[pen.st & 0xf00] || 'round'; g.lineJoin = { 0x1000: 'bevel', 0x2000: 'miter' }[pen.st & 0xf000] || 'round'; if (d) { g.lineCap = 'butt'; g.setLineDash(d.map((v) => v * Math.max(w, 2))); } g.stroke(p); } });
  }
  poly(q, close, more) { this.fig((p) => { q.forEach(([x, y], i) => (i || more ? p.lineTo(...this.at(x, y)) : p.moveTo(...this.at(x, y)))); if (close) p.closePath(); }, close); }
  bezier(q, to) { this.fig((p) => { if (!to) p.moveTo(...this.at(...q[0])); else if (!this.path) p.moveTo(...this.at(this.s.x, this.s.y)); for (let i = to ? 0 : 1; i + 2 < q.length; i += 3) p.bezierCurveTo(...this.at(...q[i]), ...this.at(...q[i + 1]), ...this.at(...q[i + 2])); }, false); if (to && q.length) [this.s.x, this.s.y] = q[q.length - 1]; }
  move(x, y) { this.s.x = x; this.s.y = y; if (this.path) this.path.moveTo(...this.at(x, y)); }
  lines(q) { if (!q.length) return; this.fig((p) => { if (!this.path) p.moveTo(...this.at(this.s.x, this.s.y)); for (const o of q) p.lineTo(...this.at(...o)); }, false); [this.s.x, this.s.y] = q[q.length - 1]; }
  rect(l, t, r, b) { this.poly([[l, t], [r, t], [r, b], [l, b]], true); }
  // part of an ellipse as curves, from the angle a on by s (clockwise on the page); how: 'arc', 'pie', 'chord'
  oval(l, t, r, b, a = 0, s = 2 * Math.PI, how = 'full', to) {
    const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2, n = Math.max(1, Math.ceil(Math.abs(s) / (Math.PI / 2) - 1e-9)), d = s / n, k = 4 / 3 * Math.tan(d / 4), P = (u, m = 0) => this.at(cx + rx * (Math.cos(u) - m * Math.sin(u)), cy + ry * (Math.sin(u) + m * Math.cos(u)));
    this.fig((p) => { if (to) p.lineTo(...P(a)); else p.moveTo(...P(a)); for (let i = 0; i < n; i++) { const u = a + d * i; p.bezierCurveTo(...P(u, k), ...P(u + d, -k), ...P(u + d)); } if (how === 'pie') p.lineTo(...this.at(cx, cy)); if (how !== 'arc') p.closePath(); }, how !== 'arc');
  }
  // the same between two lines from the middle; the way round is against the clock unless told otherwise
  arc(how, [l, t, r, b], [x0, y0], [x1, y1], cw = false, to) { const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2 || 1, ry = Math.abs(b - t) / 2 || 1, a = Math.atan2((y0 - cy) / ry, (x0 - cx) / rx), z = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx); let s = z - a; if (this.M.a * this.M.d - this.M.b * this.M.c < 0) cw = !cw; if (cw) while (s <= 1e-9) s += 2 * Math.PI; else while (s >= -1e-9) s -= 2 * Math.PI; this.oval(l, t, r, b, a, s, how, to); }
  round(l, t, r, b, w, h) { if (l > r) [l, r] = [r, l]; if (t > b) [t, b] = [b, t]; w = Math.min(Math.abs(w), r - l) / 2; h = Math.min(Math.abs(h), b - t) / 2; const k = .4477, A = (x, y) => this.at(x, y); this.fig((p) => { p.moveTo(...A(l + w, t)); p.lineTo(...A(r - w, t)); p.bezierCurveTo(...A(r - w * k, t), ...A(r, t + h * k), ...A(r, t + h)); p.lineTo(...A(r, b - h)); p.bezierCurveTo(...A(r, b - h * k), ...A(r - w * k, b), ...A(r - w, b)); p.lineTo(...A(l + w, b)); p.bezierCurveTo(...A(l + w * k, b), ...A(l, b - h * k), ...A(l, b - h)); p.lineTo(...A(l, t + h)); p.bezierCurveTo(...A(l, t + h * k), ...A(l + w * k, t), ...A(l + w, t)); p.closePath(); }); }
  box(l, t, r, b) { const p = new Path2D(); [[l, t], [r, t], [r, b], [l, b]].forEach(([x, y], i) => (i ? p.lineTo(...this.at(x, y)) : p.moveTo(...this.at(x, y)))); p.closePath(); return p; }
  cutOut(l, t, r, b) { const p = this.box(l, t, r, b); p.rect(-1e5, -1e5, 2e5, 2e5); this.clip(p, 'evenodd'); }
  // no picture: the brush, black or white
  fill(x, y, w, h, rop) { const b = { 0x42: { st: 0, c: 0 }, 0xff0062: { st: 0, c: 0xffffff }, 0xf00021: this.s.brush }[rop]; if (!b) { if (rop === 0xaa0029 || rop === 0x5a0049 || rop === 0x550009) return; throw new Error('an unusual way of painting'); } this.on((g) => { const s = this.style(b, g); if (s) { g.fillStyle = s; g.fill(this.box(x, y, x + w, y + h)); } }); }
  // a picture: [x, y, w, h] of it, into [x, y, w, h]. rop: how it goes over what is there
  pic(i, S, [x, y, w, h], rop, alpha = 1) {
    if (!w || !h || !S[2] || !S[3]) return; const m = this.M, put = (g, q, s, mode) => { g.save(); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.translate(x, y); g.scale(w / S[2], h / S[3]); if (mode) g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.imageSmoothingQuality = 'high'; g.drawImage(q, s[0], s[1], s[2], s[3], 0, 0, S[2], S[3]); g.restore(); };
    const key = [x, y, w, h].join(), last = this.mask; this.mask = null; if (rop === 0xcc0020 || rop === undefined) return this.on((g) => put(g, i, S)); if (rop === 0xaa0029) return;
    const c = canvas(Math.abs(S[2]), Math.abs(S[3])), q = c.getContext('2d', { willReadFrequently: true }), read = (o, s) => { q.clearRect(0, 0, c.width, c.height); q.drawImage(o, s[0], s[1], s[2], s[3], 0, 0, c.width, c.height); return q.getImageData(0, 0, c.width, c.height); }, I = read(i, S), d = I.data;
    // a stencil (black where the picture will be), then the picture with black round it: together one picture with see-through parts
    if (rop === 0x8800c6) { this.mask = { key, d }; for (let o = 0; o < d.length; o += 4) { const a = 255 - Math.min(d[o], d[o + 1], d[o + 2]), k = a ? 255 / a : 0; for (let j = 0; j < 3; j++) d[o + j] = 255 - (255 - d[o + j]) * k; d[o + 3] = a; } this.mask.d = d; }
    else if (rop === 0xee0086 || rop === 0x660046) { const M = last && last.key === key && last.d.length === d.length ? last.d : null; for (let o = 0; o < d.length; o += 4) d[o + 3] = M ? M[o + 3] : Math.max(d[o], d[o + 1], d[o + 2]); }
    else throw new Error('an unusual way of painting'); q.putImageData(I, 0, 0); this.on((g) => put(g, c, [0, 0, c.width, c.height]));
  }
  text(str, x, y, dx, opt = 0, R) {
    const { font: f, al, tc } = this.s, g = this.g, k = this.k; if (opt & 2 && R) this.on((q) => { q.fillStyle = rgb(this.s.bk); q.fill(this.box(...R)); }); if (al & 1) { x = this.s.x; y = this.s.y; } if (!str) return;
    const px = Math.max(.5, Math.abs(f.h || 12) * (f.h > 0 ? .87 : 1) * k), face = `${f.it ? 'italic ' : ''}${f.bold ? 'bold ' : ''}${px.toFixed(2)}px "${f.face.replace(/["\\]/g, '')}",Arial,sans-serif`; g.save(); g.font = face; const m = g.measureText('x'), up = m.fontBoundingBoxAscent, dn = m.fontBoundingBoxDescent, C = [...str], rtl = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(str), adv = dx && dx.length >= C.length && !rtl ? dx.slice(0, C.length).map((v) => v * k) : null, w = adv ? adv.reduce((a, v) => a + v, 0) : g.measureText(str).width; g.restore();
    const [X, Y] = this.at(x, y), left = (al & 6) === 6 ? -w / 2 : al & 2 ? -w : 0, top = (al & 24) === 24 ? 0 : al & 8 ? -dn : up, turn = -f.esc / 10 * RAD + Math.atan2(this.M.b, this.M.a) * (this.M.a < 0 ? 0 : 1);
    this.on((q) => { if (opt & 4 && R) q.clip(this.box(...R)); q.translate(X, Y); if (turn) q.rotate(turn); q.font = face; if (!this.s.clear && !(opt & 2)) { q.fillStyle = rgb(this.s.bk); q.fillRect(left, top - up, w, up + dn); } q.fillStyle = rgb(tc); q.direction = rtl ? 'rtl' : 'ltr'; q.textAlign = 'left';
      if (adv) { let u = left; C.forEach((c, i) => { q.fillText(c, u, top); u += adv[i]; }); } else q.fillText(str, left, top); const th = Math.max(1, px * .06); if (f.u) q.fillRect(left, top + px * .1, w, th); if (f.k) q.fillRect(left, top - px * .3, w, th); });
    if (al & 1) this.s.x += w / k;
  }
  // letters of an old file, by the set of its font
  words(b) { const f = this.s.font; if (f.set === 2 || /^symbol$/i.test(f.face)) return [...b].map((c) => (/symbol/i.test(f.face) ? SYM[c] || String.fromCharCode(c) : String.fromCharCode(c))).join(''); return new TextDecoder(SETS[f.set] || 'windows-1252').decode(b); }
}
const STOCK = { 0: { st: 0, c: 0xffffff }, 1: { st: 0, c: 0xc0c0c0 }, 2: { st: 0, c: 0x808080 }, 3: { st: 0, c: 0x404040 }, 4: { st: 0, c: 0 }, 5: { st: 1, c: 0 }, 6: { st: 0, w: 0, c: 0xffffff }, 7: { st: 0, w: 0, c: 0 }, 8: { st: 5, w: 0, c: 0 }, 18: { st: 0, c: 0xffffff }, 19: { st: 0, w: 0, c: 0 } };

export async function drawMeta(b, side = 1600) {
  const V = new DataView(b.buffer, b.byteOffset, b.byteLength); if (b.length > 88 && V.getUint32(0, true) === 1 && V.getUint32(40, true) === 0x464d4520) return emf(b, V, side); return wmf(b, V, side);
}
async function wmf(b, V, side) {
  const s16 = (o) => V.getInt16(o, true), u16 = (o) => V.getUint16(o, true), u32 = (o) => V.getUint32(o, true); let at = 0, F = null; if (u32(0) === 0x9ac6cdd7) { F = [6, 8, 10, 12].map(s16); at = 22; } if (!(u16(at) === 1 || u16(at) === 2) || u16(at + 2) !== 9) throw new Error('not a picture of this kind'); at += 18;
  const E = []; for (let o = at; o + 6 <= b.length;) { const n = u32(o) * 2, f = u16(o + 4); if (n < 6 || o + n > b.length || !f) break; E.push([f, o + 6, o + n]); o += n; }
  let org = [0, 0], ext = null; const first = (f) => E.find((e) => e[0] === f), e0 = first(0x20c), o0 = first(0x20b); if (e0) ext = [s16(e0[1] + 2), s16(e0[1])]; if (o0) org = [s16(o0[1] + 2), s16(o0[1])]; if (F && F[0] !== F[2] && F[1] !== F[3]) { if (!ext) { org = [F[0], F[1]]; ext = [F[2] - F[0], F[3] - F[1]]; } } if (!ext || !ext[0] || !ext[1]) throw new Error('a picture without a size');
  const w0 = Math.abs(F && F[2] - F[0] || ext[0]), h0 = Math.abs(F && F[3] - F[1] || ext[1]), z = side / Math.max(w0, h0), W = w0 * z, H = h0 * z, B = new Board(canvas(W, H)), O = [], put = (v) => { let i = O.findIndex((q) => q === undefined); if (i < 0) i = O.length; O[i] = v; };
  // (the window of the file fills the picture, whichever way its axes go)
  const map = () => { B.M = new DOMMatrix([W / (ext[0] || 1), 0, 0, H / (ext[1] || 1), -org[0] * W / (ext[0] || 1), -org[1] * H / (ext[1] || 1)]); }; map(); B.more = { get: () => [org, ext], set: ([p, q]) => { org = p; ext = q; } };
  const pts = (o, n) => Array.from({ length: n }, (_, i) => [s16(o + i * 4), s16(o + i * 4 + 2)]), box = (o) => [s16(o + 6), s16(o + 4), s16(o + 2), s16(o)], S = () => B.s;
  for (const [f, p, end] of E) switch (f) {
    case 0x1e: B.save(); break; case 0x127: B.back(s16(p)); break;
    case 0x20b: org = [s16(p + 2), s16(p)]; map(); break; case 0x20c: ext = [s16(p + 2), s16(p)]; map(); break; case 0x20f: org = [org[0] + s16(p + 2), org[1] + s16(p)]; map(); break;
    case 0x410: { const [yd, yn, xd, xn] = [0, 2, 4, 6].map((q) => s16(p + q)); ext = [ext[0] * xn / (xd || 1), ext[1] * yn / (yd || 1)]; map(); break; }
    case 0x201: S().bk = u32(p) & 0xffffff; break; case 0x209: S().tc = u32(p) & 0xffffff; break; case 0x102: S().clear = u16(p) === 1; break; case 0x104: S().rop = u16(p); break; case 0x106: S().even = u16(p) !== 2; break; case 0x12e: S().al = u16(p); break;
    case 0x2fa: put({ pen: { st: u16(p), w: Math.abs(s16(p + 2)), c: u32(p + 6) & 0xffffff } }); break;
    case 0x2fc: put({ brush: { st: u16(p), c: u32(p + 2) & 0xffffff, h: u16(p + 6) } }); break;
    case 0x2fb: { let e = p + 18; while (e < end && e < p + 50 && b[e]) e++; put({ font: { h: s16(p), w: s16(p + 2), esc: s16(p + 4), bold: s16(p + 8) > 550, it: !!b[p + 10], u: !!b[p + 11], k: !!b[p + 12], set: b[p + 13], face: new TextDecoder('windows-1252').decode(b.subarray(p + 18, e)) || 'Arial' } }); break; }
    case 0x142: put({ brush: { st: 3, c: 0, pic: await dib(b.subarray(p + 4, end)) } }); break; case 0xf7: case 0x6ff: case 0x1f9: case 0xf8: case 0x2fd: case 0x6fe: put({}); break;
    case 0x12d: { const o = O[u16(p)]; if (o) Object.assign(S(), o); break; } case 0x1f0: O[u16(p)] = undefined; break;
    case 0x214: B.move(s16(p + 2), s16(p)); break; case 0x213: B.lines([[s16(p + 2), s16(p)]]); break; case 0x324: B.poly(pts(p + 2, u16(p)), true); break; case 0x325: B.poly(pts(p + 2, u16(p)), false); break;
    case 0x538: { const n = u16(p), N = Array.from({ length: n }, (_, i) => u16(p + 2 + i * 2)); let o = p + 2 + n * 2; const Q = N.map((c) => { const q = pts(o, c); o += c * 4; return q; }); B.fig((d) => { for (const q of Q) { q.forEach((v, i) => (i ? d.lineTo(...B.at(...v)) : d.moveTo(...B.at(...v)))); d.closePath(); } }); break; }
    case 0x41b: B.rect(...box(p)); break; case 0x418: B.oval(...box(p)); break; case 0x61c: B.round(...box(p + 4), s16(p + 2), s16(p)); break;
    case 0x817: case 0x81a: case 0x830: B.arc({ 0x817: 'arc', 0x81a: 'pie', 0x830: 'chord' }[f], box(p + 8), [s16(p + 6), s16(p + 4)], [s16(p + 2), s16(p)]); break;
    case 0x41f: { const [x, y] = B.at(s16(p + 6), s16(p + 4)); B.on((g) => { g.fillStyle = rgb(u32(p)); g.fillRect(x, y, Math.max(1, B.k), Math.max(1, B.k)); }); break; }
    case 0x521: { const n = u16(p), o = p + 2 + n + (n & 1); B.text(B.words(b.subarray(p + 2, p + 2 + n)), s16(o + 2), s16(o)); break; }
    case 0xa32: { const n = u16(p + 4), op = u16(p + 6); let o = p + 8, R = null; if (op & 6) { R = [0, 2, 4, 6].map((q) => s16(o + q)); o += 8; } const t = b.subarray(o, o + n); o += n + (n & 1); B.text(B.words(t), s16(p + 2), s16(p), end - o >= n * 2 && n ? Array.from({ length: n }, (_, i) => s16(o + i * 2)) : null, op, R); break; }
    case 0x416: B.clip(B.box(...box(p))); break; case 0x415: B.cutOut(...box(p)); break;
    case 0x61d: B.fill(s16(p + 10), s16(p + 8), s16(p + 6), s16(p + 4), u32(p)); break;
    case 0xf43: { const q = [6, 8, 10, 12, 14, 16, 18, 20].map((o) => s16(p + o)), i = await dib(b.subarray(p + 22, end)); B.pic(i, [q[3], i.height - q[2] - q[0], q[1], q[0]], [q[7], q[6], q[5], q[4]], u32(p)); break; }
    case 0xb41: { const q = [4, 6, 8, 10, 12, 14, 16, 18].map((o) => s16(p + o)); if (end - p < 60) { B.fill(s16(p + 20), q[7], q[6], q[5], u32(p)); break; } const i = await dib(b.subarray(p + 20, end)); B.pic(i, [q[3], q[2], q[1], q[0]], [q[7], q[6], q[5], q[4]], u32(p)); break; }
    case 0x940: { const q = [4, 6, 8, 10, 12, 14, 16].map((o) => s16(p + o)); if (end - p < 50) { B.fill(q[6], q[5], q[4], q[3], u32(p)); break; } const i = await dib(b.subarray(p + 16, end)); B.pic(i, [q[1], q[0], q[3], q[2]], [q[5], q[4], q[3], q[2]], u32(p)); break; }
    case 0xd33: { const q = [2, 4, 6, 8, 10, 12, 14, 16].map((o) => s16(p + o)), i = await dib(b.subarray(p + 18, end)); B.pic(i, [q[3], i.height - q[2] - q[4], q[5], q[4]], [q[7], q[6], q[5], q[4]]); break; }
    case 0x922: case 0xb23: throw new Error('a bitmap of a device'); default: break; // (settings that change nothing here, and notes of other programs)
  }
  return B.c;
}
async function emf(b, V, side) {
  const s32 = (o) => V.getInt32(o, true), u32 = (o) => V.getUint32(o, true), s16 = (o) => V.getInt16(o, true), f32 = (o) => V.getFloat32(o, true), R4 = (o) => [s32(o), s32(o + 4), s32(o + 8), s32(o + 12)], FR = R4(24), dev = [s32(72), s32(76)], mm = [s32(80) || 320, s32(84) || 240], ppm = [dev[0] / mm[0], dev[1] / mm[1]]; let fr = [FR[0] / 100 * ppm[0], FR[1] / 100 * ppm[1], FR[2] / 100 * ppm[0], FR[3] / 100 * ppm[1]]; if (!(fr[2] > fr[0] && fr[3] > fr[1])) { fr = R4(8); fr[2]++; fr[3]++; } if (!(fr[2] > fr[0] && fr[3] > fr[1])) return canvas(1, 1); // (an empty one)
  const w0 = fr[2] - fr[0], h0 = fr[3] - fr[1], z = side / Math.max(w0, h0), B = new Board(canvas(w0 * z, h0 * z)), O = new Map(), S = () => B.s, base = new DOMMatrix([z, 0, 0, z, -fr[0] * z, -fr[1] * z]);
  let T = { mode: 1, wo: [0, 0], we: [1, 1], vo: [0, 0], ve: [1, 1], w: new DOMMatrix() }, cw = false; const xf = (o) => new DOMMatrix([0, 4, 8, 12, 16, 20].map((q) => f32(o + q)));
  const map = (n) => { T = { ...T, ...n }; let sx = 1, sy = 1; const u = { 2: .1, 3: .01, 4: .254, 5: .0254, 6: 25.4 / 1440 }[T.mode]; if (u) { sx = u * ppm[0]; sy = -u * ppm[1]; } else if (T.mode > 6) { sx = T.ve[0] / (T.we[0] || 1); sy = T.ve[1] / (T.we[1] || 1); if (T.mode === 7) { const m = Math.min(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx) * m; sy = Math.sign(sy) * m; } } B.M = base.multiply(new DOMMatrix([sx, 0, 0, sy, T.vo[0] - T.wo[0] * sx, T.vo[1] - T.wo[1] * sy])).multiply(T.w); }; map({}); B.more = { get: () => T, set: (t) => { T = t; } };
  const P16 = (o, n) => Array.from({ length: n }, (_, i) => [s16(o + i * 4), s16(o + i * 4 + 2)]), P32 = (o, n) => Array.from({ length: n }, (_, i) => [s32(o + i * 8), s32(o + i * 8 + 4)]), bmp = (p, bi, n, a) => dib(b.subarray(p + u32(p + bi), p + u32(p + bi) + u32(p + bi + 4)), b.subarray(p + u32(p + bi + 8), p + u32(p + bi + 8) + u32(p + bi + 12)), a);
  const region = (o, n) => { const p = new Path2D(), c = u32(o + 8); for (let i = 0; i < c && 32 + i * 16 + 16 <= n; i++) { const [l, t, r, d] = R4(o + 32 + i * 16), [x, y] = [(l - fr[0]) * z, (t - fr[1]) * z]; p.rect(x, y, (r - l) * z, (d - t) * z); } return p; };
  let any = false, plus = false; // (drawn anything at all; the newer kind of commands is in it)
  for (let p = u32(4), t, n; p + 8 <= b.length; p += n) {
    t = u32(p); n = u32(p + 4); if (n < 8 || p + n > b.length || t === 14) break; const at = p + 8; if (t >= 2 && t <= 8 || t >= 41 && t <= 47 || t === 54 || t >= 62 && t <= 64 || t >= 71 && t <= 97 && t !== 75 && t !== 82 && t !== 95 || t > 113) any = true;
    switch (t) {
      case 2: case 85: case 3: case 86: case 4: case 87: { const q = (t < 80 ? P32 : P16)(p + 28, u32(p + 24)); if (t === 2 || t === 85) B.bezier(q); else B.poly(q, t === 3 || t === 86); break; }
      case 5: case 88: B.bezier((t < 80 ? P32 : P16)(p + 28, u32(p + 24)), true); break; case 6: case 89: B.lines((t < 80 ? P32 : P16)(p + 28, u32(p + 24))); break;
      case 7: case 8: case 90: case 91: { const c = u32(p + 24), cl = t === 8 || t === 91; let o = p + 32 + c * 4; const k = t < 80 ? 8 : 4, Q = Array.from({ length: c }, (_, i) => { const m = u32(p + 32 + i * 4), q = (k === 8 ? P32 : P16)(o, m); o += m * k; return q; }); B.fig((d) => { for (const q of Q) { q.forEach((v, i) => (i ? d.lineTo(...B.at(...v)) : d.moveTo(...B.at(...v)))); if (cl) d.closePath(); } }, cl); break; }
      case 9: map({ we: [s32(at), s32(at + 4)] }); break; case 10: map({ wo: [s32(at), s32(at + 4)] }); break; case 11: map({ ve: [s32(at), s32(at + 4)] }); break; case 12: map({ vo: [s32(at), s32(at + 4)] }); break; case 17: map({ mode: u32(at) }); break;
      case 31: case 32: { const k = t === 31 ? 've' : 'we', [a, c, d, e] = R4(at); map({ [k]: [T[k][0] * a / (c || 1), T[k][1] * d / (e || 1)] }); break; }
      case 35: map({ w: xf(at) }); break; case 36: { const m = u32(at + 24), q = xf(at); map({ w: m === 1 ? new DOMMatrix() : m === 2 ? T.w.multiply(q) : m === 3 ? q.multiply(T.w) : q }); break; }
      case 18: S().clear = u32(at) === 1; break; case 19: S().even = u32(at) !== 2; break; case 20: S().rop = u32(at); break; case 22: S().al = u32(at); break; case 24: S().tc = u32(at) & 0xffffff; break; case 25: S().bk = u32(at) & 0xffffff; break; case 57: cw = u32(at) === 2; break;
      case 27: B.move(s32(at), s32(at + 4)); break; case 54: B.lines([[s32(at), s32(at + 4)]]); break; case 29: B.cutOut(...R4(at)); break; case 30: B.clip(B.box(...R4(at))); break; case 33: B.save(); break; case 34: B.back(s32(at)); break;
      case 37: { const h = u32(at), o = h & 0x80000000 ? ((i) => (i >= 6 && i <= 8 || i === 19 ? { pen: STOCK[i] } : STOCK[i] ? { brush: STOCK[i] } : {}))(h & 0x7fffffff) : O.get(h); if (o) Object.assign(S(), o); break; } case 40: O.delete(u32(at)); break;
      case 38: O.set(u32(at), { pen: { st: u32(at + 4), w: Math.abs(s32(at + 8)), c: u32(at + 16) & 0xffffff } }); break; case 39: O.set(u32(at), { brush: { st: u32(at + 4), c: u32(at + 8) & 0xffffff, h: u32(at + 12) } }); break;
      case 95: { const st = u32(p + 28); O.set(u32(at), { pen: { st: u32(p + 36) === 1 ? 5 : st, w: st & 0x10000 ? u32(p + 32) : 0, c: u32(p + 40) & 0xffffff } }); break; }
      case 93: case 94: O.set(u32(at), { brush: { st: 3, c: 0, pic: await bmp(p, 16) } }); break;
      case 82: { let e = at + 32; while (e < at + 96 && e + 1 < p + n && (b[e] || b[e + 1])) e += 2; O.set(u32(at), { font: { h: s32(at + 4), w: s32(at + 8), esc: s32(at + 12), bold: s32(at + 20) > 550, it: !!b[at + 24], u: !!b[at + 25], k: !!b[at + 26], set: b[at + 27], face: new TextDecoder('utf-16le').decode(b.subarray(at + 32, e)) || 'Arial' } }); break; }
      case 42: B.oval(...R4(at)); break; case 43: B.rect(...R4(at)); break; case 44: B.round(...R4(at), s32(at + 16), s32(at + 20)); break;
      case 45: case 46: case 47: case 55: B.arc({ 45: 'arc', 46: 'chord', 47: 'pie', 55: 'arc' }[t], R4(at), [s32(at + 16), s32(at + 20)], [s32(at + 24), s32(at + 28)], cw, t === 55 && !!B.path); break;
      case 41: { const [x, y, r] = [s32(at), s32(at + 4), u32(at + 8)], a = -f32(at + 12) * RAD, w = -f32(at + 16) * RAD; B.lines([[x + r * Math.cos(a), y + r * Math.sin(a)]]); B.oval(x - r, y - r, x + r, y + r, a, w, 'arc', !!B.path); break; }
      case 15: { const [x, y] = B.at(s32(at), s32(at + 4)); B.on((g) => { g.fillStyle = rgb(u32(at + 8)); g.fillRect(x, y, Math.max(1, B.k), Math.max(1, B.k)); }); break; }
      case 59: B.path = new Path2D(); break; case 60: B.done = B.path; B.path = null; break; case 61: if (B.path) B.path.closePath(); break; case 68: B.path = B.done = null; break;
      case 62: case 63: case 64: if (B.done) B.ink(B.done, t < 64, t > 62); B.done = null; break; case 67: if (B.done) B.clip(B.done, S().even ? 'evenodd' : 'nonzero', u32(at) === 5); B.done = null; break;
      case 75: { const m = u32(at + 4); if (!u32(at)) S().clip = []; else if (m === 5 || m === 1) B.clip(region(p + 16, n - 16), 'nonzero', m === 5); break; }
      case 71: { const o = O.get(u32(p + 28)), q = region(p + 32, n - 32); if (o && o.brush) B.on((g) => { const s = B.style(o.brush, g); if (s) { g.fillStyle = s; g.fill(q); } }); break; } case 74: { const q = region(p + 28, n - 28); B.on((g) => { const s = B.style(S().brush, g); if (s) { g.fillStyle = s; g.fill(q); } }); break; }
      case 76: case 77: case 114: case 116: { const [x, y, w, h] = R4(p + 24), rop = u32(p + 40); if (!u32(p + 88)) { if (t < 100) B.fill(x, y, w, h, rop); break; } const mixed = t === 114, i = await bmp(p, 84, n, mixed && !!(rop >>> 24)); B.pic(i, [s32(p + 44), s32(p + 48), t === 76 ? w : s32(p + 100), t === 76 ? h : s32(p + 104)], [x, y, w, h], t > 100 ? undefined : rop, mixed ? (rop >> 16 & 255) / 255 : 1); break; }
      case 81: { const i = await bmp(p, 48), [sx, sy, sw, sh] = R4(p + 32); B.pic(i, [sx, i.height - sy - sh, sw, sh], [s32(p + 24), s32(p + 28), s32(p + 72), s32(p + 76)], u32(p + 68)); break; }
      case 80: { const i = await bmp(p, 48), [sx, sy, sw, sh] = R4(p + 32); B.pic(i, [sx, i.height - sy - sh, sw, sh], [s32(p + 24), s32(p + 28), sw, sh]); break; }
      case 83: case 84: { const c = u32(p + 44), o = p + u32(p + 48), op = u32(p + 52), d = u32(p + 72); if (op & 0x10) throw new Error('letters by their number'); const s = !c ? '' : t === 84 ? new TextDecoder('utf-16le').decode(b.subarray(o, o + c * 2)) : B.words(b.subarray(o, o + c)), k = op & 0x2000 ? 8 : 4, sy = S().font.set === 2 && /^symbol$/i.test(S().font.face);
        B.text(t === 84 && sy ? [...s].map((q) => SYM[q.charCodeAt(0) & 255] || q).join('') : s, s32(p + 36), s32(p + 40), d && c && d + c * k <= n ? Array.from({ length: c }, (_, i) => s32(p + d + i * k)) : null, op, R4(p + 56)); break; }
      case 118: { const nv = u32(p + 24), nt = u32(p + 28), m = u32(p + 32); if (m > 1) throw new Error('a colour change in triangles'); const vx = (i) => { const o = p + 36 + i * 16; return { x: s32(o), y: s32(o + 4), c: `rgb(${b[o + 9]},${b[o + 11]},${b[o + 13]})` }; }; for (let i = 0; i < nt; i++) { const o = p + 36 + nv * 16 + i * 8, a = vx(u32(o)), c = vx(u32(o + 4)); B.on((g) => { const G = g.createLinearGradient(...B.at(a.x, a.y), ...(m ? B.at(a.x, c.y) : B.at(c.x, a.y))); G.addColorStop(0, a.c); G.addColorStop(1, c.c); g.fillStyle = G; g.fill(B.box(a.x, a.y, c.x, c.y)); }); } break; }
      case 70: if (n > 20 && u32(p + 12) === 0x2b464d45) plus = true; break;
      case 56: case 72: case 73: case 78: case 79: case 92: case 96: case 97: throw new Error('command ' + t); default: break; // (settings that change nothing here)
    }
  }
  if (plus && !any) throw new Error('only the newer kind of commands (EMF+)'); return B.c;
}

// TIFF: the first picture in it. 8 or 16 bits, grey, colour, with a palette or for printing (CMYK); plain, or packed as LZW, PackBits or Deflate
export async function drawTiff(b) {
  const V = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49; if (!(le || b[0] === 0x4d) || V.getUint16(2, le) !== 42) throw new Error('not such a file'); const u16 = (o) => V.getUint16(o, le), u32 = (o) => V.getUint32(o, le), T = new Map(), d = u32(4), SZ = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  for (let i = 0; i < u16(d); i++) { const o = d + 2 + i * 12, ty = u16(o + 2), n = u32(o + 4), q = (SZ[ty] || 1) * n > 4 ? u32(o + 8) : o + 8; if (n < 1e7) T.set(u16(o), Array.from({ length: n }, (_, j) => (ty === 3 ? u16(q + j * 2) : ty === 4 ? u32(q + j * 4) : b[q + j]))); }
  const g = (t, v) => (T.get(t) || [v])[0], W = g(256, 0), H = g(257, 0), bits = g(258, 1), pack = g(259, 1), ph = g(262, 1), S = g(277, 1), pre = g(317, 1), tiled = T.has(322), tw = tiled ? g(322) : W, th = tiled ? g(323) : Math.min(H, g(278, H)), at = T.get(tiled ? 324 : 273), len = T.get(tiled ? 325 : 279); if (!(W > 0 && H > 0 && W * H < 2e8 && at)) throw new Error('damaged'); if (!/^(8|16|1)$/.test(bits) || g(284, 1) === 2 && S > 1 || ph > 5 || !/^(1|5|8|32946|32773)$/.test(pack)) throw new Error('a rare kind');
  const I = new ImageData(W, H), D = I.data, B = bits >> 3, row = bits === 1 ? Math.ceil(tw * S / 8) : tw * S * B, pal = T.get(320), extra = S - (ph === 2 ? 3 : ph === 5 ? 4 : 1), kind = g(338, 0), across = Math.ceil(W / tw);
  for (let k = 0; k < at.length; k++) {
    const x0 = k % across * tw, y0 = Math.floor(k / across) * th; if (y0 >= H) break; const need = row * (tiled ? th : Math.min(th, H - y0)), raw = b.subarray(at[k], at[k] + (len ? len[k] : need)); let p = raw;
    if (pack === 32773) { p = new Uint8Array(need); for (let i = 0, o = 0; i < raw.length && o < need;) { const n = raw[i++]; if (n < 128) { p.set(raw.subarray(i, i + Math.min(n + 1, need - o)), o); i += n + 1; o += n + 1; } else if (n > 128) { p.fill(raw[i++], o, o + 257 - n); o += 257 - n; } } }
    else if (pack === 5) p = lzw(raw, need); else if (pack !== 1) p = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    if (pre === 2 && B) { p = p.slice(); const rd = (o) => (B === 1 ? p[o] : le ? p[o] | p[o + 1] << 8 : p[o] << 8 | p[o + 1]); for (let y = 0; (y + 1) * row <= p.length; y++) for (let i = S * B, o = y * row; i < row; i += B) { const v = rd(o + i) + rd(o + i - S * B); if (B === 1) p[o + i] = v; else { p[o + i + (le ? 0 : 1)] = v; p[o + i + (le ? 1 : 0)] = v >> 8; } } } else if (pre > 1) throw new Error('a rare kind');
    const hi = B === 2 && le ? 1 : 0; for (let y = 0; y < th && y0 + y < H; y++) for (let x = 0; x < tw && x0 + x < W; x++) { const o = ((y0 + y) * W + x0 + x) * 4, c = (i) => (bits === 1 ? (p[y * row + (x * S + i >> 3)] >> (7 - (x * S + i & 7)) & 1) * 255 : p[y * row + (x * S + i) * B + hi]); let R, G, L; if (ph === 2) [R, G, L] = [c(0), c(1), c(2)]; else if (ph === 3 && pal) { const n = 1 << bits, v = bits === 1 ? c(0) & 1 : c(0); [R, G, L] = [pal[v] >> 8, pal[v + n] >> 8, pal[v + 2 * n] >> 8]; } else if (ph === 5) { const K = 255 - c(3); [R, G, L] = [0, 1, 2].map((i) => (255 - c(i)) * K / 255); } else R = G = L = ph === 0 ? 255 - c(0) : c(0);
      const a = extra && kind ? c(S - extra) : 255, m = kind === 1 && a ? 255 / a : 1; D[o] = R * m; D[o + 1] = G * m; D[o + 2] = L * m; D[o + 3] = a; }
  }
  return createImageBitmap(I);
}
function lzw(s, need) {
  const o = new Uint8Array(need), P = new Uint16Array(4097), C = new Uint8Array(4097), N = new Uint16Array(4097); let n = 0, w = 9, next = 258, was = -1, buf = 0, have = 0, i = 0; for (let k = 0; k < 256; k++) { C[k] = k; N[k] = 1; }
  while (n < need) { while (have < w && i < s.length) { buf = (buf << 8 | s[i++]) & 0xffffff; have += 8; } if (have < w) break; const c = buf >> (have - w) & (1 << w) - 1; have -= w; if (c === 257) break; if (c === 256) { w = 9; next = 258; was = -1; continue; } if (c > next || c >= 256 && c < 258) break;
    let q = c === next ? was : c; if (q < 0) break; const l = N[q] + (c === next ? 1 : 0); let e = n + N[q] - 1; while (q >= 0) { if (e < need) o[e] = C[q]; e--; if (N[q] === 1) break; q = P[q]; } if (c === next && n + l - 1 < need) o[n + l - 1] = o[n]; if (was >= 0 && next < 4096) { P[next] = was; C[next] = o[n]; N[next] = N[was] + 1; next++; if (next + 1 >= 1 << w && w < 12) w++; } n += l; was = c; } return o;
}
