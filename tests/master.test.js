// Blackout and master brightness: the fades, what goes to the display computers, and the outputs' drawing.
const { ok, done, html, cut, sandbox } = require('./lib');
const src = html(), code = cut(src, 'var MASTER=', '/* Production minimized');
const store = {}, sent = [];
const P = sandbox(code, { NETP: false, NET: { api: { send: (m) => sent.push(m) }, players: [{ id: 'a' }] }, CTL: { set: { fade: 0 } }, $: () => null, T: 0,
  document: { createElement: () => ({ style: {} }), body: { appendChild() {} } }, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) }, setTimeout() {} });
P.performance = { now: () => P.T };
const vm = require('vm'), K = (c, t) => { c.T = t; return +vm.runInContext('masterK()', c).toFixed(3); }, at = (c, t, js) => { c.T = t; vm.runInContext(js, c); };
ok('starts at full', K(P, 0) === 1);
at(P, 1000, 'masterSet({bo:1},2)'); ok('blackout over 2 s: half at 1 s', K(P, 2000) === 0.5); ok('black after 2 s', K(P, 3000) === 0 && K(P, 9000) === 0);
ok('sent to the display computers with its fade', JSON.stringify(sent.pop()) === JSON.stringify({ t: 'master', lvl: 1, bo: 1, fade: 2 }));
ok('kept for a restart of Production', JSON.parse(store['stagewall-master']).bo === 1);
at(P, 10000, 'masterSet({lvl:0.5},0)'); ok('master 50 % while black: still black', K(P, 10000) === 0);
at(P, 11000, 'masterSet({bo:0},1)'); ok('blackout off over 1 s: back to 50 %, not full', K(P, 11500) === 0.25 && K(P, 12000) === 0.5);
at(P, 13000, 'masterSet({bo:1},4)'); at(P, 14000, 'masterSet({bo:0},0)'); ok('blackout off during a fade: back at once', K(P, 14000) === 0.5);
P.CTL.set.fade = 3; at(P, 20000, 'masterSet({lvl:1})'); ok('no fade sent: the default fade (3 s) is used', K(P, 21500) === 0.75);
const R = sandbox(code, { NETP: false, NET: {}, CTL: { set: {} }, $: () => null, T: 0, performance: { now: () => 0 }, document: { createElement: () => ({ style: {} }), body: { appendChild() {} } }, setTimeout() {},
  localStorage: { getItem: () => JSON.stringify({ lvl: 0.3, bo: 1 }), setItem() {} } }); R.performance = { now: () => R.T };
ok('Production restarted: still black, at 30 %', vm.runInContext('MASTER.bo.to===1&&Math.abs(MASTER.lvl.to-0.3)<1e-9&&masterK()===0', R));
const D = sandbox(code, { NETP: true, CTL: { set: {} }, $: () => null, T: 0, localStorage: { getItem: () => null }, setTimeout() {} }); D.performance = { now: () => D.T };
at(D, 500, 'masterApply({lvl:1,bo:1},2)'); ok('a display computer fades on its own from the message', K(D, 1500) === 0.5);
// the outputs: black drawn over the content, by masterK
const od = src.indexOf('{const k=masterK();if(k<1){g.fillStyle=`rgba(0,0,0,${(1-k).toFixed(4)})`;g.fillRect(0,0,W,H)}}');
ok('outputs draw black over the content (after it, before Identify) by the master level', od > 0 && src.slice(od - 80, od).includes('g.drawImage(ocv,sx,sy,sw,sh,0,0,W,H)') && src.slice(od, od + 200).includes('if(performance.now()<AO.identUntil'));
ok('display computers receive it (t:master) and get it again if they missed it', /if\(m\.t==='master'\)\{masterApply/.test(src) && /s\.master&&\(Math\.abs\(s\.master\.lvl-MASTER\.lvl\.to\)/.test(src));
done('blackout / master');
