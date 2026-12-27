// The network cable is pulled: nothing closes, the other side just goes silent (here: its program is stopped for a while). The display's show
// goes on by itself, both sides notice, and they find each other again. Needs Linux with Xvfb, openbox, and ELECTRON
const { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9571, DISP = 9572;
(async () => {
  await H.screen(); const d = H.launch(H.assemble('disp', 'disp'), DISP); await wait(3000); const p = H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'"));
  await until(() => inside(PROD, 'return netPlayersOnline().length===1&&!!NET.rev&&netPlayersOnline()[0].status.rev===NET.rev'), 40000);
  await inside(PROD, `const p=netPlayersOnline()[0],o=state.ao.screens[0];OUT.devs[o.id]={kind:'remote',player:p.id,display:String(p.status.displays[0].id)};outSaveDevs();
    state.tin=0;state.tout=6;commit();T=0;if(!playing)document.getElementById('b-play').click();netState();return 1`);
  ok('the display follows Production', await until(() => inside(DISP, "return netLed()&&playing&&Math.abs(tOut()-6)<.1&&NET.alive"), 20000));
  await inside(DISP, 'window.J=[];setInterval(()=>J.push(T),100);return 1');
  console.log('Production goes silent:');
  p.kill('SIGSTOP'); await wait(8000); await inside(DISP, 'J=[];return 1'); await wait(13000); const J = await inside(DISP, 'return J');
  // two rounds of 6 s: it goes through the whole scenario, and only jumps from its end to its start
  let odd = 0, ends = 0; for (let i = 1; i < J.length; i++) { const s = J[i] - J[i - 1]; if (s < -5) ends++; else if (s < 0 || s > .9) odd++; }
  ok('the show plays on, from start to end and again', ends >= 2 && !odd && Math.max(...J) > 5.5 && Math.min(...J) < .5, [ends, odd, Math.min(...J), Math.max(...J)]);
  ok('the display knows that the connection is lost', await inside(DISP, "return NET.conn==='lost'"));
  p.kill('SIGCONT'); ok('it finds Production again', await until(() => inside(DISP, 'return netLed()'), 15000));
  await inside(PROD, "window.GO=state.scenarios.find(c=>c.id!==state.active).id;goScn(GO);return 1"); const go = await inside(PROD, 'return GO');
  ok('and follows a Go', await until(async () => await inside(DISP, 'return state.active') === go, 10000));
  console.log('The display goes silent:');
  d.kill('SIGSTOP'); ok('Production says that it is gone', await until(() => inside(PROD, 'return netPlayersOnline().length===0'), 16000));
  d.kill('SIGCONT'); ok('and has it back', await until(() => inside(PROD, 'return netPlayersOnline().length===1'), 20000));
  console.log('The display restarts while Production is away:');
  await inside(PROD, "if(!playing)document.getElementById('b-play').click();return 1"); await until(() => inside(DISP, `return netLed()&&playing&&OUT.wins.size>0&&state.active==='${go}'`), 20000); await wait(2500);
  const fs = require('fs'), path = require('path'), file = (() => { const f = (x) => fs.readdirSync(x, { withFileTypes: true }).flatMap((e) => e.name === 'last-show.json' ? [path.join(x, e.name)] : e.isDirectory() && !/node_modules|web/.test(e.name) ? f(path.join(x, e.name)) : []); return f(H.TMP)[0]; })();
  p.kill('SIGSTOP'); d.kill('SIGKILL'); await wait(2500); await H.free(DISP); const saved = JSON.parse(fs.readFileSync(file, 'utf8')); H.launch(path.join(H.TMP, 'disp'), DISP); await H.ready(DISP);
  ok('it plays the show by itself', await until(() => inside(DISP, `return OUT.wins.size>0&&playing&&!netLed()&&state.active==='${go}'`), 25000)); await wait(8000);
  const off = await inside(DISP, `const e=Math.abs(T-lastPos(${JSON.stringify(saved.p)}));return Math.min(e,Math.abs(${saved.p.out - saved.p.tin}-e))`); ok('at the place where it would be now', off < .5, off);
  p.kill('SIGCONT'); ok('and Production has it back', await until(() => inside(DISP, 'return netLed()&&NET.loadedRev>=1'), 25000));
  await inside(PROD, 'await netRemove(NET.players[0].id);return 1'); await wait(5000); ok('removed from Production, it forgets the show and stays removed', !fs.existsSync(file) && await inside(DISP, "return !OUT.wins.size&&NET.conn==='off'"));
  H.quit(); done('cable');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
