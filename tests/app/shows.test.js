// Shows made by every StageWall version so far (tests/shows/<version>, each saved by that version itself: make-show.js) open in this
// one: nothing is missing, every setting is still there after saving again, and the show as the old version left it is kept.
// Every release needs its own show here, so the next version is tested against it. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { ROOT, ok, done } = require('../lib'), H = require('./harness'), { page: outside, inside: page, until, wait } = H;
const SHOWS = path.join(__dirname, '..', 'shows'), NOW = require(path.join(ROOT, 'chromium', 'package.json')).version, P = 9411;
const byVer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const list = fs.readdirSync(SHOWS).sort(byVer);
// everything in a that b lost or changed. Not compared: stamps, and where the media are (they are compared by name)
function lost(a, b, at = '', out = []) {
  if (Array.isArray(a)) { if (!Array.isArray(b) || b.length !== a.length) out.push(at + ': ' + a.length + ' → ' + (b && b.length)); else a.forEach((x, i) => lost(x, b[i], at + '[' + i + ']', out)); }
  else if (a && typeof a === 'object') { for (const k of Object.keys(a)) if (at || !['app', 'saved', 'format', 'madeWith', 'packed', 'project', 'sel'].includes(k)) lost(a[k], (b || {})[k], at + '.' + k, out); }
  else if (a !== b && !(typeof a === 'number' && Math.abs(a - b) < 1e-6) && !((a == null || a === '') && (b == null || b === ''))) out.push(`${at}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
  return out;
}
const uses = (m) => { const f = (m.files || []).map((x) => x.name.replace(/ \d+(?=\.\w+$)/, '')), o = {}; for (const k of ['show', 'screens', 'audio']) for (const [w, i] of Object.entries(m[k] || {})) o[k + ' ' + w] = f[i]; return o; };
(async () => {
  ok(`there is a show made by this version (${NOW}): node tests/app/make-show.js`, list.includes(NOW), list);
  await H.screen(); const a = H.launch(H.assemble('prod'), P); ok('Production starts', await H.ready(P));
  await outside(P, "localStorage.setItem('stagewall-welcomed','1');setTimeout(()=>document.getElementById('welcome')?.remove(),1500);return 1");
  const errs = () => { try { return (fs.readFileSync(path.join(a.user, 'logs', 'stagewall.log'), 'utf8').match(/\[page (error|crashed)\].*/g) || []); } catch (e) { return []; } };
  for (const v of list) {
    const e0 = errs().length, src = path.join(SHOWS, v), zip = path.join(src, 'Test Show.zip'), isZip = fs.existsSync(zip); let was, file;
    if (isZip) { // a show packed with its media, as version 1.0 and StageWall Previz save it
      const r = await page(P, `const f=new File([Uint8Array.from(atob('${fs.readFileSync(zip).toString('base64')}'),c=>c.charCodeAt(0))],'Test Show ${v}.zip',{type:'application/zip'}),j=await (await readZip(f)).get('show.json').text();await prjOpenFile(f);return {j,file:PRJ&&PRJ.file}`); was = JSON.parse(r.j); file = r.file;
    } else { const d = path.join(a.docs, 'Show ' + v); fs.cpSync(src, d, { recursive: true }); file = path.join(d, 'Test Show.json'); was = JSON.parse(fs.readFileSync(file, 'utf8')); await page(P, `await prjLeave();const r=await PRJAPI.read(${JSON.stringify(file)});if(!r||r.error)throw new Error('not read');await prjOpenRead(r);return 1`); }
    const n = was.packed || was.project, ready = await until(() => page(P, `const L=[...screenMedia.values()];return PRJ&&PRJ.file===${JSON.stringify(file)}&&L.length===${Object.keys(n.screens).length}&&L.every(m=>m.el.videoWidth||m.el.naturalWidth||m.el.width)`), 15000);
    ok(`${v}: opens, with every picture and video ready`, ready && await page(P, 'return PRJ_MISS.length') === 0, await page(P, 'return [PRJ&&PRJ.file,screenMedia.size,PRJ_MISS]'));
    await page(P, 'const f=renderer.render;let n=0;renderer.render=function(...a){n++;return f.apply(this,a)};for(let i=0;n<3&&i<200;i++){dirty=true;await new Promise(r=>setTimeout(r,50))}renderer.render=f;return 1'); // (its screens can stand elsewhere than those of the show before: that is laid out with the next picture)
    await page(P, 'commit();await prjSave(false);await PRJBUSY;return 1'); const now = JSON.parse(fs.readFileSync(file, 'utf8')), L = lost(was, now).filter((x) => !/\.snap\.(led|people):/.test(x)); // (the LED look and the people are the same in every scenario since 1.5.1)
    ok(`${v}: saved again, every setting is as it was`, !L.length, L.slice(0, 12));
    const U = lost(uses(n), uses(now.project), 'media'); ok(`${v}: the same media in the same places`, !U.length && Object.keys(uses(n)).length > 2, U);
    ok(`${v}: says it was saved by ${NOW}`, now.madeWith === NOW && now.format >= 1);
    if (!isZip && v !== NOW) { const h = path.join(path.dirname(file), 'history'), k = fs.existsSync(h) ? fs.readdirSync(h).filter((x) => /\(saved by StageWall/.test(x)) : []; ok(`${v}: the show as that version left it is kept`, k.length === 1 && fs.readFileSync(path.join(h, k[0])).equals(fs.readFileSync(path.join(src, 'Test Show.json'))), k); }
    const go = await page(P, 'const ids=state.scenarios.map(c=>c.id);for(const id of [...ids].reverse()){goScn(id);await new Promise(r=>setTimeout(r,400));if(state.active!==id)return "didn\'t start "+id}return "ok"'); ok(`${v}: its scenarios start`, go === 'ok', go);
    ok(`${v}: no errors`, errs().length === e0, errs().slice(e0, e0 + 4)); await wait(200);
  }
  // a show from a later version, with things this one doesn't know
  const d = path.join(a.docs, 'From later'), file = path.join(d, 'Test Show.json'); fs.cpSync(path.join(SHOWS, NOW), d, { recursive: true });
  const j = JSON.parse(fs.readFileSync(file, 'utf8')); j.format = 99; j.madeWith = '9.0.0'; j.screens[0].hologram = { on: true }; fs.writeFileSync(file, JSON.stringify(j));
  await page(P, `await prjLeave();await prjOpenRead(await PRJAPI.read(${JSON.stringify(file)}));return 1`);
  ok('a show from a later version opens, and says so', /made with a newer StageWall[\s\S]*9\.0\.0/.test(await until(() => outside(P, "return [...document.querySelectorAll('dialog[open]')].map(d=>d.innerText).join('|')"), 4000) || ''));
  ok('and is kept as it was', fs.readdirSync(path.join(d, 'history')).some((x) => x.includes('(saved by StageWall 9.0.0)')));
  H.quit(); done('show file');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
