// Apple Lossless (ALAC), for StageWall's own converter. Copyright (C) 2026 Clinton Due.
//   const d = alac(config); d.channels, d.rate, d.bits; d.packet(bytes) → [Int32Array for every channel]
module.exports = (cfg) => {
  if (cfg.length < 24) throw new Error('damaged'); const most = cfg.readUInt32BE(0), depth = cfg[5], pb0 = cfg[6], mb0 = cfg[7], kb = cfg[8], channels = cfg[9], rate = cfg.readUInt32BE(20); if (!most || most > 65536 || !channels || channels > 8) throw new Error('damaged');
  let b, p; const get = (n) => { let r = 0; while (n > 0) { const k = 8 - (p & 7), t = Math.min(k, n); r = r * 2 ** t + (((b[p >> 3] || 0) >> (k - t)) & (1 << t) - 1); p += t; n -= t; } return r; }, sign = (v, n) => v << 32 - n >> 32 - n;
  // one number: ones in front say how large it is, then k bits (one less for the smallest)
  const number = (k, plain) => { let n = 0; while (n < 9 && get(1)) n++; if (n >= 9) return get(plain); if (k === 1) return n; const v = get(k), m = 2 ** k - 1; if (v >= 2) return n * m + v - 1; p--; return n * m; };
  const left = (o, n, bits, pb) => { let mb = mb0, zero = 0; const wb = (1 << kb) - 1; for (let c = 0; c < n;) { const k = Math.min(kb, 31 - Math.clz32((mb >> 9) + 3)), v = number(k, bits), d = v + zero; o[c++] = d & 1 ? -((d + 1) / 2) : d / 2; mb = v > 65535 ? 65535 : pb * d + mb - (pb * mb >> 9); zero = 0; if (mb << 2 < 512 && c < n) { const q = Math.clz32(mb) - 24 + (mb + 16 >> 6), m = (1 << q) - 1 & wb; let z = 0; { let a = 0; while (a < 9 && get(1)) a++; if (a >= 9) z = get(16); else if (q === 1) z = a; else { const v2 = get(q); if (v2 >= 2) z = a * m + v2 - 1; else { p--; z = a * m; } } } if (z > n - c) z = n - c; while (z-- > 0) o[c++] = 0; if (z < 65535) zero = 1; mb = 0; } } };
  // each point is foretold from those before it; the way it is done learns from its own mistakes
  const foretold = (s, o, n, co, num, bits, den) => { const half = den ? 1 << den - 1 : 0; o[0] = s[0]; if (!num) { for (let j = 1; j < n; j++) o[j] = s[j]; return; } if (num === 31) { let v = o[0]; for (let j = 1; j < n; j++) o[j] = v = sign(s[j] + v | 0, bits); return; }
    for (let j = 1; j <= num && j < n; j++) o[j] = sign(s[j] + o[j - 1] | 0, bits); for (let j = num + 1; j < n; j++) { const top = o[j - num - 1]; let sum = 0, d = s[j]; for (let k = 0; k < num; k++) sum += co[k] * (o[j - 1 - k] - top); const e = d; d = d + top + ((sum | 0) + half >> den); o[j] = sign(d | 0, bits); d = e;
      if (e > 0) for (let k = num - 1; k >= 0; k--) { const q = top - o[j - 1 - k], g = Math.sign(q); co[k] = co[k] - g << 16 >> 16; d -= (num - k) * (g * q >> den); if (d <= 0) break; } else if (e < 0) for (let k = num - 1; k >= 0; k--) { const q = top - o[j - 1 - k], g = Math.sign(q); co[k] = co[k] + g << 16 >> 16; d -= (num - k) * (-g * q >> den); if (d >= 0) break; } } };
  const T = [new Int32Array(most), new Int32Array(most)], U = [new Int32Array(most), new Int32Array(most)];
  return { channels, rate, bits: depth, packet(buf) {
    b = buf; p = 0; const out = []; while (out.length < channels && p < b.length * 8) {
      const tag = get(3); if (tag === 7) break; if (tag === 4) { get(4); const al = get(1); let n = get(8); if (n === 255) n += get(8); if (al) p = p + 7 & ~7; p += n * 8; continue; } if (tag === 6) { let n = get(4); if (n === 15) n += get(8) - 1; p += n * 8; continue; } if (tag !== 0 && tag !== 1 && tag !== 3) throw new Error('damaged');
      const two = tag === 1 ? 2 : 1; get(16); const some = get(1), low = get(2) * 8, plain = get(1), n = some ? get(32) : most, R = Array.from({ length: two }, () => new Int32Array(n)); if (n > most) throw new Error('damaged');
      if (plain) { for (let i = 0; i < n; i++) for (const r of R) r[i] = sign(get(depth), depth); } else {
        const mix = get(8), res = sign(get(8), 8), H = R.map(() => { const mode = get(4), den = get(4), f = get(3), num = get(5); return { mode, den, f, num, co: Int32Array.from({ length: num }, () => sign(get(16), 16)) }; }), bits = depth - low + two - 1, lp = p; if (low) p += low * two * n;
        H.forEach((h, c) => { left(T[c], n, bits, pb0 * h.f >> 2); let s = T[c]; if (h.mode) { foretold(s, U[c], n, null, 31, bits, 0); s = Int32Array.from(U[c].subarray(0, n)); } foretold(s, U[c], n, h.co, h.num, bits, h.den); });
        if (two === 2) { const [u, v] = U, [l, r] = R; for (let i = 0; i < n; i++) if (res) { const a = u[i] + v[i] - (res * v[i] >> mix); l[i] = a; r[i] = a - v[i]; } else { l[i] = u[i]; r[i] = v[i]; } } else R[0].set(U[0].subarray(0, n));
        if (low) { const back = p; p = lp; for (let i = 0; i < n; i++) for (const r of R) r[i] = r[i] << low | get(low); p = back; } }
      out.push(...R); } return out; } };
};
