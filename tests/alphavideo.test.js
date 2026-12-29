// See-through videos inside a presentation keep their transparency, whatever they are made with: ProRes 4444 and 4444 XQ, Animation, HAP Alpha,
// Notch LC and HEVC. Needs the converter (STAGEWALL_FFMPEG, or built by build-ffmpeg.sh linux). hevcalpha.mp4 is from the WebKit project's tests
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const BIN = process.env.STAGEWALL_FFMPEG || path.join(__dirname, '..', '.ffmpeg', 'linux', 'ffmpeg'), M = path.join(__dirname, 'app', 'media', 'alpha');
if (!fs.existsSync(BIN)) { console.log('skipped: no converter'); process.exit(0); }
process.env.STAGEWALL_FFMPEG = BIN; const D = fs.mkdtempSync(path.join(os.tmpdir(), 'swalpha-')); let bad = 0;
const ok = (n, v, x) => { console.log(v ? '  ok  ' : '  FAIL', n, v ? '' : x === undefined ? '' : JSON.stringify(x)); if (!v) bad++; };
const video = require('../chromium/deckvideo.js')({ app: { getPath: () => D, on() {} }, fileAt: (p) => p, send() {} });
(async () => {
  // what is where: x, y, red, green, blue, alpha
  const card = [[50, 90, 220, 40, 40, 255], [160, 90, 40, 200, 60, 128], [280, 90, 0, 0, 0, 0]], notch = [[10, 50, 126, 124, 126, 255], [300, 50, 0, 0, 0, 0]];
  for (const [f, want] of [['prores4444.mov', card], ['prores4444xq.mov', card], ['animation.mov', card], ['hapalpha.mov', card], ['notchlc0.mov', notch], ['notchlc1.mov', notch], ['notchlc2.mov', notch], ['hevcalpha.mp4', [[4, 4, 19, 255, 8, 255], [16, 16, 0, 0, 0, 0]]]]) {
    const d = fs.readFileSync(path.join(M, f)), h = Buffer.alloc(30), z = path.join(D, f + '.zip'); h.writeUInt32LE(0x04034b50, 0); fs.writeFileSync(z, Buffer.concat([h, d]));
    const r = await video({ id: f, at: z, h: 0, cs: d.length, how: 0, w: 4096, hevc: /hevc/.test(f) }); let left = []; if (!r.ok) { ok(f, false, r); continue; }
    for (let i = 0; i < 100 && !(await (await fetch(r.url + '.live?i=0')).json()).done; i++) await new Promise((q) => setTimeout(q, 100));
    const hap = path.join(D, 'out.mov'); fs.writeFileSync(hap, Buffer.from(await (await fetch(r.url)).arrayBuffer()));
    const pic = path.join(D, 'out.png'); spawnSync(BIN, ['-y', '-v', 'error', '-i', hap, '-frames:v', '1', '-vf', 'format=rgba', '-c:v', 'png', '-f', 'image2', pic]); const s = spawnSync(BIN, ['-hide_banner', '-i', hap]), w = +(/ (\d+)x\d+/.exec(String(s.stderr).split('Video:')[1]) || [])[1];
    const px = png(fs.readFileSync(pic)); for (const [x, y, ...c] of want) { const o = (y * w + x) * 4, g = [...px.subarray(o, o + 4)]; if (Math.abs(g[3] - c[3]) > 6 || c[3] && c.slice(0, 3).some((v, i) => Math.abs(g[i] - v) > 30)) left.push([x, y, g, c]); }
    ok(f + ' keeps its transparency', !left.length, left);
  }
  { const z = path.join(D, 'animation.mov.zip'), a = await Promise.all([1, 2, 1].map((crc) => video({ id: 'x', at: z, h: 0, cs: fs.statSync(z).size - 30, crc, how: 0, w: 4096 }))); ok('another video of the same size is another one', a.every((x) => x.ok) && a[0].url !== a[1].url && a[0].url === a[2].url, a); }
  fs.rmSync(D, { recursive: true, force: true }); console.log(bad ? bad + ' FAILED' : 'all see-through video checks passed'); process.exit(bad ? 1 : 0);
})();
// the pixels of an RGBA PNG
function png(b) {
  let o = 8, w = 0, h = 0; const Z = []; while (o < b.length) { const n = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8); if (t === 'IHDR') { w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12); } if (t === 'IDAT') Z.push(b.subarray(o + 8, o + 8 + n)); o += n + 12; }
  const r = require('zlib').inflateSync(Buffer.concat(Z)), s = w * 4, q = Buffer.alloc(s * h);
  for (let y = 0; y < h; y++) for (let i = 0, f = r[y * (s + 1)]; i < s; i++) { const a = i > 3 ? q[y * s + i - 4] : 0, u = y ? q[(y - 1) * s + i] : 0, c = i > 3 && y ? q[(y - 1) * s + i - 4] : 0, e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c);
    q[y * s + i] = r[y * (s + 1) + 1 + i] + [0, a, u, a + u >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]; }
  return q;
}
