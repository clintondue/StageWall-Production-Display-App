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
//                      /stagewall/slides/next  /…/prev  /…/first  /…/last  /stagewall/slides 5   (HTTP: /slides/next  /slides/5)
//                      /stagewall/blackout 1 (or 0) [fade s]   /stagewall/blackout/on|off|toggle [press] [fade s]
//                      /stagewall/master 0.6 [fade s]   (every output's brightness, 0–1 or 0–100)
//   HTTP also          /blackout/on  /blackout/off  /blackout/toggle  /blackout/on/2.5 (fade s)  /master/60  /master/60/2
//   DMX from a lighting desk over Art-Net or sACN (UDP port 5568): five channels, only when switched on in Show Control
//   Art-Net timecode (ArtTimeCode, UDP port 6454), only while Show Control's timecode source is Art-Net
// Off until it is switched on in Production (File ▸ Preferences ▸ Show Control). Only computers on the local network are answered. The page does the work (the same as its buttons).
const http = require('http'), dgram = require('dgram'), os = require('os');
const HTTP_PORT = 47815, OSC_PORT = 47816, ARTNET_PORT = 6454, SACN_PORT = 5568;

// an address of the local network
function local(ip) { ip = String(ip || '').replace(/^::ffff:/, '');
  return ip === '127.0.0.1' || ip === '::1' || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || /^2\./.test(ip) || sameSubnet(ip); }
function sameSubnet(ip) {
  const n = (a) => a.split('.').reduce((x, y) => (x << 8) + (+y), 0) >>> 0;
  for (const l of Object.values(os.networkInterfaces()).flat()) {
    if (!l || l.family !== 'IPv4' || l.internal || !l.netmask) continue;
    try { const m = n(l.netmask); if ((n(l.address) & m) === (n(ip) & m)) return true; } catch (e) {}
  }
  return false;
}

module.exports = function setupControl({ ipcMain, getWin, phone }) {
  let status = { scenario: null, playing: false };
  // switched on in the page (CTL.set.remote); the phone remote has its own key, and Art-Net timecode its own switch
  let on = false, told = false; ipcMain.on('control-remote', (_e, v) => { on = !!v; });
  const refuse = () => { if (!told) told = run('off'); };
  ipcMain.on('control-status', (_e, s) => { status = s || status; });
  ipcMain.handle('control-info', () => ({ http: HTTP_PORT, osc: OSC_PORT, artnet: ARTNET_PORT, ips: myIps(), sacn: SACN_PORT, running: { http: !!httpOk, osc: !!oscOk, artnet: !!art }, artnetError: artErr }));

  function myIps() { return Object.values(os.networkInterfaces()).flat().filter((l) => l && l.family === 'IPv4' && !l.internal).map((l) => l.address); }
  const run = (cmd, arg, extra) => { const w = getWin(); if (!w || w.isDestroyed()) return false; w.webContents.send('control', Object.assign({ cmd, arg }, extra || {})); return true; };

  // a command from a path: go/3, volume/80, display/2/volume/60 …
  function fromPath(parts, num) {
    const [a, b, c, d] = parts;
    if (a === 'go' && b != null) return run('go', b);
    if (['next', 'prev', 'play', 'pause', 'toggle'].includes(a)) return run(a);
    if (a === 'slides' && b != null) {
      if (b === 'next' || b === 'prev' || b === 'first' || b === 'last') return run('slides', b);
      const n = Math.round(parseFloat(b)); return isFinite(n) && n > 0 ? run('slides', n) : null;
    }
    if (a === 'volume' && b != null) { const v = num(b); return isFinite(v) ? run('volume', v) : null; }
    if (a === 'display' && b != null && c === 'volume' && d != null) { const v = num(d); return isFinite(v) ? run('display-volume', v, { display: +b }) : null; }
    if (a === 'blackout' && b != null) {
      const v = audioArg(b); if (v == null) return null;
      const f = fadeArg(c); if (f === false) return null;
      return run('blackout', v, { fade: f });
    }
    if (a === 'master' && b != null) {
      const v = parseFloat(b); if (!isFinite(v) || v < 0) return null;
      const f = fadeArg(c); if (f === false) return null;
      return run('master', Math.min(1, num(b)), { fade: f });
    }
    if (a === 'display' && b != null && c === 'audio' && d != null) {
      const v = audioArg(d); if (v == null) return null;
      return run('display-audio', v, { display: +b });
    }
    return null;
  }
  // a fade time in seconds (none = the default fade), at most 60 s; false = not a time
  function fadeArg(v) { if (v == null || v === '') return null; v = parseFloat(v); return isFinite(v) && v >= 0 ? Math.min(60, v) : false; }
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
  if (phone) phone.setInfo(() => ({ port: HTTP_PORT, ips: myIps(), running: httpOk }));
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    if (!local(req.socket.remoteAddress)) { res.writeHead(403, cors); res.end('{"error":"local network only"}'); return; }
    // a web page from somewhere else, open in a browser on this network, can't control the show. (Buttons, scripts and other programs don't send these)
    const from = req.headers.origin || req.headers.referer, site = req.headers['sec-fetch-site'];
    let own = true; if (from) try { own = new URL(from).host === req.headers.host; } catch (e) { own = false; }
    if (site === 'cross-site' || !own) { res.writeHead(403, { 'Content-Type': 'application/json' }); res.end('{"error":"not from another web page"}'); return; }
    let u, parts; try { u = new URL(req.url, 'http://x'); parts = u.pathname.split('/').filter(Boolean).map((x) => decodeURIComponent(x)); } catch (e) { res.writeHead(400, cors); res.end('{"error":"This address isn\'t written correctly. Write % as %25"}'); return; }
    // the phone remote (phone.js): its volume is always in percent
    if (phone && phone.handle(req, res, parts, () => status, (p) => fromPath(p, (v) => Math.max(0, Math.min(1, (parseFloat(v) || 0) / 100))))) return;
    if (!on) { refuse(); res.writeHead(403, cors); res.end('{"error":"Show control is off. Switch it on in StageWall Production: File, Preferences, Show Control"}'); return; }
    if (!parts.length || parts[0] === 'status') { res.writeHead(200, cors); res.end(JSON.stringify(status)); return; }
    // volume and brightness are always in percent here: 1 is 1 %. (OSC: 0–1)
    const r = fromPath(parts, (v) => parseFloat(v) / 100);
    if (r == null) { res.writeHead(404, cors); res.end(JSON.stringify({ error: 'Unknown command', commands: ['/go/<number or name>', '/next', '/prev', '/play', '/pause', '/toggle', '/slides/<next|prev|first|last|page number>', '/volume/<0-100>', '/display/<n>/volume/<0-100>', '/display/<n>/audio/<on|off|toggle>', '/blackout/<on|off|toggle>[/<fade s>]', '/master/<0-100>[/<fade s>]', '/status'] })); return; }
    res.writeHead(r ? 200 : 503, cors); res.end(JSON.stringify({ ok: !!r }));
  });
  srv.on('error', () => { httpOk = false; });
  srv.listen(HTTP_PORT, '0.0.0.0', () => { httpOk = true; });

  // OSC (UDP): address, type tags, int32 / float32 / string arguments; bundles are unpacked
  let oscOk = false;
  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  const str = (b, o) => { let e = o; while (e < b.length && b[e] !== 0) e++; return [b.toString('utf8', o, e), (e + 4) & ~3]; };
  function osc(b) {
    if (b.toString('utf8', 0, 8) === '#bundle\0') { let o = 16; while (o + 4 <= b.length) { const n = b.readInt32BE(o); if (n < 1 || n > b.length - o - 4) return; osc(b.subarray(o + 4, o + 4 + n)); o += 4 + n; } return; }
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
    if (parts[0] === 'slides') {
      if (parts.length === 1) { if (!args.length) return; parts.push(String(args[0])); }
      else if (args.length && +args[0] === 0) return; // button let go
    }
    if (audio && parts.length === 4 && ['on', 'off', 'toggle'].includes(String(parts[3]).toLowerCase()) && args.length && +args[0] === 0) return;
    // blackout and master: value (or button press) first, then an optional fade time in seconds
    if (parts[0] === 'blackout' || parts[0] === 'master') {
      if (parts.length === 1) { if (!args.length) return; parts.push(String(args[0])); if (args.length > 1) parts.push(String(args[1])); }
      else if (parts[0] === 'blackout' && parts.length === 2 && ['on', 'off', 'toggle'].includes(String(parts[1]).toLowerCase())) {
        if (args.length && +args[0] === 0) return; // button let go
        if (args.length > 1) parts.push(String(args[1]));
      }
      else return;
    }
    fromPath(parts, (v) => { v = parseFloat(v); return v > 1 ? v / 100 : v; });
  }
  udp.on('message', (b, rinfo) => { if (!local(rinfo.address)) return; if (!on) return refuse(); try { osc(b); } catch (e) {} });
  udp.on('error', () => { oscOk = false; });
  udp.bind(OSC_PORT, () => { oscOk = true; });

  // Art-Net timecode: OpCode 0x9700 ("Art-Net\0", OpCode low byte first, then version, two spare bytes, frames,
  // seconds, minutes, hours, type 0 = 24, 1 = 25, 2 = 29.97 drop-frame, 3 = 30). Opened only when chosen, so other
  // Art-Net software on this computer keeps the port otherwise; shared (reuseAddr) with a sender on the same computer.
  let art = null, artErr = '';
  const artPacket = (b) => b.length >= 19 && b.toString('latin1', 0, 8) === 'Art-Net\0' && b[8] === 0x00 && b[9] === 0x97;
  function artOn() {
    if (art) return Promise.resolve({ ok: true });
    return new Promise((resolve) => {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      s.on('message', (b, rinfo) => {
        if (!local(rinfo.address)) return; const d = dmx && dmx.src === 'artnet' && artDmx(b); if (d) return dmxIn(d, rinfo.address);
        if (!tcOn || !artPacket(b)) return;
        const at = Number(process.hrtime.bigint()) / 1e6;
        run('artnet-tc', null, { tc: { f: b[14], s: b[15], m: b[16], h: b[17] & 31, type: b[18] & 3 }, at, from: rinfo.address });
      });
      s.once('error', (e) => { artErr = e.message; try { s.close(); } catch (x) {} art = null; resolve({ ok: false, error: e.message }); });
      s.bind(ARTNET_PORT, () => { art = s; artErr = ''; try { s.setBroadcast(true); } catch (e) {} resolve({ ok: true }); });
    });
  }
  function artOff() { if (art) { try { art.close(); } catch (e) {} art = null; } return Promise.resolve({ ok: true }); }
  let tcOn = false; ipcMain.handle('control-artnet', (_e, on) => { tcOn = !!on; return tcOn || dmx && dmx.src === 'artnet' ? artOn() : artOff(); });

  // DMX: the channels are passed on only when one of them changes. One sender at a time: another one is heard after 2.5 s of silence
  let dmx = null, sacn = null, from = '', heard = 0, was = '';
  const artDmx = (b) => (b.length > 18 && b.toString('latin1', 0, 8) === 'Art-Net\0' && b.readUInt16LE(8) === 0x5000 ? { uni: b[14] | (b[15] & 127) << 8, data: b.subarray(18, 18 + b.readUInt16BE(16)) } : null);
  // (E1.31: root, framing and DMP layer; previews, the end of a stream and other start codes don't count)
  const sacnDmx = (b) => (b.length > 126 && b.toString('latin1', 4, 13) === 'ASC-E1.17' && b.readUInt32BE(18) === 4 && b.readUInt32BE(40) === 2 && !(b[112] & 0xc0) && b[117] === 2 && b[125] === 0 ? { uni: b.readUInt16BE(113), data: b.subarray(126, 125 + b.readUInt16BE(123)) } : null);
  function dmxIn(d, ip) {
    if (d.uni !== dmx.uni) return; const now = Date.now(); if (ip !== from && now - heard < 2500) return;
    const again = ip !== from || now - heard > 2500; from = ip; heard = now;
    const v = Array.from({ length: 5 }, (_, i) => d.data[dmx.addr - 1 + i] ?? null), k = v.join(); // (null: the desk sends fewer channels)
    if (again || k !== was) { was = k; run('dmx', v, { from: ip, first: again }); }
  }
  async function dmxOn(s) {
    const n = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v) || 0)); heard = 0; was = '';
    if (sacn) { try { sacn.close(); } catch (e) {} sacn = null; }
    dmx = s && s.on ? { src: s.src === 'sacn' ? 'sacn' : 'artnet', uni: s.src === 'sacn' ? n(s.uni, 1, 63999) : n(s.uni, 0, 32767), addr: n(s.addr, 1, 508) } : null;
    if (!(dmx && dmx.src === 'artnet') && !tcOn) await artOff();
    if (!dmx) return { ok: true }; if (dmx.src === 'artnet') return artOn();
    return new Promise((resolve) => {
      const k = dgram.createSocket({ type: 'udp4', reuseAddr: true }), group = '239.255.' + (dmx.uni >> 8) + '.' + (dmx.uni & 255);
      k.on('message', (b, r) => { const d = dmx && local(r.address) && sacnDmx(b); if (d) dmxIn(d, r.address); });
      k.on('error', (e) => { try { k.close(); } catch (x) {} if (sacn === k) sacn = null; resolve({ ok: false, error: e.message }); });
      k.bind(SACN_PORT, () => { sacn = k; for (const ip of ['', ...myIps()]) try { k.addMembership(group, ip || undefined); } catch (e) {} resolve({ ok: true }); });
    });
  }
  ipcMain.handle('control-dmx', (_e, s) => dmxOn(s));
  module.exports._test = { artOn: () => { tcOn = true; return artOn(); }, artOff: () => { tcOn = false; return artOff(); }, dmxOn, sacnDmx };

  return { close: () => { try { srv.close(); udp.close(); dmxOn(null); } catch (e) {} } };
};
module.exports.local = local;
