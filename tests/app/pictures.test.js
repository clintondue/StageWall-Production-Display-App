// Pictures the browser can't read, in the real app: they become PNG with StageWall's own readers, without ffmpeg. Needs Linux with Xvfb, openbox and ELECTRON
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, P = 9691, M = path.join(__dirname, 'media');
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P); await wait(1500);
  await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();NET.userTook=true;return 1");
  const tif = fs.readdirSync(path.join(M, 'tiff'))[0];
  for (const f of [...fs.readdirSync(path.join(M, 'pictures')).map((n) => path.join(M, 'pictures', n)), path.join(M, 'tiff', tif)]) { const n = path.basename(f), b = fs.readFileSync(f).toString('base64');
    await inside(P, `loadScreenMedia(state.screens[0],new File([Uint8Array.from(atob(${JSON.stringify(b)}),c=>c.charCodeAt(0))],${JSON.stringify(n)},{type:mcType({name:${JSON.stringify(n)}})}));commit();return 1`);
    const st = await until(() => inside(P, `const m=screenMedia.get(state.active+':'+state.screens[0].id),e=m&&m.el,s=e&&mcOf(e._file);if(!s||s.s==='bad')return s?'failed: '+s.err:false;return s.s==='ok'&&e.tagName==='IMG'&&e.complete&&e.naturalWidth>0&&[e.naturalWidth,e.naturalHeight,mcOf(e._file).why||''].join()`), 30000);
    const px = await inside(P, `const e=screenMedia.get(state.active+':'+state.screens[0].id).el,c=new OffscreenCanvas(160,90),g=c.getContext('2d');g.drawImage(e,0,0,160,90);return [[30,60],[100,60],[150,60]].map(([x,y])=>[...g.getImageData(x,y,1,1).data])`);
    ok(n, n === tif ? /^\d+,\d+,$/.test(st) : st === '160,90,' && px[0][0] > 200 && px[1][2] > 190 && px[2][3] === (/exr|tga/.test(n) ? 0 : 255), [st, px]); }
  const f = fs.readdirSync(H.TMP, { recursive: true }).find((n) => /ffmpeg-needed\.txt$/.test(n)); ok('ffmpeg wasn\'t needed', !f, f && fs.readFileSync(path.join(H.TMP, f), 'utf8')); H.quit(); done('Pictures in the app');
})().catch((e) => { console.log('  FAIL ' + e.stack); H.quit(); process.exit(1); });
