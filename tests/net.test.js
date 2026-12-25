// The network between Production and StageWall Display (chromium/net.js), both for real on this computer without their windows: who may command
// a display computer, downloads that are cut, and what a display computer reports.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), net = require('net'), crypto = require('crypto'), Module = require('module');
const { ROOT, ok, done, wait } = require('./lib'), PAIR = require(path.join(ROOT, 'chromium', 'pair.js')), GET = require(path.join(ROOT, 'chromium', 'transfer.js'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-net-')); process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const load = Module._load; Module._load = function (r) { return r === 'electron' ? { screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ id: 1 }) }, desktopCapturer: {} } : load.apply(this, arguments); };
process.env.STAGEWALL_TEST_APART = '1';
const setup = require(path.join(ROOT, 'chromium', 'net.js')), { plain } = setup;
function start(name, locked) {
  const H = {}, L = {}, out = [], dir = path.join(TMP, name); fs.mkdirSync(dir, { recursive: true });
  const win = { isDestroyed: () => false, webContents: { send: (c, m) => out.push([c, m]) } };
  const cfg = setup({ app: { getPath: () => dir, getVersion: () => '1', getName: () => name, on() {}, relaunch() { out.push(['relaunch']); }, exit() {} }, ipcMain: { handle: (c, f) => { H[c] = f; }, on: (c, f) => { L[c] = f; } }, getWin: () => win, BrowserWindow: {}, locked, screenAway() {}, screenBack() {}, project: () => null });
  return { cfg, out, dir, call: (c, ...a) => H[c](null, ...a), send: (c, ...a) => L[c](null, ...a), got: (c) => out.filter((x) => x[0] === c).map((x) => x[1]) };
}
const D = 47812, req = (method, p, body, head = {}) => new Promise((res) => { const r = http.request({ host: '127.0.0.1', port: D, path: p, method, headers: Object.assign(body ? { 'Content-Length': Buffer.byteLength(body) } : {}, head) }, (x) => { let b = ''; x.on('data', (d) => { b += d; }); x.on('end', () => { let j = {}; try { j = JSON.parse(b); } catch (e) {} res({ code: x.statusCode, j }); }); }); r.on('error', (e) => res({ code: 0, j: { error: e.message } })); r.end(body); });
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = await f(); if (v) return v; await wait(100); } return false; };
(async () => {
  const prod = start('prod', false), disp = start('disp', true), stranger = PAIR.keys(path.join(TMP, 'stranger.json')), me = prod.cfg.id;
  // signed as somebody: what a laptop on the show network can send
  const ask = async (k, what, more = {}, o = {}) => { const n = (await req('GET', '/nonce')).j, nonce = o.nonce || n.n, body = JSON.stringify(Object.assign({ id: me, name: 'x', port: 47810, pub: k.pub, nonce }, typeof more === 'function' ? more(n) : more)); return Object.assign(await req('POST', '/' + what, body, { 'X-StageWall-Sign': PAIR.sign(k, what, o.host || '127.0.0.1', nonce, body) }), { nonce, body }); };
  const id = await until(async () => (await prod.call('dir-found')).map((x) => x.id)[0]); ok('Production sees the display computer', id === disp.cfg.id);
  console.log('Who may command a display computer:');
  ok('Production adds it', (await prod.call('dir-adopt', id)).ok === true && disp.got('disp-connect').length === 1); disp.send('disp-state', { id: me, name: 'Main' });
  const mine = PAIR.keys(path.join(prod.dir, 'pair-key.json'));
  for (const what of ['update', 'power/relaunch', 'power/shutdown', 'session', 'release']) { const a = await req('POST', '/' + what, JSON.stringify({ id: me, name: 'x', port: 1 })), b = await ask(stranger, what); ok(`${what}: its copied id isn't enough, nor another key`, a.code === 403 && b.code === 403, [a, b]); }
  ok('nothing happened', !disp.got('disp-power').length && !disp.got('disp-release').length);
  { const b = await ask(stranger, 'connect'); ok('in use without a password: nobody else can take it', b.code === 409 && disp.got('disp-connect').length === 1, b); }
  { const s = await ask(mine, 'session'); ok('its own Production can', s.code === 200 && /^[0-9a-f]{48}$/.test(s.j.t)); const again = await req('POST', '/session', s.body, { 'X-StageWall-Sign': PAIR.sign(mine, 'session', '127.0.0.1', s.nonce, s.body) }); ok('the same request a second time is refused', again.code === 403, again);
    const far = await ask(mine, 'session', {}, { host: '10.0.0.9' }); ok('a request that was meant for another computer is refused', far.code === 403, far);
    const n = (await req('GET', '/nonce')).j.n, body = JSON.stringify({ id: me, pub: mine.pub, nonce: n }), ch = await req('POST', '/power/shutdown', body, { 'X-StageWall-Sign': PAIR.sign(mine, 'session', '127.0.0.1', n, body) }); ok('and one signed for something else', ch.code === 403, ch);
    ok('screen and mouse need the pass, not the id', (await req('GET', '/displays?dir=' + me)).code === 403 && (await req('GET', '/screen.mjpg?dir=' + me)).code === 403 && (await req('POST', '/input', JSON.stringify({ dir: me, ev: [] }))).code === 403 && (await req('GET', '/displays?dir=' + s.j.t)).code === 200 && (await req('POST', '/input', JSON.stringify({ dir: s.j.t, ev: [] }))).code === 200); }
  ok('no key or pass in what it tells everyone', !/priv|pub|trust|owner|sess/i.test(JSON.stringify((await req('GET', '/info')).j)));
  ok('it knows its Production again', await disp.call('disp-check', 'http://127.0.0.1:47810') === true);
  { const fake = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); r.end(JSON.stringify({ id: me, name: 'Main', pub: stranger.pub, sig: PAIR.sign(stranger, 'who', u.searchParams.get('h'), u.searchParams.get('n'), me) })); }); await new Promise((r) => fake.listen(0, '127.0.0.1', r)); ok('and doesn\'t follow a computer that only has its id', await disp.call('disp-check', 'http://127.0.0.1:' + fake.address().port) === false); fake.close(); }
  console.log('With a show network password:');
  await disp.call('disp-set-pass', 'open sesame'); { const a = await ask(stranger, 'connect'), b = await ask(stranger, 'connect', (n) => ({ proof: PAIR.passProof(n.n, PAIR.passHash(n.salt, 'guess')) })); ok('no password, or a wrong one: refused, and asked for', a.code === 403 && a.j.need === 'password' && b.code === 403, [a, b]); }
  { const backup = PAIR.keys(path.join(TMP, 'backup.json')), t = await ask(backup, 'trust', (n) => ({ proof: PAIR.passProof(n.n, PAIR.passHash(n.salt, 'open sesame')) })), c = await ask(backup, 'connect'); ok('a backup that gave it ahead takes over without being asked', t.code === 200 && c.code === 200, [t, c]); ok('the main one can add it again, with the password', (await prod.call('dir-adopt', id)).needPass === true && (await prod.call('dir-adopt', id, 'wrong')).wrong === true && (await prod.call('dir-adopt', id, 'open sesame')).ok === true); ok('and is asked only once', (await ask(backup, 'connect')).code === 200 && (await prod.call('dir-adopt', id)).ok === true); }
  console.log('Updating:');
  { const r = await ask(mine, 'update', { man: 'f'.repeat(64) }); await until(() => disp.got('disp-error').some((m) => /Update failed/.test(m)), 15000); ok('a list of files that isn\'t the signed one isn\'t installed', r.code === 200 && !disp.got('relaunch').length && !fs.existsSync(path.join(disp.dir, 'app-update')), disp.got('disp-error')); }
  ok('Production\'s own update installs', (await prod.call('dir-update', id)).ok && await until(() => disp.out.some((x) => x[0] === 'relaunch'), 20000), disp.got('disp-error').slice(-2)); // (the same build: it only starts again)
  console.log('Downloads:');
  const data = crypto.randomBytes(3e6), h = PAIR.sha(data); let hits = 0, mode = 'cut';
  const bad = http.createServer((q, r) => { hits++; r.writeHead(200, { 'Content-Length': data.length }); if (mode === 'cut' && hits < 3) { r.write(data.subarray(0, 1e6)); setTimeout(() => r.socket.destroy(), 50); } else if (mode === 'dead') { r.write(data.subarray(0, 1e6)); setTimeout(() => r.socket.destroy(), 20); } else if (mode === 'quiet') r.write(data.subarray(0, 1e6)); else r.end(data); }); await new Promise((r) => bad.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + bad.address().port;
  { const r = await Promise.race([disp.call('disp-fetch', { base, files: [{ h, name: 'clip.mov', size: data.length }] }), wait(20000)]); ok('cut twice in the middle: tried again, and complete', r && r.ok && hits === 3 && fs.readFileSync(path.join(disp.dir, 'media-cache', h)).equals(data), r); const p = disp.got('disp-progress').pop(); ok('its progress ends at exactly 100 %', p.bytes === data.length, p); }
  { hits = 0; mode = 'dead'; const h2 = 'a'.repeat(64), r = await Promise.race([disp.call('disp-fetch', { base, files: [{ h: h2, name: 'other.mov', size: data.length }] }), wait(20000)]); ok('cut every time: it ends and says so, and the next show can load', r && !r.ok && r.failed[0] === 'other.mov' && !fs.readdirSync(path.join(disp.dir, 'media-cache')).some((x) => /part/.test(x)), r); }
  { mode = 'quiet'; const t = Date.now(), e = await GET.get(base + '/x', path.join(TMP, 'q'), { quiet: 700, tries: 1 }).then(() => null, (x) => x); ok('a connection that goes quiet ends too', e && Date.now() - t < 3000, e && e.message); }
  { mode = 'ok'; const e = await GET.get(base + '/x', fs.existsSync('/dev/full') ? path.join(TMP, 'none', 'x') : path.join(TMP, 'none', 'x'), { tries: 1 }).then(() => null, (x) => x); ok('a drive that can\'t be written ends with an error', e && e.code === 'ENOENT', e); }
  bad.close();
  console.log('What another computer reports:');
  { const s = plain({ displays: [{ id: '1', label: 'Bob\'s <img src=x onerror=alert(1)>', hz: '60<script>', rates: ['50', '<b>'], width: '1920' }], fps: '<img>', name: 'a"b' }); ok('numbers are numbers, and text has no markup', s.displays[0].hz === 60 && s.displays[0].rates[0] === 50 && s.displays[0].rates[1] === null && s.displays[0].width === 1920 && s.fps === null && !/[<>"]/.test(s.displays[0].label + s.name) && s.displays[0].label.startsWith('Bob\'s'), s); }
  done('network');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
