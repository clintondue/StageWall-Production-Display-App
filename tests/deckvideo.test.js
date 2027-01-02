// Videos inside presentations that were converted once (chromium/deckvideo.js): picture and sound are kept together for as long as they are used, and a sound that got lost is made again
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { ROOT, ok, done } = require('./lib'), A = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-deckvideo-')), D = path.join(A, 'StageWall', 'videos'); process.on('exit', () => fs.rmSync(A, { recursive: true, force: true }));
// a presentation with one video in it, as it lies in a zip, and the name its picture gets
const deck = (n) => { const v = fs.readFileSync(path.join(__dirname, 'app', 'media', 'conv', n)), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); const f = path.join(A, n + '.pptx'); fs.writeFileSync(f, Buffer.concat([h, v])); const p = { id: 'k', at: f, h: 0, cs: v.length, crc: 7, how: 0, w: 640 }; return { p, n: crypto.createHash('sha1').update([v.length + 30, 0, v.length, 7, 640, 'v1'].join('|')).digest('hex') }; };
const start = () => require(path.join(ROOT, 'chromium', 'deckvideo.js'))({ app: { getPath: () => A, getVersion: () => '' }, fileAt: (f) => f, send() {} }), file = (d, x) => path.join(D, d.n + x), has = (d, x) => fs.existsSync(file(d, x));
const week = (d) => { for (const x of ['.mov', '.wav', '.silent']) if (has(d, x)) { const t = new Date(fs.statSync(file(d, x)).mtimeMs - 7 * 864e5); fs.utimesSync(file(d, x), t, t); } };
// (reading a sound needs the real app: here only what becomes of it)
require(path.join(ROOT, 'chromium', 'own.js')).run = async (q) => { if (q.kind !== 'audio') throw new Error('the picture was there already'); fs.writeFileSync(q.out, 'RIFF'); };
(async () => {
  fs.mkdirSync(D, { recursive: true }); const S = deck('jpeg.avi'), M = deck('prores.mov'); for (const d of [S, M]) fs.writeFileSync(file(d, '.mov'), 'made before');
  let r = await start()(S.p); ok('the sound got lost: it is made again, the picture stays', r.ok && r.audio && has(S, '.wav') && fs.readFileSync(file(S, '.wav')).toString('latin1', 0, 4) === 'RIFF' && fs.readFileSync(file(S, '.mov'), 'utf8') === 'made before', r);
  r = await start()(M.p); ok('a video without sound: noted, so it isn\'t looked for again', r.ok && !r.audio && has(M, '.silent'), r);
  let all = true; for (let i = 0; i < 8; i++) { for (const d of [S, M]) week(d); const go = start(), a = await go(S.p), b = await go(M.p); all = all && a.ok && !!a.audio && b.ok && !b.audio && has(M, '.silent'); } ok('used once a week for eight weeks: both are still there', all);
  for (let i = 0; i < 5; i++) for (const d of [S, M]) week(d); start(); ok('not used for five weeks: gone, all of it', !fs.readdirSync(D).length, fs.readdirSync(D));
  fs.writeFileSync(file(S, '.mov'), 'made before'); fs.writeFileSync(S.p.at, Buffer.alloc(fs.statSync(S.p.at).size)); r = await start()(S.p); ok('the sound can\'t be made: the picture plays all the same', r.ok && !r.audio, r);
  done('videos in presentations');
})();
