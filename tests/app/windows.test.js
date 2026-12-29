// Windows of their own stay in front of the main one, also when that is clicked; outputs are left alone. Needs Linux with Xvfb, openbox, xdotool, and ELECTRON
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, P = 9471, F = path.join(H.TMP, 'windows.json');
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P, { first: `setInterval(()=>{const m=E.BrowserWindow.getAllWindows();require('fs').writeFileSync(${JSON.stringify(F)},JSON.stringify(m.map(w=>({title:w.getTitle(),over:(w.getParentWindow()||{getTitle(){return ''}}).getTitle(),main:/index\\.html/.test(w.webContents.getURL())}))))},200);global.menu=(n)=>{const f=(L)=>{for(const i of L){if(i.label===n)return i;const r=i.submenu&&f(i.submenu.items);if(r)return r}};f(E.Menu.getApplicationMenu().items).click()};E.app.on('ready',()=>setTimeout(()=>{menu('Licences');menu('Graphics Info')},9000))` });
  await H.ready(P); await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(P, "return PRJ&&PRJ.name==='StageWall Demo'"));
  const list = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8')); } catch (e) { return []; } }, find = (re) => until(() => list().find((w) => re.test(w.title) && !w.main), 15000);
  ok('Licences', (await find(/^(Licences|StageWall.*[Ll]icen)/))?.over, list()); ok('Graphics Info', (await until(() => list().find((w) => /GPU|Graphics/i.test(w.title)), 15000))?.over, list());
  await inside(P, 'pnOpen();return 1'); ok('Weight & Power', (await find(/Weight/))?.over, list());
  await inside(P, "document.getElementById('b-ao').click();return 1"); ok('Wall Patch', (await find(/^Wall Patch/))?.over, list());
  await inside(P, "window.open('','stagewall-out-x-1','width=300,height=200');return 1"); const o = await find(/^(Output|about:blank)/); ok("an output isn't tied to it: it stays when Production is minimized", o && !o.over, list());
  // the main window is clicked: the others are still in front
  await wait(1000); execFileSync('xdotool', ['mousemove', '1430', '880', 'click', '1'], { env: H.env }); await wait(1200); H.shot('windows');
  const main = list().find((w) => w.main); ok('the main window itself hangs on nothing', main && !main.over, main); H.quit(); done('windows');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
