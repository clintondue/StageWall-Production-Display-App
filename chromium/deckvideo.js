// A video inside a presentation becomes HAP, once: Production and Display on the same computer share it. (HAP Alpha when it is see-through.) Its sound
// becomes a WAV beside it, and so does a sound that is there by itself. They are kept in <appData>/StageWall/videos
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), http = require('http'), { pipeline } = require('stream/promises');
const no = (why) => { throw new Error(why); };
module.exports = ({ app, fileAt, send }) => {
  const DIR = path.join(app.getPath('appData'), 'StageWall', 'videos'), jobs = new Map();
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
  // (.silent: it has no sound, or none that can be read. Without that note and without a WAV the sound got lost, and is made again)
  const KEPT = ['.mov', '.wav', '.silent'], there = (n, x) => fs.existsSync(path.join(DIR, n + x)), whole = (n) => there(n, '.mov') && (there(n, '.wav') || there(n, '.silent'));
  const out = (n) => { const r = { ok: true, url: `http://127.0.0.1:${port}/${token}/${n}.mov` }, now = new Date(); for (const x of KEPT) try { fs.utimesSync(path.join(DIR, n + x), now, now); } catch (e) {} if (fs.existsSync(path.join(DIR, n + '.wav'))) r.audio = `http://127.0.0.1:${port}/${token}/${n}.wav`; return r; };
  // p: {at: the presentation, h: where the entry begins in it, cs: its size there, crc: its checksum (another video can have the same size), how: 8 when packed, or data: its bytes; ext, snd: only the sound, w: the widest it is ever drawn}
  async function make(p, tell, early) {
    const src = fileAt(p.at); if (!src) return { error: 'the file isn\'t on this computer' }; const st = fs.statSync(src), w0 = Math.max(16, Math.min(4096, Math.ceil(p.w || 4096)));
    const n = crypto.createHash('sha1').update([st.size, p.h, p.cs, p.crc, w0, p.snd ? 'v1s' : 'v1'].join('|')).digest('hex'), to = path.join(DIR, n + (p.snd ? '.wav' : '.mov')), have = () => (p.snd ? there(n, '.wav') : whole(n)), ready = () => (p.snd ? Object.assign(out(n), { sound: true }) : out(n)); await up; if (have()) return ready();
    fs.mkdirSync(DIR, { recursive: true }); bad.delete(n);
    // the first picture is there: the page can begin
    let told = false; const begun = async () => { const L = !told && lockOf(n); if (L && live(n, 0).sizes?.length && !told) { told = true; early(Object.assign(out(n), { live: L })); } };
    // the other app on this computer may be at it already
    const lock = path.join(DIR, n + '.busy'); for (;;) { try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch (e) { let age = Infinity; try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch (x) { continue; } if (age > 20000) { fs.rmSync(lock, { force: true }); continue; } await begun(); await new Promise((r) => setTimeout(r, 500)); if (have()) return ready(); } }
    const beat = setInterval(() => { const t = new Date(); try { fs.utimesSync(lock, t, t); } catch (e) {} }, 4000), tmp = path.join(DIR, n + '.' + process.pid); let look; const files = [tmp + '.in', tmp + '.part.mov', tmp + '.part.wav'];
    try {
      if (p.data) fs.writeFileSync(files[0], p.data); else {
      const hd = Buffer.alloc(30), fd = fs.openSync(src, 'r'); fs.readSync(fd, hd, 0, 30, p.h); fs.closeSync(fd); if (hd.readUInt32LE(0) !== 0x04034b50) no('the file is damaged');
      const a = p.h + 30 + hd.readUInt16LE(26) + hd.readUInt16LE(28), room = (() => { try { const s = fs.statfsSync(DIR); return s.bavail * s.bsize; } catch (e) { return Infinity; } })(); if (p.cs * 1.5 > room - 1e9) no('the drive is full');
      await pipeline([fs.createReadStream(src, { start: a, end: a + p.cs - 1, highWaterMark: 1 << 20 }), ...(p.how === 8 ? [zlib.createInflateRaw()] : []), fs.createWriteStream(files[0])]); }
      const own = require('./own.js'), stand = (w, h, fps, n1, codec) => { fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, w, h, fps, n: n1, codec })); if (!look) look = setInterval(begun, 200); }, home = async () => { for (let k = 0; ; k++) try { fs.renameSync(files[1], to); break; } catch (e) { if (k > 20) throw e; await new Promise((r) => setTimeout(r, 250)); } }; // (Windows: the page or a virus scanner can be reading it at this moment)
      const L = await own.look(files[0]), name = p.at + (p.ext ? '.' + p.ext : ''); if (!L.video && !L.audio) no('its format isn\'t supported');
      // (the sound first: it is there when the picture begins)
      if (L.audio) try { await own.run({ src: files[0], out: files[2], kind: 'audio' }); fs.renameSync(files[2], path.join(DIR, n + '.wav')); } catch (e) { if (e.code === 'ENOSPC') throw e; own.unread(app, name, e.message); }
      if (p.snd || !L.video) { if (!there(n, '.wav')) no('its format isn\'t supported'); return Object.assign(out(n), { sound: true }); } if (!there(n, '.wav')) fs.writeFileSync(path.join(DIR, n + '.silent'), ''); if (fs.existsSync(to)) return out(n);
      try { await own.run({ src: files[0], out: files[1], kind: 'video', room: w0 }, { progress: tell, begun: (b) => stand(b.w, b.h, b.fps, b.n, b.codec) }); } catch (e) { if (e.code === 'ENOSPC') throw e; own.unread(app, name, e.message); return { error: 'its format isn\'t supported' }; }
      await home(); return out(n);
    } catch (e) { if (fs.existsSync(to)) return ready(); /* (better without its sound than not at all) */ return { error: e.code === 'ENOSPC' ? 'the drive is full' : String(e.message || e) }; } finally { clearInterval(beat); clearInterval(look); for (const x of [...files, lock]) try { fs.rmSync(x, { force: true }); } catch (e) {} }
  }
  // those that no presentation used for a month, and what a crash left
  try { for (const f of fs.readdirSync(DIR)) { const p = path.join(DIR, f), age = Date.now() - fs.statSync(p).mtimeMs; if (age > 30 * 864e5 || age > 864e5 && !/^[0-9a-f]{40}\.(mov|wav|silent)$/.test(f)) fs.rmSync(p, { force: true }); } } catch (e) {}
  // one at a time, but the one of the slide that shows (`now`) doesn't wait. The answer comes when it can be played, which is before it is through
  let Q = [], on = 0; const next = () => { if (!on && Q[0]) go(Q[0]); };
  const go = (J) => { if (J.on) return; J.on = true; Q = Q.filter((x) => x !== J); on++; const { p } = J;
    make(p, (f) => send({ t: 'video', id: p.id, h: p.h, p: f }), J.done).catch((e) => ({ error: String(e.message || e) })).then((r) => { if (r.error && J.n) bad.set(J.n, r.error); J.done(r); jobs.delete(J.id); on--; next(); }); };
  return (p) => { if (p.data) { p.data = Buffer.from(p.data); p.h = 0; p.cs = p.data.length; p.crc = crypto.createHash('sha1').update(p.data).digest('hex'); } const id = JSON.stringify([p.at, p.h, p.crc, p.w, p.snd]); let J = jobs.get(id); if (!J) { J = { id, p }; J.ready = new Promise((r) => { J.done = (a) => { if (a.url) J.n = /([0-9a-f]{40})\.mov$/.exec(a.url)[1]; r(a); }; }); jobs.set(id, J); Q.push(J); } if (p.now) go(J); else next(); return J.ready; };
};
