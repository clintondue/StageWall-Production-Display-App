// Remote control on the display computer (chromium/remote.js), with a stand-in for the system's mouse and keyboard
const path = require('path'), cp = require('child_process'), Module = require('module'), { ROOT, ok, done } = require('./lib'), L = [];
Object.defineProperty(process, 'platform', { value: 'linux' }); cp.execFile = (_c, a, f) => { L.push(a.join(' ')); setImmediate(f, null); };
let JXA = ''; cp.spawn = (_c, a) => { JXA = a[a.length - 1]; return { on() {}, stderr: { on() {} }, stdin: { write() {} } }; };
const load = Module._load, one = { id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 }, scaleFactor: 1 };
Module._load = function (r) { return r === 'electron' ? { desktopCapturer: {}, screen: { getAllDisplays: () => [one], getPrimaryDisplay: () => one } } : load.apply(this, arguments); };
const R = require(path.join(ROOT, 'chromium', 'remote.js'))({ isAllowed: () => true }), wait = () => new Promise((r) => setTimeout(r, 50));
(async () => {
  R.watch('v', true); R.input({ d: 1, ev: [{ t: 'd', b: 0 }, { t: 'k', c: 'ControlLeft' }, { t: 'k', c: 'KeyA' }, { t: 'ku', c: 'KeyA' }] }); await wait();
  ok('what is pressed stays pressed while someone is there', L.join() === 'mousedown 1,keydown Control_L,keydown a,keyup a', L);
  L.length = 0; R.watch('v', false); await wait(); ok('when nobody is there any more, it is let go', L.join() === 'mouseup 1,keyup Control_L', L);
  L.length = 0; R.watch('v', true); R.watch('v', false); await wait(); ok('only once', !L.length, L);
  // Mac: the helper's own script, with a stand-in for the system. Each press and release says which click it is
  Object.defineProperty(process, 'platform', { value: 'darwin' }); require(path.join(ROOT, 'chromium', 'remote.js'))({ isAllowed: () => true }).watch('m', true);
  let now = 1000, at = { x: 50, y: 50 }; const C = []; const $ = Object.assign(() => null, { NSEvent: { doubleClickInterval: .5 }, CGEventCreate: () => 0, CGEventGetLocation: () => at, CGEventCreateMouseEvent: (_s, t) => ({ t, n: 0 }), CGEventSetIntegerValueField: (e, f, v) => { if (f === 1) e.n = v; }, CGEventPost: (_t, e) => C.push(e.t + ':' + e.n) });
  const handle = new Function('$', 'ObjC', 'Date', JXA + ';return handle')($, { import() {} }, { now: () => now }), click = (b = 0) => { C.length = 0; handle('D ' + b); handle('U ' + b); return C.join(); };
  ok('Mac: one click', click() === '1:1,2:1', C); now += 200; ok('a quick second one is a double-click', click() === '1:2,2:2', C); now += 900; ok('a late one is a click of its own', click() === '1:1,2:1', C);
  now += 200; at = { x: 90, y: 50 }; ok('so is one in another place', click() === '1:1,2:1', C); now += 200; ok('and one with the other button', click(1) === '3:1,4:1', C);
  done('remote control');
})();
