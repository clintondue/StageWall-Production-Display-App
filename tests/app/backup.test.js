// The main machine dies: a backup Production has the same show by itself, takes over the display computer, and goes on at the same frame.
// Two Productions and a StageWall Display on one computer. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside: page, until, wait } = H;
const MAIN = 9421, BACK = 9422, DISP = 9423, read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const same = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b));
(async () => {
  await H.screen(); const no = "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();return 1";
  const disp = H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); const main = H.launch(H.assemble('main'), MAIN); await H.ready(MAIN); await wait(1500); await page(MAIN, no);
  await page(MAIN, 'await demoOpen();return 1'); ok('main: the demo show is open', await until(() => page(MAIN, "return PRJ&&PRJ.name==='StageWall Demo'")));
  ok('main: has the display computer', await until(() => page(MAIN, 'return netPlayersOnline().length===1&&netPlayersOnline()[0].status.rev===NET.rev&&!!NET.rev'), 40000));
  await page(MAIN, "const p=netPlayersOnline()[0];OUT.devs[state.ao.screens[0].id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();return 1");
  ok('main: its output is open on the display', await until(() => page(MAIN, 'return netPlayersOnline()[0].status.outputs.some(o=>o.open)'), 15000));
  ok('main: a show is running, so nothing updates', /playing on/.test(await until(() => page(MAIN, 'return showRunning()'), 5000) || ''));
  const back = H.launch(H.assemble('back'), BACK, { more: { STAGEWALL_TEST_HTTP_PORT: '47830' } }); await H.ready(BACK); await wait(1500); await page(BACK, no);
  // the backup has a project of its own with the same name as the copy would like: it must stay as it is
  const own = path.join(back.docs, 'StageWall Demo (backup)'); fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(own, 'mine.txt'), 'mine');
  const id = await until(() => page(BACK, 'return (NET.others||[]).map(o=>o.id)[0]'), 15000); ok('backup: sees the main Production', !!id);
  await page(BACK, `netBackupSet('${id}');return 1`);
  ok('main: asks before it gives its show away', /wants a copy/.test(await until(() => page(MAIN, "return document.getElementById('bk-ask')?.innerText"), 15000) || '')); H.shot('backup-ask'); ok('and nothing was sent yet', !fs.existsSync(path.join(back.docs, 'StageWall Demo (backup 2)'))); await page(MAIN, "document.querySelector('#bk-ask [data-y]').click();return 1");
  const dir = path.join(back.docs, 'StageWall Demo (backup 2)'), f = path.join(dir, 'StageWall Demo.json'), mf = path.join(main.docs, 'StageWall Demo', 'StageWall Demo.json');
  ok('backup: the project opens there by itself', await until(() => page(BACK, `return PRJ&&PRJ.file===${JSON.stringify(f)}&&NET.mir&&!!NET.mir.at`), 40000), await page(BACK, 'return [PRJ&&PRJ.file,NET.mir]'));
  const files = read(mf).project.files.map((x) => x.path); ok(`backup: all ${files.length} media files are the same`, files.length === 11 && files.every((x) => same(path.join(dir, x), path.join(path.dirname(mf), x))));
  ok('backup: a folder that was there is left alone', fs.readdirSync(own).join() === 'mine.txt' && fs.readFileSync(path.join(own, 'mine.txt'), 'utf8') === 'mine');
  H.shot('backup'); const ok1 = await page(BACK, 'return NET.players.length'); ok('backup: leaves the display computer to the main one', ok1 === 0, ok1);
  // an edit, and new media, on the main one
  await page(MAIN, "state.scenarios[2].name='Encore';state.fade=3;renderScn();commit();return 1");
  ok('an edit on the main one arrives', await until(() => page(BACK, "return state.scenarios[2].name==='Encore'&&state.fade===3"), 15000));
  const png = fs.readFileSync(path.join(__dirname, 'media', 'logo.png')).toString('base64');
  await page(MAIN, `loadScreenMedia(state.screens[3],new File([Uint8Array.from(atob('${png}'),c=>c.charCodeAt(0))],'new logo.png',{type:'image/png'}));commit();return 1`);
  ok('new media on the main one arrives', await until(() => fs.existsSync(path.join(dir, 'video', 'new logo.png')) && page(BACK, "return collectMedia().files.some(f=>f.name==='new logo.png')"), 20000));
  ok('the backup doesn\'t change its copy by itself', fs.readFileSync(f, 'utf8') === fs.readFileSync(mf, 'utf8'));
  // another computer that isn't a Production gets nothing (here: the port is asked with an address that hasn't announced itself)
  // the network of the backup itself is down (or the switch): it sees nobody, and takes nothing
  await page(BACK, "window.A0=NET.api;window.F0=window.fetch;NET.api=Object.assign({},A0,{others:async()=>[],found:async()=>[]});window.fetch=()=>Promise.reject(new Error('no network'));return 1"); await wait(7000);
  ok('a backup without network stands by', await page(BACK, 'return !NET.bkInCharge&&NET.bkAlone')); await page(BACK, 'NET.api=A0;return 1'); await wait(3000);
  ok('and gives the main one time when the network is back', await page(BACK, 'return !NET.bkInCharge')); await page(BACK, 'window.fetch=F0;return 1'); ok('then stands by as before', await until(() => page(BACK, 'return !NET.bkInCharge&&!NET.bkAlone&&NET.bkMissed===0'), 5000));
  await page(MAIN, "goScn('c2');return 1"); await wait(4000);
  const D = "return {T,at:Date.now(),active:state.active,playing,out:OUT.wins.size}", d0 = await page(DISP, D), t0 = Date.now(); main.kill('SIGKILL');
  const took = await until(() => page(BACK, 'return NET.bkInCharge'), 15000); ok(`the main one is killed: the backup takes over (${((Date.now() - t0) / 1000).toFixed(1)} s)`, took && Date.now() - t0 < 8000);
  const L = []; let worst = 0, dark = 0, n = 0; for (let i = 0; i < 40; i++) { const d = await page(DISP, D), len = 8, want = ((d0.T + (d.at - d0.at) / 1000) % len + len) % len, e = Math.abs(d.T - want); L.push(Math.min(e, len - e)); worst = Math.max(worst, L[L.length - 1]); if (!d.out || !d.playing || d.active !== 'c2') dark++; n++; await wait(250); }
  ok('the display never stops: same scenario, output open, playing', !dark, dark + ' of ' + n); L.sort((a, b) => a - b); ok(`and stays on time (typically ${L[L.length >> 1].toFixed(2)} s, at worst ${worst.toFixed(2)} s off: this computer has no graphics card and draws a few frames a second)`, L[L.length >> 1] < 0.4 && worst < 1, L); // (more than a second off is where StageWall Display itself jumps)
  ok('the backup has the display computer now', await until(() => page(BACK, 'return netPlayersOnline().length===1&&netPlayersOnline()[0].status.rev===NET.rev'), 30000));
  const b = await page(BACK, 'return {active:state.active,playing,T,dt:netPlayersOnline()[0].status.live}'); ok('and follows what it plays', b.active === 'c2' && b.playing, b);
  await page(BACK, "goScn('c1');return 1"); ok('Go on the backup starts the scenario on the display', await until(() => page(DISP, "return state.active==='c1'&&OUT.wins.size>0"), 8000));
  // the main one comes back: it doesn't take the display away
  const again = H.launch(path.join(H.TMP, 'main'), MAIN); await H.ready(MAIN); await wait(9000);
  ok('the main one is back: the backup stays in charge', await page(BACK, 'return NET.bkInCharge&&netPlayersOnline().length===1') && await page(MAIN, 'return netPlayersOnline().length') === 0);
  // the backup itself restarts while it is in charge
  await page(BACK, "state.scenarios[0].name='Changed on the backup';renderScn();commit();return 1"); await wait(4000);
  back.kill('SIGKILL'); await wait(1500); await H.free(BACK); H.launch(path.join(H.TMP, 'back'), BACK, { more: { STAGEWALL_TEST_HTTP_PORT: '47830' } }); await H.ready(BACK);
  ok('the backup restarts: it is still in charge', await until(() => page(BACK, 'return NET.bkInCharge&&netPlayersOnline().length===1'), 25000));
  ok('with the changes made there', await page(BACK, "return state.scenarios[0].name") === 'Changed on the backup');
  // you give the show back to the main one: the backup's own changes stay in its history, also one from a moment ago that isn't saved yet
  // (the copy arrives late here, so that the save that waits would come in between)
  await page(BACK, `const A=NET.api;NET.api=Object.assign({},A,{mirror:async p=>{const r=await A.mirror(p);if(!r.same)await new Promise(q=>setTimeout(q,2500));return r}});netBackupSet('');await new Promise(r=>setTimeout(r,500));state.scenarios[0].name='Changed at the last moment';commit();netBackupSet('${id}');return 1`);
  ok('standing by again: it has the main one\'s show', await until(() => page(BACK, "return state.scenarios[0].name==='Doors'"), 20000));
  await wait(3000); ok('and it stays', await page(BACK, 'return state.scenarios[0].name') === 'Doors' && JSON.parse(fs.readFileSync(path.join(dir, path.basename(dir).replace(/ \(backup.*/, '') + '.json'), 'utf8')).scenarios[0].name === 'Doors');
  const h = path.join(dir, 'history'); ok('and what was changed on the backup is kept', fs.readdirSync(h).some((x) => x.includes('(changed on this backup)') && fs.readFileSync(path.join(h, x), 'utf8').includes('Changed at the last moment')), fs.readdirSync(h));
  H.quit(); done('backup');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
