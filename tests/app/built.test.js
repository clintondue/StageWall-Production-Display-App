// The built StageWall Production, run for real: a PowerPoint file plays with its own player, a video is converted to HAP,
// and the NDI receiver starts. The cloud build runs this on a Mac, where the player can't be tried any other way.
//   node tests/app/built.test.js "build/StageWall Production.app"        (Mac)
//   node tests/app/built.test.js "C:\...\StageWall Production.exe"        (Windows; STAGEWALL_PLAYER = the player's folder)
//   node tests/app/built.test.js <electron> <app folder>                 (Linux; STAGEWALL_PLAYER = the player's folder)
// It works on a copy, with its own settings and its own Documents folder. Pictures go to $SHOTS if set.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process');
const lib = require('../lib'), { done, wait } = lib;
const CI = !!process.env.GITHUB_ACTIONS, ok = (name, good, detail) => { lib.ok(name, good, detail); if (CI) console.log(`::${good ? 'notice' : 'error'} title=${os.platform()} ${os.release()}::${good ? 'ok' : 'FAILED'}: ${name}${!good && detail !== undefined ? ' ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600).replace(/\n/g, ' | ') : ''}`); return good; };
const [, , a, b] = process.argv; if (!a) { console.log('Which app?'); process.exit(2); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-built-')), MAC = /\.app\/?$/.test(a), PORT = 9321;
let exe, dir, args = [];
if (MAC) { const app = path.join(TMP, 'StageWall Production.app'); execFileSync('ditto', [a, app]); exe = path.join(app, 'Contents', 'MacOS', fs.readdirSync(path.join(app, 'Contents', 'MacOS'))[0]); dir = path.join(app, 'Contents', 'Resources', 'app'); }
else if (/\.exe$/i.test(a)) { const to = path.join(TMP, 'StageWall Production'); fs.cpSync(path.dirname(a), to, { recursive: true }); exe = path.join(to, path.basename(a)); dir = path.join(to, 'resources', 'app'); }
else { exe = a; dir = path.join(TMP, 'app'); fs.cpSync(b, dir, { recursive: true }); args = [dir, '--no-sandbox']; }
// a way in for the test, in the copy only
const page = path.join(dir, 'web', 'index.html'), src = fs.readFileSync(page, 'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''), at = src.indexOf('<script>\n{\n') + '<script>\n{\n'.length;
// GitHub's Intel Macs are virtual machines without 3D graphics (WebGL). The page gets a stand-in there that draws nothing,
// so that everything but the drawing can still be tried; the notes say so. NO_GL=1 tries that on any computer
const STANDIN = `(()=>{const real=HTMLCanvasElement.prototype.getContext,off=typeof OffscreenCanvas!=='undefined'&&OffscreenCanvas.prototype.getContext,no=${!!process.env.NO_GL}||!real.call(document.createElement('canvas'),'webgl2');window.__nogl=no;if(!no)return;
const P={getParameter:(k)=>({7938:'WebGL 2.0',35724:'WebGL GLSL ES 3.00',7936:'none',7937:'none (test)',3088:new Int32Array([0,0,16,16]),2978:new Int32Array([0,0,16,16])})[k]||4096,getShaderPrecisionFormat:()=>({precision:23,rangeMin:127,rangeMax:127}),getContextAttributes:()=>({alpha:true}),getSupportedExtensions:()=>[],getProgramInfoLog:()=>'',getShaderInfoLog:()=>'',getShaderParameter:()=>true,getProgramParameter:(p,k)=>k===35718||k===35721||k===35382?0:true,isContextLost:()=>false,getError:()=>0,checkFramebufferStatus:()=>36053,getUniformBlockIndex:()=>0,getAttribLocation:()=>-1,getUniformLocation:()=>null,clientWaitSync:()=>37146,getSyncParameter:()=>37145};
const fake=(cv)=>new Proxy(Object.create(WebGL2RenderingContext.prototype,Object.fromEntries(Object.entries({canvas:cv,drawingBufferWidth:cv.width,drawingBufferHeight:cv.height}).map(([k,value])=>[k,{value,writable:true}]))),{get:(t,k)=>Object.prototype.hasOwnProperty.call(t,k)?t[k]:k in P?P[k]:typeof k==='string'&&/^[A-Z0-9_]+$/.test(k)?(WebGL2RenderingContext[k]):k==='getExtension'?(()=>({})):typeof k==='string'&&/^(create|fence)/.test(k)?(()=>({})):()=>{} ,set:()=>true});
const wrap=(f)=>function(k,...a){if(/webgl/.test(k))return this.__f||(this.__f=fake(this));return f.call(this,k,...a)};HTMLCanvasElement.prototype.getContext=wrap(real);if(off)OffscreenCanvas.prototype.getContext=wrap(off)})();`;
const head = src.indexOf('<script');
fs.writeFileSync(page, src.slice(0, head) + '<script>' + STANDIN + '</script>\n' + src.slice(head, at) + 'window.__e=s=>eval(s);\n' + src.slice(at));
const home = path.join(TMP, 'home'); fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
const log = fs.openSync(path.join(TMP, 'log.txt'), 'w');
const app = spawn(exe, [...args, '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(TMP, 'data'), '--use-mock-keychain', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], { env: Object.assign({}, process.env, { HOME: home, STAGEWALL_NO_UPDATE: '1', STAGEWALL_NO_UPDATE_CHECK: '1' }), stdio: ['ignore', log, log] });
const quit = () => { try { app.kill('SIGKILL'); } catch (e) {} }; process.on('exit', quit);
const over = setTimeout(() => { ok('finished in time', false); show(); process.exit(1); }, 600000);
const show = () => { try { console.log(fs.readFileSync(path.join(TMP, 'log.txt'), 'utf8').split('\n').slice(-25).join('\n')); } catch (e) {} };

let ws, n = 0; const wait4 = new Map(), errs = [];
const cdp = (method, params) => new Promise((res) => { const id = ++n; wait4.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const E = async (js) => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>window.__e(${JSON.stringify('(async()=>{' + js + '})()')}))()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description); return r.result.result.value; };
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v; } catch (e) {} await wait(300); } return null; };
const shot = async (name) => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); if (process.env.SHOTS && r.result) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64')); } };
const load = async (file) => { const d = await cdp('DOM.getDocument'), q = await cdp('DOM.querySelector', { nodeId: d.result.root.nodeId, selector: '#p-file' }); await cdp('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [path.join(__dirname, 'media', file)] }); };
// the slide's picture, small: brightness of 16 × 9 places, to see that it isn't empty and that it changes
const pic = () => E(`const [k,r]=[...DK.on][0]||[];if(!r)return null;const v=r.cv||r.video;if(!v||!v.width)return null;const c=document.createElement('canvas');c.width=16;c.height=9;const x=c.getContext('2d');x.drawImage(v,0,0,16,9);const d=x.getImageData(0,0,16,9).data,R=[];for(let i=0;i<d.length;i+=4)R.push(d[i]+d[i+1]+d[i+2]);return R.join()`);

(async () => {
  const t = await until(async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page' && /index\.html/.test(x.url)), 60000);
  if (!ok('the app starts', t)) { show(); done('built app'); }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const f = wait4.get(m.id); wait4.delete(m.id); if (f) f(m); } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text); };
  await cdp('Runtime.enable'); await cdp('Page.enable'); await until(() => E('return !!state&&DK.ready'), 30000); await wait(1500);
  // the first start offers the demo show: look around instead
  if (await until(() => E('return !!document.getElementById("welcome")'), 8000)) await E('document.querySelector("#welcome [data-w=x]").click()');
  const nogl = await E('return !!window.__nogl'); ok(nogl ? 'the page opens (no 3D graphics on this machine: a stand-in is used)' : 'the 3D view draws', await until(() => E('return !!window.stagewall&&!!PRJAPI&&!!renderer'), 5000), await cdp('Runtime.evaluate', { expression: "(document.getElementById('loading')||{}).textContent", returnByValue: true }).then((r) => r.result.result.value));
  await E(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());const r=await PRJAPI.create('Test');newProject();PRJ={dir:r.dir,file:r.file,name:r.name};state.screens.push(mk({name:'LED',pw:16,ph:9,x:0,y:3,z:-3,pitch:5,src:'black'}));state.sel=state.screens[0].id;syncScreens();renderAll();commit();await prjSave(false)`);
  ok('StageWall\'s presentation player is there', (await E('return !!DK.can.play')) === true, await E('return JSON.stringify(DK.can)'));

  await load('slides.pptx');
  const on = await until(() => E('return [...DK.on.values()].some(r=>r.ok)'), 90000); ok('a PowerPoint file opens', on, await E('return JSON.stringify([...DK.on.values()].map(r=>[r.mode,r.ok,r.err]))'));
  const full = (p) => p && new Set(p.split(',')).size > 1, p1 = await until(async () => { const p = await pic(); return full(p) && p; }, 20000); ok('its first slide has a picture', p1, await pic()); await shot('slide-1');
  const key = async (k, c) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: c, nativeVirtualKeyCode: c }); };
  await E('document.activeElement&&document.activeElement.blur()');
  const step = () => E('const r=[...DK.on.values()][0];return r?r.slide+"/"+r.step:""'), s1 = await step();
  let last = p1, changed = 0, steps = new Set([s1]); for (let i = 0; i < 4; i++) { await key('ArrowRight', 39); await wait(2500); const p = await pic(); if (p && p !== last) changed++; last = p; steps.add(await step()); }
  ok('the right arrow goes on, click by click', steps.size >= 4, [...steps].join(' ')); ok('and the picture changes with it', changed >= 2, changed); await shot('slide-later');
  await key('ArrowLeft', 37); await wait(1500); ok('the left arrow goes back', (await step()) !== [...steps].pop(), await step());

  // the demo show: finished HAP video from the installed app, played from its project folder. When that isn't smooth here, the notes say what is slow
  { const why = () => E(`const L=[...HAP.players],t0=performance.now();let gl='';try{const g=document.createElement('canvas').getContext('webgl2');gl=g?(g.getExtension('WEBGL_compressed_texture_s3tc')?'s3tc':'no s3tc')+' '+g.getParameter(g.VERSION):'none'}catch(e){gl=String(e)}await new Promise(r=>requestAnimationFrame(r));return JSON.stringify({failed:HAP.failed,G:HAP.G.length,players:L.map(p=>[p.name,p.ready,p.err||'',p.total]),gl,frame:Math.round(performance.now()-t0),project:PRJ&&PRJ.name})`).catch(String);
    await E('demoOpen();return 1'); const t = Date.now(), on = await until(() => E("return PRJ&&PRJ.name==='StageWall Demo'&&liveVids().length>=2&&liveVids().every(v=>v._hap&&v.readyState>=2)"), 120000); ok('the demo show plays its HAP video' + (on ? ` (after ${((Date.now() - t) / 1000).toFixed(0)} s)` : ''), on, await why()); await shot('demo'); console.log('  hap: ' + await why()); }
  await E('await prjLeave();newProject();state.screens.push(mk({name:"A"}));syncScreens();renderAll();commit()');
  await E(`state.screens.push(mk({name:'Video',pw:16,ph:9,x:6,y:3,z:-3,pitch:5,src:'black'}));state.sel=state.screens[state.screens.length-1].id;syncScreens();renderAll();commit()`);
  await load('clip.mp4');
  ok(nogl ? 'an MP4 is converted to HAP and opens' : 'an MP4 is converted to HAP and plays', await until(() => E('return liveVids().some(v=>v._hap&&v.readyState>=2)'), 240000), await E('return JSON.stringify([...screenMedia.values()].map(m=>{const x=mcOf(m.el._file)||{};return [m.name,x.s,x.err,x.p]}))'));
  ok('its sound became a WAV', await until(() => E('return collectMedia().files.some(f=>/\\.wav$/i.test(f.name))'), 20000), await E('return collectMedia().files.map(f=>f.name).join()'));
  // what only Windows can read: Windows Media sound, Windows Media Video 7 and 8 (native/swmedia.c)
  if (/\.exe$/i.test(a)) for (const [f, k] of [['old1.wmv', 'video'], ['old2.wmv', 'video'], ['old1.wmv', 'audio'], ['old2.wmv', 'audio'], ['wmv9.wmv', 'audio']]) { const r = await E(`return await window.stagewall.convert.run({id:'w${f[3]}${k}',src:${JSON.stringify(path.join(__dirname, 'media', 'conv', f))},name:'${f}',kind:'${k}'})`); let why = ''; try { why = fs.readFileSync(path.join(TMP, 'log.txt'), 'utf8').split('\n').filter((l) => l.includes(f)).pop(); } catch (e) {} ok(`${f}, ${k}: Windows' own decoder reads it`, r && r.ok && /\(Windows and own code\)/.test(why), [r, why]); }
  const nd = await E('return JSON.stringify(await window.stagewall.ndi.sources())'); ok('the NDI receiver runs (' + nd + ')', !/helper/.test(nd), nd);
  await shot('video'); ok('no errors in the page', !errs.length, errs.slice(0, 3));
  quit(); await wait(2500);
  // how fast this computer converts 4K, now with its real graphics card: on the card, and with ffmpeg as while a show plays. Told, not judged: it depends on the machine
  const app2 = spawn(exe, [...args, '--remote-debugging-port=' + (PORT + 1), '--user-data-dir=' + path.join(TMP, 'data2'), '--use-mock-keychain'], { env: Object.assign({}, process.env, { HOME: home, STAGEWALL_NO_UPDATE: '1', STAGEWALL_NO_UPDATE_CHECK: '1' }), stdio: ['ignore', log, log] }); process.on('exit', () => { try { app2.kill('SIGKILL'); } catch (e) {} });
  try { const q = await until(async () => (await (await fetch(`http://127.0.0.1:${PORT + 1}/json`)).json()).find((x) => x.type === 'page' && /index\.html/.test(x.url)), 60000); ws = new WebSocket(q.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); ws.onmessage = (e) => { const m = JSON.parse(e.data), f = wait4.get(m.id); wait4.delete(m.id); if (f) f(m); }; await until(() => E('return !!state'), 30000);
    const one = async (id, easy) => { await E(`window.stagewall.convert.easy(${easy});return 1`); await wait(400); const t = Date.now(), r = await Promise.race([E(`return await window.stagewall.convert.run({id:'${id}',src:${JSON.stringify(path.join(__dirname, 'media', '4k.mp4'))},name:'${id}.mp4',kind:'video'})`), wait(100000).then(() => ({ error: 'too slow' }))]); return r.ok ? `${r.how || (r.card ? 'graphics card' : 'ffmpeg')} ${(60000 / (Date.now() - t)).toFixed(0)} pictures a second` : r.error; };
    const say = `4K to HAP: ${await one('a1', false)}, again ${await one('a2', false)}; as while a show plays: ${await one('b1', true)}`; console.log('  ' + say); if (CI) console.log('::notice::' + say); const L = fs.readFileSync(path.join(TMP, 'log.txt'), 'utf8').split('\n').filter((l) => /converted on the graphics/.test(l)); for (const l of L.slice(-2)) { console.log('  ' + l); if (CI) console.log('::notice::' + l); } } catch (e) { console.log('  speed not measured: ' + e.message); }
  await E('window.stagewall.convert.easy(false);return 1').catch(() => {});
  // HEVC with transparency: only a real computer has a decoder for it. Compared with ffmpeg's own reading of the file, in the first picture and a later one
  { const BIN = path.join(dir, 'bin', MAC || !/\.exe$/i.test(a) ? 'ffmpeg' : 'ffmpeg.exe'), rgba = (f, n, pre) => { const o = path.join(TMP, 'x%03d.png'); execFileSync(BIN, ['-y', '-v', 'error', '-i', f, '-vf', (pre ? 'format=gbrap,setparams=alpha_mode=premultiplied,unpremultiply=inplace=1,' : '') + 'format=rgba', '-c:v', 'png', '-f', 'image2', o]); return lib.png(fs.readFileSync(o.replace('%03d', String(n + 1).padStart(3, '0')))); };
    for (const [f, n, pre] of [['hevcalpha.mp4', 1, true], ['hevcalpha2.mov', 30, false]]) try { const s = path.join(__dirname, 'media', 'alpha', f), r = JSON.parse(await E(`return JSON.stringify(await window.stagewall.convert.run({id:'h${n}',src:${JSON.stringify(s)},name:${JSON.stringify(f)},kind:'video'}))`)); if (!r.ok) { ok(f + ', HEVC with transparency', false, r); continue; }
      const x = rgba(r.path, n), y = rgba(s, n, pre); let far = 0, col = 0, clear = 0; for (let i = 0; i < x.length; i += 4) { far = Math.max(far, Math.abs(x[i + 3] - y[i + 3])); if (y[i + 3] < 128) clear++; if (y[i + 3] > 250) col += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); } const mean = col / (x.length / 4 - clear) / 3; ok(`${f}, HEVC with transparency, by ${r.how || 'ffmpeg'} (${far} and ${mean.toFixed(1)} away)`, x.length === y.length && clear > 0 && far < 40 && mean < 12, [far, mean, clear]);
    } catch (e) { ok(f + ', HEVC with transparency', false, String(e.message || e)); }
    try { const L = fs.readdirSync(TMP, { recursive: true }).find((q) => /ffmpeg-needed/.test(q)); if (L) { const t = fs.readFileSync(path.join(TMP, L), 'utf8').trim(); console.log('  ffmpeg was needed: ' + t); if (CI) console.log('::notice::ffmpeg was needed: ' + t.replace(/\n/g, ' | ')); } } catch (e) {} }
  clearTimeout(over); done('built app');
})().catch((e) => { ok('the test ran to its end', false, String(e && e.stack || e)); show(); process.exit(1); });
