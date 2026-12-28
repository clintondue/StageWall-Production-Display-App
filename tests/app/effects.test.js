// What a presentation says about its animations is what plays: which thing moves, when, how long, by a click or by itself.
// Needs Linux with Xvfb, openbox, ELECTRON, python3 and STAGEWALL_PLAYER
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9661, M = path.join(__dirname, 'media');
if (!process.env.STAGEWALL_PLAYER) { console.log('skipped: STAGEWALL_PLAYER is not set'); process.exit(0); }
(async () => {
  await H.screen(); const p = H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'")); await wait(5000);
  const dir = path.join(p.docs, 'StageWall Demo', 'ppt'), file = path.join(dir, 'effects.pptx'); fs.mkdirSync(dir, { recursive: true }); require('child_process').execFileSync('python3', [path.join(M, 'effects.py'), file]);
  await inside(PROD, `const b=[...screenMedia.values()].map(m=>m.el._file&&m.el._file.__url).find(Boolean),url=b.slice(0,b.search(/\\/(audio|video)\\//))+'/ppt/effects.pptx',f={name:'effects.pptx',type:guessType('effects.pptx'),size:${fs.statSync(file).size},lastModified:1,__url:url,__path:${JSON.stringify(file)},__rel:'ppt/effects.pptx',__prj:PRJ.dir};const s=state.screens[0],l={id:'dk1',src:'deck',kind:'ppt',eng:'play',deck:'effects.pptx',name:'fx',op:1};s.layers=[...(s.layers||[]),l];window.KEY=state.active+':'+s.id+'#dk1';const el=document.createElement('canvas');el._file=f;screenMedia.set(KEY,{el,name:'effects.pptx'});return 1`);
  const R = 'const r=DK.on.get(KEY),F=r&&r.fx;';
  ok('it opens', await until(() => inside(PROD, R + 'return r&&r.ok&&F.shown'), 60000), await inside(PROD, R + 'return r&&[r.say,r.note]'));
  ok('one step for each slide and each click in the file', JSON.stringify(await inside(PROD, R + 'return F.steps.map(s=>[s.slide,s.g])')) === '[[1,0],[1,1],[1,2],[2,0],[2,1],[2,2],[2,3],[3,0],[3,1],[3,2],[3,3],[4,0]]');
  ok('its transitions and their times', JSON.stringify(await inside(PROD, R + 'return F.S.map(S=>[S.trans.n,S.trans.dur])')) === '[["cut",0],["cube",1000],["push",800],["morph",1000]]');
  // the colour at a place of the picture (0…1), T ms after the step began
  await inside(PROD, "window.zzAt=(T,...L)=>{const r=DK.on.get(KEY),F=r.fx;F.run=true;F.t0=performance.now()-T;const c=document.createElement('canvas');c.width=400;c.height=225;const g=c.getContext('2d',{willReadFrequently:true});fxDraw(r);g.drawImage(r.cv,0,0,400,225);return L.map(([x,y])=>{const d=g.getImageData(x*400|0,y*225|0,1,1).data;return d[0]>150&&d[1]<90&&d[2]<90?'red':d[1]>110&&d[0]<90&&d[2]<90?'green':d[2]>120&&d[0]<90?'blue':d[0]>180&&d[1]>120&&d[2]<90?'yellow':d[0]>200&&d[2]>200?'-':'?'})};return 1");
  const at = (T, ...L) => inside(PROD, `return zzAt(${T},...${JSON.stringify(L)}).join(' ')`), go = async (c) => { await inside(PROD, R + `window.zzK=F.k;dkCmd(KEY,${JSON.stringify(c)});return 1`); await until(() => inside(PROD, R + 'return F.k!==zzK&&fxReady(F.S[F.steps[F.k].s])'), 20000); };
  const auto = [.15, .68], fly = [.15, .27], zoom = [.4, .27];
  ok('a build that starts with the slide comes by itself, at its time', await at(200, auto) === '-' && await at(2000, auto, fly) === 'yellow -', [await at(200, auto), await at(2000, auto, fly)]);
  await go('next'); ok('a click: it flies in from below', await at(350, [.15, .85], fly) === 'red -' && await at(1000, fly) === 'red', [await at(350, [.15, .85], fly)]); ok('the one after it waits for it', await at(900, zoom) === '-' && await at(1700, zoom) === 'green', [await at(900, zoom), await at(1700, zoom)]);
  await go('next'); await go('next'); await go('next'); ok('turn and grow', await at(2000, [.4, .1], [.15, .27]) === 'green red', await at(2000, [.4, .1], [.15, .27])); await go('next'); ok('a motion path', await at(500, [.42, .72], [.17, .72]) === 'blue -' && await at(1500, [.67, .72]) === 'blue', await at(500, [.42, .72], [.17, .72]));
  await go('next'); ok('out again', await at(1, [.82, .27]) === 'yellow' && await at(1200, [.82, .27]) === '-', [await at(1, [.82, .27]), await at(1200, [.82, .27])]);
  await go('prev'); ok('back: how the step before ended, at once', await inside(PROD, R + 'return F.end') && await at(0, [.67, .72], [.82, .27]) === 'blue yellow', await at(0, [.67, .72], [.82, .27]));
  await go(3); await go('next'); await go('next'); await go('next'); await go('next'); ok('Morph: the same thing is on its way, larger than it was', await at(500, [.4, .65]) === 'red' && await at(1200, [.65, .5], [.12, .75]) === 'red -', [await at(500, [.4, .65]), await at(1200, [.65, .5], [.12, .75])]);
  // slides that go on by themselves
  await inside(PROD, R + "F.S[1].trans.adv=300;F.run=false;dkCmd(KEY,2);return 1"); await until(() => inside(PROD, R + 'return r.step===3'), 5000);
  ok('without a time it waits for a click', await inside(PROD, R + 'return r.step===3')); await inside(PROD, "dkCmd(KEY,'next');dkCmd(KEY,'next');dkCmd(KEY,'next');return 1");
  ok('a slide with a time goes on by itself after its last build', await until(() => inside(PROD, R + 'return r.slide===3'), 8000));
  const t = Date.now(), f0 = await inside(PROD, R + 'return r.frames'); await inside(PROD, "dkCmd(KEY,'next');return 1"); await wait(400); ok('it moves smoothly', await inside(PROD, R + 'return r.frames') - f0 > 4, [f0, await inside(PROD, R + 'return r.frames')]); await wait(1500); const f1 = await inside(PROD, R + 'return r.frames'); await wait(600); ok('and rests when nothing moves', await inside(PROD, R + 'return r.frames') === f1);
  // a thing without a height (a straight line, text that sizes itself) moves as it is drawn: with its own size of 0 nothing showed
  const zf = path.join(dir, 'zero.pptx'); require('child_process').execFileSync('python3', ['-c', `
import zipfile,sys,re
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
for i in a.infolist():
    d=a.read(i)
    if i.filename=='ppt/slides/slide1.xml': d=re.sub(rb'(<a:ext cx="[0-9]+" cy=")[1-9][0-9]*"',lambda m:m.group(1)+b'0"',d)
    b.writestr(i.filename,d)
b.close()`, file, zf]);
  const zero = await inside(PROD, `const q=await pptxSteps(new Blob([Uint8Array.from(atob(${JSON.stringify(fs.readFileSync(zf).toString('base64'))}),c=>c.charCodeAt(0))])),S=q.scene[0],L=S.layers.filter(l=>S.groups.some(g=>g.fx.some(e=>e.o===l.o))),g=new OffscreenCanvas(100,100).getContext('2d'),bmp=new OffscreenCanvas(20,4);bmp.getContext('2d').fillRect(0,0,20,4);const l=L[0];l.img={bmp,x:.4,y:.5,w:.2,h:.04};fxLayer(g,l,fxAt(S,l,S.groups.length-1,1e9),100,100);return [L.length,g.getImageData(50,52,1,1).data[3]]`);
  ok('a thing without a height shows when it moves', zero[0] > 0 && zero[1] === 255, zero);
  // Keynote's "with" counts from when the one before it begins; a missing Helvetica Neue is Arial
  const wi = await inside(PROD, `const O={1:{drawable:{identifier:11},attributes:{animationAttributes:{animation_type:'In',effect:'apple:fade and move character',duration:1.2}}},2:{drawable:{identifier:12},attributes:{animationAttributes:{animation_type:'In',effect:'apple:fade and move character',duration:1.2}}},3:{build:{identifier:1},delay:.3,duration:1.2,automatic:true,referent:true},4:{build:{identifier:2},delay:.1,duration:1.2,automatic:true,referent:false}};
    const x=knTiming({buildChunks:[{identifier:3},{identifier:4}]},{ids:new Map([[11,2],[12,3]]),media:[],levels:new Map()},r=>O[r.identifier],(m,k)=>!!m&&k in m,new Set());return [...(typeof x==='string'?x:JSON.stringify(x)).matchAll(/delay="(300|400|100)"/g)].map(m=>m[1])`);
  ok('"with" in Keynote starts from the one it goes with', wi.includes('300') && wi.includes('400') && !wi.includes('100'), wi);
  ok('a font that is not here is seen as such', await inside(PROD, "return !knHas('No Such Font 1')&&knFont('HelveticaNeue-Italic').i===true"));
  // Fade and Move as Keynote's own web export has it: 20 % is a tenth of the slide, with these curves
  const fm = await inside(PROD, "const B=knFx('fade and move character','right',false,1200,new Set(),'',.2),O=knFx('fade and move character','right',true,1200,new Set(),'',.2),E=q=>fxBez(q,B[0].bz);return [B[0].keys[0][1],B[1].f,O[0].keys[1][1],E(0),E(1),+E(.25).toFixed(2),+E(.5).toFixed(2)]");
  ok('Fade and Move goes as far, and as fast, as in Keynote', JSON.stringify(fm.slice(0, 5)) === '["#ppt_x+0.1","fade","#ppt_x+0.1",0,1]' && fm[5] > .3 && fm[6] > fm[5] + .2 && fm[6] < 1, fm);
  // a see-through ProRes video: the slide shows behind it, never a grey box
  const pf = path.join(dir, 'alpha.pptx'); require('child_process').execFileSync('python3', ['-c', `
import zipfile,sys
z=zipfile.ZipFile(sys.argv[1]);o=zipfile.ZipFile(sys.argv[3],'w');R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
pic='<p:pic><p:nvPicPr><p:cNvPr id="77" name="v"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rV"/></p:nvPr></p:nvPicPr><p:blipFill/><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="6858000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree>'
for f in z.namelist():
    b=z.read(f)
    if f=='ppt/slides/slide1.xml':b=b.replace(b'</p:spTree>',pic.encode())
    if f=='ppt/slides/_rels/slide1.xml.rels':b=b.replace(b'</Relationships>',('<Relationship Id="rV" Type="'+R+'/video" Target="../media/a.mov"/></Relationships>').encode())
    if f=='[Content_Types].xml':b=b.replace(b'<Default ',b'<Default Extension="mov" ContentType="video/quicktime"/><Default ',1)
    o.writestr(f,b)
o.write(sys.argv[2],'ppt/media/a.mov');o.close()`, path.join(M, 'slides.pptx'), path.join(M, 'alpha-prores4444.mov'), pf]);
  await inside(PROD, `window.FXM=screenMedia.get(KEY);const f=Object.assign({},screenMedia.get(KEY).el._file,{name:'alpha.pptx',size:${fs.statSync(pf).size},lastModified:2,__url:screenMedia.get(KEY).el._file.__url.replace('effects.pptx','alpha.pptx'),__path:${JSON.stringify(pf)},__rel:'ppt/alpha.pptx'}),el=document.createElement('canvas');el._file=f;const s=state.screens[0],l=s.layers.find(l=>l.id==='dk1');l.deck='alpha.pptx';l.pg=1;screenMedia.set(KEY,{el,name:'alpha.pptx'});return 1`);
  const shown = await until(() => inside(PROD, 'const r=DK.on.get(KEY),m=r&&r.media&&r.media[0];return !!(m&&m.seen&&m.el._hap)'), 60000); await wait(900);
  const c = await inside(PROD, "const r=DK.on.get(KEY),c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');g.drawImage(r.cv,0,0,160,90);return [[20,45],[120,45]].map(([x,y])=>[...g.getImageData(x,y,1,1).data].slice(0,3))");
  ok('a see-through ProRes video plays', shown, await inside(PROD, 'const r=DK.on.get(KEY);return r&&[r.say,r.note]')); ok('the slide is seen through it, and its picture on it', c[0][0] > 150 && c[0][1] < 30 && c[0][2] < 30 && c[1][1] > 180, c);
  // it began while it was still being made: once that is through, the player has every frame and goes on
  ok('it has all its frames in the end, and plays', await until(() => inside(PROD, 'const e=DK.on.get(KEY).media[0].el,I=e&&e._hap&&e._hap.info;return !!I&&I.have===undefined&&I.pos.length===I.n&&I.n>10&&(e._hap.playing||e._hap.ended)'), 60000), await inside(PROD, 'const I=DK.on.get(KEY).media[0].el?._hap?.info;return I&&[I.have,I.n,I.pos.length]'));
  // on a slide where nothing else moves any more, its picture still goes on (1.4.11 drew the first one only)
  ok('it goes on when nothing else on the slide moves', (await inside(PROD, "const r=DK.on.get(KEY),e=r.media[0].el;e.pause();for(let i=0;i<100&&(r.fx.run||fxTime(r)<r.fx.S[r.fx.steps[r.fx.k].s].groups[r.fx.steps[r.fx.k].g].len);i++)await new Promise(q=>setTimeout(q,50));const n=r.frames;e.currentTime=0;e.play();dkMix(r);await new Promise(q=>setTimeout(q,1500));return r.frames-n")) > 4);
  // in the next scenario: open ahead, there at once on Go, and its own animations start then, not from how they end
  await inside(PROD, "const sc=state.scenarios.find(c=>c.id!==state.active),s=sc.snap.screens[0],l=JSON.parse(JSON.stringify(state.screens[0].layers.find(l=>l.id==='dk1')));l.id='dk2';l.pg=1;l.deck='effects.pptx';s.layers=[...(s.layers||[]),l];window.SC=sc.id;window.KEY2=sc.id+':'+s.id+'#dk2';screenMedia.set(KEY2,FXM);return 1");
  ok('a file of the next scenario opens ahead', await until(() => inside(PROD, 'const w=DK.warm.get(KEY2);return !!(w&&w.ok&&w.fx.shown)'), 60000)); await wait(1500);
  await inside(PROD, "window.zzV=[];const c=document.createElement('canvas');c.width=400;c.height=225;const g=c.getContext('2d',{willReadFrequently:true});window.zzI=setInterval(()=>{const r=DK.on.get(KEY2);if(!r)return;g.drawImage(r.cv,0,0,400,225);const p=g.getImageData(60,153,1,1).data;zzV.push(p[0]>180&&p[1]>120&&p[2]<90)},10);goScn(SC);return 1"); await wait(6000);
  const v = await inside(PROD, 'clearInterval(zzI);return zzV'), i = v.indexOf(true); ok('on Go it starts from its beginning, without a flash of its end', v[0] === false && i > 0 && v.slice(i).every(Boolean), v.map((x) => +x).join(''));
  H.quit(); done('presentation effects');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
