// StageWall Display 1.4.1, as it was released, with this version's Production: it is added, plays, comes back by itself and gets updated.
// Both run as if on computers of their own, so the display only gets the show because it was added. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { ROOT, ok, done } = require('../lib'), H = require('./harness'), { inside, page, until, wait } = H, P = 9461, D = 9462, V141 = '4d03877cab6fe559c62ddb84fbe48f59316364e8';
(async () => {
  const old = path.join(H.TMP, 'v141'); fs.mkdirSync(old); const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
  try { git('cat-file', '-e', V141 + '^{commit}'); } catch (e) { git('fetch', '--quiet', '--depth', '1', 'origin', V141); }
  execFileSync('tar', ['-x', '-C', old], { input: git('archive', V141, 'chromium', 'LEDVisualizer/Web') });
  await H.screen(); const prod = H.launch(H.assemble('prod'), P); await H.ready(P); await wait(1500); await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();await demoOpen();return 1");
  const disp = H.launch(H.assemble('disp', 'disp', old), D, { more: { STAGEWALL_NO_UPDATE: '' } }); const settings = () => { try { return JSON.parse(fs.readFileSync(path.join(prod.user, 'stagewall-net.json'), 'utf8')); } catch (e) { return {}; } };
  const online = () => inside(P, 'const p=netPlayersOnline()[0];return p&&p.status&&p.status.rev===NET.rev&&!!NET.rev&&p.id'); let id = await until(online, 40000);
  if (!id) { // (as separate computers, Production doesn't add it by itself)
    await until(() => inside(P, 'return NET.found.length'), 15000); await inside(P, 'await netAdd(NET.found[0].id);return 1'); id = await until(online, 40000); }
  ok('it is added, and has the show', !!id); ok('Production keeps its address', Object.keys(settings().known || {}).includes(id), settings().known);
  await inside(P, "const p=netPlayersOnline()[0];OUT.devs[state.ao.screens[0].id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();goScn('c2');return 1");
  ok('it plays: its output is open, with its media', await until(() => inside(D, "return OUT.wins.size===1&&state.active==='c2'&&playing&&NET.have.size>0"), 40000)); H.shot('old-display');
  // Production restarts
  prod.kill('SIGTERM'); await wait(3000); H.launch(path.join(H.TMP, 'prod'), P); await H.ready(P); ok('Production starts again: it is back', await until(online, 40000) === id);
  // Production forgot its address, as after the update from 1.4.1
  await page(P, 'return 1'); { const f = path.join(H.TMP, 'ud-' + P, 'stagewall-net.json'), q = (await inside(P, "return 1"), JSON.parse(fs.readFileSync(f, 'utf8'))); execFileSync('pkill', ['-f', `remote-debugging-port=${P}`]); await wait(2000); delete q.known; fs.writeFileSync(f, JSON.stringify(q)); }
  H.launch(path.join(H.TMP, 'prod'), P); await H.ready(P); ok('the first start after the update: it is added again by itself', await until(online, 40000) === id); ok('and goes on playing meanwhile', await inside(D, 'return OUT.wins.size===1&&playing'));
  const was = await inside(D, 'return NET.info.version&&window.stagewall.build.build'), now = await inside(P, 'return window.stagewall.build.build'); ok('it has the older build', was !== now, [was, now]);
  await inside(P, `await NET.api.update('${id}');return 1`); ok('Production updates it, and it comes back with the show', await until(() => inside(P, `const p=netPlayersOnline()[0];return p&&p.id==='${id}'&&p.status.rev===NET.rev&&p.status.build&&p.status.build.build===${JSON.stringify(now)}`), 60000), await inside(P, 'return NET.players.map(p=>[p.online,p.status&&p.status.build])'));
  try { execFileSync('pkill', ['-f', H.TMP]); } catch (e) {} H.quit(); done('older display');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
