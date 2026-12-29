// HAP-py, the decoder (of the Snappy format) that unpacks HAP video in the page (LEDVisualizer/Web/index.html, HAPSN), as WebAssembly.
// After a change, build it and put the text it prints in HAPSN, then run  node tests/csp.js  and  node tests/run.js  (tests/hap.test.js
// checks the one in the page against the script version beside it):
//   clang --target=wasm32 -O3 -mbulk-memory -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=1024 -o /tmp/happy.wasm LEDVisualizer/happy.c && base64 -w0 /tmp/happy.wasm
// The page puts the packed pieces at heap() and grows the memory itself.
typedef unsigned char u8; typedef unsigned int u32; typedef unsigned long long u64;
#define EXPORT(n) __attribute__((export_name(n)))
extern u8 __heap_base;
EXPORT("heap") u8 *heap(void) { return &__heap_base; }
static inline void copy8(u8 *d, const u8 *s) { u64 v; __builtin_memcpy(&v, s, 8); __builtin_memcpy(d, &v, 8); }

// one piece of n bytes into out, which has room for cap bytes. Gives its unpacked length, or 0 when it is damaged; never reads or writes outside
EXPORT("dec") u32 dec(const u8 *p, int n, u8 *out, int cap) {
  const u8 *end = p + n; u32 len = 0;
  for (int sh = 0;; sh += 7) { if (p >= end || sh > 28) return 0; u8 c = *p++; len |= (u32)(c & 127) << sh; if (!(c & 128)) break; }
  if (cap < 0 || len > (u32)cap) return 0;
  u8 *o = out, *oe = out + len;
  while (p < end && o < oe) {
    u32 tag = *p++, l, off, left = oe - o;
    if (!(tag & 3)) { // bytes as they are
      l = tag >> 2;
      if (l >= 60) { u32 nb = l - 59; if ((u32)(end - p) < nb) return 0; l = 0; for (u32 i = 0; i < nb; i++) l |= (u32)*p++ << (8 * i); if (l == ~0u) return 0; }
      l++; if (l > (u32)(end - p) || l > left) return 0;
      if (l <= 16 && left >= 16 && end - p >= 16) { copy8(o, p); copy8(o + 8, p + 8); } else __builtin_memcpy(o, p, l);
      p += l; o += l; continue;
    }
    // or a copy of what was unpacked before
    if ((tag & 3) == 1) { if (end - p < 1) return 0; l = ((tag >> 2) & 7) + 4; off = (tag >> 5) << 8 | p[0]; p += 1; }
    else if ((tag & 3) == 2) { if (end - p < 2) return 0; l = (tag >> 2) + 1; off = p[0] | p[1] << 8; p += 2; }
    else { if (end - p < 4) return 0; l = (tag >> 2) + 1; off = p[0] | p[1] << 8 | p[2] << 16 | (u32)p[3] << 24; p += 4; }
    if (!off || off > (u32)(o - out) || l > left) return 0;
    const u8 *s = o - off;
    if (off >= 8 && left >= l + 8) for (u32 i = 0; i < l; i += 8) copy8(o + i, s + i); // up to 7 bytes too many, still inside
    else for (u32 i = 0; i < l; i++) o[i] = s[i];
    o += l;
  }
  return o == oe ? len : 0;
}
