// Straight to the outputs: layers, fades, pictures, masks, soft edges, colours, rotation and corner pins drawn on the graphics card look the same as
// drawn the usual way, and each output decides for itself. Needs Linux with Xvfb, openbox, xdotool and ELECTRON
const { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PORT = 9487, DISP = 9488;
(async () => {
  await H.screen(); H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); H.launch(H.assemble('straight'), PORT); await H.ready(PORT); await wait(1500);
  const I = (js) => inside(PORT, js), D = (js) => inside(DISP, js);
  await I("document.querySelectorAll('dialog[open]').forEach(d=>d.close());demoOpen();return 1"); ok('the demo show is on the display', await until(() => I("return PRJ&&PRJ.name==='StageWall Demo'&&netPlayersOnline().length===1&&!!NET.rev&&netPlayersOnline()[0].status.rev===NET.rev"), 90000));
  await I("const p=netPlayersOnline()[0];OUT.devs[state.ao.screens[0].id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();return 1"); ok('the output is open', await until(() => I('return netPlayersOnline()[0].status.outputs.some(o=>o.open)'), 20000));
  await I("if(playing)document.getElementById('b-play').click();return 1"); await until(() => D('return [...HAP.players].some(P=>P.tex)'), 20000); await wait(1500);
  ok('its frames come straight from the disk', await until(() => D('return HAP.disk===true'), 8000));
  // the process that reads them is killed while it plays: the local web server takes over, and a new one comes
  await I("if(!playing)document.getElementById('b-play').click();return 1"); await until(() => D('return playing')); const kids = () => require('child_process').execSync("pgrep -f 'utility-sub-type=[n]ode.mojom.NodeService' || true").toString().trim().split('\n').filter(Boolean); const k0 = kids(); ok('a process of its own reads them', k0.length === 1, k0);
  const n0 = await D('return hapN()').catch(() => D('window.hapN=()=>[...HAP.players].filter(P=>P.playing).reduce((n,P)=>n+P.total,0);return hapN()')); if (k0[0]) process.kill(+k0[0], 'SIGKILL'); await wait(6000); const n1 = await D('return hapN()'); ok('killed: the video goes on', n1 > n0 + 20, [n0, n1]); ok('and a new one reads', kids().length === 1 && kids()[0] !== k0[0], kids());
  // every scenario of the demo with a crossfade, as in a show: the output stays straight all the way
  await D("window.seen=[];window.spy=setInterval(()=>seen.push([!!prev,DX.on]),30);return 1"); const N = await I("state.fade=1;commit();return state.scenarios.map(c=>c.id)"); await wait(2500);
  for (const c of N.slice(1).concat(N[0])) { await I(`goScn(${JSON.stringify(c)});return 1`); await wait(4000); }
  const f = await D("clearInterval(spy);const F=seen.filter(x=>x[0]);return [F.length,F.filter(x=>x[1]).length,DX.fails,DX.why||'']"); ok('scenarios change with a crossfade, drawn straight', f[0] > 20 && f[1] > f[0] * .6 && f[2] === 0, f);
  await I("if(playing)document.getElementById('b-play').click();return 1"); await until(() => D('return !playing')); await wait(1500);
  // from here on the display is changed by itself; the picture of an output, both ways
  await D(`window.hap=[...HAP.players].filter(P=>P.tex).sort((a,b)=>b.w*b.h-a.w*a.h)[0];window.sid=[...OUT.wins.keys()][0];
    const c=document.createElement('canvas');c.width=300;c.height=200;const g=c.getContext('2d');g.fillStyle='#e33';g.fillRect(0,0,150,200);g.fillStyle='rgba(40,200,90,.5)';g.fillRect(150,0,100,200);window.png=new Image();png.src=c.toDataURL();await png.decode();
    c.width=640;c.height=360;const q=g.createLinearGradient(0,0,640,360);q.addColorStop(0,'#06c');q.addColorStop(1,'#fc3');g.fillStyle=q;g.fillRect(0,0,640,360);window.big=new Image();big.src=c.toDataURL();await big.decode();
    window.was=JSON.stringify([state.screens,state.ao,state.content]);window.back=()=>{const [a,b,d]=JSON.parse(was);state.screens=a;state.ao=b;state.content=d;for(const k of [...screenMedia.keys()])if(k.includes('#T'))screenMedia.delete(k)};
    window.lay=(i,o,el)=>{const s=state.screens[i],l=Object.assign({id:'T'+Math.random().toString(36).slice(2),src:'media',fit:'cover'},o);(s.layers=s.layers||[]).push(l);if(el)screenMedia.set(lkey(s,l),{el,name:'t'});if(l.box)for(const k in l.box)l.box[k]*=8;for(const k of l.kf||[])for(const f of 'xywh')k[f]*=8;return l}; // (sizes below are in eighths: large enough to count on a 4K output)
    window.sl=i=>aoScr(sid).slices[i];
    window.both=(pin)=>{const id=sid,o=OUT.wins.get(id),sc=aoScr(id),W=sc.w,H=sc.h,px=f=>{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});f(g);return g.getImageData(0,0,W,H).data},keep=[DX.plan,DX.on];
      try{aoCL=null;const CL=aoCompLayout();advFollow();DX.plan=null;DX.on=false;DX.R=null;DX.outR=null;drawComp();aoRenderOutputs(ocx,null);const b=px(g=>outPaint(id,o,g,sc,W,H));
        DX.plan=dxPlan(CL);if(!DX.plan||!DX.plan.has(id))return 'not straight';DX.on=true;if(!dxDraw(id,o,W,H))return 'not drawn '+DX.why;const e=o.dx.gl.getError();if(e)return 'graphics error '+e;const a=px(g=>g.drawImage(o.dx.cv,0,0));
        let lit=0,off=0,sum=0;for(let i=0;i<a.length;i+=4){if(b[i]+b[i+1]+b[i+2]>30)lit++;let d=0;for(let k=0;k<3;k++)d=Math.max(d,Math.abs(a[i+k]-b[i+k]));sum+=d;if(d>20)off++}window.pics=[a,b,W,H];return [lit/W/H,off/W/H,sum/W/H*4].map(v=>+v.toFixed(5))}finally{[DX.plan,DX.on]=keep}};
    window.advFollow=()=>aoAllSlices().forEach(([x])=>{if(x.auto&&x.follow!==false){const b=aoCL.boxes.get(x.auto);if(b){x.ix=b.x;x.iy=b.y;x.iw=b.w;x.ih=b.h}}});return 1`);
  const same = async (name, js, most = .004) => { const r = await D(`back();${js};return both()`); ok(name, Array.isArray(r) && r[0] > .05 && r[1] < most && r[2] < 3, r); if (process.env.SHOTS) require('fs').writeFileSync(require('path').join(process.env.SHOTS, name.replace(/\W+/g, '-') + '.json'), JSON.stringify(await D("const [a,b,W,H]=pics||[],f=d=>{const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').putImageData(new ImageData(d,W,H),0,0);return c.toDataURL('image/jpeg')};return pics?[f(a),f(b)]:0"))); };
  const usual = async (name, js) => { const r = await D(`back();${js};return both()`); ok(name, r === 'not straight', r); };
  await same('the show as it is', '');
  await same('a picture over the video, see-through', "lay(0,{box:{x:20,y:10,w:150,h:100},fit:'stretch'},png)");
  await same('a layer at half opacity', "lay(0,{op:50,fit:'cover'},big)"); await same('a layer that fades in', 'T=.5;lay(0,{fi:1},big)');
  await D(`const v=document.createElement('video');document.body.append(v);const P=new HapPlayer(v,new File([Uint8Array.from(atob('${require('fs').readFileSync(require('path').join(__dirname, 'media/alpha/hapalpha.mov')).toString('base64')}'),c=>c.charCodeAt(0))],'a.mov'),'a.mov');await P.open(await hapParse(P.rd));window.seeP=P;return 1`);
  ok('a see-through video is read', await until(() => D('return !!seeP.tex&&dxSee(seeP)'))); await same('a see-through video over the show', "lay(0,{fit:'stretch',box:{x:20,y:10,w:200,h:110}},seeP.v)"); await same('and faded, turned', "lay(0,{fit:'stretch',op:60,rot:20,box:{x:20,y:10,w:200,h:110}},seeP.v)", .006);
  // a video of which only parts are there, as for two outputs; they overlap a little
  await D(`const P=hap,i=P.shown,a=Math.ceil(P.tw/8)*4,h=P.th,r=await hapDecode({p:'t',i,src:P.src,a:P.info.pos[i],b:P.info.pos[i]+P.info.sizes[i],W:P.tw,H:h,R:[{x:0,y:0,w:a+16,h},{x:a-16,y:0,w:P.tw-a+16,h}]});r.tex.uid=++HAP.wid;window.half=r.tex;window.whole=P.tex;return 1`);
  await same('a video in two parts, half see-through', "hap.tex=half;hap.stale=true;lay(0,{op:50,box:{x:10,y:5,w:220,h:110}},hap.v)"); await same('in two parts and turned', "lay(0,{op:50,rot:12,box:{x:10,y:5,w:220,h:110}},hap.v)", .006); await D('hap.tex=whole;hap.stale=true;return 1');
  await same('a video as a layer, faded', "lay(1,{op:40,fit:'contain',box:{x:15,y:5,w:200,h:120}},hap.v)"); await same('cropped and turned', "lay(0,{rot:25,crop:[10,20,5,0],box:{x:40,y:20,w:160,h:90}},big)", .006);
  await same('a turned video', "lay(0,{rot:-40,box:{x:40,y:20,w:180,h:100}},hap.v)", .006);
  for (const m of ['round', 'ellipse', 'diamond', 'triangle']) await same('cut to shape: ' + m, `lay(0,{mask:'${m}',box:{x:30,y:10,w:180,h:110}},big)`, .006);
  await same('a soft ellipse', "lay(0,{mask:'ellipse',mf:40,box:{x:30,y:10,w:180,h:110}},big)"); await same('a shape cut out', "lay(0,{mask:'round',mi:true,rot:10,box:{x:30,y:10,w:180,h:110}},big)", .006);
  await same('a black layer, half', "lay(0,{src:'black',op:50,box:{x:0,y:0,w:100,h:90}})"); await same('moving between keyframes', "T=1;lay(0,{kf:[{t:0,x:0,y:0,w:100,h:60,op:100,r:0},{t:2,x:80,y:40,w:200,h:120,op:30,r:0}]},big)");
  await same('a picture as a screen of its own', "const s=state.screens[0];s.src='media';s.fit='contain';window.old=screenMedia.get(mk2(s.id));screenMedia.set(mk2(s.id),{el:big})"); await D('const k=mk2(state.screens[0].id);old?screenMedia.set(k,old):screenMedia.delete(k);return 1');
  await same('soft edges', 'sl(0).soft={on:true,l:60,r:40,t:20,b:30,gam:2.2}'); await same('brightness, contrast, colour', 'Object.assign(sl(0).col,{br:70,ct:120,r:90,g:60,b:100})'); await same('a slice at half opacity', 'sl(0).col.op=50');
  await same('a slice with a mask', 'sl(0).mask={on:true,inv:false,pts:[[.1,.1],[.9,.2],[.7,.95]]}', .006); await same('and inverted, flipped', 'sl(0).fh=true;sl(0).mask={on:true,inv:true,pts:[[.1,.1],[.9,.2],[.7,.95]]}', .006);
  await same('a turned slice', 'sl(0).rot=15', .008); await same('corner pins', 'sl(0).pin=[30,20,-25,10,-10,-30,15,-5]', .012); await same('everything at once', "sl(0).fv=true;sl(0).pin=[30,20,-25,10,-10,-30,15,-5];sl(0).soft={on:true,l:30,r:30,t:0,b:0,gam:1};sl(0).col.r=70;lay(0,{op:70,rot:10,mask:'ellipse'},big)", .012);
  await same('dimmed by the master', "sl(0).soft={on:true,l:60,r:0,t:0,b:0,gam:1};lay(0,{op:50},big);MASTER.lvl={from:.4,to:.4,t:0,d:0}"); await D("back();MASTER.lvl={from:1,to:1,t:0,d:0};return 1");
  await usual('text goes the usual way', "lay(0,{src:'crawl',text:'x'})"); await usual('a blend mode too', "lay(0,{blend:'multiply'},big)");
  // the crossfade of scenarios, from a picture that is known
  let r = await D("back();DX.force=1;dirty=true;drawContent();capturePrev();DX.force=0;const keep=outFade;outFade=.35;try{if(!prev)return 'no fade';pocx.setTransform(1,0,0,1,0,0);pocx.fillStyle='#a0f';pocx.fillRect(0,0,pocv.width/2,pocv.height);sl(0).soft={on:true,l:60,r:0,t:0,b:0,gam:1};return both()}finally{outFade=keep;prev=null;back();dirty=true}"); ok('a crossfade of scenarios', Array.isArray(r) && r[1] < .004, r);
  // two outputs: one shows text, the other stays straight
  r = await D(`back();const A=aoScr(sid),w=OUT.wins.get(sid),B=JSON.parse(JSON.stringify(A));B.id='oT';B.slices.forEach(x=>x.id+='b');const on=A.slices.filter(dxOn);if(on.length<2)return 'one slice only';A.slices=[on[0]];B.slices=B.slices.filter(x=>x.id===on[on.length-1].id+'b');state.ao.screens.push(B);const scr=i=>state.screens.findIndex(s=>s.id===A.slices[0].auto);
    OUT.wins.set('oT',outMakeWin('oT','width=300,height=200'));try{lay(scr(),{src:'crawl',text:'HELLO',box:{x:0,y:0,w:200,h:80}});dirty=true;drawContent();return [DX.on,DX.plan&&DX.plan.has('oT'),DX.plan&&DX.plan.has(sid),dxOld(sid),[...aoOffD.keys()].join()===sid]}finally{OUT.wins.get('oT').win.close();OUT.wins.delete('oT');back();dirty=true}`);
  ok('one output with text goes the usual way, the other stays straight', JSON.stringify(r) === '[true,true,false,true,true]', r);
  ok('nothing went wrong on the way', await D('return DX.fails===0'), await D('return DX.why'));
  H.quit(); done('Straight to the outputs');
})().catch((e) => { console.log('  FAIL', e); H.quit(); process.exit(1); });
