// Runs the real apps (Electron) for tests: a screen of their own, the same files the installers pack, and a way to run code in the page.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process');
const { ROOT, wait } = require('../lib');
const ELECTRON = process.env.ELECTRON || (() => { try { return require('electron'); } catch (e) { return ''; } })();
if (!ELECTRON || !fs.existsSync(ELECTRON)) { console.log('Set ELECTRON to the Electron binary (or npm install electron) to run the app tests.'); process.exit(1); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-app-')), XD = ':' + (70 + Math.floor(Math.random() * 20)), procs = [];
const quit = () => { for (const p of procs.reverse()) try { p.kill('SIGKILL'); } catch (e) {} try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {} };
process.on('exit', quit); process.on('SIGINT', () => process.exit(1));
// the apps carry StageWall's own WAV reader where Electron has FFmpeg, so the tests run with it too: it is loaded first, and Electron then leaves its own alone
const WAVE = path.join(TMP, 'libffmpeg.so'); execFileSync(process.env.CC || 'cc', ['-O2', '-fvisibility=hidden', '-shared', '-fPIC', '-Wl,-soname,libffmpeg.so', '-o', WAVE, path.join(ROOT, 'chromium', 'native', 'swwave.c')], { stdio: ['ignore', 'ignore', 'inherit'] });
const env = Object.assign({}, process.env, { DISPLAY: XD, ...(process.env.STAGEWALL_JUDGE ? {} : { LD_PRELOAD: WAVE }), STAGEWALL_NO_UPDATE: '1', STAGEWALL_NO_UPDATE_CHECK: '1', STAGEWALL_TEST_APART: '1' });
async function screen() { for (const [c, a] of [['Xvfb', [XD, '-screen', '0', '1600x1000x24', '-nolisten', 'tcp']], ['openbox', []]]) { procs.push(spawn(c, a, { env, stdio: 'ignore' })); await wait(1200); } }
// the app as the installers pack it, from a folder of the repository (this version, or an older one checked out elsewhere)
// (real: the page exactly as it is installed; else the tests get a way in, and its security policy, which would stop that, is left out)
function assemble(name, role = 'prod', root = ROOT, real = false) {
  const d = path.join(TMP, name), c = path.join(root, 'chromium'); fs.mkdirSync(d);
  for (const f of fs.readdirSync(c)) if (/\.(js|png|wasm)$/.test(f)) fs.copyFileSync(path.join(c, f), path.join(d, f));
  if (role !== 'disp' && fs.existsSync(path.join(c, 'demo'))) fs.cpSync(path.join(c, 'demo'), path.join(d, 'demo'), { recursive: true });
  fs.copyFileSync(path.join(c, role === 'disp' ? 'package.display.json' : 'package.json'), path.join(d, 'package.json'));
  fs.cpSync(path.join(root, 'LEDVisualizer', 'Web'), path.join(d, 'web'), { recursive: true });
  if (root === ROOT) fs.copyFileSync(path.join(ROOT, 'downloads', 'THIRD-PARTY.md'), path.join(d, 'THIRD-PARTY.md')); if (real) return d;
  // a way in for the tests: the page's own variables can't be reached from outside
  const w = path.join(d, 'web', 'index.html'), h = fs.readFileSync(w, 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''), at = h.lastIndexOf('\nfunction start(d){'); if (at < 0) throw new Error('no start() in the page');
  fs.writeFileSync(w, h.slice(0, at) + '\nwindow.__in=c=>eval(c);' + h.slice(at)); return d;
}
// starts one; docs is its Documents folder. first: extra code run before the app's own (stand-ins for the system's windows)
function launch(dir, port, { user = 'ud-' + port, docs = 'docs-' + port, more = {}, first = '', args = [] } = {}) {
  const D = path.join(TMP, docs), U = path.join(TMP, user); fs.mkdirSync(D, { recursive: true });
  const pk = path.join(dir, 'package.json'), j = JSON.parse(fs.readFileSync(pk, 'utf8')); if (j.main !== 'test-main.js') { j.main = 'test-main.js'; fs.writeFileSync(pk, JSON.stringify(j)); }
  fs.writeFileSync(path.join(dir, 'test-main.js'), `const E=require('electron'),{app}=E;app.setPath('documents',process.env.T_DOCS);app.setPath('downloads',process.env.T_DOCS);${first};require('./main.js');`);
  const log = fs.openSync(path.join(TMP, 'log-' + port + '.txt'), 'a');
  const p = spawn(ELECTRON, ['--no-sandbox', '--enable-unsafe-swiftshader', `--remote-debugging-port=${port}`, `--user-data-dir=${U}`, ...args, dir], { env: Object.assign({}, env, { T_DOCS: D }, more), stdio: ['ignore', log, log] });
  procs.push(p); return Object.assign(p, { port, docs: path.join(D, 'StageWall'), downloads: D, user: U, log: () => fs.readFileSync(path.join(TMP, 'log-' + port + '.txt'), 'utf8') });
}
async function page(port, js) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), t = list.find((x) => x.type === 'page' && /index\.html/.test(x.url)); if (!t) throw new Error('no page yet');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  const r = await new Promise((res, rej) => { ws.onclose = () => rej(new Error('the page went away')); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true } })); });
  ws.close(); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value;
}
// the same, inside the page's own code
const inside = (port, js) => page(port, `return __in(${JSON.stringify(`(async()=>{${js}\n})()`)})`);
const until = async (fn, ms = 10000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { try { v = await fn(); if (v) return v; } catch (e) {} await wait(250); } return v; };
const ready = (port) => until(() => page(port, 'return PRJREADY'), 40000);
const shot = (name) => { if (process.env.SHOTS) try { fs.mkdirSync(process.env.SHOTS, { recursive: true }); execFileSync('import', ['-window', 'root', path.join(process.env.SHOTS, name + '.png')], { env }); } catch (e) {} };
// a killed app lets go of its debugging port a moment later: wait for that before it starts again
const free = (port) => until(() => new Promise((r) => { const s = require('net').createServer().on('error', () => r(false)).listen(port, '127.0.0.1', () => s.close(() => r(true))); }), 20000);
module.exports = { ELECTRON, free, TMP, env, screen, assemble, launch, page, inside, until, ready, shot, quit, wait };
