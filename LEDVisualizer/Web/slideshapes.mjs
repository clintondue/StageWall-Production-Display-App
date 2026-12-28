// The shapes of a presentation, for StageWall's slide renderer (slideplayer.mjs). Copyright (C) 2026 Clinton Due.
// shape(name, w, h, adj) → {paths: [{d: Path2D, fill, stroke}], box: [l, t, r, b] where its text goes, ends: [first, last] for arrow heads}
// or null: a shape that isn't known here. adj: the yellow handles of the file, {adj1: 50000, …}. w and h in any unit.

const RAD = Math.PI / 180;
// a pen that also knows where a line begins and ends, and which way it goes there
export class Pen {
  constructor() { this.d = new Path2D(); this.x = this.y = this.x0 = this.y0 = 0; this.pts = []; this.closed = false; }
  M(x, y) { this.d.moveTo(x, y); this.x = this.x0 = x; this.y = this.y0 = y; this.pts.push([x, y]); return this; }
  L(...q) { for (let i = 0; i < q.length; i += 2) { this.d.lineTo(q[i], q[i + 1]); this.x = q[i]; this.y = q[i + 1]; this.pts.push([this.x, this.y]); } return this; }
  C(a, b, c, d, x, y) { this.d.bezierCurveTo(a, b, c, d, x, y); this.pts.push([a, b], [c, d], [x, y]); this.x = x; this.y = y; return this; }
  Q(a, b, x, y) { this.d.quadraticCurveTo(a, b, x, y); this.pts.push([a, b], [x, y]); this.x = x; this.y = y; return this; }
  // an arc of an ellipse from here on: radii, the angle it starts at and how far it goes (degrees, clockwise)
  A(rx, ry, a, s) {
    if (!(rx > 0 && ry > 0)) return this; const e = (d) => { const t = Math.atan2(rx * Math.sin(d * RAD), ry * Math.cos(d * RAD)); return t; }; // (angles in the file are as seen, not of the circle behind the ellipse)
    const t0 = e(a); let t1 = e(a + s); if (s > 0) while (t1 <= t0 + 1e-9) t1 += 2 * Math.PI; else while (t1 >= t0 - 1e-9) t1 -= 2 * Math.PI; if (Math.abs(s) >= 360) t1 = t0 + Math.sign(s) * 2 * Math.PI;
    const cx = this.x - rx * Math.cos(t0), cy = this.y - ry * Math.sin(t0); this.d.ellipse(cx, cy, rx, ry, 0, t0, t1, s < 0);
    for (let i = 1; i <= 8; i++) { const t = t0 + (t1 - t0) * i / 8; this.pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } [this.x, this.y] = this.pts[this.pts.length - 1]; return this;
  }
  Z() { this.d.closePath(); this.x = this.x0; this.y = this.y0; this.closed = true; return this; }
}
const pen = () => new Pen(), poly = (...q) => pen().M(q[0], q[1]).L(...q.slice(2)).Z(), rect = (x, y, w, h) => poly(x, y, x + w, y, x + w, y + h, x, y + h);
const oval = (x, y, w, h) => pen().M(x, y + h / 2).A(w / 2, h / 2, 180, 360).Z();
// a rectangle with corners of its own: r > 0 round, r < 0 cut off
function corners(w, h, a, b, c, d) {
  const p = pen(), R = Math.abs; p.M(R(a), 0).L(w - R(b), 0); if (b > 0) p.A(b, b, 270, 90); else p.L(w, -b); p.L(w, h - R(c)); if (c > 0) p.A(c, c, 0, 90); else p.L(w + c, h); p.L(R(d), h); if (d > 0) p.A(d, d, 90, 90); else p.L(0, h + d); p.L(0, R(a)); if (a > 0) p.A(a, a, 180, 90); return p.Z();
}
// a star of n points: inner radius k (0…1 of the outer one), stretched by hf and vf
function star(w, h, n, k, hf = 1, vf = 1) { const q = [], cx = w / 2, cy = h / 2 * vf, rx = w / 2 * hf, ry = h / 2 * vf; for (let i = 0; i < 2 * n; i++) { const t = (-90 + i * 180 / n) * RAD, f = i % 2 ? k : 1; q.push(cx + rx * f * Math.cos(t), cy + ry * f * Math.sin(t)); } return poly(...q); }
const ngon = (w, h, n, turn, hf = 1, vf = 1) => { const q = []; for (let i = 0; i < n; i++) { const t = (turn + i * 360 / n) * RAD; q.push(w / 2 + w / 2 * hf * Math.cos(t), h / 2 * vf + h / 2 * vf * Math.sin(t)); } return poly(...q); };
const flipX = (w, q) => q.map((v, i) => (i % 2 ? v : w - v)), swap = (q) => q.map((v, i) => (i % 2 ? q[i - 1] : q[i + 1])); // mirrored; x and y changed over

// name: [what its handles are when the file doesn't say, (w, h, handles 0…1, short side) => a pen, or {p: [pens or {p, fill, stroke}], box}]
const open = (p, more) => ({ p: [{ p, fill: 'none' }], ...more }), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const arrow = (w, h, a, b, s) => { const x = w - Math.min(w, s * b), y = h * clamp(a, 0, 1) / 2; return [0, h / 2 - y, x, h / 2 - y, x, 0, w, h / 2, x, h, x, h / 2 + y, 0, h / 2 + y]; };
const callout = (w, h, a, b) => [w / 2 + w * a, h / 2 + h * b]; // the point of a speech bubble
const T = {
  rect: [[], (w, h) => rect(0, 0, w, h)],
  roundRect: [[16667], (w, h, [a], s) => { const r = s * clamp(a, 0, .5), i = r * .29289; return { p: [r ? corners(w, h, r, r, r, r) : rect(0, 0, w, h)], box: [i, i, w - i, h - i] }; }],
  round1Rect: [[16667], (w, h, [a], s) => corners(w, h, 0, s * clamp(a, 0, .5), 0, 0)],
  round2SameRect: [[16667, 0], (w, h, [a, b], s) => corners(w, h, s * clamp(a, 0, .5), s * clamp(a, 0, .5), s * clamp(b, 0, .5), s * clamp(b, 0, .5))],
  round2DiagRect: [[16667, 0], (w, h, [a, b], s) => corners(w, h, s * clamp(a, 0, .5), s * clamp(b, 0, .5), s * clamp(a, 0, .5), s * clamp(b, 0, .5))],
  snip1Rect: [[16667], (w, h, [a], s) => corners(w, h, 0, -s * clamp(a, 0, .5), 0, 0)],
  snip2SameRect: [[16667, 0], (w, h, [a, b], s) => corners(w, h, -s * clamp(a, 0, .5), -s * clamp(a, 0, .5), -s * clamp(b, 0, .5), -s * clamp(b, 0, .5))],
  snip2DiagRect: [[0, 16667], (w, h, [a, b], s) => corners(w, h, -s * clamp(a, 0, .5), -s * clamp(b, 0, .5), -s * clamp(a, 0, .5), -s * clamp(b, 0, .5))],
  snipRoundRect: [[16667, 16667], (w, h, [a, b], s) => corners(w, h, s * clamp(a, 0, .5), -s * clamp(b, 0, .5), 0, 0)],
  ellipse: [[], (w, h) => ({ p: [oval(0, 0, w, h)], box: [w * .14645, h * .14645, w * .85355, h * .85355] })],
  triangle: [[50000], (w, h, [a]) => ({ p: [poly(0, h, w * a, 0, w, h)], box: [w * a / 2, h / 2, w * a / 2 + w / 2, h] })],
  rtTriangle: [[], (w, h) => ({ p: [poly(0, h, 0, 0, w, h)], box: [w / 12, h * 7 / 12, w * 7 / 12, h * 11 / 12] })],
  diamond: [[], (w, h) => ({ p: [poly(0, h / 2, w / 2, 0, w, h / 2, w / 2, h)], box: [w / 4, h / 4, w * .75, h * .75] })],
  parallelogram: [[25000], (w, h, [a], s) => { const x = Math.min(w, s * a); return { p: [poly(0, h, x, 0, w, 0, w - x, h)], box: [x / 2, 0, w - x / 2, h] }; }],
  trapezoid: [[25000], (w, h, [a], s) => { const x = Math.min(w / 2, s * a); return { p: [poly(0, h, x, 0, w - x, 0, w, h)], box: [x * .67, h * .1, w - x * .67, h] }; }],
  hexagon: [[25000, 115470], (w, h, [a, v], s) => { const x = Math.min(w / 2, s * a), y = h / 2 * v * Math.sin(60 * RAD); return { p: [poly(0, h / 2, x, h / 2 - y, w - x, h / 2 - y, w, h / 2, w - x, h / 2 + y, x, h / 2 + y)], box: [x / 2, h * .1, w - x / 2, h * .9] }; }],
  octagon: [[29289], (w, h, [a], s) => { const c = -s * clamp(a, 0, .5); return corners(w, h, c, c, c, c); }],
  pentagon: [[105146, 110557], (w, h, [hf, vf]) => ngon(w, h, 5, -90, hf, vf)], heptagon: [[102572, 105210], (w, h, [hf, vf]) => ngon(w, h, 7, -90, hf, vf)], decagon: [[105146], (w, h, [vf]) => { const p = ngon(w, h, 10, 0); return p; }], dodecagon: [[], (w, h) => ngon(w, h, 12, 15, 1.0353, 1.0353)],
  plus: [[25000], (w, h, [a], s) => { const c = s * clamp(a, 0, .5); return { p: [poly(0, c, c, c, c, 0, w - c, 0, w - c, c, w, c, w, h - c, w - c, h - c, w - c, h, c, h, c, h - c, 0, h - c)], box: a < .25 ? [c, c, w - c, h - c] : [0, c, w, h - c] }; }],
  star4: [[12500], (w, h, [a]) => star(w, h, 4, a * 2)], star5: [[19098, 105146, 110557], (w, h, [a, hf, vf]) => ({ p: [star(w, h, 5, a * 2, hf, vf)], box: [w * .3, h * .38, w * .7, h * .76] })], star6: [[28868, 115470], (w, h, [a, hf]) => star(w, h, 6, a * 2, hf)], star7: [[34601, 102572, 105210], (w, h, [a, hf, vf]) => star(w, h, 7, a * 2, hf, vf)],
  star8: [[37500], (w, h, [a]) => star(w, h, 8, a * 2)], star10: [[42533, 105146], (w, h, [a, hf]) => star(w, h, 10, a * 2, hf)], star12: [[37500], (w, h, [a]) => star(w, h, 12, a * 2)], star16: [[37500], (w, h, [a]) => star(w, h, 16, a * 2)], star24: [[37500], (w, h, [a]) => star(w, h, 24, a * 2)], star32: [[37500], (w, h, [a]) => star(w, h, 32, a * 2)],
  rightArrow: [[50000, 50000], (w, h, [a, b], s) => { const q = arrow(w, h, a, b, s); return { p: [poly(...q)], box: [0, q[1], w - (w - q[2]) * (1 - a), h - q[1]] }; }],
  leftArrow: [[50000, 50000], (w, h, [a, b], s) => { const q = arrow(w, h, a, b, s); return { p: [poly(...flipX(w, q))], box: [(w - q[2]) * (1 - a), q[1], w, h - q[1]] }; }],
  downArrow: [[50000, 50000], (w, h, [a, b], s) => { const q = arrow(h, w, a, b, s); return { p: [poly(...swap(q))], box: [q[1], 0, w - q[1], h - (h - q[2]) * (1 - a)] }; }],
  upArrow: [[50000, 50000], (w, h, [a, b], s) => { const q = arrow(h, w, a, b, s); return { p: [poly(...swap(flipX(h, q)))], box: [q[1], (h - q[2]) * (1 - a), w - q[1], h] }; }],
  leftRightArrow: [[50000, 50000], (w, h, [a, b], s) => { const x = Math.min(w / 2, s * b), y = h * a / 2, m = h / 2; return { p: [poly(0, m, x, 0, x, m - y, w - x, m - y, w - x, 0, w, m, w - x, h, w - x, m + y, x, m + y, x, h)], box: [x * (1 - a), m - y, w - x * (1 - a), m + y] }; }],
  upDownArrow: [[50000, 50000], (w, h, [a, b], s) => { const y = Math.min(h / 2, s * b), x = w * a / 2, m = w / 2; return { p: [poly(m, 0, w, y, m + x, y, m + x, h - y, w, h - y, m, h, 0, h - y, m - x, h - y, m - x, y, 0, y)], box: [m - x, y * (1 - a), m + x, h - y * (1 - a)] }; }],
  notchedRightArrow: [[50000, 50000], (w, h, [a, b], s) => { const q = arrow(w, h, a, b, s), n = (w - q[2]) * a; return { p: [poly(...q, n, h / 2)], box: [n, q[1], w - (w - q[2]) * (1 - a), h - q[1]] }; }],
  chevron: [[50000], (w, h, [a], s) => { const x = Math.min(w, s * a); return { p: [poly(0, 0, w - x, 0, w, h / 2, w - x, h, 0, h, x, h / 2)], box: w > 2 * x ? [x, 0, w - x, h] : [0, 0, w, h] }; }],
  homePlate: [[50000], (w, h, [a], s) => { const x = Math.min(w, s * a); return { p: [poly(0, 0, w - x, 0, w, h / 2, w - x, h, 0, h)], box: [0, 0, w - x / 2, h] }; }],
  line: [[], (w, h) => open(pen().M(0, 0).L(w, h))], straightConnector1: [[], (w, h) => open(pen().M(0, 0).L(w, h))],
  bentConnector2: [[], (w, h) => open(pen().M(0, 0).L(w, 0, w, h))], bentConnector3: [[50000], (w, h, [a]) => open(pen().M(0, 0).L(w * a, 0, w * a, h, w, h))],
  bentConnector4: [[50000, 50000], (w, h, [a, b]) => open(pen().M(0, 0).L(w * a, 0, w * a, h * b, w, h * b, w, h))], bentConnector5: [[50000, 50000, 50000], (w, h, [a, b, c]) => open(pen().M(0, 0).L(w * a, 0, w * a, h * b, w * c, h * b, w * c, h, w, h))],
  curvedConnector2: [[], (w, h) => open(pen().M(0, 0).C(w / 2, 0, w, h / 2, w, h))], curvedConnector3: [[50000], (w, h, [a]) => open(pen().M(0, 0).C(w * a / 2, 0, w * a, h / 4, w * a, h / 2).C(w * a, h * .75, w * (1 + a) / 2, h, w, h))],
  arc: [[270 * 6e4, 0], (w, h, _a, _s, [a, b]) => { const s = ((b - a) / 6e4 % 360 + 360) % 360 || 360, at = around(w, h, a / 6e4); return { p: [{ p: pen().M(...at).A(w / 2, h / 2, a / 6e4, s).L(w / 2, h / 2).Z(), stroke: false }, { p: pen().M(...at).A(w / 2, h / 2, a / 6e4, s), fill: 'none' }] }; }],
  pie: [[0, 270 * 6e4], (w, h, _a, _s, [a, b]) => pen().M(...around(w, h, a / 6e4)).A(w / 2, h / 2, a / 6e4, ((b - a) / 6e4 % 360 + 360) % 360 || 360).L(w / 2, h / 2).Z()],
  chord: [[45 * 6e4, 270 * 6e4], (w, h, _a, _s, [a, b]) => pen().M(...around(w, h, a / 6e4)).A(w / 2, h / 2, a / 6e4, ((b - a) / 6e4 % 360 + 360) % 360 || 360).Z()],
  blockArc: [[180 * 6e4, 0, 25000], (w, h, _a, s, [a, b, c]) => { const t = s * clamp(c / 1e5, 0, .5), A = a / 6e4, B = b / 6e4, n = ((B - A) % 360 + 360) % 360 || 360, q = around(w - 2 * t, h - 2 * t, B); return pen().M(...around(w, h, A)).A(w / 2, h / 2, A, n).L(q[0] + t, q[1] + t).A(w / 2 - t, h / 2 - t, B, -n).Z(); }],
  donut: [[25000], (w, h, [a], s) => { const t = s * clamp(a, 0, .5), p = oval(0, 0, w, h); p.M(t, h / 2).A(w / 2 - t, h / 2 - t, 180, -360).Z(); return { p: [p], box: [w * .14645, h * .14645, w * .85355, h * .85355] }; }],
  noSmoking: [[18750], (w, h, [a], s) => { const t = s * clamp(a, 0, .5), p = oval(0, 0, w, h), rx = w / 2 - t, ry = h / 2 - t, k = Math.atan2(h, w) / RAD, o = Math.asin(Math.min(1, t / 2 / Math.min(rx, ry))) / RAD; for (const d of [k + o, k + 180 + o]) { const q = around(2 * rx, 2 * ry, d); p.M(q[0] + t, q[1] + t).A(rx, ry, d, 180 - 2 * o).Z(); } return { p: [{ p, rule: 'evenodd' }] }; }],
  frame: [[12500], (w, h, [a], s) => { const t = s * clamp(a, 0, .5), p = rect(0, 0, w, h); p.M(t, t).L(t, h - t, w - t, h - t, w - t, t).Z(); return { p: [p], box: [t, t, w - t, h - t] }; }],
  halfFrame: [[33333, 33333], (w, h, [a, b], s) => { const x = s * b, y = s * a; return poly(0, 0, w, 0, w - y * w / h, y, x, y, x, h - x * h / w, 0, h); }],
  corner: [[50000, 50000], (w, h, [a, b], s) => ({ p: [poly(0, 0, s * b, 0, s * b, h - s * a, w, h - s * a, w, h, 0, h)], box: [0, h - s * a, w, h] })], diagStripe: [[50000], (w, h, [a]) => poly(0, h * a, w * a, 0, w, 0, 0, h)],
  can: [[25000], (w, h, [a], s) => { const r = Math.min(h / 2, s * a / 2); return { p: [{ p: pen().M(0, r).A(w / 2, r, 180, -180).L(w, h - r).A(w / 2, r, 0, 180).Z(), stroke: false }, { p: oval(0, 0, w, 2 * r), fill: 'lighten', stroke: false }, { p: pen().M(w, r).A(w / 2, r, 0, 180).A(w / 2, r, 180, 180).L(w, h - r).A(w / 2, r, 0, 180).L(0, r), fill: 'none' }], box: [0, 2 * r, w, h - r] }; }],
  cube: [[25000], (w, h, [a], s) => { const c = s * clamp(a, 0, 1); return { p: [{ p: rect(0, c, w - c, h - c), stroke: false }, { p: poly(w - c, c, w, 0, w, h - c, w - c, h), fill: 'darkenLess', stroke: false }, { p: poly(0, c, c, 0, w, 0, w - c, c), fill: 'lightenLess', stroke: false }, { p: pen().M(0, c).L(c, 0, w, 0, w, h - c, w - c, h, 0, h).Z().M(0, c).L(w - c, c, w, 0).M(w - c, c).L(w - c, h), fill: 'none' }], box: [0, c, w - c, h] }; }],
  foldedCorner: [[16667], (w, h, [a], s) => { const c = s * clamp(a, 0, .5); return { p: [{ p: poly(0, 0, w, 0, w, h - c, w - c, h, 0, h), stroke: false }, { p: poly(w - c, h, w - c * .8, h - c * .8, w, h - c), fill: 'darkenLess', stroke: false }, { p: pen().M(w - c, h).L(w - c * .8, h - c * .8, w, h - c, w - c, h, 0, h, 0, 0, w, 0, w, h - c), fill: 'none' }], box: [0, 0, w, h - c] }; }],
  plaque: [[16667], (w, h, [a], s) => { const r = s * clamp(a, 0, .5); return { p: [pen().M(0, r).A(r, r, 90, -90).L(w - r, 0).A(r, r, 180, -90).L(w, h - r).A(r, r, 270, -90).L(r, h).A(r, r, 0, -90).Z()], box: [r * .7, r * .7, w - r * .7, h - r * .7] }; }],
  teardrop: [[100000], (w, h, [a]) => pen().M(0, h / 2).A(w / 2, h / 2, 180, 90).Q(w * (.5 + a / 4), 0, w / 2 + w / 2 * a, h / 2 - h / 2 * a).Q(w, h * (.5 - a / 4), w, h / 2).A(w / 2, h / 2, 0, 90).A(w / 2, h / 2, 90, 90).Z()],
  heart: [[], (w, h) => ({ p: [pen().M(w / 2, h / 4).C(w * .7083, -h / 3, w * 1.5208, h / 4, w / 2, h).C(-w * .5208, h / 4, w * .2917, -h / 3, w / 2, h / 4).Z()], box: [w / 6, h / 4, w * 5 / 6, h * 2 / 3] })],
  sun: [[25000], (w, h, [a]) => { const p = oval(w * a, h * a, w * (1 - 2 * a), h * (1 - 2 * a)); for (let i = 0; i < 8; i++) { const t = i * 45, k = .5 - a + (a - .125) * 0 + .035, q = (r, d) => [w / 2 + w * r * Math.cos((t + d) * RAD), h / 2 + h * r * Math.sin((t + d) * RAD)]; p.M(...q(.5, 0)).L(...q(k + .02, 14), ...q(k + .02, -14)).Z(); } return p; }],
  moon: [[50000], (w, h, [a]) => pen().M(w, h).A(w, h / 2, 90, 180).A(w * (1 - a) + (w * a) ** 2 / w * 0, h / 2, 270, -180).Z()],
  lightningBolt: [[], (w, h) => { const q = [8472, 0, 12860, 6080, 11050, 6797, 16577, 12007, 14767, 12877, 21600, 21600, 10012, 14915, 12222, 13987, 5022, 9705, 7602, 8382, 0, 3890]; return poly(...q.map((v, i) => v / 21600 * (i % 2 ? h : w))); }],
  smileyFace: [[4653], (w, h, [a]) => ({ p: [{ p: oval(0, 0, w, h), stroke: false }, { p: oval(w * .2885, h * .2989, w * .1042, h * .1042).M(w * .6074, h * .351).A(w * .0521, h * .0521, 180, 360).Z(), fill: 'darkenLess' }, { p: pen().M(w * .23, h * (.7655 - a)).Q(w / 2, h * (.7655 + 3 * a), w * .77, h * (.7655 - a)), fill: 'none' }, { p: oval(0, 0, w, h), fill: 'none' }], box: [w * .14645, h * .14645, w * .85355, h * .85355] })],
  cloud: [[], (w, h) => { const B = [[.32, .22, .2, .22], [.55, .17, .17, .17], [.76, .2, .16, .19], [.87, .42, .13, .19], [.82, .67, .16, .2], [.6, .8, .18, .19], [.38, .8, .18, .18], [.18, .72, .15, .17], [.12, .48, .12, .17]], D = new DOMMatrix(), p = pen(), n = 9, at = (i) => { const [ax, ay] = B[i], [bx, by] = B[(i + 1) % n], mx = (ax + bx) / 2 - .5, my = (ay + by) / 2 - .48, k = 1.12; return [w * (.5 + mx * k), h * (.48 + my * k)]; };
    p.M(...at(n - 1)); for (let i = 0; i < n; i++) { const [cx, cy, rx, ry] = B[i], q = at(i), a = Math.atan2(cy - .48, cx - .5), k = 1.75, s = .62; p.C(w * (cx + rx * k * Math.cos(a - s)), h * (cy + ry * k * Math.sin(a - s)), w * (cx + rx * k * Math.cos(a + s)), h * (cy + ry * k * Math.sin(a + s)), ...q); } return { p: [p.Z()], box: [w * .14, h * .16, w * .84, h * .8] }; }],
  wedgeRectCallout: [[-20833, 62500], (w, h, [a, b]) => ({ p: [bubble(w, h, a, b, 0)] })], wedgeRoundRectCallout: [[-20833, 62500, 16667], (w, h, [a, b, c], s) => ({ p: [bubble(w, h, a, b, s * clamp(c, 0, .5))], box: [s * c * .29, s * c * .29, w - s * c * .29, h - s * c * .29] })],
  wedgeEllipseCallout: [[-20833, 62500], (w, h, [a, b]) => { const [x, y] = callout(w, h, a, b), d = Math.atan2((y - h / 2) * w, (x - w / 2) * h) / RAD, v = (e) => Math.atan2(h * Math.sin(e * RAD), w * Math.cos(e * RAD)) / RAD, p0 = v(d + 11), q = around(w, h, p0); return { p: [Math.hypot(a, b) < .5 ? oval(0, 0, w, h) : pen().M(...q).A(w / 2, h / 2, p0, ((v(d - 11) - p0) % 360 + 360) % 360).L(x, y).Z()], box: [w * .14645, h * .14645, w * .85355, h * .85355] }; }],
  leftBracket: [[8333], (w, h, [a], s) => { const r = Math.min(h / 2, s * a), p = () => pen().M(w, h).A(w, r, 90, 90).L(0, r).A(w, r, 180, 90); return { p: [{ p: p().Z(), stroke: false }, { p: p(), fill: 'none' }] }; }],
  rightBracket: [[8333], (w, h, [a], s) => { const r = Math.min(h / 2, s * a), p = () => pen().M(0, 0).A(w, r, 270, 90).L(w, h - r).A(w, r, 0, 90); return { p: [{ p: p().Z(), stroke: false }, { p: p(), fill: 'none' }] }; }],
  leftBrace: [[8333, 50000], (w, h, [a, b], s) => brace(w, h, s * a, h * b, false)], rightBrace: [[8333, 50000], (w, h, [a, b], s) => brace(w, h, s * a, h * b, true)],
  bracketPair: [[16667], (w, h, [a], s) => { const r = s * clamp(a, 0, .5); return { p: [{ p: corners(w, h, r, r, r, r), stroke: false }, { p: pen().M(r, h).A(r, r, 90, 90).L(0, r).A(r, r, 180, 90).M(w - r, 0).A(r, r, 270, 90).L(w, h - r).A(r, r, 0, 90), fill: 'none' }], box: [r * .29, r * .29, w - r * .29, h - r * .29] }; }],
  mathPlus: [[23520], (w, h, [a], s) => { const x = w * .1325, y = h * .1325, t = s * a / 2, cx = w / 2, cy = h / 2; return poly(x, cy - t, cx - t, cy - t, cx - t, y, cx + t, y, cx + t, cy - t, w - x, cy - t, w - x, cy + t, cx + t, cy + t, cx + t, h - y, cx - t, h - y, cx - t, cy + t, x, cy + t); }],
  mathMinus: [[23520], (w, h, [a]) => rect(w * .1325, h / 2 - h * a / 2, w * .735, h * a)], mathEqual: [[23520, 11760], (w, h, [a, b]) => { const p = rect(w * .1325, h / 2 - h * b / 2 - h * a, w * .735, h * a), y = h / 2 + h * b / 2; p.M(w * .1325, y).L(w * .8675, y, w * .8675, y + h * a, w * .1325, y + h * a).Z(); return p; }],
  mathMultiply: [[23520], (w, h, [a], s) => { const k = Math.atan2(h, w), L = Math.hypot(w, h) * .51965 / 2 + 0, t = s * a / 2, q = [], cx = w / 2, cy = h / 2, u = [Math.cos(k), Math.sin(k)], m = t / Math.sin(k), n = t / Math.cos(k), e = (sx, sy) => { const X = u[0] * sx, Y = u[1] * sy; return [cx + X * L - -Y * t * 0 + -Y * t, cy + Y * L + X * t, cx + X * L + Y * t, cy + Y * L - X * t]; };
    const A = e(1, 1), B = e(1, -1), C = e(-1, -1), D = e(-1, 1); q.push(cx, cy - n, B[2], B[3], B[0], B[1], cx + m, cy, A[2], A[3], A[0], A[1], cx, cy + n, D[2], D[3], D[0], D[1], cx - m, cy, C[2], C[3], C[0], C[1]); return poly(...hull4(q, cx, cy)); }],
  flowChartPredefinedProcess: [[], (w, h) => ({ p: [{ p: rect(0, 0, w, h), stroke: false }, { p: rect(0, 0, w, h).M(w / 8, 0).L(w / 8, h).M(w * .875, 0).L(w * .875, h), fill: 'none' }], box: [w / 8, 0, w * .875, h] })],
  flowChartInternalStorage: [[], (w, h) => ({ p: [{ p: rect(0, 0, w, h), stroke: false }, { p: rect(0, 0, w, h).M(w / 8, 0).L(w / 8, h).M(0, h / 8).L(w, h / 8), fill: 'none' }], box: [w / 8, h / 8, w, h] })],
  flowChartInputOutput: [[], (w, h) => ({ p: [poly(0, h, w / 5, 0, w, 0, w * .8, h)], box: [w / 5, 0, w * .8, h] })], flowChartManualInput: [[], (w, h) => ({ p: [poly(0, h / 5, w, 0, w, h, 0, h)], box: [0, h / 5, w, h] })], flowChartManualOperation: [[], (w, h) => ({ p: [poly(0, 0, w, 0, w * .8, h, w / 5, h)], box: [w / 5, 0, w * .8, h] })],
  flowChartPreparation: [[], (w, h) => ({ p: [poly(0, h / 2, w / 5, 0, w * .8, 0, w, h / 2, w * .8, h, w / 5, h)], box: [w / 5, 0, w * .8, h] })], flowChartOffpageConnector: [[], (w, h) => ({ p: [poly(0, 0, w, 0, w, h * .8, w / 2, h, 0, h * .8)], box: [0, 0, w, h * .8] })],
  flowChartPunchedCard: [[], (w, h) => ({ p: [poly(0, h / 5, w / 5, 0, w, 0, w, h, 0, h)], box: [0, h / 5, w, h] })], flowChartMerge: [[], (w, h) => ({ p: [poly(0, 0, w, 0, w / 2, h)], box: [w / 4, 0, w * .75, h / 2] })], flowChartExtract: [[], (w, h) => ({ p: [poly(0, h, w / 2, 0, w, h)], box: [w / 4, h / 2, w * .75, h] })],
  flowChartCollate: [[], (w, h) => poly(0, 0, w, 0, w / 2, h / 2, w, h, 0, h, w / 2, h / 2)], flowChartTerminator: [[], (w, h) => ({ p: [pen().M(w * .16088, 0).L(w * .83912, 0).A(w * .16088, h / 2, 270, 180).L(w * .16088, h).A(w * .16088, h / 2, 90, 180).Z()], box: [w * .047, h * .146, w * .953, h * .854] })],
  flowChartDocument: [[], (w, h) => ({ p: [pen().M(0, 0).L(w, 0, w, h * .802).C(w / 2, h * .802, w / 2, h * 1.109, 0, h * .934).Z()], box: [0, 0, w, h * .802] })], flowChartDelay: [[], (w, h) => ({ p: [pen().M(0, 0).L(w / 2, 0).A(w / 2, h / 2, 270, 180).L(0, h).Z()], box: [0, h * .146, w * .854, h * .854] })],
  flowChartOnlineStorage: [[], (w, h) => ({ p: [pen().M(w / 6, 0).L(w, 0).A(w / 6, h / 2, 270, -180).L(w / 6, h).A(w / 6, h / 2, 90, 180).Z()], box: [w / 6, 0, w * 5 / 6, h] })], flowChartDisplay: [[], (w, h) => ({ p: [pen().M(0, h / 2).L(w / 6, 0, w * 5 / 6, 0).A(w / 6, h / 2, 270, 180).L(w / 6, h).Z()], box: [w / 6, 0, w * 5 / 6, h] })],
  flowChartMagneticDisk: [[], (w, h) => T.can[1](w, h, [h / 3 / Math.min(w, h)], Math.min(w, h))],
  flowChartOr: [[], (w, h) => ({ p: [{ p: oval(0, 0, w, h), stroke: false }, { p: oval(0, 0, w, h).M(w / 2, 0).L(w / 2, h).M(0, h / 2).L(w, h / 2), fill: 'none' }], box: [w * .14645, h * .14645, w * .85355, h * .85355] })],
  flowChartSummingJunction: [[], (w, h) => ({ p: [{ p: oval(0, 0, w, h), stroke: false }, { p: oval(0, 0, w, h).M(w * .14645, h * .14645).L(w * .85355, h * .85355).M(w * .85355, h * .14645).L(w * .14645, h * .85355), fill: 'none' }], box: [w * .14645, h * .14645, w * .85355, h * .85355] })],
};
for (const [a, b] of Object.entries({ flowChartProcess: 'rect', flowChartDecision: 'diamond', flowChartConnector: 'ellipse', flowChartAlternateProcess: 'roundRect', lineInv: 'line', actionButtonBlank: 'rect', can: 'can' })) if (a !== b) T[a] = T[b];
T.lineInv = [[], (w, h) => open(pen().M(0, h).L(w, 0))];
function around(w, h, d) { const t = Math.atan2(w * Math.sin(d * RAD), h * Math.cos(d * RAD)); return [w / 2 + w / 2 * Math.cos(t), h / 2 + h / 2 * Math.sin(t)]; }
function brace(w, h, r, y, right) {
  r = Math.min(r, y, h - y); const X = (v) => (right ? w - v : v), m = w / 2, run = (p) => { p.M(X(w), h); p.C(X(w * .72), h, X(m), h - r * .45, X(m), h - r).L(X(m), y + r).C(X(m), y + r * .45, X(w * .22), y, X(0), y).C(X(w * .22), y, X(m), y - r * .45, X(m), y - r).L(X(m), r).C(X(m), r * .45, X(w * .72), 0, X(w), 0); return p; };
  return { p: [{ p: run(pen()).Z(), stroke: false }, { p: run(pen()), fill: 'none' }] };
}
// a speech bubble: the point leaves the side it is nearest to
function bubble(w, h, a, b, r) {
  const [x, y] = callout(w, h, a, b), side = Math.abs(a) > Math.abs(b) ? (a > 0 ? 'r' : 'l') : b > 0 ? 'b' : 't', in_ = Math.abs(a) <= .5 && Math.abs(b) <= .5, X = a > 0 ? [w * 7 / 12, w * 5 / 6] : [w / 6, w * 5 / 12], Y = b > 0 ? [h * 7 / 12, h * 5 / 6] : [h / 6, h * 5 / 12], p = pen();
  p.M(r, 0); if (!in_ && side === 't') p.L(X[0], 0, x, y, X[1], 0); p.L(w - r, 0); if (r) p.A(r, r, 270, 90); if (!in_ && side === 'r') p.L(w, Y[0], x, y, w, Y[1]); p.L(w, h - r); if (r) p.A(r, r, 0, 90); if (!in_ && side === 'b') p.L(X[1], h, x, y, X[0], h); p.L(r, h); if (r) p.A(r, r, 90, 90); if (!in_ && side === 'l') p.L(0, Y[1], x, y, 0, Y[0]); p.L(0, r); if (r) p.A(r, r, 180, 90); return p.Z();
}
// the corners of the multiply sign, in order round its middle
function hull4(q, cx, cy) { const P = []; for (let i = 0; i < q.length; i += 2) P.push([q[i], q[i + 1]]); return P.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx)).flat(); }

const TURNS = { arc: 2, pie: 2, chord: 2, blockArc: 2 };
export function shape(name, w, h, adj = {}) {
  const t = T[name]; if (!t) return null; const raw = t[0].map((d, i) => adj['adj' + (i + 1)] ?? (i === 0 ? adj.adj : undefined) ?? d);
  if (/^(star5|star6|star7|star10|pentagon|heptagon|decagon|hexagon)$/.test(name)) { const n = { star5: 1, star7: 1, star6: 1, star10: 1, hexagon: 1 }[name] || 0; raw.forEach((_, i) => { if (i >= n) raw[i] = t[0][i]; }); }
  const r = t[1](w, h, raw.map((v) => v / 1e5), Math.min(w, h), raw), o = r instanceof Pen ? { p: [r] } : r;
  return finish(o.p, o.box || [0, 0, w, h]);
}
function finish(L, box) {
  const paths = L.map((x) => (x instanceof Pen ? { p: x } : x)).map((x) => ({ d: x.p.d, fill: x.fill || 'norm', stroke: x.stroke !== false, rule: x.rule || 'nonzero', pts: x.p.pts, closed: x.p.closed }));
  return { paths, box };
}

/* a shape that is described in the file: points, and small sums that say where they are */
export function custom(geom, w, h, adj, kids) {
  const G = { l: 0, t: 0, r: w, b: h, w, h, hc: w / 2, vc: h / 2, ss: Math.min(w, h), ls: Math.max(w, h), cd2: 108e5, cd4: 54e5, cd8: 27e5, '3cd4': 162e5, '3cd8': 81e5, '5cd8': 135e5, '7cd8': 189e5 };
  for (const n of [2, 3, 4, 5, 6, 8, 10, 12, 32]) { G['wd' + n] = w / n; G['hd' + n] = h / n; G['ssd' + n] = G.ss / n; }
  const V = (t) => (t === undefined || t === null ? 0 : /^-?[\d.]+$/.test(t) ? +t : G[t] ?? 0), ang = (x) => x / 6e4 * RAD;
  const F = { '*/': (a, b, c) => (c ? a * b / c : 0), '+-': (a, b, c) => a + b - c, '+/': (a, b, c) => (c ? (a + b) / c : 0), '?:': (a, b, c) => (a > 0 ? b : c), abs: Math.abs, at2: (a, b) => Math.atan2(b, a) / RAD * 6e4, cat2: (a, b, c) => a * Math.cos(Math.atan2(c, b)), sat2: (a, b, c) => a * Math.sin(Math.atan2(c, b)), cos: (a, b) => a * Math.cos(ang(b)), sin: (a, b) => a * Math.sin(ang(b)), tan: (a, b) => a * Math.tan(ang(b)), max: Math.max, min: Math.min, mod: (a, b, c) => Math.hypot(a, b, c), pin: (a, b, c) => (b < a ? a : b > c ? c : b), sqrt: Math.sqrt, val: (a) => a };
  const L = (n) => kids(kids(geom, n)[0]), run = (e, over) => { const n = e.getAttribute('name'), q = (e.getAttribute('fmla') || '').trim().split(/\s+/), f = F[q[0]]; if (f) G[n] = over && over[n] !== undefined ? over[n] : f(...q.slice(1).map(V)); };
  for (const e of L('avLst')) run(e, adj); for (const e of L('gdLst')) run(e);
  const P = L('pathLst').map((e) => {
    const p = pen(), a = (x, k) => V(x.getAttribute(k)), pw = +e.getAttribute('w') || 0, ph = +e.getAttribute('h') || 0, sx = pw ? w / pw : 1, sy = ph ? h / ph : 1, pt = (x) => [a(x, 'x') * sx, a(x, 'y') * sy];
    for (const c of kids(e)) { const q = kids(c, 'pt').flatMap(pt), n = c.localName; if (n === 'moveTo') p.M(...q); else if (n === 'lnTo') p.L(...q); else if (n === 'cubicBezTo') p.C(...q); else if (n === 'quadBezTo') p.Q(...q); else if (n === 'arcTo') p.A(a(c, 'wR') * sx, a(c, 'hR') * sy, a(c, 'stAng') / 6e4, a(c, 'swAng') / 6e4); else if (n === 'close') p.Z(); }
    return { p, fill: e.getAttribute('fill') || 'norm', stroke: !/^(0|false)$/.test(e.getAttribute('stroke') || '') };
  });
  const r = kids(geom, 'rect')[0], box = r ? ['l', 't', 'r', 'b'].map((k) => V(r.getAttribute(k))) : null;
  return finish(P, box && box[2] > box[0] && box[3] > box[1] ? box : [0, 0, w, h]);
}
