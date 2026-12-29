// A video inside a presentation that the page can't play (ProRes, Animation, video with transparency) becomes HAP, once: Production and Display on the
// same computer share it. (HAP Alpha when it is see-through.) Its sound becomes a WAV beside it. They are kept in <appData>/StageWall/videos
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), http = require('http'), { spawn } = require('child_process'), { pipeline } = require('stream/promises');
module.exports = ({ app, fileAt, send }) => {
  const WIN = process.platform === 'win32', EXE = WIN ? 'ffmpeg.exe' : 'ffmpeg', DIR = path.join(app.getPath('appData'), 'StageWall', 'videos'), kids = new Set(), jobs = new Map();
  // Display that was updated over the network has no converter of its own yet: the one of StageWall Production on this computer does too
  const bin = () => { const d = path.dirname(process.execPath); return [process.env.STAGEWALL_FFMPEG, path.join(__dirname, 'bin', EXE), path.join(d, '..', 'StageWall Production', 'resources', 'app', 'bin', EXE), '/Applications/StageWall Production.app/Contents/Resources/app/bin/ffmpeg'].find((f) => f && fs.existsSync(f)); };
  // while a video is being made it can already be played: what it is stands in its lock file (either app may be the one that makes it),
  // and its frames follow each other in the file, each with its size in front
  const lockOf = (n) => { try { const L = JSON.parse(fs.readFileSync(path.join(DIR, n + '.busy'), 'utf8')); return L && L.w ? L : null; } catch (e) { return null; } };
  const partOf = (n) => { const L = lockOf(n), f = L && path.join(DIR, `${n}.${L.pid}.part.mov`); return f && fs.existsSync(f) ? f : null; };
  const scans = new Map(), bad = new Map();
  const live = (n, i) => {
    if (fs.existsSync(path.join(DIR, n + '.mov'))) { scans.delete(n); return { done: true, audio: out(n).audio }; } if (bad.has(n)) return { error: bad.get(n) };
    const f = partOf(n); if (!f) return { wait: true }; let S = scans.get(n); if (!S || S.f !== f) scans.set(n, S = { f, start: 0, off: 0, sizes: [] });
    let fd; try { fd = fs.openSync(f, 'r'); const size = fs.fstatSync(fd).size, h = Buffer.alloc(8), rd = (o) => fs.readSync(fd, h, 0, 8, o) === 8;
      if (!S.start) for (let o = 0; o + 8 <= size && rd(o);) { if (h.toString('latin1', 4, 8) === 'mdat') { S.start = S.off = o + 8; break; } const k = h.readUInt32BE(0); if (k < 8) break; o += k; }
      while (S.start && S.off + 8 <= size && rd(S.off)) { const k = h.readUIntLE(0, 3), all = k ? k + 4 : h.readUInt32LE(4) + 8; if (all < 9 || S.off + all > size) break; S.sizes.push(all); S.off += all; }
    } catch (e) {} finally { if (fd !== undefined) fs.closeSync(fd); }
    return { start: S.start, sizes: S.sizes.slice(i) };
  };
  // the page plays them from here (this computer only)
  const token = crypto.randomBytes(12).toString('hex'); let port = 0;
  const srv = http.createServer((q, r) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges' }, m = new RegExp(`^/${token}/([0-9a-f]{40}\\.(mov|wav))$`).exec(q.url), g0 = m && path.join(DIR, m[1]), f = g0 && !fs.existsSync(g0) && m[2] === 'mov' ? partOf(m[1].slice(0, 40)) || g0 : g0;
    const L = new RegExp(`^/${token}/([0-9a-f]{40})\\.mov\\.live\\?i=(\\d+)$`).exec(q.url);
    if (L) { const b = JSON.stringify(live(L[1], +L[2])); r.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); return r.end(b); }
    if (q.method === 'OPTIONS') { r.writeHead(204, Object.assign({ 'Access-Control-Allow-Headers': 'Range' }, cors)); return r.end(); }
    let n = 0; try { n = fs.statSync(f).size; } catch (e) { r.writeHead(404, cors); return r.end(); }
    const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = g ? +g[1] : 0, b = g && g[2] ? Math.min(+g[2], n - 1) : n - 1; if (a >= n) { r.writeHead(416, Object.assign({ 'Content-Range': `bytes */${n}` }, cors)); return r.end(); }
    r.writeHead(g ? 206 : 200, Object.assign({ 'Content-Type': m[2] === 'mov' ? 'video/quicktime' : 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, g ? { 'Content-Range': `bytes ${a}-${b}/${n}` } : {}, cors));
    if (q.method === 'HEAD') return r.end(); pipeline(fs.createReadStream(f, { start: a, end: b, highWaterMark: 1 << 20 }), r).catch(() => {}); // (closes the file when the page stops reading, too)
  }); const up = new Promise((r) => srv.listen(0, '127.0.0.1', () => { port = srv.address().port; r(); }));
  const run = (args, onLine) => new Promise((res) => { let err = '', p; try { p = spawn(bin(), ['-hide_banner', '-nostdin', ...args], { windowsHide: true }); } catch (e) { return res({ code: -1, err: String(e.message) }); } kids.add(p);
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {} p.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (onLine) onLine(l); }); p.stderr.on('data', (d) => { err = (err + d).slice(-60000); });
    p.on('error', (e) => { kids.delete(p); res({ code: -1, err: String(e.message) }); }); p.on('close', (code) => { kids.delete(p); res({ code, err }); }); });
  const out = (n) => { const r = { ok: true, url: `http://127.0.0.1:${port}/${token}/${n}.mov` }, now = new Date(); try { fs.utimesSync(path.join(DIR, n + '.mov'), now, now); } catch (e) {} if (fs.existsSync(path.join(DIR, n + '.wav'))) r.audio = `http://127.0.0.1:${port}/${token}/${n}.wav`; return r; };
  // p: {at: the presentation, h: where the entry begins in it, cs: its size there, crc: its checksum (another video can have the same size), how: 8 when packed, ext, w: the widest it is ever drawn}
  async function make(p, tell, early) {
    const src = fileAt(p.at); if (!src) return { error: 'the file isn\'t on this computer' }; const st = fs.statSync(src), w0 = Math.max(16, Math.min(4096, Math.ceil(p.w || 4096)));
    const n = crypto.createHash('sha1').update([st.size, p.h, p.cs, p.crc, w0, p.hevc ? 'v1h' : 'v1'].join('|')).digest('hex'), to = path.join(DIR, n + '.mov'); await up; if (fs.existsSync(to)) return out(n);
    fs.mkdirSync(DIR, { recursive: true }); bad.delete(n);
    // the first picture is there: the page can begin
    let told = false; const begun = async () => { const L = !told && lockOf(n); if (L && live(n, 0).sizes?.length && !told) { told = true; early(Object.assign(out(n), { live: L })); } };
    // the other app on this computer may be at it already
    const lock = path.join(DIR, n + '.busy'); for (;;) { try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch (e) { let age = Infinity; try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch (x) { continue; } if (age > 20000) { fs.rmSync(lock, { force: true }); continue; } await begun(); await new Promise((r) => setTimeout(r, 500)); if (fs.existsSync(to)) return out(n); } }
    const beat = setInterval(() => { const t = new Date(); try { fs.utimesSync(lock, t, t); } catch (e) {} }, 4000), tmp = path.join(DIR, n + '.' + process.pid); let look; const files = [tmp + '.in', tmp + '.part.mov', tmp + '.part.wav'];
    try {
      const hd = Buffer.alloc(30), fd = fs.openSync(src, 'r'); fs.readSync(fd, hd, 0, 30, p.h); fs.closeSync(fd); if (hd.readUInt32LE(0) !== 0x04034b50) return { error: 'the file is damaged' };
      const a = p.h + 30 + hd.readUInt16LE(26) + hd.readUInt16LE(28), room = (() => { try { const s = fs.statfsSync(DIR); return s.bavail * s.bsize; } catch (e) { return Infinity; } })(); if (p.cs * 1.5 > room - 1e9) return { error: 'the drive is full' };
      await pipeline([fs.createReadStream(src, { start: a, end: a + p.cs - 1, highWaterMark: 1 << 20 }), ...(p.how === 8 ? [zlib.createInflateRaw()] : []), fs.createWriteStream(files[0])]);
      // our own converter first; ffmpeg only for what it can't do yet
      const own = require('./own.js'), stand = (w, h, fps, n1, codec) => { fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, w, h, fps, n: n1, codec })); if (!look) look = setInterval(begun, 200); }, home = async () => { for (let k = 0; ; k++) try { fs.renameSync(files[1], to); break; } catch (e) { if (k > 20) throw e; await new Promise((r) => setTimeout(r, 250)); } }; // (Windows: the page or a virus scanner can be reading it at this moment)
      if (!process.env.STAGEWALL_NO_OWN) try { const L = await own.look(files[0]); if (!L.video) return { error: 'its format isn\'t supported' }; if (L.audio) try { await own.run({ src: files[0], out: files[2], kind: 'audio' }); fs.renameSync(files[2], path.join(DIR, n + '.wav')); } catch (e) { if (bin()) await run(['-y', '-i', files[0], '-map', '0:a:0', '-vn', '-c:a', 'pcm_s16le', '-f', 'wav', files[2]]).then((r) => { if (r.code === 0) fs.renameSync(files[2], path.join(DIR, n + '.wav')); }); own.needed(app, p.at + (p.ext ? '.' + p.ext : ''), e.message); }
        await own.run({ src: files[0], out: files[1], kind: 'video', room: w0 }, { progress: tell, begun: (b) => stand(b.w, b.h, b.fps, b.n, b.codec) }); await home(); return out(n); } catch (e) { own.needed(app, p.at + (p.ext ? '.' + p.ext : ''), e.message); clearInterval(look); look = null; fs.rmSync(files[1], { force: true }); if (!bin()) return { error: 'its format isn\'t supported' }; }
      const { err } = await run(['-i', files[0]]), vl = err.split('\n').find((l) => /Stream #0.*Video:/.test(l) && !/attached pic/.test(l)); if (!vl) return { error: 'its format isn\'t supported' };
      const s = / (\d{2,6})x(\d{2,6})[ ,\n]/.exec(vl + '\n'), pix = (/Video: [^,]+(?:\([^)]*\))?, ([a-z0-9]+)/.exec(vl) || [])[1] || '', f = /([\d.]+)(k?) fps/.exec(vl) || /([\d.]+)(k?) tbr/.exec(vl), D = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), dur = D ? +D[1] * 3600 + +D[2] * 60 + +D[3] : 0;
      let fps = f ? +f[1] * (f[2] ? 1000 : 1) : 25; if (!(fps > 0 && fps <= 120)) fps = 30; const rate = [24, 30, 48, 60, 120].find((k) => Math.abs(fps - k / 1.001) < 0.012), W = +s[1], H = +s[2], k = Math.min(1, w0 / W), w = Math.max(4, Math.round(W * k / 4) * 4), h = Math.max(4, Math.round(H * k / 4) * 4);
      const hevc = await seeThrough(run, files[0], vl), alpha = !!hevc || /^(yuva|gbrap|rgba|bgra|argb|abgr|ya8|ya16|pal8)/.test(pix), rgb = /^(rgb|bgr|gbr|argb|abgr|pal8|gray|ya)/.test(pix), said = /bt709|bt470bg|smpte170m|bt2020|fcc|smpte240m|gbr/.test(vl), mp = w * h / 1e6, prog = (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m && dur > 0) tell(Math.min(1, +m[1] / 1e6 / dur)); };
      // (the sound first: it is there when the picture begins)
      if (/Stream #0.*Audio:/.test(err) && (await run(['-y', '-i', files[0], '-map', '0:a:0', '-vn', '-c:a', 'pcm_s16le', '-f', 'wav', files[2]])).code === 0) fs.renameSync(files[2], path.join(DIR, n + '.wav'));
      const F = rate ? rate / 1.001 : fps; if (dur > 0) stand(w, h, F, Math.max(1, Math.round(dur * F)), alpha ? 'Hap5' : 'Hap1');
      const r = await run(['-y', '-i', files[0], '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', `scale=${w}:${h}:${rgb || said ? '' : `in_color_matrix=${H >= 720 || W >= 1280 ? 'bt709' : 'bt601'}:`}flags=accurate_rnd+full_chroma_int+bicubic,${hevc ? hevc.vf : ''}format=rgba`, '-fps_mode', 'cfr', '-r', rate ? `${rate * 1000}/1001` : String(fps),
        '-c:v', 'hap', '-format', alpha ? 'hap_alpha' : 'hap', '-chunks', String(mp > 4 ? 8 : 4), '-map_metadata', '-1', '-progress', 'pipe:1', '-f', 'mov', files[1]], prog);
      if (r.code !== 0) return { error: /No space left/i.test(r.err) ? 'the drive is full' : 'its format isn\'t supported' };
      await home();
      return out(n);
    } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : String(e.message || e) }; } finally { clearInterval(beat); clearInterval(look); for (const x of [...files, lock]) try { fs.rmSync(x, { force: true }); } catch (e) {} }
  }
  // those that no presentation used for a month, and what a crash left
  try { for (const f of fs.readdirSync(DIR)) { const p = path.join(DIR, f), age = Date.now() - fs.statSync(p).mtimeMs; if (age > 30 * 864e5 || age > 864e5 && !/^[0-9a-f]{40}\.(mov|wav)$/.test(f)) fs.rmSync(p, { force: true }); } } catch (e) {}
  app.on('will-quit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch (e) {} });
  // one at a time, but the one of the slide that shows (`now`) doesn't wait. The answer comes when it can be played, which is before it is through
  let Q = [], on = 0; const next = () => { if (!on && Q[0]) go(Q[0]); };
  const go = (J) => { if (J.on) return; J.on = true; Q = Q.filter((x) => x !== J); on++; const { p } = J;
    make(p, (f) => send({ t: 'video', id: p.id, h: p.h, p: f }), J.done).catch((e) => ({ error: String(e.message || e) })).then((r) => { if (r.error && J.n) bad.set(J.n, r.error); J.done(r); jobs.delete(J.id); on--; next(); }); };
  return (p) => { const id = JSON.stringify([p.at, p.h, p.crc, p.w]); let J = jobs.get(id); if (!J) { J = { id, p }; J.ready = new Promise((r) => { J.done = (a) => { if (a.url) J.n = /([0-9a-f]{40})\.mov$/.exec(a.url)[1]; r(a); }; }); jobs.set(id, J); Q.push(J); } if (p.now) go(J); else next(); return J.ready; };
};

// See-through HEVC keeps its transparency in a second layer, which FFmpeg's description of the file doesn't tell: one picture does.
// Its colours are mostly already darkened towards the edges ("premultiplied", as Apple writes them); SEI message 165 says so. vf puts them back
async function seeThrough(run, file, line) {
  if (/Video: notchlc/.test(line)) return { vf: 'format=gbrap,setparams=alpha_mode=premultiplied,unpremultiply=inplace=1,' }; // Notch LC is premultiplied too
  if (!/Video: hevc/.test(line)) return null;
  const { err } = await run(['-i', file, '-map', '0:v:0', '-frames:v', '1', '-c:v', 'png', '-f', 'null', '-']); if (!/Video: png[^\n]* rgba/.test(err)) return null;
  const fd = fs.openSync(file, 'r'); let pre = false;
  try {
    const size = fs.fstatSync(fd).size, h = Buffer.alloc(16), look = (o, n) => { const b = Buffer.alloc(Math.min(n, size - o)); fs.readSync(fd, b, 0, b.length, o); const k = b.indexOf(Buffer.from([0x4e, 0x01, 0xa5])); if (k >= 0 && k + 4 < b.length) { pre = (b[k + 4] >> 4 & 15) === 1; return true; } return false; };
    if (!look(0, 1 << 20)) for (let o = 0; o + 16 <= size;) { fs.readSync(fd, h, 0, 16, o); let n = h.readUInt32BE(0); if (n === 1) n = Number(h.readBigUInt64BE(8)); if (n < 8) break; if (h.toString('latin1', 4, 8) === 'moov' && look(o, Math.min(n, 1 << 26))) break; o += n; }
  } finally { fs.closeSync(fd); }
  return { vf: pre ? 'format=gbrap,setparams=alpha_mode=premultiplied,unpremultiply=inplace=1,' : '' };
}
module.exports.seeThrough = seeThrough;
