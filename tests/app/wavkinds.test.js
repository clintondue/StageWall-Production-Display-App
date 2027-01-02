// A sound added right after the start, with no display computer, is converted soon and not after a minute; and a .wav of a kind that can't be
// played as it is gets converted too, while a usual one is left alone. Needs Linux with Xvfb, openbox and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, P = 9688, M = path.join(__dirname, 'media', 'formats');
const wav = (kind, bits, sec = 2) => { const by = bits / 8, n = 8000 * sec, b = Buffer.alloc(44 + n * by); b.write('RIFF'); b.writeUInt32LE(36 + n * by, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(kind, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000 * by, 28); b.writeUInt16LE(by, 32); b.writeUInt16LE(bits, 34); b.write('data', 36); b.writeUInt32LE(n * by, 40);
  for (let i = 0; i < n; i++) { const x = Math.sin(i / 3) * .4; if (bits === 64) b.writeDoubleLE(x, 44 + i * 8); else if (kind === 3) b.writeFloatLE(x, 44 + i * 4); else b.writeIntLE(Math.round(x * (2 ** (bits - 1) - 1)), 44 + i * by, by); } return b; };
const put = (b, n) => inside(P, `loadAudio(window.F0=new File([Uint8Array.from(atob('${b.toString('base64')}'),c=>c.charCodeAt(0))],'${n}'));return 1`);
const now = () => inside(P, 'const a=curAudio();return [a.file===F0?"as it was":"converted",(mcOf(a.file)||{}).s,a.el.readyState,a.el.error&&a.el.error.message]'), ready = (ms) => until(async () => { const [, s, r] = await now(); return s === 'ok' && r >= 2; }, ms);
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P); await put(fs.readFileSync(path.join(M, 'short.mp3')), 'early.mp3');
  ok('until then it says what it waits for', await until(() => inside(P, "return /Waiting for the display/.test(document.getElementById('mcbar')?.innerText||'')||mcOf(curAudio().file).s==='ok'"), 4000)); ok('a sound added at the start is ready soon', await ready(20000), await now());
  for (const f of ['ms.wav', 'ima.wav', 'short-mp3.wav']) { await put(fs.readFileSync(path.join(M, f)), f); ok(f + ' is converted, and plays', await ready(15000) && (await now())[0] === 'converted', await now()); }
  await put(wav(3, 64), 'wide.wav'); ok('64 bits too', await ready(15000) && (await now())[0] === 'converted', await now());
  for (const [k, b] of [[1, 16], [1, 24], [3, 32]]) { const n = `usual${k}-${b}.wav`; await put(wav(k, b), n); await wait(1500); ok(`${b} bits${k === 3 ? ', floating point' : ''}: left as it is`, await ready(8000) && (await now())[0] === 'as it was', await now()); }
  H.quit(); done('WAV files of every kind');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
