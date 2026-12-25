// The app as it is installed: closing right after a change, a drive that can't be written, a show file that brings code, a crash, the Licences
// window, and remote control of a display computer. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, page, until, wait } = H;
const P = 9441, DISP = 9442, R = 9443, exited = (p, ms = 15000) => Promise.race([new Promise((r) => (p.exitCode != null || p.signalCode ? r(true) : p.on('exit', () => r(true)))), wait(ms).then(() => false)]);
const DIALOG = "const {dialog,app:A}=E;global.asked=[];global.answer=0;dialog.showMessageBox=async(w,o)=>{o=o||w;asked.push(o.message);require('fs').appendFileSync(process.env.T_DOCS+'/asked.txt',o.message+'\\n');return {response:+(require('fs').existsSync(process.env.T_DOCS+'/yes'))}};setInterval(()=>{const f=process.env.T_DOCS+'/close',F=require('fs');if(!F.existsSync(f))return;F.rmSync(f);for(const w of E.BrowserWindow.getAllWindows())if(/StageWall Production/.test(w.getTitle()))w.close()},100);";
let a; const close = () => fs.writeFileSync(path.join(a.downloads, 'close'), ''); // the window's own close button
const welcome = "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();return 1";
(async () => {
  await H.screen(); const dir = H.assemble('prod'); a = H.launch(dir, P, { first: DIALOG }); await H.ready(P); await wait(1500); await inside(P, welcome);
  const file = path.join(a.docs, 'Test', 'Test.json'), show = () => JSON.parse(fs.readFileSync(file, 'utf8')), asked = () => { try { return fs.readFileSync(path.join(a.downloads, 'asked.txt'), 'utf8'); } catch (e) { return ''; } };
  await inside(P, "document.getElementById('b-new').click();await new Promise(r=>setTimeout(r,300));document.getElementById('pjn-n').value='Test';document.getElementById('pjn-f').requestSubmit();return 1"); await until(() => fs.existsSync(file)); await wait(2500);
  console.log('Saving:');
  if (process.getuid && process.getuid() === 0) { // (root may write everywhere: a folder in the way of the file does the same)
    await inside(P, `state.scenarios[0].name='While blocked';renderScn();return 1`); fs.mkdirSync(file + '.tmp'); } else fs.mkdirSync(file + '.tmp');
  await inside(P, 'commit();return 1'); ok('an automatic save that fails says so, and stays on the screen', /NOT saved/.test(await until(() => page(P, "return document.getElementById('save-bad')?.innerText"), 6000) || ''));
  ok('and the updater isn\'t told that it was saved', await inside(P, 'return await stagewallSave()') === false); H.shot('save-bad');
  close(); ok('closing asks first, and Go Back stays', await until(() => /couldn't be saved completely/.test(asked()), 8000) && a.exitCode == null && await inside(P, 'return 1') === 1, asked());
  fs.rmdirSync(file + '.tmp'); await page(P, "document.querySelector('#save-bad button').click();return 1"); ok('Try Again saves it, and the bar goes', await until(async () => !(await page(P, "return !!document.getElementById('save-bad')")) && show().scenarios[0].name === 'While blocked', 5000));
  await inside(P, "state.scenarios[0].name='The last fix';commit();return 1"); close(); ok('closed at once after a change: it closes', await exited(a)); ok('and the change is there', show().scenarios[0].name === 'The last fix', show().scenarios[0].name);
  a = H.launch(dir, P, { first: DIALOG }); await H.ready(P); await wait(1500);
  console.log('A crash:');
  await page(P, 'window.__was=1;return 1'); const log = () => fs.readFileSync(path.join(a.user, 'logs', 'stagewall.log'), 'utf8');
  { const t = (await (await fetch(`http://127.0.0.1:${P}/json`)).json()).find((x) => /index\.html/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); ws.send('{"id":1,"method":"Page.crash"}'); await wait(500); try { ws.close(); } catch (e) {} }
  ok('the page comes back', await until(() => page(P, 'if(window.__was||!PRJREADY)return 0;window.__first=1;return 1'), 20000)); await wait(3000); ok('and isn\'t loaded a second time', await page(P, 'return window.__first') === 1);
  close(); await exited(a);
  console.log('As it is installed, with its security policy:');
  const real = H.assemble('real', 'prod', undefined, true); a = H.launch(real, R); const errs = () => { try { return (fs.readFileSync(path.join(a.user, 'logs', 'stagewall.log'), 'utf8').match(/\[page (error|crashed)\].*/g) || []); } catch (e) { return []; } };
  ok('it starts', await H.ready(R)); await wait(1500); await page(R, "window.hit=0;window.blocked=[];addEventListener('securitypolicyviolation',e=>blocked.push(e.violatedDirective+' '+(e.blockedURI||'')+' '+(e.sample||'')));" + welcome);
  await page(R, "stagewallMenu('demo');return 1"); ok('the demo show plays', await until(() => page(R, "return PRJ&&PRJ.name==='StageWall Demo'&&collectMedia().files.length===11&&netLiveNow().vT>1"), 15000)); await page(R, "aoOpen();stagewallMenu('ndiout');return 1"); await wait(2500);
  ok('NDI Output links to ndi.video', await page(R, "return !!document.querySelector('dialog[open] a[href=\"https://ndi.video/\"]')"));
  ok('nothing of its own is stopped', (await page(R, 'return blocked')).length === 0 && !errs().length, [await page(R, 'return blocked'), errs()]);
  await page(R, "document.body.insertAdjacentHTML('beforeend','<img src=\"data:,x\" onerror=\"window.hit=1\"><div onclick=\"window.hit=1\" id=\"zz\"></div><iframe srcdoc=\"<script>parent.hit=1<\\/script>\"></iframe>');document.getElementById('zz').click();return 1"); await wait(800); ok('code that gets into a panel doesn\'t run', await page(R, 'return window.hit') === 0 && (await page(R, 'return blocked.length')) >= 2);
  { const evil = path.join(a.docs, 'Evil'), f = path.join(evil, 'Evil.json'); fs.mkdirSync(evil, { recursive: true }); const s = JSON.parse(fs.readFileSync(path.join(a.docs, 'StageWall Demo', 'StageWall Demo.json'), 'utf8')), x = '"><img src=x onerror=window.hit=2>'; for (const q of [s, ...s.scenarios.map((c) => c.snap)]) Object.assign(q.screens[0], { curves: [{ p: x, a: x }, { p: 2, a: x }], pw: x, name: x }); s.comp = { w: x, h: x }; fs.writeFileSync(f, JSON.stringify(s));
    await page(R, `const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(s))}],'Evil.json',{type:'application/json'}));const e=document.getElementById('b-open');e.files=dt.files;e.dispatchEvent(new Event('change'));return 1`); ok('a strange show opens as a project of its own', await until(() => page(R, "return PRJ&&/^Evil/.test(PRJ.name)"), 10000)); await page(R, "select('s1');renderProps();return 1"); await wait(800); ok('a show file with code in its numbers: nothing runs, nothing appears', await page(R, "return window.hit===0&&!document.querySelector('#props img,#list img,#cv-rows img')"), await page(R, 'return [hit]')); }
  console.log('Remote control and the backup password:');
  H.launch(H.assemble('disp', 'disp'), DISP); const own = await until(() => page(R, 'return NET.players.filter(p=>p.online).map(p=>p.id)[0]'), 40000); ok('a display computer is added', !!own);
  const key = await page(R, `return NET.api.session(${JSON.stringify(own)})`), get = async (d) => (await fetch('http://127.0.0.1:47812/displays?dir=' + d)).status; ok('remote control gets its pass, and only that opens it', /^[0-9a-f]{48}$/.test(key) && await get(key) === 200 && await get(await page(R, 'return NET.info.id')) === 403);
  H.quit(); done('safety');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
