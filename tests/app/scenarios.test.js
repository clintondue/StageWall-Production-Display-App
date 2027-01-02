// A scenario duplicated from its right-click menu. Needs Linux with Xvfb, openbox and ELECTRON
const { ok, done } = require('../lib'), H = require('./harness'), { inside, page, until, wait } = H, P = 9487;
async function mouse(sel, button) { // a real click
  const [x, y] = await page(P, `const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]`), t = (await (await fetch(`http://127.0.0.1:${P}/json`)).json()).find((q) => /index\.html/.test(q.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  ['mousePressed', 'mouseReleased'].forEach((type, id) => ws.send(JSON.stringify({ id: id + 1, method: 'Input.dispatchMouseEvent', params: { type, x, y, button, clickCount: 1 } }))); await wait(500); ws.close();
}
(async () => {
  await H.screen(); const dir = H.assemble('prod'); let app = H.launch(dir, P); await H.ready(P); await wait(1500); const I = (js) => inside(P, js), eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
  await I("try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => I("return PRJ&&PRJ.name==='StageWall Demo'&&[...screenMedia.values()].some(m=>m.el._hap&&m.el._hap.info)"), 40000); await wait(1500);
  await I("const c=state.scenarios[0];goScn(c.id);c.tc='01:00:00:00';state.screens[0].layers=[{id:'L1',src:'bars',name:'mine'}];commit();window.C0=c.id;window.keys=id=>[...screenMedia.keys()].filter(k=>k.startsWith(id+':')).map(k=>k.slice(id.length)).sort().join();window.N0=collectMedia().files.length;window.O0=state.scenarios.map(c=>c.name);return 1");
  await mouse('#scn [data-c]', 'right'); eq('right-click: a menu with Duplicate', await I("return [...document.querySelectorAll('#v3-menu [data-a]')].map(b=>b.textContent)"), ['Duplicate']); await wait(1500); H.shot('scn-menu');
  await mouse('#v3-menu [data-a=dup]', 'left'); const names = await I('return [O0,state.scenarios.map(c=>c.name)]'); eq('the copy comes right after it', names[1], [names[0][0], names[0][0] + ' copy', ...names[0].slice(1)]);
  eq('it opens, and its name can be typed', await I("return [act().name===O0[0]+' copy',document.activeElement.className]"), [true, 'rn']); await I("document.activeElement.value='Encore';document.activeElement.blur();return 1"); H.shot('scn-copy');
  eq('renamed', await I('return state.scenarios[1].name'), 'Encore'); eq('what played goes on', await I('return [LV&&LV.id===C0,LV&&LV.playing]'), [true, true]);
  eq('all its media and layers, no timecode', await I("window.C1=state.active;return [keys(C0)===keys(C1)&&keys(C1).length>0,state.screens[0].layers[0].name,act().tc===undefined,audioMap.has(C0)===audioMap.has(C1)]"), [true, 'mine', true, true]);
  eq('players of their own, no second file', await I("const v=[...screenMedia].filter(([k,m])=>k.startsWith(C1+':')&&m.el.tagName==='VIDEO');return [v.length>0,v.every(([k,m])=>{const o=screenMedia.get(C0+k.slice(C1.length));return o!==m&&o.el!==m.el&&o.el._file===m.el._file}),audioMap.get(C0)!==audioMap.get(C1),collectMedia().files.length-N0]"), [true, true, true, 0]);
  eq('changed on its own', await I("state.screens[0].layers[0].name='other';commit();return state.scenarios[0].snap.screens[0].layers[0].name"), 'mine');
  await I('goScn(C1);return 1'); const on = "return [ctlLive()===C1,LV,playing,...[...screenMedia].filter(([k,m])=>k.startsWith(C1+':')&&m.el.tagName==='VIDEO'&&state.screens.find(s=>k===C1+':'+s.id)?.src==='media').map(([k,m])=>[m.el.paused,m.el.readyState,m.el.currentTime>0])]";
  ok('it plays', await until(() => I(on).then((r) => r[0] && r[2] && r.length > 3 && r.slice(3).every((v) => !v[0] && v[1] >= 2 && v[2])), 20000), await I(on));
  await I('dupScn(C0);return 1'); eq('a second copy has a name of its own', await I("return state.scenarios[1].name===O0[0]+' copy'"), true); await I("document.activeElement.blur();dupScn(C0);return 1"); eq('and a third', await I("return state.scenarios[1].name===O0[0]+' copy 2'"), true); await I('document.activeElement.blur();return 1');
  eq('Show Lock: not possible', await I("const n=state.scenarios.length;slkSet(true);dupScn(C0);slkSet(false);return state.scenarios.length-n"), 0);
  await I('prjSave&&prjSave(false);return 1'); await wait(3000); app.kill('SIGKILL'); await H.free(P); app = H.launch(dir, P); await H.ready(P); ok('kept in the show, with its media', await until(() => I("const c=state.scenarios.find(c=>c.name==='Encore');return !!c&&[...screenMedia.keys()].some(k=>k.startsWith(c.id+':'))"), 30000));
  H.quit(); done('scenarios');
})().catch((e) => { console.log('  FAIL', e); H.quit(); process.exit(1); });
