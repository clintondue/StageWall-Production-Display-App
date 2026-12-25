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
  await inside(P, 'undo();commit();save();netState();return 1'); ok('Undo brings the screen back with its media', await until(() => at('One') === full, 8000), at('One'));
  await inside(P, "document.getElementById('sc-add').click();await new Promise(r=>setTimeout(r,300));cueScn('c1');await new Promise(r=>setTimeout(r,300));const b=document.getElementById('sc-del');b.click();b.click();return 1");
  ok('a scenario is deleted', await until(() => show('One').scenarios.length === 1 && at('One') === '', 8000), at('One'));
  await inside(P, "document.getElementById('sc-add').click();return 1"); ok('a new one doesn\'t get its id', await inside(P, "return !state.scenarios.some(c=>c.id==='c1')"));
  await inside(P, 'for(let i=0;i<9&&!state.scenarios.some(c=>c.id==="c1");i++){undo();await new Promise(r=>setTimeout(r,100))}netState();return 1'); ok('Undo brings the scenario back with its media', await until(() => at('One') === full, 8000), at('One'));
  await inside(P, "state.scenarios[0].name='FROM ONE';renderScn();commit();return 1"); await wait(2500); await create('Two'); await until(() => fs.existsSync(file('Two'))); await wait(2000);
  await inside(P, 'undo();commit();state.fade=2;commit();return 1'); await wait(2500); ok('in another project, Undo doesn\'t go back into the one before', show('Two').fade === 2 && show('Two').screens.length === 0 && !JSON.stringify(show('Two')).includes('FROM ONE'), show('Two').scenarios.map((c) => c.name));
  console.log('While the show is locked:');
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
  H.quit(); done('media');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
