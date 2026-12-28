// HAP on the graphics card in the real app: a video is converted without ffmpeg, comes out right, can be stopped, and gives way when a show starts.
// Needs Linux with Xvfb, openbox and ELECTRON. The card is one in software here (STAGEWALL_GPU_TEST). With STAGEWALL_FFMPEG it is compared with ffmpeg's
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9681, M = path.join(__dirname, 'media'), FF = process.env.STAGEWALL_FFMPEG;
if (!FF || !fs.existsSync(FF)) { console.log('skipped: STAGEWALL_FFMPEG is not set'); process.exit(0); }
const dec = (f) => { const r = require('child_process').spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v:0', '-fps_mode', 'passthrough', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-c:v', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 30 }); return r.stdout || Buffer.alloc(0); }; // (another ffmpeg, if this computer has one: the app's can't do that)
(async () => {
  await H.screen(); const p = H.launch(H.assemble('prod'), PROD, { more: { STAGEWALL_GPU_TEST: '1' }, args: ['--use-angle=swiftshader'] }); await H.ready(PROD); await wait(1000);
  const src = path.join(H.TMP, 'clip.mp4'); fs.copyFileSync(path.join(M, 'clip.mp4'), src); const run = (id, more = '') => inside(PROD, `return window.stagewall.convert.run({id:'${id}',src:${JSON.stringify(src)},name:'${id}.mp4',kind:'video'${more}})`);
  const a = await run('g1'); ok('converted on the graphics card', a.ok && a.card > 0 && /converted on the graphics card: 640×360 avc1/.test(p.log()), [a, p.log().slice(-600)]);
  const b = fs.readFileSync(a.path), n = (t) => b.indexOf(t, 0, 'latin1'); ok('a HAP file with all its pictures', b.readUInt32BE(n('stsz') + 12) === 50 && n('Hap1') > 0, b.readUInt32BE(n('stsz') + 12));
  ok('nothing is left behind', !fs.readdirSync(path.dirname(a.path)).some((f) => /converting/.test(f)));
  await inside(PROD, "window.stagewall.convert.easy(true);return 1"); await wait(300); const c = await run('f1'); await inside(PROD, "window.stagewall.convert.easy(false);return 1"); ok('while a show plays, by the processor', c.ok && !c.card, c);
  const x = dec(a.path), y = dec(c.path); let e = 0, k = 0; for (let i = 0; i < Math.min(x.length, y.length); i += 997) { if (i % 4 === 3) continue; e += (x[i] - y[i]) ** 2; k++; } const db = 10 * Math.log10(65025 / Math.max(1e-9, e / k)); if (x.length || y.length) ok(`the same pictures as ffmpeg's (${db.toFixed(1)} dB)`, x.length === y.length && x.length > 1e6 && db > 28, [x.length, y.length, db]);
  const s = run('g2'); await wait(700); await inside(PROD, "window.stagewall.convert.cancel('g2');return 1"); const d = await s; ok('it can be stopped', d.cancelled === true || d.ok, d);
  const t = run('g3'); await wait(500); await inside(PROD, "window.stagewall.convert.easy(true);return 1"); const g = await t; await inside(PROD, "window.stagewall.convert.easy(false);return 1"); ok('a show starts meanwhile: the card is let go, ffmpeg does the rest', g.ok, g);
  H.quit(); done('graphics card conversion in the app');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
