// Timecode chase: Show Captain's MIDI timecode (MTC) and Art-Net timecode encoders into StageWall's decoders,
// at every rate, plus the rate warning, drop-frame labels and the Art-Net listener (UDP 6454).
const dgram = require('dgram'), vm = require('vm');
const { ok, done, wait, html, cut, showCaptain, startControl } = require('./lib');
const TC = showCaptain().TC, src = html();
const lib = cut(src, 'var CTL={midi:null', 'const ctlSave=') + cut(src, 'function ctlRate(code){', '// when the timecode stops or is lost') + cut(src, 'function ctlMidi(e){', 'async function ctlMidiStart()');
function make(set, saved) {
  const ctx = { NETP: false, setTimeout() {}, window: {}, dec: [], toasts: [], state: { scenarios: [] }, ctlGo() {}, ctlRun() {}, ctlPanel() {}, $: () => null, LV: null, playing: false, T: 0, seekAll() {},
    performance: { now: () => 0 }, localStorage: { getItem: (k) => (k === 'stagewall-ctl' && saved ? JSON.stringify(saved) : null) } };
  ctx.toast = (t) => ctx.toasts.push(t); vm.createContext(ctx); vm.runInContext(lib + '\nctlTc=function(t){dec.push(t)};', ctx); Object.assign(ctx.CTL.set, set || {}); return ctx;
}
const RATES = [['24', 'exact'], ['25', 'exact'], ['29.97df', 'exact'], ['30', 'exact'], ['29.97', '29.97'], ['23.976', '23.976']];
function mtc(ctx, key, start, secs, jitter) { // quarter frames at their spec times, after a full frame
  const r = TC.RATES[key], qps = r.fps * 4; let mn = 1e9, mx = -1e9;
  vm.runInContext(`ctlMidi({data:${JSON.stringify(TC.mtcFullFrame(TC.framesToTC(Math.round(start * r.fps), r), r))},timeStamp:1})`, ctx);
  const full = ctx.dec.pop() - Math.round(start * r.fps) / r.fps; const q0 = Math.ceil(start * qps / 8) * 8;
  for (let qn = q0; qn < q0 + secs * qps; qn++) { const p = qn % 8, f0 = (qn - p) / 4, real = qn / qps;
    vm.runInContext(`ctlMidi({data:[0xF1,${TC.mtcQuarterFrame(p, TC.framesToTC(f0, r), r)}],timeStamp:${1000 * real + (jitter ? (Math.random() * 2 - 1) * jitter : 0)}})`, ctx);
    if (ctx.dec.length) { const e = ctx.dec.pop() - real; mn = Math.min(mn, e); mx = Math.max(mx, e); } }
  return { full, mn, mx };
}
function artnet(ctx, key, start, secs, jitter) { // one ArtTimeCode per frame, at the frame's start
  const R = TC.RATES[key]; let mn = 1e9, mx = -1e9;
  for (let n = Math.round(start * R.fps); n < (start + secs) * R.fps; n++) { const t = TC.framesToTC(n, R), real = n / R.fps;
    vm.runInContext(`ctlArtnet(${JSON.stringify({ tc: { h: t.h, m: t.m, s: t.s, f: t.f, type: R.art }, at: 1000 * real + (jitter ? (Math.random() * 2 - 1) * jitter : 0), from: '10.0.0.5' })})`, ctx);
    const d = ctx.dec.pop() - real; mn = Math.min(mn, d); mx = Math.max(mx, d); }
  return { mn, mx };
}
const ms = (x) => (x * 1000).toFixed(1);
(async () => {
  const HOURS = +(process.env.TC_HOURS || 1);
  console.log(`MIDI timecode, ${HOURS} h at each rate (the matching rate chosen):`);
  for (const [key, mrate] of RATES) { const e = mtc(make({ mrate }), key, 3600, HOURS * 3600, 0);
    ok(`${TC.RATES[key].label}: full frame ${ms(e.full)} ms, quarter frames ${ms(e.mn)} to ${ms(e.mx)} ms`, Math.abs(e.full) < 0.001 && e.mn > -0.002 && e.mx < 0.002); }
  console.log(`Art-Net timecode, ${HOURS} h at each rate:`);
  for (const [key, mrate] of RATES) { const e = artnet(make({ tcsrc: 'artnet', mrate }), key, 3600, HOURS * 3600, 0);
    ok(`${TC.RATES[key].label}: ${ms(e.mn)} to ${ms(e.mx)} ms`, e.mn > -0.001 && e.mx < 0.001); }

  console.log('Rate warning (±3 ms jitter, 40 s):');
  for (const [key, mrate, want] of [['29.97', 'exact', /29\.97 non-drop/], ['23.976', 'exact', /23\.976/], ['30', '29.97', /exactly 30/], ['24', '23.976', /exactly 24/], ['30', 'exact', null], ['29.97', '29.97', null], ['25', 'exact', null], ['29.97df', 'exact', null]]) {
    const c = make({ mrate, mtc: true }); mtc(c, key, 600, 40, 3); const w = vm.runInContext('ctlRateWarn()', c);
    ok(`MTC ${TC.RATES[key].label} with "${mrate}": ${want ? 'warns once' : 'no warning'}`, want ? want.test(w) && c.toasts.length === 1 : w === '' && !c.toasts.length, w); }
  { const c = make({ tcsrc: 'artnet', mrate: 'exact', mtc: true }); artnet(c, '29.97', 600, 40, 3); ok('Art-Net 29.97 non-drop with "exact": warns once', /29\.97 non-drop/.test(vm.runInContext('ctlRateWarn()', c)) && c.toasts.length === 1); }
  { const c = make({ mrate: 'exact', mtc: false }); mtc(c, '29.97', 600, 40, 3); ok('no pop-up while Follow timecode is off (the panel still warns)', !c.toasts.length && vm.runInContext('ctlRateWarn()', c) !== ''); }
  { const c = make({ mrate: 'exact' }); mtc(c, '29.97', 600, 15, 0); ok('no verdict before 20 s', vm.runInContext('ctlRateWarn()', c) === ''); }

  console.log('Sources and labels:');
  { const c = make({ tcsrc: 'mtc' }); vm.runInContext('ctlArtnet({tc:{h:1,m:0,s:0,f:0,type:1},at:1})', c); ok('Art-Net ignored while the source is MIDI', !c.dec.length); }
  { const c = make({ tcsrc: 'artnet' }); vm.runInContext('ctlMidi({data:[0xF0,0x7F,0x7F,0x01,0x01,0x21,0,0,0,0xF7]})', c); ok('MTC ignored while the source is Art-Net', !c.dec.length); }
  { const c = make({ tcsrc: 'artnet' }); vm.runInContext('ctlArtnet({tc:{h:1,m:61,s:0,f:0,type:1},at:1});ctlArtnet({tc:{h:1,m:0,s:0,f:27,type:1},at:1})', c); ok('impossible timecodes ignored', !c.dec.length); }
  { const c = make({}); c.CTL.code = 2; let bad = 0; const R = TC.RATES['29.97df'];
    for (let n = 0; n < 2589408; n += 37) { const L = vm.runInContext(`ctlFramesToLabel(${n},ctlR())`, c), t = TC.framesToTC(n, R);
      const want = [t.h, t.m, t.s].map((x) => String(x).padStart(2, '0')).join(':') + ';' + String(t.f).padStart(2, '0');
      if (L !== want || Math.round(vm.runInContext(`ctlTcParse(${JSON.stringify(L)})`, c) * 30000 / 1001) !== n) bad++; }
    ok("a day of 29.97 drop-frame labels match Show Captain's and read back to the same frame", bad === 0, bad + ' wrong'); }
  { const c = make(null, { off: 3600.5, mtc: true }); ok('a start time saved in seconds by 1.3 becomes "01:00:00:13"', c.CTL.set.offTc === '01:00:00:13' && c.CTL.set.off === undefined); }
  { const c = make({ offTc: '01:00:00:29' }); c.CTL.code = 3; ok('start 01:00:00:29 at 30 fps = 3600.967 s', Math.abs(vm.runInContext('ctlOff()', c) - (3600 + 29 / 30)) < 1e-9);
    c.CTL.code = 2; ok('the same start at 29.97 drop-frame = that label in real seconds', Math.abs(vm.runInContext('ctlOff()', c) - 107921 / (30000 / 1001)) < 1e-9); }

  console.log('Art-Net listener (chromium/control.js, UDP 6454):');
  const { got, handlers } = startControl(); await wait(200);
  const u = dgram.createSocket({ type: 'udp4', reuseAddr: true }); await new Promise((r) => u.bind(0, r)); u.setBroadcast(true);
  const pkt = (key, h, m, s, f) => Buffer.from(TC.artTimeCode({ h, m, s, f }, TC.RATES[key]));
  u.send(pkt('25', 1, 2, 3, 4), 6454, '127.0.0.1'); await wait(100); ok('closed while the source is MIDI', got.length === 0);
  let r = await handlers['control-artnet'](null, true); ok('source Art-Net: UDP 6454 opens', r.ok, r);
  ok('Show Control info reports it', (await handlers['control-info']()).running.artnet === true);
  for (const [key, h, m, s, f, type] of [['24', 1, 0, 0, 23, 0], ['25', 1, 2, 3, 24, 1], ['29.97df', 0, 1, 0, 2, 2], ['30', 23, 59, 59, 29, 3], ['29.97', 10, 0, 0, 0, 3]]) {
    got.length = 0; u.send(pkt(key, h, m, s, f), 6454, '127.0.0.1'); await wait(60); const g = got[0];
    ok(`${TC.RATES[key].label} ${h}:${m}:${s}:${f} arrives as type ${type}`, g && g.cmd === 'artnet-tc' && JSON.stringify(g.tc) === JSON.stringify({ f, s, m, h, type }) && g.from === '127.0.0.1', g); }
  got.length = 0; u.send(pkt('25', 1, 2, 3, 4), 6454, '255.255.255.255'); await wait(150); ok("broadcast to 255.255.255.255 (Show Captain's default) arrives", got.length === 1);
  got.length = 0; u.send(Buffer.from('Art-Net\0\x00\x50 ArtDmx, not timecode'), 6454, '127.0.0.1'); u.send(Buffer.from('hello'), 6454, '127.0.0.1'); await wait(80); ok('other Art-Net packets and junk ignored', !got.length);
  { const sc = dgram.createSocket({ type: 'udp4', reuseAddr: true }); let bound = true; sc.on('error', () => (bound = false)); await new Promise((res) => sc.bind(6454, res)); sc.setBroadcast(true);
    got.length = 0; sc.send(pkt('25', 0, 0, 1, 0), 6454, '255.255.255.255'); await wait(150); ok('Show Captain on the same computer binds 6454 too; its broadcast still arrives', bound && got.length >= 1); sc.close(); }
  r = await handlers['control-artnet'](null, false); got.length = 0; u.send(pkt('25', 1, 2, 3, 4), 6454, '127.0.0.1'); await wait(80);
  ok('source back to MIDI: port closed', r.ok && !got.length && (await handlers['control-info']()).running.artnet === false); u.close();
  done('timecode');
})();
