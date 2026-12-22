// Director and display computers, like WATCHOUT's Director and Runners.
// Display computers (StageWall Display, or Production in display mode) announce themselves on the network
// with a UDP beacon (port 47811) and wait. The Director (StageWall Production) lists every display it hears,
// and adding one tells it (HTTP, port 47812) to connect: it then downloads the show and its media over
// HTTP (port 47810), follows the Director's clock and shows its assigned outputs. The Director beacons
// too, so a display it added finds it again after a restart or an address change.
// Plain LAN traffic, no internet; the Director only answers on the local network.
const http = require('http'), dgram = require('dgram'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process');
const HTTP_PORT = 47810, BEACON_PORT = 47811, DISPLAY_PORT = 47812;

module.exports = function setupNet({ app, ipcMain, getWin, BrowserWindow, locked, screenAway, screenBack }) {
  const cfgFile = path.join(app.getPath('userData'), 'stagewall-net.json');
  let cfg = { mode: 'director', name: '', director: '', id: '' };
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile, 'utf8'))); } catch (e) {}
  if (!cfg.id) cfg.id = crypto.randomBytes(6).toString('hex');
  if (!cfg.name) cfg.name = os.hostname().replace(/\.local$/i, '');
  if (locked) cfg.mode = 'display'; // StageWall Display: always a display computer
  const save = () => { try { fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1)); } catch (e) {} };
  save();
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
  const info = () => ({ mode: cfg.mode, name: cfg.name, id: cfg.id, director: cfg.director, os: process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : process.platform, ips: ips(), port: HTTP_PORT, version: app.getVersion(), locked: !!locked, appName: app.getName() });

  ipcMain.handle('net-info', () => info());
  ipcMain.handle('net-set', (_e, o) => {
    if (o && typeof o.name === 'string' && o.name.trim()) cfg.name = o.name.trim().slice(0, 60);
    if (o && typeof o.director === 'string') cfg.director = o.director.trim().slice(0, 100);
    save(); return info();
  });
  ipcMain.handle('net-mode', (_e, mode) => {
    if ((mode !== 'director' && mode !== 'display') || locked) return info();
    cfg.mode = mode; save(); app.relaunch(); app.exit(0); return info();
  });

  // local network only: private ranges, or the same subnet as one of this computer's network ports
  // (show networks often use other ranges, e.g. 2.x.x.x for Art-Net)
  const n4 = (ip) => ip.split('.').reduce((a, v) => (a * 256) + (+v), 0);
  const sameSubnet = (ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip) && Object.values(os.networkInterfaces()).flat().some((i) => {
    if (!i || i.family !== 'IPv4' || i.internal) return false; const m = 2 ** 32 - n4(i.netmask);
    return n4(ip) - (n4(ip) % m) === n4(i.address) - (n4(i.address) % m); });
  const isLocal = (ip) => { ip = String(ip || '').replace(/^::ffff:/, ''); return ip === '127.0.0.1' || ip === '::1' || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fe80:|fc|fd)/i.test(ip) || sameSubnet(ip); };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  const json = (res, code, obj) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, cors)); res.end(JSON.stringify(obj)); };
  const udp = () => { const u = dgram.createSocket({ type: 'udp4', reuseAddr: true }); u.on('error', () => {}); return u; };
  const beaconTo = (sock, obj) => { const b = Buffer.from(JSON.stringify(obj)); for (const a of bcasts()) sock.send(b, BEACON_PORT, a, () => {}); };

  // SHA-256 of a file, streamed (media is identified by its content, so nothing is sent twice)
  const hashFile = (file) => new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256'); fs.createReadStream(file, { highWaterMark: 1 << 20 })
      .on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject); });

  /* ---------- Director ---------- */
  if (cfg.mode === 'director') {
    // bandwidth limit for media sent to display computers (all of them together), in Mbit/s; 0 = no limit
    let limitMbit = 0, tokens = 0;
    setInterval(() => { if (limitMbit > 0) tokens = Math.min(tokens + limitMbit * 125000 / 20, limitMbit * 125000 / 4); }, 50);
    const acquire = async (n) => { if (!(limitMbit > 0)) return; while (tokens < Math.min(n, limitMbit * 125000 / 4)) { await new Promise((r) => setTimeout(r, 20)); if (!(limitMbit > 0)) return; } tokens -= n; };
    const pump = async (file, res, start, end) => {
      const rs = fs.createReadStream(file, { highWaterMark: 64 * 1024, start, end });
      res.on('close', () => rs.destroy());
      try { for await (const chunk of rs) { await acquire(chunk.length); if (res.destroyed) break; if (!res.write(chunk)) await new Promise((r) => res.once('drain', r)); } res.end(); }
      catch (e) { try { res.destroy(); } catch (_) {} }
    };
    ipcMain.on('dir-limit', (_e, v) => { limitMbit = Math.max(0, +v || 0); tokens = 0; });
    const hashCache = new Map(); // path|size|mtime → hash
    const hashOf = async (file) => { const st = fs.statSync(file), k = file + '|' + st.size + '|' + st.mtimeMs; const h = hashCache.get(k) || await hashFile(file); hashCache.set(k, h); return h; };
    // Optimize: videos re-encoded to H.264 at exactly the size their LED screen needs (never larger than
    // the source), keyframe every second, no audio track; done once per source and size, then reused
    const ffmpeg = (() => { const p = path.join(__dirname, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'); return fs.existsSync(p) ? p : null; })();
    const optDir = path.join(app.getPath('userData'), 'optimized');
    try { fs.mkdirSync(optDir, { recursive: true }); } catch (e) {}
    const optimize = (src, srcHash, w, h, onPct) => new Promise((resolve) => {
      const key = crypto.createHash('sha256').update(srcHash + '|' + w + 'x' + h + '|h264-1').digest('hex').slice(0, 40), out = path.join(optDir, key + '.mp4');
      if (fs.existsSync(out)) { resolve(out); return; }
      const tmp = out + '.part.mp4';
      const args = ['-hide_banner', '-nostdin', '-y', '-i', src, '-an', '-sn', '-dn', '-vf', `scale=w=trunc(min(${w}\\,iw)/2)*2:h=trunc(min(${h}\\,ih)/2)*2:flags=lanczos,setsar=1`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-force_key_frames', 'expr:gte(t,n_forced*1)',
        '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', tmp];
      const ff = execFile(ffmpeg, args, { maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err) => {
        if (err) { fs.rm(tmp, () => {}); resolve(null); return; }
        try { fs.renameSync(tmp, out); resolve(out); } catch (e) { resolve(null); }
      });
      let dur = 0;
      ff.stderr.on('data', (d) => { const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(String(d)); if (m && !dur) dur = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]); });
      ff.stdout.on('data', (d) => { const m = /out_time_(?:ms|us)=(\d+)/.exec(String(d)); if (m && dur) onPct(Math.min(99, Math.round(+m[1] / 1e6 / dur * 100))); });
    });
    let publishing = Promise.resolve(); // one publish at a time, in order
    const clients = new Map();          // player id → {res, info, status, ip, seen}
    let show = { rev: 0, manifest: null, files: [] }, lastState = null, lastClock = null, assigns = {}, assignsKnown = false;
    const tmpDir = path.join(app.getPath('temp'), 'stagewall-director');
    try { fs.mkdirSync(tmpDir, { recursive: true }); } catch (e) {}
    const playersOut = () => send('dir-players', [...clients.values()].map((c) => ({ id: c.id, ip: c.ip, online: !!c.res, info: c.info, status: c.status, seen: c.seen })));
    const sse = (c, msg) => { if (c.res) try { c.res.write('data: ' + JSON.stringify(msg) + '\n\n'); } catch (e) {} };
    const all = (msg) => { for (const c of clients.values()) sse(c, msg); };
    const local = isLocal;

    const server = http.createServer((req, res) => {
      const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!local(ip)) { res.writeHead(403); res.end(); return; }      // local network only
      const u = new URL(req.url, 'http://x');
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      if (u.pathname === '/time') return json(res, 200, { now: Date.now() });
      const om = req.method === 'GET' && u.pathname.match(/^\/opt\/([0-9a-f]{40})\.mp4$/);
      if (om) { // this Mac's own page plays its optimized videos from here (this computer only)
        if (ip !== '127.0.0.1' && ip !== '::1') { res.writeHead(403); res.end(); return; }
        const f = path.join(optDir, om[1] + '.mp4'); if (!fs.existsSync(f)) { res.writeHead(404, cors); res.end(); return; }
        const size = fs.statSync(f).size, rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
          res.writeHead(206, Object.assign({ 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, cors)); fs.createReadStream(f, { start: a, end: b }).pipe(res); }
        else { res.writeHead(200, Object.assign({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size }, cors)); fs.createReadStream(f).pipe(res); }
        return;
      }
      if (u.pathname === '/hello') return json(res, 200, { app: app.getName(), role: 'director', name: cfg.name, rev: show.rev });
      if (u.pathname === '/events') {
        const id = String(u.searchParams.get('id') || '').slice(0, 40);
        if (!/^[\w-]{4,40}$/.test(id)) { res.writeHead(400); res.end(); return; }
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }, cors));
        res.write('retry: 2000\n\n');
        const old = clients.get(id); if (old && old.res && old.res !== res) try { old.res.end(); } catch (e) {}
        const c = Object.assign(old || { id, status: {} }, { res, ip, seen: Date.now(), info: { name: String(u.searchParams.get('name') || 'Display computer').slice(0, 60), os: String(u.searchParams.get('os') || '').slice(0, 20) } });
        clients.set(id, c);
        sse(c, { t: 'hello', name: cfg.name, id: cfg.id });
        if (show.rev) sse(c, { t: 'show', rev: show.rev, mh: (show.manifest && show.manifest.mh) || '' });
        if (lastState) sse(c, lastState);
        // a display keeps its outputs until this Production has said what goes where
        if (assignsKnown) sse(c, { t: 'assign', map: assigns[id] || {} });
        if (lastClock) sse(c, lastClock);
        const ka = setInterval(() => { try { res.write(': k\n\n'); } catch (e) {} }, 15000);
        req.on('close', () => { clearInterval(ka); if (c.res === res) { c.res = null; c.seen = Date.now(); playersOut(); } });
        playersOut(); return;
      }
      if (u.pathname === '/status' && req.method === 'POST') {
        let b = ''; req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); });
        req.on('end', () => { try { const s = JSON.parse(b); const c = clients.get(String(s.id)); if (c) { c.status = s; c.seen = Date.now(); if (s.name) c.info.name = String(s.name).slice(0, 60); playersOut(); } } catch (e) {} json(res, 200, {}); });
        return;
      }
      if (u.pathname === '/manifest') return show.manifest ? json(res, 200, show.manifest) : json(res, 404, { error: 'no show yet' });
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
    const beacon = udp();
    beacon.on('message', (buf, rinfo) => {
      try { const m = JSON.parse(buf.toString()); if (m.sw !== 'stagewall' || m.role !== 'display' || !/^[\w-]{4,40}$/.test(String(m.id))) return;
        if (!isLocal(rinfo.address)) return;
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
    const tell = (d, what) => new Promise((resolve) => {
      const body = Buffer.from(JSON.stringify({ id: cfg.id, name: cfg.name, port: HTTP_PORT }));
      const r = http.request({ host: d.host, port: d.port || DISPLAY_PORT, path: '/' + what, method: 'POST', timeout: 3000,
        headers: { 'Content-Type': 'application/json', 'Content-Length': body.length } }, (res) => { res.resume(); resolve(res.statusCode === 200 ? { ok: true } : { ok: false, error: 'It answered ' + res.statusCode }); });
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', (e) => resolve({ ok: false, error: e.message === 'timeout' ? 'No answer from the display computer' : 'Can\'t reach the display computer (' + (e.code || e.message) + ')' }));
      r.end(body);
    });
    // relaunch the display app, or restart / shut down the display computer (only the Director that added it may)
    ipcMain.handle('dir-power', (_e, id, action) => {
      if (!['relaunch', 'restart', 'shutdown'].includes(action)) return { ok: false, error: 'bad request' };
      const d = found.get(id) || (clients.get(id) && clients.get(id).ip ? { host: clients.get(id).ip, port: DISPLAY_PORT } : null);
      return d ? tell(d, 'power/' + action) : { ok: false, error: 'That display computer isn\'t on the network right now' };
    });
    ipcMain.handle('dir-adopt', (_e, id) => { const d = found.get(id); return d ? tell(d, 'connect') : { ok: false, error: 'That display computer isn\'t on the network right now' }; });
    ipcMain.handle('dir-release', async (_e, id) => {
      const d = found.get(id), c = clients.get(id); let r = { ok: true };
      if (d) r = await tell(d, 'release'); else if (c && c.ip) r = await tell({ host: c.ip, port: DISPLAY_PORT }, 'release');
      if (c) { try { c.res && c.res.end(); } catch (e) {} clients.delete(id); playersOut(); }
      return r;
    });

    // the page publishes the show (state + media), live state, the clock and assignments
    ipcMain.handle('dir-show', (_e, p) => (publishing = publishing.then(() => publishShow(p)).catch(() => show.rev)));
    async function publishShow(p) {
      const rev = show.rev + 1, files = [];
      const vids = (p.files || []).filter((f) => p.optimize && ffmpeg && f.opt && /^video\//.test(f.type || ''));
      let vi = 0;
      for (const f of p.files || []) {
        let file = f.path && fs.existsSync(f.path) ? f.path : null;
        if (!file && f.buf) { file = path.join(tmpDir, rev + '_' + f.i); fs.writeFileSync(file, Buffer.from(f.buf)); }
        let h = null, type = f.type, size = f.size, optimized = false;
        if (file && vids.includes(f)) {
          vi++;
          try {
            const srcHash = await hashOf(file), w = Math.max(16, (f.opt.w | 0) & ~1), hh = Math.max(16, (f.opt.h | 0) & ~1);
            send('dir-opt', { i: vi, n: vids.length, name: f.name, pct: 0 });
            const out = await optimize(file, srcHash, w, hh, (pct) => send('dir-opt', { i: vi, n: vids.length, name: f.name, pct }));
            if (out) { file = out; type = 'video/mp4'; size = fs.statSync(out).size; optimized = { w, h: hh }; }
            else send('dir-opt-error', f.name);
          } catch (e) { send('dir-opt-error', f.name); }
        }
        if (file) { try { h = await hashOf(file); } catch (e) {} }
        files[f.i] = { file, type, name: f.name, size, h, optimized };
      }
      if (vids.length) send('dir-opt', null);
      // remove media copies of older revisions
      try { for (const n of fs.readdirSync(tmpDir)) if (!n.startsWith(rev + '_')) fs.unlinkSync(path.join(tmpDir, n)); } catch (e) {}
      const manifest = Object.assign({}, p.manifest, { rev });
      if (manifest.man && Array.isArray(manifest.man.files)) manifest.man.files = manifest.man.files.map((x) => { const f = files[x.i] || {}; return Object.assign({}, x, { h: f.h, type: f.type || x.type, size: f.size || x.size, optimized: f.optimized || false }); });
      // the media fingerprint: a display that already has exactly this media keeps playing instead of
      // reloading (e.g. after Production restarts and publishes the same show again)
      if (manifest.man) { const m = manifest.man; manifest.mh = crypto.createHash('sha256').update(JSON.stringify([(m.files || []).map((f) => [f.h || null, f.type || '', f.optimized || false]), m.show || {}, m.screens || {}, m.audio || {}])).digest('hex').slice(0, 32); }
      show = { rev, files, manifest };
      all({ t: 'show', rev, mh: manifest.mh || '' }); return rev;
    }
    ipcMain.handle('dir-opt-available', () => !!ffmpeg);
    // Production's own outputs (on this computer) play the optimized copy too: convert one video for a
    // given size and give back the address it plays from; one conversion at a time, shared with sends
    ipcMain.handle('dir-opt-local', (_e, f) => (publishing = publishing.then(async () => {
      if (!ffmpeg || !f) return null;
      let file = f.path && fs.existsSync(f.path) ? f.path : null;
      if (!file && f.buf) { file = path.join(tmpDir, 'local_' + crypto.randomBytes(6).toString('hex')); fs.writeFileSync(file, Buffer.from(f.buf)); }
      if (!file) return null;
      const w = Math.max(16, (f.w | 0) & ~1), h = Math.max(16, (f.h | 0) & ~1);
      send('dir-opt', { i: 1, n: 1, name: f.name, pct: 0, local: true });
      const out = await optimize(file, await hashOf(file), w, h, (pct) => send('dir-opt', { i: 1, n: 1, name: f.name, pct, local: true }));
      send('dir-opt', null);
      if (!out) { send('dir-opt-error', f.name); return null; }
      return `http://127.0.0.1:${HTTP_PORT}/opt/${path.basename(out, '.mp4')}.mp4`;
    })).catch(() => null));
    ipcMain.on('dir-send', (_e, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'state') lastState = msg;
      if (msg.t === 'clock') lastClock = msg;
      if (msg.t === 'assign') { assigns = msg.all || {}; assignsKnown = true; for (const c of clients.values()) sse(c, { t: 'assign', map: assigns[c.id] || {} }); return; }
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
    let mine = { id: '', name: '' }; // the Director this display is connected to (set by the page)
    const sock = udp();
    sock.on('error', (e) => send('disp-error', 'Can\'t use UDP port ' + BEACON_PORT + ' to talk to the Director: ' + e.message));
    sock.on('message', (buf, rinfo) => {
      try { const m = JSON.parse(buf.toString()); if (m.sw !== 'stagewall' || m.role !== 'director' || !isLocal(rinfo.address)) return;
        const was = found.get(m.id); found.set(m.id, { id: m.id, name: String(m.name || 'Director').slice(0, 60), host: rinfo.address, port: +m.port || HTTP_PORT, seen: Date.now() });
        if (!was || was.host !== rinfo.address) send('disp-directors', [...found.values()]);
      } catch (e) {}
    });
    sock.bind(BEACON_PORT, () => { try { sock.setBroadcast(true); } catch (e) {} });
    // announce this display once a second, so every StageWall Production on the network lists it
    setInterval(() => beaconTo(sock, { sw: 'stagewall', role: 'display', id: cfg.id, name: cfg.name, os: info().os, port: DISPLAY_PORT, dir: mine.id, dirName: mine.name, app: app.getName(), hn: os.hostname() }), 1000);
    setInterval(() => { let ch = false; for (const [k, d] of found) if (Date.now() - d.seen > 6000) { found.delete(k); ch = true; } if (ch) send('disp-directors', [...found.values()]); }, 2000);
    ipcMain.handle('disp-directors', () => [...found.values()]);
    ipcMain.on('disp-state', (_e, st) => { mine = { id: String(st && st.id || ''), name: String(st && st.name || '') }; });

    // media cache on disk, by content hash: a file downloads once and stays across restarts
    const cacheDir = path.join(app.getPath('userData'), 'media-cache');
    try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (e) {}
    const cached = (h) => /^[0-9a-f]{64}$/.test(h) && fs.existsSync(path.join(cacheDir, h)) ? path.join(cacheDir, h) : null;
    let job = 0;
    // download the files missing from the cache, 3 at a time, reporting progress; returns what's ready
    // media kept on this display: how much the current show doesn't use, and clearing it (Production's
    // "Clear unused media"); keep = the content hashes of the show's files. Files still downloading stay.
    const mediaUsage = (keep) => {
      const K = new Set(keep || []); let total = 0, unused = 0, n = 0;
      try { for (const f of fs.readdirSync(cacheDir)) { if (!/^[0-9a-f]{64}$/.test(f)) continue; const sz = fs.statSync(path.join(cacheDir, f)).size; total += sz; if (!K.has(f)) { unused += sz; n++; } } } catch (e) {}
      // the drive the media is kept on: free and total space
      let disk = null;
      try { const st = fs.statfsSync(cacheDir); disk = { free: st.bavail * st.bsize, size: st.blocks * st.bsize }; } catch (e) {}
      return { total, unused, n, disk };
    };
    ipcMain.handle('disp-media-usage', (_e, keep) => mediaUsage(keep));
    ipcMain.handle('disp-clean', (_e, keep) => {
      const K = new Set(keep || []); let n = 0, bytes = 0;
      try { for (const f of fs.readdirSync(cacheDir)) { if (!/^[0-9a-f]{64}$/.test(f) || K.has(f)) continue; const p = path.join(cacheDir, f), sz = fs.statSync(p).size; try { fs.unlinkSync(p); n++; bytes += sz; } catch (e) {} } } catch (e) {}
      return { deleted: n, bytes, usage: mediaUsage(keep) };
    });
    ipcMain.handle('disp-fetch', async (_e, p) => {
      const my = ++job, base = String(p && p.base || ''), list = (Array.isArray(p && p.files) ? p.files : []).filter((f) => /^[0-9a-f]{64}$/.test(f.h));
      if (!/^http:\/\/[^/]+$/.test(base)) return { ok: false, error: 'bad request' };
      const need = list.filter((f) => !cached(f.h)), total = need.reduce((a, f) => a + (+f.size || 0), 0);
      let got = 0, done = 0, failed = [], t0 = Date.now(), lastT = t0, lastB = 0, speed = 0;
      const report = (force) => { const now = Date.now(); if (!force && now - lastT < 400) return; speed = (got - lastB) / Math.max(.001, (now - lastT) / 1000); lastT = now; lastB = got;
        send('disp-progress', { job: my, files: need.length, done, bytes: got, total, speed: Math.round(speed), name: '' }); };
      const one = (f) => new Promise((resolve) => {
        const tmp = path.join(cacheDir, f.h + '.part'), out = fs.createWriteStream(tmp), h = crypto.createHash('sha256');
        const r = http.get(base + '/blob/' + f.h, { timeout: 30000 }, (res) => {
          if (res.statusCode !== 200) { res.resume(); out.destroy(); fs.rm(tmp, () => {}); failed.push(f.name); resolve(); return; }
          res.on('data', (d) => { got += d.length; h.update(d); report(); });
          res.pipe(out);
          out.on('finish', () => { if (h.digest('hex') === f.h) fs.renameSync(tmp, path.join(cacheDir, f.h)); else { fs.rm(tmp, () => {}); failed.push(f.name); } done++; report(true); resolve(); });
        });
        r.on('timeout', () => r.destroy(new Error('timeout')));
        r.on('error', () => { out.destroy(); fs.rm(tmp, () => {}); failed.push(f.name); resolve(); });
      });
      const queue = need.slice(); const workers = Array.from({ length: Math.min(3, queue.length) }, async () => { while (queue.length && my === job) await one(queue.shift()); });
      report(true); await Promise.all(workers); report(true);
      return { ok: !failed.length, failed, ready: list.filter((f) => cached(f.h)).map((f) => f.h), downloaded: need.length - failed.length, bytes: got, seconds: (Date.now() - t0) / 1000 };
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
    const remote = require('./remote.js')({ isAllowed: (id) => !!mine.id && String(id || '') === mine.id,
      onError: (m) => send('disp-error', 'Remote control: ' + m), onViewing: viewing });
    // a Director adds this display (connect) or lets it go (release)
    const srv = http.createServer((req, res) => {
      const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!isLocal(ip)) { res.writeHead(403); res.end(); return; }
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      const u = new URL(req.url, 'http://x');
      const cm = req.method === 'GET' && u.pathname.match(/^\/cache\/([0-9a-f]{64})$/);
      if (cm) { // this computer's own page reads cached media here (videos stream from disk)
        if (ip !== '127.0.0.1' && ip !== '::1') { res.writeHead(403); res.end(); return; }
        const f = cached(cm[1]); if (!f) { res.writeHead(404, cors); res.end(); return; }
        const size = fs.statSync(f).size, type = String(u.searchParams.get('type') || 'application/octet-stream').replace(/[^\w/.+-]/g, ''), rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
          res.writeHead(206, Object.assign({ 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }, cors)); fs.createReadStream(f, { start: a, end: b }).pipe(res); }
        else { res.writeHead(200, Object.assign({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size }, cors)); fs.createReadStream(f).pipe(res); }
        return;
      }
      if (req.method === 'GET' && u.pathname === '/screen.mjpg') { remote.stream(req, res, u.searchParams); return; }
      if (req.method === 'GET' && u.pathname === '/displays') {
        if (!mine.id || u.searchParams.get('dir') !== mine.id) { res.writeHead(403, cors); res.end(); return; }
        return json(res, 200, require('electron').screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: d.label || 'Display ' + (i + 1), width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), primary: d.id === require('electron').screen.getPrimaryDisplay().id })));
      }
      if (req.method === 'POST' && u.pathname === '/input') {
        let b = ''; req.on('data', (d) => { b += d; if (b.length > 2e5) req.destroy(); });
        req.on('end', () => { let m = null; try { m = JSON.parse(b); } catch (e) {} if (!remote.input(m)) return json(res, 403, { error: 'not allowed' }); json(res, 200, { ok: true }); });
        return;
      }
      if (req.method === 'GET' && req.url === '/info') return json(res, 200, Object.assign(info(), { dir: mine.id, dirName: mine.name }));
      const power = (req.url.match(/^\/power\/(relaunch|restart|shutdown)$/) || [])[1];
      if (req.method !== 'POST' || (req.url !== '/connect' && req.url !== '/release' && !power)) { res.writeHead(404, cors); res.end(); return; }
      let b = ''; req.on('data', (d) => { b += d; if (b.length > 4096) req.destroy(); });
      req.on('end', () => {
        let m = {}; try { m = JSON.parse(b || '{}'); } catch (e) {}
        if (!/^[\w-]{4,40}$/.test(String(m.id || ''))) return json(res, 400, { error: 'bad request' });
        if (power) {
          if (!mine.id || String(m.id) !== mine.id) return json(res, 403, { error: 'Only the Director this display computer is added to can do that' });
          json(res, 200, { ok: true }); send('disp-power', power);
          setTimeout(() => doPower(power), 1500);  // let the answer and the status screen get out first
          return;
        }
        if (req.url === '/connect') send('disp-connect', { id: String(m.id), name: String(m.name || 'Director').slice(0, 60), host: ip, port: +m.port || HTTP_PORT });
        else send('disp-release', { id: String(m.id) });
        json(res, 200, { ok: true });
      });
    });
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
