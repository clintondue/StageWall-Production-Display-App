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
  H.quit(); done('presentation effects');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
