// Show control for StageWall Production: other systems (Stream Deck / Companion, QLab, a lighting desk,
// a script) start scenarios, play, pause, set volumes and switch display computers' audio over the local network.
//   HTTP  port 47815   GET /go/3  /go/Intro  /next  /prev  /play  /pause  /toggle  /volume/80
//                      /display/2/volume/60  /display/2/audio/on  /display/2/audio/off  /display/2/audio/toggle
//                      /status (JSON)
//   OSC   port 47816   /stagewall/go 3 (or "Intro")  /stagewall/next  /stagewall/prev  /stagewall/play
//                      /stagewall/pause  /stagewall/toggle  /stagewall/volume 0.8
//                      /stagewall/display/2/volume 0.6
//                      /stagewall/display/2/audio 1 (or 0)   for a control that holds on / off
//                      /stagewall/display/2/audio/on  /…/audio/off  /…/audio/toggle   for buttons (press only)
// Only computers on the local network are answered. The page does the work (the same as its buttons).
const http = require('http'), dgram = require('dgram'), os = require('os');
const HTTP_PORT = 47815, OSC_PORT = 47816;

module.exports = function setupControl({ ipcMain, getWin }) {
  let status = { scenario: null, playing: false };
  ipcMain.on('control-status', (_e, s) => { status = s || status; });
  ipcMain.handle('control-info', () => ({ http: HTTP_PORT, osc: OSC_PORT, ips: myIps(), running: { http: !!httpOk, osc: !!oscOk } }));

  const local = (ip) => { ip = String(ip || '').replace(/^::ffff:/, '');
    return ip === '127.0.0.1' || ip === '::1' || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || /^2\./.test(ip) || sameSubnet(ip); };
  function sameSubnet(ip) {
    const n = (a) => a.split('.').reduce((x, y) => (x << 8) + (+y), 0) >>> 0;
    for (const l of Object.values(os.networkInterfaces()).flat()) {
      if (!l || l.family !== 'IPv4' || l.internal || !l.netmask) continue;
      try { const m = n(l.netmask); if ((n(l.address) & m) === (n(ip) & m)) return true; } catch (e) {}
    }
    return false;
  }
  function myIps() { return Object.values(os.networkInterfaces()).flat().filter((l) => l && l.family === 'IPv4' && !l.internal).map((l) => l.address); }
  const run = (cmd, arg, extra) => { const w = getWin(); if (!w || w.isDestroyed()) return false; w.webContents.send('control', Object.assign({ cmd, arg }, extra || {})); return true; };

  // a command from a path: go/3, volume/80, display/2/volume/60 …
  function fromPath(parts, num) {
    const [a, b, c, d] = parts;
    if (a === 'go' && b != null) return run('go', b);
    if (['next', 'prev', 'play', 'pause', 'toggle'].includes(a)) return run(a);
    if (a === 'volume' && b != null) return run('volume', num(b));
    if (a === 'display' && b != null && c === 'volume' && d != null) return run('display-volume', num(d), { display: +b });
    if (a === 'display' && b != null && c === 'audio' && d != null) {
      const v = audioArg(d); if (v == null) return null;
      return run('display-audio', v, { display: +b });
    }
    return null;
  }
  // audio on / off / toggle from a word or a number: on, off, toggle, 1, 0, true, false
  function audioArg(v) {
    v = String(v).trim().toLowerCase();
    if (v === 'toggle') return 'toggle';
    if (v === 'on' || v === 'true') return 'on';
    if (v === 'off' || v === 'false') return 'off';
    const n = parseFloat(v); if (isFinite(n)) return n > 0 ? 'on' : 'off';
    return null;
  }

  // HTTP
  let httpOk = false;
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    if (!local(req.socket.remoteAddress)) { res.writeHead(403, cors); res.end('{"error":"local network only"}'); return; }
    let u; try { u = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400, cors); res.end(); return; }
    const parts = u.pathname.split('/').filter(Boolean).map((x) => decodeURIComponent(x));
    if (!parts.length || parts[0] === 'status') { res.writeHead(200, cors); res.end(JSON.stringify(status)); return; }
    // volume as 0–100 (or 0–1)
    const r = fromPath(parts, (v) => { v = parseFloat(v); return v > 1 ? v / 100 : v; });
    if (r == null) { res.writeHead(404, cors); res.end(JSON.stringify({ error: 'Unknown command', commands: ['/go/<number or name>', '/next', '/prev', '/play', '/pause', '/toggle', '/volume/<0-100>', '/display/<n>/volume/<0-100>', '/display/<n>/audio/<on|off|toggle>', '/status'] })); return; }
    res.writeHead(r ? 200 : 503, cors); res.end(JSON.stringify({ ok: !!r }));
  });
  srv.on('error', () => { httpOk = false; });
  srv.listen(HTTP_PORT, '0.0.0.0', () => { httpOk = true; });

  // OSC (UDP): address, type tags, int32 / float32 / string arguments; bundles are unpacked
  let oscOk = false;
  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  const str = (b, o) => { let e = o; while (e < b.length && b[e] !== 0) e++; return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  function osc(b) {
    if (b.toString('utf8', 0, 8) === '#bundle\0') { let o = 16; while (o + 4 <= b.length) { const n = b.readInt32BE(o); osc(b.subarray(o + 4, o + 4 + n)); o += 4 + n; } return; }
    let [addr, o] = str(b, 0); let tags = ''; if (b[o] === 0x2c) { [tags, o] = str(b, o); tags = tags.slice(1); }
    const args = [];
    for (const t of tags) {
      if (t === 'i') { args.push(b.readInt32BE(o)); o += 4; } else if (t === 'f') { args.push(b.readFloatBE(o)); o += 4; }
      else if (t === 's') { let v; [v, o] = str(b, o); args.push(v); } else if (t === 'T') args.push(1); else if (t === 'F') args.push(0); else break;
    }
    const parts = addr.split('/').filter(Boolean); if (parts[0] === 'stagewall') parts.shift();
    const audio = parts[0] === 'display' && parts[2] === 'audio';
    const needsArg = parts[0] === 'go' || parts[0] === 'volume' || (parts[0] === 'display' && parts[2] === 'volume') || (audio && parts.length === 3);
    if (needsArg && args.length) parts.push(String(args[0]));
    // a button sends 1 when pressed and 0 when let go: act on the press only
    if (['next', 'prev', 'play', 'pause', 'toggle'].includes(parts[0]) && args.length && +args[0] === 0) return;
    if (audio && parts.length === 4 && ['on', 'off', 'toggle'].includes(String(parts[3]).toLowerCase()) && args.length && +args[0] === 0) return;
    fromPath(parts, (v) => { v = parseFloat(v); return v > 1 ? v / 100 : v; });
  }
  udp.on('message', (b, rinfo) => { if (!local(rinfo.address)) return; try { osc(b); } catch (e) {} });
  udp.on('error', () => { oscOk = false; });
  udp.bind(OSC_PORT, () => { oscOk = true; });

  return { close: () => { try { srv.close(); udp.close(); } catch (e) {} } };
};
