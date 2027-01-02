// StageWall Production and StageWall Display running for real (Electron), controlled the way Show Captain does it:
// OSC / HTTP with Show Captain's sender, MIDI timecode through the MIDI input handler, Art-Net timecode over UDP.
// Each check runs with Production's window open and minimized. Needs Linux with Xvfb, openbox and xdotool, and
// ELECTRON=/path/to/electron (the version the installers use). Run: node tests/app/app.test.js
const fs = require('fs'), path = require('path'), os = require('os'), dgram = require('dgram'), { spawn, execFileSync } = require('child_process');
const { ROOT, ok, done, wait, showCaptain } = require('../lib');
const SC = showCaptain(), { runStep } = SC.commands(), TC = SC.TC;
const ELECTRON = process.env.ELECTRON || (() => { try { return require('electron'); } catch (e) { return ''; } })();
if (!ELECTRON || !fs.existsSync(ELECTRON)) { console.log('Set ELECTRON to the Electron binary (or npm install electron) to run the app test.'); process.exit(1); }

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-app-')), XD = ':' + (90 + Math.floor(Math.random() * 8));
const procs = [];
function assemble(role) { // the same files the installers put in resources/app
  const d = path.join(TMP, role); fs.mkdirSync(d);
  for (const f of fs.readdirSync(path.join(ROOT, 'chromium'))) if (/\.(js|png)$/.test(f)) fs.copyFileSync(path.join(ROOT, 'chromium', f), path.join(d, f));
  fs.copyFileSync(path.join(ROOT, 'chromium', role === 'disp' ? 'package.display.json' : 'package.json'), path.join(d, 'package.json'));
  fs.cpSync(path.join(ROOT, 'LEDVisualizer', 'Web'), path.join(d, 'web'), { recursive: true }); return d;
}
const env = Object.assign({}, process.env, { DISPLAY: XD, STAGEWALL_NO_UPDATE: '1', STAGEWALL_NO_UPDATE_CHECK: '1', STAGEWALL_TEST_APART: '1' });
const start = (cmd, args) => { const p = spawn(cmd, args, { env, stdio: 'ignore' }); procs.push(p); return p; };
function quit() { for (const p of procs.reverse()) try { p.kill(); } catch (e) {} }
process.on('exit', quit); process.on('SIGINT', () => process.exit(1));

// DevTools: evaluate in a page
async function page(port, js) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), t = list.find((x) => x.type === 'page' && /index\.html/.test(x.url));
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  const r = await new Promise((res) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true } })); });
  ws.close(); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value;
}
const PROD = 9311, DISP = 9312;
const live = () => page(PROD, "const p=NET.players[0],l=p&&p.status&&p.status.live;if(!l)return null;const r=Object.assign({},l);if(r.playing)r.T+=(Date.now()-(p.seen||Date.now()))/1000;return r");
const osc = (a, args = '') => runStep({ type: 'osc', host: '127.0.0.1', port: 47816, address: a, args });
const status = async () => (await fetch('http://127.0.0.1:47815/status')).json();
const xdo = (...a) => execFileSync('xdotool', a, { env }).toString().trim();
let WIN = '';
const minimize = async () => { xdo('windowminimize', WIN); await wait(1500); }, restore = async () => { xdo('windowactivate', WIN); await wait(1500); };
const until = async (fn, ms = 4000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { try { v = await fn(); if (v) return v; } catch (e) {} await wait(200); } return v; };

async function round(minimized) {
  const tag = minimized ? ' (Production minimized)' : ' (window open)';
  await restore(); if (minimized) await minimize();
  ok('Production ' + (minimized ? 'minimized: the display computer runs on its own clock' : 'window open: the display computer follows it'), (await page(PROD, 'return !!NET.free')) === minimized);
  await osc('/stagewall/pause', '1'); await osc('/stagewall/pause', '0');
  let L = await until(async () => { const l = await live(); return l && l.playing === false && l; }); ok('pause reaches the display' + tag, L && L.playing === false, L);
  const t1 = L && L.T; await wait(1500); L = await live(); ok('it stays paused' + tag, L && !L.playing && Math.abs(L.T - t1) < 0.05, L);
  await osc('/stagewall/play', '1'); L = await until(async () => { const l = await live(); return l && l.playing && l; }); ok('play reaches the display' + tag, L && L.playing, L);
  await osc('/stagewall/go', '1'); L = await until(async () => { const l = await live(); return l && l.T < 3 && l; }); ok('go 1 restarts the scenario on the display' + tag, L && L.T < 3, L);
  await osc('/stagewall/display/1/audio', '0'); ok('display audio off' + tag, (await until(async () => (await page(PROD, 'return NET.players[0].status.audio')) === false)) === true);
  await osc('/stagewall/display/1/audio', '1'); ok('display audio on' + tag, await until(async () => (await page(PROD, 'return NET.players[0].status.audio')) === true));
  // blackout with a 2 s fade: the display computer's outputs fade, then black
  await osc('/stagewall/blackout', '1 2'); await wait(1000); const mid = await page(DISP, 'return masterK()');
  ok('blackout fades on the display computer (about half after 1 s)' + tag, mid > 0.2 && mid < 0.8, mid);
  ok('then black, and /status says so' + tag, (await until(async () => (await page(DISP, 'return masterK()')) === 0)) && (await status()).blackout === true);
  await osc('/stagewall/master', '0.5'); await osc('/stagewall/blackout/off'); ok('blackout off comes back to master 50 %' + tag, Math.abs((await until(async () => { const k = await page(DISP, 'return masterK()'); return k > 0.45 && k; })) - 0.5) < 0.01);
  await osc('/stagewall/master', '1'); await until(async () => (await page(DISP, 'return masterK()')) === 1);
  // MIDI timecode (Show Captain's MTC full frames, 25 fps) into the MIDI input handler
  await osc('/stagewall/pause', '1'); await wait(800);
  await page(PROD, 'CTL.set.tcsrc="mtc";CTL.set.mtc=true;CTL.set.offTc="00:00:00:00";return 1');
  const R25 = TC.RATES['25'];
  const mtc = async (from, secs) => { for (let t = from; t < from + secs; t += 0.04) { await page(PROD, `ctlMidi({data:${JSON.stringify(TC.mtcFullFrame(TC.framesToTC(Math.round(t * 25), R25), R25))}});return 1`); await wait(40); } };
  await mtc(5, 2.5); L = await live(); ok('MIDI timecode at 00:00:05 runs the display near 7.5 s' + tag, L && L.playing && Math.abs(L.T - 7.5) < 0.6, L);
  await mtc(12, 2.5); L = await live(); ok('a jump to 00:00:12 moves it near 14.5 s' + tag, L && Math.abs(L.T - 14.5) < 0.6, L);
  { const T0 = L && L.T; await wait(2000); L = await live(); ok('timecode stopped: the display keeps playing' + tag, L && L.playing && L.T > T0 + 1, L); }
  // Art-Net timecode over UDP 6454, the packets Show Captain broadcasts
  await page(PROD, 'CTL.set.tcsrc="artnet";CTL.code=null;CTL.meas=null;return (await window.stagewall.control.artnet(true)).ok');
  const u = dgram.createSocket({ type: 'udp4', reuseAddr: true }); await new Promise((r) => u.bind(0, r)); u.setBroadcast(true);
  const art = async (from, secs) => { for (let n = Math.round(from * 25); n < (from + secs) * 25; n++) { u.send(Buffer.from(TC.artTimeCode(TC.framesToTC(n, R25), R25)), 6454, '255.255.255.255'); await wait(40); } };
  await art(20, 2.5); L = await live(); ok('Art-Net timecode at 00:00:20 runs the display near 22.5 s' + tag, L && L.playing && Math.abs(L.T - 22.5) < 0.6, L);
  { const from = await page(PROD, 'return CTL.from'); ok('Show Control shows the address it comes from' + tag, /^\d+\.\d+\.\d+\.\d+$/.test(from || ''), from); }
  { const T0 = L && L.T; await wait(2000); L = await live(); ok('Art-Net stopped: the display keeps playing' + tag, L && L.playing && L.T > T0 + 1, L); }
  u.close(); await page(PROD, 'CTL.set.mtc=false;CTL.set.tcsrc="mtc";await window.stagewall.control.artnet(false);return 1');
  await osc('/stagewall/play', '1'); await wait(1000);
  await restore(); let st; ok('restored: Production and the display agree' + tag, await until(async () => { L = await live(); st = await status(); return L && Math.abs(L.T - st.time) < 0.5 && L.playing === st.playing; }), { display: L, production: st && st.time });
}

// crash logs: the window's page crashes, then the whole app; Production comes back and offers the report, which holds it all
async function crashes(prod) {
  console.log('Crash logs:');
  const UD = path.join(TMP, 'ud-prod'), OUT = path.join(TMP, 'report.zip'), logs = () => fs.readFileSync(path.join(UD, 'logs', 'stagewall.log'), 'utf8');
  const bar = () => until(() => page(PROD, "const n=document.getElementById('crash-note');return n&&n.textContent"), 40000);
  ok('nothing to report after a normal start', !(await page(PROD, "return !!document.getElementById('crash-note')")) && /started · engine \d/.test(logs()));
  await page(PROD, "setTimeout(()=>{throw new Error('a test error')},0);return 1"); await wait(800); ok('an error in the page is in the log', /\[page error\].*a test error/.test(logs()), logs());
  const list = await (await fetch(`http://127.0.0.1:${PROD}/json`)).json(), t = list.find((x) => x.type === 'page' && /index\.html/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r)); ws.send(JSON.stringify({ id: 1, method: 'Page.crash' })); await wait(3000); try { ws.close(); } catch (e) {}
  ok('the page crashed: it loads again and offers the report', /had a crash/.test(await bar() || '')); ok('and it is in the log', /\[page crashed\]/.test(logs()), logs());
  const P = procs[procs.length - 1]; P.kill('SIGKILL'); await wait(2500);
  // the same app again, with the file dialog answered for it
  fs.writeFileSync(path.join(prod, 'test-main.js'), `const {dialog,shell}=require('electron');dialog.showSaveDialog=async()=>({canceled:false,filePath:${JSON.stringify(OUT)}});shell.showItemInFolder=()=>{};require('./main.js');`);
  const pk = path.join(prod, 'package.json'), j = JSON.parse(fs.readFileSync(pk, 'utf8')); j.main = 'test-main.js'; fs.writeFileSync(pk, JSON.stringify(j));
  const again = () => start(ELECTRON, ['--no-sandbox', `--remote-debugging-port=${PROD}`, `--user-data-dir=${UD}`, prod]);
  let p = again(); ok('the app was killed: the next start says so', /close normally/.test(await bar() || ''));
  if (process.env.SHOTS) try { execFileSync('import', ['-window', 'root', path.join(process.env.SHOTS, 'crash-bar.png')], { env }); } catch (e) {}
  await page(PROD, "document.querySelector('#crash-note [data-a=s]').click();return 1"); await until(() => fs.existsSync(OUT) && fs.statSync(OUT).size > 500, 15000); await wait(500);
  const z = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),*z.namelist());print(z.read("report.txt").decode());print(z.read("stagewall.log").decode())', OUT]).toString();
  ok('Save Crash Report makes a .zip with the report, the log and a crash file', /^None report\.txt .*stagewall\.log.*\.dmp/.test(z) && /Engine\s+Electron \d/.test(z) && /a test error/.test(z), z.slice(0, 1500));
  ok('without the user\'s home folder in it', !z.includes(os.homedir() + '/'));
  if (process.env.SHOTS) fs.copyFileSync(OUT, path.join(process.env.SHOTS, 'report.zip'));
  p.kill('SIGTERM'); await wait(3000); p = again(); await until(() => page(PROD, 'return !!NET'), 30000); await wait(6000);
  ok('closed normally: the next start says nothing', !(await page(PROD, "return !!document.getElementById('crash-note')")), logs());
}

(async () => {
  console.log('Starting a screen, StageWall Display and StageWall Production…');
  start('Xvfb', [XD, '-screen', '0', '1600x1000x24', '-nolisten', 'tcp']); await wait(1500); start('openbox', []); await wait(1000);
  const disp = assemble('disp'), prod = assemble('prod');
  start(ELECTRON, ['--no-sandbox', `--remote-debugging-port=${DISP}`, `--user-data-dir=${path.join(TMP, 'ud-disp')}`, disp]); await wait(4000);
  start(ELECTRON, ['--no-sandbox', `--remote-debugging-port=${PROD}`, `--user-data-dir=${path.join(TMP, 'ud-prod')}`, prod]);
  await until(() => page(PROD, 'return !!NET&&PRJREADY'), 40000); await wait(1000); await page(PROD, "document.getElementById('welcome')?.close();return 1");
  ok('show control is off at first', /is off/.test((await status()).error || ''));
  await page(PROD, "stagewallMenu('prefs');await new Promise(r=>setTimeout(r,600));document.querySelector('#ctl-dlg [data-s=remote]').click();document.querySelector('#pref-dlg [data-prefx]').click();return 1");
  const st = await until(async () => { const s = await status(); return s.displays && s.displays.length && s.displays[0].online && s; }, 40000);
  ok('Production started, found StageWall Display and added it as Display 1', st && st.displays[0].number === 1, st);
  if (!st) done('app');
  await until(async () => (await live()) != null, 15000);
  WIN = await until(() => xdo('search', '--name', 'StageWall Production').split('\n')[0], 10000);
  await round(false); await round(true);
  console.log('Minimize and restore with no commands:');
  await osc('/stagewall/play', '1'); await wait(1000); await minimize(); const free = await page(PROD, 'return !!NET.free'); await wait(4000); await restore(); await wait(1500);
  const L = await live(), s = await status(); ok('the display keeps playing on its own, and Production picks up from it', free && L && L.playing && s.playing && Math.abs(L.T - s.time) < 0.5, { display: L, production: s.time });
  await crashes(prod);
  quit(); done('app');
})().catch((e) => { console.log('  FAIL ' + e.stack); quit(); process.exit(1); });
