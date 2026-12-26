// Media stays with its show: Undo after deleting a screen or a scenario, no Undo into the show before, files that are missing for a while,
// and saving while the show is locked. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, page, until, wait } = H, P = 9451;
const png = fs.readFileSync(path.join(__dirname, 'media', 'logo.png')).toString('base64');
const logo = (n, name) => `loadScreenMedia(state.screens[${n}],new File([Uint8Array.from(atob('${png}'),c=>c.charCodeAt(0))],'${name}',{type:'image/png'}));commit();return 1`;
const create = (n) => inside(P, `document.getElementById('b-new').click();await new Promise(r=>setTimeout(r,300));document.getElementById('pjn-n').value='${n}';document.getElementById('pjn-f').requestSubmit();return 1`);
// a real click: Show Lock only lets some of those through
async function click(sel) {
  const [x, y] = await page(P, `const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]`), t = (await (await fetch(`http://127.0.0.1:${P}/json`)).json()).find((q) => /index\.html/.test(q.url)), ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r)); ['mousePressed', 'mouseReleased'].forEach((type, id) => ws.send(JSON.stringify({ id: id + 1, method: 'Input.dispatchMouseEvent', params: { type, x, y, button: 'left', clickCount: 1 } }))); await wait(500); ws.close();
}
(async () => {
  await H.screen(); const dir = H.assemble('prod'); let a = H.launch(dir, P); await H.ready(P); await wait(1500);
  await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();return 1");
  const file = (n) => path.join(a.docs, n, n + '.json'), show = (n) => JSON.parse(fs.readFileSync(file(n), 'utf8')), at = (n) => { const m = show(n).project; return Object.entries(m.screens).map(([k, i]) => k + '=' + m.files[i].path).sort().join(); };
  await create('One'); await until(() => fs.existsSync(file('One'))); await inside(P, "document.querySelector('.add button').click();document.querySelectorAll('.add button')[0].click();await new Promise(r=>setTimeout(r,300));return 1");
  await inside(P, logo(0, 'main logo.png')); await inside(P, logo(1, 'side logo.png')); const full = 'c1:s1=video/main logo.png,c1:s2=video/side logo.png'; ok('two screens with media', await until(() => at('One') === full, 8000), at('One'));
  console.log('Undo:');
  await inside(P, 'state.sel="s1";del();return 1'); ok('a deleted screen takes its media out of the show', await until(() => at('One') === 'c1:s2=video/side logo.png', 8000), at('One'));
  await inside(P, 'undo();return 1'); ok('Undo brings the screen back with its media', await until(() => at('One') === full, 8000), at('One'));
  const got = () => inside(P, "return [...screenMedia].filter(([k])=>k.startsWith('c1:s1')).map(([k,m])=>k.split('@')[1]?k.split('@')[1]+'='+m.name:m.name).sort().join()");
  await inside(P, logo(0, 'other.png')); await until(async () => (await got()) === 'other.png' && at('One').includes('other.png'), 8000); await inside(P, 'undo();return 1'); ok('replaced media comes back with Undo, and is saved', await until(() => at('One') === full, 8000), at('One'));
  await inside(P, 'redo();return 1'); ok('and Redo replaces it again', (await got()) === 'other.png', await got()); await inside(P, 'undo();return 1');
  ok('it can still be shown', await inside(P, "const e=screenMedia.get('c1:s1').el;return (await fetch(e.src)).ok&&e.naturalWidth>0"));
  // two versions of a layer's pages, as slides that are replaced
  const pages = (n, k) => inside(P, `const s=state.screens[0];s.layers=s.layers||[];if(!s.layers.length)s.layers.push({id:'L1',src:'media',fit:'contain'});const l=s.layers[0];l.deck='${n}.pdf';l.pages=${k};slDrop('c1:s1#L1');for(let i=1;i<=${k};i++)screenMedia.set('c1:s1#L1@'+i,{el:mediaEl(new File(['x'],'${n}'+i+'.png',{type:'image/png'})),name:'${n}'+i});commit();return 1`);
  await pages('old', 3); await pages('new', 2); await inside(P, 'undo();return 1'); ok('replaced slides come back whole', (await got()) === '1=old1,2=old2,3=old3,main logo.png' && await inside(P, "return state.screens[0].layers[0].deck==='old.pdf'"), await got()); await inside(P, 'undo();return 1');
  await inside(P, "loadAudio(new File([new Uint8Array(44)],'a.wav',{type:'audio/wav'}));loadAudio(new File([new Uint8Array(44)],'b.wav',{type:'audio/wav'}));undo();return 1"); ok('so does a replaced audio track', await inside(P, "return audioMap.get('c1').name==='a.wav'"), await inside(P, "return audioMap.get('c1')?.name")); await inside(P, 'undo();return 1');
  ok('what no Undo step has any more is let go', await inside(P, "const u=mediaEl(new File(['x'],'z.png',{type:'image/png'}));u.src;let r=false;const o=URL.revokeObjectURL;URL.revokeObjectURL=x=>{if(x===u.src)r=true;o.call(URL,x)};screenMedia.set('c1:zz',{el:u,name:'z'});commit();undo();const kept=!r;state.fade=1.5;commit();URL.revokeObjectURL=o;return kept&&r")); await inside(P, 'undo();return 1');
  await inside(P, "const m=addModel('truss.obj','v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n');state.sel=m.id;askRemoveModel(m);return 1"); const q = await page(P, "const d=[...document.querySelectorAll('dialog[open]')].pop(),t=d.innerText;d.querySelector('[data-v=no]').click();return t"); ok('a 3D model isn\'t deleted without asking', /3D model/.test(q) && await inside(P, 'return models.length===1'), q);
  await inside(P, "askRemoveModel(models[0]);[...document.querySelectorAll('dialog[open]')].pop().querySelector('[data-v=ok]').click();await new Promise(r=>setTimeout(r,200));return 1"); ok('and is deleted after a yes', await inside(P, 'return models.length===0'));
  console.log('Undo and Go:');
  ok('a Go is no Undo step', await inside(P, "document.getElementById('sc-add').click();document.activeElement.blur();await new Promise(r=>setTimeout(r,300));const b=state.active;goScn('c1');LV=null;state.screens[0].x+=5;commit();const n=hist.length,x=state.screens[0].x;for(let i=0;i<130;i++)goScn(i%2?'c1':b);goScn(b);window.goT=[n,x,b];return hist.length===n&&state.active===b"));
  ok('Undo takes back the edit, and the scenario that plays stays', await inside(P, "undo();const [n,x,b]=goT;return state.active===b&&state.scenarios.find(c=>c.id==='c1').snap.screens[0].x===x-5"));
  ok('looking on doesn\'t lose Redo', await inside(P, "const n=hist.length;goScn('c1');goScn(goT[2]);commit();return hist.length===n&&hi<n-1"));
  ok('Redo too', await inside(P, "redo();const [n,x,b]=goT;return state.active===b&&state.scenarios.find(c=>c.id==='c1').snap.screens[0].x===x"));
  ok('Undo of a new scenario goes back to one that is there', await inside(P, "undo();undo();return state.scenarios.length===1&&state.active==='c1'"), await inside(P, "return [state.scenarios.length,state.active]"));
  console.log('A capture card that drops out:');
  ok('it is opened again', await inside(P, `const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');let n=0,opened=0,tr;const iv=setInterval(()=>g.fillRect(n++%64,0,1,1),30),MD=navigator.mediaDevices,G=MD.getUserMedia,E=MD.enumerateDevices,s=state.screens[0],was=[s.src,s.dev];
    MD.getUserMedia=async()=>{opened++;const m=c.captureStream(30);tr=m.getVideoTracks()[0];return m};MD.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'x',label:'Card'}];s.src='live';s.dev='Card';
    const pic=async()=>{for(let i=0;i<40;i++){if(liveEl('Card'))return true;await new Promise(r=>setTimeout(r,250))}return false};
    const first=await pic(),o=opened;tr.stop();tr.dispatchEvent(new Event('ended'));const again=await pic()&&opened>o;clearInterval(iv);[s.src,s.dev]=was;MD.getUserMedia=G;MD.enumerateDevices=E;return first&&again`));
  await inside(P, "document.getElementById('sc-add').click();await new Promise(r=>setTimeout(r,300));cueScn('c1');await new Promise(r=>setTimeout(r,300));const b=document.getElementById('sc-del');b.click();b.click();return 1");
  ok('a scenario is deleted', await until(() => show('One').scenarios.length === 1 && at('One') === '', 8000), at('One'));
  await inside(P, "document.getElementById('sc-add').click();return 1"); ok('a new one starts empty', await inside(P, "return ![...screenMedia.keys()].some(k=>k.startsWith(state.active+':'))"));
  await inside(P, 'for(let i=0;i<9&&!screenMedia.has("c1:s1");i++){undo();await new Promise(r=>setTimeout(r,100))}return 1'); ok('Undo brings the scenario back with its media', await until(() => at('One') === full, 8000), at('One')); await inside(P, "cueScn('c1');return 1");
  await inside(P, "state.scenarios[0].name='FROM ONE';renderScn();commit();return 1"); await wait(2500); await create('Two'); await until(() => fs.existsSync(file('Two'))); await wait(2000);
  await inside(P, 'undo();commit();state.fade=2;commit();return 1'); await wait(2500); ok('in another project, Undo doesn\'t go back into the one before', show('Two').fade === 2 && show('Two').screens.length === 0 && !JSON.stringify(show('Two')).includes('FROM ONE'), show('Two').scenarios.map((c) => c.name));
  console.log('While the show is locked:');
  await inside(P, 'tcrOpen();slkSet(true);return 1'); ok('the timecode window closes', !(await page(P, "return !!document.getElementById('tcr-dlg')"))); await inside(P, 'slkSet(false);return 1');
  fs.mkdirSync(file('Two') + '.tmp'); await inside(P, 'state.fade=4;commit();return 1'); await until(() => page(P, "return !!document.getElementById('save-bad')"), 8000); fs.rmdirSync(file('Two') + '.tmp');
  await inside(P, 'slkSet(true);return 1'); await click('#save-bad button'); ok('Try Again saves', await until(async () => show('Two').fade === 4 && !(await page(P, "return !!document.getElementById('save-bad')")), 8000)); await click('#b-new'); ok('and New is still blocked', !(await page(P, "return !!document.querySelector('dialog[open]')"))); await inside(P, 'slkSet(false);return 1');
  console.log('A file that is missing for a while:');
  const exit = async () => { a.kill('SIGTERM'); await wait(2500); }, open = async () => { a = H.launch(dir, P); await H.ready(P); await wait(1500); }, last = (n) => fs.writeFileSync(path.join(a.user, 'last-project.json'), JSON.stringify({ file: file(n) })), m = path.join(a.docs, 'One', 'video', 'main logo.png');
  await exit(); last('One'); fs.renameSync(m, m + '.away'); await open(); await inside(P, 'state.fade=3;commit();return 1'); ok('after an edit it still has its place in the show', await until(() => show('One').fade === 3, 8000) && at('One') === full, at('One'));
  await inside(P, logo(1, 'main logo.png')); await wait(3000); ok('new media of the same name doesn\'t take its place', at('One') === 'c1:s1=video/main logo.png,c1:s2=video/main logo 2.png', at('One')); fs.renameSync(m + '.away', m);
  await inside(P, 'clearMediaOpen();return 1'); const list = await until(() => page(P, "return document.getElementById('cm-dlg')?.innerText"), 5000); ok('back in the folder, it isn\'t called unused', !!list && !/video\/main logo\.png/.test(list) && /side logo/.test(list), list); await page(P, "document.getElementById('cm-dlg')?.close();return 1");
  await exit(); await open(); ok('and it is there again when the project opens', await inside(P, "return screenMedia.has('c1:s1')&&prjMiss().length===0"));
  await exit(); fs.renameSync(m, m + '.away'); await open(); await page(P, "stagewallMenu('library');return 1"); await wait(500); ok('the Media Library names it', /main logo\.png/.test(await page(P, "return document.querySelector('#lib-dlg .note')?.innerText||''"))); H.shot('missing');
  await page(P, "document.querySelector('#lib-dlg [data-gone]').click();return 1"); ok('Remove takes it out of the show', await until(() => at('One') === 'c1:s2=video/main logo 2.png', 8000), at('One'));
  console.log('A replaced video that only Undo still has:');
  await inside(P, "document.querySelectorAll('dialog[open]').forEach(d=>d.close());demoOpen();return 1"); await until(() => inside(P, "return PRJ&&PRJ.name==='StageWall Demo'&&[...screenMedia.values()].some(m=>m.el._hap&&m.el._hap.shown>=0)"), 20000);
  await inside(P, "const [k,m]=[...screenMedia].find(([k,m])=>m.el._hap&&k.startsWith(state.active+':')&&!k.includes('#'));window.old=m.el;const s=state.screens.find(s=>k===state.active+':'+s.id);loadScreenMedia(s,new File(['x'],'x.png',{type:'image/png'}));return 1");
  ok('gives its memory back', await inside(P, 'return !HAP.players.has(old._hap)&&!old._hap.cache.size&&!old._hap.cv.width')); await inside(P, 'undo();return 1');
  ok('and shows its picture again after Undo', await until(() => inside(P, 'const p=old._hap;return HAP.players.has(p)&&p.shown>=0&&p.c.width===p.w&&p.g.getImageData(p.w>>1,p.h>>1,1,1).data[3]===255'), 8000));
  H.quit(); done('media');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
