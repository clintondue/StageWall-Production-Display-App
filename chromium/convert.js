// Media conversion (StageWall Production): video becomes HAP (.mov), audio becomes WAV and pictures become PNG,
// with the ffmpeg this app carries (bin/ffmpeg, built by build-ffmpeg.sh). One file at a time, on at most half the
// processor and below normal priority, so a running show comes first. Files are written next to their final
// place as .part files and renamed once complete.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

module.exports = ({ app, ipcMain, prj }) => {
  const WIN = process.platform === 'win32';
  const BIN = process.env.STAGEWALL_FFMPEG || path.join(__dirname, 'bin', WIN ? 'ffmpeg.exe' : 'ffmpeg');
  const SHARED = path.join(app.getPath('userData'), 'converted'), TMP = path.join(app.getPath('userData'), 'convert-in');
  const cores = Math.max(1, Math.floor(os.cpus().length / 2));
  const kids = new Map(), cancelled = new Set(); let jobs = 0; // a video's sound is read alongside a conversion
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  const cleanParts = (d) => { try { for (const n of fs.readdirSync(d)) if (/\.converting\.(mov|wav|png)$/.test(n)) fs.rmSync(path.join(d, n), { force: true }); } catch (e) {} };
  cleanParts(SHARED);

  function run(args, onLine, id) {
    return new Promise((resolve) => {
      let err = '', out = '', p;
      try { p = spawn(BIN, ['-hide_banner', '-nostdin', ...args], { windowsHide: true }); } catch (e) { resolve({ code: -1, err: String(e.message) }); return; }
      if (id != null) kids.set(id, p);
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {}
      p.stdout.on('data', (d) => { out += d; let k; while ((k = out.indexOf('\n')) >= 0) { if (onLine) onLine(out.slice(0, k)); out = out.slice(k + 1); } });
      p.stderr.on('data', (d) => { err = (err + d).slice(-60000); });
      p.on('error', (e) => { kids.delete(id); resolve({ code: -1, err: String(e.message) }); });
      p.on('close', (code) => { kids.delete(id); resolve({ code, err }); });
    });
  }
  // what is in a file, from ffmpeg's own description of it
  async function probe(src) {
    const { err, code } = await run(['-i', src]); if (code === -1 && !/Input #0/.test(err)) return { error: 'The converter couldn\'t start: ' + err };
    if (!/Input #0/.test(err)) return { error: 'not a media file this computer can read' };
    const D = /Duration: (\d+):(\d+):([\d.]+)/.exec(err), dur = D ? +D[1] * 3600 + +D[2] * 60 + +D[3] : 0;
    const vl = err.split('\n').find((l) => /Stream #0.*Video:/.test(l) && !/attached pic/.test(l)), al = err.split('\n').find((l) => /Stream #0.*Audio:/.test(l));
    let video = null, audio = null;
    if (vl) {
      const s = / (\d{2,6})x(\d{2,6})[ ,\n]/.exec(vl), pf = /Video: [^,]+(?:\([^)]*\))?, ([a-z0-9]+)/.exec(vl), f = /([\d.]+)(k?) fps/.exec(vl) || /([\d.]+)(k?) tbr/.exec(vl);
      const rot = /rotation of (-?[\d.]+) degrees/.exec(err), turn = rot && Math.abs(Math.round(+rot[1] / 90)) % 2 === 1;
      let fps = f ? +f[1] * (f[2] ? 1000 : 1) : 25; if (!(fps > 0)) fps = 25; if (fps > 120) { const t = /([\d.]+) tbr/.exec(vl); fps = t && +t[1] <= 120 ? +t[1] : 60; }
      const w = s ? +s[1] : 0, h = s ? +s[2] : 0, pix = pf ? pf[1] : '';
      video = { w: turn ? h : w, h: turn ? w : h, pix, fps, codec: (/Video: (\w+)/.exec(vl) || [])[1] || '',
        alpha: /^(yuva|gbrap|rgba|bgra|argb|abgr|ya8|ya16|pal8)/.test(pix) || (/alpha_mode\s*:\s*1/.test(err)), vpxAlpha: /alpha_mode\s*:\s*1/.test(err),
        matrix: /bt709|bt470bg|smpte170m|bt2020|fcc|smpte240m|gbr/.test(vl), rgb: /^(rgb|bgr|gbr|argb|abgr|pal8|gray|ya)/.test(pix) };
    }
    if (al) audio = { bits: /s32|s24|\(24 bit\)|flt[^p]|dbl/.test(al) && /pcm|flac|alac|wavpack|tta/.test(al) ? 24 : 16, codec: (/Audio: (\w+)/.exec(al) || [])[1] || '' };
    return { dur, video, audio };
  }
  const rate = (f) => { for (const n of [24, 30, 48, 60, 120]) if (Math.abs(f - n / 1.001) < 0.012) return `${n * 1000}/1001`; return String(Math.round(f * 1000) / 1000); };
  // HAP textures come in blocks of 4 pixels: a picture of another size is stored with its last pixels repeated,
  // and the file says its real size, so nothing is scaled or cut
  function setSize(file, w, h) {
    const fd = fs.openSync(file, 'r+');
    try {
      const size = fs.fstatSync(fd).size, hd = Buffer.alloc(16); let o = 0;
      while (o + 8 <= size) {
        fs.readSync(fd, hd, 0, 16, o); let n = hd.readUInt32BE(0); const t = hd.toString('latin1', 4, 8); if (n === 1) n = Number(hd.readBigUInt64BE(8)); if (n === 0) n = size - o; if (n < 8) break;
        if (t === 'moov') { const m = Buffer.alloc(n); fs.readSync(fd, m, 0, n, o); const k = m.indexOf('stsd'); if (k < 0) return; const e = k + 4 + 8; if (m.toString('latin1', e + 4, e + 7) !== 'Hap') return;
          const b = Buffer.alloc(4); b.writeUInt16BE(w, 0); b.writeUInt16BE(h, 2); fs.writeSync(fd, b, 0, 4, o + e + 32); return; }
        o += n;
      }
    } finally { fs.closeSync(fd); }
  }
  const free = (d) => { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch (e) { return Infinity; } };
  const gb = (n) => (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' GB';
  const stemOf = (n) => (path.basename(String(n || 'file')).replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|#%]+/g, '_').replace(/^\.+/, '_').trim() || 'file').slice(0, 120);
  // the next free name in a folder: Clip.mov, Clip 2.mov, …
  const place = (dir, stem, ext, used) => { let n = stem + ext, k = 2; while (fs.existsSync(path.join(dir, n)) || used.has(n.toLowerCase())) n = `${stem} ${k++}${ext}`; return n; };
  const where = (sub) => { const c = prj && prj.current(); const dir = c ? path.join(c, sub) : /^(pdf|ppt|keynote)(\/|$)/.test(sub) ? path.join(SHARED, sub) : SHARED; fs.mkdirSync(dir, { recursive: true }); if (jobs < 2) cleanParts(dir); return { dir, sub, rel: c ? sub + '/' : null, prj: c || null }; };
  const done = (W, name, extra) => { const f = path.join(W.dir, name), s = fs.statSync(f); return Object.assign({ ok: true, name, path: f, rel: W.rel ? W.rel + name : null, prj: W.prj, size: s.size, mtime: s.mtimeMs, base: prj.base(!W.prj), at: W.prj || W.dir !== SHARED ? W.sub + '/' + name : name }, extra); };

  // a file without a place on disk (from a .zip) arrives in pieces
  ipcMain.handle('conv-put', (_e, id, buf, first) => { fs.mkdirSync(TMP, { recursive: true }); const f = path.join(TMP, String(id).replace(/\W/g, '')); if (first) fs.rmSync(f, { force: true }); fs.appendFileSync(f, Buffer.from(buf)); return f; });
  // a presentation: the file itself goes into pdf/, ppt/ or keynote/, and its pages into a folder of the same name beside it
  ipcMain.handle('conv-deck', (_e, kind, p) => {
    if (!['pdf', 'ppt', 'keynote'].includes(kind)) return { error: 'bad request' };
    try {
      if (kind !== 'pdf' && !(p.path && fs.statSync(p.path).isDirectory())) { // both are zip files inside; the old .ppt is an OLE file
        let h = Buffer.alloc(4); if (p.path) { const fd = fs.openSync(p.path, 'r'); fs.readSync(fd, h, 0, 4, 0); fs.closeSync(fd); } else h = Buffer.from(p.data.slice(0, 4));
        if (h.toString('latin1', 0, 2) !== 'PK' && h.toString('hex') !== 'd0cf11e0') return { error: `this isn't a ${kind === 'keynote' ? 'Keynote' : 'PowerPoint'} file, or it's damaged` }; }
      const W = where(kind), ext = path.extname(path.basename(String(p.name || ''))).toLowerCase(), stem = stemOf(p.name); let n = stem, k = 2;
      const own = p.path && path.dirname(path.resolve(p.path)) === path.resolve(W.dir) && !fs.existsSync(path.join(W.dir, n)); // already the project's own file
      while (!own && fs.existsSync(path.join(W.dir, n)) || fs.existsSync(path.join(W.dir, n + ext)) && !own) n = `${stem} ${k++}`;
      const to = path.join(W.dir, n + ext); if (own) ; else if (p.path) fs.cpSync(p.path, to, { recursive: true }); else fs.writeFileSync(to, Buffer.from(p.data));
      const st = fs.statSync(to); return { ok: true, sub: kind + '/' + n, rel: kind + '/' + n + ext, at: kind + '/' + n + ext, name: n + ext, path: to, prj: W.prj, size: st.size, mtime: st.mtimeMs, base: prj.base(!W.prj), folder: st.isDirectory() };
    } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : e.message }; }
  });
  // a picture turned into PNG by the page
  const DECK = /^(pdf|ppt|keynote)\/[^\\/]+$/;
  ipcMain.handle('conv-png', (_e, name, buf, sub) => { const W = where(DECK.test(sub || '') && !/\/\.+$/.test(sub) ? sub : 'video'), n = place(W.dir, stemOf(name), '.png', new Set()); try { fs.writeFileSync(path.join(W.dir, n), Buffer.from(buf)); return done(W, n, { type: 'image/png' }); } catch (e) { return { error: e.code === 'ENOSPC' ? 'the drive is full' : e.message }; } });
  ipcMain.handle('conv-cancel', (_e, id) => { cancelled.add(id); if (kids.has(id)) kids.get(id).kill('SIGKILL'); return true; });
  ipcMain.handle('conv-run', async (e, p) => {
    const id = p.id, tmpIn = String(p.src || '').startsWith(TMP); let part = null;
    const fin = (r) => { if (part) fs.rm(part, { force: true }, () => {}); if (tmpIn) fs.rm(p.src, { force: true }, () => {}); cancelled.delete(id); jobs--; return r; };
    jobs++;
    try {
      if (!fs.existsSync(BIN)) return fin({ error: 'the converter is missing from this installation' });
      if (!p.src || !fs.existsSync(p.src)) return fin({ error: 'the file isn\'t on this computer any more' });
      const I = await probe(p.src); if (I.error) return fin(I); if (cancelled.has(id)) return fin({ cancelled: true });
      const tell = (f) => { try { e.sender.send('conv-progress', { id, p: Math.max(0, Math.min(1, f)) }); } catch (x) {} };
      const prog = (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m && I.dur > 0) tell(+m[1] / 1e6 / I.dur); };
      if (p.kind === 'audio') {
        if (!I.audio) return fin({ error: 'it has no sound in it', silent: true });
        const W = where('audio'); part = path.join(W.dir, id + '.converting.wav');
        const r = await run(['-y', '-i', p.src, '-map', '0:a:0', '-vn', '-c:a', I.audio.bits === 24 ? 'pcm_s24le' : 'pcm_s16le', '-progress', 'pipe:1', '-f', 'wav', part], prog, id);
        if (cancelled.has(id)) return fin({ cancelled: true }); if (r.code !== 0) return fin({ error: why(r.err) });
        const n = place(W.dir, stemOf(p.name), '.wav', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, { type: 'audio/wav' }));
      }
      const v = I.video; if (!v || !v.w || !v.h) return fin({ error: 'it has no picture in it' });
      if (p.kind === 'picture') {
        const W = where('video'); part = path.join(W.dir, id + '.converting.png');
        const r = await run(['-y', '-i', p.src, '-map', '0:v:0', '-frames:v', '1', '-f', 'image2', '-update', '1', '-c:v', 'png', part], null, id);
        if (r.code !== 0) return fin({ error: why(r.err) });
        const n = place(W.dir, stemOf(p.name), '.png', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, { type: 'image/png' }));
      }
      if (v.w > 16384 || v.h > 16384) return fin({ error: `it is ${v.w}×${v.h}; the largest is 16384 px on a side` });
      const W = where('video'), pw = Math.ceil(v.w / 4) * 4, ph = Math.ceil(v.h / 4) * 4, est = pw * ph * v.fps * I.dur * (v.alpha ? 0.6 : 0.35);
      if (est > free(W.dir) - 1e9) return fin({ error: `it needs about ${gb(est)} and the drive has ${gb(free(W.dir))} free` });
      const vf = [];
      // video that doesn't say its colour standard: HD and larger is BT.709, smaller is BT.601, as players take it
      if (!v.rgb) vf.push(`scale=${v.matrix ? '' : 'in_color_matrix=' + (v.h >= 720 || v.w >= 1280 ? 'bt709' : 'bt601') + ':'}flags=accurate_rnd+full_chroma_int+full_chroma_inp+bicubic`);
      vf.push('format=rgba');
      if (pw !== v.w || ph !== v.h) vf.push(`pad=${pw}:${ph}`, `fillborders=right=${pw - v.w}:bottom=${ph - v.h}:mode=smear`);
      part = path.join(W.dir, id + '.converting.mov');
      const mp = pw * ph / 1e6, r = await run(['-y', '-threads', String(cores), '-i', p.src, '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', vf.join(','), '-fps_mode', 'cfr', '-r', rate(v.fps),
        '-c:v', 'hap', '-format', v.alpha ? 'hap_alpha' : 'hap', '-chunks', String(mp > 16 ? 16 : mp > 4 ? 8 : 4), '-threads', String(cores), '-map_metadata', '-1', '-progress', 'pipe:1', '-f', 'mov', part], prog, id);
      if (cancelled.has(id)) return fin({ cancelled: true }); if (r.code !== 0) return fin({ error: why(r.err) });
      if (pw !== v.w || ph !== v.h) setSize(part, v.w, v.h);
      const n = place(W.dir, stemOf(p.name), '.mov', new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null;
      return fin(done(W, n, { type: 'video/quicktime', alphaLost: v.vpxAlpha }));
    } catch (x) { return fin({ error: x.code === 'ENOSPC' ? 'the drive is full' : String(x.message || x) }); }
  });
  function why(err) {
    if (/No space left/i.test(err)) return 'the drive is full';
    if (/Decoder .* not found|Unknown decoder|unsupported codec|could not find codec/i.test(err)) return 'its format isn\'t supported';
    const l = err.trim().split('\n').reverse().find((x) => /error|invalid|fail/i.test(x)); return l ? l.replace(/^\[[^\]]*\]\s*/, '').slice(0, 140) : 'the converter stopped';
  }
  app.on('will-quit', () => { for (const c of kids.values()) try { c.kill('SIGKILL'); } catch (e) {} });
};
