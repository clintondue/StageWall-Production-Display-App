// A video inside a presentation that the page can't play (ProRes, Animation, video with transparency) becomes HAP, once: Production and Display on the
// same computer share it. (HAP Alpha when it is see-through.) Its sound becomes a WAV beside it. They are kept in <appData>/StageWall/videos
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), http = require('http'), { spawn } = require('child_process'), { pipeline } = require('stream/promises');
module.exports = ({ app, fileAt, send }) => {
  const WIN = process.platform === 'win32', EXE = WIN ? 'ffmpeg.exe' : 'ffmpeg', DIR = path.join(app.getPath('appData'), 'StageWall', 'videos'), kids = new Set(), jobs = new Map();
  // Display that was updated over the network has no converter of its own yet: the one of StageWall Production on this computer does too
  const bin = () => { const d = path.dirname(process.execPath); return [process.env.STAGEWALL_FFMPEG, path.join(__dirname, 'bin', EXE), path.join(d, '..', 'StageWall Production', 'resources', 'app', 'bin', EXE), '/Applications/StageWall Production.app/Contents/Resources/app/bin/ffmpeg'].find((f) => f && fs.existsSync(f)); };
  // the page plays them from here (this computer only)
  const token = crypto.randomBytes(12).toString('hex'); let port = 0;
  const srv = http.createServer((q, r) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges' }, m = new RegExp(`^/${token}/([0-9a-f]{40}\\.(mov|wav))$`).exec(q.url), f = m && path.join(DIR, m[1]);
    if (q.method === 'OPTIONS') { r.writeHead(204, Object.assign({ 'Access-Control-Allow-Headers': 'Range' }, cors)); return r.end(); }
    let n = 0; try { n = fs.statSync(f).size; } catch (e) { r.writeHead(404, cors); return r.end(); }
    const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = g ? +g[1] : 0, b = g && g[2] ? Math.min(+g[2], n - 1) : n - 1; if (a >= n) { r.writeHead(416, Object.assign({ 'Content-Range': `bytes */${n}` }, cors)); return r.end(); }
    r.writeHead(g ? 206 : 200, Object.assign({ 'Content-Type': m[2] === 'mov' ? 'video/quicktime' : 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, g ? { 'Content-Range': `bytes ${a}-${b}/${n}` } : {}, cors));
    if (q.method === 'HEAD') return r.end(); fs.createReadStream(f, { start: a, end: b, highWaterMark: 1 << 20 }).on('error', () => r.destroy()).pipe(r);
  }); const up = new Promise((r) => srv.listen(0, '127.0.0.1', () => { port = srv.address().port; r(); }));
  const run = (args, onLine) => new Promise((res) => { let err = '', p; try { p = spawn(bin(), ['-hide_banner', '-nostdin', ...args], { windowsHide: true }); } catch (e) { return res({ code: -1, err: String(e.message) }); } kids.add(p);
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {} p.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (onLine) onLine(l); }); p.stderr.on('data', (d) => { err = (err + d).slice(-60000); });
    p.on('error', (e) => { kids.delete(p); res({ code: -1, err: String(e.message) }); }); p.on('close', (code) => { kids.delete(p); res({ code, err }); }); });
  const out = (n) => { const r = { ok: true, url: `http://127.0.0.1:${port}/${token}/${n}.mov` }, now = new Date(); try { fs.utimesSync(path.join(DIR, n + '.mov'), now, now); } catch (e) {} if (fs.existsSync(path.join(DIR, n + '.wav'))) r.audio = `http://127.0.0.1:${port}/${token}/${n}.wav`; return r; };
  // p: {at: the presentation, h: where the entry begins in it, cs: its size there, how: 8 when packed, ext, w: the widest it is ever drawn}
  async function make(p, tell) {
    const src = fileAt(p.at); if (!src) return { error: 'the file isn\'t on this computer' }; const st = fs.statSync(src), w0 = Math.max(16, Math.min(4096, Math.ceil(p.w || 4096)));
    const n = crypto.createHash('sha1').update([st.size, p.h, p.cs, w0, 'v1'].join('|')).digest('hex'), to = path.join(DIR, n + '.mov'); await up; if (fs.existsSync(to)) return out(n); if (!bin()) return { error: 'this computer has no converter: install StageWall again with its setup' };
    fs.mkdirSync(DIR, { recursive: true });
    // the other app on this computer may be at it already
    const lock = path.join(DIR, n + '.busy'); for (;;) { try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch (e) { let age = Infinity; try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch (x) { continue; } if (age > 20000) { fs.rmSync(lock, { force: true }); continue; } await new Promise((r) => setTimeout(r, 500)); if (fs.existsSync(to)) return out(n); } }
    const beat = setInterval(() => { const t = new Date(); try { fs.utimesSync(lock, t, t); } catch (e) {} }, 4000), tmp = path.join(DIR, n + '.' + process.pid), files = [tmp + '.in', tmp + '.part.mov', tmp + '.part.wav'];
    try {
      const hd = Buffer.alloc(30), fd = fs.openSync(src, 'r'); fs.readSync(fd, hd, 0, 30, p.h); fs.closeSync(fd); if (hd.readUInt32LE(0) !== 0x04034b50) return { error: 'the file is damaged' };
      const a = p.h + 30 + hd.readUInt16LE(26) + hd.readUInt16LE(28), room = (() => { try { const s = fs.statfsSync(DIR); return s.bavail * s.bsize; } catch (e) { return Infinity; } })(); if (p.cs * 1.5 > room - 1e9) return { error: 'the drive is full' };
      await pipeline([fs.createReadStream(src, { start: a, end: a + p.cs - 1, highWaterMark: 1 << 20 }), ...(p.how === 8 ? [zlib.createInflateRaw()] : []), fs.createWriteStream(files[0])]);
      const { err } = await run(['-i', files[0]]), vl = err.split('\n').find((l) => /Stream #0.*Video:/.test(l) && !/attached pic/.test(l)); if (!vl) return { error: 'its format isn\'t supported' };
      const s = / (\d{2,6})x(\d{2,6})[ ,\n]/.exec(vl + '\n'), pix = (/Video: [^,]+(?:\([^)]*\))?, ([a-z0-9]+)/.exec(vl) || [])[1] || '', f = /([\d.]+)(k?) fps/.exec(vl) || /([\d.]+)(k?) tbr/.exec(vl), D = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), dur = D ? +D[1] * 3600 + +D[2] * 60 + +D[3] : 0;
      let fps = f ? +f[1] * (f[2] ? 1000 : 1) : 25; if (!(fps > 0 && fps <= 120)) fps = 30; const rate = [24, 30, 48, 60, 120].find((k) => Math.abs(fps - k / 1.001) < 0.012), W = +s[1], H = +s[2], k = Math.min(1, w0 / W), w = Math.max(4, Math.round(W * k / 4) * 4), h = Math.max(4, Math.round(H * k / 4) * 4);
      const alpha = /^(yuva|gbrap|rgba|bgra|argb|abgr|ya8|ya16|pal8)/.test(pix), rgb = /^(rgb|bgr|gbr|argb|abgr|pal8|gray|ya)/.test(pix), said = /bt709|bt470bg|smpte170m|bt2020|fcc|smpte240m|gbr/.test(vl), mp = w * h / 1e6, prog = (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m && dur > 0) tell(Math.min(1, +m[1] / 1e6 / dur)); };
      const r = await run(['-y', '-i', files[0], '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', `scale=${w}:${h}:${rgb || said ? '' : `in_color_matrix=${H >= 720 || W >= 1280 ? 'bt709' : 'bt601'}:`}flags=accurate_rnd+full_chroma_int+bicubic,format=rgba`, '-fps_mode', 'cfr', '-r', rate ? `${rate * 1000}/1001` : String(fps),
        '-c:v', 'hap', '-format', alpha ? 'hap_alpha' : 'hap', '-chunks', String(mp > 4 ? 8 : 4), '-map_metadata', '-1', '-progress', 'pipe:1', '-f', 'mov', files[1]], prog);
      if (r.code !== 0) return { error: /No space left/i.test(r.err) ? 'the drive is full' : 'its format isn\'t supported' };
      if (/Stream #0.*Audio:/.test(err) && (await run(['-y', '-i', files[0], '-map', '0:a:0', '-vn', '-c:a', 'pcm_s16le', '-f', 'wav', files[2]])).code === 0) fs.renameSync(files[2], path.join(DIR, n + '.wav'));
      fs.renameSync(files[1], to); return out(n);
    } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : String(e.message || e) }; } finally { clearInterval(beat); for (const x of [...files, lock]) try { fs.rmSync(x, { force: true }); } catch (e) {} }
  }
  // those that no presentation used for a month, and what a crash left
  try { for (const f of fs.readdirSync(DIR)) { const p = path.join(DIR, f), age = Date.now() - fs.statSync(p).mtimeMs; if (age > 30 * 864e5 || age > 864e5 && !/^[0-9a-f]{40}\.(mov|wav)$/.test(f)) fs.rmSync(p, { force: true }); } } catch (e) {}
  app.on('will-quit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch (e) {} });
  let last = Promise.resolve(); // one at a time
  return (p) => { const id = JSON.stringify([p.at, p.h, p.w]); if (!jobs.has(id)) { const j = last.then(() => make(p, (f) => send({ t: 'video', id: p.id, h: p.h, p: f }))); last = j.catch(() => {}); jobs.set(id, j); j.finally(() => jobs.delete(id)).catch(() => {}); } return jobs.get(id); };
};
