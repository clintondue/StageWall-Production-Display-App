# letters.py OUT: text that comes letter by letter, word by word and line by line, and a picture of more than 3 MB, for tests/app/letters.test.js
import os, sys, struct
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'effects.py')).read().split("\nS = {")[0].replace("__file__", repr(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'x'))))
def it(e, type, inner): return e.replace('<p:childTnLst>', f'<p:iterate type="{type}"{inner}</p:iterate><p:childTnLst>', 1)
body = sp(10, 'Typed', .05, .05, .9, 0, '', 'ABCDEFGHIJ') + sp(11, 'Words', .05, .3, .9, .1, '', 'one two three four five') + sp(12, 'Lines', .05, .45, .5, .3, '', paras=['first line', 'second line', 'third line']) + sp(13, 'Box', .6, .5, .3, .2, 'FFC000', 'in a box') \
  + '<p:pic><p:nvPicPr><p:cNvPr id="14" name="big"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rB"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="%d" y="%d"/><a:ext cx="%d" cy="%d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>' % (W * .05, H * .8, W * .9, H * .15)
body = body.replace('<a:bodyPr/>', '<a:bodyPr wrap="none" lIns="0" tIns="0"/>')
C = [(0, [(0, [it(eff('entr', 1, 'clickEffect', vis(10)), 'lt', ' kn="=1000/f/0.01">')])]),
     (0, [(0, [it(eff('entr', 10, 'clickEffect', vis(11) + filt(11, 'fade', 500)), 'wd', '><p:tmPct val="100000"/>')])]),
     (0, [(0, [it(eff('entr', 10, 'clickEffect', vis(12) + filt(12, 'fade', 900)), 'ln', ' kn="=900/b/0.3">')])]),
     (0, [(0, [it(eff('entr', 10, 'clickEffect', vis(13) + filt(13, 'fade', 500)), 'lt', '><p:tmAbs val="100"/>')])])]
w, h = 1200, 1000; bmp = b'BM' + struct.pack('<IHHIIiiHHIIiiII', 54 + w * h * 3, 0, 0, 54, 40, w, h, 1, 24, 0, w * h * 3, 0, 0, 0, 0) + b'\x00\xa0\x00' * (w * h)
for f in z.namelist():
    b = z.read(f)
    if f == 'ppt/slides/slide1.xml':
        s = re.sub(r'<p:timing>.*?</p:timing>', '', re.sub(r'<p:sp>.*</p:sp>', '', b.decode(), flags=re.S), flags=re.S).replace('</p:spTree>', body + '</p:spTree>')
        s = re.sub(r'<p:bg>.*?</p:bg>', '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>', s, flags=re.S); b = s.replace('</p:sld>', timing(C) + '</p:sld>').encode()
    if f == 'ppt/slides/_rels/slide1.xml.rels': b = b.replace(b'</Relationships>', b'<Relationship Id="rB" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/big.bmp"/></Relationships>')
    if f == '[Content_Types].xml': b = b.replace(b'<Default ', b'<Default Extension="bmp" ContentType="image/bmp"/><Default ', 1)
    o.writestr(f, b)
o.writestr('ppt/media/big.bmp', bmp, zipfile.ZIP_STORED); o.close()
