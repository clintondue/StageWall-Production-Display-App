// A display computer plays the sound of every video, also of screens it doesn't show; one file used as main sound and as extra track;
// the x that removes a video's sound from the timeline. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9471, DISP = 9472;
const clip = fs.readFileSync(path.join(__dirname, 'media', 'clip-hap.mov')).toString('base64');
(async () => {
  await H.screen(); H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'"));
  await until(() => inside(PROD, 'return netPlayersOnline().length===1&&!!NET.rev&&netPlayersOnline()[0].status.rev===NET.rev'), 40000);
  await until(() => inside(PROD, 'return [...screenMedia.values()].some(m=>m.el&&m.el._hap)'), 20000);
  // a new scenario: three screens, each with a video that has a sound of its own; the display shows screen 3 alone
  await inside(PROD, `window.F1=new File([Uint8Array.from(atob('${clip}'),c=>c.charCodeAt(0))],'clip.mov',{type:'video/quicktime'});
    // (the same video with a few bytes of padding is another file, so that the display hasn't got it yet)
    window.own=i=>new File([F1,new Uint8Array([0,0,0,9,102,114,101,101,i])],'clip'+i+'.mov',{type:'video/quicktime'});window.tone=(n,hz,sec)=>{const N=Math.round(8000*sec),b=new DataView(new ArrayBuffer(44+N*2)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');b.setUint32(4,36+N*2,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,8000,true);b.setUint32(28,16000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);w(36,'data');b.setUint32(40,N*2,true);for(let i=0;i<N;i++)b.setInt16(44+i*2,6000*Math.sin(i*hz*2*Math.PI/8000),true);return new File([b.buffer],n,{type:'audio/wav'})};
    document.getElementById('sc-add').click();document.activeElement.blur();await new Promise(r=>setTimeout(r,400));
    state.screens.length=0;for(let i=0;i<3;i++)state.screens.push(mk({name:'S'+(i+1),pw:4,ph:2,x:i*5-5,y:2,z:-3,src:'black'}));state.sel=state.screens[0].id;syncScreens();commit();
    const p=netPlayersOnline()[0],o=state.ao.screens[0];OUT.devs[o.id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();
    o.slices.splice(1);o.slices[0].on=false; // (nothing on the display yet, so that it doesn't fetch the other videos)
    state.screens.forEach((s,i)=>{loadScreenMedia(s,own(i));const m=screenMedia.get(state.active+':'+s.id);m.au=makeAudio(tone('v'+(i+1)+'.wav',300+i*200,4),true);m.au.video=m.el});commit();
    await new Promise(r=>setTimeout(r,1500)); // (the composition finds its size)
    const b=[...aoCompLayout().boxes].find(([k])=>String(k)===String(state.screens[2].id))[1];o.slices.splice(1);Object.assign(o.slices[0],{ix:b.x,iy:b.y,iw:b.w,ih:b.h,follow:false,on:true});
    window.C=state.active;commit();netState();netPublishShow();goScn(C);if(!playing)document.getElementById('b-play').click();return 1`);
  // on the display: the sounds that are heard, by name, and how far each is from the show's time
  const HEAR = `const v=[...audioMap].filter(([k])=>k.split('~')[0]===state.active).map(([,a])=>a).concat([...screenMedia].filter(([k,m])=>m.au&&k.startsWith(state.active+':')).map(([,m])=>m.au),[...(NET.vsnd||[])].filter(([k])=>k.startsWith(state.active+':')).map(([,a])=>a));return [...new Set(v.filter(a=>!a.el.paused&&a.vol>0).map(a=>a._f.name))].sort().join()`;
  const hear = () => inside(DISP, HEAR), is = (want, ms = 25000) => until(async () => await hear() === want, ms);
  ok('the display shows screen 3 alone', await until(() => inside(DISP, 'return NET.led&&NET.led.size===1'), 25000), await inside(DISP, 'return [...NET.led]'));
  ok('and plays the sound of all three videos', await is('v1.wav,v2.wav,v3.wav'), await hear());
  ok('it knows how long each video is', await until(() => inside(DISP, 'return Object.values(state.vlen||{}).filter(d=>d>0).length===3')), await inside(DISP, 'return state.vlen'));
  await wait(2500); let off = []; const late = () => inside(DISP, "return [...NET.vsnd.values()].map(a=>{const d=Object.values(state.vlen)[0],x=Math.abs(a.el.currentTime-T%d);return Math.min(x,d-x)})"); ok('in time with the show', await until(async () => { off = await late(); return off.length >= 2 && off.every((x) => x < .25); }, 5000), off);
  ok('and can tell Production so', await inside(DISP, "return netSounds().v.filter(k=>k.startsWith(state.active+':')).length") === 3);
  await inside(PROD, "document.querySelector('[data-vam=\"'+state.screens[0].id+'\"]').click();return 1"); ok('Mute on the timeline silences one', await is('v2.wav,v3.wav'), await hear());
  await inside(PROD, "document.querySelector('[data-vam=\"'+state.screens[0].id+'\"]').click();return 1"); ok('and Unmute brings it back', await is('v1.wav,v2.wav,v3.wav'), await hear());
  // an edit while the display is busy
  const rename = (n) => inside(PROD, `state.screens[1].name='${n}';commit();netState();return 1`), named = (n) => until(async () => await inside(DISP, 'return state.screens[1].name') === n, 10000);
  await inside(DISP, 'NET.fetching=true;return 1'); await rename('E1'); ok('an edit while the display downloads media shows at once', await named('E1')); await inside(DISP, 'NET.fetching=false;return 1');
  await inside(DISP, "const f=window.fetch;window.fetch=async(u,...a)=>{const r=await f(u,...a);if(!/manifest/.test(u))return r;const t=await r.text();window.fetch=f;window.held=true;NET.fetching=false;await new Promise(r=>setTimeout(r,2500));return new Response(t)};return 1"); // (a slow network, and a download that ends meanwhile)
  await inside(PROD, "const s=state.screens[1],k=state.active+':'+s.id,au=screenMedia.get(k).au;loadScreenMedia(s,own(9));const m=screenMedia.get(k);m.au=au;au.video=m.el;commit();netState();return 1");
  ok('(the display is fetching a new show)', await until(() => inside(DISP, 'return !!window.held'), 20000)); await rename('E2'); await wait(3000);
  ok('an edit while it fetches a show is not lost', await named('E2'), await inside(DISP, 'return [state.screens[1].name,NET.loadedRev,!!NET.pendingState]'));
  // a scenario and its copy share their files: a sound removed in the copy alone
  await inside(PROD, "dupScn(C);document.activeElement.blur();window.C2=state.active;goScn(C2);if(!playing)document.getElementById('b-play').click();return 1"); ok('a copied scenario plays its three sounds', await until(async () => await inside(DISP, 'return state.active') === await inside(PROD, 'return C2') && await hear() === 'v1.wav,v2.wav,v3.wav', 25000), await hear());
  await inside(PROD, "document.querySelector('[data-vax=\"'+state.screens[0].id+'\"]').click();return 1"); ok('a sound removed in the copy stops on the display', await is('v2.wav,v3.wav'), await hear());
  await inside(PROD, "window.confirm=()=>true;document.querySelector('#scn-del,#sc-del').click();goScn(C);if(!playing)document.getElementById('b-play').click();return 1"); ok('(back on the first)', await until(async () => await inside(DISP, 'return state.active') === await inside(PROD, 'return C') && await hear() === 'v1.wav,v2.wav,v3.wav', 25000), await hear()); await wait(2000); // (the fade between the two is over)
  // pan, set on Production, on the display: a video it shows and one it doesn't
  await inside(PROD, 'state.screens[0].apan=-1;state.screens[2].apan=.5;lyDirty();commit();netState();return 1'); const PANS = "const f=n=>audAll().values().find(a=>a._f&&a._f.name===n)||{},q=n=>(f(n).sides||[]).map(g=>+g.gain.value.toFixed(2)).join();return [q('v1.wav'),q('v3.wav')].join(' ')";
  ok('pan goes to the display', await until(async () => await inside(DISP, PANS) === '1,0 0.5,1', 15000), await inside(DISP, PANS));
  await inside(PROD, 'delete state.screens[0].apan;delete state.screens[2].apan;lyDirty();commit();netState();return 1'); ok('and back to the centre', await until(async () => await inside(DISP, PANS) === '1,1 1,1', 15000), await inside(DISP, PANS));
  // its volume, from the properties window
  const LOUD = (n) => `const a=[...audAll()].find(a=>a._f&&a._f.name==='${n}');return a&&+a.vol.toFixed(2)`, set = (i, v) => inside(PROD, `auShow('s'+state.screens[${i}].id);const e=document.getElementById('ap-n');e.value=${v};e.dispatchEvent(new Event('change'));netState();return +screenMedia.get(state.active+':'+state.screens[${i}].id).au.vol.toFixed(2)`);
  const here = [await set(0, 30), await set(2, 60)]; ok("a video's volume, in Production", here.join() === '0.3,0.6', here); ok('and on the display: of a video it shows, and of one it doesn\'t', await until(async () => await inside(DISP, LOUD('v1.wav')) === .3 && await inside(DISP, LOUD('v3.wav')) === .6, 15000), [await inside(DISP, LOUD('v1.wav')), await inside(DISP, LOUD('v3.wav'))]);
  ok('0 is silent, and is kept', await set(0, 0) === 0 && await inside(PROD, 'return state.screens[0].avol===0') && await until(async () => await hear() === 'v2.wav,v3.wav', 15000), await hear());
  await inside(PROD, 'document.getElementById("sc-add").click();document.activeElement.blur();await new Promise(r=>setTimeout(r,400));window.nv="avol" in state.screens[2];LV&&lvJoin();goScn(C);await new Promise(r=>setTimeout(r,400));return 1'); const nv = await inside(PROD, 'return [nv,state.active===C,state.screens[2].avol]'); ok('a new scenario begins without it', nv.join() === 'false,true,0.6', nv);
  await set(0, 100); await set(2, 100); await inside(PROD, 'inspAudio=false;renderProps();return 1'); await wait(500);
  console.log('One computer for a sound:');
  const out = (P, n) => inside(P, `const a=[...audAll()].find(a=>a._f&&a._f.name==='${n}')||[...audAll()].find(a=>a.name==='${n}');return a?+(a.gain?a.gain.gain.value:a.el.volume).toFixed(2):null`), pick = (i, v) => inside(PROD, `auShow('s'+state.screens[${i}].id);const e=document.getElementById('ap-c');e.value='${v}';e.dispatchEvent(new Event('change'));netState();return [document.getElementById('ap-c').value,state.screens[${i}].ach??null,document.getElementById('props').textContent]`);
  const id = await inside(PROD, 'return netAdopted()[0]'), both = async (n, w) => { const f = async () => [await out(PROD, n), await out(DISP, n)]; await until(async () => (await f()).join() === w, 15000); return f(); };
  const L = await inside(PROD, "auShow('s'+state.screens[0].id);return [...document.querySelectorAll('#ap-c optgroup')].map(g=>g.label+'='+g.children[0].textContent)"); ok('the list names Production and the display, each with its sound output', L.length === 3 && /^StageWall Production · default output=Production · 1–2$/.test(L[0]) && /^Display 1 · .+ · default output=Display 1 · 1–2$/.test(L[1]) && L[2] === 'Every computer=Every computer · 3–4', L);
  for (const [i, n] of [[0, 'v1.wav'], [2, 'v3.wav']]) {
    let q = await pick(i, '@prod'), b = await both(n, '1,0'); ok(`${n}: only Production`, q[0] === '@prod' && q[1] === '@prod' && /Plays only on StageWall Production/.test(q[2]) && b.join() === '1,0', [q, b]);
    q = await pick(i, '1@' + id); b = await both(n, '0,1'); ok(`${n}: only the display`, q[1] === '1@' + id && b.join() === '0,1', [q[1], b]); ok('  there on the channel chosen', await inside(DISP, `return [...audAll()].find(a=>a._f&&a._f.name==='${n}').ch`) === '1');
    q = await pick(i, ''); b = await both(n, '1,1'); ok(`${n}: every computer again`, q[1] === null && b.join() === '1,1', [q[1], b]); }
  // a spare takes the place of a computer that is gone; and one that was removed
  await inside(PROD, "state.screens[0].ach='@gone';lyDirty();commit();netState();return 1"); let b = await both('v1.wav', '0,0'); ok('for a computer that isn\'t there: silent here', b.join() === '0,0', b); ok('and it says so', /was removed/.test(await inside(PROD, "auShow('s'+state.screens[0].id);return document.getElementById('props').textContent")));
  await inside(PROD, `FO.cur={x:{player:'gone',display:'1',to:'${id}'}};netSendAudio('${id}');return 1`); b = await both('v1.wav', '0,1'); ok('the spare that took its place plays it', b.join() === '0,1', b);
  await inside(PROD, 'FO.cur={};return 1'); b = await both('v1.wav', '0,0'); ok('and stops when the place is given back', b.join() === '0,0', b);
  await inside(PROD, 'delete state.screens[0].ach;lyDirty();commit();netState();inspAudio=false;renderProps();return 1'); await both('v1.wav', '1,1');
  ok('a volume counts once, also after pan', await inside(PROD, "const a=makeAudio(tone('w.wav',300,2),true);setVol(a,.5);audCh(a,'',.5);const x=a.gain.gain.value*a.el.volume;setVol(a,.5);return [x,a.gain.gain.value*a.el.volume].every(v=>Math.abs(v-.5)<.01)"));
  console.log('Removing a sound:');
  await inside(PROD, "renderTracks();return 1"); const rows = () => inside(PROD, "return document.querySelectorAll('#tl-tracks [data-vax]').length"), n = await rows(); ok('every video has an x', n === 3, n);
  const h0 = await inside(PROD, 'return hist.length'); await inside(PROD, "document.querySelector('[data-vax=\"'+state.screens[1].id+'\"]').click();return 1"); ok('x takes the row away', await rows() === 2);
  ok('as one Undo step', await inside(PROD, 'return hist.length') === h0 + 1); ok('and the display stops playing it', await is('v1.wav,v3.wav'), await hear());
  await inside(PROD, 'undo();return 1'); ok('Undo brings it back', await is('v1.wav,v2.wav,v3.wav') && await rows() === 3, await hear());
  await inside(PROD, 'redo();return 1'); ok('Redo removes it again', await is('v1.wav,v3.wav') && await rows() === 2, await hear());
  await inside(PROD, 'await prjSave(true);window.S2=state.screens[1].id;window.asked=[];const a=audioFromVideo;audioFromVideo=(f,e)=>{asked.push([...screenMedia].find(([,m])=>m===e)[0]);return a(f,e)};await prjOpenRead(await PRJAPI.read(PRJ.file));return 1');
  await wait(1500); const back = await inside(PROD, "return [asked.includes(C+':'+S2),!!screenMedia.get(C+':'+S2)?.au,!!screenMedia.get(C+':'+state.screens[0].id)?.au]"); ok('it stays removed when the project is opened again', !back[0] && !back[1] && back[2], back);
  await inside(PROD, 'const s=byId(S2);loadScreenMedia(s,F1);return 1'); ok('loading a video again allows its sound', await inside(PROD, 'return !byId(S2).vcut'));
  console.log('One file as main sound here and as extra track there:');
  await inside(PROD, `const f=tone('song.wav',900,20),g=tone('other.wav',1100,20);audioMap.set(C,makeAudio(f));commit();document.getElementById('sc-add').click();document.activeElement.blur();await new Promise(r=>setTimeout(r,400));
    for(const s of state.screens){s.src='black';s.layers=[]}audioMap.set(state.active,makeAudio(g));xaAdd(f);window.C2=state.active;commit();netPublishShow();goScn(C2);return 1`);
  ok('both tracks of the second scenario play', await is('other.wav,song.wav'), await hear()); await inside(PROD, 'goScn(C);return 1');
  ok('and the song goes on as main sound of the first', await until(async () => (await hear()).includes('song.wav'), 25000), await hear()); await wait(2500); ok('and keeps playing', (await hear()).includes('song.wav'), await hear());
  console.log('Audio deleted on the timeline, while its file is used elsewhere in the show:');
  // every player that sounds, also one that no track has any more
  const raw = () => inside(DISP, "return [...new Set([...(NET.aus||new Map()).values()].flatMap(x=>x._pool||[x]))].filter(a=>!a.el.paused&&(a.gain?a.gain.gain.value:a.el.volume)>0).map(a=>a._f.name).sort().join()"), quiet = (name, ms = 12000) => until(async () => !(await raw()).split(',').includes(name), ms);
  const has = (name) => until(async () => (await raw()).split(',').includes(name), 25000), x = (js) => inside(PROD, js + ';return 1');
  ok('the song plays', await has('song.wav'), await raw()); await x("document.getElementById('au-x').click()"); ok('the main sound, also an extra track of another scenario: silent on the display', await quiet('song.wav'), await raw());
  await x("audioMap.set(C,makeAudio(tone('one.wav',700,20)));commit()"); ok('another one plays', await has('one.wav'), await raw()); await x("document.getElementById('au-x').click()"); ok('the only use of a file: silent', await quiet('one.wav'), await raw());
  await x("audioMap.set(C,makeAudio(tone('again.wav',500,20)));commit();dupScn(C)"); await wait(1000); await x('cueScn(C)'); ok('a scenario with its copy plays', await has('again.wav'), await raw()); await x("document.getElementById('au-x').click()"); ok('deleted in one of them: silent', await quiet('again.wav'), await raw());
  await x("window.X1=xaAdd(tone('extra.wav',600,20)).id"); ok('an extra track plays', await has('extra.wav'), await raw()); await x("document.querySelector('[data-xx=\"'+X1+'\"]').click()"); ok('deleted: silent', await quiet('extra.wav'), await raw());
  await x("{const f=tone('both.wav',800,20);audioMap.set(C,makeAudio(f));window.X2=xaAdd(f).id}"); ok('one file as main sound and extra track plays', await has('both.wav'), await raw()); await wait(1500);
  await x("document.querySelector('[data-xx=\"'+X2+'\"]').click()"); await wait(4000); ok('the extra track deleted: once only', (await raw()).split(',').filter((n) => n === 'both.wav').length === 1, await raw());
  await x('undo()'); await wait(4000); await x("document.getElementById('au-x').click()"); await wait(4000); ok('the main sound deleted: the extra track alone', (await raw()).split(',').filter((n) => n === 'both.wav').length === 1, await raw());
  console.log('Audio added:');
  await x("for(const t of [...state.xa||[]])xaDel(t.id);audioMap.set(C,makeAudio(tone('here.wav',650,20)));state.ach='@prod';commit()"); await wait(2500); ok('a sound for Production only is silent on the display', await quiet('here.wav', 1), await raw());
  await x("document.getElementById('au-x').click();loadAudio(tone('next.wav',750,20))"); ok('the one added after it plays there', await has('next.wav'), await raw());
  await x('undo();undo()'); ok('Undo brings the first back as it was', await inside(PROD, "return state.ach==='@prod'&&curAudio().name==='here.wav'"));
  // a video that converts for a long time: the sound doesn't wait for it
  const mp2 = fs.readFileSync(path.join(__dirname, 'media', 'formats', 'short.mp2')).toString('base64'), mp4 = fs.readFileSync(path.join(__dirname, 'media', 'formats', 'halves.mp4')).toString('base64');
  await x(`const F=(b,n,t)=>new File([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],n,{type:t}),run=mcConvert;window.vids=0;window.gos=[];mcConvert=async(f,st,id)=>{if(st.kind==='video'){await new Promise(r=>gos.push(r));vids++}return run(f,st,id)};
    loadScreenMedia(state.screens[0],F('${mp4}','long1.mp4','video/mp4'));loadScreenMedia(state.screens[1],F('${mp4}','long2.mp4','video/mp4'));await new Promise(r=>setTimeout(r,1500));state.ach='';loadAudio(F('${mp2}','quick.mp2','audio/mpeg'))`);
  ok('a sound is converted next to two videos, and plays', await has('quick.wav') && await inside(PROD, "return vids===0&&MC.run.f.name==='long1.mp4'&&MC.side.f.name==='long2.mp4'&&!MC.third&&!MC.q.length"), await inside(PROD, "return [vids,MC.run&&MC.run.f.name,MC.side&&MC.side.f.name,MC.third&&MC.third.f.name,MC.q.map(f=>f.name),ME.on]"));
  await x('gos.forEach(g=>g())'); ok('then both videos', await until(() => inside(PROD, 'return vids===2&&!MC.run&&!MC.q.length&&MC.done===0'), 40000));
  H.quit(); done('videosound');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
