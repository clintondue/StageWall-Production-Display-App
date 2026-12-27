# effects.py OUT: a PowerPoint file with animations and transitions written the way PowerPoint writes them, for tests/app/effects.test.js
import zipfile, re, sys, os
src = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slides.pptx'); z = zipfile.ZipFile(src); o = zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED)
W, H = 12192000, 6858000; ids = [100]
def nid(): ids[0] += 1; return ids[0]
def sp(i, name, x, y, w, h, col, text='', geom='rect', rot=0, paras=None):
    ps = ''.join('<a:p><a:r><a:rPr sz="2800"/><a:t>%s</a:t></a:r></a:p>' % t for t in (paras or [text]))
    return f'<p:sp><p:nvSpPr><p:cNvPr id="{i}" name="{name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="{rot*60000}"><a:off x="{int(x*W)}" y="{int(y*H)}"/><a:ext cx="{int(w*W)}" cy="{int(h*H)}"/></a:xfrm><a:prstGeom prst="{geom}"><a:avLst/></a:prstGeom>{"<a:solidFill><a:srgbClr val=%r/></a:solidFill>" % col if col else "<a:noFill/>"}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/>{ps}</p:txBody></p:sp>'.replace("'", '"')
def tgt(i, p=None): return f'<p:tgtEl><p:spTgt spid="{i}">' + (f'<p:txEl><p:pRg st="{p}" end="{p}"/></p:txEl>' if p is not None else '') + '</p:spTgt></p:tgtEl>'
def beh(i, dur, attr='', p=None, extra=''): return f'<p:cBhvr additive="base"><p:cTn id="{nid()}" dur="{dur}" fill="hold"{extra}/>{tgt(i,p)}' + (f'<p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst>' if attr else '') + '</p:cBhvr>'
def vis(i, v='visible', p=None, at=0): return f'<p:set><p:cBhvr><p:cTn id="{nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="{at}"/></p:stCondLst></p:cTn>{tgt(i,p)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="{v}"/></p:to></p:set>'
def anim(i, attr, a, b, dur, p=None): return f'<p:anim calcmode="lin" valueType="num">{beh(i,dur,attr,p)}<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{a}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="{b}"/></p:val></p:tav></p:tavLst></p:anim>'
def filt(i, f, dur, t='in', p=None): return f'<p:animEffect transition="{t}" filter="{f}">{beh(i,dur,"",p)}</p:animEffect>'
def eff(cls, preset, node, body, delay=0, extra=''): return f'<p:par><p:cTn id="{nid()}" presetID="{preset}" presetClass="{cls}" presetSubtype="0" fill="hold" nodeType="{node}"{extra}><p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{body}</p:childTnLst></p:cTn></p:par>'
# clicks: a list of clicks, each a list of (start in ms, [effects]); a first click of None starts with the slide
def timing(clicks):
    R = ''
    for auto, g in clicks:
        inner = ''.join(f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="{t}"/></p:stCondLst><p:childTnLst>{"".join(e)}</p:childTnLst></p:cTn></p:par>' for t, e in g)
        R += f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>{"<p:cond evt=%s delay=%s><p:tn val=%s/></p:cond>" % (chr(34)+"onBegin"+chr(34), chr(34)+"0"+chr(34), chr(34)+"2"+chr(34)) if auto else ""}</p:stCondLst><p:childTnLst>{inner}</p:childTnLst></p:cTn></p:par>'
    return f'<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{R}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'
p14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main'; p159 = 'http://schemas.microsoft.com/office/powerpoint/2015/09/main'
def tr(x, ms=1000, adv='', ns='p14'): return f'<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="{p14}" xmlns:p159="{p159}" Requires="{ns}"><p:transition spd="slow" p14:dur="{ms}"{adv}>{x}</p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"{adv}><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>'
S = {
 1: (sp(10,'Fly',.05,.1,.2,.2,'C00000','Fly') + sp(11,'Zoom',.3,.1,.2,.2,'00A000','Zoom') + sp(12,'Turn',.55,.1,.2,.2,'0040C0','Turn') + sp(13,'Auto',.05,.6,.2,.2,'E0A000','Auto') + sp(14,'Wheel',.75,.6,.2,.3,'8000A0','Wheel','ellipse'), '',
   [(1, [(300, [eff('entr',2,'afterEffect', vis(13)+anim(13,'ppt_x','0-#ppt_w/2','#ppt_x',600)+anim(13,'ppt_y','#ppt_y','#ppt_y',600))])]),
    (0, [(0, [eff('entr',2,'clickEffect', vis(10)+anim(10,'ppt_x','#ppt_x','#ppt_x',1000)+anim(10,'ppt_y','1+#ppt_h/2','#ppt_y',1000))]), (1000, [eff('entr',23,'afterEffect', vis(11)+anim(11,'ppt_w','0','#ppt_w',600)+anim(11,'ppt_h','0','#ppt_h',600)+filt(11,'fade',600))])]),
    (0, [(0, [eff('entr',31,'clickEffect', vis(12)+anim(12,'ppt_w','0','#ppt_w',1000)+anim(12,'ppt_h','0','#ppt_h',1000)+anim(12,'style.rotation','90','0',1000)+filt(12,'fade',1000)), eff('entr',21,'withEffect', vis(14)+filt(14,'wheel(1)',1000))])])]),
 2: (sp(10,'Spin',.1,.15,.15,.25,'C00000','Spin') + sp(11,'Grow',.42,.15,.15,.25,'00A000','Grow') + sp(12,'Path',.1,.6,.15,.25,'0040C0','Path') + sp(13,'Out',.75,.15,.15,.25,'E0A000','Out'), tr('<p14:prism/>',1000),
   [(0, [(0, [eff('emph',8,'clickEffect', f'<p:animRot by="5400000">{beh(10,1000,"r")}</p:animRot>'), eff('emph',6,'withEffect', f'<p:animScale>{beh(11,1000)}<p:by x="150000" y="150000"/></p:animScale>')])]),
    (0, [(0, [eff('path',0,'clickEffect', f'<p:animMotion origin="layout" path="M 0 0 L 0.5 0 E" pathEditMode="relative">{beh(12,1000,"ppt_x")}</p:animMotion>')])]),
    (0, [(0, [eff('exit',2,'clickEffect', anim(13,'ppt_x','ppt_x','1+ppt_w/2',800)+vis(13,'hidden',None,799))])])]),
 3: (sp(10,'Bullets',.1,.1,.6,.5,'','', paras=['First line','Second line','Third line']) + sp(20,'!!Logo',.05,.7,.1,.2,'C00000','Logo') + sp(21,'Old',.7,.7,.2,.2,'808080','Old'), tr('<p:push dir="u"/>',800),
   [(0, [(0, [eff('entr',22,'clickEffect', vis(10,'visible',k)+filt(10,'wipe(left)',500,'in',k))])]) for k in range(3)]),
 4: (sp(20,'!!Logo',.45,.3,.4,.5,'C00000','Logo') + sp(22,'New',.05,.1,.2,.2,'0040C0','New'), tr('<p159:morph option="byObject"/>',1000,ns='p159'), None),
}
for f in z.namelist():
    b = z.read(f); m = re.match(r'ppt/slides/slide(\d)\.xml$', f)
    if m:
        body, t, c = S[int(m.group(1))]; s = b.decode(); s = re.sub(r'<p:sp>.*</p:sp>', '', s, flags=re.S); s = re.sub(r'<p:transition[^>]*/>|<p:transition.*?</p:transition>|<p:timing>.*?</p:timing>', '', s, flags=re.S); s = s.replace('</p:spTree>', body + '</p:spTree>')
        s = re.sub(r'<p:bg>.*?</p:bg>', '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="%s"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' % ('FFFFFF' if int(m.group(1)) % 2 else 'E0F0FF'), s, flags=re.S)
        s = s.replace('</p:sld>', t + (timing(c) if c else '') + '</p:sld>'); b = s.encode()
    o.writestr(f, b)
o.close()
