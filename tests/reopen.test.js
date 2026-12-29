// The page's own code with the real player.js and an engine that only pretends: a layer that goes off and comes back while its presentation is still
// opening (the first opening closed the second one: "the presentation player stopped"), and an engine that stops. Needs Linux or a Mac
const fs = require('fs'), os = require('os'), path = require('path'), { ok, done, wait, html, cut, sandbox } = require('./lib');
if (process.platform === 'win32') { console.log('skipped on Windows'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-reopen-')), how = path.join(dir, 'how'); fs.mkdirSync(path.join(dir, 'bin'));
fs.mkdirSync(path.join(dir, process.platform === 'darwin' ? 'program/LibreOfficeDev.app/Contents/Resources' : 'program/program'), { recursive: true });
// open after 400 ms; "early" stops before that, "late" 300 ms after it, "start" when its slide show has to begin
fs.writeFileSync(path.join(dir, 'bin', 'dsoffice'), `#!${process.execPath}
const how = require('fs').readFileSync(${JSON.stringify(how)}, 'utf8'), die = () => process.stderr.write('{"error":"no memory"}', () => process.exit(3)); let skip = +process.argv[process.argv.indexOf('--input-bytes') + 1];
process.stdin.on('data', (x) => { if (skip <= 0) { if (how === 'start') die(); else if (how === 'late') { const j = Buffer.from(JSON.stringify({ kind: 'reply', id: JSON.parse(x.toString('utf8', 8, 8 + x.readUInt32BE(0))).id, ok: true })), h = Buffer.alloc(8); h.writeUInt32BE(j.length); process.stdout.write(Buffer.concat([h, j])); } return; } if ((skip -= x.length) > 0) return; if (how === 'early') return setTimeout(die, 200);
  setTimeout(() => { const j = Buffer.from(JSON.stringify({ kind: 'ready', parts: [1, 2], width: 100, height: 50 })), h = Buffer.alloc(8); h.writeUInt32BE(j.length); process.stdout.write(Buffer.concat([h, j])); if (how === 'late') setTimeout(die, 300); }, 400); });
process.stdin.on('end', () => process.exit());
`, { mode: 0o755 });
process.env.STAGEWALL_PLAYER = dir; const P = require('../chromium/player.js'), src = html(), log = [], parts = new Map(); let starts = 0;
const api = { here: async () => true, part: async (id, b, first) => { if (first) parts.set(id, []); parts.get(id).push(Buffer.from(b)); }, hold: async () => {}, stop: async (id) => P.stop(id), on: (f) => (api.tell = f),
  start: (p) => { starts++; p.parts = parts.get(p.id) || [Buffer.from('ppt ')]; return P.start(p, (m, px) => { if (!px) api.tell(m); }); } };
const none = () => {}, c = sandbox([cut(src, 'var DK={can', '\n'), cut(src, 'const dkGet=', '\n'), cut(src, 'const dkApi=', '\n'), cut(src, 'function dkOff(', '\n/* files opened ahead'), cut(src, 'const dkFid=', 'function dkFrame('), cut(src, '  dkApi().on(m=>', '\n'),
  "dkPrep.set('h',Promise.resolve({slides:2,media:[],files:new Map(),scene:[],steps:[{slide:1},{slide:2}],data:new Uint8Array(4)}));const P0=dkPrep.get('h');this.f={dkOff,dkRun,dkGet,DK,prep:(ok)=>{const p=ok?P0:Promise.reject(new Error('unreadable'));p.catch(()=>{});dkPrep.set('h',p)}}"].join('\n'),
{ console: { error: (...a) => a[0] === 'deck prepare' || log.push(a.join(' ')) }, performance, setTimeout, clearTimeout, Blob, window: { stagewall: { deck: api } }, document: { createElement: () => ({ getContext: none }) }, screenMedia: new Map([['K', { el: { _file: { h: 'h', name: 'a.pptx', size: 4 } } }]]),
  LV: null, NETP: false, dkE: () => 'play', dkApp: () => 'StageWall', dkFrom: () => 1, dkLive: () => new Map(), dkMe: () => 'prod', dkNote: none, resW: () => 1920, resH: () => 1080, dkWays: none, dkRan: none, dkMedia: none, dkMix: none, dkAt: none, fxStep: none }).f;
// (a.ppt: one that StageWall can't read itself, so that the engine gets it)
const open = (deck = 'a.pptx') => (c.prep(deck === 'a.pptx'), c).dkRun('K', {}, { deck }), fresh = async (x) => { c.dkOff('K'); await wait(300); c.DK.crash.clear(); log.length = starts = 0; fs.writeFileSync(how, x); };
(async () => {
  await fresh(''); open(); await wait(200); c.dkOff('K'); open(); await wait(1500);
  ok('opened again while it was still opening: it opens', starts === 2 && c.dkGet('K')?.ok && P.has('K') && !log.length, [starts, c.dkGet('K')?.say, log]);
  await fresh(''); open(); await wait(200); c.dkOff('K'); await wait(1500); ok('taken away while it was opening: nothing stays open, nothing in the log', !P.has('K') && !c.dkGet('K') && !log.length, log);
  await fresh('early'); open('a.ppt'); await wait(1500); let r = c.dkGet('K');
  ok('an engine that stops while it opens: the reason is in the log, and it waits before the next try', log.length === 1 && /no memory \(code 3\)/.test(log[0]) && r && r.err && r.retry > performance.now() + 5000, [log, r && r.err]);
  await fresh('late'); open('a.ppt'); await wait(1500); ok('one that stops later: the reason is in the log', log.length === 1 && /no memory \(code 3\)/.test(log[0]) && !c.dkGet('K') && c.DK.crash.has('K'), log);
  await fresh('start'); const tell = []; r = await P.start({ id: 'x', format: 'ppt', w: 10, h: 10, parts: [Buffer.from('x')] }, (m) => tell.push(m.t)); ok('one that stops when its slide show begins says why', /no memory \(code 3\)/.test(r.error) && !tell.includes('gone'), [r, tell]);
  // slides that the page draws itself: the engine only starts for what the page can't draw, twice at most, and the show goes on without it
  await fresh('early'); open(); await wait(700); const e = console.error, said = []; console.error = (...a) => said.push(a.join(' ')); const at0 = P.has('K') && c.dkGet('K')?.ok, idle = said.length === 0, px = [await P.paint('K', 0, 10, 10), await P.paint('K', 0, 10, 10), await P.paint('K', 0, 10, 10)]; console.error = e;
  ok('slides that the page draws open without the engine', at0 && idle, [at0, said]); ok('and stay when the engine stops', px.every((v) => !v) && said.length === 2 && /no memory/.test(said[0]) && P.has('K') && c.dkGet('K')?.ok, [px, said]);
  fs.rmSync(dir, { recursive: true, force: true }); done('opening a presentation again');
})();
