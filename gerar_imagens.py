# Gera os ícones e a miniatura para WhatsApp (og 1200x630). Rodar: python gerar_imagens.py
from PIL import Image, ImageDraw, ImageFont
BG=(11,13,16); AC=(255,176,32); TX=(242,244,247); TX2=(154,164,178)
def mira(d, cx, cy, r, w):
    d.ellipse([cx-r,cy-r,cx+r,cy+r], outline=AC, width=w)
    g=int(r*0.45)
    for a,b,c,e in [(cx,cy-2.2*r,cx,cy-r+g),(cx,cy+r-g,cx,cy+2.2*r),(cx-2.2*r,cy,cx-r+g,cy),(cx+r-g,cy,cx+2.2*r,cy)]:
        d.line([a,b,c,e], fill=AC, width=w)
    d.ellipse([cx-w,cy-w,cx+w,cy+w], fill=AC)
def icone(n):
    s=4; im=Image.new('RGB',(n*s,n*s),BG); d=ImageDraw.Draw(im)
    mira(d, n*s/2, n*s/2, n*s*0.2, int(n*s*0.035))
    im.resize((n,n), Image.LANCZOS).save(f'icon-{n}.png')
icone(180); icone(512)
def fonte(t, bold=True):
    for f in (['C:/Windows/Fonts/segoeuib.ttf'] if bold else ['C:/Windows/Fonts/segoeui.ttf']):
        try: return ImageFont.truetype(f, t)
        except OSError: pass
    return ImageFont.load_default()
W,H=1200,630; s=2
im=Image.new('RGB',(W*s,H*s),BG); d=ImageDraw.Draw(im)
mira(d, 930*s, 315*s, 95*s, 9*s)
d.line([930*s,315*s,1180*s,40*s], fill=AC, width=4*s)
d.text((80*s,170*s),'Telêmetro', font=fonte(104*s), fill=TX)
d.text((80*s,290*s),'da Janela', font=fonte(104*s), fill=TX)
d.text((84*s,440*s),'Mire com a câmera. Ache no mapa. Leia a distância.', font=fonte(34*s,False), fill=TX2)
im.resize((W,H), Image.LANCZOS).save('og-telemetro-v1.png')
print('ok')
