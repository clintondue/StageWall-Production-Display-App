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
  p.kill('SIGSTOP'); d.kill('SIGKILL'); await wait(2500); await H.free(DISP); const saved = JSON.parse(fs.readFileSync(file, 'utf8')); const d2 = H.launch(path.join(H.TMP, 'disp'), DISP); await H.ready(DISP);
  ok('it plays the show by itself', await until(() => inside(DISP, `return OUT.wins.size>0&&playing&&!netLed()&&state.active==='${go}'`), 25000)); await wait(8000);
  const off = await inside(DISP, `const e=Math.abs(T-lastPos(${JSON.stringify(saved.p)}));return Math.min(e,Math.abs(${saved.p.out - saved.p.tin}-e))`); ok('at the place where it would be now', off < .5, off);
  p.kill('SIGCONT'); ok('and Production has it back', await until(() => inside(DISP, 'return netLed()&&NET.loadedRev>=1'), 25000));
  console.log('It restarts two hours later, and another display plays the same show:');
  await wait(3000); const other = await inside(DISP, 'return state.scenarios.find(c=>c.id!==state.active).id'), key = await inside(DISP, "return peerKey(localStorage.getItem('ledviz-netdir'),NET.man)");
  p.kill('SIGSTOP'); d2.kill('SIGKILL'); await wait(2500); const old = JSON.parse(fs.readFileSync(file, 'utf8')); old.p.at -= 7200000; fs.writeFileSync(file, JSON.stringify(old)); await H.free(DISP);
  const u = require('dgram').createSocket({ type: 'udp4', reuseAddr: true }), M = { active: other, playing: false, T: 2, lvl: 1, bo: 1, up: 1e8 }; let sec = key; await new Promise((r) => u.bind(0, () => { u.setBroadcast(true); r(); }));
  const say = setInterval(() => { M.up += 1000; const play = Buffer.from(JSON.stringify(M)).toString('base64'), b = JSON.stringify({ sw: 'stagewall', role: 'display', id: 'aaaaaaaaaaaa', name: 'Other', play, playSig: require('crypto').createHmac('sha256', sec).update(play).digest('hex').slice(0, 32) });
    for (const a of ['255.255.255.255', ...Object.values(require('os').networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address.split('.').map((v, k) => (v & i.netmask.split('.')[k]) | (~i.netmask.split('.')[k] & 255)).join('.'))]) u.send(b, 47811, a, () => {}); }, 1000);
  H.launch(path.join(H.TMP, 'disp'), DISP); await H.ready(DISP); const S = 'return [state.active,playing,+T.toFixed(2),MASTER.bo.to,OUT.wins.size]', now = () => inside(DISP, S);
  ok('it follows that one: scenario, time, pause and blackout', await until(async () => JSON.stringify(await now()) === JSON.stringify([other, false, 2, 1, 1]), 30000), await now());
  Object.assign(M, { playing: true, bo: 0 }); ok('and goes on following', await until(() => inside(DISP, 'return playing&&!MASTER.bo.to'), 10000));
  sec = 'not this show'; M.active = go; await wait(5000); ok('but not one that doesn\'t know this show', (await now())[0] === other); clearInterval(say); u.close();
  p.kill('SIGCONT'); ok('Production takes over again', await until(() => inside(DISP, 'return netLed()&&NET.loadedRev>=1'), 25000));
  // (the made-up display has this computer's address, so adding it would add the real one: Production forgets it first)
  await until(() => inside(PROD, "return !NET.found.some(f=>f.id==='aaaaaaaaaaaa')"), 15000); await inside(PROD, "netSaveAdopted(netAdopted().filter(x=>x!=='aaaaaaaaaaaa'));return 1");
  await inside(PROD, 'await netRemove(NET.players[0].id);return 1'); await wait(5000); ok('removed from Production, it forgets the show and stays removed', !fs.existsSync(file) && await inside(DISP, "return !OUT.wins.size&&NET.conn==='off'"));
  H.quit(); done('cable');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
