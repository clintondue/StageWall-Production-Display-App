// The presentation player with an engine that only pretends: a slide is drawn at full size when its transition is over, never in the middle of it
// (that started the transition again), also when pictures take long. Needs Linux or a Mac
const fs = require('fs'), os = require('os'), path = require('path'), { ok, done } = require('./lib');
if (process.platform === 'win32') { console.log('skipped on Windows'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-player-')), log = path.join(dir, 'log'); fs.mkdirSync(path.join(dir, 'bin'));
fs.mkdirSync(path.join(dir, process.platform === 'darwin' ? 'program/LibreOfficeDev.app/Contents/Resources' : 'program/program'), { recursive: true });
// a transition takes a second; a picture is a few bytes that say how far it is
fs.writeFileSync(path.join(dir, 'bin', 'dsoffice'), `#!${process.execPath}
const fs = require('fs'); let buf = Buffer.alloc(0), skip = +process.argv[process.argv.indexOf('--input-bytes') + 1], part = 0, t0 = -1e9, w = 0;
const out = (o, px) => { const j = Buffer.from(JSON.stringify(o)), h = Buffer.alloc(8); h.writeUInt32BE(j.length); h.writeUInt32BE(px ? px.length : 0, 4); process.stdout.write(Buffer.concat([h, j, px || Buffer.alloc(0)])); }, far = () => Math.min(100, Math.round((Date.now() - t0) / 10));
process.stdin.on('data', (x) => { if (skip) { const n = Math.min(skip, x.length); skip -= n; x = x.subarray(n); if (!skip) out({ kind: 'ready', parts: [1, 2, 3] }); } buf = Buffer.concat([buf, x]);
  while (buf.length >= 8) { const n = 8 + buf.readUInt32BE(0) + buf.readUInt32BE(4); if (buf.length < n) return; const m = JSON.parse(buf.toString('utf8', 8, 8 + buf.readUInt32BE(0))); buf = buf.subarray(n);
    if (m.action === 'goto') { part = m.part; t0 = Date.now(); } if (m.action === 'start') w = m.pixelWidth;
    if (m.action === 'resize') { fs.appendFileSync(${JSON.stringify(log)}, m.pixelWidth + ' at ' + far() + '\\n'); w = m.pixelWidth; }
    out({ kind: 'reply', id: m.id, ok: true, part, pixelWidth: w, pixelHeight: 1 }, m.action === 'frame' ? Buffer.from([part, far(), w > 100 ? 1 : 0]) : null); } });
process.stdin.on('end', () => process.exit());
`, { mode: 0o755 });
process.env.STAGEWALL_PLAYER = dir; const P = require('../chromium/player.js'), wait = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  for (const slow of [0, 450]) {
    fs.writeFileSync(log, ''); let far = -1, back = 0, step = -1, still = [], last;
    const r = await P.start({ id: 'x', format: 'pptx', w: 100, h: 1, big: [200, 1], at: 1, slides: 3, steps: [{ slide: 1 }, { slide: 2 }, { slide: 3 }], parts: [Buffer.from('x')] }, (m, px) => {
      if (px) { if (m.step !== step) { step = m.step; far = -1; } if (px[1] < far) back++; far = px[1]; last = [m.w, px[0], px[1]]; setTimeout(() => P.ack('x'), slow); } if (m.t === 'still') still.push(far); });
    await wait(2500); still = []; await P.cmd('x', 'next'); await wait(slow ? 5000 : 2500); const at = fs.readFileSync(log, 'utf8').trim().split('\n').filter((l) => /^200 /.test(l)).map((l) => +l.split(' at ')[1]), name = slow ? 'a slow computer: ' : '';
    ok(name + 'the slides open', r.ok, r); ok(name + 'full size only when the transition is over', at.length === 2 && at.every((x) => x === 100), at);
    ok(name + 'it never goes back', back === 0, back); ok(name + 'it ends at full size', last && last.join() === '200,1,100', last); ok(name + '"still" only at the end', still.length > 0 && still.every((x) => x === 100), still); P.stop('x'); await wait(200);
  }
  // a build that comes by itself waits for the end of the slide's transition, also when nobody waits for the pictures
  for (const slow of [0, 300]) {
    const from = []; let far = 0, part = 0; await P.start({ id: 'y', format: 'pptx', w: 100, h: 1, at: 1, slides: 2, steps: [{ slide: 1 }, { slide: 2, dur: 1000 }, { slide: 2, auto: 50, first: true, dur: 1000 }], parts: [Buffer.from('x')] }, (m, px) => { if (!px) return; if (px[0] !== part) { from.push([part, far]); part = px[0]; } far = px[1]; setTimeout(() => P.ack('y'), slow); });
    await wait(600); await P.cmd('y', 'next'); await wait(5000); ok((slow ? 'a slow computer: ' : '') + 'a build that comes by itself waits for the transition', from.length === 2 && from[1][0] === 1 && from[1][1] === 100 && part === 2 && far === 100, [from, part, far]); P.stop('y'); await wait(200);
  }
  // its copy of the presentation is taken away, also when the engine crashed before
  { const T = path.join(dir, 'tmp'), was = os.tmpdir; fs.mkdirSync(T); os.tmpdir = () => T; fs.writeFileSync(path.join(dir, 'bin', 'dsoffice'), '#!/bin/sh\nexit 3\n'); await P.start({ id: 'z', scene: true, format: 'pptx', w: 100, h: 1, at: 1, steps: [{ slide: 1 }], parts: [Buffer.from('x')] }, () => {}); const there = fs.readdirSync(T).length;
    await Promise.race([P.paint('z', 0, 100, 1), wait(3000)]); P.stop('z'); await wait(2500); os.tmpdir = was; ok('the copy of a presentation is taken away, also after a crash', there === 1 && fs.readdirSync(T).length === 0, [there, fs.readdirSync(T)]); }
  fs.rmSync(dir, { recursive: true, force: true }); done('presentation player');
})();
