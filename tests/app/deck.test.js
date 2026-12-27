// A PowerPoint file with gigabytes of video: the videos are never read into the page (1.4.4 ran out of memory and went dark), they play from where they
// are in the file, and the player gets the rest without them. Needs Linux with Xvfb, openbox, ELECTRON and python3; with STAGEWALL_PLAYER it opens there too
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9651, M = path.join(__dirname, 'media');
const page = () => Math.max(...require('child_process').execSync('ps -eo rss,args').toString().split('\n').filter((l) => l.includes('--type=renderer') && !l.includes('ps -eo')).map((l) => parseInt(l) / 1024));
// slides.pptx, with: a small video on slide 1 (packed), one on slide 3 (as it is), a gigabyte on slide 4, which is hidden, and one that no slide uses
const PY = `
import zipfile,sys,re
src,clip,out,big=sys.argv[1:5];big=int(big);z=zipfile.ZipFile(src);o=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED);v=open(clip,'rb').read();R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
pic='<p:pic><p:nvPicPr><p:cNvPr id="77" name="v"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rV"/></p:nvPr></p:nvPicPr><p:blipFill/><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="3657600" cy="2057400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree>'
use={'1':'packed.mp4','3':'plain.mp4','4':'big.mp4'}
for n in z.namelist():
    b=z.read(n);m=re.match(r'ppt/slides/(_rels/)?slide(\\d)\\.xml',n)
    if m and m.group(2) in use:
        t=b.decode()
        if m.group(1): t=t.replace('</Relationships>','<Relationship Id="rV" Type="'+R+'/video" Target="../media/'+use[m.group(2)]+'"/></Relationships>')
        else:
            t=t.replace('</p:spTree>',pic)
            if m.group(2)=='4': t=t.replace('<p:sld ','<p:sld show="0" ',1)
        b=t.encode()
    if n=='[Content_Types].xml': b=b.decode().replace('<Default ','<Default Extension="mp4" ContentType="video/mp4"/><Default ',1).encode()
    o.writestr(n,b)
o.writestr('ppt/media/packed.mp4',v);i=zipfile.ZipInfo('ppt/media/plain.mp4');i.compress_type=0;o.writestr(i,v)
for n in('big.mp4','unused.mp4'):
    i=zipfile.ZipInfo('ppt/media/'+n);i.compress_type=0
    with o.open(i,'w',force_zip64=False) as f:
        f.write(v)
        for k in range(big): f.write(bytes(1<<20))
o.close()`;
(async () => {
  await H.screen(); const p = H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await wait(1500);
  await inside(PROD, "try{localStorage.setItem('stagewall-welcomed','1')}catch(e){}document.getElementById('welcome')?.close();demoOpen();return 1"); await until(() => inside(PROD, "return PRJ&&PRJ.name==='StageWall Demo'")); await wait(6000);
  const dir = path.join(p.docs, 'StageWall Demo', 'ppt'), file = path.join(dir, 'big.pptx'); fs.mkdirSync(dir, { recursive: true }); require('child_process').execFileSync('python3', ['-c', PY, path.join(M, 'slides.pptx'), path.join(M, 'clip.mp4'), file, '900']);
  const size = fs.statSync(file).size, before = page(); let top = 0; const iv = setInterval(() => { top = Math.max(top, page()); }, 150);
  await inside(PROD, `const b=[...screenMedia.values()].map(m=>m.el._file&&m.el._file.__url).find(Boolean),url=b.slice(0,b.search(/\\/(audio|video)\\//))+'/ppt/big.pptx';window.PF={name:'big.pptx',type:guessType('big.pptx'),size:${size},lastModified:1,__url:url,__path:${JSON.stringify(file)},__rel:'ppt/big.pptx',__prj:PRJ.dir};window.Q=null;pptxSteps(url).then(q=>Q=q,e=>Q={err:String(e)});return 1`);
  const q = await until(() => inside(PROD, 'return Q&&(Q.err||[Q.data.length,Q.slides,Q.media.map(m=>[m.file.name,!!m.file.data])])'), 60000);
  ok(`a file of ${(size / 1e9).toFixed(1)} GB is prepared, without its videos`, q && q[0] > 20000 && q[0] < 2e6 && q[2].length === 2 && q[2].every((m) => !m[1]), q);
  ok('the rest of it is all there', await inside(PROD, "const a=await zipRead(PF.__url),b=await zipRead(new Blob([Q.data]));return [...a.keys()].every(k=>b.has(k))&&[...b].every(([k,f])=>ZIPV.test(k)||f.raw.length>0&&(f.how!==0||CRC(f.raw)===f.crc))&&(await zipGet(b.get('ppt/theme/theme1.xml'))).length>5000"));
  ok('a file from the disk gives the same', await inside(PROD, "const b=await (await zipPart(PF.__url,0,3e5)).arrayBuffer(),s=await zipRead(PF.__url);const small=zipWrite(s),r=await pptxSteps(new Blob([small]));return r.slides===Q.slides&&r.steps.length===Q.steps.length"));
  for (const i of [0, 1]) ok(['a packed', 'a plain'][i] + ' video plays from inside the file', await inside(PROD, `const v=document.createElement('video');v.muted=true;v.crossOrigin='anonymous';v.src=await zipPlay(Q.media[${i}].file.out,'video/mp4');await v.play();await new Promise(r=>setTimeout(r,600));const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');g.drawImage(v,0,0,8,8);g.getImageData(0,0,1,1);return v.videoWidth>0&&v.currentTime>.1`));
  ok('a damaged file is refused', await inside(PROD, "return await pptxSteps(new Blob([new Uint8Array(5000)])).then(()=>false,e=>/damaged/.test(e.message))"));
  if (process.env.STAGEWALL_PLAYER) {
    ok('StageWall\'s presentation player is there', await until(() => inside(PROD, 'return !!DK.can.play'), 20000));
    await inside(PROD, "const s=state.screens[0],l={id:'dk1',src:'deck',kind:'ppt',eng:'play',deck:'big.pptx',name:'big',op:1};s.layers=[...(s.layers||[]),l];window.KEY=state.active+':'+s.id+'#dk1';const el=document.createElement('canvas');el._file=PF;screenMedia.set(KEY,{el,name:'big.pptx'});DK.on.clear();dkRun(KEY,s,l);return 1");
    const r = () => inside(PROD, "const r=DK.on.get(KEY)||DK.warm.get(KEY);return r&&[!!r.ok,r.err||false,r.say,r.frames||0,r.note||'']"); ok('the presentation opens in it', await until(async () => { const x = await r(); return x && x[0] && x[3] > 0; }, 60000), await r());
    ok('and its first video runs on the slide', await until(() => inside(PROD, 'const r=DK.on.get(KEY),m=r&&r.media[0];return m&&m.el&&m.seen&&m.el.currentTime>.1'), 20000), await inside(PROD, 'const r=DK.on.get(KEY);return r&&[r.slide,r.step,r.stillAt,r.media.map(m=>[m.step,m.slide,!!m.el,m.wait,m.url,m.seen])]')); H.shot('deck');
  }
  clearInterval(iv); ok(`it takes next to no memory (${Math.round(before)} MB, at most ${Math.round(top)} MB)`, top - before < 500); ok('the page never went away', await inside(PROD, 'return !!window.PF'));
  H.quit(); done('large presentation');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
