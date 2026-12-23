// The Production page: it loads, and show-control commands do what the buttons do.
const vm = require('vm');
const { ok, done, html, cut, sandbox } = require('./lib');
const src = html();
const scripts = [...src.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
let parsed = true; scripts.forEach((code, i) => { try { new vm.Script(code, { filename: 'inline-' + i }); } catch (e) { parsed = false; console.log(e.message); } });
ok(`all ${scripts.length} inline scripts of index.html parse`, parsed);

// display audio on / off from show control, against stand-in display computers
const pieces = [/function netAudioMap\(\)\{[^\n]*\}/, /function netAudioOn\(id\)\{[^\n]*\}/, /function netSendAudio\(id\)\{[^\n]*\}/, /function netToggleAudio\(id\)\{[^\n]*\}/, /function netSetAudioFor\(id,on\)\{[^\n]*\}/, /function ctlRun\(m\)\{[\s\S]*?\n\}\n/]
  .map((re) => { const m = src.match(re); if (!m) throw new Error('missing ' + re); return m[0]; }).join('\n');
const store = {}, sent = [], toasts = [];
const ctx = sandbox(pieces, { NETP: false, LV: null, state: { scenarios: [], active: null }, NET: { api: { send: (m) => sent.push(m) } }, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) },
  netAdopted: () => ['pcA', 'pcB'], netNum: (id) => ({ pcA: 1, pcB: 2 })[id] || 0, netRender() {}, toast: (t) => toasts.push(t), ctlLive: () => null, ctlWake() {}, ctlArtnet() {}, masterSet() {}, MASTER: { bo: { to: 0 } } });
const on = (id) => vm.runInContext(`netAudioOn(${JSON.stringify(id)})`, ctx), run = (m) => vm.runInContext(`ctlRun(${JSON.stringify(m)})`, ctx);
ok('display audio is on by default', on('pcB'));
run({ cmd: 'display-audio', arg: 'off', display: 2 }); ok('off: Display 2 off, Display 1 untouched', !on('pcB') && on('pcA'));
ok('off: sent to that display computer', JSON.stringify(sent.pop()) === JSON.stringify({ t: 'audio', on: false, to: 'pcB' }));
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
