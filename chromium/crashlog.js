// Crash logs, kept on this computer: what went wrong in the app and in its pages, and Chromium's own crash files.
// Nothing is sent anywhere. Help ▸ Save Crash Report (or the bar StageWall Production shows after a crash) puts them
// in one .zip that a customer can send.
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const MAX_LOG = 1e6, MAX_DUMPS = 5, MAX_DUMP = 40e6, KEEP_DAYS = 60;

// a small .zip writer: [{ name, data }] → Buffer
function crc32(b) { let c = ~0; for (let i = 0; i < b.length; i++) { c ^= b[i]; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; }
const crc = (b) => (zlib.crc32 ? zlib.crc32(b) : crc32(b));
function zip(files) {
  const out = [], dir = []; let at = 0; const d = new Date(), t = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const n = Buffer.from(f.name, 'utf8'), z = zlib.deflateRawSync(f.data), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(t, 10); h.writeUInt16LE(day, 12);
    h.writeUInt32LE(crc(f.data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    out.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...out, cd, e]);
}

// the user's name stays out: their home folder is written as ~
function scrub(text, home = os.homedir()) {
  let s = String(text); if (!home || home.length < 4) return s;
  for (const h of new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\'), encodeURI(home.replace(/\\/g, '/'))])) s = s.split(h).join('~');
  return s;
}

// the log: one file, and the one before it. A line that repeats is counted instead of filling the disk
function logger(dir) {
  const file = path.join(dir, 'stagewall.log'), old = path.join(dir, 'stagewall-old.log'); let last = '', times = 0, minute = 0, lines = 0;
  const put = (s) => { try { fs.mkdirSync(dir, { recursive: true }); let n = 0; try { n = fs.statSync(file).size; } catch (e) {} if (n > MAX_LOG) fs.renameSync(file, old); fs.appendFileSync(file, s + '\n'); } catch (e) {} };
  const flush = () => { if (times) put(`${new Date().toISOString()}   (the line above ${times} more time${times > 1 ? 's' : ''})`); times = 0; };
  const note = (kind, text) => {
    const s = `[${kind}] ${scrub(text).slice(0, 6000)}`; if (s === last) { times++; return; }
    const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; lines = 0; } if (++lines > 120) return; // a flood: the first lines say enough
    flush(); last = s; put(new Date().toISOString() + ' ' + s);
  };
  return { note, flush, files: () => { flush(); return [old, file].filter((f) => fs.existsSync(f)); } };
}

function dumps(dir) { // newest first
  const L = [], walk = (d, deep) => { let N = []; try { N = fs.readdirSync(d, { withFileTypes: true }); } catch (e) {} for (const n of N) { const f = path.join(d, n.name); if (n.isDirectory()) { if (deep) walk(f, deep - 1); } else if (/\.dmp$/i.test(n.name)) try { const s = fs.statSync(f); L.push({ file: f, at: s.mtimeMs, size: s.size }); } catch (e) {} } };
  walk(dir, 3); return L.sort((a, b) => b.at - a.at);
}

const errText = (e) => (e && e.stack) || (e && e.message) || String(e);

module.exports = ({ app, ipcMain, name, build, getWin }) => {
  const { crashReporter, dialog, shell, screen, powerMonitor } = require('electron');
  const dir = path.join(app.getPath('userData'), 'logs'), log = logger(dir), mark = path.join(dir, `running-${process.pid}.json`), DISPLAY_APP = /Display$/.test(name);
  let crashed = '', ready = false; // what to tell the operator, once
  try { crashReporter.start({ uploadToServer: false, compress: false }); } catch (e) { log.note('app', 'crash files are off: ' + errText(e)); }
  const DUMPS = (() => { try { return app.getPath('crashDumps'); } catch (e) { return ''; } })();

  // errors in the app itself. It keeps running, as before, because a show may be on; before its window is up, say so and stop
  process.on('uncaughtException', (e) => { log.note('app error', errText(e));
    if (!ready) { try { dialog.showErrorBox(name + ' couldn\'t start', scrub(errText(e))); } catch (_) {} app.exit(1); } });
  process.on('unhandledRejection', (e) => log.note('app error (promise)', errText(e)));
  app.on('child-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit' && d.reason !== 'killed') log.note('process gone', `${d.type}${d.name ? ' ' + d.name : ''}: ${d.reason}, code ${d.exitCode}`); });
  app.on('web-contents-created', (_e, wc) => {
    // Electron 35 and later put these on the event; older ones pass them one by one
    wc.on('console-message', (e, level, message, line, src) => { const lv = typeof e.level === 'string' ? e.level : level === 3 ? 'error' : ''; if (lv !== 'error') return;
      const from = String(e.sourceId || src || '').split('/').pop().slice(0, 80); log.note('page error', `${e.message || message} (${from}:${e.lineNumber || line || 0})`); });
    wc.on('render-process-gone', (_x, d) => { if (!d || d.reason === 'clean-exit' || d.reason === 'killed') return; log.note('page crashed', `${d.reason}, code ${d.exitCode}`); crashed = 'page'; });
    wc.on('unresponsive', () => log.note('page', 'stopped responding')); wc.on('responsive', () => log.note('page', 'responds again'));
    wc.on('preload-error', (_x, f, e) => log.note('page error', 'preload: ' + errText(e)));
  });

  ipcMain.on('log-note', (_e, t) => log.note('page', String(t).slice(0, 8000)));

  // was the last run ended by a crash? Every run leaves a mark and takes it away when it quits normally
  const clean = () => { try { fs.rmSync(mark, { force: true }); } catch (e) {} };
  function started() {
    ready = true;
    try { fs.mkdirSync(dir, { recursive: true });
      for (const n of fs.readdirSync(dir)) { const m = /^running-(\d+)\.json$/.exec(n); if (!m || +m[1] === process.pid) continue;
        let alive = false; try { process.kill(+m[1], 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; }
        const f = path.join(dir, n); let r = {}; try { r = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
        if (alive && Date.now() - os.uptime() * 1000 < (r.at || 0)) continue; // another copy that is still running
        fs.rmSync(f, { force: true }); if (r.build !== build.build) continue; // closed by an installer
        log.note('app', `the run that started ${new Date(r.at || 0).toISOString()} did not close normally`); crashed = crashed || 'app'; }
      fs.writeFileSync(mark, JSON.stringify({ at: Date.now(), build: build.build }));
      dumps(DUMPS).forEach((d, i) => { if (i >= 10 || Date.now() - d.at > KEEP_DAYS * 864e5) fs.rmSync(d.file, { force: true }); });
    } catch (e) {}
    log.note('app', `${name} ${build.version} build ${build.build} started · engine ${process.versions.electron} · ${os.type()} ${os.release()} ${process.arch}`);
    try { powerMonitor.on('shutdown', clean); powerMonitor.on('suspend', () => log.note('app', 'computer goes to sleep')); powerMonitor.on('resume', () => log.note('app', 'computer woke up')); } catch (e) {}
  }
  app.on('browser-window-created', (_e, w) => { if (process.platform === 'win32') w.on('session-end', clean); });
  app.on('quit', () => { if (ready) log.note('app', 'closed'); log.flush(); clean(); });

  async function about() {
    const L = [], add = (k, v) => L.push(k.padEnd(18) + v), cpu = os.cpus();
    add('App', `${name} ${build.version}, build ${build.build} (${build.date})${build.updated ? ', updated from Production' : ''}`); add('Report made', new Date().toString());
    add('Engine', `Electron ${process.versions.electron}, Chromium ${process.versions.chrome}, Node ${process.versions.node}`);
    add('System', `${typeof os.version === 'function' ? os.version() : os.type()} ${process.getSystemVersion ? process.getSystemVersion() : os.release()} (${process.arch}${app.runningUnderARM64Translation ? ', translated' : ''})`);
    add('Processor', `${cpu.length ? cpu[0].model.trim() : '?'} × ${cpu.length}`); add('Memory', `${(os.totalmem() / 2 ** 30).toFixed(1)} GB, ${(os.freemem() / 2 ** 30).toFixed(1)} GB free`);
    add('Computer on for', `${(os.uptime() / 3600).toFixed(1)} h, the app for ${(process.uptime() / 3600).toFixed(1)} h`);
    try { for (const d of screen.getAllDisplays()) add('Display', `${Math.round(d.bounds.width * d.scaleFactor)}×${Math.round(d.bounds.height * d.scaleFactor)} at ${d.bounds.x},${d.bounds.y} · scale ${d.scaleFactor} · ${Math.round(d.displayFrequency || 0)} Hz`); } catch (e) {}
    try { for (const m of app.getAppMetrics()) add('Process', `${m.type}${m.name ? ' ' + m.name : ''} · ${Math.round(m.memory.workingSetSize / 1024)} MB`); } catch (e) {}
    try { L.push('', 'Graphics features', JSON.stringify(app.getGPUFeatureStatus(), null, 1)); } catch (e) {}
    try { const g = await Promise.race([app.getGPUInfo('basic'), new Promise((r) => setTimeout(r, 4000))]); if (g) L.push('', 'Graphics cards', JSON.stringify(g, null, 1)); } catch (e) {}
    return scrub(L.join('\r\n'));
  }
  async function pack() {
    const F = [{ name: 'report.txt', data: Buffer.from(await about(), 'utf8') }];
    for (const f of log.files()) try { F.push({ name: path.basename(f), data: fs.readFileSync(f) }); } catch (e) {}
    for (const d of dumps(DUMPS).filter((x) => x.size < MAX_DUMP).slice(0, MAX_DUMPS)) try { F.push({ name: `crash-files/${new Date(d.at).toISOString().slice(0, 19).replace(/:/g, '-')}-${path.basename(d.file)}`, data: fs.readFileSync(d.file) }); } catch (e) {}
    return zip(F);
  }
  async function save() {
    const win = getWin(), at = new Date(), p = (n) => String(n).padStart(2, '0'), over = win && !win.isDestroyed() && win.isVisible() && win.getOpacity() > 0 ? win : undefined;
    const file = `${name.replace(/ /g, '-')}-crash-report-${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}.zip`;
    const o = { title: 'Save Crash Report', defaultPath: path.join(app.getPath('downloads'), file), filters: [{ name: 'Zip file', extensions: ['zip'] }] };
    const r = await (over ? dialog.showSaveDialog(over, o) : dialog.showSaveDialog(o)); if (r.canceled || !r.filePath) return { ok: false };
    try { await fs.promises.writeFile(r.filePath, await pack()); crashed = ''; shell.showItemInFolder(r.filePath); return { ok: true, file: r.filePath }; }
    catch (e) { log.note('app error', 'crash report: ' + errText(e)); const m = { type: 'warning', message: 'The crash report couldn\'t be saved', detail: String(e.message || e), buttons: ['OK'] }; await (over ? dialog.showMessageBox(over, m) : dialog.showMessageBox(m)); return { ok: false }; }
  }
  ipcMain.handle('crash-save', () => save());
  // Production's page asks once it has loaded. A display computer never shows anything: its screens may be on stage
  ipcMain.handle('crash-last', () => { const c = DISPLAY_APP ? '' : crashed; crashed = ''; return c; });
  return { started, save, pack, note: log.note };
};
Object.assign(module.exports, { zip, scrub, logger, dumps, crc32 });
