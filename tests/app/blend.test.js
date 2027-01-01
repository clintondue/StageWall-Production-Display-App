// Projector blend: the overlap of two projectors gives the full light, and no more. Needs Linux with Xvfb, openbox and ELECTRON
const { ok, done } = require('../lib'), H = require('./harness'), { inside, wait } = H, P = 9691;
(async () => { await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P); await wait(1500);
  await inside(P, "aoOpen();AO.tab='out';while(state.ao.screens.length<4)aoAddScreen();state.ao.screens.length=4;for(const s of state.ao.screens){s.w=1920;s.h=1080;s.on=true}AO.view=null;aoBar();aoTools();commit();return 1"); await wait(500);
  const before = await inside(P, 'return JSON.stringify(state.ao.screens.map(s=>s.slices.length))');
  await inside(P, "aoQ('aot-blend').click();const d=aoEl.ownerDocument.getElementById('bl-dlg');for(const b of [...d.querySelectorAll('[data-o]')].slice(3))b.click();const o=d.querySelector('[data-k=ox]');o.value=240;o.dispatchEvent(new Event('change',{bubbles:true}));return 1"); await wait(300); H.shot('blend');
  await inside(P, "aoEl.ownerDocument.getElementById('bl-dlg').querySelector('[data-go]').click();return 1"); await wait(300); H.shot('blend-set');
  // white everywhere, drawn by the page itself; the light of each output is its number to the power of 2.2
  const light = (L) => inside(P, `const g=cmp.getContext('2d');g.save();g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.fillStyle='#fff';g.fillRect(0,0,cmp.width,cmp.height);g.restore();let H0=0,W=0;for(const s of state.ao.screens){H0+=s.h;W=Math.max(W,s.w)}const c=document.createElement('canvas');c.width=W;c.height=H0;const q=c.getContext('2d',{willReadFrequently:true});aoRenderOutputs(q,1);return ${JSON.stringify(L)}.map(([s,x,y])=>Math.pow(q.getImageData(x,s*1080+y,1,1).data[0]/255,2.2))`);
  const xs = [1, 5, 20, 60, 120, 180, 220, 238], a = await light(xs.map((x) => [0, 1920 - 240 + x, 500])), b = await light(xs.map((x) => [1, x, 500])), sum = xs.map((_, i) => +(a[i] + b[i]).toFixed(3));
  ok('side by side: the overlap is as bright as the rest', sum.every((v) => Math.abs(v - 1) < .03), sum); ok('and beside it, full', (await light([[0, 900, 5], [1, 900, 5], [2, 1900, 5]])).every((v) => v > .99));
  const S = await inside(P, 'return state.ao.screens.slice(0,3).map(s=>s.slices.find(x=>x.bl)).map(l=>[l.ix,l.iw,l.soft.l,l.soft.r])'), k = S[0][1] / 1920;
  ok('each shows what its neighbour shows in the overlap', Math.abs(S[1][0] - (S[0][0] + S[0][1] - 240 * k)) < .01 && Math.abs(S[2][0] - (S[1][0] + S[1][1] - 240 * k)) < .01 && S[0][2] === 0 && S[0][3] === 240 && S[2][3] === 0, S);
  await inside(P, "aoQ('aot-blend').click();const d=aoEl.ownerDocument.getElementById('bl-dlg');const c=d.querySelector('[data-k=cols]');c.value=2;c.dispatchEvent(new Event('change',{bubbles:true}));d.querySelector('[data-go]').click();return 1"); await wait(300);
  const c4 = await Promise.all([[0, 1800, 980], [1, 1800 - 1680, 980], [2, 1800, 980 - 880], [3, 1800 - 1680, 980 - 880]].map(async (p) => (await light([p]))[0])); ok('two by two: the corner where four meet too', Math.abs(c4.reduce((x, y) => x + y) - 1) < .04, c4);
  await inside(P, 'undo();undo();return 1'); ok('Undo brings the slices back', await inside(P, 'return JSON.stringify(state.ao.screens.map(s=>s.slices.length))') === before);
  H.quit(); done('projector blend'); })().catch((e) => { console.log('FAIL', e.stack); H.quit(); process.exit(1); });
