// The waveform of a long sound must not cost memory: a project with hours of sound made the page run out of it (1.4.3).
// Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9641;
const page = () => Math.max(...require('child_process').execSync('ps -eo rss,args').toString().split('\n').filter((l) => l.includes('--type=renderer') && !l.includes('ps -eo')).map((l) => parseInt(l) / 1024));
// a WAV of so many minutes: loud in the second quarter, silent elsewhere
const wav = (f, min, bits) => { const bpf = bits / 4, N = min * 60 * 48000 * bpf, h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + N, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(48000 * bpf, 28); h.writeUInt16LE(bpf, 32); h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(N, 40);
  const fd = fs.openSync(f, 'w'); fs.writeSync(fd, h, 0, 44, 0); const b = Buffer.alloc(bpf * 48000); for (let i = 0; i < 96000; i++) b.writeIntLE((i >> 1) % 96 < 48 ? 2 ** (bits - 2) : -(2 ** (bits - 2)), i * bits / 8, bits / 8);
  for (let s = min * 15; s < min * 30; s++) fs.writeSync(fd, b, 0, b.length, 44 + s * b.length); fs.ftruncateSync(fd, 44 + N); fs.closeSync(fd); return 44 + N; };
(async () => {
  await H.screen(); const p = H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'")); await wait(6000);
  const dir = path.join(p.docs, 'StageWall Demo', 'audio'), base = await inside(PROD, "return [...audioMap.values(),...[...screenMedia.values()].map(m=>m.au)].filter(Boolean).map(a=>a.file.__url||'').concat([...screenMedia.values()].map(m=>m.el._file&&m.el._file.__url||'')).find(Boolean)");
  fs.mkdirSync(dir, { recursive: true }); const root = base.slice(0, base.search(/\/(audio|video)\//)), before = page(); let top = 0; const iv = setInterval(() => { top = Math.max(top, page()); }, 150);
  for (const [name, min, bits] of [['long 16.wav', 60, 16], ['long 24.wav', 45, 24], ['short.wav', .5, 16]]) {
    const size = wav(path.join(dir, name), min, bits), url = root + '/audio/' + encodeURIComponent(name), t0 = Date.now();
    await inside(PROD, `const url=${JSON.stringify(url)};window.AUX=makeAudio({name:${JSON.stringify(name)},type:'audio/wav',size:${size},__url:url,arrayBuffer(){return fetch(url).then(q=>q.arrayBuffer())}},true);return 1`);
    const k = await until(() => inside(PROD, 'const k=AUX.peaks;return k&&[k.length,k[100],k[380],k[560],k[740],k[1200]].map(v=>+v.toFixed(2))'), 60000);
    ok(`${name}, ${Math.round(size / 1048576)} MB: a waveform, loud where it is loud (${((Date.now() - t0) / 1000).toFixed(1)} s)`, k && k[0] === 1500 && !k[1] && !k[5] && k.slice(2, 5).every((v) => v > .9), k); }
  clearInterval(iv); ok(`it takes next to no memory (${Math.round(before)} MB, at most ${Math.round(top)} MB)`, top - before < 400);
  H.quit(); done('waveform');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
