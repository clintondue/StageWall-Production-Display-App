// The Production page: it loads, and show-control commands do what the buttons do.
const vm = require('vm');
const { ok, done, html, cut, sandbox } = require('./lib');
const src = html();
const scripts = [...src.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
let parsed = true; scripts.forEach((code, i) => { try { new vm.Script(code, { filename: 'inline-' + i }); } catch (e) { parsed = false; console.log(e.message); } });
ok(`all ${scripts.length} inline scripts of index.html parse`, parsed);

{ const C = require('./csp'); ok('its security policy names exactly its own scripts (after a change: node tests/csp.js)', C.apply(src) === src && !/unsafe-inline/.test(C.policy(src).split(';')[1])); }
// a show from a file: values that hold markup
{ const c = sandbox(cut(src, 'const SHOW_NUM=', '\nfunction load(st){') + ';this.f=showClean', {}); const s = c.f({ screens: [{ name: 'A <b> "x"', curves: [{ p: '"><img src=x onerror=alert(1)>', a: '12' }], pw: '18', layers: [{ text: '3 < 4', op: '<i>' }] }], ao: { screens: [{ w: '<script>' }] }, '<b>': 1 }, ''), j = JSON.stringify(s);
  ok('a show can\'t bring code: numbers are cleaned, names and texts stay', s.screens[0].curves[0].a === 12 && s.screens[0].pw === 18 && !/[<>"]/.test(s.screens[0].curves[0].p + s.screens[0].layers[0].op + s.ao.screens[0].w) && s.screens[0].name === 'A <b> "x"' && s.screens[0].layers[0].text === '3 < 4' && !('<b>' in s), j); }
// messages: what went wrong stays until closed, the rest goes by itself
{ const bad = vm.runInNewContext(src.match(/const BAD=(.*);\n/)[1]);
  ok('errors are told apart from ordinary messages', ['The show package couldn\'t be saved here.', '⚠ Left PC is gone', 'a.txt is not a show file', 'Show control: no scenario 9', 'Opened X · 2 media files are missing'].every((t) => bad.test(t))
    && ['New project', 'Saved X with 3 media files', 'Go: Scene 2', 'The show is locked. Press Locked at the top to unlock it.', 'Blackout off'].every((t) => !bad.test(t))); }
// new screens don't land on each other, and slices that fall off their output move to new ones, with the LED screens that read from them
{ const c = sandbox(cut(src, 'function screenBeside(', '\n// adding or deleting') + ';' + cut(src, 'function freeSpot(', '\n// make sure the output') + ';' + cut(src, '// output geometry of a slice', '\nfunction solve3(m,v){') + ';' + cut(src, '// onto new outputs of the same size', '\n/* left: screens and slices */')
    + ';this.add=screenBeside;this.move=aoMovePast', { rad: (d) => d * Math.PI / 180, mW: (s) => s.pw * .5, rectsHit: (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, state: {}, AO: {}, AOCOL: () => ({}), aid: (k) => k + ++n, aoMoveSlice: (l, to) => { const f = c.state.ao.screens.find((s) => s.slices.includes(l)); f.slices.splice(f.slices.indexOf(l), 1); to.slices.push(l); }, aoChanged() {}, aoSelect() {}, aoRefresh() {}, toast() {} });
  let n = 0; const L = []; for (const pw of [8, 8, 12, 8]) { const s = { pw, x: 0, y: 4, z: -2 }; c.add(s, L); L.push(s); }
  ok('new screens go beside each other', L.every((a, i) => L.every((b, j) => i === j || Math.abs(a.x - b.x) >= (a.pw + b.pw) / 4)), L.map((s) => s.x));
  const sl = (id, x, w = 1024) => ({ id, name: id, on: true, x, y: 0, w, h: 640, rot: 0, pin: Array(8).fill(0), auto: id }), first = { id: 'o', name: 'Screen 1', on: true, w: 1920, h: 640, slices: [sl('a', 0), sl('b', 1024), sl('c', 2048), sl('big', 0, 4000)] };
  c.state.ao = { screens: [first] }; c.state.screens = [{ id: 'b', feed: 'o', fx: 1024, fy: 0 }]; c.move(); const S = c.state.ao.screens;
  ok('slices past the edge get outputs they fit on; one larger than its output stays', S.map((s) => s.slices.map((l) => l.id + l.x).join()).join('|') === 'a0,big0|b0|c0' && c.state.screens[0].feed === S[1].id && c.state.screens[0].fx === 0, S.map((s) => s.slices.map((l) => l.id + l.x))); }
// presentations on a Mac: only the copy StageWall opened
{ const { AS } = (() => { const M = require('module'), l = M._load; M._load = function (r) { return r === 'electron' ? {} : l.apply(this, arguments); }; const m = require('../chromium/deck.js'); M._load = l; return m; })();
  ok('closing or moving a live presentation never means "the one in front"', Object.values(AS).every((a) => ['next', 'prev', 'goto', 'stat', 'close', 'open'].every((k) => !/front document|active presentation|slide show window 1/.test(a[k]) && (/swDoc\(item 1 of a\)/.test(a[k]) || k === 'open')))); }
// display audio on / off from show control, against stand-in display computers
const pieces = [/function netAudioMap\(\)\{[^\n]*\}/, /function netAudioOn\(id\)\{[^\n]*\}/, /function netSendAudio\(id\)\{[^\n]*\}/, /function netToggleAudio\(id\)\{[^\n]*\}/, /function netSetAudioFor\(id,on\)\{[^\n]*\}/, /function ctlRun\(m\)\{[\s\S]*?\n\}\n/]
  .map((re) => { const m = src.match(re); if (!m) throw new Error('missing ' + re); return m[0]; }).join('\n');
const store = {}, sent = [], toasts = [];
const ctx = sandbox(pieces, { NETP: false, LV: null, state: { scenarios: [], active: null }, NET: { api: { send: (m) => sent.push(m) } }, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) },
  foAs: () => [], netAdopted: () => ['pcA', 'pcB'], netNum: (id) => ({ pcA: 1, pcB: 2 })[id] || 0, netRender() {}, toast: (t) => toasts.push(t), ctlLive: () => null, ctlWake() {}, ctlArtnet() {}, masterSet() {}, MASTER: { bo: { to: 0 } } });
const on = (id) => vm.runInContext(`netAudioOn(${JSON.stringify(id)})`, ctx), run = (m) => vm.runInContext(`ctlRun(${JSON.stringify(m)})`, ctx);
ok('display audio is on by default', on('pcB'));
run({ cmd: 'display-audio', arg: 'off', display: 2 }); ok('off: Display 2 off, Display 1 untouched', !on('pcB') && on('pcA'));
ok('off: sent to that display computer', JSON.stringify(sent.pop()) === JSON.stringify({ t: 'audio', on: false, as: [], to: 'pcB' }));
ok('off: kept like its Audio button', JSON.parse(store['ledviz-netaudio']).pcB === false);
run({ cmd: 'display-audio', arg: 'off', display: 2 }); ok('off again: nothing sent', sent.length === 0);
run({ cmd: 'display-audio', arg: 'toggle', display: 2 }); ok('toggle: on again', on('pcB') && sent.pop().on === true);
run({ cmd: 'display-audio', arg: 'off', display: 7 }); ok('unknown display: a message, nothing sent', toasts.pop() === 'Show control: no Display 7' && sent.length === 0);
vm.runInContext(`netToggleAudio('pcA')`, ctx); ok('the Audio button still works', !on('pcA') && sent.pop().on === false);

// what /status reports for each display computer
const st = src.match(/displays:(netAdopted\(\)[^\n]*?\.sort\(\(a,b\)=>a\.number-b\.number\))/);
const list = vm.runInNewContext(st[1], { netAdopted: () => ['b', 'a', 'x'], netNum: (id) => ({ a: 1, b: 2 })[id] || 0, netPlayer: (id) => (id === 'a' ? { online: true, info: { name: 'Left PC' } } : undefined), netAudioOn: (id) => id !== 'b', netVol: () => 80 });
ok('/status lists display computers by number with audio and volume', JSON.stringify(list) === JSON.stringify([{ number: 1, name: 'Left PC', online: true, audio: true, volume: 80 }, { number: 2, name: null, online: false, audio: false, volume: 80 }]), list);
done('page');
