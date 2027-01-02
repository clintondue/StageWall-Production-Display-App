// Project folders: Documents/StageWall/<Project>/ holds <Project>.json and the show's media in
// video/ (videos and pictures), audio/ and obj/. Production reopens the last project at start.
const fs = require('fs'), path = require('path'), http = require('http'), { pipeline } = require('stream'), crypto = require('crypto'), { save, partOf } = require('./transfer.js');

module.exports = ({ app, ipcMain }) => {
  const ROOT = () => path.join(app.getPath('documents'), 'StageWall');
  const SUB = ['video', 'audio', 'obj', 'pdf', 'ppt', 'keynote'];
  const lastFile = () => path.join(app.getPath('userData'), 'last-project.json');
  const token = crypto.randomBytes(12).toString('hex');
  let cur = null, port = 0;

  const clean = (n) => String(n || '').replace(/[\\/:*?"<>|#]+/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 80);
  const make = (d) => { fs.mkdirSync(d, { recursive: true }); SUB.forEach((s) => fs.mkdirSync(path.join(d, s), { recursive: true })); };
  const inside = (dir, p) => { const r = path.relative(dir, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  const remember = (file) => { try { save(lastFile(), JSON.stringify({ file })); } catch (e) {} };
  const base = () => `http://127.0.0.1:${port}/${token}/`;
  const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', apng: 'image/apng', avif: 'image/avif', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', obj: 'text/plain' };

  // the page plays project media from here (this computer only, the current project folder only)
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges' };
    try {
      const u = new URL(req.url, 'http://x'), parts = u.pathname.split('/').filter(Boolean);
      if (parts.shift() !== token) { res.writeHead(404, cors); res.end(); return; }
      const shared = parts[0] === '~converted', home = shared ? path.join(app.getPath('userData'), 'converted') : cur; if (shared) parts.shift(); // converted before there was a project
      if (!home || req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(404, cors); res.end(); return; }
      const f = path.join(home, ...parts.map(decodeURIComponent));
      if (!inside(home, f) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, cors); res.end(); return; }
      const { a: a0, size, type } = partOf(u, fs.statSync(f).size, TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream'); // (a video inside a presentation plays from there)
      const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (rg) {
        const a = rg[1] ? +rg[1] : Math.max(0, size - (+rg[2] || 0)), b = rg[1] && rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
        if (a >= size) { res.writeHead(416, Object.assign({ 'Content-Range': `bytes */${size}` }, cors)); res.end(); return; }
        res.writeHead(206, Object.assign({ 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, cors));
        if (req.method === 'HEAD') { res.end(); return; } pipeline(fs.createReadStream(f, { start: a0 + a, end: a0 + b, highWaterMark: 1 << 20 }), res, () => {}); // (closes the file when the page stops reading, too)
      } else {
        res.writeHead(200, Object.assign({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size }, cors));
        if (req.method === 'HEAD' || !size) { res.end(); return; } pipeline(fs.createReadStream(f, { start: a0, end: a0 + size - 1 }), res, () => {});
      }
    } catch (e) { try { res.writeHead(500, cors); res.end(); } catch (x) {} }
  });
  const ready = new Promise((r) => srv.listen(0, '127.0.0.1', () => { port = srv.address().port; r(); }));

  const open = (d, n) => { make(d); cur = d; return { dir: d, file: path.join(d, n + '.json'), name: n, root: ROOT() }; };

  // Export for StageWall Previz: one .zip with show.json and every media file under media/, the same as the
  // web version saves, written straight from the files on disk (stored, not compressed) so big videos are fine.
  // Any size: what doesn't fit in the 32-bit fields of a .zip goes into its ZIP64 fields, as zipMany in the page does
  const crc32 = require('zlib').crc32;
  const crcFile = (f) => new Promise((res, rej) => { let c = 0; fs.createReadStream(f, { highWaterMark: 1 << 20 }).on('data', (b) => { c = crc32(b, c); }).on('end', () => res(c)).on('error', rej); });
  ipcMain.handle('prj-export', async (e, p) => {
    const { dialog, BrowserWindow } = require('electron');
    const files = Array.isArray(p && p.files) ? p.files : [];
    for (const f of files) { let st = null; try { st = fs.statSync(String(f.path)); } catch (x) {} if (!st || !st.isFile()) return { error: (f.name || 'A media file') + ' isn\'t on this computer any more' }; f.size = st.size; }
    const json = Buffer.from(String(p.json || ''), 'utf8'), total = json.length + files.reduce((a, f) => a + f.size, 0);
    const w = BrowserWindow.fromWebContents(e.sender);
    const r = process.env.STAGEWALL_TEST_SAVE ? { filePath: process.env.STAGEWALL_TEST_SAVE } : await dialog.showSaveDialog(w, { title: 'Export for StageWall Previz', buttonLabel: 'Export',
      defaultPath: path.join(app.getPath('documents'), (clean(p.name) || 'Show') + '.zip'), filters: [{ name: 'StageWall show with media', extensions: ['zip'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const out = r.filePath.replace(/(\.zip)?$/i, '.zip'), part = out + '.part';
    const d = new Date(), dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const fd = fs.openSync(part, 'w'); let off = 0, done = 0, n = 0; const cds = [];
    const write = (b) => { for (let i = 0; i < b.length;) i += fs.writeSync(fd, b, i); off += b.length; };
    const M = 0xffffffff, big = (...v) => { const b = Buffer.alloc(4 + 8 * v.length); b.writeUInt16LE(1, 0); b.writeUInt16LE(8 * v.length, 2); v.forEach((n, i) => b.writeBigUInt64LE(BigInt(n), 4 + 8 * i)); return v.length ? b : Buffer.alloc(0); };
    const header = (name, size, crc) => {
      const nm = Buffer.from(name, 'utf8'), lh = Buffer.alloc(30 + nm.length), ch = Buffer.alloc(46 + nm.length), L = size >= M, far = off >= M, sz = L ? M : size, v = L || far ? 45 : 20, lx = big(...(L ? [size, size] : [])), cx = big(...(L ? [size, size] : []), ...(far ? [off] : []));
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(v, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(tm, 10); lh.writeUInt16LE(dt, 12);
      lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(sz, 18); lh.writeUInt32LE(sz, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(lx.length, 28); nm.copy(lh, 30);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(v, 4); ch.writeUInt16LE(v, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(tm, 12); ch.writeUInt16LE(dt, 14);
      ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(sz, 20); ch.writeUInt32LE(sz, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt16LE(cx.length, 30); ch.writeUInt32LE(far ? M : off, 42); nm.copy(ch, 46);
      cds.push(ch, cx); n++; write(lh); write(lx);
    };
    const prog = () => { try { e.sender.send('prj-export-progress', Math.min(1, done / Math.max(1, total))); } catch (x) {} };
    try {
      header('show.json', json.length, crc32(json)); write(json); done += json.length;
      for (const f of files) {
        header(String(f.zip), f.size, await crcFile(f.path));
        await new Promise((res, rej) => { const s = fs.createReadStream(f.path, { highWaterMark: 1 << 20 }); let t = 0;
          s.on('data', (b) => { write(b); done += b.length; if (Date.now() - t > 200) { t = Date.now(); prog(); } }).on('end', res).on('error', rej); });
      }
      const cd = Buffer.concat(cds), at = off, eo = Buffer.alloc(22), L = at >= M || n >= 0xffff; write(cd);
      if (L) { const e6 = Buffer.alloc(76), q = (v, o) => e6.writeBigUInt64LE(BigInt(v), o); // the ZIP64 end record, and where it is
        e6.writeUInt32LE(0x06064b50, 0); q(44, 4); e6.writeUInt16LE(45, 12); e6.writeUInt16LE(45, 14); q(n, 24); q(n, 32); q(cd.length, 40); q(at, 48); e6.writeUInt32LE(0x07064b50, 56); q(off, 64); e6.writeUInt32LE(1, 72); write(e6); }
      eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(L ? 0xffff : n, 8); eo.writeUInt16LE(L ? 0xffff : n, 10); eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(L ? M : at, 16);
      write(eo); fs.closeSync(fd);
      fs.rmSync(out, { force: true }); fs.renameSync(part, out); prog();
      return { ok: true, file: out, name: path.basename(out), n: files.length };
    } catch (x) { try { fs.closeSync(fd); } catch (y) {} try { fs.rmSync(part, { force: true }); } catch (y) {} return { error: x.code === 'EFBIG' ? 'This drive can\'t hold files over 4 GB (it is formatted as FAT32). Save to another drive, or format it as exFAT.' : x.code === 'ENOSPC' ? 'The export couldn\'t be written: the drive is full' : 'The export couldn\'t be written: ' + (x.message || x) }; }
  });
  // Version history: <project>/history/<name> YYYY-MM-DD HH.MM.SS.json
  const HIST = 'history', KEEP = 20;
  const histDir = (file) => path.join(path.dirname(file), HIST);
  // a version kept for a reason has it in its name, "Gala 2026-12-25 23.10.05 (before 1.4.1).json": these aren't counted in the 20, the last 10 stay
  const labelOf = (n) => (/ \(([^()]+)\)\.json$/.exec(n) || [])[1] || '';
  const versions = (file) => { try { const d = histDir(file); return fs.readdirSync(d).filter((n) => n.endsWith('.json')).map((n) => { const st = fs.statSync(path.join(d, n)); return { file: path.join(d, n), name: n, at: st.mtimeMs, size: st.size, label: labelOf(n) }; }).sort((a, b) => b.at - a.at); } catch (e) { return []; } };
  function keepVersion(file, force, why) {
    try {
      if (!fs.existsSync(file)) return;
      const v = versions(file), st = fs.statSync(file);
      const p = v.filter((x) => !x.label)[0]; if (!force && p && st.mtimeMs - p.at < 5 * 60e3) return;
      const d = histDir(file), t = new Date(st.mtimeMs), z = (n) => String(n).padStart(2, '0');
      fs.mkdirSync(d, { recursive: true });
      const n = `${path.basename(file, '.json')} ${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())} ${z(t.getHours())}.${z(t.getMinutes())}.${z(t.getSeconds())}${why ? ` (${clean(why).replace(/[()]/g, '')})` : ''}.json`;
      fs.copyFileSync(file, path.join(d, n)); fs.utimesSync(path.join(d, n), t, t);
      const all = versions(file), old = [...all.filter((x) => !x.label).slice(KEEP), ...all.filter((x) => x.label).slice(10)];
      old.forEach((x) => { try { fs.unlinkSync(x.file); } catch (e) {} });
    } catch (e) {}
  }
  // a Go or another slide is saved too, but it is no new version: the same show, at another scenario (whose content is also at the top of the file; a composition sizes itself for it)
  const still = (s) => { s = { ...s }; const c = s.scenarios.find((x) => x.id === s.active); for (const k of ['active', 'saved', ...Object.keys(c.snap)]) delete s[k]; if (s.compAuto !== false) delete s.comp; return JSON.stringify(s, (k, v) => (k === 'pg' ? undefined : v)); };
  const onlyGo = (file, show) => { try { return still(JSON.parse(fs.readFileSync(file, 'utf8'))) === still(show); } catch (e) { return false; } };
  ipcMain.handle('prj-history', (_e, file) => (cur && path.dirname(file) === cur ? versions(file).map(({ name, at, size, label }) => ({ name, at, size, label })) : []));
  ipcMain.handle('prj-history-restore', (_e, file, name) => {
    if (!cur || path.dirname(file) !== cur) return { error: 'That project isn\'t open' };
    const v = versions(file).find((x) => x.name === name); if (!v) return { error: 'That version is gone' };
    keepVersion(file, true); // the version you leave stays in the history too
    save(file, fs.readFileSync(v.file)); return { ok: true };
  });
  // a show file that is damaged: its newest version that can be read takes its place, and the damaged one stays beside it
  const readable = (f) => { try { return Array.isArray(JSON.parse(fs.readFileSync(f, 'utf8')).screens); } catch (e) { return false; } };
  const lastGood = (file) => versions(file).find((v) => readable(v.file));
  ipcMain.handle('prj-recover', (_e, file) => {
    const v = !readable(file) && lastGood(file); if (!v) return { error: 'There is no earlier version of it' };
    try { fs.copyFileSync(file, `${file}.damaged-${Date.now()}`); save(file, fs.readFileSync(v.file)); return { ok: true }; } catch (e) { return { error: String(e.message || e) }; }
  });
  ipcMain.handle('prj-keep', (_e, file, why) => { if (cur && path.dirname(file) === cur) keepVersion(file, true, why); return true; });
  // the demo show that comes with the app, copied to a project of its own; fresh: a new copy beside the one you have
  const DEMO = path.join(__dirname, 'demo'), DEMO_NAME = 'StageWall Demo', demoFile = (d) => path.join(d, DEMO_NAME + '.json');
  const demoDirs = () => { try { return fs.readdirSync(ROOT()).filter((n) => /^StageWall Demo( \d+)?$/.test(n) && fs.existsSync(demoFile(path.join(ROOT(), n)))).map((n) => path.join(ROOT(), n)).sort((a, b) => fs.statSync(demoFile(b)).mtimeMs - fs.statSync(demoFile(a)).mtimeMs); } catch (e) { return []; } };
  ipcMain.handle('prj-demo-has', () => demoDirs().length > 0);
  ipcMain.handle('prj-demo', (_e, fresh) => {
    try {
      const mine = demoDirs(); if (mine.length && !fresh) return { file: demoFile(mine[0]) };
      if (!fs.existsSync(demoFile(DEMO))) return { error: 'The demo show isn\'t part of this build' };
      let d = path.join(ROOT(), DEMO_NAME), k = 2; while (fs.existsSync(d)) d = path.join(ROOT(), DEMO_NAME + ' ' + k++);
      const tmp = d + '.part'; fs.rmSync(tmp, { recursive: true, force: true }); make(tmp);
      const copy = (a, b) => { for (const e of fs.readdirSync(a, { withFileTypes: true })) { const x = path.join(a, e.name), y = path.join(b, e.name); if (e.isDirectory()) { fs.mkdirSync(y, { recursive: true }); copy(x, y); } else { fs.writeFileSync(y, fs.readFileSync(x)); } } }; // (written new: files of an installed app can be read-only)
      copy(DEMO, tmp); fs.renameSync(tmp, d); return { file: demoFile(d) };
    } catch (e) { return { error: 'The demo show couldn\'t be copied: ' + (e.message || e) }; }
  });
  ipcMain.handle('prj-any', () => { try { return fs.readdirSync(ROOT(), { withFileTypes: true }).some((e) => e.isDirectory() && !e.name.startsWith('.')); } catch (e) { return false; } });
  // save several files into a new folder inside one you choose (pixel maps); show a file in Finder / Explorer
  ipcMain.handle('save-files', async (e, p) => {
    const { dialog, BrowserWindow, shell } = require('electron');
    const w = BrowserWindow.fromWebContents(e.sender);
    let base = process.env.STAGEWALL_TEST_SAVE_DIR;
    if (!base) { const r = await dialog.showOpenDialog(w, { title: p.title || 'Choose a folder', buttonLabel: 'Save Here', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true }; base = r.filePaths[0]; }
    let dir = path.join(base, clean(p.folder) || 'StageWall'), k = 2; while (fs.existsSync(dir)) dir = path.join(base, (clean(p.folder) || 'StageWall') + ' ' + k++);
    try {
      fs.mkdirSync(dir, { recursive: true });
      for (const f of p.files || []) { const n = clean(f.name); if (!n) continue; fs.writeFileSync(path.join(dir, n), f.b64 != null ? Buffer.from(f.b64, 'base64') : String(f.text || '')); }
      if (!process.env.STAGEWALL_TEST_SAVE_DIR) shell.openPath(dir);
      return { ok: true, dir, n: (p.files || []).length };
    } catch (x) { return { error: 'The files couldn\'t be saved: ' + (x.message || x) }; }
  });
  // a page made by the app (the stage report) as a PDF. It is printed by a hidden window without scripts
  ipcMain.handle('save-pdf', async (e, p) => {
    const { dialog, BrowserWindow, shell } = require('electron'), test = process.env.STAGEWALL_TEST_SAVE;
    const r = test ? { filePath: test } : await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Export Stage Report', buttonLabel: 'Export',
      defaultPath: path.join(app.getPath('documents'), (clean(p && p.name) || 'Stage report') + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const out = r.filePath.replace(/(\.pdf)?$/i, '.pdf'), page = path.join(app.getPath('temp'), 'stagewall-report-' + process.pid + '.html'); let w = null;
    try {
      fs.writeFileSync(page, String(p.html || '')); w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } }); await w.loadFile(page);
      const pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
        footerTemplate: '<div style="font:7pt Arial,sans-serif;color:#555c6b;width:100%;padding:0 12mm;text-align:right"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
      fs.writeFileSync(out + '.part', pdf); fs.renameSync(out + '.part', out); if (!test) shell.openPath(out);
      return { ok: true, name: path.basename(out) };
    } catch (x) { try { fs.rmSync(out + '.part', { force: true }); } catch (_) {} return { error: 'The stage report couldn\'t be saved: ' + (x.message || x) }; }
    finally { if (w) w.destroy(); try { fs.rmSync(page, { force: true }); } catch (_) {} }
  });
  ipcMain.handle('show-file', (_e, f) => { try { if (f && fs.existsSync(f)) { require('electron').shell.showItemInFolder(f); return true; } } catch (e) {} return false; });
  ipcMain.handle('prj-root', () => ROOT());
  // New: a project folder with the given name (refused if one exists)
  ipcMain.handle('prj-new', (_e, name) => {
    const n = clean(name); if (!n) return { error: 'name' };
    const d = path.join(ROOT(), n); if (fs.existsSync(d)) return { error: 'exists', dir: d };
    return open(d, n);
  });
  // Opening a show from elsewhere: a project folder named after it (Name, Name 2, …)
  ipcMain.handle('prj-import', (_e, name) => {
    const b = clean(name) || 'Show'; let n = b, i = 2;
    while (fs.existsSync(path.join(ROOT(), n))) n = b + ' ' + i++;
    return open(path.join(ROOT(), n), n);
  });
  // is the file in the project the same as the one that comes in? The same name and size isn't enough: a WAV that was exported again often has both
  const sumOf = async (f) => { const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(f, { highWaterMark: 1 << 20 })) h.update(d); return h.digest('hex'); };
  const sameFile = async (dest, m) => { try { if (fs.statSync(dest).size !== m.size) return false; return !!m.src && fs.existsSync(m.src) && await sumOf(m.src) === await sumOf(dest); } catch (e) { return false; } };
  // save: write the show file and copy into the project the media that isn't there yet. What couldn't be copied is in "failed"
  // (media from a .zip comes from conv-put's folder, in pieces: it moves from there)
  ipcMain.handle('prj-save', async (_e, p) => {
    const dir = path.dirname(p.file); if (dir !== cur) return { error: 'not current' };
    make(dir); const IN = path.join(app.getPath('userData'), 'convert-in'), rels = [], failed = [], bad = (m, why) => { rels.push(null); failed.push({ name: path.basename(String(m.rel || '')), why: String(why || '') }); };
    for (const m of p.media || []) {
      let rel = String(m.rel || '').replace(/\\/g, '/'), dest = path.join(dir, ...rel.split('/'));
      if (!inside(dir, dest)) { bad(m, 'name'); continue; }
      try {
        if (m.keep) { rels.push(fs.existsSync(dest) ? rel : null); continue; }
        // a different file of the same name already there: next free name
        const ext = path.extname(rel), stem = rel.slice(0, rel.length - ext.length); let k = 2;
        while (fs.existsSync(dest) && !await sameFile(dest, m)) { rel = `${stem} ${k++}${ext}`; dest = path.join(dir, ...rel.split('/')); }
        if (!fs.existsSync(dest)) {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          const tmp = dest + '.part';
          if (m.src && fs.existsSync(m.src)) { let moved = false; if (path.dirname(m.src) === IN) try { fs.renameSync(m.src, tmp); moved = true; } catch (e) {} if (!moved) await fs.promises.copyFile(m.src, tmp); } // (another drive: copied)
          else { bad(m, 'the file isn\'t there any more'); continue; }
          fs.renameSync(tmp, dest);
        }
        rels.push(rel);
      } catch (e) { fs.rm(dest + '.part', { force: true }, () => {}); bad(m, e.code || e.message); }
      finally { if (m.src && path.dirname(m.src) === IN) fs.rmSync(m.src, { force: true }); }
    }
    const show = JSON.parse(p.json);
    if (show.project && Array.isArray(show.project.files)) show.project.files.forEach((f, i) => { if (rels[i]) f.path = rels[i]; });
    if (!onlyGo(p.file, show)) keepVersion(p.file); // the show as it was, kept in history/ (one version every 5 minutes, the last 20)
    save(p.file, JSON.stringify(show, null, 1));
    remember(p.file);
    return { ok: true, rels, failed };
  });
  // Clear unused media: what is in the media folders that the show doesn't use. original/, history/ and the show itself
  // aren't looked at. A presentation stays as long as one of its pages (in the folder beside it) is used, and the other way round
  const key = (r) => String(r).replace(/\\/g, '/').normalize('NFC').toLowerCase(), stem = (r) => r.replace(/\.[^./]+$/, '');
  const unused = (keep) => {
    const K = new Set((keep || []).map(key)), decks = new Set(), out = [];
    for (const k of K) if (/^(pdf|ppt|keynote)\//.test(k)) { decks.add(k.split('/').length > 2 ? k.split('/').slice(0, 2).join('/') : stem(k)); }
    const go = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue; const f = path.join(d, e.name), q = r + '/' + e.name, k = key(q);
      if (e.isDirectory()) { if (!decks.has(k)) go(f, q); } else if (e.isFile() && !K.has(k) && !decks.has(stem(k)) && !/\.part$/.test(k)) out.push({ rel: q, size: fs.statSync(f).size }); } };
    for (const s of SUB) { const d = path.join(cur, s); if (fs.existsSync(d)) go(d, s); }
    return out;
  };
  ipcMain.handle('prj-unused', (_e, keep) => { try { if (!cur) return { error: 'no project' }; const files = unused(keep); return { files, total: files.reduce((a, f) => a + f.size, 0) }; } catch (e) { return { error: String(e.message || e) }; } });
  ipcMain.handle('prj-clear-unused', async (_e, rels, keep) => {
    if (!cur) return { error: 'no project' }; const dir = cur, want = new Set(rels || []), gone = []; let bytes = 0, failed = 0;
    for (const f of unused(keep)) {
      if (!want.has(f.rel)) continue; const p = path.join(dir, ...f.rel.split('/')); if (!inside(dir, p)) continue;
      try { await require('electron').shell.trashItem(p); gone.push(f.rel); bytes += f.size; } catch (e) { failed++; continue; }
      const up = path.dirname(p); if (path.dirname(up) !== dir) try { fs.rmdirSync(up); } catch (e) {} // a presentation's empty page folder
    }
    return { gone, bytes, failed };
  });
  // open a project's show file; media is served from the project folder
  ipcMain.handle('prj-read', async (_e, file) => {
    await ready;
    try {
      const json = fs.readFileSync(file, 'utf8'), dir = path.dirname(file), files = {}; let st;
      try { st = JSON.parse(json); } catch (e) { const g = lastGood(file); return { error: 'damaged', good: g ? g.at : 0 }; }
      if (!Array.isArray(st.screens)) return { error: 'not a show' };
      for (const f of (st.project && st.project.files) || []) {
        const p = path.join(dir, ...String(f.path || '').split('/'));
        if (inside(dir, p) && fs.existsSync(p)) { const s = fs.statSync(p); files[f.path] = { size: s.size, mtime: s.mtimeMs, path: p }; }
      }
      cur = dir; remember(file);
      // saved by another version of StageWall: keep it as that version left it, so going back to that version finds its show
      const by = String(st.madeWith || ''); if (by !== app.getVersion()) { const why = by ? 'saved by StageWall ' + by : 'saved by StageWall 1.4.0 or earlier'; if (st.project && !versions(file).some((v) => v.label === why && Math.abs(v.at - fs.statSync(file).mtimeMs) < 2000)) keepVersion(file, true, why); }
      return { json, dir, file, name: path.basename(file, '.json'), base: base(), files, root: ROOT() };
    } catch (e) { return { error: 'unreadable' }; }
  });
  ipcMain.handle('prj-last', () => { try { const f = JSON.parse(fs.readFileSync(lastFile(), 'utf8')).file; return f && fs.existsSync(f) ? f : null; } catch (e) { return null; } });
  ipcMain.handle('prj-close', () => { cur = null; try { fs.unlinkSync(lastFile()); } catch (e) {} });
  ipcMain.handle('prj-has', (_e, rel) => { try { const f = path.join(cur, ...String(rel).split('/')); return inside(cur, f) && fs.existsSync(f); } catch (e) { return false; } });
  // the show file that is open: the last one read or saved
  const showFile = () => { try { const f = JSON.parse(fs.readFileSync(lastFile(), 'utf8')).file; return cur && path.dirname(f) === cur ? f : null; } catch (e) { return null; } };
  return { current: () => cur, file: showFile, keep: (f, why) => keepVersion(f, true, why), root: ROOT, base: (shared) => base() + (shared ? '~converted/' : '') };
};
