// Pictures and videos with transparency that are added to a screen keep it, and animated pictures (PNG, WebP, AVIF) move: in the media library and on a
// slide. ALPHA_DIR: a folder with more files to try. Needs Linux with Xvfb, openbox, and ELECTRON
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, P = 9481, M = path.join(__dirname, 'media');
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), P); await H.ready(P); await wait(1500);
  await inside(P, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();NET.userTook=true;return 1");
  const dirs = [path.join(M, 'alpha'), process.env.ALPHA_DIR].filter(Boolean), files = dirs.flatMap((d) => fs.readdirSync(d).map((f) => path.join(d, f)));
  for (const f of files) {
    const n = path.basename(f), b = fs.readFileSync(f).toString('base64'), moves = /^animated/.test(n);
    await inside(P, "window.AB='';return 1"); for (let i = 0; i < b.length; i += 400000) await inside(P, `AB+=${JSON.stringify(b.slice(i, i + 400000))};return 1`);
    await inside(P, `loadScreenMedia(state.screens[0],new File([Uint8Array.from(atob(AB),c=>c.charCodeAt(0))],${JSON.stringify(n)},{type:mcType({name:${JSON.stringify(n)}})}));commit();return 1`);
    const st = await until(() => inside(P, `const m=screenMedia.get(state.active+':'+state.screens[0].id),e=m&&m.el,s=e&&mcOf(e._file);if(!s||s.s==='bad')return s?'failed: '+s.err:false;if(s.s!=='ok')return false;return e._hap?e._hap.shown>=0&&'video':e.tagName==='IMG'&&e.complete&&e.naturalWidth>0&&'picture'`), 40000);
    // where there must be something, and nothing. A moving one: at two times
    const px = (at) => inside(P, `const e=screenMedia.get(state.active+':'+state.screens[0].id).el,v=!!e._hap;if(v){e.pause();e.currentTime=${at};for(let i=0;i<80&&Math.abs(e._hap.shown-Math.round(${at}*e._hap.info.n/e._hap.info.duration))>(e._hap.info.n>2?1:0);i++)await new Promise(r=>setTimeout(r,50))}const w=64,c=new OffscreenCanvas(w,36),g=c.getContext('2d');g.drawImage(v?e._hap.c:e,0,0,w,36);const d=g.getImageData(0,0,w,36).data;return [[10,18],[32,18],[58,18]].map(([x,y])=>d[(y*w+x)*4+3]).concat(v?e._hap.info.n:1,v?e._hap.info.codec:'')`);
    if (/no decoder/.test(st || '')) { console.log('  skipped ' + n + ': ' + st); continue; }
    if (!/^(video|picture)$/.test(st || '')) { ok(n, false, st || ['not ready']); continue; }
    const a = await px(0);
    if (moves) { const z = await px(1.1); ok(`${n} moves, and is see-through`, st === 'video' && a[4] === 'Hap5' && a[3] >= 11 && a[0] > 200 && a[2] < 40 && z[0] < 40 && z[2] > 200, [st, a, z]); continue; }
    ok(`${n} is see-through`, Math.max(a[0], a[1]) > 200 && a[2] < 40, [st, a]);
  }
  // on a slide: the picture of slide 1 of a presentation
  for (const x of ['png', 'webp', 'avif']) {
    const to = path.join(M, 'alpha', 'animated.' + x), out = path.join(H.TMP || require('os').tmpdir(), `anim-${x}.pptx`), py = `
import zipfile,sys,re
a=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[3],'w',zipfile.ZIP_DEFLATED)
for i in a.infolist():
    d=a.read(i)
    if i.filename=='ppt/slides/slide1.xml':
        s=d.decode();p='<p:pic><p:nvPicPr><p:cNvPr id="77" name="anim"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId77"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6096000" cy="3429000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
        if 'xmlns:r=' not in s.split('>')[1]+s.split('>')[0]: s=s.replace('<p:sld ','<p:sld xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ',1)
        s=s.replace('</p:spTree>',p+'</p:spTree>');d=s.encode()
    if i.filename=='ppt/slides/_rels/slide1.xml.rels': d=d.replace(b'</Relationships>',b'<Relationship Id="rId77" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/anim.${x}"/></Relationships>')
    if i.filename=='[Content_Types].xml' and b'Extension="${x}"' not in d: d=re.sub(rb'(<Types[^>]*>)',rb'\\1<Default Extension="${x}" ContentType="image/${x}"/>',d,1)
    b.writestr(i.filename,d)
b.write(sys.argv[2],'ppt/media/anim.${x}');b.close()`;
    const q = spawnSync('python3', ['-c', py, path.join(M, 'slides.pptx'), to, out]); if (q.status) { ok('a slide with ' + x, false, String(q.stderr)); continue; }
    const b = fs.readFileSync(out).toString('base64'); fs.rmSync(out, { force: true });
    await inside(P, "window.AB='';return 1"); for (let i = 0; i < b.length; i += 400000) await inside(P, `AB+=${JSON.stringify(b.slice(i, i + 400000))};return 1`);
    const r = await inside(P, `const u=Uint8Array.from(atob(AB),c=>c.charCodeAt(0)),q=await pptxSteps(new Blob([u])),l=q.scene?.[0]?.layers.find(l=>l.gif)||q.fx?.S?.[0]?.layers.find(l=>l.gif);if(!l)return Object.keys(q);const F=await fxGifs(l);l.frames=F;const see=()=>{const c=new OffscreenCanvas(64,36),g=c.getContext('2d');g.drawImage(fxGif(l),0,0,64,36);const d=g.getImageData(0,0,64,36).data;return [10,32,58].map(x=>d[(18*64+x)*4+3]>128?1:0).join('')},S=new Set();for(let i=0;i<30;i++){S.add(see());await new Promise(r=>setTimeout(r,60))}return {n:F.length||F.n,seen:[...S]}`);
    ok(`an animated ${x} on a slide moves, and is see-through`, r && r.n >= 11 && r.seen.length >= 3 && r.seen.every((s) => s !== '111'), r);
  }
  H.quit(); done('see-through media');
})().catch((e) => { ok(String(e.stack || e), false); H.quit(); done('see-through media'); });
