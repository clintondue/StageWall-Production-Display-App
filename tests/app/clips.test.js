// One clip used at different times has a player of its own for each time, on the wall too; Undo leaves the slide that shows alone;
// a volume from the phone or show control goes to the scenario that plays. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9461, DISP = 9462;
const png = fs.readFileSync(path.join(__dirname, 'media', 'logo.png')).toString('base64');
(async () => {
  await H.screen(); H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'"));
  await until(() => inside(PROD, 'return netPlayersOnline().length===1&&!!NET.rev&&netPlayersOnline()[0].status.rev===NET.rev'), 40000);
  await inside(PROD, "const p=netPlayersOnline()[0];OUT.devs[state.ao.screens[0].id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();return 1");
  ok('the output is open on the display', await until(() => inside(PROD, 'return netPlayersOnline()[0].status.outputs.some(o=>o.open)'), 15000));
  // where each player is, for screen 1 (from the start) and screen 2 (from 4 s): [show time, first, second, second is stopped]
  const look = "const g=state.screens.slice(0,2).map(s=>screenMedia.get(state.active+':'+s.id+'#'+(s.layers[0]||{}).id)?.el);return g[0]&&g[1]?[T,g[0].currentTime,g[1].currentTime,g[1].paused,state.active]:null", near = (a, b) => Math.abs(a - b) < .4;
  const right = (r) => !!r && near(r[1], r[0]) && (r[0] < 3.9 ? r[3] && r[2] < .1 : r[0] < 4.3 || near(r[2], r[0] - 4));
  await inside(PROD, "const f=[...screenMedia.values()].map(m=>m.el).find(e=>e._hap)._file;window.F1=f;document.getElementById('sc-add').click();document.activeElement.blur();await new Promise(r=>setTimeout(r,400));for(const s of state.screens.slice(0,2)){s.layers=[];addLayer(s);loadLayerMedia(s,s.layers[0],f)}commit();LV&&lvJoin();window.c7=state.active;goScn(c7);return 1");
  const c7 = await inside(PROD, 'return c7'); await until(async () => { const r = await inside(DISP, look); return r && r[4] === c7; }, 20000); ok('at the same time: one player on the display', await inside(DISP, "const g=state.screens.slice(0,2).map(s=>screenMedia.get(state.active+':'+s.id+'#L1').el);return g[0]===g[1]"));
  await inside(PROD, 'state.screens[1].layers[0].t0=4;commit();return 1'); await wait(2500); await inside(PROD, 'goScn(c7);return 1'); await wait(2500);
  let p = await inside(PROD, look), d = await inside(DISP, look); ok('before its start: the first plays, the second waits, in Production', right(p), p); ok('and on the display', right(d), d);
  await wait(3300); p = await inside(PROD, look); d = await inside(DISP, look); ok('after it: each at its own place, in Production', right(p), p); ok('and on the display', right(d), d); H.shot('clips');
  await inside(PROD, "state.screens[2]&&(state.screens[2].name='x');commit();netPublishShow();return 1"); await wait(3000); ok('a changed show keeps the same two players', await inside(DISP, 'const e=[...NET.els.values()].filter(e=>e._pool);return e.length===1&&e[0]._pool.length===2'));
  await inside(PROD, 'delete state.screens[1].layers[0].t0;commit();return 1'); await wait(2500); d = await inside(DISP, look); ok('at the same time again: both at the same place', !!d && !d[3] && near(d[1], d[2]), d);
  console.log('A copied screen:');
  await inside(PROD, "for(const s of state.screens)s.layers=[];const a=state.screens[0];addLayer(a);loadLayerMedia(a,a.layers[0],F1);const m=screenMedia.get(state.active+':'+a.id+'#L1');m.au=makeAudio(new File([new Uint8Array(44)],'s.wav',{type:'audio/wav'}),true);m.au.video=m.el;state.sel=a.id;dup();window.dd=[a.id,state.sel];return 1");
  const pair = () => inside(PROD, "const [a,b]=dd.map(i=>screenMedia.get(state.active+':'+i+'#L1'));return [a.el===b.el,a.au===b.au,a.au.video===a.el,b.au.video===b.el]");
  let r = await pair(); ok('shares its video and sound', r[0] && r[1], r); const n = await inside(PROD, 'return hist.length'); await inside(PROD, 'byId(dd[1]).layers[0].t0=5;commit();commit();return 1'); r = await pair();
  ok('until it starts at another time: then both are its own', !r[0] && !r[1] && r[2] && r[3], r); ok('that is one Undo step', await inside(PROD, 'return hist.length') === n + 1); ok('saved as one file', await inside(PROD, 'return collectMedia().files.filter(f=>f===F1).length') === 1);
  await inside(PROD, 'undo();return 1'); ok('Undo and Redo keep them right', await inside(PROD, "redo();await new Promise(r=>setTimeout(r,200));const e=dd.map(i=>screenMedia.get(state.active+':'+i+'#L1').el);return e[0]!==e[1]&&e[0]._t0===0&&e[1]._t0===5"));
  console.log('Slides:');
  await inside(PROD, `const s=state.screens[0];s.layers=[{id:'L9',src:'media',fit:'contain',deck:'talk.pdf',pages:20,pg:1}];for(let i=1;i<=20;i++)screenMedia.set(state.active+':'+s.id+'#L9@'+i,{el:mediaEl(new File([Uint8Array.from(atob('${png}'),c=>c.charCodeAt(0))],'p'+i+'.png',{type:'image/png'})),name:'p'+i});commit();s.name='Main';commit();slGo(12);return 1`);
  const pg = 'const l=state.screens[0].layers[0];return l.pg'; await inside(PROD, 'undo();return 1'); ok('Undo takes back the edit and leaves the slide', await inside(PROD, "return state.screens[0].name!=='Main'") && await inside(PROD, pg) === 12, await inside(PROD, pg)); await inside(PROD, 'redo();return 1'); ok('Redo too', await inside(PROD, pg) === 12);
  const a = await inside(PROD, "const n=hist.length,o=state.active;for(let i=0;i<4;i++){goScn(state.scenarios[0].id);goScn(o);slGo('next')}commit();return [n,hist.length]"); ok('slides and Go add no Undo steps', a[0] === a[1], a);
  await inside(PROD, "const o=state.active;goScn(state.scenarios[0].id);goScn(o);slGo(7);goScn(state.scenarios[0].id);undo();window.o9=o;return 1"); ok('also when another scenario plays', await inside(PROD, "return state.scenarios.find(c=>c.id===o9).snap.screens[0].layers[0].pg") === 7);
  console.log('Volume while another scenario is edited:');
  await inside(PROD, "const [a,b]=state.scenarios;goScn(a.id);state.avol=.7;commit();b.snap.avol=.7;cueScn(b.id);ctlRun({cmd:'volume',arg:.2});return 1"); ok('it goes to the one that plays', await inside(PROD, "let l;withLive(()=>{l=state.avol});return l===.2&&state.avol===.7&&LV.id===state.scenarios[0].id"));
  H.quit(); done('clips');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
