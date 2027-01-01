// Several screens at once (select, move, turn, align, space, size, delete) and the stage report. Needs Linux with Xvfb and ELECTRON
const fs = require('fs'), path = require('path'), os = require('os'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PORT = 9481;
const OUT = path.join(os.tmpdir(), 'stagewall-report-test-' + process.pid + '.pdf');
(async () => {
  await H.screen(); H.launch(H.assemble('stage'), PORT, { more: { STAGEWALL_TEST_SAVE: OUT } }); await H.ready(PORT); await wait(1500);
  const I = (js) => inside(PORT, js), near = (a, b, d = .011) => Math.abs(a - b) <= d;
  // four plain screens, and one with a curve in sections
  await I(`document.getElementById('welcome')?.close();state.screens.length=0;[[-6,3,-2],[0,4,-3],[5,2,-1],[9,5,-4]].forEach(([x,y,z],i)=>state.screens.push(mk({name:'S'+(i+1),pw:4+i,ph:3,x,y,z})));
    state.screens.push(mk({name:'S5',type:'curve',pw:6,ph:2,x:0,y:8,z:-3,curveMode:'multi',curves:[{p:2,a:20},{p:4,a:0}]}));state.sel=state.screens[0].id;renderAll();commit();if(!state.scenarios[1])document.getElementById('sc-add').click();
    window.B=(i,o)=>document.querySelectorAll('#list button')[i].dispatchEvent(new MouseEvent('click',{bubbles:true,...o}));window.N=()=>selSet().map(s=>s.name).join();window.K=(k,o)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,...o}));
    window.M=a=>document.querySelector('[data-mb="'+a+'"]').click();return 1`);
  ok('Ctrl adds and takes out', await I("B(0);B(2,{ctrlKey:true});B(1,{ctrlKey:true});const a=N();B(2,{ctrlKey:true});return a+'|'+N()+'|'+cur().name") === 'S1,S2,S3|S1,S2|S2');
  ok('Shift takes all in between', await I("B(0);B(2,{shiftKey:true});return N()+'|'+cur().name") === 'S1,S2,S3|S1');
  ok('Select several needs no key', await I("B(0);const b=document.getElementById('b-many');b.click();B(1);B(3);const a=N();b.click();return a+'|'+N()") === 'S1,S2,S4|S4');
  ok('Ctrl+A selects all, Esc goes back to one', await I("B(1);K('a',{ctrlKey:true});const a=selSet().length+cur().name;K('Escape');return a+N()") === '5S2S2');
  await I("B(0);B(2,{shiftKey:true});return 1");
  let r = await I("M('a y min');const y=selSet().map(s=>msBox(s).min.y);M('a x max');return [y,selSet().map(s=>msBox(s).max.x)]"); ok('bottoms and right edges in line', r.every((L) => L.every((v) => near(v, L[0]))), r);
  r = await I("document.querySelector('[data-gap]').value='0.5';M('s x');const b=selSet().map(s=>msBox(s)).sort((a,b)=>a.min.x-b.min.x);return [b[1].min.x-b[0].max.x,b[2].min.x-b[1].max.x]"); ok('a gap of 0.5 m', r.every((v) => near(v, .5)), r);
  r = await I("byId(state.screens[2].id).x+=3;syncScreens();renderProps();const e=()=>{const b=selSet().map(s=>msBox(s)).sort((a,b)=>a.min.x-b.min.x);return b},a=e();M('s x');const b=e();return [b[1].min.x-b[0].max.x-(b[2].min.x-b[1].max.x),b[0].min.x-a[0].min.x,b[2].max.x-a[2].max.x]"); ok('evenly between the outer two', r.every((v) => near(v, 0)), r);
  r = await I("const P=()=>selSet().map(s=>[s.x,s.y,s.z]),a=P();document.querySelector('[data-md=y]').value='1.5';M('move');const b=P();undo();const c=P();redo();return [b.every((p,i)=>Math.abs(p[1]-a[i][1]-1.5)<.002&&p[0]===a[i][0]),JSON.stringify(c)===JSON.stringify(a),state.scenarios.every(q=>!q.snap||q.snap.screens.find(s=>s.name==='S1').y===state.screens[0].y)]"); ok('Move by: all of them, one Undo step, in every scenario', r.every(Boolean), r);
  await I("if(!ctlPlaying())document.getElementById('b-play').click();B(1);return 1"); await wait(300); r = await I("const p=document.getElementById('p-vis');p.click();return [p.disabled,p.checked,state.screens[1].vis,!!p.parentNode.title]");
  ok('no screen goes off while the timeline plays', JSON.stringify(r) === '[true,true,true,true]', r);
  await I("document.getElementById('b-play').click();return 1"); await wait(300); ok('after Pause it can', await I("return !document.getElementById('p-vis').disabled"));
  r = await I("const s=state.screens[1],V=()=>state.scenarios.map(q=>q.id===state.active?state.screens:q.snap.screens).map(L=>L.find(x=>x.id===s.id).vis),c=()=>{B(1);document.getElementById('p-vis').click()};c();const a=V();undo();const b=V();redo();const d=V();c();return [a,b,d,V()]");
  ok('a screen off is off in every scenario, and Undo and On bring it back in all', JSON.stringify(r) === JSON.stringify([false, true, false, true].map((v) => r[0].map(() => v))) && r[0].length > 1, r);
  r = await I("const a=state.active,o=state.scenarios.find(q=>q.id!==a),s=state.screens[1];LV={id:a};applySnap(o);renderAll();B(1);const on=()=>lvState().screens.find(x=>x.id===s.id).vis,w=on();document.getElementById('p-vis').click();const x=on();document.getElementById('p-vis').click();const y=on();LV=null;applySnap(state.scenarios.find(q=>q.id===a));renderAll();B(0);B(2,{shiftKey:true});return [w,x,y]");
  ok('also in the scenario that is playing live', JSON.stringify(r) === '[true,false,true]', r);
  r = await I("const a=state.active,ids=state.scenarios.map(c=>c.id),all=()=>ids.map(i=>{switchScn(i);return [$('v-led').checked,$('v-ppl').checked]}),hit=()=>{$('v-led').click();$('v-ppl').click()};const w=all();switchScn(ids[1]);hit();const x=all();switchScn(ids[0]);hit();const y=all();hit();undo();undo();const z=all();switchScn(a);B(0);B(2,{shiftKey:true});return [w,x,y,z].map(L=>L.flat().every(v=>v===L[0][0])&&L[0][0])");
  ok('LED pixel look and People for scale: the same in every scenario, also after Undo', JSON.stringify(r) === '[true,false,true,true]', r);
  // the handles, as a drag of the mouse does it
  const drag = (how, set) => I(`setMode('${how}');const P=()=>selSet().map(s=>[s.x,s.y,s.z,s.ry]),a=P(),o=tc.object;tc.dispatchEvent({type:'dragging-changed',value:true});for(const k of [.5,1]){${set};tc.dispatchEvent({type:'objectChange'})}tc.dispatchEvent({type:'dragging-changed',value:false});return [a,P()]`);
  r = await drag('translate', 'o.position.x=a[0][0]+2*k;o.position.z=a[0][2]-1*k'); ok('dragging one moves all the same way', r[1].every((p, i) => near(p[0] - r[0][i][0], 2) && near(p[2] - r[0][i][2], -1) && p[3] === r[0][i][3]), r);
  r = await drag('rotate', 'o.rotation.y=k*Math.PI/2'); const d = (P, i) => Math.hypot(P[i][0] - P[0][0], P[i][2] - P[0][2]);
  ok('turning one turns all, round it', r[1].every((p, i) => near(p[3], 90, .2) && near(d(r[1], i), d(r[0], i), .01)) && near(r[1][1][0] - r[1][0][0], r[0][1][2] - r[0][0][2], .01), r);
  r = await I("B(3);B(4,{ctrlKey:true});const e=document.querySelector('[data-ms=pw]'),was=e.value,e2=document.querySelector('[data-ms=ph]');e.value='9';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));const s=state.screens;return [was,s[3].pw,s[4].pw,s[4].curves.map(c=>c.p).join('+'),s[3].ph,s[4].ph,state.scenarios.every(q=>!q.snap||q.snap.screens[4].pw===9)]");
  ok('one size for all; what isn\'t typed stays as it was', JSON.stringify(r) === JSON.stringify(['', 9, 9, '3+6', 3, 2, true]), r);
  r = await I("const n=state.screens.length;K('Delete');const a=state.screens.length;undo();return [n-a,state.screens.length-n,document.querySelectorAll('#list button').length]"); ok('Delete takes all of them, Undo brings them back', JSON.stringify(r) === '[2,0,5]', r);
  r = await I("slkSet(true);B(0);B(1,{ctrlKey:true});const a=[N(),tc.enabled];slkSet(false);return a"); ok('Show Lock: choosing works, moving doesn\'t', r[0] === 'S1,S2' && r[1] === false, r);
  // the report, with a name that would be code in a page
  await I("state.screens[0].name='<b>A&B</b>';state.screens[3].vis=false;window.J=reportHtml('Gala','x',...reportMaps());window.H=J.replace(/data:[^\"]+/g,'');renderAll();document.getElementById('b-report').click();return 1");
  r = await I("return [H.includes('&lt;b&gt;A&amp;B&lt;/b&gt;'),H.includes('<b>A&B</b>'),(J.match(/data:image\\/jpeg/g)||[]).length+(H.match(/<svg/g)||[]).length*10,H.includes('S4 (hidden)'),H.includes('undefined')||H.includes('NaN')]"); ok('the report: names as text, a picture, two drawings and a pixel map', JSON.stringify(r) === '[true,false,22,true,false]', r);
  ok('and saved as a PDF', await until(() => fs.existsSync(OUT), 30000)); const pdf = fs.existsSync(OUT) ? fs.readFileSync(OUT) : Buffer.alloc(0); ok('that is complete', pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 30000 && pdf.subarray(-20).toString().includes('%%EOF'), pdf.length);
  if (process.env.KEEP) fs.copyFileSync(OUT, process.env.KEEP); fs.rmSync(OUT, { force: true }); H.quit(); done('Several screens and stage report');
})().catch((e) => { console.log('  FAIL', e); process.exit(1); });
