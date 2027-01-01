// Live video streams for a Live input: RTMP (also as a small server, for encoders, phones and OBS to send to) and SRT with MPEG-TS in it.
// Only the picture is taken: H.264, and H.265 or AV1 where the sender uses them. Copyright (C) 2026 Clinton Due.
//   open(address, on) → { close() }     address: rtmp://host/app/key, srt://host:port?streamid=…&latency=ms, srt://:port (waits for a sender), in:name (from the server here)
//   on({ codec, head })  the format, each time it changes        on({ key, ts, data })  one picture, ts in microseconds        on({ end: 'why' })  it is over
//   serve() → { ok, error }: the server on port 1935. A sender uses rtmp://this computer/live/name
const net = require('net'), dgram = require('dgram'), crypto = require('crypto');
const MAX = 32 << 20; // no message or picture is larger

/* ---- what H.264 and H.265 say about themselves ---- */
const hex2 = (n) => n.toString(16).padStart(2, '0');
const avcCodec = (c) => 'avc1.' + hex2(c[1]) + hex2(c[2]) + hex2(c[3]); // (from avcC, or from a sequence parameter set: the same places)
function hevcCodec(p) { // profile, tier and level: 12 bytes
  let c = p.readUInt32BE(1), r = 0; for (let i = 0; i < 32; i++) { r = r * 2 + (c & 1); c >>>= 1; } const k = [...p.subarray(5, 11)]; while (k.length && !k[k.length - 1]) k.pop();
  return `hev1.${['', 'A', 'B', 'C'][p[0] >> 6]}${p[0] & 31}.${r.toString(16)}.${p[0] & 32 ? 'H' : 'L'}${p[11]}${k.map((b) => '.' + b.toString(16)).join('')}`; }
function nals(b) { const L = []; let a = -1; for (let i = b.indexOf('\0\0\x01', 0, 'latin1'); i >= 0; i = b.indexOf('\0\0\x01', i + 3, 'latin1')) { if (a >= 0) L.push(b.subarray(a, i)); a = i + 3; } if (a >= 0) L.push(b.subarray(a)); return L; }

/* ---- RTMP ---- */
const amf = (v) => { if (typeof v === 'number') { const b = Buffer.alloc(9); b.writeDoubleBE(v, 1); return b; } if (typeof v === 'boolean') return Buffer.from([1, +v]); if (v == null) return Buffer.from([5]);
  const s = (t) => { const d = Buffer.from(t), l = Buffer.alloc(2); l.writeUInt16BE(d.length); return Buffer.concat([l, d]); }; if (typeof v === 'string') return Buffer.concat([Buffer.from([2]), s(v)]); return Buffer.concat([Buffer.from([3]), ...Object.entries(v).flatMap(([k, x]) => [s(k), amf(x)]), Buffer.from([0, 0, 9])]); };
function unamf(b) { let p = 0; const str = (n) => { const l = n === 4 ? b.readUInt32BE(p) : b.readUInt16BE(p); p += n + l; return b.toString('utf8', p - l, p); };
  const one = (deep) => { if (deep > 8) throw new Error('too deep'); const t = b[p++]; if (t === 0) { p += 8; return b.readDoubleBE(p - 8); } if (t === 1) return !!b[p++]; if (t === 2) return str(2); if (t === 12) return str(4); if (t === 3 || t === 8) { if (t === 8) p += 4; const o = {}; while (p + 3 <= b.length) { const k = str(2); if (!k && b[p] === 9) { p++; break; } o[k] = one(deep + 1); } return o; }
    if (t === 10) { const n = b.readUInt32BE(p); p += 4; const L = []; for (let i = 0; i < n && p < b.length; i++) L.push(one(deep + 1)); return L; } if (t === 11) { p += 10; return b.readDoubleBE(p - 10); } if (t === 5 || t === 6) return null; throw new Error('an unknown value'); };
  const L = []; while (p < b.length) L.push(one(0)); return L; }
// one connection, either side of it: hands over whole messages
class Rtmp {
  constructor(s, client, on, over) {
    Object.assign(this, { s, on, chunk: 128, got: 0, told: 0, win: 2500000, H: new Map(), buf: Buffer.alloc(0), step: 0, client }); s.setNoDelay(true); s.setTimeout(20000, () => s.destroy(new Error('nothing comes any more')));
    const first = Buffer.alloc(1537); first[0] = 3; crypto.randomFillSync(first, 9); this.mine = first; if (client) s.write(first);
    s.on('data', (d) => { try { this.feed(d); } catch (e) { s.destroy(e); } }); s.on('error', (e) => { this.why = e.message; }); s.on('close', () => over(this.why || 'the other side closed it')); }
  feed(d) {
    this.got += d.length; if (this.got - this.told > this.win / 2) { this.told = this.got; const a = Buffer.alloc(4); a.writeUInt32BE(this.got % 2 ** 32); this.send(3, 0, a, 2); } this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    if (this.step === 0) { if (this.buf.length < 1537) return; if (this.buf[0] !== 3) throw new Error('this isn\'t RTMP'); const theirs = this.buf.subarray(1, 1537); if (!this.client) this.s.write(Buffer.concat([this.mine, theirs])); else this.s.write(theirs); this.buf = this.buf.subarray(1537); this.step = 1; }
    if (this.step === 1) { if (this.buf.length < 1536) return; this.buf = this.buf.subarray(1536); this.step = 2; if (this.client) this.on({ open: 1 }); }
    while (this.piece()); }
  piece() {
    const b = this.buf; if (!b.length) return false; let p = 1, id = b[0] & 63; const f = b[0] >> 6; if (id < 2) { if (b.length < 3) return false; id = id ? b.readUInt16LE(1) + 64 : b[1] + 64; p = b[0] & 1 ? 3 : 2; }
    const n = [11, 7, 3, 0][f]; if (b.length < p + n) return false; let h = this.H.get(id); if (!h) { if (f || this.H.size > 64) throw new Error('damaged'); h = { ts: 0, by: 0, len: 0, type: 0, sid: 0, parts: null, have: 0, far: false }; this.H.set(id, h); }
    let t = f < 3 ? b.readUIntBE(p, 3) : h.by, len = h.len, type = h.type, sid = h.sid; if (f < 2) { len = b.readUIntBE(p + 3, 3); type = b[p + 6]; } if (f === 0) sid = b.readUInt32LE(p + 7); p += n; const far = f < 3 ? t === 0xffffff : h.far; if (far) { if (b.length < p + 4) return false; t = b.readUInt32BE(p); p += 4; }
    if (len > MAX) throw new Error('a message that is too long'); const start = !h.parts, take = Math.min(this.chunk, len - (start ? 0 : h.have)); if (b.length < p + take) return false;
    if (start) { h.ts = f === 0 ? t : h.ts + t; h.by = f === 0 ? 0 : t; Object.assign(h, { len, type, sid, far, parts: [], have: 0 }); } h.parts.push(Buffer.from(b.subarray(p, p + take))); h.have += take; this.buf = b.subarray(p + take);
    if (h.have >= h.len) { const d = h.parts.length === 1 ? h.parts[0] : Buffer.concat(h.parts); h.parts = null; this.message(h.type, h.sid, h.ts >>> 0, d); } return true; }
  message(type, sid, ts, d) {
    if (type === 1) this.chunk = Math.max(1, Math.min(MAX, d.readUInt32BE(0) & 0x7fffffff)); else if (type === 5) this.win = d.readUInt32BE(0) || this.win; else if (type === 4) { if (d.readUInt16BE(0) === 6) { const r = Buffer.from(d); r.writeUInt16BE(7, 0); this.send(4, 0, r, 2); } }
    else if (type === 20 || type === 17) this.on({ cmd: unamf(type === 17 ? d.subarray(1) : d), sid }); else if (type === 9 && d.length > 5) this.on({ video: d, ts }); }
  send(type, sid, d, cs = 3, ts = 0) { // in pieces of 4096 once that has been said
    const N = this.out || 128, far = ts >= 0xffffff, h = Buffer.alloc(far ? 16 : 12); h[0] = cs; h.writeUIntBE(far ? 0xffffff : ts, 1, 3); h.writeUIntBE(d.length, 4, 3); h[7] = type; h.writeUInt32LE(sid, 8); if (far) h.writeUInt32BE(ts, 12); const L = [h];
    for (let o = 0; o < d.length || !o; o += N) { if (o) L.push(far ? Buffer.concat([Buffer.from([0xc0 | cs]), h.subarray(12)]) : Buffer.from([0xc0 | cs])); L.push(d.subarray(o, o + N)); } if (!this.s.destroyed) this.s.write(Buffer.concat(L)); }
  larger() { const b = Buffer.alloc(4); b.writeUInt32BE(4096); this.send(1, 0, b, 2); this.out = 4096; }
  call(sid, ...v) { this.send(20, sid, Buffer.concat(v.map(amf))); }
}
// a picture as RTMP carries it: the usual H.264 kind, and the newer one with four letters
function flv(on) { let codec = ''; const set = (c, head) => { codec = c; on({ codec: c, head: Buffer.from(head) }); };
  return (d, ts) => { const wide = d[0] & 128, key = (d[0] >> 4 & 7) === 1; let kind, t, p;
    if (wide) { kind = d.toString('latin1', 1, 5); t = d[0] & 15; p = 5; } else { if ((d[0] & 15) !== 7) return ((d[0] & 15) === 12 ? 'H.265 in the old way' : 'its video format'); kind = 'avc1'; t = d[1]; p = 2; }
    if (t === 0) { const c = d.subarray(wide ? 5 : 5); if (kind === 'avc1' && c.length > 6) set(avcCodec(c), c); else if (kind === 'hvc1' && c.length > 22) set(hevcCodec(c.subarray(1, 13)), c); else if (kind === 'av01' && c.length > 3) set(`av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, '0')}M.${c[2] & 64 ? '10' : '08'}`, c); else return 'its video format'; return; }
    if (t !== 1 && !(wide && t === 3) || !codec) return; let cts = 0; if (!wide || t === 1 && kind !== 'av01') { cts = d.readIntBE(p, 3); p += 3; } if (p < d.length) on({ key, ts: (ts + cts) * 1000, data: d.subarray(p) }); }; }
function pull(u, on) {
  const P = u.pathname.split('/').filter(Boolean), key = decodeURIComponent(P.pop() || '') + u.search, app = P.join('/') || 'live', tc = `rtmp://${u.host}/${app}`; if (!key) { on({ end: 'the address has no stream name' }); return { close() {} }; } let done = false; const take = flv(on), end = (w) => { if (!done) { done = true; on({ end: w }); } };
  const s = net.connect(+u.port || 1935, u.hostname.replace(/^\[|\]$/g, '')), c = new Rtmp(s, true, (m) => {
    if (m.open) { c.larger(); c.call(0, 'connect', 1, { app, flashVer: 'LNX 9,0,124,2', tcUrl: tc, fpad: false, capabilities: 15, audioCodecs: 4071, videoCodecs: 252, videoFunction: 1, fourCcList: null }); return; }
    if (m.video) { const why = take(m.video, m.ts); if (why) { end(why + ' isn\'t supported'); s.destroy(); } return; } const [n, id, , info] = m.cmd || [];
    if (n === '_result' && id === 1) c.call(0, 'createStream', 2, null); else if (n === '_result' && id === 2) { c.call(info || 1, 'play', 3, null, key, -2); const b = Buffer.alloc(10); b.writeUInt16BE(3, 0); b.writeUInt32BE(info || 1, 2); b.writeUInt32BE(300, 6); c.send(4, 0, b, 2); }
    else if (n === '_error' || n === 'onStatus' && info && (info.level === 'error' || /Unpublish|Play\.Stop|Complete/.test(info.code))) { end(String(info && (info.description || info.code) || 'refused').slice(0, 120)); s.destroy(); }
  }, end); return { close() { done = true; s.destroy(); } }; }

/* the server: whoever sends under a name, and whoever watches that name */
const LIVE = new Map(); let srv = null, bad = ''; // name → { head, meta, from, to: Set of functions(message) }
const room = (n) => { let r = LIVE.get(n); if (!r) LIVE.set(n, r = { head: null, from: null, to: new Set() }); return r; }, tidy = (n) => { const r = LIVE.get(n); if (r && !r.from && !r.to.size) LIVE.delete(n); };
const isHead = (d) => (d[0] & 128 ? (d[0] & 15) === 0 : (d[0] & 15) === 7 && d[1] === 0);
function serve(local = () => true) {
  if (srv) return Promise.resolve({ ok: !bad, error: bad }); return new Promise((yes) => {
    srv = net.createServer((s) => { if (!local(s.remoteAddress) || srv.n > 40) return s.destroy(); srv.n = (srv.n || 0) + 1; s.on('close', () => { if (srv) srv.n--; }); let send = '', watch = '', out = null;
      const c = new Rtmp(s, false, (m) => {
        if (m.video) { const r = send && LIVE.get(send); if (!r || r.from !== c) return; if (isHead(m.video)) r.head = m.video; for (const f of r.to) f(m); return; }
        const [n, id, , a] = m.cmd || [], name = (v) => String(v || '').split('?')[0].slice(0, 100), say = (code, t, level = 'status') => c.call(m.sid, 'onStatus', 0, null, { level, code, description: t });
        if (n === 'connect') { const b = Buffer.alloc(4); b.writeUInt32BE(2500000); c.send(5, 0, b, 2); c.send(6, 0, Buffer.concat([b, Buffer.from([2])]), 2); c.larger(); c.call(0, '_result', id, { fmsVer: 'FMS/3,0,1,123', capabilities: 31 }, { level: 'status', code: 'NetConnection.Connect.Success', description: 'ok', objectEncoding: 0 }); }
        else if (n === 'createStream') c.call(0, '_result', id, null, 1);
        else if (n === 'publish') { const r = room(name(a)); if (r.from && r.from !== c) { say('NetStream.Publish.BadName', 'This name is in use', 'error'); tidy(name(a)); return; } send = name(a); r.from = c; r.head = null; say('NetStream.Publish.Start', 'ok'); }
        else if (n === 'play') { watch = name(a); const r = room(watch), sid = m.sid || 1; let ready = false; say('NetStream.Play.Start', 'ok'); const put = (v) => c.send(9, sid, v.video, 6, v.ts || 0); out = (v) => { if (s.writableLength > 8e6) return s.destroy(); if (isHead(v.video)) { put(v); return; } if (!ready && (v.video[0] >> 4 & 7) !== 1) return; ready = true; put(v); }; out.gone = () => { say('NetStream.Play.UnpublishNotify', 'The sender has stopped'); s.end(); }; if (r.head) put({ video: r.head }); r.to.add(out); s.setTimeout(0); }
        else if (n === 'deleteStream' || n === 'closeStream' || n === 'FCUnpublish') { if (send) s.end(); }
      }, () => { if (send && LIVE.get(send)?.from === c) { const r = LIVE.get(send); r.from = r.head = null; for (const f of [...r.to]) if (f.gone) f.gone(); tidy(send); } if (watch) { LIVE.get(watch)?.to.delete(out); tidy(watch); } }); });
    srv.on('error', (e) => { bad = e.code === 'EADDRINUSE' ? 'another program uses port 1935' : e.message; try { srv.close(); } catch (x) {} srv = null; yes({ ok: false, error: bad }); }); srv.listen(1935, () => { bad = ''; yes({ ok: true }); }); }); }
const stop = () => { if (!srv) return; const s = srv; srv = null; s.close(); for (const r of LIVE.values()) if (r.from) r.from.s.destroy(); };
// from the server in this program
function inside(name, on) { let take = flv(on); const r = room(name), f = (m) => take(m.video, m.ts); f.gone = () => on({ end: 'the sender has stopped' }); r.to.add(f); if (r.head) take(r.head, 0); return { close() { r.to.delete(f); tidy(name); } }; }

/* ---- MPEG-TS: the first video in it ---- */
function ts(on) { let rest = Buffer.alloc(0), pmt = -1, vid = -1, kind = 0, pes = null, size = 0, codec = '';
  const picture = () => { if (!pes) return; const b = Buffer.concat(pes); pes = null; if (b.length < 14 || b[0] || b[1] || b[2] !== 1) return; const at = 9 + b[8]; let t = 0; if (b[7] & 128) t = ((b[9] & 14) * 2 ** 29) + ((b.readUInt16BE(10) >> 1) * 2 ** 15) + (b.readUInt16BE(12) >> 1); const d = b.subarray(at); if (!d.length) return; let key = false, c = '';
    for (const n of nals(d)) { if (kind === 0x1b) { const y = n[0] & 31; if (y === 5) key = true; if (y === 7 && n.length > 4) c = avcCodec(n); } else { const y = n[0] >> 1 & 63; if (y > 15 && y < 24) key = true; if (y === 33 && n.length > 16) c = hevcCodec(n.subarray(3, 15)); } }
    if (c && c !== codec) { codec = c; on({ codec: c, head: null }); } if (codec) on({ key, ts: Math.round(t * 1000 / 90), data: d }); };
  const packet = (p) => { const pid = p.readUInt16BE(1) & 8191, start = p[1] & 64, af = p[3] >> 4 & 3; if (!(af & 1)) return; let o = 4; if (af & 2) o += 1 + p[4]; if (o >= 188) return; if (pid === 0 || pid === pmt) { if (!start) return; o += 1 + p[o]; if (o + 12 > 188) return; const len = (p.readUInt16BE(o + 1) & 4095) + o + 3 - 4, e = Math.min(188, len);
      if (pid === 0) { for (let q = o + 8; q + 4 <= e; q += 4) if (p.readUInt16BE(q)) { pmt = p.readUInt16BE(q + 2) & 8191; break; } } else { let q = o + 12 + (p.readUInt16BE(o + 10) & 4095), found = -1, k = 0; for (; q + 5 <= e; q += 5 + (p.readUInt16BE(q + 3) & 4095)) if (found < 0 && (p[q] === 0x1b || p[q] === 0x24)) { found = p.readUInt16BE(q + 1) & 8191; k = p[q]; } if (found >= 0 && found !== vid) { vid = found; kind = k; pes = null; codec = ''; } } return; }
    if (pid !== vid) return; if (start) { picture(); pes = []; size = 0; } if (pes) { const d = p.subarray(o); size += d.length; if (size > MAX) { pes = null; return; } pes.push(Buffer.from(d)); } };
  return (d) => { let b = rest.length ? Buffer.concat([rest, d]) : d, p = 0; while (p + 188 <= b.length) { if (b[p] !== 0x47) { p++; continue; } packet(b.subarray(p, p + 188)); p += 188; } rest = Buffer.from(b.subarray(p)); }; }

/* ---- SRT, live mode, receiving: numbered packets over UDP; what is missing is asked for again, and after the latency it is given up ---- */
const S31 = 0x7fffffff, ahead = (a, b) => { const d = (a - b) & S31; return d > 0x3fffffff ? d - 0x80000000 : d; }; // how far a lies in front of b
function srt(u, on) {
  const host = u.hostname.replace(/^\[|\]$/g, ''), port = +u.port, q = u.searchParams, lat = Math.max(20, Math.min(8000, +q.get('latency') || 200)), sid = q.get('streamid') || '', listen = host === '0.0.0.0' || q.get('mode') === 'listener'; if (!port) { on({ end: 'the address has no port' }); return { close() {} }; }
  const s = dgram.createSocket({ type: host.includes(':') ? 'udp6' : 'udp4', reuseAddr: false }), me = crypto.randomInt(1, 2 ** 30), t0 = process.hrtime.bigint(), us = () => Number((process.hrtime.bigint() - t0) / 1000n) >>> 0; let to = null, them = 0, up = false, next = 0, high = 0, B = new Map(), lost = new Map(), seen = Date.now(), ackNo = 0, acked = -1, done = false, cookie = 0, tries = 0, rtt = 50000, sentAck = new Map(), old = 0;
  const feed = ts(on), end = (w) => { if (done) return; done = true; clearInterval(beat); try { s.close(); } catch (e) {} if (w) on({ end: w }); };
  const ctl = (type, info, body = Buffer.alloc(4), id = them, a = to) => { if (!a || done) return; const h = Buffer.alloc(16); h.writeUInt16BE(0x8000 | type, 0); h.writeUInt32BE(info >>> 0, 4); h.writeUInt32BE(us(), 8); h.writeUInt32BE(id, 12); s.send(Buffer.concat([h, body]), a.port, a.address, () => {}); };
  const hello = (ver, ext, isn, type, ck, more) => { const b = Buffer.alloc(48); b.writeUInt32BE(ver, 0); b.writeUInt16BE(ext, 6); b.writeUInt32BE(isn, 8); b.writeUInt32BE(1500, 12); b.writeUInt32BE(8192, 16); b.writeUInt32BE(type >>> 0, 20); b.writeUInt32BE(me, 24); b.writeUInt32BE(ck >>> 0, 28); if (to && /^[\d.]+$/.test(to.address)) to.address.split('.').forEach((v, i) => { b[32 + 3 - i] = +v; }); return more ? Buffer.concat([b, more]) : b; };
  const ext = (type, d) => { const h = Buffer.alloc(4); h.writeUInt16BE(type, 0); h.writeUInt16BE(d.length / 4, 2); return Buffer.concat([h, d]); }, caps = (type) => { const d = Buffer.alloc(12); d.writeUInt32BE(0x010500, 0); d.writeUInt32BE(0xbf & ~4, 4); d.writeUInt16BE(lat, 8); d.writeUInt16BE(lat, 10); return ext(type, d); };
  const name = () => { const d = Buffer.alloc(Math.ceil(Buffer.byteLength(sid) / 4) * 4); d.write(sid); for (let i = 0; i < d.length; i += 4) d.subarray(i, i + 4).reverse(); return ext(5, d); };
  const ask = () => { if (!cookie) ctl(0, 0, hello(4, 2, isn0, 1, 0), 0); else ctl(0, 0, hello(5, sid ? 5 : 1, isn0, -1, cookie, sid ? Buffer.concat([caps(1), name()]) : caps(1)), 0); }, isn0 = crypto.randomInt(0, S31);
  const begin = (isn) => { up = true; next = high = isn; seen = Date.now(); };
  const shake = (b, r) => { if (b.length < 64) return; const c = b.subarray(16), ver = c.readUInt32BE(0), isn = c.readUInt32BE(8) & S31, type = c.readInt32BE(20), peer = c.readUInt32BE(24), ck = c.readUInt32BE(28);
    for (let p = 48; p + 4 <= c.length; p += 4 + 4 * c.readUInt16BE(p + 2)) if (c.readUInt16BE(p) === 3 || c.readUInt16BE(p) === 4) return end('it is encrypted: switch the passphrase off at the sender');
    if (!listen) { if (up) return; if (type >= 1000) return end('the sender refused it' + (type === 1003 || type === 1010 || type === 1011 ? ': it wants a passphrase' : ' (' + type + ')')); if (type === 1) { cookie = ck || 1; ask(); } else if (type === -1) { them = peer; begin(isn); } return; }
    if (up && (r.address !== to.address || r.port !== to.port)) return; // (one sender at a time)
    const bake = crypto.createHash('sha256').update(me + r.address + r.port).digest().readUInt32BE(0) | 1; to = r; them = peer; if (type === 1) return ctl(0, 0, hello(5, 0x4a17, isn, 1, bake)); if (type === -1 && ck === bake >>> 0 && ver === 5) { ctl(0, 0, hello(5, 1, isn, -1, bake, caps(2))); if (!up) begin(isn); } };
  const flow = () => { for (;;) { const d = B.get(next); if (d) { B.delete(next); lost.delete(next); next = (next + 1) & S31; feed(d); continue; } return; } };
  s.on('message', (b, r) => { if (done || b.length < 16 || to && !listen && r.port !== to.port) return; const word = b.readUInt32BE(0);
    try { if (word & 0x80000000) { const t = word >>> 16 & 0x7fff; if (t === 0) return shake(b, r); if (!up || b.readUInt32BE(12) !== me) return; seen = Date.now(); if (t === 5) return end('the sender has stopped'); if (t === 6) { const a = sentAck.get(b.readUInt32BE(4)); if (a) { rtt = Math.round(rtt * .875 + (us() - a) * .125); sentAck.clear(); } } if (t === 1) ctl(1, 0); return; }
      if (!up || b.readUInt32BE(12) !== me) return; seen = Date.now(); if (b[4] >> 3 & 3) return end('it is encrypted: switch the passphrase off at the sender'); const n = word, d = ahead(n, next); if (d < 0 || d > 20000 || B.has(n)) return; B.set(n, Buffer.from(b.subarray(16)));
      const gap = ahead(n, high); if (gap > 0) { const L = []; for (let i = 0; i < gap; i++) { const m = (high + i) & S31; if (!lost.has(m)) lost.set(m, { at: seen, asked: seen }); L.push(m); } nak(L); } if (gap >= 0) high = (n + 1) & S31; lost.delete(n); flow(); } catch (e) { /* (a damaged packet) */ } });
  const nak = (L) => { const w = []; for (let i = 0; i < L.length && w.length < 300;) { let j = i; while (j + 1 < L.length && L[j + 1] === ((L[j] + 1) & S31)) j++; if (j > i) w.push((L[i] | 0x80000000) >>> 0, L[j]); else w.push(L[i]); i = j + 1; } const b = Buffer.alloc(w.length * 4); w.forEach((v, i) => b.writeUInt32BE(v, i * 4)); if (w.length) ctl(3, 0, b); };
  const beat = setInterval(() => { const now = Date.now(); if (!up) { if (!listen && now - old > 250) { old = now; if (++tries > 24) return end('nobody answers there'); ask(); } return; } if (now - seen > 5000) return end('nothing comes any more');
    // what didn't come in time is left out
    const f = lost.get(next); if (f && now - f.at > lat) { while (lost.has(next) && now - lost.get(next).at > lat) { lost.delete(next); next = (next + 1) & S31; } flow(); } const L = []; for (const [n, x] of lost) if (now - x.asked > Math.max(20, rtt / 1000 * 1.5)) { x.asked = now; L.push(n); } if (L.length) nak(L);
    if (next !== acked || now - old > 300) { old = now; acked = next; ackNo++; if (sentAck.size > 50) sentAck.clear(); sentAck.set(ackNo, us()); const a = Buffer.alloc(28); [next, rtt, rtt >> 1, Math.max(2, 8192 - B.size), 0, 0, 0].forEach((v, i) => a.writeUInt32BE(v >>> 0, i * 4)); ctl(2, ackNo, a); } }, 10);
  s.on('error', (e) => end(e.code === 'EADDRINUSE' ? 'another program uses port ' + port : e.message)); if (listen) s.bind(port); else require('dns').lookup(host, (e, address) => { if (done) return; if (e) return end('this address isn\'t known'); to = { address, port }; s.bind(0, () => { try { s.setRecvBufferSize(4 << 20); } catch (x) {} ask(); old = Date.now(); }); });
  return { close() { if (up) ctl(5, 0); up = false; setTimeout(() => end(), 20); } }; }

function open(a, on) { try { if (a.startsWith('in:')) return inside(a.slice(3), on); const u = new URL(a.trim().replace(/^(srt:\/\/):/i, '$10.0.0.0:')); if (/^srt:/i.test(a)) return srt(u, on); if (/^rtmp:/i.test(a)) return pull(u, on); } catch (e) { /* below */ } on({ end: 'this address isn\'t written correctly' }); return { close() {} }; }
module.exports = { open, serve, stop, names: () => [...LIVE].filter(([, r]) => r.from).map(([n]) => n), _ts: ts };
