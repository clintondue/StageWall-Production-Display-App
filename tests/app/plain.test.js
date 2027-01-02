// Where the computer gives no WebGL (Safari in Lockdown Mode): Ash View draws the stage without it, and HAP videos play. Needs Linux with Xvfb, openbox and ELECTRON
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { ok, done } = require('../lib'), H = require('./harness'), { inside, wait } = H, P = 9697;
(async () => {
  await H.screen(); const dir = H.assemble('prod'), page = path.join(dir, 'web', 'index.html');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('<script', `<script>{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:g.call(this,t,...a)}}</script><script`));
  fs.copyFileSync(path.join(__dirname, '..', '..', 'chromium', 'demo', 'video', 'Show main.mov'), path.join(dir, 'web', 'hap.mov'));
  const first = H.launch(dir, P); await H.ready(P); await wait(2000); const I = (js) => inside(P, js);
  let r = await I(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    window.zPx=(x,y,z)=>{drawContent();renderer.render(scene,camera);const c=renderer.domElement,v=new ASH.Vector3(x,y,z).applyMatrix4(camera.matrixWorld.clone().invert()).applyMatrix4(camera.projectionMatrix);return [...renderer.g.getImageData(Math.round((v.x+1)/2*c.width),Math.round((1-v.y)/2*c.height),1,1).data]};
    window.zS=(x,z)=>{tw=null;orbit.dt=orbit.dp=0;orbit.slide.set(0,0,0);camera.position.set(x,4,z);orbit.target.set(0,3.5,0);orbit.update();camera.updateMatrixWorld()};
    state.people=false;state.content='test';state.screens.length=0;state.screens.push(mk({name:'A',pw:8,ph:4,x:-3,y:3,z:0}),mk({name:'B',pw:8,ph:4,x:5,y:3,z:0}));state.sel=null;syncScreens();renderAll();tc.detach();zS(0,24);return [renderer.constructor.name,!!document.getElementById('loading'),zPx(-3.6,2.55,0),zPx(5.6,2.55,0),zPx(0,60,-200)]`);
  ok('the program starts, and draws both screens before a dark background', r[0] === 'PlainRenderer' && !r[1] && r[2][2] > 60 && r[3][0] > 60 && Math.max(...r[4].slice(0, 3)) < 40, r);
  r = await I("zS(0,-24);const a=zPx(-3.6,2.55,0);zS(0,24);return a"); ok('from behind, their backs', Math.max(...r.slice(0, 3)) < 70, r);
  r = await I("const B=(z)=>{const m=addModel('box.obj','v 0 0 0\\nv 9 0 0\\nv 9 5 0\\nv 0 5 0\\nv 0 0 1\\nv 9 0 1\\nv 9 5 1\\nv 0 5 1\\nf 4 3 2 1\\nf 5 6 7 8\\nf 1 2 6 5\\nf 2 3 7 6\\nf 3 4 8 7\\nf 4 1 5 8\\n');m.pivot.position.set(-3,0,z);return m};const a=zPx(-3.6,2.55,0),b=B(-4),c=zPx(-3.6,2.55,0);b.pivot.position.z=6;const d=zPx(-3.6,2.55,0);return [a,c,d]");
  ok('a thing behind a screen is hidden by it, one before it hides it', String(r[0]) === String(r[1]) && String(r[0]) !== String(r[2]), r);
  r = await I("return stageShot().length"); ok('a picture of the stage for the report', r > 5000, r);
  r = await I("const f=new File([await(await fetch('hap.mov')).arrayBuffer()],'hap.mov'),v=document.createElement('video');v.muted=true;hapMaybe(v,f,f.name,'video/quicktime');for(let i=0;i<100&&!(v._hap&&v._hap.ready>=4);i++)await new Promise(r=>setTimeout(r,100));const P=v._hap;if(!P)return null;P.seek(1);for(let i=0;i<50&&P.shown!==30;i++)await new Promise(r=>setTimeout(r,100));const L=[1,4].map(st=>{P.step=st;P.stale=true;const c=document.createElement('canvas');c.width=16;c.height=8;const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(P.c,0,0,16,8);return [...g.getImageData(0,0,16,8).data]});return [Math.max(...L[0]),L[0].reduce((s,v,i)=>s+Math.abs(v-L[1][i]),0)/L[0].length,P.err||'']");
  ok('a HAP video shows, and about the same at a quarter of its size', r && r[0] > 40 && r[1] < 12 && !r[2], r);
  first.kill('SIGKILL'); await wait(1500); await H.free(P);

  // no graphics at the first start only, then a graphics card that crashes while a HAP video shows
  const d2 = H.assemble('again'), p2 = path.join(d2, 'web', 'index.html'); fs.copyFileSync(path.join(dir, 'web', 'hap.mov'), path.join(d2, 'web', 'hap.mov'));
  fs.writeFileSync(p2, fs.readFileSync(p2, 'utf8').replace('<script', `<script>if(!sessionStorage.zz){sessionStorage.zz=1;const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:g.call(this,t,...a)}}</script><script`));
  H.launch(d2, P, { user: 'again-user' }); await H.ready(P); await wait(3000); r = await I('return [PLAIN,sessionStorage.zz]'); ok('no graphics for a moment at the start: the app asks again and gets the full view', r[0] === false && r[1] === '1', r);
  await I("const f=new File([await(await fetch('hap.mov')).arrayBuffer()],'hap.mov'),v=window.zV=document.createElement('video');v.muted=true;hapMaybe(v,f,f.name,'video/quicktime');for(let i=0;i<100&&!(v._hap&&v._hap.ready>=4);i++)await new Promise(r=>setTimeout(r,100));v._hap.c;return 1");
  const gpu = () => execFileSync('ps', ['-eo', 'pid,args']).toString().split('\n').filter((l) => l.includes('--type=gpu-process') && l.includes('stagewall-app-')).map((l) => parseInt(l, 10));
  const crash = async () => { const L = gpu(); ok('the graphics process is there', L.length === 1, L); for (const p of L) process.kill(p, 'SIGKILL'); await wait(1500); await I('zV._hap.stale=true;zV._hap.c;return 1'); await wait(3500); }; await crash(); await crash();
  r = await I("zV._hap.stale=true;zV._hap.c;return [HAP.G.length,HAP.failed,!!zV._hap.dead,renderer.getContext().isContextLost()]"); ok('after two crashes HAP is drawn by the graphics card again, and the stage view lives', String(r) === '1,false,false,false', r);
  await crash(); await wait(4000); r = await I("return [gpuGone(),document.getElementById('errs').textContent]"); ok('after the third Chromium keeps the card off, and the operator is told', r[0] === true && /graphics card stopped/.test(r[1]), r);
  H.quit(); done('Ash View without WebGL');
})().catch((e) => { ok('the test ran to its end', false, String(e && e.stack || e)); H.quit(); process.exit(1); });
