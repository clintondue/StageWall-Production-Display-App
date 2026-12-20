// Director and display computers, like WATCHOUT's Director and Runners.
// Display computers (StageWall Display, or Production in display mode) announce themselves on the network
// with a UDP beacon (port 47811) and wait. The Director (StageWall Production) lists every display it hears,
// and adding one tells it (HTTP, port 47812) to connect: it then downloads the show and its media over
// HTTP (port 47810), follows the Director's clock and shows its assigned outputs. The Director beacons
// too, so a display it added finds it again after a restart or an address change.
// Plain LAN traffic, no internet; the Director only answers on the local network.
const http = require('http'), dgram = require('dgram'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile } = require('child_process');
const HTTP_PORT = 47810, BEACON_PORT = 47811, DISPLAY_PORT = 47812;

module.exports = function setupNet({ app, ipcMain, getWin, BrowserWindow, locked }) {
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

  /* ---------- Director ---------- */
  if (cfg.mode === 'director') {
    const clients = new Map();          // player id → {res, info, status, ip, seen}
    let show = { rev: 0, manifest: null, files: [] }, lastState = null, lastClock = null, assigns = {};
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
        if (show.rev) sse(c, { t: 'show', rev: show.rev });
        if (lastState) sse(c, lastState);
        sse(c, { t: 'assign', map: assigns[id] || {} });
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
      const m = u.pathname.match(/^\/media\/(\d+)\/(\d+)$/);
      if (m) {
        const f = +m[1] === show.rev && show.files[+m[2]];
        if (!f || !f.file) { res.writeHead(404, cors); res.end(); return; }
        fs.stat(f.file, (err, st) => {
          if (err) { res.writeHead(404, cors); res.end(); return; }
          res.writeHead(200, Object.assign({ 'Content-Type': f.type || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' }, cors));
          fs.createReadStream(f.file).pipe(res);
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
        const o = found.get(m.id), n = { id: m.id, name: String(m.name || 'Display computer').slice(0, 60), os: String(m.os || '').slice(0, 20), host: rinfo.address, port: +m.port || DISPLAY_PORT, dir: m.dir || '', dirName: String(m.dirName || '').slice(0, 60), app: String(m.app || '').slice(0, 40), seen: Date.now() };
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
    ipcMain.handle('dir-show', async (_e, p) => {
      const rev = show.rev + 1, files = [];
      for (const f of p.files || []) {
        let file = f.path && fs.existsSync(f.path) ? f.path : null;
        if (!file && f.buf) { file = path.join(tmpDir, rev + '_' + f.i); fs.writeFileSync(file, Buffer.from(f.buf)); }
        files[f.i] = { file, type: f.type, name: f.name, size: f.size };
      }
      // remove media copies of older revisions
      try { for (const n of fs.readdirSync(tmpDir)) if (!n.startsWith(rev + '_')) fs.unlinkSync(path.join(tmpDir, n)); } catch (e) {}
      show = { rev, files, manifest: Object.assign({}, p.manifest, { rev }) };
      all({ t: 'show', rev }); return rev;
    });
    ipcMain.on('dir-send', (_e, msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'state') lastState = msg;
      if (msg.t === 'clock') lastClock = msg;
      if (msg.t === 'assign') { assigns = msg.all || {}; for (const c of clients.values()) sse(c, { t: 'assign', map: assigns[c.id] || {} }); return; }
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
    setInterval(() => beaconTo(sock, { sw: 'stagewall', role: 'display', id: cfg.id, name: cfg.name, os: info().os, port: DISPLAY_PORT, dir: mine.id, dirName: mine.name, app: app.getName() }), 1000);
    setInterval(() => { let ch = false; for (const [k, d] of found) if (Date.now() - d.seen > 6000) { found.delete(k); ch = true; } if (ch) send('disp-directors', [...found.values()]); }, 2000);
    ipcMain.handle('disp-directors', () => [...found.values()]);
    ipcMain.on('disp-state', (_e, st) => { mine = { id: String(st && st.id || ''), name: String(st && st.name || '') }; });
    // remote desktop: only the Director this display is connected to may watch or control it
    // while the Director has remote control, the StageWall Display screen gets out of the way (minimized),
    // and comes back full screen a few seconds after the remote-control window closes
    let backT = null;
    const viewing = (on) => {
      const w = getWin(); if (!w || w.isDestroyed()) return;
      clearTimeout(backT);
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
