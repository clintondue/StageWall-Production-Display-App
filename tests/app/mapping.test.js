// Mapping: one clip on several screens, whole (Direct) or cut into parts (Feed). Needs Linux with Xvfb, openbox, xdotool and ELECTRON
const { execFileSync } = require('child_process'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PORT = 9483, DISP = 9484;
(async () => {
  await H.screen(); H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); H.launch(H.assemble('mapping'), PORT); await H.ready(PORT); await wait(1500);
  const I = (js) => inside(PORT, js), eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a);
  // (see() looks away from the edges of the fields, where colours blend)
  // two screens of 256 x 128 px side by side, a third one apart; a picture of 512 x 128 with 8 x 2 fields of different colours
  await I(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());state.screens.length=0;state.ao=null;[['Left',-3],['Right',3],['Other',9]].forEach(([name,x])=>state.screens.push(mk({name,pw:2,ph:1,panW:500,panH:500,pitch:3.90625,x,y:3,z:0})));state.sel=state.screens[0].id;renderAll();commit();
    window.pic=(w,h)=>new Promise(r=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');for(let x=0;x<8;x++)for(let y=0;y<2;y++){g.fillStyle='rgb('+(x*30+20)+','+(y*150+50)+','+(200-x*20)+')';g.fillRect(x*w/8,y*h/2,w/8,h/2)}c.toBlob(b=>r(new File([b],'wall <b>.png',{type:'image/png'})))});
    // the colour a screen shows at a point (0…1), as the column and row of the picture
    window.at=(i,x,y)=>{drawContent();const s=state.screens[i],b=aoFrontBoxes().get(s.id),p=cmpx.getImageData(Math.floor((b.x+x*b.w-CMPX)*KC),Math.floor((b.y+y*b.h-CMPY)*KC),1,1).data;const X=(p[0]-20)/30,Y=(p[1]-50)/150;return Math.abs(X-Math.round(X))<.1&&Math.abs(Y-Math.round(Y))<.05&&Math.abs(200-Math.round(X)*20-p[2])<4?Math.round(X)+'.'+Math.round(Y):'none'};
    window.see=i=>[.1,.35,.6,.9].map(x=>[.2,.7].map(y=>at(i,x,y)).join('/')).join(' ');window.ids=(...a)=>a.map(i=>state.screens[i].id);window.fr=i=>state.screens[i].layers[0].fr;return 1`);
  // the menu: beside the screens, with what was selected
  const spot = await I("fitView();await new Promise(r=>setTimeout(r,900));select(state.screens[0].id);select(state.screens[1].id,'add');const r=renderer.domElement.getBoundingClientRect(),e={clientX:r.left+20,clientY:r.top+r.height*.3};const q=screenAt(e);return [Math.round(window.screenX+e.clientX),Math.round(window.screenY+(outerHeight-innerHeight)+e.clientY),!q]");
  ok('the corner is beside the screens', spot[2], spot); execFileSync('xdotool', ['mousemove', spot[0], spot[1], 'click', '--repeat', '2', '--delay', '120', '1'], { env: H.env }); await wait(500);
  eq('a double-click there opens the Mapping menu', await I("return [...document.querySelectorAll('#v3-menu [data-a]')].map(b=>b.dataset.a)"), ['+direct', '+feed']); H.shot('map-menu');
  eq('the screens that were selected are remembered', await I('return MAPSEL.ids'), await I('return ids(0,1)'));
  eq('a double-click on a screen still loads media', await I("v3Close();const r=renderer.domElement.getBoundingClientRect();let e=null;for(let x=.05;x<1&&!e;x+=.01)for(let y=.05;y<1;y+=.02){const o={clientX:Math.round(r.left+x*r.width),clientY:Math.round(r.top+y*r.height),bubbles:true};if(screenAt(o)&&screenAt({clientX:o.clientX+4,clientY:o.clientY+4})){e=o;break}}renderer.domElement.dispatchEvent(new MouseEvent('dblclick',e));const a=[...document.querySelectorAll('#v3-menu [data-a]')].map(b=>b.dataset.a);v3Close();return a"), ['load', 'layer']);
  eq('Show Lock: no menu', await I("slkSet(true);mapMenu(9,9);const a=!!v3m;slkSet(false);return a"), false);
  // Feed
  await I("mapDlg({type:'feed',file:await pic(512,128),ids:ids(0,1)});return 1"); await wait(300); H.shot('map-dialog');
  await I("document.querySelector('#mapd [type=submit]').click();return 1"); ok('Feed: its window opens', await until(() => I('return !!FM.win')));
  eq('the screens side by side on the clip', await I('return [0,1].map(i=>fr(i).map(q=>[q.ix,q.iy,q.iw,q.ih,q.x,q.y,q.w,q.h]))'), [[[0, 0, 256, 128, 0, 0, 256, 128]], [[256, 0, 256, 128, 0, 0, 256, 128]]]);
  const A = '0.0/0.1 1.0/1.1 2.0/2.1 3.0/3.1', B = '4.0/4.1 5.0/5.1 6.0/6.1 7.0/7.1'; eq('each shows its half', await I('return [see(0),see(1)]'), [A, B]);
  eq('one clip for both', await I('const e=state.screens.slice(0,2).map(s=>mapEl([s,s.layers[0]]));return e[0]===e[1]'), true); await wait(900); H.shot('map-feed');
  await I("FM.sel={s:state.screens[0].id,i:0};fmDo('fh');return 1"); eq('flipped', await I('return see(0)'), '3.0/3.1 2.0/2.1 1.0/1.1 0.0/0.1'); await I("fmDo('fh');fmDo('fv');return 1"); eq('top and bottom', await I('return see(0)'), '0.1/0.0 1.1/1.0 2.1/2.0 3.1/3.0');
  await I("fmDo('fv');fmDo('lk');fmSet(fmCur(),{w:256,h:128},1);fmDo('r');fmSave();return 1"); eq('turned by 90° to the right', await I("return [.125,.375,.625,.875].map(y=>[.25,.75].map(x=>at(0,x,y)).join('/')).join(' ')"), '0.1/0.0 1.1/1.0 2.1/2.0 3.1/3.0');
  // a cut changes nothing in the picture, whatever is turned or flipped, on either side
  let bad = await I("const bad=[];for(const r of [0,1,2,3])for(const f of [0,1,2,3])for(const side of [0,1])for(const ax of [0,1]){const l=state.screens[0].layers[0];l.fr=[{ix:0,iy:0,iw:256,ih:128,x:0,y:0,w:256,h:128,r,fh:!!(f&1),fv:!!(f&2),lk:false}];const a=see(0);FM.sel={s:state.screens[0].id,i:0};fmCut(fmCur(),side,ax,.25);if(see(0)!==a||l.fr.length!==2)bad.push([r,f,side,ax])}return bad"); eq('cut in two: the same picture', bad, []);
  await I("state.screens[0].layers[0].fr=[{ix:0,iy:0,iw:256,ih:128,x:0,y:0,w:256,h:128,r:0,fh:false,fv:false,lk:true}];fmSave();return 1");
  const drag = (side, a, b) => I(`const c=FM.win.document.getElementById('fm-${side}'),r=c.getBoundingClientRect(),v=fmView(c,fmPlaces(),${side}),E=(t,p)=>c.dispatchEvent(new FM.win.PointerEvent(t,{clientX:r.left+v.x+p[0]*v.k,clientY:r.top+v.y+p[1]*v.k,button:0,pointerId:1,bubbles:true}));c.setPointerCapture=()=>{};E('pointerdown',${JSON.stringify(a)});E('pointermove',${JSON.stringify(b)});E('pointerup',${JSON.stringify(b)});return fr(0)`);
  let q = await drag(0, [100, 60], [226, 61]); ok('dragged on the clip: it snaps to the edge of the other', q[0].ix === 128 || q[0].ix === 126 || q[0].ix === 256, q[0]);
  await I('undo();return 1'); eq('one Undo step', await I('return fr(0)[0].ix'), 0);
  await I('FM.sel={s:state.screens[0].id,i:0};return 1'); q = await drag(1, [256, 128], [129, 65]); ok('made smaller on the screen; locked, so the clip side follows', q[0].w === q[0].iw && q[0].h === q[0].ih && Math.abs(q[0].w - 128) < 5 && Math.abs(q[0].h - 64) < 5, q[0]);
  await I('undo();mapScreens(state.screens[0].layers[0].map.id,ids(0,1,2));return 1'); eq('a screen more gets a rectangle, the others keep theirs', await I('return [fr(0).length,fr(1)[0].ix,fr(2).length]'), [1, 256, 1]);
  await I('mapScreens(state.screens[0].layers[0].map.id,ids(0,1));return 1'); eq('and is taken out', await I('return state.screens[2].layers.length'), 0);
  // copies, saving, another scenario
  await I("select(state.screens[0].id);dup();FM.sel={s:cur().id,i:0};fmSet(fmCur(),{ix:128},0);fmSave();return 1"); eq('a copied screen has rectangles of its own', await I('return [fr(0)[0].ix,cur().layers[0].fr[0].ix]'), [0, 128]); await I('undo();undo();return 1');
  eq('kept in the show', await I("const j=JSON.parse(JSON.stringify(snap()));return j.screens[1].layers[0].map.type+j.screens[1].layers[0].fr[0].ix"), 'feed256');
  await I("document.getElementById('sc-add').click();await new Promise(r=>setTimeout(r,600));return 1"); ok('another scenario: the window stays and nothing breaks', await I('return !!FM.win&&!FM.err'));
  // Direct, and the plan for outputs that are drawn straight
  await I("state.screens.forEach(s=>{for(const l of [...s.layers||[]])lyDelete(s,l)});commit();mapMake('direct',await pic(512,256),ids(0,2));return 1"); ok('Direct: the whole clip on each', await until(() => I("return see(0)===see(2)&&at(0,.01,.1)==='0.0'&&at(0,.99,.9)==='7.1'")), await I('return [see(0),see(2)]'));
  eq('what is not covered is found', await I("const h={x:0,y:0,w:10,h:10},c=(x,y,w,h)=>({clip:{x,y,w,h}});return [mapLeft(h,[]),mapLeft(h,[c(0,0,5,10)]),mapLeft(h,[c(0,0,5,10),c(5,0,5,10)]),mapLeft(h,[c(0,0,6,10),c(5,0,5,9)])]"), [true, true, false, true]);
  eq('the straight way puts the clip in the same places', await I(`const s=state.screens[0],l={id:'L9',src:'media',fit:'cover',map:{id:'x',type:'feed',w:512,h:128},fr:[{ix:128,iy:0,iw:128,ih:64,x:0,y:0,w:256,h:128,r:0}]};s.layers.push(l);const el={_hap:{info:{},w:512,h:128,tex:[{fmt:0xB}]}};screenMedia.set(lkey(s,l),{el});const b={x:1000,y:10,w:256,h:128},a=mapDx(s,l,b).map(v=>[v.at,v.clip]);l.fr[0].fh=true;const f=mapDx(s,l,b);l.fr[0].fh=false;el._hap.tex[0].fmt=0xE;const t=mapDx(s,l,b);screenMedia.delete(lkey(s,l));s.layers.pop();return [a,f,t]`),
    [[[{ x: 744, y: 10, w: 1024, h: 256 }, { x: 1000, y: 10, w: 256, h: 128 }]], null, null]);
  // on a display computer: a video cut over four screens is drawn straight to the output, and looks as it does the usual way
  await I("FM.win.close();demoOpen();return 1"); await until(() => I("return PRJ&&PRJ.name==='StageWall Demo'&&netPlayersOnline().length===1&&!!NET.rev&&netPlayersOnline()[0].status.rev===NET.rev"), 60000);
  await I("const p=netPlayersOnline()[0];OUT.devs[state.ao.screens[0].id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();return 1"); ok('the output is open on the display', await until(() => I('return netPlayersOnline()[0].status.outputs.some(o=>o.open)'), 20000));
  await I("const f=[...screenMedia.values()].map(m=>m.el).find(e=>e._hap)._file;document.getElementById('sc-add').click();await new Promise(r=>setTimeout(r,400));for(const s of state.screens)s.layers=[];window.M1=mapMake('feed',f,state.screens.map(s=>s.id));LV&&lvJoin();goScn(state.active);return 1");
  ok('drawn straight on the display', await until(() => inside(DISP, "return state.screens.every(s=>(s.layers||[]).some(l=>l.fr))&&!!dxPlan(aoCompLayout())"), 30000)); await I("if(playing)document.getElementById('b-play').click();return 1"); await wait(2500);
  const d = await inside(DISP, `const id=[...OUT.wins.keys()][0],o=OUT.wins.get(id),sc=aoScr(id),W=sc.w,H=sc.h,px=f=>{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});f(g);return g.getImageData(0,0,W,H).data};
    DX.force=1;dirty=true;await new Promise(r=>setTimeout(r,2000));DX.R=null;drawComp();aoRenderOutputs(ocx,null);const b=px(g=>g.drawImage(ocv,0,0,W,H));DX.force=0;dirty=true;await new Promise(r=>setTimeout(r,1500));
    DX.plan=dxPlan(aoCompLayout());if(!DX.plan||!dxDraw(id,o,W,H))return [0,1,DX.why];const a=px(g=>g.drawImage(o.dx.cv,0,0));let lit=0,off=0;for(let i=0;i<a.length;i+=4){if(b[i]+b[i+1]+b[i+2]>30)lit++;if([0,1,2].some(k=>Math.abs(a[i+k]-b[i+k])>24))off++}return [lit/W/H,off/W/H]`);
  ok('the same picture as the usual way', d[0] > .3 && d[1] < .002, d);
  H.quit(); done('Mapping');
})().catch((e) => { console.log('  FAIL', e); H.quit(); process.exit(1); });
