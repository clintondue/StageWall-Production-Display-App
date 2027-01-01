// The page's own code with the real player.js: a layer that goes off and comes back while its presentation is still opening
// (the first opening closed the second one), and a file that can't be read
const { ok, done, wait, html, cut, sandbox } = require('./lib'), P = require('../chromium/player.js'), src = html(), log = []; let starts = 0;
const api = { here: async () => true, hold: async (id, on) => P.hold(id, on), stop: async (id) => P.stop(id), on: (f) => (api.tell = f), start: async (p) => { starts++; await wait(400); return P.start(p, (m) => api.tell(m)); } };
const none = () => {}, at = [], c = sandbox([cut(src, 'var DK={can', '\n'), cut(src, 'const dkGet=', '\n'), cut(src, 'const dkApi=', '\n'), cut(src, 'function dkOff(', '\n/* files opened ahead'), cut(src, 'const dkFid=', 'const dkMix='), cut(src, '  dkApi().on(m=>', '\n'),
  "const P0=Promise.resolve({slides:2,media:[],files:new Map(),scene:[],steps:[{slide:1},{slide:2},{slide:2}]});this.f={dkOff,dkRun,dkGet,DK,prep:(why)=>{const p=why?Promise.reject(new Error(why)):P0;p.catch(()=>{});dkPrep.set('h',p)}}"].join('\n'),
{ console: { error: (...a) => a[0] === 'deck prepare' || log.push(a.join(' ')) }, performance, setTimeout, clearTimeout, Blob, window: { stagewall: { deck: api } }, document: { createElement: () => ({ getContext: none }) }, screenMedia: new Map([['K', { el: { _file: { h: 'h', name: 'a.pptx', size: 4 } } }]]),
  LV: null, NETP: false, dkE: () => 'play', dkApp: () => 'StageWall', dkFrom: () => 1, dkLive: () => new Map(), dkMe: () => 'prod', dkNote: none, resW: () => 1920, resH: () => 1080, dkWays: none, dkRan: none, dkMedia: none, dkMix: none, dkAt: (...a) => at.push(a.slice(2)), fxStep: none }).f;
const open = (why) => (c.prep(why), c).dkRun('K', {}, { deck: 'a.pptx' }), fresh = async () => { c.dkOff('K'); await wait(500); log.length = starts = at.length = 0; };
(async () => {
  open(); await wait(200); c.dkOff('K'); open(); await wait(1000);
  ok('opened again while it was still opening: it opens', starts === 2 && c.dkGet('K')?.ok && P.has('K') && !log.length, [starts, c.dkGet('K')?.say, log]);
  at.length = 0; for (const x of ['next', 'next', 'next', 'prev', 1, { step: 2 }]) P.cmd('K', x); ok('next, back, a slide and a step; never past its end', JSON.stringify(at) === '[[2,2,1],[2,2,2],[2,2,1],[1,2,0],[2,2,2]]', at);
  await fresh(); open(); await wait(200); c.dkOff('K'); await wait(1000); ok('taken away while it was opening: nothing stays open, nothing in the log', !P.has('K') && !c.dkGet('K') && !log.length, log);
  await fresh(); open('damaged'); await wait(100); let r = c.dkGet('K'); ok('a file that can\'t be read says why, and waits before the next try', r.err && /can't be read \(damaged\)/.test(r.say) && r.retry > performance.now() + 5000 && !starts, r.say);
  await fresh(); open("it's protected with a password. Save a copy without one"); await wait(100); r = c.dkGet('K'); ok('a locked one says just that', /^it's protected/.test(r.say), r.say);
  done('opening a presentation again');
})();
