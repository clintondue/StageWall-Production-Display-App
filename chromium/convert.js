// Media conversion (StageWall Production): video becomes HAP (.mov), audio becomes WAV and pictures become PNG,
// by StageWall's own converter (own.js), one file at a time. While a show plays on this same computer ("easy") it works gently, and the page can hold it for a
// few seconds when frames are dropped. Files are written next to their final place and renamed once complete. What can't be read is written down (not-read.txt).
const fs = require('fs'), path = require('path'), own = require('./own.js');

module.exports = ({ app, ipcMain, prj }) => {
  const SHARED = path.join(app.getPath('userData'), 'converted'), TMP = path.join(app.getPath('userData'), 'convert-in');
  let easy = false;
  ipcMain.on('conv-easy', (_e, v) => { v = !!v; if (v === easy) return; easy = v; if (v) for (const k of cards) k.gentle(); else own.hold(false, true); });
  ipcMain.on('conv-hold', (_e, v) => own.hold(!!v && easy));
  const kids = new Map(), cancelled = new Set(), cards = new Set(), jobs = new Set(); // the conversions that run now, by id: a video's sound, a picture or a short clip goes alongside another one
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  const cleanParts = (d) => { try { for (const n of fs.readdirSync(d)) if (/\.converting\.(mov|wav|png)$/.test(n) && !jobs.has(n.split('.')[0])) fs.rmSync(path.join(d, n), { force: true }); } catch (e) {} };
  cleanParts(SHARED);

  // → what it says about its work, or {cancelled}. When a show starts meanwhile it begins again, gently
  async function mine(p, out, tell, more) {
    const id = p.id;
    for (;;) { const ac = new AbortController(); let again = false; const k = { kill: () => ac.abort(), gentle: () => { again = true; ac.abort(); } }, was = easy; kids.set(id, k); if (!was) cards.add(k);
      try { const g = await own.run({ src: p.src, out, kind: p.kind === 'audio' ? 'audio' : 'video', easy: was, test: !!process.env.STAGEWALL_GPU_TEST, ...more }, { progress: tell, signal: ac.signal }); console.log(`converted by StageWall: ${path.basename(String(p.name || p.src))}, ${g.frames ? `${g.w}×${g.h} ${g.format}, ${g.frames} pictures` : `${g.dur.toFixed(1)} s of sound`} in ${g.seconds.toFixed(1)} s (${g.how})${g.steps ? ': ' + g.steps : ''}`); return g; }
      catch (x) { if (cancelled.has(id)) return { cancelled: true }; if (again) { tell(0); continue; } throw x; } finally { kids.delete(id); cards.delete(k); } }
  }
  const free = (d) => { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch (e) { return Infinity; } };
  const gb = (n) => (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + ' GB';
  const stemOf = (n) => (path.basename(String(n || 'file')).replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|#%]+/g, '_').replace(/^\.+/, '_').trim() || 'file').slice(0, 120);
  // the next free name in a folder: Clip.mov, Clip 2.mov, …
  const place = (dir, stem, ext, used) => { let n = stem + ext, k = 2; while (fs.existsSync(path.join(dir, n)) || used.has(n.toLowerCase())) n = `${stem} ${k++}${ext}`; return n; };
  const where = (sub) => { const c = prj && prj.current(); const dir = c ? path.join(c, sub) : /^(pdf|ppt|keynote)(\/|$)/.test(sub) ? path.join(SHARED, sub) : SHARED; fs.mkdirSync(dir, { recursive: true }); cleanParts(dir); return { dir, sub, rel: c ? sub + '/' : null, prj: c || null }; };
  const done = (W, name, extra) => { const f = path.join(W.dir, name), s = fs.statSync(f); return Object.assign({ ok: true, name, path: f, rel: W.rel ? W.rel + name : null, prj: W.prj, size: s.size, mtime: s.mtimeMs, base: prj.base(!W.prj), at: W.prj || W.dir !== SHARED ? W.sub + '/' + name : name }, extra); };

  // a file without a place on disk (from a .zip) arrives in pieces
  ipcMain.handle('conv-put', (_e, id, buf, first) => { fs.mkdirSync(TMP, { recursive: true }); const f = path.join(TMP, (/^\w+(\.\w{1,5})?$/.exec(String(id)) || [String(id).replace(/\W/g, '')])[0]); if (first) fs.rmSync(f, { force: true }); fs.appendFileSync(f, Buffer.from(buf)); return f; });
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
    const fin = (r) => { if (part) fs.rm(part, { force: true }, () => {}); if (tmpIn) fs.rm(p.src, { force: true }, () => {}); cancelled.delete(id); jobs.delete(id); return r; };
    jobs.add(id);
    try {
      if (!p.src || !fs.existsSync(p.src)) return fin({ error: 'the file isn\'t on this computer any more' });
      const said = (f) => { try { e.sender.send('conv-progress', { id, p: Math.max(0, Math.min(1, f)) }); } catch (x) {} };
      const ac = new AbortController(), snd = p.kind === 'audio'; kids.set(id, { kill: () => ac.abort() }); let L; try { L = await own.look(p.src, ac.signal); } catch (x) { if (!cancelled.has(id)) throw x; } finally { kids.delete(id); } if (cancelled.has(id)) return fin({ cancelled: true });
      if (snd && !L.audio) return fin({ error: 'it has no sound in it', silent: true }); if (!snd && !L.video) throw new Error('it has no picture in it');
      const W = where(snd ? 'audio' : 'video'), v = L.video, ext = snd ? '.wav' : '.mov';
      if (!snd) { const est = v.w * v.h * v.fps * v.dur * (v.depth === 32 || v.alpha || /^(ap4h|ap4x|png )$/.test(v.four) ? .6 : .35); if (est > free(W.dir) - 1e9) return fin({ error: `it needs about ${gb(est)} and the drive has ${gb(free(W.dir))} free` }); }
      part = path.join(W.dir, id + '.converting' + ext); const g = await mine(p, part, said); if (g.cancelled) return fin(g);
      const n = place(W.dir, stemOf(p.name), ext, new Set()); fs.renameSync(part, path.join(W.dir, n)); part = null; return fin(done(W, n, snd ? { type: 'audio/wav' } : { type: 'video/quicktime', how: g.how, card: g.card ? g.frames / g.seconds : undefined, aided: g.aided }));
    } catch (x) { if (x.code === 'ENOSPC') return fin({ error: 'the drive is full' }); own.unread(app, p.name || p.src, x.message); return fin({ error: why(String(x.message || x)) }); }
  });
  // the converter's own words, for people
  const why = (m) => (/^(the (sound )?format|this computer has no decoder)/.test(m) ? `its format isn't supported (${m.replace(/^the (sound )?format /, '')})` : m);
};
