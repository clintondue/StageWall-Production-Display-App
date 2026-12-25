// The HAP decoder in the page: the compiled one (LEDVisualizer/snappy.c) and the script version give the same, and damaged data is refused.
const vm = require('vm'), { ok, done, html } = require('./lib'), src = html(), wasm = process.env.HAPSN || /const HAPSN='([^']+)'/.exec(src)[1];
const js = vm.runInNewContext(/^function snappy\([\s\S]*?\n  return \{out,len\}\}/m.exec(src)[0] + ';snappy', { Uint8Array });
const W = new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(wasm, 'base64')), {}).exports; W.memory.grow(100);
const dec = (b, cap) => { const h = W.heap(), M = new Uint8Array(W.memory.buffer), o = h + b.length; M.set(b, h); M.fill(0xEE, o + cap, o + cap + 64); const n = W.dec(h, b.length, o, cap); return { n, out: Buffer.from(M.subarray(o, o + n)), clean: M.subarray(o + cap, o + cap + 64).every((x) => x === 0xEE) }; };
let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, varint = (n) => { const r = []; do { r.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); return r; };
// made-up packed data with every kind of piece: short and long literals, copies near, far and over themselves
function pack(parts) { const b = []; let len = 0; for (let i = 0; i < parts; i++) {
  const k = len ? rnd(4) : 0; if (!k) { const l = 1 + rnd(rnd(5) ? 70 : 3000); if (l <= 60) b.push((l - 1) << 2); else if (l <= 256) b.push(60 << 2, l - 1); else b.push(61 << 2, (l - 1) & 255, (l - 1) >> 8); for (let j = 0; j < l; j++) b.push(rnd(256)); len += l; continue; }
  const off = 1 + rnd(Math.min(len, rnd(2) ? 12 : 60000)); if (k === 1 && off < 2048) { const l = 4 + rnd(8); b.push(1 | (l - 4) << 2 | (off >> 8) << 5, off & 255); len += l; } else { const l = 1 + rnd(64); if (k === 3) b.push(3 | (l - 1) << 2, off & 255, off >> 8 & 255, off >> 16, 0); else b.push(2 | (l - 1) << 2, off & 255, off >> 8); len += l; } }
  return { b: Uint8Array.from([...varint(len), ...b]), len }; }
let same = 0, inside = 0, bad = 0; const N = 400;
for (let i = 0; i < N; i++) { const p = pack(1 + rnd(120)), a = dec(p.b, p.len); if (a.n === p.len && a.clean && a.out.equals(Buffer.from(js(p.b).out))) same++;
  const c = p.b.slice(0, 1 + rnd(p.b.length)); for (let k = rnd(4); k >= 0; k--) c[rnd(c.length)] = rnd(256); const x = dec(c, p.len); if (x.clean && x.n <= p.len) inside++; if (!dec(p.b, p.len - 1).n && !dec(p.b.slice(0, -1), p.len).n) bad++; }
ok(`${N} packed pieces: both versions unpack the same`, same === N, same); ok('damaged pieces never write outside their place', inside === N, inside); ok('no room, or cut short: refused', bad === N, bad);
done('HAP decoder');
