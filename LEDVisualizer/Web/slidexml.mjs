// A small XML reader, for SlideWall (slidewall.mjs): it works on a thread of its own, where the browser's isn't there. Copyright (C) 2026 Clinton Due.
// parse(text) → the root, or null for text that isn't XML. An element has what SlideWall uses of the browser's: localName, getAttribute, firstElementChild…
const NAMES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const plain = (t) => (t.includes('&') ? t.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, n) => { if (n[0] !== '#') return NAMES[n] ?? m; const c = n[1] === 'x' ? parseInt(n.slice(2), 16) : +n.slice(1); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }) : t);
const safe = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export class El {
  constructor(name, attrs) { this.name = name; const p = name.indexOf(':'); this.localName = p < 0 ? name : name.slice(p + 1); this.attrs = attrs || new Map(); this.kids = []; this.firstElementChild = this.nextElementSibling = this.last = null; }
  add(k) { this.kids.push(k); if (typeof k !== 'string') { if (this.last) this.last.nextElementSibling = k; else this.firstElementChild = k; this.last = k; } return k; }
  copy() { const e = new El(this.name, new Map(this.attrs)); for (const k of this.kids) e.add(typeof k === 'string' ? k : k.copy()); return e; }
  getAttribute(n) { return this.attrs.get(n) ?? null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  // an attribute of another vocabulary, whatever letters the file has for it (r:id)
  other(n) { for (const [k, v] of this.attrs) { const p = k.indexOf(':'); if (p > 0 && k.slice(p + 1) === n && k.slice(0, p) !== 'xmlns') return v; } return null; }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value, localName: name.slice(name.indexOf(':') + 1) })); }
  get children() { return this.kids.filter((k) => typeof k !== 'string'); }
  get textContent() { let t = ''; for (const k of this.kids) t += typeof k === 'string' ? k : k.textContent; return t; }
  all(f, L = []) { for (let c = this.firstElementChild; c; c = c.nextElementSibling) { if (f(c)) L.push(c); c.all(f, L); } return L; }
  copy() { const e = new El(this.name, new Map(this.attrs)); for (const k of this.kids) e.add(typeof k === 'string' ? k : k.copy()); return e; }
  first(k) { const L = this.kids; this.kids = []; this.firstElementChild = this.last = null; this.add(k); for (const o of L) { if (typeof o !== 'string') o.nextElementSibling = null; this.add(o); } return k; }
  toString() { return `<${this.name}${[...this.attrs].map(([k, v]) => ` ${k}="${safe(v)}"`).join('')}>${this.kids.map((k) => (typeof k === 'string' ? safe(k) : k.toString())).join('')}</${this.name}>`; }
}
const ATTR = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
export function parse(s) {
  let p = 0, at = null, root = null; const up = [], n = s.length;
  while (p < n) {
    const o = s.indexOf('<', p), t = o < 0 ? s.slice(p) : s.slice(p, o); if (t) { if (at) at.add(plain(t)); else if (t.trim()) return null; } if (o < 0) break; const c = s.charCodeAt(o + 1);
    if (c === 33) { if (s.startsWith('<!--', o)) { p = s.indexOf('-->', o + 4); if (p < 0) return null; p += 3; } else if (s.startsWith('<![CDATA[', o)) { p = s.indexOf(']]>', o); if (p < 0 || !at) return null; at.add(s.slice(o + 9, p)); p += 3; } else { const q = s.indexOf('[', o), e = s.indexOf('>', o); if (e < 0) return null; if (q > 0 && q < e) { p = s.indexOf(']', q); if (p < 0) return null; p = s.indexOf('>', p) + 1; if (!p) return null; } else p = e + 1; } continue; }
    if (c === 63) { p = s.indexOf('?>', o); if (p < 0) return null; p += 2; continue; }
    // (a > can stand in a value)
    let e = o + 1, q = 0; for (; e < n; e++) { const d = s.charCodeAt(e); if (q) { if (d === q) q = 0; } else if (d === 34 || d === 39) q = d; else if (d === 62) break; } if (e >= n) return null; p = e + 1;
    if (c === 47) { if (!at || s.slice(o + 2, e).trim() !== at.name) return null; at = up.pop() || null; continue; }
    const shut = s.charCodeAt(e - 1) === 47, body = s.slice(o + 1, shut ? e - 1 : e), m = /^[^\s/<>"'=]+/.exec(body); if (!m || root && !at || up.length > 2000) return null; const A = new Map(); if (m[0].length < body.length) { ATTR.lastIndex = m[0].length; for (let a; (a = ATTR.exec(body));) A.set(a[1], plain(a[2] ?? a[3])); }
    const x = new El(m[0], A); if (at) at.add(x); else root = x; if (!shut) { up.push(at); at = x; if (up.length === 1) up[0] = null; }
  }
  return at || !root ? null : root;
}
