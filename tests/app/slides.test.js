// SlideWall, StageWall's own slide renderer (slidewall.mjs), in the real app: it draws the slides and each thing that moves alone, see-through; what it can't draw is
// left to the presentation player. Needs Linux with Xvfb, openbox, ELECTRON and python3
const { ok, done } = require('../lib'), H = require('./harness'), { inside, until, wait } = H, PROD = 9671, fs = require('fs'), os = require('os'), path = require('path'), M = path.join(__dirname, 'media');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'stagewall-slides-')), fx = path.join(T, 'effects.pptx'), py = (...a) => require('child_process').execFileSync('python3', a);
py(path.join(M, 'effects.py'), fx);
// slide 1 with a shape that has a round gradient, a table, and text from right to left; slide 2 with a picture in an old Windows format
const odd = path.join(T, 'odd.pptx'); py('-c', `
import zipfile,sys
z=zipfile.ZipFile(sys.argv[1]);o=zipfile.ZipFile(sys.argv[2],'w')
box=lambda i,x,y,w,h,g,f,t='':f'<p:sp><p:nvSpPr><p:cNvPr id="{i}" name="s{i}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm><a:prstGeom prst="{g}"><a:avLst/></a:prstGeom>{f}</p:spPr>{t}</p:sp>'
sol=lambda c:f'<a:solidFill><a:srgbClr val="{c}"/></a:solidFill>'
grad='<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FFFFFF"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path></a:gradFill>'
cell=lambda c:f'<a:tc><a:txBody><a:bodyPr/><a:p><a:endParaRPr sz="1000"/></a:p></a:txBody><a:tcPr>{sol(c)}</a:tcPr></a:tc>'
tbl='<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="93" name="t"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="6096000" y="0"/><a:ext cx="6096000" cy="1371600"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid><a:gridCol w="3048000"/><a:gridCol w="3048000"/></a:tblGrid><a:tr h="1371600">'+cell('00FF00')+cell('FFFF00')+'</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
ar='<p:txBody><a:bodyPr wrap="square"/><a:p><a:pPr algn="r" rtl="1"/><a:r><a:rPr lang="ar" sz="4000">'+sol('FFFFFF')+'</a:rPr><a:t>\\u0645\\u0631\\u062d\\u0628\\u0627</a:t></a:r></a:p></p:txBody>'
wmf='<p:pic><p:nvPicPr><p:cNvPr id="95" name="w"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rW"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
for f in z.namelist():
    b=z.read(f).decode('utf8','surrogateescape')
    if f=='ppt/slides/slide1.xml':b=b.replace('</p:spTree>',box(91,0,3429000,3429000,3429000,'ellipse',grad)+box(92,6096000,3429000,6096000,1371600,'rect',sol('202020'),ar)+tbl+'</p:spTree>')
    if f=='ppt/slides/slide2.xml':b=b.replace('</p:spTree>',wmf+'</p:spTree>')
    if f=='ppt/slides/_rels/slide2.xml.rels':b=b.replace('</Relationships>','<Relationship Id="rW" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/x.wmf"/></Relationships>')
    if f=='[Content_Types].xml':b=b.replace('<Default ','<Default Extension="wmf" ContentType="image/x-wmf"/><Default ',1)
    o.writestr(f,b.encode('utf8','surrogateescape'))
o.writestr('ppt/media/x.wmf',b'\\xd7\\xcd\\xc6\\x9a'+b'\\0'*60);o.close()`, path.join(M, 'slides.pptx'), odd);
(async () => {
  await H.screen(); H.launch(H.assemble('prod'), PROD); await H.ready(PROD); await until(() => inside(PROD, "return typeof fxDrawn==='function'"), 20000);
  await inside(PROD, `window.zzD=async b64=>{const q=await pptxSteps(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))]),()=>{});return {q,F:{q,S:q.scene,w:1280,h:720}}};
    window.zzN=[];dkNote=m=>zzN.push(m);window.zzP=(d,...L)=>{const c=new OffscreenCanvas(1280,720),g=c.getContext('2d');g.drawImage(d.bmp,d.x*1280,d.y*720,d.w*1280,d.h*720);return L.map(([x,y])=>[...g.getImageData(x,y,1,1).data])};return 1`);
  const b64 = (f) => fs.readFileSync(f).toString('base64');
  await inside(PROD, `window.O=await zzD('${b64(odd)}');window.O1=await fxDrawn(O.F,O.F.S[0],O.F.S[0].layers[0]);return 1`);
  const p = await inside(PROD, 'return O1&&zzP(O1,[180,540],[180,370],[5,365],[700,40],[1100,40],[640,150])'), near = (a, b, k = 12) => a && a.every((v, i) => Math.abs(v - b[i]) <= k);
  ok('a round gradient: white in the middle, blue at the side', p && near(p[0], [255, 255, 255, 255]) && p[1][2] === 255 && p[1][0] < 110, p); ok('nothing outside of the ellipse', near(p && p[2], [192, 0, 0, 255]), p && p[2]);
  ok('the cells of a table', near(p && p[3], [0, 255, 0, 255]) && near(p && p[4], [255, 255, 0, 255]), p);
  const ink = await inside(PROD, "const c=new OffscreenCanvas(1280,720),g=c.getContext('2d');g.drawImage(O1.bmp,0,0);const d=g.getImageData(640,360,640,144).data;let a=640,b=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>200){const x=i/4%640;a=Math.min(a,x);b=Math.max(b,x)}return [a,b]");
  ok('Arabic stands at the right side', ink[0] > 400 && ink[1] > 610 && ink[1] < 635, ink);
  ok('a picture it can\'t read: left to the presentation player, and the report says why', await inside(PROD, "return await fxDrawn(O.F,O.F.S[1],O.F.S[1].layers[0])===null&&zzN.length===1&&/slide 2: drawn by the presentation player.*WMF/.test(zzN[0])"), await inside(PROD, 'return zzN'));
  ok('without that player: the slide without that picture', await inside(PROD, "const d=await fxDrawn(O.F,O.F.S[1],O.F.S[1].layers[0],true);return d&&zzP(d,[1000,600])[0].join()==='0,160,0,255'"));
  const l = await inside(PROD, `const E=await zzD('${b64(fx)}');let n=0,none=0,big=0;for(const S of E.F.S)for(const l of S.layers){if(l.none||l.pic)continue;n++;const d=await fxDrawn(E.F,S,l);if(!d)none++;else if(!l.flat&&d.bmp){if(d.w>.6&&d.h>.6)big++}}return [n,none,big]`);
  ok('things that move alone: each by itself, cut to its size', l[0] > 6 && l[1] === 0 && l[2] === 0, l);
  // a slide with 120 shapes that have soft shadows, while the page counts how long it ever has to wait
  const W = await inside(PROD, `const q=O.q,Z=await zipRead(new Blob([q.data])),n=[...Z.keys()].find(k=>/slides\\/slide3\\.xml$/.test(k)),t=new TextDecoder().decode(await zipGet(Z.get(n))),sp=i=>'<p:sp><p:nvSpPr><p:cNvPr id="'+(500+i)+'" name="x"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="'+i%12*1e6+'" y="'+Math.floor(i/12)*6e5+'"/><a:ext cx="2400000" cy="1400000"/></a:xfrm><a:prstGeom prst="cloud"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="3366CC"/></a:solidFill><a:effectLst><a:outerShdw blurRad="300000" dist="50000" dir="2700000"><a:srgbClr val="000000"/></a:outerShdw></a:effectLst></p:spPr></p:sp>';
    Z.set(n,zipNew(new TextEncoder().encode(t.replace('</p:spTree>',Array.from({length:120},(_,i)=>sp(i)).join('')+'</p:spTree>'))));const F={q:{data:zipWrite(Z)},w:1920,h:1080};let worst=0,last=performance.now(),on=true;const tick=()=>{const t=performance.now();worst=Math.max(worst,t-last);last=t;if(on)setTimeout(tick,0)};tick();await fxDrawn(F,{num:1},{k:0,flat:true});worst=0;last=performance.now();const t0=performance.now(),r=await fxDrawn(F,{num:3},{k:2,flat:true});on=false;return [!!r&&!!r.bmp,Math.round(performance.now()-t0),Math.round(worst)]`);
  ok(`a heavy slide (${W[1]} ms) doesn't hold up the page and its videos (${W[2]} ms at most)`, W[0] && W[2] < Math.max(80, W[1] / 4), W);
  ok('a damaged file doesn\'t stop anything', await inside(PROD, 'return await fxDrawn({q:{data:new Uint8Array(99)},w:9,h:9},{num:1},{k:0})===null'));
  const tif = path.join(M, 'tiff'); for (const f of fs.readdirSync(tif)) { const q = await inside(PROD, `const m=await import('./slidetiff.mjs'),i=await m.drawTiff(Uint8Array.from(atob('${b64(path.join(tif, f))}'),c=>c.charCodeAt(0))),g=new OffscreenCanvas(48,32).getContext('2d');g.drawImage(i,0,0);return [[24,3],[10,20],[38,20]].map(([x,y])=>[...g.getImageData(x,y,1,1).data])`), fax = /fax/.test(f); ok('TIFF: ' + f, near(q[0], [255, 255, 255, 255], 6) && near(q[1], fax ? [0, 0, 0, 255] : [200, 30, 20, 255]) && near(q[2], fax ? [255, 255, 255, 255] : [20, 150, 60, 255]), q); }
  const names = 'curvedLeftArrow curvedUpArrow circularArrow irregularSeal2 ellipseRibbon gear6 funnel mathNotEqual actionButtonHome swooshArrow curvedConnector5'.split(' '); ok('the rarer shapes are there', (await inside(PROD, `const m=await import('./slideshapes.mjs');return ${JSON.stringify(names)}.filter(n=>{const s=m.shape(n,100,80,{});return !s||!s.paths.every(p=>p.pts.every(q=>q.every(Number.isFinite)))})`)).length === 0);
  await H.quit?.(); fs.rmSync(T, { recursive: true, force: true }); done('SlideWall');
})().catch((e) => { console.error(e); process.exit(1); });
