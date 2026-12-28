// SlideWall: StageWall's own slide renderer. Copyright (C) 2026 Clinton Due.
// Draws the slides of a prepared presentation (pptxSteps in index.html; Keynote files come through there too) as pictures: backgrounds, shapes,
// pictures, text, tables, charts, SmartArt. The page moves them. What it can't draw as it should, it says (Skip): then the other engine draws that part.
//   const S = await openSlides(files, bytes);  const canvas = await S.draw(part, width, height, {back: false, num: 3, loose: false})
import { parse } from './slidexml.mjs';
import { shape, custom } from './slideshapes.mjs';
import { drawChart } from './slidecharts.mjs';
import { drawMeta, drawTiff } from './slidemeta.mjs';
import { smart } from './slidesmart.mjs';

export class Skip extends Error {}
const skip = (why) => { throw new Skip(why); };
const EMU = 12700, RAD = Math.PI / 180;
/* XML */
// (of two versions of something, the one for older programs, unless it is empty: the newer one has what isn't known here)
export function kids(e, n) {
  const R = []; if (e) for (let c = e.firstElementChild; c; c = c.nextElementSibling) {
    if (c.localName === 'AlternateContent') { const L = c.children, f = L.find((x) => x.localName === 'Fallback'), a = L.find((x) => x.localName === 'Choice'); if (a && /cx\d|am3d/.test(a.getAttribute('Requires') || '')) { if (!n) skip('a new kind of chart or 3D model'); continue; } R.push(...kids(f && f.firstElementChild ? f : a, n)); } else if (!n || c.localName === n) R.push(c);
  } return R;
}
export const kid = (e, ...p) => { for (const n of p) { if (!e) return null; e = kids(e, n)[0]; } return e || null; };
const all = (e, n) => (e ? e.all((x) => x.localName === n) : []), at = (e, k) => (e ? e.getAttribute(k) : null), num = (e, k, d = 0) => { const v = at(e, k); return v === null || v === '' ? d : +v || 0; }, yes = (v) => v === '1' || v === 'true', pc = (v) => (/%$/.test(v) ? parseFloat(v) / 100 : +v / 1e5);
const join = (from, t) => { if (t[0] === '/') return t.slice(1); const a = from.split('/').slice(0, -1); for (const x of t.split('/')) if (x === '..') a.pop(); else if (x !== '.') a.push(x); return a.join('/'); };

/* colours: [r, g, b, a], 0…1 */
const NAMED = {}; // (names of colours: the browser knows them, some are written shorter)
function named(n) { if (!NAMED[n]) { const c = new OffscreenCanvas(1, 1).getContext('2d'); c.fillStyle = n.replace(/^dk/, 'dark').replace(/^lt/, 'light').replace(/^med/, 'medium').toLowerCase(); c.fillRect(0, 0, 1, 1); NAMED[n] = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255); } return NAMED[n]; }
const hex = (s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255 || 0), lin = (v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), gam = (v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055), cl = (v) => Math.max(0, Math.min(1, v));
function toHsl([r, g, b]) { const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l]; const h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h / 6, d / (1 - Math.abs(2 * l - 1)), l]; }
function fromHsl([h, s, l]) { h = (h % 1 + 1) % 1; s = cl(s); l = cl(l); const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
export const css = (c, k = 1) => `rgba(${c.slice(0, 3).map((v) => Math.round(cl(v) * 255)).join(',')},${cl((c[3] ?? 1) * k).toFixed(4)})`;
// el: an element with a colour in it, or the colour. x: the slide it is on. ph: what "the colour of the style" stands for
export function color(el, x, ph) {
  const e = el && (/Clr$/.test(el.localName) && !/^(bu|fg|bg|hlink)Clr$|^buClr$/.test(el.localName) ? el : kids(el).find((k) => /Clr$/.test(k.localName))); if (!e) return null; let c; const v = at(e, 'val') || '';
  switch (e.localName) {
    case 'srgbClr': c = hex(v); break; case 'sysClr': c = hex(at(e, 'lastClr') || (/window$/i.test(v) ? 'FFFFFF' : '000000')); break; case 'prstClr': c = named(v).slice(); break;
    case 'scrgbClr': c = ['r', 'g', 'b'].map((k) => gam(pc(at(e, k)))); break; case 'hslClr': c = fromHsl([num(e, 'hue') / 216e5, pc(at(e, 'sat')), pc(at(e, 'lum'))]); break;
    case 'schemeClr': c = v === 'phClr' ? (ph || [0, 0, 0]).slice() : (x.theme.colors[x.map[v] || v] || [0, 0, 0]).slice(); break; default: return null;
  }
  let a = c[3] ?? 1; c = c.slice(0, 3);
  for (const m of kids(e)) { const n = m.localName, q = pc(at(m, 'val') || '0'), hsl = (f) => { const h = toHsl(c); f(h); c = fromHsl(h); };
    if (n === 'alpha') a = q; else if (n === 'alphaMod') a *= q; else if (n === 'alphaOff') a += q; else if (n === 'lumMod') hsl((h) => (h[2] = cl(h[2] * q))); else if (n === 'lumOff') hsl((h) => (h[2] = cl(h[2] + q))); else if (n === 'lum') hsl((h) => (h[2] = q));
    else if (n === 'satMod') hsl((h) => (h[1] = cl(h[1] * q))); else if (n === 'satOff') hsl((h) => (h[1] = cl(h[1] + q))); else if (n === 'sat') hsl((h) => (h[1] = q)); else if (n === 'hueMod') hsl((h) => (h[0] *= q)); else if (n === 'hueOff') hsl((h) => (h[0] += num(m, 'val') / 216e5)); else if (n === 'hue') hsl((h) => (h[0] = num(m, 'val') / 216e5));
    else if (n === 'tint') c = c.map((w) => gam(cl(lin(w) * q + 1 - q))); else if (n === 'shade') c = c.map((w) => gam(cl(lin(w) * q))); else if (n === 'comp') hsl((h) => (h[0] += .5)); else if (n === 'inv') c = c.map((w) => gam(1 - lin(w))); else if (n === 'gray') { const y = c[0] * .299 + c[1] * .587 + c[2] * .114; c = [y, y, y]; } }
  return [...c, cl(a)];
}
const canvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));

/* fills. b: the box it fills [x, y, w, h]. Gives what a canvas takes as fillStyle, or null for nothing */
const FILL = /^(noFill|solidFill|gradFill|blipFill|pattFill|grpFill)$/, fillOf = (e) => (e ? kids(e).find((k) => FILL.test(k.localName) && (k.localName !== 'gradFill' || kid(k, 'gsLst'))) : null) || null;
const PATTERN = { pct5: [8, .05], pct10: [8, .1], pct20: [4, .2], pct25: [4, .25], pct30: [4, .3], pct40: [4, .4], pct50: [2, .5], pct60: [4, .6], pct70: [4, .7], pct75: [4, .75], pct80: [8, .8], pct90: [8, .9] };
async function paint(f, x, g, b, ph, grp) {
  if (!f || f.localName === 'noFill') return null; const [X, Y, W, H] = b, n = f.localName;
  if (n === 'grpFill') return grp ? paint(grp.f, x, g, grp.b, ph, null) : null;
  if (n === 'solidFill') { const c = color(f, x, ph); return c ? css(c) : null; }
  if (n === 'gradFill') {
    const st = kids(kid(f, 'gsLst'), 'gs').map((s) => [num(s, 'pos') / 1e5, color(s, x, ph) || [0, 0, 0, 1]]).sort((p, q) => p[0] - q[0]), way = kid(f, 'path'), l = kid(f, 'lin'); if (!st.length) return null; let G;
    if (way) { const r = kid(way, 'fillToRect'), q = (k, d) => num(r, k, d) / 1e5, cx = X + W * (q('l') + 1 - q('r')) / 2, cy = Y + H * (q('t') + 1 - q('b')) / 2, far = Math.max(...[[X, Y], [X + W, Y], [X, Y + H], [X + W, Y + H]].map(([p, o]) => Math.hypot(p - cx, o - cy)));
      if (at(way, 'path') === 'circle') G = g.createRadialGradient(cx, cy, 0, cx, cy, far || 1); else { // from a rectangle outwards: drawn once, as a pattern
        const cw = Math.min(512, Math.ceil(W)), ch = Math.min(512, Math.ceil(H)), c = canvas(cw, ch), k = c.getContext('2d'), fx = (cx - X) / W, fy = (cy - Y) / H, N = 128; for (let i = N; i >= 0; i--) { const t = i / N; k.fillStyle = css(mix(st, t)); k.globalCompositeOperation = 'copy'; const l0 = fx * (1 - t) * cw, t0 = fy * (1 - t) * ch, w0 = (t + 0) * cw, h0 = t * ch; k.save(); k.beginPath(); k.rect(l0, t0, w0 + .01, h0 + .01); k.clip(); k.fillRect(0, 0, cw, ch); k.restore(); }
        const p = g.createPattern(c, 'no-repeat'); p.setTransform(new DOMMatrix().translate(X, Y).scale(W / cw, H / ch)); return p; } }
    else { let a = num(l, 'ang') / 6e4; if (yes(at(l, 'scaled')) && W && H) a = Math.atan2(Math.sin(a * RAD) * H / W, Math.cos(a * RAD)) / RAD; const c = Math.cos(a * RAD), s = Math.sin(a * RAD), L = (Math.abs(W * c) + Math.abs(H * s)) / 2, mx = X + W / 2, my = Y + H / 2; G = g.createLinearGradient(mx - c * L, my - s * L, mx + c * L, my + s * L); }
    for (const [p, c] of st) G.addColorStop(cl(p), css(c)); return G;
  }
  if (n === 'pattFill') { const a = color(kid(f, 'fgClr'), x, ph) || [0, 0, 0, 1], z = color(kid(f, 'bgClr'), x, ph) || [1, 1, 1, 1], p = at(f, 'prst') || 'pct50', k = x.px, N = 8, c = canvas(N, N), q = c.getContext('2d'); q.fillStyle = css(z); q.fillRect(0, 0, N, N); q.fillStyle = css(a);
    const on = PATTERN[p] ? (i, j) => { const o = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; return (o[(j % 4) * 4 + i % 4] + .5) / 16 < PATTERN[p][1]; } : /upDiag|UpDiag/.test(p) ? (i, j) => (i + j) % (/wide/.test(p) ? 8 : 4) < (/dk|wide/.test(p) ? 2 + (/wide/.test(p) ? 1 : 0) : 1) : /dnDiag|DnDiag/i.test(p) ? (i, j) => (i - j + 8) % (/wide/.test(p) ? 8 : 4) < (/dk|wide/.test(p) ? 2 + (/wide/.test(p) ? 1 : 0) : 1) : /^diagCross|trellis|openDmnd|diagBrick/i.test(p) ? (i, j) => (i + j) % 8 === 0 || (i - j + 8) % 8 === 0 : /Horz$|^horz$/.test(p) ? (i, j) => j % (/nar|lt/.test(p) ? 4 : /dk/.test(p) ? 4 : 8) < (/dk/.test(p) ? 2 : 1) : /Vert$|^vert$/.test(p) ? (i) => i % (/nar|lt|dk/.test(p) ? 4 : 8) < (/dk/.test(p) ? 2 : 1) : /Grid$|^cross$/.test(p) ? (i, j) => i % (/sm/.test(p) ? 4 : 8) === 0 || j % (/sm/.test(p) ? 4 : 8) === 0 : /Check$/.test(p) ? (i, j) => { const m = /lg/.test(p) ? 4 : 2; return (Math.floor(i / m) + Math.floor(j / m)) % 2 === 0; } : null;
    if (!on) skip('the pattern ' + p); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (on(i, j)) q.fillRect(i, j, 1, 1); const P = g.createPattern(c, 'repeat'), m = Math.max(1, k * EMU * .75); g.imageSmoothingEnabled = m % 1 !== 0; P.setTransform(new DOMMatrix().translate(X, Y).scale(m)); return P; }
  if (n === 'blipFill') {
    const i = await picture(kid(f, 'blip'), x, ph); if (!i) return null; const [l, t, r, o] = cut(kid(f, 'srcRect')), sw = i.width * (1 - l - r), sh = i.height * (1 - t - o); if (!(sw > .5 && sh > .5)) return null; const tile = kid(f, 'tile');
    let c = i; if (l || t || r || o) { c = canvas(sw, sh); c.getContext('2d').drawImage(i, -i.width * l, -i.height * t); }
    if (tile) { const k = x.px * EMU * .75 * (96 / 96), sx = num(tile, 'sx', 1e5) / 1e5 * k, sy = num(tile, 'sy', 1e5) / 1e5 * k, al = at(tile, 'algn') || 'tl', fl = at(tile, 'flip') || 'none', tw = c.width * sx, th = c.height * sy; let q = c; if (fl !== 'none') { q = canvas(c.width * 2, c.height * 2); const d = q.getContext('2d'); for (const u of [0, 1]) for (const v of [0, 1]) { d.save(); d.translate(u ? 2 * c.width : 0, v ? 2 * c.height : 0); if (!/x/.test(fl) && u) d.translate(-c.width, 0); if (!/y/.test(fl) && v) d.translate(0, -c.height); d.scale(u && /x/.test(fl) ? -1 : 1, v && /y/.test(fl) ? -1 : 1); d.drawImage(c, 0, 0); d.restore(); } }
      const P = g.createPattern(q, 'repeat'), ax = /r$/.test(al) ? W - tw : /l$/.test(al) ? 0 : (W - tw) / 2, ay = /^b/.test(al) ? H - th : /^t/.test(al) ? 0 : (H - th) / 2; P.setTransform(new DOMMatrix().translate(X + ax + num(tile, 'tx') * x.px, Y + ay + num(tile, 'ty') * x.px).scale(sx, sy)); return P; }
    const F = cut(kid(f, 'stretch', 'fillRect')), fx = X + W * F[0], fy = Y + H * F[1], fw = W * (1 - F[0] - F[2]), fh = H * (1 - F[1] - F[3]), P = g.createPattern(c, 'no-repeat'); P.setTransform(new DOMMatrix().translate(fx, fy).scale(fw / c.width, fh / c.height)); return P;
  }
  return null;
}
const cut = (e) => ['l', 't', 'r', 'b'].map((k) => (e && at(e, k) ? pc(at(e, k)) : 0));
function mix(st, t) { let i = 1; while (i < st.length && st[i][0] < t) i++; if (i >= st.length) return st[st.length - 1][1]; const [p, a] = st[i - 1], [q, b] = st[i], u = q > p ? cl((t - p) / (q - p)) : 1; return a.map((v, k) => v + (b[k] - v) * u); }
// a picture of the file, with what the slide does to its colours
async function picture(blip, x, ph) {
  const id = at(blip, 'r:embed') || (blip && blip.other('embed')), name = id && x.rel(id); if (!name) return null; if (/\.(jxr|wdp|pict|pct|eps)$/i.test(name)) skip('a picture in the format ' + /\.(\w+)$/.exec(name)[1].toUpperCase());
  let i = await x.D.image(name); if (!i) return null; const E = kids(blip).filter((e) => !/^(extLst)$/.test(e.localName)); if (all(blip, 'imgEffect').length) skip('a picture with artistic effects'); if (!E.length) return i;
  let f = [], a = 1; const c = canvas(i.width, i.height), g = c.getContext('2d', { willReadFrequently: true });
  for (const e of E) { const n = e.localName; if (n === 'alphaModFix') a *= num(e, 'amt', 1e5) / 1e5; else if (n === 'grayscl') f.push('grayscale(1)'); else if (n === 'lum') { const b = num(e, 'bright') / 1e5, k = num(e, 'contrast') / 1e5; f.push(['px', (v) => { const w = k >= 0 ? (v - .5) / Math.max(.004, 1 - k) + .5 : (v - .5) * (1 + k) + .5; return w + b; }]); }
    else if (n === 'biLevel') { const t = num(e, 'thresh') / 1e5; f.push(['all', (p) => { const v = p[0] * .299 + p[1] * .587 + p[2] * .114 >= t ? 1 : 0; return [v, v, v]; }]); } else if (n === 'duotone') { const [p, q] = kids(e).map((k) => color(k, x, ph)); if (p && q) f.push(['all', (z) => { const v = z[0] * .299 + z[1] * .587 + z[2] * .114; return p.map((m, j) => m + (q[j] - m) * v); }]); }
    else if (n === 'clrChange') { const p = color(kid(e, 'clrFrom'), x, ph), q = color(kid(e, 'clrTo'), x, ph); if (p && q) f.push(['key', p, q]); } else skip('a picture with the effect ' + n); }
  g.globalAlpha = a; g.filter = f.filter((e) => typeof e === 'string').join(' ') || 'none'; g.drawImage(i, 0, 0); f = f.filter((e) => typeof e !== 'string');
  if (f.length) { const I = g.getImageData(0, 0, c.width, c.height), d = I.data; for (let o = 0; o < d.length; o += 4) for (const [k, p, q] of f) { if (k === 'px') for (let j = 0; j < 3; j++) d[o + j] = cl(p(d[o + j] / 255)) * 255; else if (k === 'all') { const r = p([d[o] / 255, d[o + 1] / 255, d[o + 2] / 255]); for (let j = 0; j < 3; j++) d[o + j] = cl(r[j]) * 255; } else if (Math.abs(d[o] - p[0] * 255) + Math.abs(d[o + 1] - p[1] * 255) + Math.abs(d[o + 2] - p[2] * 255) < 12) { for (let j = 0; j < 3; j++) d[o + j] = q[j] * 255; d[o + 3] *= q[3]; } } g.putImageData(I, 0, 0); }
  return c;
}

/* lines */
const DASH = { dash: [4, 3], dashDot: [4, 3, 1, 3], dot: [1, 3], lgDash: [8, 3], lgDashDot: [8, 3, 1, 3], lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDash: [3, 1], sysDashDot: [3, 1, 1, 1], sysDashDotDot: [3, 1, 1, 1, 1, 1], sysDot: [1, 1] };
// L: the line as the shape, its layout and its theme describe it, the nearest first
async function line(L, x, g, b, ph, grp) {
  L = L.filter(Boolean); const get = (k) => { for (const l of L) if (at(l, k) !== null) return at(l, k); return null; }, f = L.map(fillOf).find(Boolean); const style = await paint(f, x, g, b, ph, grp); if (!style) return null; const w = Math.max((get('w') === null ? 9525 : +get('w')) * x.px, .6);
  const one = (n) => L.map((l) => kid(l, n)).find(Boolean), d = one('prstDash'), cu = one('custDash'), cap = { rnd: 'round', sq: 'square' }[get('cap')] || 'butt', dash = d ? DASH[at(d, 'val')] : cu ? kids(cu, 'ds').flatMap((e) => [pc(at(e, 'd')), pc(at(e, 'sp'))]) : null;
  return { style, w, cap, join: one('round') ? 'round' : one('bevel') ? 'bevel' : one('miter') ? 'miter' : 'round', dash: dash ? dash.map((v) => Math.max(.01, (cap === 'butt' ? v : v + 0)) * w) : [], head: one('headEnd'), tail: one('tailEnd') };
}
function stroke(g, s, p) {
  g.strokeStyle = s.style; g.lineWidth = s.w; g.lineCap = s.cap; g.lineJoin = s.join; g.miterLimit = 8; g.setLineDash(s.dash); const q = p.pts, ends = !p.closed && q.length > 1 ? [[s.head, q[0], q.slice(1)], [s.tail, q[q.length - 1], q.slice(0, -1).reverse()]].filter(([e]) => e && !/^none$|^$/.test(at(e, 'type') || '')) : [];
  if (!ends.length) { g.stroke(p.d); g.setLineDash([]); return; } const A = ends.map(([e, z, L]) => { const M = { sm: 2, med: 3, lg: 5 }, from = L.find((o) => Math.hypot(o[0] - z[0], o[1] - z[1]) > .01) || [z[0] - 1, z[1]], w = Math.max(s.w, 2 * EMU / 12700); return { t: at(e, 'type'), z, a: Math.atan2(z[1] - from[1], z[0] - from[0]), l: M[at(e, 'len') || 'med'] * w, w: M[at(e, 'w') || 'med'] * w }; });
  // (the line stops inside its arrow head, or its square end would show at the point)
  g.save(); const far = 1e5, clip = new Path2D(); clip.rect(-far, -far, 2 * far, 2 * far); for (const a of A) if (/triangle|stealth/.test(a.t)) { const m = new DOMMatrix().translate(...a.z).rotate(a.a / RAD), r = new Path2D(); r.rect(-a.l * .6, -a.w, a.l * .6 + s.w, a.w * 2); clip.addPath(r, m); } g.clip(clip, 'evenodd'); g.stroke(p.d); g.restore(); g.setLineDash([]);
  for (const a of A) { g.save(); g.translate(...a.z); g.rotate(a.a); g.beginPath(); const { l, w } = a; if (a.t === 'triangle') { g.moveTo(0, 0); g.lineTo(-l, -w / 2); g.lineTo(-l, w / 2); } else if (a.t === 'stealth') { g.moveTo(0, 0); g.lineTo(-l, -w / 2); g.lineTo(-l * .6, 0); g.lineTo(-l, w / 2); } else if (a.t === 'diamond') { g.moveTo(l / 2, 0); g.lineTo(0, -w / 2); g.lineTo(-l / 2, 0); g.lineTo(0, w / 2); } else if (a.t === 'oval') g.ellipse(0, 0, l / 2, w / 2, 0, 0, 7); else { g.moveTo(-l, -w / 2); g.lineTo(0, 0); g.lineTo(-l, w / 2); g.lineJoin = g.lineCap = 'round'; g.stroke(); g.restore(); continue; } g.closePath(); g.fillStyle = s.style; g.fill(); g.restore(); }
}

/* text */
const met = new Map(); // of a font: where its letters stand in a line, for a size of 1. A line is 1.2 high with every font: so PowerPoint measures its text boxes
function metrics(font) { let m = met.get(font); if (m) return m; const g = g0(); g.font = font.replace(/[\d.]+px/, '200px'); g.letterSpacing = '0px'; const q = g.measureText('x'), a = q.fontBoundingBoxAscent, d = q.fontBoundingBoxDescent; m = { h: 1.2, a: a / (a + d || 1) * 1.2 }; if (met.size > 500) met.clear(); met.set(font, m); return m; }
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/, CJK = /[\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\uff00-\uffef]/, NEUTRAL = /^[\s\d.,:;!?()[\]{}"'«»\-–—/\\+*=%€$£&@#|<>…·•]*$/;
const SYM = { '\u00a7': '▪', '\u00d8': '➢', '\u00fc': '✓', '\u00fb': '✗', q: '❑', v: '❖', l: '●', n: '■', u: '◆', '\u00e0': '➔', '\u00e8': '➔', '\u00f0': '⇨', '\u00b7': '•', o: '□', p: '□', '\u00a8': '◻', w: '⬥', s: '⬧', J: '☺', '\u009f': '•', '\u0077': '⬥' };
const roman = (n) => { let s = ''; for (const [v, t] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += t; n -= v; } return s; }, letter = (n) => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.floor((n - 1) / 26) + 1);
const count = (t, n) => { let s = /^alpha/.test(t) ? letter(n) : /^roman/.test(t) ? roman(n) : String(n); if (/Uc/.test(t)) s = s.toUpperCase(); return /ParenBoth/.test(t) ? `(${s})` : /ParenR/.test(t) ? s + ')' : /Period/.test(t) ? s + '.' : /Minus/.test(t) ? `- ${s} -` : s; };
const ALGN = { l: 'l', ctr: 'c', r: 'r', just: 'j', justLow: 'j', dist: 'j', thaiDist: 'j' };

// the text of a shape as paragraphs of runs with everything looked up. T: {body, lists: [the list styles, nearest first], font: the colour and font of the shape's style, own: how many of `lists` come before that}
async function read(T, x) {
  const P = [], counts = []; let was = -1;
  for (const p of kids(T.body, 'p')) {
    const pp = kid(p, 'pPr'), lvl = Math.min(8, num(pp, 'lvl')), up = T.lists.map((l) => (l ? kid(l, `lvl${lvl + 1}pPr`) || null : null)), PC = [pp, ...up].filter(Boolean), get = (k, d) => { for (const e of PC) if (at(e, k) !== null) return at(e, k); return d; }, child = (...n) => { for (const e of PC) for (const c of kids(e)) if (n.includes(c.localName)) return c; return null; };
    const own = up.slice(0, T.own).map((e) => kid(e, 'defRPr')), rest = up.slice(T.own).map((e) => kid(e, 'defRPr'));
    const run = async (rp) => {
      const A = [rp, ...own, 0, ...rest].filter((e) => e !== null), E = A.filter(Boolean), g = (k, d) => { for (const e of E) if (at(e, k) !== null) return at(e, k); return d; }, one = (f) => { for (const e of A) { if (!e) { const v = T.font && f(T.font, true); if (v) return v; continue; } const v = f(e); if (v) return v; } return null; };
      const bold = yes(g('b', T.bold ? '1' : '0')), it = yes(g('i', T.italic ? '1' : '0')), face = (n) => { let f = one((e, st) => (st ? { typeface: at(e, 'idx') === 'major' ? '+mj-' + n : at(e, 'idx') === 'minor' ? '+mn-' + n : '' }.typeface : at(kid(e, n === 'lt' ? 'latin' : n), 'typeface'))) || (n === 'lt' ? '+mn-lt' : ''); const m = /^\+(mj|mn)-(lt|ea|cs)$/.exec(f); if (m) f = x.theme.fonts[m[1]][m[2]] || ''; return f; };
      const link = kid(rp, 'hlinkClick'), fill = link && !kids(rp).some((k) => FILL.test(k.localName)) ? { c: x.theme.colors[x.map.hlink || 'hlink'] } : one((e, st) => (st ? (kids(e).length ? { e, st } : null) : fillOf(e) ? { e: fillOf(e) } : null)), hl = kid(rp, 'highlight'), lnE = E.map((e) => kid(e, 'ln')).find(Boolean), fxE = E.map((e) => kid(e, 'effectLst')).find(Boolean), base = +g('baseline', 0) / 1e5;
      const cap = g('cap', 'none'), lat = face('lt') || 'Arial', ea = face('ea'), cs = face('cs'), sym = at(E.map((e) => kid(e, 'sym')).find(Boolean), 'typeface') || '';
      if (kids(rp, 'effectDag').length) skip('text with special effects');
      return { sz: +g('sz', 1800) / 100, bold, it, u: g('u', 'none') !== 'none' || !!link, uStyle: g('u', 'sng'), strike: g('strike', 'noStrike') !== 'noStrike', dbl: g('strike', '') === 'dblStrike', sp: +g('spc', 0) / 100, base, cap, lat, ea, cs, sym, fill, hl: hl && color(hl, x), ln: lnE && fillOf(lnE) && fillOf(lnE).localName !== 'noFill' ? { e: lnE, w: num(lnE, 'w', 9525) } : null, fx: fxE };
    };
    const R = []; for (const r of kids(p)) { const n = r.localName; if (n === 'r' || n === 'fld') { let t = (kid(r, 't') || {}).textContent || ''; const ty = at(r, 'type') || ''; if (n === 'fld' && /^slidenum/.test(ty) && x.num) t = String(x.num); else if (n === 'fld' && /^datetime/.test(ty)) t = today(ty) || t; if (t) R.push({ t: t.replace(/[\n\r]/g, ' ').replace(/\u000b/g, '\n').replace(/_x000D_/g, ''), s: await run(kid(r, 'rPr')) }); } else if (n === 'br') R.push({ t: '\n', s: await run(kid(r, 'rPr')) }); else if (n !== 'pPr' && n !== 'endParaRPr') skip(n === 'm' || n === 'oMathPara' ? 'a formula' : 'text of the kind ' + n); }
    const end = await run(kid(p, 'endParaRPr') || (kids(p, 'r').length ? kid(kids(p, 'r').slice(-1)[0], 'rPr') : null)), empty = !R.some((r) => r.t !== '\n');
    // bullets and numbers
    const bu = child('buNone', 'buChar', 'buAutoNum', 'buBlip'), first = R.find((r) => r.t.trim()) || R[0]; let mark = null; for (let l = lvl + 1; l < 9; l++) counts[l] = null; const auto = bu && bu.localName === 'buAutoNum' && !empty; if (!auto) { if (!empty) counts[lvl] = null; }
    if (bu && !empty && bu.localName !== 'buNone') {
      const s = { ...first.s, u: false, strike: false, hl: null, ln: null, base: 0, sp: 0, cap: 'none' }, bc = child('buClr', 'buClrTx'), bz = child('buSzPct', 'buSzPts', 'buSzTx'), bf = child('buFont', 'buFontTx'); if (bc && bc.localName === 'buClr') s.fill = { c: color(kids(bc)[0], x) }; if (bz && bz.localName === 'buSzPct') s.sz *= pc(at(bz, 'val')); else if (bz && bz.localName === 'buSzPts') s.sz = num(bz, 'val') / 100;
      let t = '', fam = bf && bf.localName === 'buFont' ? at(bf, 'typeface') : ''; const m = /^\+(mj|mn)-(lt|ea|cs)$/.exec(fam || ''); if (m) fam = x.theme.fonts[m[1]][m[2]];
      if (auto) { const k = at(bu, 'type') || 'arabicPeriod', st = num(bu, 'startAt', 1), c = counts[lvl]; counts[lvl] = c && c.k === k && c.st === st ? { k, st, n: c.n + 1 } : { k, st, n: st }; t = count(k, counts[lvl].n); if (fam) s.lat = fam; }
      else if (bu.localName === 'buChar') { t = [...(at(bu, 'char') || '•')].map((c) => { const u = c.charCodeAt(0), v = u >= 0xf000 && u < 0xf100 ? String.fromCharCode(u - 0xf000) : c; return /wingdings|webdings|symbol|zapf/i.test(fam || '') ? SYM[v] || (/^[\x20-\xff]$/.test(v) ? '•' : v) : v; }).join(''); if (/wingdings|webdings|symbol/i.test(fam || '')) { s.lat = 'Arial'; s.sz *= t === '●' || t === '■' ? .72 : 1; } else if (fam) s.lat = fam; }
      else if (bu.localName === 'buBlip') mark = { pic: await picture(kid(bu, 'blip'), x), s }; if (t) mark = { t, s };
    }
    was = lvl; const sp = (n) => { const e = child(n), c = e && kids(e)[0]; return c ? c.localName === 'spcPct' ? { p: pc(at(c, 'val')) } : { v: num(c, 'val') / 100 } : null; };
    P.push({ R, end, empty, mark, al: ALGN[get('algn', 'l')] || 'l', dist: get('algn', '') === 'dist', rtl: yes(get('rtl', '0')), mar: +get('marL', 0), marR: +get('marR', 0), ind: +get('indent', 0), ln: sp('lnSpc') || { p: 1 }, bef: sp('spcBef'), aft: sp('spcAft'), tabs: kids(child('tabLst'), 'tab').map((t) => ({ p: num(t, 'pos'), a: at(t, 'algn') || 'l' })), tab: +get('defTabSz', 914400) || 914400 });
  }
  return P;
}
function today(t) { const d = new Date(), p = (n) => String(n).padStart(2, '0'), n = +t.slice(8) || 0; if (n === 0 || n === 1) return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`; if (n === 10) return `${p(d.getHours())}:${p(d.getMinutes())}`; const o = { 2: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }, 3: { day: 'numeric', month: 'long', year: 'numeric' }, 4: { month: 'long', day: 'numeric', year: 'numeric' } }[n]; return o ? d.toLocaleDateString(n === 3 ? 'en-GB' : 'en-US', o) : ''; }

const q = (n) => `"${n.replace(/["\\]/g, '')}"`;
// the runs, broken into lines of a width. k: pixels for one point, z: how much smaller the text is made to fit
let ruler; const g0 = () => ruler || (ruler = (() => { const c = new OffscreenCanvas(1, 1).getContext('2d'); c.textRendering = 'geometricPrecision'; c.fontKerning = 'normal'; return c; })());
function lines(P, width, k, z, zl, wrap) {
  const g = g0(), out = []; let y = 0;
  P.forEach((p, pi) => {
    const L0 = p.mar * k / EMU, ind = p.ind * k / EMU, rm = p.marR * k / EMU, room = Math.max(1, width - rm - L0), W = []; // pieces: words and spaces with their widths
    const font = (s, t) => { const ar = RTL.test(t), cj = CJK.test(t), fam = [ar && s.cs, cj && s.ea, s.lat, s.ea, s.cs].filter(Boolean), px = s.sz * z * k * (s.base ? .66 : 1); return { f: `${s.it ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${px.toFixed(3)}px ${[...new Set(fam)].map(q).join(',')},Arial,sans-serif`, px }; };
    const size = (o) => { g.font = o.f; g.letterSpacing = (o.s.sp * z * k).toFixed(3) + 'px'; o.w = g.measureText(o.t).width; return o; };
    for (const r of p.R) for (const t0 of r.t.match(/\n|\t|[ \u00a0]+|[^\s\u00a0]+|\s/g) || []) {
      if (t0 === '\n') { W.push({ br: true, s: r.s, ...font(r.s, 'x') }); continue; } if (t0 === '\t') { W.push({ tab: true, s: r.s, ...font(r.s, 'x'), w: 0, t: '' }); continue; }
      const parts = /^[ \u00a0]+$/.test(t0) ? [t0] : CJK.test(t0) ? t0.match(/[\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\uff00-\uffef][、。，．！？：；）」』】]*|[^\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\uff00-\uffef]+/g) : t0.match(/[^-–—]+[-–—]*|[-–—]+/g);
      for (const t1 of parts) { let S = [[t1, 1]]; if (r.s.cap === 'all') S = [[t1.toUpperCase(), 1]]; else if (r.s.cap === 'small') S = (t1.match(/[a-zà-ÿ]+|[^a-zà-ÿ]+/g) || []).map((u) => (/[a-zà-ÿ]/.test(u) ? [u.toUpperCase(), .8] : [u, 1]));
        S.forEach(([t, c], i) => { const f = font(c === 1 ? r.s : { ...r.s, sz: r.s.sz * c }, t); W.push(size({ t, s: r.s, ...f, sp: /^[ ]+$/.test(t), glue: i > 0, brk: CJK.test(t) })); }); }
    }
    const lh = (o) => { const m = metrics(o.f); return { h: m.h * o.px / (o.s.base ? .66 : 1), a: m.a * o.px / (o.s.base ? .66 : 1) }; };
    const L = []; let cur = [], x = 0, start = L0 + ind, first = true; const mark = p.mark && (p.mark.pic ? { pic: p.mark.pic, s: p.mark.s, ...font(p.mark.s, 'x'), w: p.mark.s.sz * z * k } : size({ t: p.mark.t, s: p.mark.s, ...font(p.mark.s, p.mark.t) }));
    let x0 = first ? start : L0; if (mark) { x0 = Math.max(L0, start + mark.w); if (ind >= 0) x0 = Math.max(x0, start + mark.w + (ind > 0 ? 0 : g.measureText(' ').width)); }
    const push = (br) => { L.push({ W: cur, x0, first, br }); cur = []; first = false; x0 = L0; x = 0; };
    for (let i = 0; i < W.length; i++) { const o = W[i]; if (o.br) { cur.push(o); push(true); continue; }
      if (o.tab) { const pos = x0 + x, T = p.tabs.map((t) => ({ p: t.p * k / EMU, a: t.a })).find((t) => t.p > pos + .5); let to = T ? T.p : (Math.floor(pos / (p.tab * k / EMU) + 1e-6) + 1) * p.tab * k / EMU; if (first && !T && pos < L0 - .5) to = L0; if (T && T.a !== 'l') { let w = 0; for (let j = i + 1; j < W.length && !W[j].tab && !W[j].br; j++) w += W[j].w; to = Math.max(pos, to - (T.a === 'ctr' ? w / 2 : w)); } o.w = to - pos; cur.push(o); x += o.w; continue; }
      // (a word can be several pieces: they stay together)
      let w = o.w, j = i; if (!o.sp && !o.glue) while (W[j + 1] && !W[j + 1].sp && !W[j + 1].tab && !W[j + 1].br && (W[j + 1].glue || W[j + 1].s !== W[j].s && !/[-–—]$/.test(W[j].t) && !W[j + 1].brk && !W[j].brk)) w += W[++j].w;
      if (wrap && !o.sp && !o.glue && cur.length && x0 + x + w > width - rm + .5) { if (cur.some((c) => !c.sp)) push(); }
      if (wrap && !o.sp && w > width - rm - x0 - x + .5 && j === i && o.t.length > 1 && !cur.some((c) => !c.sp && !c.tab)) { g.font = o.f; g.letterSpacing = (o.s.sp * z * k).toFixed(3) + 'px'; const C = [...o.t]; let n = C.length - 1; while (n > 1 && g.measureText(C.slice(0, n).join('')).width > width - rm - x0 - x) n--; const b = size({ ...o, t: C.slice(n).join('') }), a = size({ ...o, t: C.slice(0, n).join('') }); cur.push(a); push(); W.splice(i + 1, 0, b); continue; } // a word longer than the line
      for (let n = i; n <= j; n++) { cur.push(W[n]); x += W[n].w; } i = j; }
    if (cur.length || !L.length || L[L.length - 1].br) push();
    const pct = (v) => (v ? v.p !== undefined ? v.p : 0 : 0), pts = (v) => (v && v.v !== undefined ? v.v * k * z : 0), big = (l) => { const Q = l.W.length ? l.W : [{ s: p.end, ...font(p.end, 'x') }]; let h = 0, a = 0; for (const o of Q) { const m = lh(o); h = Math.max(h, m.h); a = Math.max(a, m.a); } return { h, a }; };
    L.forEach((l, li) => { const m = big(l); let h = m.h, a = m.a; if (p.ln.v !== undefined) { h = p.ln.v * k * z * zl; a = h * .8; } else { const f = Math.max(.1, p.ln.p - (1 - zl)); h = m.h * f; a = m.a + h - m.h; }
      if (li === 0 && pi > 0) y += pts(p.bef) + pct(p.bef) * m.h * 1; while (l.W.length && l.W[l.W.length - 1].sp && !l.br) l.W.pop(); if (l.br && l.W.length > 1) { let e = l.W.length - 1; while (e > 0 && l.W[e - 1].sp) { l.W.splice(e - 1, 1); e--; } }
      const tw = l.W.reduce((s, o) => s + (o.w || 0), 0), avail = width - rm - l.x0; let gap = 0, dx = p.al === 'c' ? (avail - tw) / 2 : p.al === 'r' ? avail - tw : 0; if (p.al === 'j' && (p.dist || !l.br && li < L.length - 1)) { const n = l.W.filter((o) => o.sp).length; if (n && avail > tw) gap = (avail - tw) / n; } if (p.rtl && p.al === 'j') dx = avail - tw;
      out.push({ W: l.W, x: l.x0 + dx, tw, gap, y: y + a, top: y, h, mark: l.first ? mark : null, mx: p.rtl ? width - start - (mark ? mark.w : 0) : start + (p.al === 'l' || p.al === 'j' ? 0 : dx), rtl: p.rtl, width, x0: l.x0, p }); y += h; });
    const m = big(L[L.length - 1]); if (pi < P.length - 1) y += pts(p.aft) + pct(p.aft) * m.h; });
  return { L: out, h: y, w: out.reduce((m, l) => Math.max(m, l.x0 + l.tw), 0) };
}
// the order in which the pieces of a line stand, when some of it is written from right to left
function visual(L, rtl) {
  if (!rtl && !L.some((o) => o.t && RTL.test(o.t))) return L; const lev = L.map((o) => (o.t && RTL.test(o.t) ? 1 : o.t && !NEUTRAL.test(o.t) ? (rtl ? 2 : 0) : o.t && /\d/.test(o.t) ? 2 : -1));
  for (let i = 0; i < lev.length; i++) if (lev[i] < 0) { let a = i - 1, b = i; while (b < lev.length && lev[b] < 0) b++; const l = a >= 0 ? lev[a] : rtl ? 1 : 0, r = b < lev.length ? lev[b] : rtl ? 1 : 0, v = l === r ? l : rtl ? 1 : 0; for (let j = i; j < b; j++) lev[j] = v; i = b - 1; }
  const R = L.map((o, i) => [o, lev[i]]); for (let l = Math.max(...lev); l > 0; l--) for (let i = 0; i < R.length; i++) if (R[i][1] >= l) { let j = i; while (j < R.length && R[j][1] >= l) j++; R.splice(i, j - i, ...R.slice(i, j).reverse()); i = j; } return R.map((r) => r[0]);
}
// writes them. X, Y: where the text begins
async function write(g, M, X, Y, x, k, z, ph) {
  g.textRendering = 'geometricPrecision'; g.fontKerning = 'normal'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const ink = async (s, b) => (s.fill ? s.fill.c ? css(s.fill.c) : s.fill.st ? css(color(s.fill.e, x) || [0, 0, 0, 1]) : await paint(s.fill.e, x, g, b, ph) : '#000'), box = [X, Y, Math.max(1, M.L[0] ? M.L[0].width : 1), Math.max(1, M.h)];
  for (const l of M.L) {
    const y = Y + l.y; if (l.mark) { if (l.mark.pic) { const s = l.mark.w; g.drawImage(l.mark.pic, X + l.mx, y - s * .85, s, s); } else { const c = await ink(l.mark.s, box); if (c) { g.font = l.mark.f; g.letterSpacing = '0px'; g.fillStyle = c; g.fillText(l.mark.t, X + l.mx, y); } } }
    const V = visual(l.W.filter((o) => !o.br), l.rtl), J = []; let p = X + l.x; if (l.rtl) p = X + l.x - l.x0;
    // (pieces that belong together are written in one go, so that letters join)
    for (const o of V) { const w = o.w + (o.sp ? l.gap : 0), a = J[J.length - 1]; if (a && !o.tab && !a.tab && a.o.s === o.s && a.o.f === o.f && !l.gap && !RTL.test(a.t) && !RTL.test(o.t)) { a.t += o.t; a.w += w; } else J.push({ o, t: o.t, x: p, w, tab: o.tab }); p += w; }
    for (const { o, t, x: px, w } of J) {
      const s = o.s, up = -s.base * s.sz * z * k * .9, by = y + (s.base > 0 ? -s.sz * z * k * Math.min(.45, s.base) : s.base < 0 ? -s.sz * z * k * Math.max(-.3, s.base) : 0); void up; if (s.hl) { const m = metrics(o.f); g.fillStyle = css(s.hl); g.fillRect(px, by - m.a * o.px, w, m.h * o.px); }
      const c = await ink(s, s.fill && s.fill.e && /grad|blip|patt/.test(s.fill.e.localName) ? [px, by - o.px * .8, Math.max(1, w), o.px] : box); g.font = o.f; g.letterSpacing = (s.sp * z * k).toFixed(3) + 'px'; g.direction = RTL.test(t) ? 'rtl' : 'ltr'; g.save(); if (s.fx) for (const e of kids(s.fx)) if (e.localName === 'outerShdw' || e.localName === 'glow') shade(g, e, x); else if (e.localName !== 'innerShdw') skip('text with the effect ' + e.localName);
      const put = (f) => g[f](t, RTL.test(t) ? px + w : px, by); if (RTL.test(t)) g.textAlign = 'right'; if (c && t && !/^\s*$/.test(t)) { g.fillStyle = c; put('fillText'); } g.shadowColor = 'transparent'; if (s.ln && t.trim()) { const q = await paint(fillOf(s.ln.e), x, g, box, ph); if (q) { g.strokeStyle = q; g.lineWidth = Math.max(.5, s.ln.w * x.px); g.lineJoin = 'round'; put('strokeText'); } } g.restore();
      if (c && (s.u || s.strike) && w > 0) { g.fillStyle = c; const t0 = Math.max(1, o.px * (/heavy/i.test(s.uStyle) ? .1 : .055)); if (s.u) { g.fillRect(px, by + o.px * .1, w, t0); if (/dbl/.test(s.uStyle)) g.fillRect(px, by + o.px * .1 + t0 * 2, w, t0); } if (s.strike) { if (s.dbl) { g.fillRect(px, by - o.px * .32, w, t0); g.fillRect(px, by - o.px * .2, w, t0); } else g.fillRect(px, by - o.px * .27, w, t0); } }
    }
  }
}
// a shadow or a glow, by the canvas's own
function shade(g, e, x, ph, turn = 0) { const c = color(e, x, ph) || [0, 0, 0, 1], glow = e.localName === 'glow', d = num(e, 'dist') * x.px, a = num(e, 'dir') / 6e4 * RAD + (at(e, 'rotWithShape') !== '0' ? turn * RAD : 0); g.shadowColor = css(c); g.shadowBlur = glow ? num(e, 'rad') * x.px * 1.2 : num(e, 'blurRad') * x.px; g.shadowOffsetX = glow ? 0 : d * Math.cos(a); g.shadowOffsetY = glow ? 0 : d * Math.sin(a); }

// a text in a box: [x, y, w, h] in pixels. T as in read(), bp: the text's box properties, the nearest first
export async function textIn(g, T, bp, b, x, ph) {
  const get = (k, d) => { for (const e of bp) if (at(e, k) !== null) return at(e, k); return d; }, P = await read(T, x); if (!P.some((p) => p.R.length)) return { h: 0 };
  const warp = bp.map((e) => kid(e, 'prstTxWarp')).find(Boolean); if (warp && !/^(textNoShape|textPlain)$/.test(at(warp, 'prst') || '')) skip('text in a form (WordArt)'); if (num(bp[0], 'numCol', 1) > 1) skip('text in columns');
  const vert = get('vert', 'horz'), k = x.px * EMU, i = (n, d) => +get(n, d) * x.px, turn = { vert: 90, eaVert: 90, vert270: 270 }[vert]; if (vert !== 'horz' && turn === undefined) skip('text written from top to bottom'); if (vert === 'eaVert' && P.some((p) => p.R.some((r) => CJK.test(r.t)))) skip('text written from top to bottom');
  let [X, Y, W, H] = b, il = i('lIns', 91440), it = i('tIns', 45720), ir = i('rIns', 91440), ib = i('bIns', 45720); g.save(); if (turn) { g.translate(X + W / 2, Y + H / 2); g.rotate(turn * RAD);[X, Y, W, H] = [-H / 2, -W / 2, H, W];[il, it, ir, ib] = turn === 90 ? [it, ir, ib, il] : [ib, il, it, ir]; }
  const rot = num(bp[0], 'rot'); if (rot) { g.translate(X + W / 2, Y + H / 2); g.rotate(rot / 6e4 * RAD); X = -W / 2; Y = -H / 2; }
  const wrap = get('wrap', 'square') !== 'none', fit = bp.map((e) => kids(e).find((c) => /Autofit$|AutoFit$/.test(c.localName))).find(Boolean), norm = fit && fit.localName === 'normAutofit'; let z = norm ? num(fit, 'fontScale', 1e5) / 1e5 : 1, zl = norm ? 1 - num(fit, 'lnSpcReduction') / 1e5 : 1; const iw = Math.max(1, W - il - ir), ih = H - it - ib;
  // (a file that says how much smaller its text is has it from PowerPoint: that counts, also where the text is still too high)
  let M = lines(P, iw, k, z, zl, wrap); if (norm && at(fit, 'fontScale') === null && at(fit, 'lnSpcReduction') === null && M.h > ih * 1.05 && ih > 0 && T.fit !== false) { let a = .25, o = z; for (let n = 0; n < 7; n++) { const m = (a + o) / 2; if (lines(P, iw, k, m, zl, wrap).h > ih) o = m; else a = m; } z = a; M = lines(P, iw, k, z, zl, wrap); }
  const an = T.anchor || get('anchor', 't'); let top = Y + it + (an === 'ctr' ? (ih - M.h) / 2 : an === 'b' ? ih - M.h : 0), left = X + il; if (yes(get('anchorCtr', '0'))) left += (iw - (wrap ? Math.min(iw, M.w) : M.w)) / 2 - (P[0].al === 'c' ? (iw - Math.min(iw, M.w)) / 2 : P[0].al === 'r' ? iw - Math.min(iw, M.w) : 0); await write(g, M, left, top, x, k, z, ph); g.restore(); return { h: M.h + it + ib };
}
// how high the text of a table's cell is
async function heightOf(T, w, x) { const P = await read(T, x); return lines(P, Math.max(1, w), x.px * EMU, 1, 1, true).h; }

/* one presentation */
// svg: makes a picture of an SVG file, which needs a page
export async function openSlides(files, bytes, svg) {
  const docs = new Map(), rels = new Map(), images = new Map(), TD = new TextDecoder();
  const xml = async (p) => { if (docs.has(p)) return docs.get(p); const f = files.get(p); let d = null; if (f) { d = parse(TD.decode(await bytes(f)).replace(/^\uFEFF/, '').replace(/<!\[(if|endif)[^>]*>/g, '')); } if (docs.size > 60) for (const k of docs.keys()) if (/slides\//.test(k)) docs.delete(k); docs.set(p, d); return d; };
  const relsOf = async (p) => { if (rels.has(p)) return rels.get(p); const r = await xml(p.replace(/([^/]+)$/, '_rels/$1.rels')), m = new Map(); for (const e of kids(r)) m.set(at(e, 'Id'), { t: at(e, 'TargetMode') === 'External' ? '' : join(p, at(e, 'Target') || ''), k: (at(e, 'Type') || '').split('/').pop() }); rels.set(p, m); return m; };
  // (the last pictures are kept: a background is on many slides)
  const image = async (name) => { if (images.has(name)) { const v = images.get(name); images.delete(name); images.set(name, v); return v; } const f = files.get(name); let i = null; if (f) { const b = await bytes(f); if (b.length) try { if (/\.[ew]mf$/i.test(name)) i = await drawMeta(b).catch((e) => skip(`a picture in the format ${name.slice(-3).toUpperCase()} (${e.message})`)); else if (/\.tiff?$/i.test(name)) i = await drawTiff(b).catch((e) => skip(`a picture in the format TIFF (${e.message})`)); else if (/\.svg$/i.test(name)) i = await svg(b); else i = await createImageBitmap(new Blob([b]), { imageOrientation: 'none' }); } catch (e) { if (e instanceof Skip) throw e; skip('a picture that can\'t be read'); } } images.set(name, i); if (images.size > 8) { const [k, v] = images.entries().next().value; images.delete(k); if (v && v.close) v.close(); } return i; };
  const main = [...(await relsOf('')).values()].find((r) => r.k === 'officeDocument')?.t || 'ppt/presentation.xml', pres = await xml(main), pr = await relsOf(main), size = kid(pres, 'sldSz'), W = num(size, 'cx', 9144000), H = num(size, 'cy', 6858000);
  const parts = kids(kid(pres, 'sldIdLst'), 'sldId').map((e) => pr.get(e.other('id'))?.t), themes = new Map(), styles = await xml(join(main, 'tableStyles.xml'));
  const theme = async (p) => { if (themes.has(p)) return themes.get(p); const e = kid(await xml(p), 'themeElements'), colors = {}, F = kid(e, 'fontScheme'), f = (n) => { const o = kid(F, n), g = (k) => at(kid(o, k), 'typeface') || ''; return { lt: g('latin'), ea: g('ea'), cs: g('cs') }; }, t = { colors, fonts: { mj: f('majorFont'), mn: f('minorFont') }, fmt: kid(e, 'fmtScheme'), path: p }; for (const c of kids(kid(e, 'clrScheme'))) colors[c.localName] = color(c, { theme: t, map: {} }); themes.set(p, t); return t; };
  const mapOf = (e) => { const m = {}; if (e) for (const a of e.attributes) m[a.name] = a.value; return m; }, DEF = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
  // everything a slide stands on
  async function stack(part) {
    const s = await xml(part), sr = await relsOf(part), by = (m, k) => [...m.values()].find((r) => r.k === k)?.t, lp = by(sr, 'slideLayout'), l = lp && await xml(lp), lr = lp ? await relsOf(lp) : new Map(), mp = by(lr, 'slideMaster'), m = mp && await xml(mp), mr = mp ? await relsOf(mp) : new Map(), tp = by(mr, 'theme') || [...files.keys()].find((k) => /theme\/theme1\.xml$/.test(k)), over = (e) => kid(e, 'clrMapOvr', 'overrideClrMapping');
    if (!s) throw new Error('a slide is missing'); return { s, l, m, sr, lr, mr, part, lp, mp, theme: await theme(tp), tr: await relsOf(tp), map: Object.assign({}, DEF, mapOf(over(s) || over(l) || kid(m, 'clrMap'))) };
  }
  const phOf = (sp) => kid(kids(sp)[0], 'nvPr', 'ph'), KIND = { ctrTitle: 'title', subTitle: 'body', obj: 'body', '': 'body' }, kind = (p) => { const t = at(p, 'type') || ''; return KIND[t] || t; };
  // the same placeholder further up
  const find = (tree, ph, exact) => { if (!tree || !ph) return null; const L = kids(kid(tree, 'cSld', 'spTree')).filter((e) => phOf(e)), i = at(ph, 'idx') || '0', t = at(ph, 'type') || ''; return (exact && (L.find((e) => (at(phOf(e), 'idx') || '0') === i && (kind(phOf(e)) === kind(ph) || i !== '0')) || L.find((e) => (at(phOf(e), 'type') || '') === t && t))) || L.find((e) => kind(phOf(e)) === kind(ph)) || (/^(body|pic|chart|tbl|dgm|media|clipArt)$/.test(kind(ph)) ? L.find((e) => kind(phOf(e)) === 'body') : null) || null; };

  let same = {};
  async function draw(n, w, h, { back = true, num: no = 0, loose = false } = {}) {
    const st = await stack(parts[n]), C = canvas(w, h), g = C.getContext('2d'), px = w / W; g.imageSmoothingQuality = 'high'; const D0 = { image }, base = { theme: st.theme, map: st.map, px, num: no, D: D0, W, H, xml, relsOf, styles, text: { textIn, heightOf } };
    const ctx = (r) => Object.assign({}, base, { rel: (id) => r.get(id)?.t || '', rels: r }), xs = ctx(st.sr), xl = ctx(st.lr), xm = ctx(st.mr), xt = ctx(st.tr);
    if (back) {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      for (const [e, x] of [[st.s, xs], [st.l, xl], [st.m, xm]]) { const bg = kid(e, 'cSld', 'bg'); if (!bg) continue; const p = kid(bg, 'bgPr'), r = kid(bg, 'bgRef'); let f = fillOf(p), y = x, ph = null; if (r) { const i = num(r, 'idx'), F = i > 1000 ? kids(kid(st.theme.fmt, 'bgFillStyleLst'))[i - 1001] : kids(kid(st.theme.fmt, 'fillStyleLst'))[i - 1]; f = F; y = xt; ph = color(r, x); } const c = await paint(f, y, g, [0, 0, w, h], ph); if (c) { g.fillStyle = c; g.fillRect(0, 0, w, h); } break; }
    }
    const deck = { loose, st, xs, xl, xm, xt, w, h };
    if (!/^(0|false)$/.test(at(st.s, 'showMasterSp') || '')) { // (what slides of one kind have in common is drawn once, unless it says which slide it is)
      const under = async (g) => { if (st.m && !/^(0|false)$/.test(at(st.l, 'showMasterSp') || '')) await tree(g, kid(st.m, 'cSld', 'spTree'), xm, deck, true); if (st.l) await tree(g, kid(st.l, 'cSld', 'spTree'), xl, deck, true); }, key = [st.lp, st.mp, w, h, loose, JSON.stringify(st.map)].join();
      if (!st.l || [st.m, st.l].some((e) => kids(kid(e, 'cSld', 'spTree')).some((o) => !phOf(o) && all(o, 'fld').length))) await under(g); else { if (same.key !== key) { const c = canvas(w, h), k = c.getContext('2d'); k.imageSmoothingQuality = 'high'; await under(k); same = { key, c }; } g.drawImage(same.c, 0, 0); } }
    await tree(g, kid(st.s, 'cSld', 'spTree'), xs, deck, false);
    for (const e of kids(kid(st.s, 'cSld', 'controls'), 'control')) { const v = await old(xs, at(e, 'spid') || ''); if (v) g.drawImage(v.i, ...v.b); else if (!loose) skip('a control (ActiveX)'); } return C;
  }
  async function tree(g, t, x, d, up) { for (const e of kids(t)) { if (/^(nvGrpSpPr|grpSpPr|extLst)$/.test(e.localName) || up && phOf(e)) continue; await thing(g, e, x, d, null, null); } }
  // where something is: middle, size, turn and mirroring on the slide in pixels, inside its groups (G)
  function place(x, xf, G) {
    if (!xf) return null; const o = kid(xf, 'off'), e = kid(xf, 'ext'); if (!o || !e) return null; let w = num(e, 'cx') * x.px, h = num(e, 'cy') * x.px, cx = num(o, 'x') * x.px + w / 2, cy = num(o, 'y') * x.px + h / 2, r = num(xf, 'rot') / 6e4, fh = yes(at(xf, 'flipH')), fv = yes(at(xf, 'flipV'));
    for (let q = G; q; q = q.up) { const side = Math.abs(((r % 180) + 180) % 180 - 90) < 45; let dx = (cx - q.ccx) * q.sx, dy = (cy - q.ccy) * q.sy;[w, h] = side ? [w * q.sy, h * q.sx] : [w * q.sx, h * q.sy]; if (q.fh) { dx = -dx; r = -r; fh = !fh; } if (q.fv) { dy = -dy; r = -r; fv = !fv; } const a = q.r * RAD; cx = q.cx + dx * Math.cos(a) - dy * Math.sin(a); cy = q.cy + dx * Math.sin(a) + dy * Math.cos(a); r += q.r; }
    return { cx, cy, w, h, r, fh, fv };
  }
  async function thing(g, e, x, d, G, grp) {
    if (!d.loose) return one(g, e, x, d, G, grp);
    // loose: goes on without what can't be drawn
    const c = canvas(d.w, d.h); try { await one(c.getContext('2d'), e, x, d, G, grp); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore(); } catch (o) { if (!(o instanceof Skip)) console.error('SlideWall', o); }
  }
  async function one(g, e, x, d, G, grp) {
    const n = e.localName, nv = kids(e)[0], c = kid(nv, 'cNvPr'); if (c && yes(at(c, 'hidden'))) return;
    if (n === 'grpSp') {
      const p = kid(e, 'grpSpPr'), xf = kid(p, 'xfrm'), o = kid(xf, 'off'), q = kid(xf, 'ext'), co = kid(xf, 'chOff'), ce = kid(xf, 'chExt'); let N = G; if (o && q) { const w = num(q, 'cx'), h = num(q, 'cy'), cw = num(ce, 'cx', w), ch = num(ce, 'cy', h); N = { cx: (num(o, 'x') + w / 2) * x.px, cy: (num(o, 'y') + h / 2) * x.px, ccx: (num(co, 'x') + cw / 2) * x.px, ccy: (num(co, 'y') + ch / 2) * x.px, sx: cw ? w / cw : 1, sy: ch ? h / ch : 1, r: num(xf, 'rot') / 6e4, fh: yes(at(xf, 'flipH')), fv: yes(at(xf, 'flipV')), up: G }; }
      const f = fillOf(p), P = place(x, xf, G), own = f && f.localName !== 'grpFill' ? { f, b: P ? [P.cx - P.w / 2, P.cy - P.h / 2, P.w, P.h] : [0, 0, d.w, d.h] } : grp, fx = effects(p, null, x); if (fx) { const L = canvas(d.w, d.h); for (const k of kids(e)) if (!/^(nvGrpSpPr|grpSpPr|extLst)$/.test(k.localName)) await thing(L.getContext('2d'), k, x, d, N, own); lay(g, L, fx, x, null, P); return; }
      for (const k of kids(e)) if (!/^(nvGrpSpPr|grpSpPr|extLst)$/.test(k.localName)) await thing(g, k, x, d, N, own); return;
    }
    if (n === 'graphicFrame') { const P = place(x, kid(e, 'xfrm'), G), q = kid(e, 'graphic', 'graphicData'), k = q && kids(q)[0]; if (!P || !k) return; g.save(); if (P.r) { g.translate(P.cx, P.cy); g.rotate(P.r * RAD); g.translate(-P.cx, -P.cy); } try { const b = [P.cx - P.w / 2, P.cy - P.h / 2, P.w, P.h];
      if (k.localName === 'tbl') await grid(g, k, x, d, b); else if (k.localName === 'chart') { const p = x.rel(k.other('id')), y = Object.assign({}, x, { rels: await relsOf(p) }); y.rel = (id) => y.rels.get(id)?.t || ''; const o = [...y.rels.values()].find((r) => r.k === 'themeOverride'); if (o) { const c = kid(await xml(o.t), 'clrScheme'), t = { ...x.theme, colors: { ...x.theme.colors } }; for (const e of kids(c)) t.colors[e.localName] = color(e, { theme: t, map: {} }); y.theme = t; } await drawChart(g, await xml(p), y, b, { paint, line, fillOf, kids, kid, at, num, color, css, stroke, skip }); }
      else if (k.localName === 'relIds') { const dp = x.rel(k.other('dm')), data = await xml(dp), id = at(all(data, 'dataModelExt')[0], 'relId'), p = id && x.rel(id); let s = p && await xml(p); const made = !s || !kids(kid(s, 'spTree')).some((o) => /^(sp|pic|grpSp)$/.test(o.localName)); if (made) { const t = data && smart(data, P.w / x.px, P.h / x.px, { kids, kid, at }); if (!t) return; s = parse(t); } const y = Object.assign({}, x, { rels: await relsOf(made ? dp : p) }); y.rel = (i) => y.rels.get(i)?.t || ''; const N = { cx: P.cx, cy: P.cy, ccx: P.w / 2, ccy: P.h / 2, sx: 1, sy: 1, r: 0, up: null }; for (const o of kids(kid(s, 'spTree'))) if (!/^(nvGrpSpPr|grpSpPr)$/.test(o.localName)) await thing(g, o, y, d, N, null); }
      else if (k.localName === 'oleObj' || all(k, 'pic').length) { const p = all(k, 'pic')[0]; if (!p) { const v = await old(x, at(k, 'spid') || ''); if (!v) skip('an object of another program'); g.drawImage(v.i, P.cx - P.w / 2, P.cy - P.h / 2, P.w, P.h); return; } g.restore(); g.save(); await thing(g, p, x, d, G, grp); } else skip('something of the kind ' + k.localName); } finally { g.restore(); } return; }
    if (n === 'sp' || n === 'cxnSp' || n === 'pic') return form(g, e, x, d, G, grp); if (n === 'contentPart') skip('handwriting'); if (n !== 'extLst') skip('something of the kind ' + n);
  }
  // the picture that an old file keeps of an object (its drawing is in an older language, beside the slide)
  async function old(x, id) {
    const p = [...x.rels.values()].find((r) => r.k === 'vmlDrawing')?.t, v = p && id && await xml(p); if (!v) return null; const s = all(v, 'shape').find((e) => [...e.attributes].some((a) => /^(id|spid)$/.test(a.localName) && a.value === (/^_/.test(id) ? id : '_x0000_s' + id))), m = all(s, 'imagedata')[0], q = m && [...m.attributes].find((a) => a.localName === 'relid' || a.name === 'r:id'), n = q && (await relsOf(p)).get(q.value)?.t, i = n && await x.D.image(n); if (!i) return null;
    const S = Object.fromEntries((at(s, 'style') || '').split(';').map((o) => o.split(':').map((u) => u.trim()))), u = (o) => { const w = /^(-?[\d.]+)(\w*)/.exec(o || '0'); return +w[1] * ({ in: 914400, cm: 36e4, mm: 36e3, px: 9525, pt: 12700 }[w[2]] || 9525) * x.px; }; return { i, b: [u(S.left) + u(S['margin-left']), u(S.top) + u(S['margin-top']), u(S.width), u(S.height)] };
  }
  function effects(p, ref, x) { let e = kid(p, 'effectLst'); if (!e && !kid(p, 'effectDag') && ref && num(ref, 'idx') > 0) e = kid(kids(kid(x.theme.fmt, 'effectStyleLst'))[num(ref, 'idx') - 1], 'effectLst'); if (kid(p, 'effectDag')) skip('special effects'); if (!e) return null; const L = kids(e); return L.length ? { L, ph: ref ? color(ref, x) : null } : null; }
  // a finished thing onto the slide, with its shadow, glow, soft edge and reflection
  function lay(g, L, fx, x, d, P) {
    const F = (n) => fx.L.find((e) => e.localName === n), s = F('outerShdw'), gl = F('glow'), so = F('softEdge'), re = F('reflection'), pr = F('prstShdw'); if (F('innerShdw')) skip('a shadow inside a shape'); if (so) { const r = num(so, 'rad') * x.px, A = canvas(L.width, L.height), a = A.getContext('2d'); a.filter = `blur(${(r / 2).toFixed(1)}px)`; const N = canvas(L.width, L.height), n = N.getContext('2d'); n.fillRect(0, 0, L.width, L.height); n.globalCompositeOperation = 'destination-out'; n.drawImage(L, 0, 0); n.drawImage(L, 0, 0); a.drawImage(N, 0, 0); a.drawImage(N, 0, 0); a.filter = 'none'; const l = L.getContext('2d'); l.save(); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'destination-out'; l.drawImage(A, 0, 0); l.drawImage(A, 0, 0); l.restore(); }
    if (re && P) { const H0 = P.h, top = P.cy + P.h / 2, y = top + num(re, 'dist') * x.px, R = canvas(L.width, L.height), r = R.getContext('2d'); r.translate(0, y + top); r.scale(1, -1); r.drawImage(L, 0, 0); r.setTransform(1, 0, 0, 1, 0, 0); const G = r.createLinearGradient(0, y, 0, y + H0), a = num(re, 'stA', 1e5) / 1e5, b = num(re, 'endA') / 1e5, p0 = num(re, 'stPos') / 1e5, p1 = num(re, 'endPos', 1e5) / 1e5; G.addColorStop(cl(p0), `rgba(0,0,0,${a})`); G.addColorStop(cl(Math.max(p0, p1)), `rgba(0,0,0,${b})`); if (p1 < 1) G.addColorStop(1, 'rgba(0,0,0,0)'); r.globalCompositeOperation = 'destination-in'; r.fillStyle = G; r.fillRect(0, 0, R.width, R.height); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); const bl = num(re, 'blurRad') * x.px; if (bl > .5) g.filter = `blur(${(bl / 2).toFixed(1)}px)`; g.drawImage(R, 0, 0); g.restore(); }
    // (only the part round it: a soft shadow of a whole slide takes long. Its text can be larger than itself, so with room to spare)
    let R = [0, 0, L.width, L.height]; if (P) { const m = Math.hypot(P.w, P.h) * .75 + 90 * L.width / 960, l = Math.max(0, Math.floor(P.cx - m)), t = Math.max(0, Math.floor(P.cy - m)), w = Math.min(L.width, Math.ceil(P.cx + m)) - l, h = Math.min(L.height, Math.ceil(P.cy + m)) - t; if (w < 1 || h < 1) return; R = [l, t, w, h]; } const put = () => g.drawImage(L, ...R, ...R);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); if (gl) { g.save(); shade(g, gl, x, fx.ph); put(); put(); g.restore(); } if (s || pr) shade(g, s || pr, x, fx.ph, P ? P.r : 0); put(); g.restore();
  }
  async function form(g0_, e, x, d, G, grp) {
    const { st } = d, ph = phOf(e), lay1 = x === d.xs && ph ? find(st.l, ph, true) : null, mas = ph ? find(st.m, lay1 ? phOf(lay1) : ph, false) : null, chain = [e, lay1, mas].filter(Boolean), PR = chain.map((c) => kid(c, 'spPr')).filter(Boolean), sty = kid(e, 'style') || chain.slice(1).map((c) => kid(c, 'style')).find(Boolean), O = kid(e, 'style') ? [kid(e, 'spPr')] : PR, xf = PR.map((p) => kid(p, 'xfrm')).find((q) => kid(q, 'off')), P = place(x, xf, G); if (!P) return;
    const pic = e.localName === 'pic', ref = (n) => kid(sty, n), X = -P.w / 2, Y = -P.h / 2, b = [0, 0, P.w, P.h], ge = PR.map((p) => kids(p).find((k) => /Geom$/.test(k.localName))).find(Boolean), fx = effects(PR.find((p) => kid(p, 'effectLst') || kid(p, 'effectDag')) || null, ref('effectRef'), x), T3 = PR.map((p) => kid(p, 'sp3d')).find((q) => q && (kid(q, 'bevelT') || num(q, 'extrusionH')) && at(q, 'prstMaterial') !== 'flat'), cam = PR.map((p) => kid(p, 'scene3d', 'camera')).find(Boolean); void T3; if (cam && (kid(cam, 'rot') && ['lat', 'lon'].some((k) => num(kid(cam, 'rot'), k)) || /isometric|oblique|perspective(?!Front)/i.test(at(cam, 'prst') || ''))) skip('a shape turned in 3D');
    let S; if (ge && ge.localName === 'custGeom') { const adj = {}; S = custom(ge, P.w, P.h, adj, kids); } else { const nme = (ge && at(ge, 'prst')) || (e.localName === 'cxnSp' ? 'line' : 'rect'), adj = {}; for (const a of kids(kid(ge, 'avLst'), 'gd')) { const m = /^val\s+(-?[\d.]+)/.exec(at(a, 'fmla') || ''); if (m) adj[at(a, 'name')] = +m[1]; } S = shape(nme, P.w, P.h, adj) || skip('the shape ' + nme); }
    // its own canvas when it has a shadow or the like: that falls from all of it together
    const L = fx ? canvas(d.w, d.h) : null, g = L ? L.getContext('2d') : g0_; g.imageSmoothingQuality = 'high'; g.save(); g.translate(P.cx, P.cy); g.rotate(P.r * RAD); g.save(); g.scale(P.fh ? -1 : 1, P.fv ? -1 : 1); g.translate(X, Y);
    // fill
    let f = O.map(fillOf).find(Boolean), phc = null, y = x; const fr = ref('fillRef'); if (!f && fr && num(fr, 'idx') > 0) { const i = num(fr, 'idx'); phc = color(fr, x); f = i > 1000 ? kids(kid(st.theme.fmt, 'bgFillStyleLst'))[i - 1001] : kids(kid(st.theme.fmt, 'fillStyleLst'))[i - 1]; if (f && f.localName === 'blipFill') y = d.xt; } if (!f) f = PR.map(fillOf).find(Boolean);
    if (pic) { if (f && f.localName !== 'noFill') { const c = await paint(f, y, g, b, phc, grp); if (c) { g.fillStyle = c; g.fill(S.paths[0].d); } } f = kid(e, 'blipFill'); y = x; }
    const gb = grp && f && f.localName === 'grpFill' ? { f: grp.f, b: [grp.b[0] - P.cx + P.w / 2, grp.b[1] - P.cy + P.h / 2, grp.b[2], grp.b[3]] } : null, style = f ? await paint(f, y, g, b, phc, gb) : null;
    if (style) for (const p of S.paths) if (p.fill !== 'none') { g.fillStyle = style; g.fill(p.d, p.rule); const v = { lighten: [255, .4], lightenLess: [255, .2], darken: [0, .4], darkenLess: [0, .2] }[p.fill]; if (v) { g.fillStyle = `rgba(${v[0]},${v[0]},${v[0]},${v[1]})`; g.fill(p.d, p.rule); } }
    // line
    const lr = ref('lnRef'), li = num(lr, 'idx'), tl = li > 0 ? kids(kid(st.theme.fmt, 'lnStyleLst'))[li - 1] : null, ls = await line([...O.map((p) => kid(p, 'ln')), tl], x, g, b, lr ? color(lr, x) : null, gb); if (ls) for (const p of S.paths) if (p.stroke) stroke(g, ls, p); g.restore();
    // text: never mirrored; upside down when the shape is
    const tb = kid(e, 'txBody'); if (tb && kids(tb, 'p').length) {
      const t = ph ? kind(ph) : '', ms = kid(st.m, 'txStyles'), up = chain.slice(1).map((c) => kid(c, 'txBody')), lists = [kid(tb, 'lstStyle'), ...up.map((u) => kid(u, 'lstStyle')), ...(ph ? [kid(ms, t === 'title' ? 'titleStyle' : /^(body|pic|chart|tbl|dgm|media|clipArt)$/.test(t) ? 'bodyStyle' : 'otherStyle')] : []), kid(pres, 'defaultTextStyle'), kid(ms, 'otherStyle')], bp = [tb, ...up].map((u) => kid(u, 'bodyPr')).filter(Boolean), fo = ref('fontRef');
      const tx = kid(e, 'txXfrm'), Q = tx ? place(x, tx, G) : null; let q = [S.box[0], S.box[1], S.box[2] - S.box[0], S.box[3] - S.box[1]]; if (P.fh) q[0] = P.w - q[0] - q[2]; if (P.fv) q[1] = P.h - q[1] - q[3]; if (P.fv) g.rotate(Math.PI); let B = [X + q[0], Y + q[1], q[2], q[3]]; if (P.fv) B = [-B[0] - B[2], -B[1] - B[3], B[2], B[3]]; if (Q) { g.restore(); g.save(); g.translate(Q.cx, Q.cy); g.rotate((Q.r + P.r) * RAD); B = [-Q.w / 2, -Q.h / 2, Q.w, Q.h]; }
      await textIn(g, { body: tb, lists, font: fo, own: 1 + up.length }, bp, B, x, null);
    }
    g.restore(); if (L) lay(g0_, L, fx, x, d, P);
  }
  // tables
  const DEFAULT = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}', NONE = /^\{(2D5ABB26-0587-4C30-8999-92F81FD0307C|5940675A-B579-460E-94D1-54222C63F5DA)\}$/;
  const MED2 = parse('<s xmlns:a="a"><wholeTbl><tcTxStyle><fontRef idx="minor"/><schemeClr val="dk1"/></tcTxStyle><tcStyle><tcBdr><left><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></left><right><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></right><top><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></top><bottom><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></bottom><insideH><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></insideH><insideV><ln w="12700"><solidFill><schemeClr val="lt1"/></solidFill></ln></insideV></tcBdr><fill><solidFill><schemeClr val="accent1"><tint val="20000"/></schemeClr></solidFill></fill></tcStyle></wholeTbl><band1H><tcStyle><fill><solidFill><schemeClr val="accent1"><tint val="40000"/></schemeClr></solidFill></fill></tcStyle></band1H><band1V><tcStyle><fill><solidFill><schemeClr val="accent1"><tint val="40000"/></schemeClr></solidFill></fill></tcStyle></band1V>'
    + ['lastCol', 'firstCol', 'lastRow', 'firstRow'].map((n) => `<${n}><tcTxStyle b="on"><fontRef idx="minor"/><schemeClr val="lt1"/></tcTxStyle><tcStyle><tcBdr>${n === 'lastRow' ? '<top><ln w="38100"><solidFill><schemeClr val="lt1"/></solidFill></ln></top>' : n === 'firstRow' ? '<bottom><ln w="38100"><solidFill><schemeClr val="lt1"/></solidFill></ln></bottom>' : ''}</tcBdr><fill><solidFill><schemeClr val="accent1"/></solidFill></fill></tcStyle></${n}>`).join('') + '</s>');
  async function grid(g, t, x, d, b) {
    const pr = kid(t, 'tblPr'), id = (kid(pr, 'tableStyleId') || {}).textContent || '', on = (k) => yes(at(pr, k)), own = kids(styles, 'tblStyle').find((s) => at(s, 'styleId') === id), sty = kid(pr, 'tableStyle') || own || (id === DEFAULT ? MED2 : null); if (!sty && id && !NONE.test(id)) skip('a table in a style that isn\'t in the file');
    const cw = kids(kid(t, 'tblGrid'), 'gridCol').map((c) => num(c, 'w') * x.px), rows = kids(t, 'tr'), R = rows.length, C = cw.length, sum = cw.reduce((a, v) => a + v, 0), fw = sum ? b[2] / sum : 1; if (Math.abs(fw - 1) < .5 && fw > 0) cw.forEach((v, i) => (cw[i] = v * fw)); const xs = [0]; cw.forEach((v, i) => xs.push(xs[i] + v));
    const cells = rows.map((r) => kids(r, 'tc')), sect = (r, c) => { const L = []; if (!sty) return L; const fr = on('firstRow') && r === 0, lr = on('lastRow') && r === R - 1, fc = on('firstCol') && c === 0, lc = on('lastCol') && c === C - 1, add = (n) => { const s = kid(sty, n); if (s) L.push(s); }; if (fr && fc) add('nwCell'); if (fr && lc) add('neCell'); if (lr && fc) add('swCell'); if (lr && lc) add('seCell'); if (fr) add('firstRow'); if (lr) add('lastRow'); if (fc) add('firstCol'); if (lc) add('lastCol'); if (on('bandRow') && !fr && !lr) add((r - (on('firstRow') ? 1 : 0)) % 2 ? 'band2H' : 'band1H'); if (on('bandCol') && !fc && !lc) add((c - (on('firstCol') ? 1 : 0)) % 2 ? 'band2V' : 'band1V'); add('wholeTbl'); return L; };
    const textOf = (tc, S) => { const E = S.map((s) => kid(s, 'tcTxStyle')).filter(Boolean), f = E.find((e) => kids(e).some((k) => /Clr$/.test(k.localName))), b1 = E.map((e) => at(e, 'b')).find((v) => v && v !== 'def'), i1 = E.map((e) => at(e, 'i')).find((v) => v && v !== 'def'); let font = null; if (f) { const c = color(kids(f).find((k) => /Clr$/.test(k.localName)), x); font = parse(`<fontRef idx="minor"><srgbClr val="${c.slice(0, 3).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}"/></fontRef>`); } return { body: kid(tc, 'txBody'), lists: [kid(tc, 'txBody', 'lstStyle'), kid(pres, 'defaultTextStyle'), kid(d.st.m, 'txStyles', 'otherStyle')], font, own: 1, bold: b1 === 'on', italic: i1 === 'on', fit: false }; };
    const mar = (p) => ['marL', 'marT', 'marR', 'marB'].map((k, i) => num(p, k, i % 2 ? 45720 : 91440) * x.px), span = (tc, k) => Math.max(1, num(tc, k, 1));
    // a row is at least as high as its text
    const rh = rows.map((r) => num(r, 'h') * x.px); for (const pass of [1, 2]) for (let r = 0; r < R; r++) for (let c = 0; c < cells[r].length; c++) { const tc = cells[r][c], rs = span(tc, 'rowSpan'); if (yes(at(tc, 'hMerge')) || yes(at(tc, 'vMerge')) || (rs > 1) !== (pass === 2)) continue; const p = kid(tc, 'tcPr'), m = mar(p), T = textOf(tc, sect(r, c)); if (!T.body || /vert/.test(at(p, 'vert') || '')) continue; const need = await heightOf(T, xs[Math.min(C, c + span(tc, 'gridSpan'))] - xs[c] - m[0] - m[2], x) + m[1] + m[3], have = rh.slice(r, r + rs).reduce((a, v) => a + v, 0); if (need > have) rh[Math.min(R - 1, r + rs - 1)] += need - have; }
    const ys = [0]; rh.forEach((v, i) => ys.push(ys[i] + v)); g.save(); g.translate(b[0], b[1]); const E = new Map(), bg = kid(sty, 'tblBg'); void bg;
    const each = async (f) => { for (let r = 0; r < R; r++) for (let c = 0; c < cells[r].length; c++) { const tc = cells[r][c]; if (yes(at(tc, 'hMerge')) || yes(at(tc, 'vMerge'))) continue; const r2 = Math.min(R, r + span(tc, 'rowSpan')), c2 = Math.min(C, c + span(tc, 'gridSpan')); await f(tc, kid(tc, 'tcPr'), r, c, r2, c2, [xs[c], ys[r], xs[c2] - xs[c], ys[r2] - ys[r]], sect(r, c)); } };
    await each(async (tc, p, r, c, r2, c2, B, S) => { let f = fillOf(p), ph = null; if (!f) for (const s of S) { const q = kid(s, 'tcStyle', 'fill'), fr = kid(s, 'tcStyle', 'fillRef'); if (q && fillOf(q)) { f = fillOf(q); break; } if (fr) { ph = color(fr, x); f = kids(kid(x.theme.fmt, 'fillStyleLst'))[num(fr, 'idx') - 1]; break; } } const s = await paint(f, x, g, B, ph); if (s) { g.fillStyle = s; g.fillRect(...B); } });
    // borders: of the cell itself, else of the style, where two cells meet the later one counts
    const edge = async (k, own1, S, n, inner, seg) => { let L = own1 ? [own1] : [], ph = null; if (!own1) for (const s of S) { const q = kid(s, 'tcStyle', 'tcBdr', n) || (inner && s.localName === 'wholeTbl' ? null : null), a = inner && s.localName === 'wholeTbl' ? kid(s, 'tcStyle', 'tcBdr', /left|right/.test(n) ? 'insideV' : 'insideH') : q; if (a) { const l = kid(a, 'ln'), lr = kid(a, 'lnRef'); if (l) L = [l]; else if (lr && num(lr, 'idx')) { L = [kids(kid(x.theme.fmt, 'lnStyleLst'))[num(lr, 'idx') - 1]]; ph = color(lr, x); } break; } } if (!L.length) return; const s = await line(L, x, g, [0, 0, xs[C], ys[R]], ph); if (own1 || s && !(E.get(k) && E.get(k).own)) E.set(k, { s, seg, own: !!own1 }); };
    await each(async (tc, p, r, c, r2, c2, B, S) => { const [X, Y, W1, H1] = B; for (let i = r; i < r2; i++) { await edge(`v${c}/${i}`, kid(p, 'lnL'), S, 'left', c > 0, [X, ys[i], X, ys[i + 1]]); await edge(`v${c2}/${i}`, kid(p, 'lnR'), S, 'right', c2 < C, [X + W1, ys[i], X + W1, ys[i + 1]]); } for (let i = c; i < c2; i++) { await edge(`h${r}/${i}`, kid(p, 'lnT'), S, 'top', r > 0, [xs[i], Y, xs[i + 1], Y]); await edge(`h${r2}/${i}`, kid(p, 'lnB'), S, 'bottom', r2 < R, [xs[i], Y + H1, xs[i + 1], Y + H1]); } });
    for (const { s, seg } of E.values()) if (s) { const p = new Path2D(); p.moveTo(seg[0], seg[1]); p.lineTo(seg[2], seg[3]); s.cap = s.cap === 'butt' && !s.dash.length ? 'square' : s.cap; if (s.cap === 'square') { s.cap = 'butt'; const o = s.w / 2, h = seg[1] === seg[3]; const e = new Path2D(); e.moveTo(seg[0] - (h ? o : 0), seg[1] - (h ? 0 : o)); e.lineTo(seg[2] + (h ? o : 0), seg[3] + (h ? 0 : o)); stroke(g, s, { d: e, pts: [], closed: true }); } else stroke(g, s, { d: p, pts: [], closed: true }); }
    const attr = (o) => ({ getAttribute: (k) => (k in o ? o[k] : null), firstElementChild: null });
    await each(async (tc, p, r, c, r2, c2, B, S) => { const T = textOf(tc, S); if (!T.body) return; const m = mar(p).map((v) => String(v / x.px)); await textIn(g, T, [attr({ lIns: m[0], tIns: m[1], rIns: m[2], bIns: m[3], anchor: at(p, 'anchor') || 't', vert: at(p, 'vert') || 'horz' })], B, x, null); }); g.restore();
  }
  return { W, H, count: parts.length, draw, close() { for (const i of images.values()) if (i && i.close) i.close(); images.clear(); docs.clear(); } };
}

/* on a thread of its own, so the page and its videos never wait for a slide. In: {id, deck, part, w, h, back, num, loose}. Out: {id, bmp, x, y, w, h} (the
   part of it that isn't empty, in fractions; nothing at all: it is empty), or {id, skip: why}. It asks the page for the parts of a file: {ask, deck, name} */
if (typeof document === 'undefined') {
  const decks = new Map(), wait = new Map(); let no = 0; const ask = (deck, what, more) => new Promise((yes, bad) => { const k = ++no; wait.set(k, [yes, bad]); postMessage({ ask: k, deck, what, ...more }, more && more.b ? [more.b.buffer] : []); });
  const open = (deck) => { let S = decks.get(deck); if (!S) { S = ask(deck, 'names').then((L) => openSlides(new Map(L.map((n) => [n, n])), (name) => ask(deck, 'bytes', { name }), (b) => ask(deck, 'svg', { b: b.slice() }))); S.catch(() => decks.delete(deck)); } decks.delete(deck); decks.set(deck, S); if (decks.size > 3) { const [k, o] = decks.entries().next().value; decks.delete(k); o.then((q) => q.close(), () => {}); } return S; }; // (the last three)
  const cut = async (c, w, h) => { const D = new Uint32Array(c.getContext('2d').getImageData(0, 0, w, h).data.buffer); let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (D[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } return x1 < 0 ? {} : { bmp: await createImageBitmap(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1), x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h }; };
  let line = Promise.resolve(); onmessage = (e) => { const m = e.data; if (m.ask) { const q = wait.get(m.ask); wait.delete(m.ask); if (q) m.err ? q[1](new Error(m.err)) : q[0](m.r); return; }
    line = line.then(async () => { try { const S = await open(m.deck), c = await S.draw(m.part, m.w, m.h, m), r = m.back ? { bmp: c.transferToImageBitmap(), x: 0, y: 0, w: 1, h: 1 } : await cut(c, m.w, m.h); postMessage({ id: m.id, ...r }, r.bmp ? [r.bmp] : []); } catch (x) { postMessage(x instanceof Skip ? { id: m.id, skip: x.message } : { id: m.id, err: String(x && x.stack || x).slice(0, 600) }); } }); };
}
