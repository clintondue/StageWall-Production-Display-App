// Updating and going back, in the real windows' place stand-ins that answer: nothing installs during a show, a damaged download is refused,
// the project is saved first, and "When I Close StageWall" opens the installer at the end. Needs Linux with Xvfb, and ELECTRON
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), { ROOT, ok, done } = require('../lib'), H = require('./harness');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex'), exe = (v) => Buffer.from('installer ' + v + ' '.repeat(50000));
(async () => {
  await H.screen(); let bad = false; const D = 'https://github.com/clintondue/StageWall-Downloads/releases/download/';
  let list = ['1.6.0', '1.4.1', '1.4.0'].map((v) => ({ tag_name: 'v' + v, html_url: 'https://github.com/r/' + v, published_at: '2026-12-25T00:00:00Z', body: '', assets: [{ name: 'StageWall.Production.Setup.exe', size: exe(v).length, digest: 'sha256:' + sha(exe(v)), browser_download_url: D + 'v' + v + '/StageWall.Production.Setup.exe' }] }));
  const hits = []; const srv = http.createServer((q, r) => { hits.push(q.url); if (q.url === '/list') return r.end(JSON.stringify(list)); const v = /v(\d+\.\d+\.\d+)/.exec(q.url)[1], b = Buffer.from(exe(v)); if (bad) b[5] ^= 1; r.end(b); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const dir = path.join(H.TMP, 'upd'), out = path.join(H.TMP, 'out.jsonl'), dl = path.join(H.TMP, 'dl'); fs.mkdirSync(dir); fs.mkdirSync(dl);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"t","main":"m.js"}');
  fs.writeFileSync(path.join(dir, 'm.js'), `const E=require('electron'),fs=require('fs'),{app,dialog,shell,net,BrowserWindow}=E,say=o=>fs.appendFileSync(${JSON.stringify(out)},JSON.stringify(o)+'\\n');
    app.setPath('downloads',${JSON.stringify(dl)});let answers=[];const asked=[];
    dialog.showMessageBox=async(w,o)=>{o=o||w;asked.push(o);const a=answers.shift(),i=o.buttons.findIndex(b=>b===a);say({ask:o.message,detail:o.detail,buttons:o.buttons,chose:a});return {response:i<0?(o.cancelId??0):i}};
    shell.openPath=async f=>{say({open:f});return ''};shell.showItemInFolder=()=>{};shell.openExternal=()=>{};
    const rq=net.request.bind(net);net.request=o=>rq({...o,url:o.url.replace('https://github.com/clintondue/StageWall-Downloads','http://127.0.0.1:${port}')});
    const quit=app.quit.bind(app);let quits=0;app.quit=()=>{quits++;say({quit:quits})};
    app.whenReady().then(async()=>{const win=new BrowserWindow({show:true});await win.loadURL('data:text/html,<script>window.on="";window.saved=[];window.stagewallShowOn=()=>on;window.stagewallSave=w=>{saved.push(w);return true};window.stagewallSay=t=>{window.said=t}</script>');
      Object.defineProperty(process,'platform',{value:'win32'});const P=js=>win.webContents.executeJavaScript(js);
      const U=require(${JSON.stringify(path.join(ROOT, 'chromium', 'update.js'))})({app,name:'StageWall Production',version:'1.4.1',build:{build:'abcdef0',date:'2026-12-25 10:00'},getWin:()=>win});
      const step=async(name,ans,f)=>{answers=ans;say({step:name});try{say({result:await f()})}catch(e){say({error:e.stack})}say({saved:await P('saved.splice(0)')});quits=0};
      await P('on="A show is playing on this computer\\'s outputs."');
      await step('by itself during a show',[],()=>U.check(false));await step('from the menu during a show',['OK'],()=>U.check(true));await step('back during a show',['OK'],()=>U.back());
      await P('on=""');await step('later',['Later'],()=>U.check(false));await step('put off: not asked again',[],()=>U.check(false));
      process.env.X=1;await step('damaged',['Download…','OK'],async()=>{await rqBad(1);const r=await U.check(true);await rqBad(0);return r});
      await step('download, then a show starts',['Download…','Not Now'],async()=>{const p=U.check(true);const t=setInterval(()=>{if(fs.readdirSync(${JSON.stringify(dl)}).length){P('on="The show is locked."');clearInterval(t)}},1);const r=await p;await P('on=""');return r});
      await step('install now',['Download…','Install Now'],()=>U.check(true));await new Promise(r=>setTimeout(r,1800));
      await step('back to 1.4.0',['StageWall 1.4.0','Install Now'],()=>U.back());await new Promise(r=>setTimeout(r,1800));
      U.setAuto(false);say({auto:U.auto()});
      await step('when I close',['Download…','When I Close StageWall'],async()=>{await rqBad(2);return U.check(true)});say({said:await P('window.said')});app.quit=quit;quit()});
    async function rqBad(v){await new Promise(r=>rq({url:'http://127.0.0.1:${port}/bad'+v}).on('response',x=>{x.on('data',()=>{});x.on('end',r)}).end())}`);
  srv.removeAllListeners('request'); srv.on('request', (q, r) => { hits.push(q.url); if (q.url === '/bad2') { list = list.slice().sort((a, b) => (a.tag_name < b.tag_name ? 1 : -1)).slice(0, 1); return r.end('ok'); } if (/^\/bad/.test(q.url)) { bad = q.url === '/bad1'; return r.end('ok'); } if (q.url === '/list') return r.end(JSON.stringify(list)); const v = /v(\d+\.\d+\.\d+)/.exec(q.url)[1], b = Buffer.from(exe(v)); if (bad) b[5] ^= 1; r.end(b); });
  const { spawn } = require('child_process'); const p = spawn(process.env.ELECTRON || require('electron'), ['--no-sandbox', '--user-data-dir=' + path.join(H.TMP, 'ud'), dir], { env: Object.assign({}, H.env, { STAGEWALL_TEST_RELEASES: `http://127.0.0.1:${port}/list` }), stdio: 'ignore' });
  const ended = await Promise.race([new Promise((r) => p.on('exit', () => r(true))), H.wait(60000)]); if (!ended) p.kill('SIGKILL');
  const S = {}; let c = null; for (const l of fs.readFileSync(out, 'utf8').trim().split('\n').map((x) => JSON.parse(x))) { if (l.step) c = S[l.step] = []; else (c || []).push(l); }
  if (process.env.V) console.log(JSON.stringify(S, null, 1));
  const g = (s, k) => (S[s] || []).filter((x) => k in x).map((x) => x[k]), asks = (s) => (S[s] || []).filter((x) => x.ask);
  ok('during a show it doesn\'t ask by itself', !asks('by itself during a show').length && g('by itself during a show', 'result')[0] === 'show');
  ok('and the menu says why not', /Not during a show/.test(asks('from the menu during a show')[0]?.ask) && /playing on this computer/.test(asks('from the menu during a show')[0]?.detail));
  ok('going back isn\'t possible then either', /Not during a show/.test(asks('back during a show')[0]?.ask));
  ok('it offers the new version, and Later is respected', /1\.6\.0 is available/.test(asks('later')[0]?.ask) && !asks('put off: not asked again').length);
  ok('it says that Go Back undoes it only when an earlier version is there', /Go Back to a Previous Version undoes it\./.test(asks('later')[0]?.detail) && /You choose when it is installed\.$/.test(asks('when I close')[0]?.detail), [asks('later')[0], asks('when I close')[0]]);
  ok('a damaged download is thrown away', /damaged/.test(asks('damaged')[1]?.detail) && !g('damaged', 'open').length, S.damaged);
  ok('a show started during the download: no Install Now', asks('download, then a show starts')[1] && !asks('download, then a show starts')[1].buttons.includes('Install Now') && !g('download, then a show starts', 'open').length, S['download, then a show starts']);
  ok('Install Now: the project is saved and kept first, then the installer opens and StageWall closes', g('install now', 'saved')[0]?.[0] === 'before 1.6.0' && /1\.6\.0\.exe$/.test(g('install now', 'open')[0] || ''), S['install now']);
  ok('the installer that is there already isn\'t downloaded twice', hits.filter((h) => /v1\.6\.0/.test(h)).length === 2, hits); // (once damaged, once whole)
  ok('Go Back lists only earlier versions', asks('back to 1.4.0')[0]?.buttons.join() === 'StageWall 1.4.0,Cancel', asks('back to 1.4.0')[0]);
  ok('and installs the one you choose', /1\.4\.0\.exe$/.test(g('back to 1.4.0', 'open')[0] || ''));
  ok('automatic checks can be switched off', g('back to 1.4.0', 'auto')[0] === false);
  const W = S['when I close'] || []; ok('When I Close StageWall: opens the installer only when it closes, and then closes', ended && W.findIndex((x) => x.open) > W.findIndex((x) => x.said), W);
  srv.close(); H.quit(); done('update window');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
