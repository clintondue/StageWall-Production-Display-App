// Old PowerPoint files (.ppt) and OpenDocument presentations (.odp), read by StageWall itself (ppt.mjs, odp.mjs) in the real app. old.ppt and old.odp are what
// LibreOffice makes of effects.py's slides. Needs Linux with Xvfb, openbox and ELECTRON
const { ok, done } = require('../lib'), H = require('./harness'), { inside, until } = H, PROD = 9681, fs = require('fs'), path = require('path'), M = path.join(__dirname, 'media');
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await until(() => inside(PROD, "return typeof fxDrawn==='function'"), 20000);
  const files = { 'old.ppt': require('zlib').gunzipSync(fs.readFileSync(path.join(M, 'old.ppt.gz'))), 'old.odp': fs.readFileSync(path.join(M, 'old.odp')) };
  for (const [n, b] of Object.entries(files)) {
    const q = await inside(PROD, `const k=await oldToPptx(new Blob([Uint8Array.from(atob('${b.toString('base64')}'),c=>c.charCodeAt(0))]),'${n}'),q=await pptxSteps(k.Z,()=>{}),F={q,S:q.scene,w:1280,h:720};window.zz=[];dkNote=m=>zz.push(m);
      const draw=async(i,...P)=>{const d=await fxDrawn(F,q.scene[i],{k:i,flat:true});if(!d||!d.bmp)return null;const c=new OffscreenCanvas(1280,720),g=c.getContext('2d');g.drawImage(d.bmp,d.x*1280,d.y*720,d.w*1280,d.h*720);return P.map(([x,y])=>[...g.getImageData(x,y,1,1).data].slice(0,3))};
      return {left:k.notes,trans:q.scene.map(S=>S.trans.n),moves:q.scene.map(S=>S.groups.map(g=>g.fx.map(e=>e.cls+e.B.map(b=>b.k+(b.f||b.p||'')).join('+')).join(','))),pic:await draw(1,[640,20],[224,120]),zz}`);
    ok(n + ': nothing is left out', q.left.length === 0 && q.zz.length === 0, [q.left, q.zz]);
    ok(n + ': its 4 slides change as they should', q.trans.length === 4 && q.trans[2] === 'push' && q.trans[3] === 'fade', q.trans);
    ok(n + ': what moves by itself, and what by a click', q.moves[0].length === 3 && /^entrvx\+vy$/.test(q.moves[0][0]) && /fwheel/.test(q.moves[0][2]) && /^emphrot,emphscale$/.test(q.moves[1][1]) && /^pathpath$/.test(q.moves[1][2]) && /^exitvx$/.test(q.moves[1][3]) && q.moves[2].length === 4, q.moves);
    ok(n + ': its red shape is drawn, and nothing beside it', q.pic && q.pic[0].join() === '0,0,0' && q.pic[1][0] > 170 && q.pic[1][1] < 40, q.pic);
  }
  ok('a .pptx with the name .ppt is read as what it is', await inside(PROD, `return await oldToPptx(new Blob([Uint8Array.from([80,75,3,4])]),'x.ppt')===null`));
  ok('a damaged one says so', await inside(PROD, "return await oldToPptx(new Blob([new Uint8Array(5000)]),'x.ppt').then(()=>false,()=>true)&&await oldToPptx(new Blob([new Uint8Array(5000)]),'x.odp').then(()=>false,()=>true)"));
  await H.quit?.(); done('old slides');
})().catch((e) => { console.error(e); process.exit(1); });
