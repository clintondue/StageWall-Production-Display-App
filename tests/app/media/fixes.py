# fixes.py OUT: what PowerPoint writes for changing colours, triggers and trimmed videos, for tests/app/pptmore.test.js
import sys, os, zipfile, tempfile, re
here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'effects.py')).read().split('\nS = {')[0]
argv, sys.argv = sys.argv, [sys.argv[0], tempfile.mktemp()]; exec(src, globals()); o.close(); os.remove(sys.argv[1])
out = zipfile.ZipFile(argv[1], 'w', zipfile.ZIP_DEFLATED); R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
def clr(i, attr, to, dur=400, p=None, extra='', spc='rgb'): return f'<p:animClr clrSpc="{spc}" dir="cw">{beh(i, dur, attr, p, extra)}{to}</p:animClr>'
rgb = lambda c: f'<p:to><a:srgbClr val="{c}"/></p:to>'
def box(i, x, y, c, t='', **k): return sp(i, f'B{i}', x, y, .2, .2, c, t, **k)
def click(*e): return (0, [(0, list(e))])
def trigger(by, *pars): return f'<p:seq concurrent="1" nextAc="seek"><p:cTn id="{nid()}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="{by}"/></p:tgtEl></p:cond></p:stCondLst><p:childTnLst>' + ''.join(f'<p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="{nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{e}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>' for e in pars) + '</p:childTnLst></p:cTn></p:seq>'
def video(i, x, rel, trim): return f'<p:pic><p:nvPicPr><p:cNvPr id="{i}" name="V{i}"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="{rel}"/><p:extLst><p:ext uri="{{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}}"><p14:media xmlns:p14="{p14}" r:embed="{rel}">{trim}</p14:media></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill/><p:spPr><a:xfrm><a:off x="{int(x*W)}" y="{int(.3*H)}"/><a:ext cx="{int(.3*W)}" cy="{int(.4*H)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
t2 = timing([click(eff('entr', 10, 'clickEffect', vis(20) + filt(20, 'fade', 200)))])
toggle = trigger(22, f'<p:par><p:cTn id="{nid()}" presetID="2" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="togglePause"><p:cBhvr><p:cTn id="{nid()}" dur="1" fill="hold"/>{tgt(22)}</p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>')
t2 = t2.replace('</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>', '</p:seq>' + toggle + trigger(22, eff('entr', 10, 'clickEffect', vis(21) + filt(21, 'fade', 200))) + '</p:childTnLst></p:cTn></p:par></p:tnLst>')
S = {
 1: (box(10, .05, .1, 'FF0000') + box(11, .3, .1, 'FFFFFF', 'MMMM') + box(12, .55, .1, 'FF0000') + box(13, .05, .6, 'FF0000').replace('</a:solidFill></p:spPr>', '</a:solidFill><a:ln w="152400"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></p:spPr>') + sp(14, 'Lines', .3, .5, .4, .4, '', '', paras=['MMMM', 'MMMM']) + box(15, .75, .6, 'FF0000'), timing([
    click(eff('emph', 1, 'clickEffect', clr(10, 'fillcolor', rgb('0000FF'))), eff('emph', 3, 'withEffect', clr(11, 'style.color', rgb('00FF00'))), eff('emph', 21, 'withEffect', clr(12, 'fillcolor', '<p:by><p:hsl h="7200000" s="0" l="0"/></p:by>', spc='hsl')), eff('emph', 7, 'withEffect', clr(13, 'stroke.color', rgb('0000FF')))),
    click(eff('emph', 1, 'clickEffect', clr(10, 'fillcolor', rgb('00FF00'))), eff('emph', 3, 'withEffect', clr(14, 'style.color', rgb('FF0000'), p=1)), eff('emph', 27, 'withEffect', clr(15, 'fillcolor', rgb('0000FF'), extra=' autoRev="1"')))])),
 2: (box(20, .05, .1, 'FF0000') + box(21, .4, .1, '0000FF') + box(22, .7, .1, '808080', 'Button'), t2),
 3: (video(30, .1, 'rA', '<p14:trim st="1000" end="2s"/>') + video(31, .6, 'rB', '<p14:trim st="1000" end="2000.0"/>'), ''),
}
for f in z.namelist():
    b = z.read(f); m = re.match(r'ppt/slides/(_rels/)?slide(\d)\.xml(\.rels)?$', f); k = int(m.group(2)) if m else 0
    if m and not m.group(1) and k in S:
        s = re.sub(r'<p:sp>.*</p:sp>|<p:transition[^>]*/>|<p:transition.*?</p:transition>|<p:timing>.*?</p:timing>', '', b.decode(), flags=re.S).replace('</p:spTree>', S[k][0] + '</p:spTree>')
        b = re.sub(r'<p:bg>.*?</p:bg>', '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>', s, flags=re.S).replace('</p:sld>', S[k][1] + '</p:sld>').encode()
    if m and m.group(1) and k == 3: b = b.replace(b'</Relationships>', f'<Relationship Id="rA" Type="{R}/video" Target="../media/a.webm"/><Relationship Id="rB" Type="{R}/video" Target="../media/b.mov"/></Relationships>'.encode())
    if f == '[Content_Types].xml': b = b.replace(b'<Default ', b'<Default Extension="mov" ContentType="video/quicktime"/><Default Extension="webm" ContentType="video/webm"/><Default ', 1)
    out.writestr(f, b)
out.write(os.path.join(here, 'seconds.webm'), 'ppt/media/a.webm'); out.write(os.path.join(here, 'seconds.mov'), 'ppt/media/b.mov'); out.close()
