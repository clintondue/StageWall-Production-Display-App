// A PowerPoint file with gigabytes of video: the videos are never read into the page (1.4.4 ran out of memory and went dark), they play from where they
// are in the file, and the player gets the rest without them. Needs Linux with Xvfb, openbox, ELECTRON and python3
const fs = require('fs'), path = require('path'), { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9651, M = path.join(__dirname, 'media');
const page = () => Math.max(...require('child_process').execSync('ps -eo rss,args').toString().split('\n').filter((l) => l.includes('--type=renderer') && !l.includes('ps -eo')).map((l) => parseInt(l) / 1024));
// slides.pptx, with: a small video on slide 1 (packed), one on slide 3 (as it is), a gigabyte on slide 4, which is hidden, and one that no slide uses
const PY = `
import zipfile,sys,re,zlib,struct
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
def png(w,h,px,t):
    c=lambda k,d: struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
    return b'\\x89PNG\\r\\n\\x1a\\n'+c(b'IHDR',struct.pack('>IIBBBBB',w,h,8,t,0,0,0))+c(b'IDAT',zlib.compress((b'\\0'+px*w)*h,0))+c(b'IEND',b'')
for n,b in(('huge.png',png(6000,3000,bytes((60,180,60)),2)),('clear.png',png(5000,1000,bytes((200,0,0,0)),6))):
    i=zipfile.ZipInfo('ppt/media/'+n);i.compress_type=0;o.writestr(i,b)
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
  ok('a file from the disk gives the same', await inside(PROD, "const s=await zipRead(PF.__url);const small=zipWrite(s),r=await pptxSteps(new Blob([small]));return r.slides===Q.slides&&r.steps.length===Q.steps.length"));
  const pic = await inside(PROD, "const z=await zipRead(new Blob([Q.data])),o=[];for(const n of ['huge','clear']){const f=z.get('ppt/media/'+n+'.png'),i=await createImageBitmap(new Blob([await zipGet(f)])),c=new OffscreenCanvas(1,1),g=c.getContext('2d');g.drawImage(i,0,0);o.push([i.width,i.height,f.raw.length,...g.getImageData(0,0,1,1).data])}return o");
  ok('a picture of 54 MB is made smaller, in its own colour', pic[0][0] === 3840 && pic[0][1] === 1920 && pic[0][2] < 1e6 && Math.abs(pic[0][4] - 180) < 4 && pic[0][6] === 255, pic);
  ok('one with see-through parts keeps them', pic[1][0] === 3840 && pic[1][6] === 0, pic);
  const way = (m) => inside(PROD, `const r={key:'t',from:{path:${JSON.stringify(file)}},slide:1},w=await dkWay(r,{slide:1,w:.5,...${m}});if(!w)return r.note;const e=new Audio(w.snd||w.audio||w.url);e.crossOrigin='anonymous';e.muted=true;await e.play();const I=w.hap&&!w.live&&await hapParse(hapReader(w.url));return [!!w.hap,w.live?w.live.codec:I&&I.codec,e.duration>.2,/\\.wav$/.test(e.src)]`);
  for (const i of [0, 1]) { const w = await way(`{file:Q.media[${i}].file}`); ok(['a packed', 'a plain'][i] + ' video inside the file becomes HAP with a WAV', w[0] === true && /^Hap/.test(w[1]) && w[2] && w[3], w); }
  for (const f of ['short.mp3', 'short.aac', 'short-mp3.wav']) { const b = fs.readFileSync(path.join(M, 'formats', f)).toString('base64'), w = await way(`{snd:true,file:{name:'${f}',data:Uint8Array.from(atob('${b}'),c=>c.charCodeAt(0))}}`); ok(`a sound in a presentation becomes a WAV: ${f}`, w[0] === false && w[2] && w[3], w); }
  { const w = await way("{snd:true,file:{name:'x.mp3',data:new Uint8Array(5000)}}"); ok('one that can\'t be read says so', /a sound in it can't be played/.test(w), w); }
  // (a ZIP64 file of 4.4 GB, out of one block that repeats)
  ok('a file of more than 4 GB is read', await inside(PROD, "const E=new TextEncoder(),z=new Blob([new Uint8Array(1<<26)]),N=66,big=N*(1<<26),u=(n,f)=>{const v=new DataView(new ArrayBuffer(n));f(v);return v},loc=(k,cs)=>new Blob([u(30,v=>{v.setUint32(0,0x04034b50,true);v.setUint16(26,k.length,true);v.setUint32(18,cs,true)}),k]),A=E.encode('ppt/media/big.mp4'),B=E.encode('note.txt'),hi=E.encode('hello'),h=30+A.length+big,cd=(k,cs,extra)=>new Blob([u(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint32(20,cs,true);v.setUint32(24,cs,true);v.setUint16(28,k.length,true);v.setUint16(30,extra.byteLength,true);v.setUint32(42,k===B?0xffffffff:0,true)}),k,extra]),X=(...n)=>u(4+8*n.length,v=>{v.setUint16(0,1,true);v.setUint16(2,8*n.length,true);n.forEach((x,i)=>v.setBigUint64(4+8*i,BigInt(x),true))}),C=new Blob([cd(A,0xffffffff,X(big,big)),cd(B,5,X(h))]),c0=h+30+B.length+5;const f=new Blob([loc(A,0xffffffff),...Array(N).fill(z),loc(B,5),hi,C,u(56,v=>{v.setUint32(0,0x06064b50,true);v.setBigUint64(32,2n,true);v.setBigUint64(40,BigInt(C.size),true);v.setBigUint64(48,BigInt(c0),true)}),u(20,v=>{v.setUint32(0,0x07064b50,true);v.setBigUint64(8,BigInt(c0+C.size),true)}),u(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(10,0xffff,true);v.setUint32(12,0xffffffff,true);v.setUint32(16,0xffffffff,true)})]);const m=await zipRead(f);return f.size>2**32&&m.size===2&&m.get('ppt/media/big.mp4').out.cs===big&&new TextDecoder().decode(m.get('note.txt').raw)==='hello'"));
  ok('a damaged file is refused', await inside(PROD, "return await pptxSteps(new Blob([new Uint8Array(5000)])).then(()=>false,e=>/damaged/.test(e.message))"));
  // a Keynote file with a video, from your own computer: its videos stay in the file too
  if (process.env.STAGEWALL_KEY) { const k = path.join(dir, 'talk.key'); fs.copyFileSync(process.env.STAGEWALL_KEY, k);
    const r = await inside(PROD, "const k=await keynoteToPptx(PF.__url.replace('big.pptx','talk.key')),q=await pptxSteps(k.Z);return [q.steps.length,q.media.length,q.media.every(m=>!!m.file.out&&!m.file.data)]"); ok('a Keynote file is prepared, without its videos', r[0] > 0 && r[1] > 0 && r[2], r); }
  {
    await inside(PROD, "const s=state.screens[0],l={id:'dk1',src:'deck',kind:'ppt',eng:'play',deck:'big.pptx',name:'big',op:1};s.layers=[...(s.layers||[]),l];window.KEY=state.active+':'+s.id+'#dk1';const el=document.createElement('canvas');el._file=PF;screenMedia.set(KEY,{el,name:'big.pptx'});DK.on.clear();dkRun(KEY,s,l);return 1");
    const r = () => inside(PROD, "const r=DK.on.get(KEY)||DK.warm.get(KEY);return r&&[!!r.ok,r.err||false,r.say,r.frames||0,r.note||'']"); ok('the presentation opens in it', await until(async () => { const x = await r(); return x && x[0] && x[3] > 0; }, 60000), await r());
    ok('and its first video runs on the slide', await until(() => inside(PROD, 'const r=DK.on.get(KEY),m=r&&r.media[0];return m&&m.el&&m.seen&&m.el.currentTime>.1'), 20000), await inside(PROD, 'const r=DK.on.get(KEY);return r&&[r.slide,r.step,r.stillAt,r.media.map(m=>[m.step,m.slide,!!m.el,m.wait,m.url,m.seen])]')); H.shot('deck');
  }
  clearInterval(iv); ok(`it takes next to no memory (${Math.round(before)} MB, at most ${Math.round(top)} MB)`, top - before < 650); ok('the page never went away', await inside(PROD, 'return !!window.PF'));
  ok('a photo keeps the way it lies in the file, as in PowerPoint', await inside(PROD, "const c=new OffscreenCanvas(5000,2000),g=c.getContext('2d');g.fillStyle='#0f0';g.fillRect(0,0,5000,2000);g.fillStyle='#00f';g.fillRect(2500,0,2500,2000);const j=new Uint8Array(await (await c.convertToBlob({type:'image/jpeg'})).arrayBuffer()),x=[255,225,0,34,69,120,105,102,0,0,77,77,0,42,0,0,0,8,0,1,1,18,0,3,0,0,0,1,0,6,0,0,0,0,0,0],b=new Uint8Array([...j.slice(0,2),...x,...j.slice(2),...new Uint8Array(4e6)]),z=new Map([['ppt/media/p.jpg',{pic:true,out:(await zipRead(new Blob([zipWrite(new Map([['ppt/media/p.jpg',zipNew(b)]]))]))).get('ppt/media/p.jpg').out}]]);await zipSmall(z);const i=await createImageBitmap(new Blob([z.get('ppt/media/p.jpg').raw])),o=new OffscreenCanvas(i.width,i.height),q=o.getContext('2d');q.drawImage(i,0,0);const l=q.getImageData(50,50,1,1).data,r=q.getImageData(i.width-50,50,1,1).data;return i.width===3840&&i.height===1536&&l[1]>240&&r[2]>240"));
  H.quit(); done('large presentation');
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });
