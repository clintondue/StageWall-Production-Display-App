// Makes the test show of one StageWall version, by running that version: two scenarios, six screens, a video, a picture, layers,
// sound, a changed output. Run it once for every release, just before the version number goes up:
//   ELECTRON=… node tests/app/make-show.js <folder with that version's code>      → tests/shows/<version>/
const fs = require('fs'), path = require('path'), H = require('./harness'), { inside: page, until, wait } = H, OLD = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
const V = JSON.parse(fs.readFileSync(path.join(OLD, 'chromium', 'package.json'), 'utf8')).version, OUT = path.join(__dirname, '..', 'shows', V), MED = path.join(__dirname, 'media');
const b64 = (n) => fs.readFileSync(path.join(MED, n)).toString('base64');
(async () => {
  await H.screen(); const a = H.launch(H.assemble('prod', 'prod', OLD), 9405); await until(() => page(9405, "return !!document.getElementById('sc-add')&&!!state"), 40000); await wait(3000);
  const hasPrj = await page(9405, "return typeof prjSave==='function'");
  if (hasPrj) { await page(9405, "document.getElementById('b-new').click();await new Promise(r=>setTimeout(r,300));document.getElementById('pjn-n').value='Test Show';document.getElementById('pjn-f').requestSubmit();return 1"); await until(() => page(9405, 'return !!PRJ')); }
  else await page(9405, "document.getElementById('nw-ok').click();return 1");
  await wait(500);
  const file = (n, t) => `new File([Uint8Array.from(atob('${b64(n)}'),c=>c.charCodeAt(0))],'${n}',{type:'${t}'})`;
  await page(9405, `const E=id=>document.getElementById(id),w=ms=>new Promise(r=>setTimeout(r,ms)),set=(id,v)=>{const e=E(id);if(!e)return;e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
    for(const k of ['curve','flat','floor','column','cyl','ribbon']){document.querySelector('[data-add='+k+']').click();await w(150)}
    const pick=async n=>{const x=state.screens[n];state.sel=x.id;renderAll();await w(150);return x};
    let s=await pick(0);loadScreenMedia(s,${file('clip-hap.mov', 'video/quicktime')});await w(1500);
    s=await pick(1);loadScreenMedia(s,${file('logo.png', 'image/png')});await w(800);
    if(typeof addLayer==='function'){s=await pick(0);addLayer(s);const l=s.layers[s.layers.length-1];loadLayerMedia(s,l,${file('logo.png', 'image/png')});await w(800);const q=s.layers.find(x=>x.id===l.id)||s.layers[0];Object.assign(q,{op:60,x:12,y:8})}
    {const dt=new DataTransfer();dt.items.add(${file('music.wav', 'audio/wav')});E('au-file').files=dt.files;E('au-file').dispatchEvent(new Event('change',{bubbles:true}));await w(1500)}
    set('sc-fade','2.5');E('sc-add').click();await w(800);set('se-mode','once');await w(300);commit();await w(500);return 1`);
  await wait(4000); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  if (hasPrj) { await page(9405, 'await prjSave(false);return 1'); await wait(2500); const d = path.join(a.docs, 'Test Show');
    const used = JSON.parse(fs.readFileSync(path.join(d, 'Test Show.json'), 'utf8')).project.files.map((f) => f.path); fs.copyFileSync(path.join(d, 'Test Show.json'), path.join(OUT, 'Test Show.json')); for (const f of used) { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.copyFileSync(path.join(d, f), path.join(OUT, f)); }
  } else { const z = await page(9405, "const u=URL.createObjectURL;let B=null;URL.createObjectURL=b=>{B=b;return u(b)};HTMLAnchorElement.prototype.click=function(){};await saveShow('Test Show.json');for(let i=0;i<40&&!B;i++)await new Promise(r=>setTimeout(r,200));const x=new Uint8Array(await B.arrayBuffer());let s='';for(let i=0;i<x.length;i+=8192)s+=String.fromCharCode(...x.subarray(i,i+8192));return btoa(s)"); fs.writeFileSync(path.join(OUT, 'Test Show.zip'), Buffer.from(z, 'base64')); }
  console.log(V, fs.readdirSync(OUT, { recursive: true }).join(' | ')); process.exit(0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
