// Director (StageWall Production) and display computers.
// Display computers (StageWall Display, or Production in display mode) announce themselves on the network
// with a UDP beacon (port 47811) and wait. The Director (StageWall Production) lists every display it hears,
// and adding one tells it (HTTP, port 47812) to connect: it then downloads the show and its media over
// HTTP (port 47810), follows the Director's clock and shows its assigned outputs. The Director beacons
// too, so a display it added finds it again after a restart or an address change.
// Plain LAN traffic, no internet; the Director only answers on the local network.
const http = require('http'), dgram = require('dgram'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process');
const HTTP_PORT = +process.env.STAGEWALL_TEST_HTTP_PORT || 47810, BEACON_PORT = 47811, DISPLAY_PORT = 47812; // the test setting runs two Productions on one computer

const { pipeline } = require('stream'), PAIR = require('./pair.js'), GET = require('./transfer.js');
// what another computer reports goes into Production's windows: numbers become numbers, and text can't hold markup
const NUM = new Set(['width', 'height', 'hz', 'rates', 'bpc', 'scale', 'lw', 'lh', 'fps', 'drop', 'err', 'vol', 'tvol', 'num', 'temp', 'load', 'adelay', 'lvl', 'bo', 'rev', 'files', 'done', 'bytes', 'total', 'speed', 'unused', 'n', 'free', 'size', 'cores', 'ram', 'T', 'vT', 'vD', 'need', 'ok', 'req', 'deleted']);
function plain(v, k, deep = 0) {
  if (typeof v === 'string') { if (NUM.has(k)) return isFinite(parseFloat(v)) ? parseFloat(v) : null; return v.replace(/[<>"`]/g, '').slice(0, 2000); }
  if (deep > 8 || v === undefined || typeof v === 'function') return null;
  if (Array.isArray(v)) return v.slice(0, 2000).map((x) => plain(x, k, deep + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 2000).map(([a, b]) => [plain(a, '', deep), plain(b, a, deep + 1)]));
  return v;
}

module.exports = function setupNet({ app, ipcMain, getWin, BrowserWindow, locked, screenAway, screenBack, project }) {
  // the computer, for the hardware report
  const hw = { cpu: ((os.cpus()[0] || {}).model || '').replace(/\s+/g, ' ').trim(), cores: os.cpus().length, ram: Math.round(os.totalmem() / 1073741824), os: process.getSystemVersion ? process.getSystemVersion() : os.release(), model: '' };
  if (process.platform === 'darwin') execFile('sysctl', ['-n', 'hw.model'], (e, o) => { if (!e) hw.model = String(o).trim(); });
  else if (process.platform === 'win32') execFile('reg', ['query', 'HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS'], { windowsHide: true }, (e, o) => { if (e) return; const g = (k) => ((new RegExp(k + '\\s+REG_SZ\\s+(.+)').exec(String(o)) || [])[1] || '').trim(); hw.model = [g('SystemManufacturer'), g('SystemProductName')].filter(Boolean).join(' '); });
  const cfgFile = path.join(app.getPath('userData'), 'stagewall-net.json');
  let cfg = { mode: 'director', name: '', director: '', id: '' };
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile, 'utf8'))); } catch (e) {}
  if (cfg.nextId) { cfg.id = cfg.nextId; delete cfg.nextId; }
  if (!cfg.id) cfg.id = crypto.randomBytes(6).toString('hex');
  if (!cfg.name) cfg.name = os.hostname().replace(/\.local$/i, '');
  cfg.mode = locked ? 'display' : 'director'; // set by the app itself (older versions could switch Production to display mode)
  const save = () => { try { GET.save(cfgFile, JSON.stringify(cfg, null, 1)); } catch (e) {} };
  save();
  // a computer that was copied from another one, StageWall included, needs an id of its own: two with the same id push each other off.
  // StageWall Display starts again with it at once; Production uses it from its next start
  const hardware = (o) => { const u = (/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(String(o)) || [])[0]; if (!u || /^[0f-]+$/i.test(u)) return;
    const h = PAIR.sha(u.toLowerCase()), was = cfg.hw; if (was === h) return; cfg.hw = h; if (was) cfg.nextId = crypto.randomBytes(6).toString('hex'); save(); if (was && locked) { app.relaunch(); app.exit(0); } };
  if (process.env.STAGEWALL_TEST_HARDWARE) hardware(process.env.STAGEWALL_TEST_HARDWARE);
  else if (process.platform === 'darwin') execFile('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], (e, o) => { if (!e) hardware((/"IOPlatformUUID" = "([^"]+)"/.exec(String(o)) || [])[1]); });
  else if (process.platform === 'win32') execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_ComputerSystemProduct).UUID'], { windowsHide: true, timeout: 30000 }, (e, o) => { if (!e) hardware(o); });
  const send = (ch, data) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, data); };
  const ips = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  const bcasts = () => {
    const out = new Set(['255.255.255.255']);
    for (const i of Object.values(os.networkInterfaces()).flat()) {
      if (!i || i.family !== 'IPv4' || i.internal) continue;
      const a = i.address.split('.').map(Number), m = i.netmask.split('.').map(Number);
      out.add(a.map((v, k) => (v & m[k]) | (~m[k] & 255)).join('.'));
    }
    return [...out];
  };
  const keynote = () => { try { return require('./slides.js').of(app).can().key; } catch (e) { return false; } };
  const info = () => ({ hw, key: keynote(), hn: os.hostname(), apart: !!process.env.STAGEWALL_TEST_APART, pass: !!cfg.passHash, mode: cfg.mode, name: cfg.name, id: cfg.id, director: cfg.director, os: process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : process.platform, ips: ips(), port: HTTP_PORT, version: app.getVersion(), locked: !!locked, appName: app.getName() });

  ipcMain.handle('net-info', () => info());
  ipcMain.handle('net-set', (_e, o) => {
    if (o && typeof o.name === 'string' && o.name.trim()) cfg.name = o.name.trim().slice(0, 60);
    if (o && typeof o.director === 'string') cfg.director = o.director.trim().slice(0, 100);
    save(); return info();
  });

  // local network only: private ranges, or the same subnet as one of this computer's network ports
  // (show networks often use other ranges, e.g. 2.x.x.x for Art-Net)
  const n4 = (ip) => ip.split('.').reduce((a, v) => (a * 256) + (+v), 0);
  const sameSubnet = (ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip) && Object.values(os.networkInterfaces()).flat().some((i) => {
    if (!i || i.family !== 'IPv4' || i.internal) return false; const m = 2 ** 32 - n4(i.netmask);
    return n4(ip) - (n4(ip) % m) === n4(i.address) - (n4(i.address) % m); });
  const isLocal = (ip) => { ip = String(ip || '').replace(/^::ffff:/, ''); return ip === '127.0.0.1' || ip === '::1' || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fe80:|fc|fd)/i.test(ip) || sameSubnet(ip); };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Range', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Max-Age': '7200', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges' };
  // StageWall's own pages have no web address: a page from a website gets nothing
  const website = (req) => /^https?:/i.test(req.headers.origin || '');
  const address = (req, res) => { try { return new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); res.end(); return null; } };
  const json = (res, code, obj) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, cors)); res.end(JSON.stringify(obj)); };
  const udp = () => { const u = dgram.createSocket({ type: 'udp4', reuseAddr: true }); u.on('error', () => {}); return u; };
  const beaconTo = (sock, obj) => { const b = Buffer.from(JSON.stringify(obj)); for (const a of bcasts()) sock.send(b, BEACON_PORT, a, () => {}); };

  // SHA-256 of a file, streamed (media is identified by its content, so nothing is sent twice)
  const hashFile = async (file, read) => { const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(file, { highWaterMark: 1 << 20 })) { h.update(d); if (read) read(d.length); await calm(d.length, 400e6); } return h.digest('hex'); };
  // while a show plays on this same computer (conv-easy), big files are read and copied here at an even, modest speed
  let easy = false, calmT = 0; ipcMain.on('conv-easy', (_e, v) => { easy = !!v; });
  const calm = async (n, rate) => { if (!easy) return; const now = Date.now(); calmT = Math.max(calmT, now) + n / rate * 1000; if (calmT - now > 8) await new Promise((r) => setTimeout(r, Math.min(1000, calmT - now))); };
  const isMe = (ip) => ip === '127.0.0.1' || ip === '::1' || Object.values(os.networkInterfaces()).flat().some((i) => i && i.address === ip);

  /* ---------- Director ---------- */
  if (cfg.mode === 'director') {
    const KEY = PAIR.keys(path.join(app.getPath('userData'), 'pair-key.json'));
    // bandwidth limit for media sent to display computers (all of them together), in Mbit/s; 0 = no limit
    let limitMbit = 0, tokens = 0;
    setInterval(() => { if (limitMbit > 0) tokens = Math.min(tokens + limitMbit * 125000 / 20, limitMbit * 125000 / 4); }, 50);
    const acquire = async (n) => { if (!(limitMbit > 0)) return; while (tokens < Math.min(n, limitMbit * 125000 / 4)) { await new Promise((r) => setTimeout(r, 20)); if (!(limitMbit > 0)) return; } tokens -= n; };
    const pump = async (file, res, start, end) => {
      const rs = fs.createReadStream(file, { highWaterMark: 64 * 1024, start, end });
      res.on('close', () => rs.destroy()); const own = isMe(String(res.socket && res.socket.remoteAddress || '').replace(/^::ffff:/, ''));
      try { for await (const chunk of rs) { await acquire(chunk.length); if (own) await calm(chunk.length, 50e6); if (res.destroyed) break; if (!res.write(chunk)) await new Promise((r) => res.once('drain', r)); } res.end(); }
      catch (e) { try { res.destroy(); } catch (_) {} }
    };
    ipcMain.on('dir-limit', (_e, v) => { limitMbit = Math.max(0, +v || 0); tokens = 0; });
    // path|size|mtime → hash. Kept on disk, so that a project that is opened again isn't read again; a file that changed is.
    const idFile = path.join(app.getPath('userData'), 'media-ids.json'), hashCache = new Map(), reading = new Map(); let idT = null;
    try { for (const [k, h] of JSON.parse(fs.readFileSync(idFile, 'utf8'))) if (typeof k === 'string' && /^[0-9a-f]{64}$/.test(h)) hashCache.set(k, h); } catch (e) {}
    const idKey = (file) => { const st = fs.statSync(file); return file + '|' + st.size + '|' + st.mtimeMs; };
    const idSave = () => { clearTimeout(idT); idT = null; try { fs.writeFileSync(idFile + '.part', JSON.stringify([...hashCache].filter(([k]) => !k.startsWith(tmpDir)).slice(-20000))); fs.renameSync(idFile + '.part', idFile); } catch (e) {} };
    app.on('before-quit', () => { if (idT) idSave(); });
    const hashOf = (file, read) => { const k = idKey(file); if (hashCache.has(k)) return Promise.resolve(hashCache.get(k)); if (reading.has(k)) return reading.get(k);
      const p = hashFile(file, read).then((h) => { if (idKey(file) === k) { hashCache.set(k, h); if (!idT) idT = setTimeout(idSave, 500); } return h; }).finally(() => reading.delete(k)); reading.set(k, p); return p; };
    // video optimizing was removed: delete copies an older version left behind
    try { fs.rmSync(path.join(app.getPath('userData'), 'optimized'), { recursive: true, force: true }); } catch (e) {}
    let publishing = Promise.resolve(); // one publish at a time, in order
    const clients = new Map();          // player id → {res, info, status, ip, seen}
    let show = { rev: 0, manifest: null, files: [] }, lastState = null, lastClock = null, assigns = {}, spares = {}, assignsKnown = false;
    const tmpDir = path.join(app.getPath('temp'), 'stagewall-director');
    try { fs.mkdirSync(tmpDir, { recursive: true }); } catch (e) {}
    const playersOut = () => send('dir-players', [...clients.values()].map((c) => ({ id: c.id, ip: c.ip, online: !!c.res, info: c.info, status: c.status, seen: c.seen })));
    const sse = (c, msg) => { if (c.res) try { c.res.write('data: ' + JSON.stringify(msg) + '\n\n'); } catch (e) {} };
    const all = (msg) => { for (const c of clients.values()) sse(c, msg); };
    const local = isLocal;
    // who gets the show: display computers that this Production added (by address, kept over a restart) and this computer itself.
    // shortcut: an address can be faked on a network without protection; give display computers keys of their own when that matters
    const added = (ip) => !process.env.STAGEWALL_TEST_APART && isMe(ip) || Object.values(cfg.known || {}).includes(ip);
    const OPEN = ['/time', '/hello', '/nonce', '/update/manifest', '/update/file', '/project', '/project/file'];
    // a backup Production gets the project once somebody here allowed it, by its key; after a No nobody is asked again until the next start
    const nonce = PAIR.nonces(), prjPass = crypto.randomBytes(24).toString('hex'); let mayAsk = true;
    ipcMain.on('dir-backup-answer', (_e, pub, yes) => { if (!yes) mayAsk = false; else { cfg.backups = [...(cfg.backups || []).filter((x) => x !== pub), String(pub)].slice(-20); save(); } });

    const server = http.createServer((req, res) => {
      const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!local(ip) || website(req)) { res.writeHead(403); res.end(); return; }      // local network only
      const u = address(req, res); if (!u) return;
      if (!OPEN.includes(u.pathname) && !added(ip)) return json(res, 403, { error: 'This display computer isn\'t added to this Production' });
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      if (u.pathname === '/time') return json(res, 200, { now: Date.now() });
      // a display computer asks whether this is really the Production it was added to; signed only for an address of this computer
      if (u.pathname === '/who') { const n = String(u.searchParams.get('n')), h = String(u.searchParams.get('h')), here = String(req.socket.localAddress || '').replace(/^::ffff:/, ''); return /^[0-9a-f]{32}$/.test(n) && h === here ? json(res, 200, { id: cfg.id, name: cfg.name, pub: KEY.pub, sig: PAIR.sign(KEY, 'who', h, n, cfg.id) }) : json(res, 400, { error: 'bad request' }); }
      if (u.pathname === '/hello') return json(res, 200, { app: app.getName(), role: 'director', name: cfg.name, rev: show.rev });
      // Update StageWall Display: this app's code (the same for both apps, apart from the package file)
      if (u.pathname === '/update/manifest') return json(res, 200, u.searchParams.get('v') ? updManifest() : Object.assign({}, updManifest(), { build: require('./build.js').of(__dirname, require('./build.js').OLD).build }));
      if (u.pathname === '/update/file') {
        const f = updManifest().files.find((x) => x.p === u.searchParams.get('p'));
        if (!f) { res.writeHead(404, cors); res.end(); return; }
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/octet-stream', 'Content-Length': f.size }, cors));
        pipeline(fs.createReadStream(path.join(__dirname, f.p)), res, () => {}); return;
      }
      if (u.pathname === '/events') {
        const id = String(u.searchParams.get('id') || '').slice(0, 40);
        if (!/^[\w-]{4,40}$/.test(id)) { res.writeHead(400); res.end(); return; }
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }, cors));
        res.write('retry: 2000\n\ndata: {"t":"k"}\n\n');
        const old = clients.get(id); if (old && old.res && old.res !== res) try { old.res.end(); } catch (e) {}
        const c = Object.assign(old || { id, status: {} }, { res, ip, seen: Date.now(), info: { name: plain(String(u.searchParams.get('name') || 'Display computer')).slice(0, 60), os: plain(String(u.searchParams.get('os') || '')).slice(0, 20) } });
        clients.set(id, c);
        sse(c, { t: 'hello', name: cfg.name, id: cfg.id });
        if (show.rev) sse(c, { t: 'show', rev: show.rev, mh: (show.manifest && show.manifest.mh) || '' });
        if (lastState) sse(c, lastState);
        // a display keeps its outputs until this Production has said what goes where
        if (assignsKnown) sse(c, { t: 'assign', map: assigns[id] || {}, spare: spares[id] || [] });
        if (lastClock && Date.now() - lastClock.at < 1000) sse(c, lastClock); // (an old one would take the show to where it was before the connection was lost)
        // "still there", every 2 seconds. A pulled cable closes nothing: a display that hasn't sent its status for 10 seconds (it does every 2) is gone
        const ka = setInterval(() => { if (c.res === res && Date.now() - c.seen > 10000) return res.destroy(); try { res.write('data: {"t":"k"}\n\n'); } catch (e) {} }, 2000);
        req.on('close', () => { clearInterval(ka); if (c.res === res) { c.res = null; c.seen = Date.now(); playersOut(); } });
        playersOut(); return;
      }
      if (u.pathname === '/status' && req.method === 'POST') {
        let b = ''; req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); });
        req.on('end', () => { try { const s = plain(JSON.parse(b)); const c = clients.get(String(s.id)); if (c) { c.status = s; c.seen = Date.now(); if (s.name) c.info.name = String(s.name).slice(0, 60); playersOut(); } } catch (e) {} json(res, 200, {}); });
        return;
      }
      // messages between computers of this show, passed on by Production: setting up the live picture of a presentation
      if (u.pathname === '/rtc' && req.method === 'POST') {
        let b = ''; req.on('data', (d) => { b += d; if (b.length > 5e5) req.destroy(); });
        req.on('end', () => { let ok = false; try { const m = JSON.parse(b), from = clients.get(String(m.from)); if (from && from.ip === ip) { ok = true; if (m.to === 'prod') send('dir-rtc', { from: from.id, d: m.d }); else { const c = clients.get(String(m.to)); if (c) sse(c, { t: 'rtc', from: from.id, d: m.d }); } } } catch (e) {} json(res, ok ? 200 : 403, { ok }); });
        return;
      }
      if (u.pathname === '/nonce') return json(res, 200, { n: nonce.give() });
      // a backup Production keeps a copy of this one's project
      if (u.pathname === '/project' || u.pathname === '/project/file') {
        if (u.pathname === '/project') {
          const pub = String(req.headers['x-stagewall-key'] || ''), n = String(req.headers['x-stagewall-nonce'] || '');
          if (!nonce.take(n) || !PAIR.verify(pub, req.headers['x-stagewall-sign'], 'project', req.socket.localAddress, n, '')) return json(res, 403, { error: 'The request isn\'t signed' });
          if (!(cfg.backups || []).includes(pub)) { if (mayAsk) send('dir-backup-ask', { pub, ip, name: ([...others.values()].find((o) => o.host === ip) || {}).name || 'A StageWall Production' }); return json(res, 403, { error: 'not allowed yet' }); }
          projectNow(u.searchParams.get('have')).then((p) => json(res, 200, Object.assign(p, { t: prjPass }))).catch((e) => json(res, 500, { error: String(e.message || e) })); return; }
        const f = u.searchParams.get('t') === prjPass && given.get(String(u.searchParams.get('h'))); if (!f) return json(res, 404, { error: 'gone' });
        fs.stat(f, (err, st) => { if (err) return json(res, 404, { error: 'gone' }); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' }); pump(f, res); });
        return;
      }
      if (u.pathname === '/manifest') return show.manifest ? json(res, 200, show.manifest) : json(res, 404, { error: 'no show yet' });
      // StageWall Display on this same computer uses Production's own file instead of a copy
      const wm = u.pathname.match(/^\/where\/([0-9a-f]{64})$/);
      if (wm) { const f = isMe(ip) && show.files.find((x) => x && x.h === wm[1]); if (!f || !f.file || f.file.startsWith(tmpDir)) return json(res, 404, {}); fs.stat(f.file, (err, st) => (err ? json(res, 404, {}) : json(res, 200, { file: f.file, size: st.size, mtime: st.mtimeMs, host: os.hostname() }))); return; }
      const hm = u.pathname.match(/^\/blob\/([0-9a-f]{64})$/);
      if (hm) {
        const f = show.files.find((x) => x && x.h === hm[1]);
        if (!f || !f.file) { res.writeHead(404, cors); res.end(); return; }
        fs.stat(f.file, (err, st) => {
          if (err) { res.writeHead(404, cors); res.end(); return; }
          res.writeHead(200, Object.assign({ 'Content-Type': f.type || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' }, cors));
          pump(f.file, res);
        });
        return;
      }
      const m = u.pathname.match(/^\/media\/(\d+)\/(\d+)$/);
      if (m) {
        const f = +m[1] === show.rev && show.files[+m[2]];
        if (!f || !f.file) { res.writeHead(404, cors); res.end(); return; }
        fs.stat(f.file, (err, st) => {
          if (err) { res.writeHead(404, cors); res.end(); return; }
          res.writeHead(200, Object.assign({ 'Content-Type': f.type || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' }, cors));
          pump(f.file, res);
        });
        return;
      }
      res.writeHead(404, cors); res.end();
    });
    server.on('error', (e) => send('dir-error', e.code === 'EADDRINUSE' ? 'Port ' + HTTP_PORT + ' is already in use, so display computers can\'t connect. Is another StageWall Director running?' : String(e.message)));
    server.listen(HTTP_PORT, '0.0.0.0');

    // listen for display computers announcing themselves, and announce the Director once a second
    const found = new Map(); // display id → {id, name, os, host, port, dir, dirName, seen}
    const foundOut = () => send('dir-found', [...found.values()]);
    const others = new Map();
    /* Backup Production: this one's open project for another Production, and a copy of another one's project here */
    const given = new Map(); // fingerprint → file, for what was listed last
    const inDir = (dir, rel) => { rel = String(rel || ''); if (!rel || rel.length > 500 || /[\\\0:*?"<>|]/.test(rel) || rel.split('/').some((x) => !x || x === '.' || x === '..')) return null; const p = path.join(dir, ...rel.split('/')), r = path.relative(dir, p); return r && !r.startsWith('..') && !path.isAbsolute(r) ? p : null; };
    async function projectNow(have) {
      const file = project && project() && project().file(); if (!file || !fs.existsSync(file)) return { none: true };
      const dir = path.dirname(file), st = fs.statSync(file), rev = [cfg.id, path.basename(file), st.size, Math.round(st.mtimeMs)].join('|');
      if (have && have === rev) return { same: true, rev, name: path.basename(file, '.json') };
      const text = fs.readFileSync(file, 'utf8'), show = JSON.parse(text), rels = new Set(((show.project && show.project.files) || []).map((f) => f.path));
      // presentations come whole: the file and its pages
      const walk = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; if (e.isDirectory()) walk(path.join(d, e.name), r + '/' + e.name); else if (!/\.part$/.test(e.name)) rels.add(r + '/' + e.name); } };
      for (const s of ['pdf', 'ppt', 'keynote']) if (fs.existsSync(path.join(dir, s))) walk(path.join(dir, s), s);
      const files = []; for (const rel of rels) { const p = inDir(dir, rel); if (!p || !fs.existsSync(p)) continue; const h = await hashOf(p); given.set(h, p); files.push({ path: rel, size: fs.statSync(p).size, h }); }
      return { rev, name: path.basename(file, '.json'), show: text, files };
    }
    const ask = (o, p, headers) => new Promise((resolve, reject) => { const r = http.get({ host: o.host, port: o.port, path: p, headers, timeout: 60000 }, (res) => { let b = ''; res.setEncoding('utf8'); res.on('data', (d) => { b += d; if (b.length > 2e8) r.destroy(new Error('too much')); }); res.on('end', () => { try { const j = JSON.parse(b); res.statusCode === 200 ? resolve(j) : reject(Object.assign(new Error(j.error), { code: res.statusCode })); } catch (e) { reject(Object.assign(e, { code: res.statusCode })); } }); res.on('error', reject); }); r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', reject); });
    // signed (a main Production from before this version doesn't know that, and is asked the old way)
    const askProject = async (o, have) => { const n = await ask(o, '/nonce').then((j) => String(j.n), (e) => { if (e.code === 404) return ''; throw e; });
      return ask(o, '/project?have=' + encodeURIComponent(have), n ? { 'X-StageWall-Key': KEY.pub, 'X-StageWall-Nonce': n, 'X-StageWall-Sign': PAIR.sign(KEY, 'project', o.host, n, '') } : {}); };
    const bring = (o, f, to, read, pass) => { fs.mkdirSync(path.dirname(to), { recursive: true }); return GET.get(`http://${o.host}:${o.port}/project/file?h=${f.h}&t=${pass}`, to, { hash: f.h, read }); };
    // which Production this one stands by for, its display computers, and whether this one is in charge: on disk at once
    const bkFile = path.join(app.getPath('userData'), 'backup.json');
    ipcMain.handle('dir-backup-get', () => { try { return JSON.parse(fs.readFileSync(bkFile, 'utf8')); } catch (e) { return null; } });
    ipcMain.on('dir-backup-set', (_e, s) => { try { GET.save(bkFile, JSON.stringify(s)); } catch (e) {} });
    const MARK = '.stagewall-backup.json';
    // the folder of the copy: "Name (backup)" in Documents/StageWall. A folder that isn't such a copy is never written to
    function mirrorDir(id, name) { const root = project().root(); for (let k = 1; k < 100; k++) { const d = path.join(root, `${name} (backup${k > 1 ? ' ' + k : ''})`); if (!fs.existsSync(d)) return d; try { if (JSON.parse(fs.readFileSync(path.join(d, MARK), 'utf8')).of === id) return d; } catch (e) {} } throw new Error('there are too many backup folders'); }
    ipcMain.handle('dir-mirror', async (_e, p) => {
      const o = others.get(String(p && p.id)); if (!o || !project || !project()) return { error: 'The main Production isn\'t on the network' };
      try {
        const m = await askProject(o, String(p.have || '')); if (m.same) return m; if (m.none) return { error: 'No project is open on the main Production. Create or save one there.' };
        const name = String(m.name || ''); if (!name || !inDir('/', name + '.json') || name.length > 100) return { error: 'The show there has a name that can\'t be used here' };
        const dir = mirrorDir(o.id, name), file = path.join(dir, name + '.json'), files = m.files || [], need = [];
        const mark = path.join(dir, MARK), sum = (t) => crypto.createHash('sha256').update(t).digest('hex'); let had = ''; try { had = JSON.parse(fs.readFileSync(mark, 'utf8')).show || ''; } catch (e) {}
        fs.mkdirSync(dir, { recursive: true }); if (!had) fs.writeFileSync(mark, JSON.stringify({ of: o.id, name: o.name }));
        for (const f of files) { const to = inDir(dir, f.path); if (!to || !/^[0-9a-f]{64}$/.test(f.h)) throw new Error('the show has a bad file name'); if (fs.existsSync(to) && fs.statSync(to).size === f.size && await hashOf(to) === f.h) continue; need.push([f, to]); }
        const total = need.reduce((a, [f]) => a + f.size, 0); let got = 0, at = 0;
        try { const s = fs.statfsSync(dir), free = s.bavail * s.bsize; if (free < total + 5e8) return { error: `Not enough space on this computer: the show needs ${(total / 1e9).toFixed(1)} GB more` }; } catch (e) {}
        const say = (n) => { got += n; if (total && Date.now() - at > 300) { at = Date.now(); send('dir-mirror', { name, p: Math.min(1, got / total) }); } }; if (need.length) send('dir-mirror', { name, p: 0 });
        for (const [f, to] of need) await bring(o, f, to, say, m.t);
        // changed here since the last copy (while this Production was in charge): that show goes into the history first
        if (had && fs.existsSync(file) && sum(fs.readFileSync(file)) !== had) project().keep(file, 'changed on this backup');
        GET.save(file, m.show); fs.writeFileSync(mark, JSON.stringify({ of: o.id, name: o.name, show: sum(m.show) })); // last: the show is never there without its media
        return { file, name, rev: m.rev, json: m.show, copied: need.length };
      } catch (e) { return { error: e.code === 404 ? 'The main Production runs an older version that can\'t send its show. Update it, or copy the project folder by hand' : e.code === 403 ? 'Press Allow on the main Production, so that it sends its show here' : 'The show couldn\'t be copied: ' + (e.message || e) }; }
    });
    ipcMain.handle('dir-others', () => [...others.values()].filter((o) => Date.now() - o.seen < 6000));
    const beacon = udp();
    beacon.on('message', (buf, rinfo) => {
      try { const m = plain(JSON.parse(buf.toString())); if (m.sw !== 'stagewall' || !/^[\w-]{4,40}$/.test(String(m.id))) return;
        if (!isLocal(rinfo.address)) return;
        // other Productions on the network (a backup Production watches its main one)
        if (m.role === 'director') { if (m.id !== cfg.id) others.set(m.id, { id: m.id, name: String(m.name || 'StageWall Production').slice(0, 60), host: rinfo.address, port: +m.port || HTTP_PORT, seen: Date.now() }); return; }
        if (m.role !== 'display') return;
        const o = found.get(m.id), n = { id: m.id, name: String(m.name || 'Display computer').slice(0, 60), os: String(m.os || '').slice(0, 20), host: rinfo.address, port: +m.port || DISPLAY_PORT, dir: m.dir || '', dirName: String(m.dirName || '').slice(0, 60), app: String(m.app || '').slice(0, 40),
          here: m.hn === os.hostname() || rinfo.address === '127.0.0.1' || Object.values(os.networkInterfaces()).flat().some((i) => i && i.address === rinfo.address), seen: Date.now() };
        found.set(m.id, n);
        if (!o || o.name !== n.name || o.dir !== n.dir || o.host !== n.host) foundOut();
      } catch (e) {}
    });
    beacon.bind(BEACON_PORT, () => { try { beacon.setBroadcast(true); } catch (e) {} });
    setInterval(() => beaconTo(beacon, { sw: 'stagewall', role: 'director', name: cfg.name, id: cfg.id, port: HTTP_PORT }), 1000);
    setInterval(() => { let ch = false; for (const [k, d] of found) if (Date.now() - d.seen > 5000) { found.delete(k); ch = true; } if (ch) foundOut(); }, 1500);
    ipcMain.handle('dir-found', () => { foundOut(); return [...found.values()]; });
    // add a display: tell it to connect to this Director; remove: tell it to let go
    const post = (d, p, body, head) => new Promise((resolve) => {
      const r = http.request({ host: d.host, port: d.port || DISPLAY_PORT, path: p, method: body == null ? 'GET' : 'POST', timeout: 3000, headers: Object.assign(body == null ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, head) }, (res) => {
        const c = []; res.on('data', (x) => c.push(x)); res.on('error', () => {}); res.on('end', () => { let j = {}; try { j = JSON.parse(Buffer.concat(c).toString('utf8')); } catch (e) {} resolve({ code: res.statusCode, j }); }); });
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', (e) => resolve({ code: 0, error: e.message === 'timeout' ? 'No answer from the display computer' : 'Can\'t reach the display computer (' + (e.code || e.message) + ')' }));
      r.end(body == null ? undefined : body);
    });
    // every request is signed (pair.js). A StageWall Display from before 1.4.1 doesn't know that, and is asked the old way: that is how it gets updated
    async function tell(d, what, pass, more) {
      const n = await post(d, '/nonce'); if (!n.code) return { ok: false, error: n.error };
      const old = n.code === 404, nonce = String(n.j.n || ''), body = JSON.stringify(Object.assign({ id: cfg.id, name: cfg.name, port: HTTP_PORT }, more, old ? { pass: pass || undefined } : { pub: KEY.pub, nonce, proof: pass ? PAIR.passProof(nonce, PAIR.passHash(n.j.salt, pass)) : undefined }));
      const a = await post(d, '/' + what, body, old ? {} : { 'X-StageWall-Sign': PAIR.sign(KEY, what, d.host, nonce, body) });
      if (a.code === 200) return Object.assign({}, a.j, { ok: true });
      return a.j && a.j.need === 'password' ? { ok: false, needPass: true, wrong: !!pass, error: pass ? 'Wrong show network password' : 'This display computer has a show network password' } : { ok: false, code: a.code, error: a.error || (a.j && a.j.error) || 'It answered ' + a.code };
    }
    const where = (id) => found.get(id) || (clients.get(id) && clients.get(id).ip ? { host: clients.get(id).ip, port: DISPLAY_PORT } : null), AWAY = { ok: false, error: 'That display computer isn\'t on the network right now' };
    // remote control and Keynote: a pass for this display computer, until it restarts or gets another Production (an old one takes the id)
    async function session(id) { const d = where(id); if (!d) return null; const r = await tell(d, 'session'); return r.ok ? r.t : r.code === 404 ? cfg.id : null; }
    ipcMain.handle('dir-session', (_e, id) => session(id));
    // a backup Production gives a display computer's password ahead, so that it can take over at once
    ipcMain.handle('dir-trust', async (_e, id, pass) => { const d = where(id); if (!d) return AWAY; const r = await tell(d, 'trust', pass); return r.code === 404 ? { ok: true } : r; });;
    // the code a display gets when it's updated: every file of this app except its package file and helpers
    let updCache = null;
    function updManifest() {
      if (updCache) return updCache;
      const files = [], skip = new Set(['demo', 'package.json', 'package.display.json', 'bin', 'native', 'node_modules', 'entitlements.plist', 'update.json', '.DS_Store']);
      const walk = (rel) => { for (const n of fs.readdirSync(path.join(__dirname, rel))) { if (!rel && skip.has(n) || n === '.DS_Store') continue;
        const r = rel ? rel + '/' + n : n, full = path.join(__dirname, r), st = fs.statSync(full);
        if (st.isDirectory()) walk(r); else files.push({ p: r, size: st.size, h: crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') }); } };
      walk('');
      const B = require('./build.js').of(__dirname);
      updCache = { build: B.build, date: B.date, version: require('./package.json').version, files };
      return updCache;
    }
    ipcMain.handle('dir-update', (_e, id) => {
      const d = found.get(id) || (clients.get(id) && clients.get(id).ip ? { host: clients.get(id).ip, port: DISPLAY_PORT } : null);
      return d ? tell(d, 'update', null, { man: PAIR.sha(JSON.stringify(updManifest())) }) : { ok: false, error: 'That display computer isn\'t on the network right now' };
    });
    // relaunch the display app, or restart / shut down the display computer (only the Director that added it may)
    ipcMain.handle('dir-power', (_e, id, action) => {
      if (!['relaunch', 'restart', 'shutdown'].includes(action)) return { ok: false, error: 'bad request' };
      const d = found.get(id) || (clients.get(id) && clients.get(id).ip ? { host: clients.get(id).ip, port: DISPLAY_PORT } : null);
      return d ? tell(d, 'power/' + action) : { ok: false, error: 'That display computer isn\'t on the network right now' };
    });
    // a Keynote file goes to a display computer that has Keynote, and comes back as a PDF
    ipcMain.handle('dir-keynote', async (_e, id, p) => {
      const d = found.get(id) || (clients.get(id) && clients.get(id).ip ? { host: clients.get(id).ip, port: DISPLAY_PORT } : null);
      if (!d) return { ok: false, error: 'That display computer isn\'t on the network right now' };
      const onDisk = !p.data, size = onDisk ? fs.statSync(p.path).size : p.data.length;
      if (onDisk && fs.statSync(p.path).isDirectory()) return { ok: false, error: 'This Keynote file is a folder. Save it as a single file in Keynote (File ▸ Advanced ▸ Change File Type)' };
      const pass = await session(id); if (!pass) return { ok: false, error: 'That display computer doesn\'t accept it' };
      return new Promise((resolve) => {
        const rq = http.request({ host: d.host, port: d.port, method: 'POST', path: `/slides?dir=${encodeURIComponent(pass)}&name=${encodeURIComponent(String(p.name || 'slides.key'))}`, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': size }, timeout: 420000 }, (res) => {
          const b = []; res.on('data', (x) => b.push(x)); res.on('error', (e) => resolve({ ok: false, error: e.message }));
          res.on('end', () => { const B = Buffer.concat(b); if (res.statusCode === 200) return resolve({ ok: true, pdf: B }); let m = {}; try { m = JSON.parse(B.toString('utf8')); } catch (e) {} resolve({ ok: false, error: m.error || (res.statusCode === 404 ? 'its StageWall Display is an older build: update it' : 'it answered ' + res.statusCode) }); });
        });
        rq.on('timeout', () => rq.destroy(new Error('it took too long'))); rq.on('error', (e) => resolve({ ok: false, error: e.message }));
        if (onDisk) fs.createReadStream(p.path).on('error', (e) => rq.destroy(e)).pipe(rq); else rq.end(Buffer.from(p.data));
      });
    });
    // it may come for the show from the moment it is asked: it connects before its answer is here
    ipcMain.handle('dir-adopt', async (_e, id, pass) => {
      const d = found.get(id); if (!d) return AWAY;
      const was = (cfg.known || {})[id], set = (ip) => { cfg.known = Object.assign({}, cfg.known, { [id]: ip }); }; set(d.host);
      const r = await tell(d, 'connect', pass); if (!r.ok) set(was); if (cfg.known[id] !== was) save(); return r;
    });
    ipcMain.handle('dir-release', async (_e, id) => {
      const d = found.get(id), c = clients.get(id); let r = { ok: true };
      if (d) r = await tell(d, 'release'); else if (c && c.ip) r = await tell({ host: c.ip, port: DISPLAY_PORT }, 'release');
      if (c) { try { c.res && c.res.end(); } catch (e) {} clients.delete(id); playersOut(); }
      if (cfg.known) { delete cfg.known[id]; save(); }
      return r;
    });

    // the page publishes the show (state + media), live state, the clock and assignments
    ipcMain.handle('dir-show', (_e, p) => (publishing = publishing.then(() => publishShow(p)).catch(() => show.rev)));
    // which media files have their fingerprint already (or can't be read at all), and reading one (Preparing)
    ipcMain.handle('dir-ids', (_e, l) => (l || []).map((f) => { try { return hashCache.has(idKey(f)); } catch (e) { return true; } }));
    ipcMain.handle('dir-id', async (_e, f) => { let n = 0, told = 0; try { return !!await hashOf(f, (b) => { n += b; const now = Date.now(); if (now - told > 200) { told = now; send('dir-prep', { path: f, read: n }); } }); } catch (e) { return false; } });
    // the project copied a file while it was being read: the copy has the same fingerprint
    ipcMain.handle('dir-id-same', (_e, a, b) => { try { const h = hashCache.get(idKey(a)); if (!h || fs.statSync(a).size !== fs.statSync(b).size) return false; hashCache.set(idKey(b), h); if (!idT) idT = setTimeout(idSave, 500); return true; } catch (e) { return false; } });
    async function publishShow(p) {
      const rev = show.rev + 1, files = [];
      for (const f of p.files || []) {
        let file = f.path && fs.existsSync(f.path) ? f.path : null;
        if (!file && f.buf) { file = path.join(tmpDir, rev + '_' + f.i); fs.writeFileSync(file, Buffer.from(f.buf)); }
        let h = null, type = f.type, size = f.size;
        // a file that hasn't been read yet goes without its fingerprint: displays wait for it, and get it with the next revision
        if (file) { try { h = f.path ? hashCache.get(idKey(file)) || null : await hashOf(file); } catch (e) {} }
        files[f.i] = { file, type, name: f.name, size, h };
      }
      // remove media copies of older revisions
      try { for (const n of fs.readdirSync(tmpDir)) if (!n.startsWith(rev + '_')) fs.unlinkSync(path.join(tmpDir, n)); } catch (e) {}
      const manifest = Object.assign({}, p.manifest, { rev });
      if (manifest.man && Array.isArray(manifest.man.files)) manifest.man.files = manifest.man.files.map((x) => { const f = files[x.i] || {}; return Object.assign({}, x, { h: f.h, type: f.type || x.type, size: f.size || x.size}); });
      // the media fingerprint: a display that already has exactly this media keeps playing instead of
      // reloading (e.g. after Production restarts and publishes the same show again)
      if (manifest.man) { const m = manifest.man; manifest.mh = crypto.createHash('sha256').update(JSON.stringify([(m.files || []).map((f) => [f.h || null, f.type || '', f.optimized || false]), m.show || {}, m.screens || {}, m.audio || {}])).digest('hex').slice(0, 32); }
      show = { rev, files, manifest };
      all({ t: 'show', rev, mh: manifest.mh || '' }); return rev;
    }
    // the project's own copy takes the place of the file it was made from, once it is known to be the same (read once, then remembered)
    ipcMain.on('dir-paths', async (_e, l) => { for (const x of l || []) { const f = show.files[x.i]; if (!f || !x.path || f.file === x.path || !f.h) continue; try { if (fs.statSync(x.path).size !== fs.statSync(f.file).size || await hashOf(x.path) !== f.h) continue; } catch (e) { continue; }
      const was = f.file; f.file = x.path; if (was.startsWith(tmpDir)) fs.rm(was, { force: true }, () => {}); } });
    ipcMain.on('dir-send', (_e, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'state') lastState = msg;
      if (msg.t === 'clock') lastClock = msg;
      if (msg.t === 'assign') { assigns = msg.all || {}; spares = msg.spares || {}; assignsKnown = true; for (const c of clients.values()) sse(c, { t: 'assign', map: assigns[c.id] || {}, spare: spares[c.id] || [] }); return; }
      if (msg.to) { const c = clients.get(msg.to); if (c) sse(c, msg); return; }
      all(msg);
    });
    ipcMain.handle('dir-players', () => { playersOut(); return true; });
    ipcMain.on('dir-forget', (_e, id) => { const c = clients.get(id); if (c && !c.res) { clients.delete(id); playersOut(); } });
    setInterval(playersOut, 3000);
  }

  /* ---------- display computer ---------- */
  if (cfg.mode === 'display') {
    const found = new Map(); // director id → {name, host, port, seen}
    // what this display plays now, told to the others with every announcement: one that restarted without Production follows them.
    // Signed with something only displays that have this very show know
    let play = null; ipcMain.on('disp-play', (_e, p) => { play = p && typeof p.key === 'string' ? p : null; });
    const playSig = (s) => crypto.createHmac('sha256', play.key).update(s).digest('hex').slice(0, 32);
    const playNow = () => { if (!play || !play.on || Date.now() - play.at > 5000) return {}; const { key, on, at, ...p } = play; if (p.playing) p.T += (Date.now() - at) / 1000; const s = Buffer.from(JSON.stringify(p)).toString('base64'); return { play: s, playSig: playSig(s) }; };
    let mine = { id: '', name: '' }; // the Director this display is connected to (set by the page)
    // the Production that may command it: { id, name, pub }, and others that gave the show network password (a backup). Kept in the settings file
    const nonce = PAIR.nonces(); let sess = null; const owner = () => cfg.owner || null;
    const own = (o) => { if (!o || !cfg.owner || cfg.owner.pub !== o.pub) sess = null; if (o) cfg.owner = { id: o.id, name: o.name, pub: o.pub }; else delete cfg.owner; save(); };
    // is a Production at this address really the one it was added to? Asked before every connection
    const who = async (base) => { const u = new URL(base), n = nonce.give(); nonce.take(n);
      const j = await new Promise((resolve) => { const r = http.get(`${base}/who?n=${n}&h=${encodeURIComponent(u.hostname)}`, { timeout: 3000 }, (res) => { let b = ''; res.on('data', (d) => { b += d; if (b.length > 1e4) r.destroy(); }); res.on('error', () => resolve(null)); res.on('end', () => { try { resolve(res.statusCode === 200 ? JSON.parse(b) : null); } catch (e) { resolve(null); } }); }); r.on('timeout', () => r.destroy()); r.on('error', () => resolve(null)); });
      return j && /^[\w-]{4,40}$/.test(String(j.id)) && PAIR.verify(j.pub, j.sig, 'who', u.hostname, n, String(j.id)) ? { id: String(j.id), name: plain(String(j.name || '')).slice(0, 60), pub: String(j.pub) } : null; };
    ipcMain.handle('disp-check', async (_e, base) => { try { const w = owner() && await who(base); return !!w && w.pub === owner().pub; } catch (e) { return false; } });
    const sock = udp();
    sock.on('error', (e) => send('disp-error', 'Can\'t use UDP port ' + BEACON_PORT + ' to talk to the Director: ' + e.message));
    sock.on('message', (buf, rinfo) => {
      try { const m = plain(JSON.parse(buf.toString())); if (m.sw !== 'stagewall' || !isLocal(rinfo.address)) return;
        if (m.role === 'display' && m.id !== cfg.id && play && typeof m.play === 'string' && m.playSig === playSig(m.play)) return send('disp-peer', Object.assign(plain(JSON.parse(Buffer.from(m.play, 'base64'))), { id: String(m.id), rx: Date.now() }));
        if (m.role !== 'director') return;
        const was = found.get(m.id); found.set(m.id, { id: m.id, name: String(m.name || 'Director').slice(0, 60), host: rinfo.address, port: +m.port || HTTP_PORT, seen: Date.now() });
        if (!was || was.host !== rinfo.address) send('disp-directors', [...found.values()]);
      } catch (e) {}
    });
    sock.bind(BEACON_PORT, () => { try { sock.setBroadcast(true); } catch (e) {} });
    // announce this display once a second, so every StageWall Production on the network lists it
    setInterval(() => beaconTo(sock, { sw: 'stagewall', role: 'display', id: cfg.id, name: cfg.name, os: info().os, port: DISPLAY_PORT, dir: mine.id, dirName: mine.name, app: app.getName(), hn: os.hostname(), ...playNow() }), 1000);
    setInterval(() => { let ch = false; for (const [k, d] of found) if (Date.now() - d.seen > 6000) { found.delete(k); ch = true; } if (ch) send('disp-directors', [...found.values()]); }, 2000);
    ipcMain.handle('disp-directors', () => [...found.values()]);
    // show network password: a Director must give it once to add this display computer ('' takes it away)
    ipcMain.handle('disp-set-pass', (_e, p) => { p = String(p || ''); if (p) { cfg.passSalt = crypto.randomBytes(8).toString('hex'); cfg.passHash = PAIR.passHash(cfg.passSalt, p); } else { delete cfg.passSalt; delete cfg.passHash; } delete cfg.trusted; save(); return { ok: true, on: !!p }; });
    ipcMain.handle('disp-has-pass', () => !!cfg.passHash);
    ipcMain.on('disp-state', (_e, st) => { mine = { id: String(st && st.id || ''), name: String(st && st.name || '') }; });

    // the show it plays, so that it plays on by itself when it restarts while Production is away
    const lastFile = path.join(app.getPath('userData'), 'last-show.json');
    ipcMain.handle('disp-last-get', () => { try { return JSON.parse(fs.readFileSync(lastFile, 'utf8')); } catch (e) { return null; } });
    ipcMain.on('disp-last-set', (_e, s) => { try { if (s) GET.save(lastFile, JSON.stringify(s)); else fs.rmSync(lastFile, { force: true }); } catch (e) {} });

    // media cache on disk, by content hash: a file downloads once and stays across restarts
    const cacheDir = path.join(app.getPath('userData'), 'media-cache');
    try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (e) {}
    // <hash> is the file itself: a download, or a second name of Production's own file when both run on this computer and
    // it's on the same drive (no space used, and it stays when Production's name for it goes). <hash>.ref is a note of where
    // Production's file is, for another drive; it counts as long as that file hasn't changed.
    const refs = new Map();
    const refOf = (h) => { let r = refs.get(h); if (r === undefined) { try { r = JSON.parse(fs.readFileSync(path.join(cacheDir, h + '.ref'), 'utf8')); } catch (e) { r = null; } refs.set(h, r); } if (!r) return null;
      try { const st = fs.statSync(r.file); if (st.size === r.size && Math.abs(st.mtimeMs - r.mtime) < 2) return r.file; } catch (e) {} return null; };
    const cached = (h) => { if (!/^[0-9a-f]{64}$/.test(h)) return null; const f = path.join(cacheDir, h); return fs.existsSync(f) ? f : refOf(h); };
    let mineNow = null; setInterval(async () => { const m = mineNow; if (m) for (const f of m.list) { let n = 0; try { n = fs.statSync(path.join(cacheDir, f.h)).nlink; } catch (e) { continue; } if (n < 2) await share(m.base, f.h); } }, 20000);
    const share = (base, h) => new Promise((done) => {
      const r = http.get(base + '/where/' + h, { timeout: 4000 }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => {
        try { if (res.statusCode !== 200) return done(false); const w = JSON.parse(b), st = fs.statSync(w.file); if (w.host !== os.hostname() || st.size !== w.size || Math.abs(st.mtimeMs - w.mtime) > 2) return done(false);
          const to = path.join(cacheDir, h);
          if (fs.existsSync(to)) { // a copy from before the file had its place in the project: the shared one takes over
            const a = fs.statSync(to); if (a.ino === st.ino && a.dev === st.dev) return done(true); if (a.size !== st.size) return done(false);
            const t2 = to + '.part'; try { fs.rmSync(t2, { force: true }); fs.linkSync(w.file, t2); fs.renameSync(t2, to); return done(true); } catch (e) { try { fs.rmSync(t2, { force: true }); } catch (_) {} }
            if (st.dev === a.dev) return done(false); // being read just now: next time
            fs.writeFileSync(to + '.ref', JSON.stringify({ file: w.file, size: w.size, mtime: w.mtime })); refs.delete(h); if (refOf(h)) fs.rmSync(to, { force: true }); return done(true);
          }
          try { fs.linkSync(w.file, to); return done(true); } catch (e) { if (e.code === 'EEXIST') return done(true); }
          fs.writeFileSync(to + '.ref', JSON.stringify({ file: w.file, size: w.size, mtime: w.mtime })); refs.delete(h); done(!!refOf(h));
        } catch (e) { done(false); } }); });
      r.on('timeout', () => r.destroy()); r.on('error', () => done(false)); });
    let job = 0;
    // download the files missing from the cache, 3 at a time, reporting progress; returns what's ready
    // media kept on this display: how much the current show doesn't use, and clearing it (Production's
    // "Clear unused media"); keep = the content hashes of the show's files. Files still downloading stay.
    const mediaUsage = (keep) => {
      const K = new Set(keep || []); let total = 0, unused = 0, n = 0;
      try { for (const f of fs.readdirSync(cacheDir)) { if (!/^[0-9a-f]{64}$/.test(f)) continue; const st = fs.statSync(path.join(cacheDir, f)); if (st.nlink > 1) continue; const sz = st.size; total += sz; if (!K.has(f)) { unused += sz; n++; } } } catch (e) {}
      // the drive the media is kept on: free and total space
      let disk = null;
      try { const st = fs.statfsSync(cacheDir); disk = { free: st.bavail * st.bsize, size: st.blocks * st.bsize }; } catch (e) {}
      return { total, unused, n, disk };
    };
    ipcMain.handle('disp-media-usage', (_e, keep) => mediaUsage(keep));
    ipcMain.handle('disp-clean', (_e, keep) => {
      const K = new Set(keep || []); let n = 0, bytes = 0;
      try { for (const f of fs.readdirSync(cacheDir)) if (/^[0-9a-f]{64}\.ref$/.test(f) && !K.has(f.slice(0, 64))) { fs.rmSync(path.join(cacheDir, f), { force: true }); refs.delete(f.slice(0, 64)); } } catch (e) {}
      try { for (const f of fs.readdirSync(cacheDir)) { if (!/^[0-9a-f]{64}$/.test(f) || K.has(f)) continue; const p = path.join(cacheDir, f), sz = fs.statSync(p).size; try { fs.unlinkSync(p); n++; bytes += sz; } catch (e) {} } } catch (e) {}
      return { deleted: n, bytes, usage: mediaUsage(keep) };
    });
    let more = null; ipcMain.handle('disp-more', (_e, files) => (more ? more(files) : false));
    ipcMain.handle('disp-fetch', async (_e, p) => {
      const my = ++job, base = String(p && p.base || ''), list = (Array.isArray(p && p.files) ? p.files : []).filter((f) => /^[0-9a-f]{64}$/.test(f.h));
      if (!/^http:\/\/[^/]+$/.test(base)) return { ok: false, error: 'bad request' };
      // Production on this same computer: its files are used where they are
      let here = false; try { const ip = new URL(base).hostname; here = ip === '127.0.0.1' || ip === 'localhost' || Object.values(os.networkInterfaces()).flat().some((i) => i && i.address === ip); } catch (e) {}
      let shared = 0; if (here && !process.env.STAGEWALL_TEST_APART) for (const f of list) if (!cached(f.h) && await share(base, f.h)) shared++;
      if (here && !process.env.STAGEWALL_TEST_APART) mineNow = { base, list }; else mineNow = null;
      const need = list.filter((f) => !cached(f.h)); let total = need.reduce((a, f) => a + (+f.size || 0), 0);
      for (const f of list) if (!need.includes(f)) send('disp-ready', f.h);
      let got = 0, done = 0, failed = [], t0 = Date.now(), lastT = t0, lastB = 0, speed = 0;
      const report = (force) => { const now = Date.now(); if (!force && now - lastT < 400) return; speed = (got - lastB) / Math.max(.001, (now - lastT) / 1000); lastT = now; lastB = got;
        send('disp-progress', { job: my, files: need.length, done, bytes: got, total, speed: Math.round(speed), name: '' }); };
      let why = ''; const one = async (f) => {
        try { await GET.get(base + '/blob/' + f.h, path.join(cacheDir, f.h), { hash: f.h, read: (n) => { got += n; report(); }, stop: () => my !== job }); send('disp-ready', f.h); }
        catch (e) { failed.push(f.name); why = e.message; if (e.code === 'ENOSPC') send('disp-error', 'This computer\'s drive is full: media is missing. Make space, or press Clear unused media in Production.'); }
        done++; report(true); };
      const queue = need.slice(), work = async () => { while (queue.length && my === job) { const f = queue[0]; if (hot.size && !f.first) { await new Promise((r) => setTimeout(r, 40)); continue; } queue.shift(); if (f.first) hot.add(f.h); try { await one(f); } finally { hot.delete(f.h); } } }, hot = new Set(), workers = [];
      const crew = () => { while (workers.filter((w) => !w.end).length < Math.min(3, queue.length + workers.filter((w) => !w.end).length) && queue.length) { const w = { end: false }; w.p = work().finally(() => { w.end = true; }); workers.push(w); if (workers.length > 5000) break; } };
      more = (files) => { // the show changed, or another scenario was started: its files next
        const F = (files || []).filter((f) => /^[0-9a-f]{64}$/.test(f.h));
        for (const f of F) if (cached(f.h)) send('disp-ready', f.h); else if (need.some((x) => x.h === f.h)) { const q = queue.find((x) => x.h === f.h); if (q) q.first = f.first; } else { need.push(f); list.push(f); queue.push(f); total += +f.size || 0; }
        const at = new Map(F.map((f, i) => [f.h, i])); queue.sort((a, b) => (at.has(a.h) ? at.get(a.h) : 1e9) - (at.has(b.h) ? at.get(b.h) : 1e9)); crew(); report(true); return true; };
      report(true); crew(); for (let i = 0; i < workers.length; i++) await workers[i].p; more = null; report(true);
      return { ok: !failed.length, failed, why, ready: list.filter((f) => cached(f.h)).map((f) => f.h), shared, downloaded: need.length - failed.length, bytes: got, seconds: (Date.now() - t0) / 1000 };
    });
    // remote desktop: only the Director this display is connected to may watch or control it
    // while the Director has remote control, the StageWall Display screen gets out of the way (minimized),
    // and comes back full screen a few seconds after the remote-control window closes
    let backT = null;
    const viewing = (on) => {
      const w = getWin(); if (!w || w.isDestroyed()) return;
      clearTimeout(backT);
      // StageWall Display: out of the way but still painting, so its outputs keep every video frame
      if (screenAway) { if (on) screenAway(); else backT = setTimeout(() => { if (!w.isDestroyed()) screenBack(); }, 3000); return; }
      if (on) {
        if (w.isMinimized()) return;
        if (w.isFullScreen()) { w.once('leave-full-screen', () => setTimeout(() => !w.isDestroyed() && w.minimize(), 200)); w.setFullScreen(false); }
        else w.minimize();
      } else backT = setTimeout(() => { if (w.isDestroyed()) return; w.restore(); w.show(); if (locked) w.setFullScreen(true); }, 3000);
    };
    const remote = require('./remote.js')({ isAllowed: (id) => allowed(id),
      onError: (m) => send('disp-error', 'Remote control: ' + m), onViewing: viewing });
    ipcMain.handle('remote-source', (_e, d) => (mine.id ? remote.source(d).catch(() => null) : null));
    ipcMain.on('remote-watch', (_e, id, on) => { if (!on || mine.id) remote.watch(id, !!on); });
    // the pass that its Production got with a signed request
    const allowed = (t) => { const a = Buffer.from(String(t || '')), b = Buffer.from(sess || ''); return !!sess && a.length === b.length && crypto.timingSafeEqual(a, b); };
    // a Director adds this display (connect) or lets it go (release)
    const srv = http.createServer((req, res) => {
      const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!isLocal(ip) || website(req)) { res.writeHead(403); res.end(); return; }
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      const u = address(req, res); if (!u) return;
      const cm = (req.method === 'GET' || req.method === 'HEAD') && u.pathname.match(/^\/cache\/([0-9a-f]{64})$/);
      if (cm) { // this computer's own page reads cached media here (videos stream from disk)
        if (ip !== '127.0.0.1' && ip !== '::1') { res.writeHead(403); res.end(); return; }
        const f = cached(cm[1]); if (!f) { res.writeHead(404, cors); res.end(); return; }
        const { a: a0, size, type } = GET.partOf(u, fs.statSync(f).size, String(u.searchParams.get('type') || 'application/octet-stream').replace(/[^\w/.+-]/g, '')), rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
          if (a >= size) { res.writeHead(416, Object.assign({ 'Content-Range': `bytes */${size}` }, cors)); res.end(); return; }
          res.writeHead(206, Object.assign({ 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, cors)); pipeline(fs.createReadStream(f, { start: a0 + a, end: a0 + b, highWaterMark: 1 << 20 }), res, () => {}); } // (closes the file when the page stops reading, too)
        else { res.writeHead(200, Object.assign({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size }, cors)); if (req.method === 'HEAD' || !size) res.end(); else pipeline(fs.createReadStream(f, { start: a0, end: a0 + size - 1 }), res, () => {}); }
        return;
      }
      if (req.method === 'GET' && u.pathname === '/screen.mjpg') { remote.stream(req, res, u.searchParams); return; }
      if (req.method === 'GET' && u.pathname === '/displays') {
        if (!allowed(u.searchParams.get('dir'))) { res.writeHead(403, cors); res.end(); return; }
        return json(res, 200, require('electron').screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: d.label || 'Display ' + (i + 1), width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), primary: d.id === require('electron').screen.getPrimaryDisplay().id })));
      }
      if (req.method === 'POST' && u.pathname === '/input') {
        let b = ''; req.on('data', (d) => { b += d; if (b.length > 2e5) req.destroy(); });
        req.on('end', () => { let m = null; try { m = JSON.parse(b); } catch (e) {} if (!remote.input(m)) return json(res, 403, { error: 'not allowed' }); json(res, 200, { ok: true }); });
        return;
      }
      if (req.method === 'GET' && u.pathname === '/nonce') return json(res, 200, { n: nonce.give(), salt: cfg.passHash ? cfg.passSalt : undefined });
      if (req.method === 'GET' && req.url === '/info') return json(res, 200, Object.assign(info(), { dir: mine.id, dirName: mine.name }));
      if (req.method === 'POST' && u.pathname === '/slides') { // Keynote for a Production that can't have it
        if (!allowed(u.searchParams.get('dir'))) { req.resume(); return json(res, 403, { error: 'Only the Director this display computer is added to can do that' }); }
        const name = path.basename(String(u.searchParams.get('name') || ''));
        if (!/\.key$/i.test(name) || !keynote()) { req.resume(); return json(res, 422, { error: 'Keynote isn\'t installed there' }); }
        const tmp = path.join(app.getPath('temp'), 'stagewall-key-' + crypto.randomBytes(8).toString('hex')), out = fs.createWriteStream(tmp), end = () => fs.rm(tmp, { force: true }, () => {});
        req.on('aborted', () => { out.destroy(); end(); }); out.on('error', (e) => { end(); json(res, 500, { error: e.message }); });
        out.on('finish', async () => {
          const r = await require('./slides.js').of(app).run({ name, path: tmp }); end();
          if (!r.ok) return json(res, 422, { error: r.error });
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/octet-stream', 'Content-Length': r.pdf.length }, cors)); res.end(r.pdf);
        });
        req.pipe(out); return;
      }
      const what = req.url.slice(1), power = (/^power\/(relaunch|restart|shutdown)$/.exec(what) || [])[1];
      if (req.method !== 'POST' || !power && !['connect', 'release', 'update', 'session', 'trust'].includes(what)) { res.writeHead(404, cors); res.end(); return; }
      let b = ''; req.setEncoding('utf8'); req.on('data', (d) => { b += d; if (b.length > 4096) req.destroy(); });
      req.on('end', () => {
        let m = {}; try { m = plain(JSON.parse(b || '{}')) || {}; } catch (e) {}
        const no = (code, o) => json(res, code, o), yes = (o) => json(res, 200, o || { ok: true }), id = String(m.id || ''), who = { id, name: String(m.name || 'Director').slice(0, 60), pub: String(m.pub || '') };
        if (!/^[\w-]{4,40}$/.test(id)) return no(400, { error: 'bad request' });
        if (!m.pub) return no(403, { error: 'This StageWall Display needs StageWall Production 1.4.1 or later' });
        if (!nonce.take(String(m.nonce)) || !PAIR.verify(who.pub, req.headers['x-stagewall-sign'], what, req.socket.localAddress, String(m.nonce), b)) return no(403, { error: 'The request isn\'t signed correctly' });
        const o = owner(), isOwner = !!o && o.pub === who.pub, passOk = !!cfg.passHash && !!m.proof && PAIR.passProof(String(m.nonce), cfg.passHash) === m.proof, known = (cfg.trusted || []).includes(who.pub);
        const trust = () => { if (passOk && !known) { cfg.trusted = [...(cfg.trusted || []), who.pub].slice(-20); save(); } };
        if (what === 'trust') { if (cfg.passHash && !passOk && !known && !isOwner) return no(403, { need: 'password' }); trust(); return yes(); }
        if (what === 'connect') {
          if (!isOwner && !known && cfg.passHash && !passOk) return no(403, { need: 'password' });
          // without a password, a display computer that is in use can't be taken from the Production that leads it
          if (!isOwner && !cfg.passHash && o) { const d = found.get(o.id); if (d && Date.now() - d.seen < 2500) return no(409, { error: `It is in use by ${o.name}. Remove it there first`, busy: true }); }
          trust(); own(who); send('disp-connect', { id, name: who.name, host: ip, port: +m.port || HTTP_PORT }); return yes();
        }
        if (!isOwner) return no(403, { error: 'Only the Director this display computer is added to can do that' });
        if (what === 'release') { own(null); send('disp-release', { id }); return yes(); }
        if (what === 'session') { if (!sess) sess = crypto.randomBytes(24).toString('hex'); return yes({ ok: true, t: sess }); }
        if (what === 'update') {
          if (updating) return no(409, { error: 'It is already updating' });
          yes(); send('disp-power', 'update'); selfUpdate(ip, +m.port || HTTP_PORT, String(m.man || '')); return;
        }
        yes(); send('disp-power', power); setTimeout(() => doPower(power), 1500); // let the answer and the status screen get out first
      });
    });
    // download the Director's code into the user's data folder (checked file by file), then start again on it;
    // main.js runs it from there for as long as this installed build stays installed
    let updating = false;
    async function selfUpdate(host, port, sum) {
      updating = true;
      const OVR = path.join(app.getPath('userData'), 'app-update'), PART = OVR + '.part', INST = global.STAGEWALL_INSTALLED || __dirname;
      try {
        const at = `http://${host}:${port}`, list = path.join(app.getPath('userData'), 'update-list.json');
        // the list of files is the one its Production signed, and every file is the one on the list
        await GET.get(at + '/update/manifest?v=2', list, { hash: sum }); const man = JSON.parse(fs.readFileSync(list, 'utf8')); fs.rmSync(list, { force: true });
        if (!man || !/^[0-9a-f]{7}$/.test(String(man.build)) || !Array.isArray(man.files) || !man.files.some((f) => f.p === 'main.js')) throw new Error('the update is incomplete');
        const installed = require('./build.js').of(INST).build;
        if (man.build === installed) { fs.rmSync(OVR, { recursive: true, force: true }); } // the installed build is the one wanted: drop any update
        else {
          fs.rmSync(PART, { recursive: true, force: true }); fs.mkdirSync(PART, { recursive: true });
          let n = 0;
          for (const f of man.files) {
            const p = String(f.p || '');
            if (!/^[\w@.\-]+(\/[\w@.\-]+)*$/.test(p) || p.split('/').includes('..') || !(f.size >= 0 && f.size < 500e6)) throw new Error('the update has a bad file name');
            const dest = path.join(PART, ...p.split('/')); fs.mkdirSync(path.dirname(dest), { recursive: true });
            await GET.get(at + '/update/file?p=' + encodeURIComponent(p), dest, { hash: String(f.h) });
            send('disp-error', ''); send('disp-update-progress', { done: ++n, of: man.files.length });
          }
          fs.copyFileSync(path.join(INST, 'package.json'), path.join(PART, 'package.json')); // stays StageWall Display
          if (require(path.join(PART, 'build.js')).of(PART).build !== man.build) throw new Error('the update doesn\'t match the Director\'s build');
          fs.writeFileSync(path.join(PART, 'update.json'), JSON.stringify({ base: installed, build: man.build, from: host, at: new Date().toISOString() }));
          fs.rmSync(OVR, { recursive: true, force: true }); fs.renameSync(PART, OVR);
        }
        setTimeout(() => { app.relaunch(); app.exit(0); }, 800);
      } catch (e) {
        updating = false; try { fs.rmSync(PART, { recursive: true, force: true }); } catch (_) {}
        send('disp-error', 'Update failed: ' + (e.message || e) + '. StageWall Display keeps running as it was.');
      }
    }
    function doPower(action) {
      if (action === 'relaunch') { app.relaunch(); app.exit(0); return; }
      const fail = (err) => { if (err) send('disp-error', 'This computer couldn\'t ' + (action === 'restart' ? 'restart' : 'shut down') + ': ' + err.message); };
      if (process.platform === 'win32') execFile('shutdown', [action === 'restart' ? '/r' : '/s', '/t', '3', '/c', 'StageWall Production asked this computer to ' + (action === 'restart' ? 'restart' : 'shut down')], fail);
      else if (process.platform === 'darwin') execFile('osascript', ['-e', 'tell application "System Events" to ' + (action === 'restart' ? 'restart' : 'shut down')], fail);
      else execFile('systemctl', [action === 'restart' ? 'reboot' : 'poweroff'], fail);
    }
    srv.on('error', (e) => send('disp-error', e.code === 'EADDRINUSE' ? 'Port ' + DISPLAY_PORT + ' is in use: is another StageWall Display running on this computer?' : e.message));
    srv.listen(DISPLAY_PORT, '0.0.0.0');
  }
  return cfg;
};
module.exports.plain = plain;
