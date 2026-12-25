// Shared helpers for StageWall's tests (plain Node, no packages needed).
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PAGE = path.join(ROOT, 'LEDVisualizer', 'Web', 'index.html');
const CONTROL = path.join(ROOT, 'chromium', 'control.js');

let fails = 0;
function ok(name, cond, detail) {
  if (!cond) fails++;
  console.log((cond ? '  ok   ' : '  FAIL ') + name + (!cond && detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''));
  return cond;
}
function done(what) { console.log(fails ? `${fails} FAILED` : `all ${what} checks passed`); process.exit(fails ? 1 : 0); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// the page's code, read from index.html: a piece from one marker to the next
const html = () => fs.readFileSync(PAGE, 'utf8');
function cut(src, from, to) {
  const i = src.indexOf(from); if (i < 0) throw new Error('not found in index.html: ' + from);
  const j = to ? src.indexOf(to, i + from.length) : src.length; if (j < 0) throw new Error('not found in index.html: ' + to);
  return src.slice(i, j);
}
// run pieces of the page in a sandbox with stand-ins
function sandbox(code, globals) { const ctx = Object.assign({}, globals); vm.createContext(ctx); vm.runInContext(code, ctx); return ctx; }

// Show Captain (https://github.com/vx-edgar/ShowCaptain): its real senders check that StageWall works with it.
// Uses SHOWCAPTAIN=/path/to/ShowCaptain, or a copy fetched once into tests/.showcaptain
function showCaptain() {
  let dir = process.env.SHOWCAPTAIN;
  if (!dir) {
    dir = path.join(__dirname, '.showcaptain');
    if (!fs.existsSync(path.join(dir, 'tc.js'))) { // always the same version, so a change there can't stop a release here
      console.log('  (fetching Show Captain from GitHub for the compatibility tests)');
      for (const a of [['init', '--quiet', dir], ['-C', dir, 'fetch', '--quiet', '--depth', '1', 'https://github.com/vx-edgar/ShowCaptain.git', '7a5426579eb5649196573c97d715716954a75399'], ['-C', dir, 'checkout', '--quiet', 'FETCH_HEAD']]) execFileSync('git', a, { stdio: 'inherit' });
    }
  }
  // commands.js loads an Ember+ library (Lawo consoles only): a stand-in, so Show Captain needs no npm install here
  const Module = require('module'), load = Module._load;
  Module._load = function (req, parent, isMain) { if (req === 'emberplus-connection') { try { return load.apply(this, arguments); } catch (e) { return { EmberClient: class {} }; } } return load.apply(this, arguments); };
  return { dir, TC: require(path.join(dir, 'tc.js')), commands: () => require(path.join(dir, 'commands.js')) };
}

// show control (chromium/control.js) started with a fake window that records what it passes to the page
function startControl() {
  const got = [], handlers = {}, tell = {};
  require(CONTROL)({ ipcMain: { on: (k, f) => (tell[k] = f), handle: (k, f) => (handlers[k] = f) }, getWin: () => ({ isDestroyed: () => false, webContents: { send: (_c, m) => got.push(m) } }) });
  tell['control-remote'](null, true); return { got, handlers, tell };
}

module.exports = { ROOT, PAGE, CONTROL, ok, done, wait, html, cut, sandbox, showCaptain, startControl };
