// Remote control on the display computer (chromium/remote.js), with a stand-in for the system's mouse and keyboard
const path = require('path'), cp = require('child_process'), Module = require('module'), { ROOT, ok, done } = require('./lib'), L = [];
Object.defineProperty(process, 'platform', { value: 'linux' }); cp.execFile = (_c, a, f) => { L.push(a.join(' ')); setImmediate(f, null); };
const load = Module._load, one = { id: 1, bounds: { x: 0, y: 0, width: 100, height: 100 }, scaleFactor: 1 };
Module._load = function (r) { return r === 'electron' ? { desktopCapturer: {}, screen: { getAllDisplays: () => [one], getPrimaryDisplay: () => one } } : load.apply(this, arguments); };
const R = require(path.join(ROOT, 'chromium', 'remote.js'))({ isAllowed: () => true }), wait = () => new Promise((r) => setTimeout(r, 50));
(async () => {
  R.watch('v', true); R.input({ d: 1, ev: [{ t: 'd', b: 0 }, { t: 'k', c: 'ControlLeft' }, { t: 'k', c: 'KeyA' }, { t: 'ku', c: 'KeyA' }] }); await wait();
  ok('what is pressed stays pressed while someone is there', L.join() === 'mousedown 1,keydown Control_L,keydown a,keyup a', L);
  L.length = 0; R.watch('v', false); await wait(); ok('when nobody is there any more, it is let go', L.join() === 'mouseup 1,keyup Control_L', L);
  L.length = 0; R.watch('v', true); R.watch('v', false); await wait(); ok('only once', !L.length, L);
  done('remote control');
})();
