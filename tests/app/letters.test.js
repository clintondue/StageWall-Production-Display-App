// Text that comes letter by letter, word by word or line by line: each piece at its own time. Needs Linux with Xvfb, openbox, ELECTRON, python3
const fs = require('fs'), path = require('path'), os = require('os'), { ok, done } = require('../lib'), H = require('./harness'), { inside } = H, P = 9741;
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P);
  const f = path.join(os.tmpdir(), `letters-${process.pid}.pptx`); require('child_process').execFileSync('python3', [path.join(__dirname, 'media', 'letters.py'), f]); const b = fs.readFileSync(f); fs.unlinkSync(f);
  await inside(P, 'window.BB=[];return 1'); for (let i = 0; i < b.length; i += 3e6) await inside(P, `BB.push(Uint8Array.from(atob("${b.subarray(i, i + 3e6).toString('base64')}"),c=>c.charCodeAt(0)));return 1`);
  // dark(step, ms, y0, y1): where there is ink between two heights of the slide: [from, to] in hundredths of its width, and how dark it gets
  await inside(P, `const q=await pptxSteps(new Blob(BB),()=>{}),F={q,files:q.files,S:q.scene,w:960,h:540},S=window.S1=F.S[0];for(const l of S.layers)l.img=l.pic?await fxPic(F,l):await fxDrawn(F,S,l)||null;
    window.dark=(k,t,y0,y1)=>{const c=new OffscreenCanvas(960,540),g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,960,540);fxSlide(g,S,k,t,960,540,()=>null);const d=g.getImageData(0,y0*540,960,(y1-y0)*540).data;let a=1e9,z=-1,m=255;for(let i=0;i<d.length;i+=4)if(d[i+2]<200&&d[i]<250){const x=i/4%960;a=Math.min(a,x);z=Math.max(z,x);m=Math.min(m,d[i])}return z<0?null:[a/9.6,z/9.6,m]};return 1`);
  const at = (...a) => inside(P, `return dark(${a})`), all = await at(1, 5000, 0, .25), T = [];
  ok('a text box without a height of its own is there once its effect is over', all && all[1] - all[0] > 10, all); ok('nothing before', await at(0, 1e9, 0, .25) === null);
  for (const t of [20, 250, 500, 750, 980]) { const d = await at(1, t, 0, .25); T.push(d ? Math.round((d[1] - all[0]) / (all[1] - all[0]) * 100) : 0); } ok('a typewriter: one letter after the other', T[0] > 0 && T[0] < 20 && T.every((x, i) => !i || x > T[i - 1] + 8) && T[4] > 88, T);
  const W = []; for (const t of [200, 700, 1200, 1700, 2490]) W.push(await at(2, t, .28, .42)); ok('word by word, each fading in', W[0] && W[0][2] > 120 && W[1][2] < 40 && W.every((d, i) => !i || d[1] > W[i - 1][1]), W);
  const one = await at(3, 200, .45, .51), last = await at(3, 200, .58, .63), end = await at(3, 890, .45, .51); ok('line by line, the last one first', last && !one && end, [one, last, end]);
  ok('the length of a step counts its letters', JSON.stringify(await inside(P, 'return S1.groups.map(G=>Math.round(G.len))')) === '[0,1000,2500,900,1000]', await inside(P, 'return S1.groups.map(G=>G.len)'));
  ok('a text in a box with a colour comes with its box', await at(4, 999, .5, .7) !== null && await inside(P, 'return S1.layers.every(l=>l.o!==S1.groups[4].fx[0].o||!l.img.cuts)'));
  ok('a picture of more than 3 MB is drawn', (await at(0, 1e9, .82, .93) || [])[1] > 90, await at(0, 1e9, .82, .93));
  H.quit(); done('letters');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
