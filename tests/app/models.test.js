// 3D models, the LED pixel look and the people are the same in every scenario; a model is switched on and off in the list on the left. Needs Linux with Xvfb, and ELECTRON
const fs = require('fs'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, P = 9493;
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P); await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(P, "return PRJ&&PRJ.name==='StageWall Demo'")); await wait(1500);
  const ids = await inside(P, 'return state.scenarios.map(c=>c.id)'), go = (i) => inside(P, `if(LV)lvJoin();goScn('${ids[i]}');return 1`).then(() => wait(300)), set = (id, v) => inside(P, `const e=document.getElementById('${id}');e.checked=${v};e.dispatchEvent(new Event('change'));return 1`);
  const see = () => inside(P, "return [state.led,document.getElementById('v-led').checked,state.people,document.getElementById('v-ppl').checked,models[0]?.pivot.visible]");
  await inside(P, "const t='v -1 0 -1\\nv 1 0 -1\\nv 0 2 1\\nf 1 2 3\\n',m=addModel('Truss.obj',t);m.file=new File([t],'Truss.obj');commit();return 1");
  const two = async (w, n) => { const r = []; for (const i of [1, 2, 0]) { await go(i); r.push((await see()).join()); } ok(n, r.every((x) => x === w), r); };
  await go(0); await set('v-led', false); await set('v-ppl', false); await two('false,false,false,false,true', 'pixel look and people off in one scenario: off in all');
  await go(1); await set('v-led', true); await set('v-ppl', true); await two('true,true,true,true,true', 'on again in another: on in all');
  const box = "const e=document.querySelector('#mlist [data-mvis]');"; ok('the model has its checkbox on the left, and none in the inspector', (await inside(P, `select(models[0].id);${box}return [!!e&&e.checked,!!document.getElementById('pm-vis'),document.getElementById('pm-name').value]`)).join() === 'true,false,Truss'); H.shot('models');
  await inside(P, `${box}e.click();return 1`); await two('true,true,true,true,false', 'the model off: off in all');
  const file = await inside(P, 'return PRJ.file'), kept = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).models?.[0]?.vis; } catch (e) { return 'unreadable'; } }; await until(() => kept() === false, 15000); ok('and it is saved', kept() === false || (JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))).match(/"vis":false/) || []).length > 0, kept());
  // a show of before, with a look per scenario
  const old = await inside(P, "const s=JSON.parse(JSON.stringify(state));s.led=true;s.people=false;s.scenarios.forEach((c,i)=>{if(c.snap){c.snap.led=!(i&1);c.snap.people=!!(i&1)}});load(s);return state.scenarios.some(c=>c.snap&&('led' in c.snap||'people' in c.snap))"); ok('a show of before', old === false); await two('true,true,false,false,false', '  opens with the look it was saved with, in all');
  await inside(P, `SLK.on=true;${box}return 1`); H.quit(); done('models');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
