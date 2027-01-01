// Show control (chromium/control.js): OSC and HTTP commands as Show Captain sends them, and what reaches the page.
const dgram = require('dgram');
const { ok, done, wait, showCaptain, startControl } = require('./lib');
const SC = showCaptain(), { runStep } = SC.commands(), TC = SC.TC;
const { got, tell } = startControl();
const norm = (m) => (m ? JSON.parse(JSON.stringify(m, (k, v) => (typeof v === 'number' && k !== 'at' ? +v.toFixed(4) : v))) : null);
const osc = async (address, args = '') => { got.length = 0; const r = await runStep({ type: 'osc', host: '127.0.0.1', port: 47816, address, args }); await wait(50); return r; };
const http = async (p) => { got.length = 0; const r = await runStep({ type: 'http', method: 'GET', url: 'http://127.0.0.1:47815' + p }); await wait(40); return r; };
const one = (name, want) => ok(name, JSON.stringify(norm(got[0] || null)) === JSON.stringify(want) && got.length <= 1, got);

(async () => {
  await wait(300);
  console.log('Scenarios, transport and volume (OSC):');
  for (const [a, args, want] of [
    ['/stagewall/go', '3', { cmd: 'go', arg: '3' }], ['/stagewall/go', 'Intro', { cmd: 'go', arg: 'Intro' }], ['/stagewall/go', '"Main show"', { cmd: 'go', arg: 'Main show' }],
    ['/stagewall/next', '', { cmd: 'next' }], ['/stagewall/prev', '1', { cmd: 'prev' }], ['/stagewall/play', '', { cmd: 'play' }],
    ['/stagewall/pause', '', { cmd: 'pause' }], ['/stagewall/toggle', '', { cmd: 'toggle' }],
    ['/stagewall/volume', '0.8', { cmd: 'volume', arg: 0.8 }], ['/stagewall/volume', '80', { cmd: 'volume', arg: 0.8 }],
    ['/stagewall/display/2/volume', '0.6', { cmd: 'display-volume', arg: 0.6, display: 2 }]]) { await osc(a, args); one(`${a} ${args}`.trim(), want); }
  { got.length = 0; const u = dgram.createSocket('udp4'); for (const v of [1, 0]) u.send(Buffer.from(TC.oscMessage('/stagewall/play', [{ t: 'i', v }])), 47816, '127.0.0.1'); await wait(80); u.close(); ok('press (1) and release (0) of a button: one play', got.length === 1); }

  console.log('Display audio:');
  for (const [a, args, want] of [
    ['/stagewall/display/2/audio', '1', { cmd: 'display-audio', arg: 'on', display: 2 }], ['/stagewall/display/2/audio', '0', { cmd: 'display-audio', arg: 'off', display: 2 }],
    ['/stagewall/display/3/audio', 'f:1', { cmd: 'display-audio', arg: 'on', display: 3 }], ['/stagewall/display/2/audio', 'off', { cmd: 'display-audio', arg: 'off', display: 2 }],
    ['/stagewall/display/2/audio/toggle', '1', { cmd: 'display-audio', arg: 'toggle', display: 2 }], ['/stagewall/display/2/audio/toggle', '0', null],
    ['/stagewall/display/2/audio/off', '', { cmd: 'display-audio', arg: 'off', display: 2 }], ['/stagewall/display/2/audio', '', null]]) { await osc(a, args); one(`${a} ${args}`.trim(), want); }

  console.log('Blackout and master brightness:');
  for (const [a, args, want] of [
    ['/stagewall/blackout', '1', { cmd: 'blackout', arg: 'on', fade: null }], ['/stagewall/blackout', '0 2.5', { cmd: 'blackout', arg: 'off', fade: 2.5 }],
    ['/stagewall/blackout/toggle', '1', { cmd: 'blackout', arg: 'toggle', fade: null }], ['/stagewall/blackout/toggle', '0', null],
    ['/stagewall/blackout/on', '', { cmd: 'blackout', arg: 'on', fade: null }], ['/stagewall/blackout/off', '1 3', { cmd: 'blackout', arg: 'off', fade: 3 }],
    ['/stagewall/blackout', '', null], ['/stagewall/master', '0.6', { cmd: 'master', arg: 0.6, fade: null }],
    ['/stagewall/master', '40 1.5', { cmd: 'master', arg: 0.4, fade: 1.5 }], ['/stagewall/master', 'f:1', { cmd: 'master', arg: 1, fade: null }],
    ['/stagewall/slides', '5', { cmd: 'slides', arg: 5 }], ['/stagewall/slides/next', '1', { cmd: 'slides', arg: 'next' }], ['/stagewall/slides/next', '0', null], ['/stagewall/slides/prev', '', { cmd: 'slides', arg: 'prev' }], ['/stagewall/slides', '0', null],
    ['/stagewall/master', '-1', null], ['/stagewall/master', '0.5 120', { cmd: 'master', arg: 0.5, fade: 60 }]]) { await osc(a, args); one(`${a} ${args}`.trim(), want); }
  { got.length = 0; const u = dgram.createSocket('udp4'); for (const v of [0, 0.25, 1]) u.send(Buffer.from(TC.oscMessage('/stagewall/master', [{ t: 'f', v }])), 47816, '127.0.0.1'); await wait(100); u.close();
    ok('a Show Captain fader drives master 0 / 0.25 / 1', JSON.stringify(got.map((m) => m.arg)) === '[0,0.25,1]', got.map((m) => m.arg)); }

  console.log('HTTP (Show Captain HTTP request step):');
  for (const [p, want] of [['/go/2', { cmd: 'go', arg: '2' }], ['/go/Main%20show', { cmd: 'go', arg: 'Main show' }], ['/volume/50', { cmd: 'volume', arg: 0.5 }],
    ['/display/2/audio/off', { cmd: 'display-audio', arg: 'off', display: 2 }], ['/display/4/audio/toggle', { cmd: 'display-audio', arg: 'toggle', display: 4 }],
    ['/blackout/on', { cmd: 'blackout', arg: 'on', fade: null }], ['/blackout/off/2', { cmd: 'blackout', arg: 'off', fade: 2 }],
    ['/master/60', { cmd: 'master', arg: 0.6, fade: null }], ['/master/25/4', { cmd: 'master', arg: 0.25, fade: 4 }]]) { const r = await http(p); one('GET ' + p, want); ok('  and Show Captain reports it as done', r.ok, r); }
  for (const p of ['/volume/loud', '/display/2/volume/max']) { got.length = 0; const r = await fetch('http://127.0.0.1:47815' + p); ok(`GET ${p} isn't a volume: refused, and nothing is muted`, r.status === 404 && !got.length, [r.status, got]); }
  for (const [p, want] of [['/volume/3', 0.03], ['/volume/1', 0.01], ['/volume/0', 0], ['/volume/100', 1], ['/master/1', 0.01], ['/display/2/volume/1', 0.01]]) { got.length = 0; await http(p); ok(`GET ${p} is ${want * 100} %, never full by accident`, got.length === 1 && Math.abs(got[0].arg - want) < 1e-9, got); }
  { const get = (p, headers) => new Promise((r) => require('http').get({ host: '127.0.0.1', port: 47815, path: p, headers, timeout: 3000 }, (x) => { x.resume(); r(x.statusCode); }).on('timeout', () => r('no answer')).on('error', () => r('error'))); got.length = 0;
    ok('another web page can\'t control the show', (await get('/blackout/on', { 'Sec-Fetch-Site': 'cross-site' })) === 403 && (await get('/blackout/on', { Origin: 'https://example.com' })) === 403 && (await get('/blackout/on', { Referer: 'http://example.com/x' })) === 403 && (await get('/blackout/on', { Origin: 'null' })) === 403 && !got.length, got);
    ok('StageWall\'s own page can, and so can a program', (await get('/next', { Referer: 'http://127.0.0.1:47815/', Host: '127.0.0.1:47815' })) === 200 && (await get('/next', {})) === 200 && got.length === 2, got);
    ok('a % that isn\'t written right gets an answer', (await get('/go/50%', {})) === 400 && (await get('/go/50%25', {})) === 200); }
  for (const p of ['/display/2/audio/loud', '/blackout/maybe', '/master/50/slow', '/nothing']) { const r = await http(p); ok('GET ' + p + ': nothing sent, Show Captain shows it failed', !got.length && !r.ok, r); }
  { const r = await http('/status'); ok('GET /status answers', r.ok, r); }
  console.log('A lighting desk (Art-Net and sACN):');
  { const C = require('../chromium/control.js')._test, u = dgram.createSocket('udp4'), dmx = (v, at = 0) => { const d = Buffer.alloc(512); v.forEach((x, i) => { d[at + i] = x; }); return d; };
    const art = (uni, d) => { const h = Buffer.alloc(18); h.write('Art-Net\0', 0, 'latin1'); h.writeUInt16LE(0x5000, 8); h[11] = 14; h[14] = uni & 255; h[15] = uni >> 8; h.writeUInt16BE(d.length, 16); return Buffer.concat([h, d]); };
    const sacn = (uni, d, opt = 0) => { const b = Buffer.alloc(126 + d.length); b.writeUInt16BE(16, 0); b.write('ASC-E1.17', 4, 'latin1'); b.writeUInt32BE(4, 18); b.writeUInt32BE(2, 40); b[108] = 100; b[112] = opt; b.writeUInt16BE(uni, 113); b[117] = 2; b.writeUInt16BE(d.length + 1, 123); d.copy(b, 126); return b; };
    for (const [src, port, mk, uni] of [['artnet', 6454, art, 300], ['sacn', 5568, sacn, 7]]) { got.length = 0; const r = await C.dmxOn({ on: true, src, uni, addr: 101 }); ok(src + ': listens', r.ok, r); const say = async (b) => { u.send(b, port, '127.0.0.1'); await wait(40); };
      await say(mk(uni, dmx([0, 0, 255, 0, 200], 100))); await say(mk(uni, dmx([0, 0, 255, 0, 200], 100))); await say(mk(uni + 1, dmx([9, 9, 9, 9, 9], 100))); await say(mk(uni, dmx([3, 0, 255, 0, 200], 100))); await say(Buffer.from('Art-Net\0\0\x50'));
      ok('  its five channels, only when they change, and only from its universe', JSON.stringify(got.map((m) => [m.cmd, m.arg, m.first])) === JSON.stringify([['dmx', [0, 0, 255, 0, 200], true], ['dmx', [3, 0, 255, 0, 200], false]]), got);
      if (src === 'sacn') { got.length = 0; await say(mk(uni, dmx([5, 5, 5, 5, 5], 100), 0x80)); ok('  a preview of another program does nothing', !got.length, got); } }
    got.length = 0; await C.dmxOn(null); u.send(sacn(7, dmx([8], 100)), 5568, '127.0.0.1'); await wait(60); ok('switched off: nothing', !got.length, got); u.close(); }
  // a message whose parts have an impossible length: it once stopped the whole app
  { const u = dgram.createSocket('udp4'); for (const n of [-4, 0, -2147483648, 5000]) { const b = Buffer.alloc(24); b.write('#bundle\0'); b.writeInt32BE(n, 16); u.send(b, 47816, '127.0.0.1'); } await wait(100); await osc('/stagewall/next'); u.close(); one('damaged OSC messages are ignored, and the next one works', { cmd: 'next' }); }
  tell['control-remote'](null, false); { const r = await http('/blackout/on'); const a = got.map((m) => m.cmd); await osc('/stagewall/blackout', '1'); await http('/status'); ok('switched off: nothing gets through, and Production is told once', !r.ok && a.join() === 'off' && !got.length, [r, a, got]); }
  done('show control');
})();
