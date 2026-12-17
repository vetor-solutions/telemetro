# Ícone (estilo iOS) e miniatura para WhatsApp. Rodar: python gerar_imagens.py
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math
AM=(255,214,10); VE=(48,209,88)
def fundo(w,h):
    im=Image.new('RGB',(w,h)); px=im.load()
    for y in range(h):
        t=y/(h-1)
        c=tuple(int(a+(b-a)*t) for a,b in zip((34,44,58),(6,8,12)))
        for x in range(w): px[x,y]=c
    return im
def mira(im,cx,cy,r,esc):
    brilho=Image.new('L',im.size,0); g=ImageDraw.Draw(brilho)
    g.ellipse([cx-r*0.18,cy-r*0.18,cx+r*0.18,cy+r*0.18],fill=255)
    brilho=brilho.filter(ImageFilter.GaussianBlur(r*0.25))
    im.paste(Image.new('RGB',im.size,AM),(0,0),brilho.point(lambda v:int(v*0.55)))
    d=ImageDraw.Draw(im); w=max(2,int(r*0.055))
    d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=(255,255,255),width=w)
    for a in range(0,360,90):
        x1=cx+math.cos(math.radians(a))*r*0.72; y1=cy+math.sin(math.radians(a))*r*0.72
        x2=cx+math.cos(math.radians(a))*r*1.28; y2=cy+math.sin(math.radians(a))*r*1.28
        d.line([x1,y1,x2,y2],fill=(255,255,255),width=w)
    for a in range(0,360,30):
        if a%90==0: continue
        x1=cx+math.cos(math.radians(a))*r*0.9; y1=cy+math.sin(math.radians(a))*r*0.9
        x2=cx+math.cos(math.radians(a))*r; y2=cy+math.sin(math.radians(a))*r
        d.line([x1,y1,x2,y2],fill=(255,255,255,),width=max(1,w//2))
    k=r*0.13; d.ellipse([cx-k,cy-k,cx+k,cy+k],fill=AM)
def icone(n):
    s=4; N=n*s; im=fundo(N,N)
    d=ImageDraw.Draw(im)
    # horizonte discreto
    d.line([0,N*0.62,N,N*0.62],fill=(70,84,100),width=max(1,N//180))
    mira(im,N/2,N*0.47,N*0.27,s)
    im.resize((n,n),Image.LANCZOS).save(f'icon-{n}.png')
icone(180); icone(512); icone(1024)
def f(t,peso='b'):
    nomes={'b':['C:/Windows/Fonts/segoeuib.ttf'],'s':['C:/Windows/Fonts/seguisb.ttf','C:/Windows/Fonts/segoeuib.ttf'],'r':['C:/Windows/Fonts/segoeui.ttf']}[peso]
    for x in nomes:
        try: return ImageFont.truetype(x,t)
        except OSError: pass
W,H,s=1200,630,2
im=fundo(W*s,H*s)
ic=Image.open('icon-1024.png').resize((300*s,300*s),Image.LANCZOS)
m=Image.new('L',ic.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,ic.size[0]-1,ic.size[1]-1],radius=int(300*s*0.2237),fill=255)
sombra=Image.new('L',im.size,0); ImageDraw.Draw(sombra).rounded_rectangle([90*s,175*s+18*s,390*s,475*s+18*s],radius=67*s,fill=160)
im.paste((0,0,0),(0,0),sombra.filter(ImageFilter.GaussianBlur(30*s)))
im.paste(ic,(90*s,165*s),m)
d=ImageDraw.Draw(im)
d.text((470*s,190*s),'Telêmetro',font=f(110*s),fill=(255,255,255))
d.text((474*s,330*s),'A distância do que você vê.',font=f(44*s,'s'),fill=(235,235,245))
d.text((474*s,400*s),'Câmera, bússola e mapa de satélite.',font=f(34*s,'r'),fill=(152,152,160))
d.text((474*s,470*s),'vetorsolutions.dev.br/telemetro',font=f(28*s,'s'),fill=AM)
im.resize((W,H),Image.LANCZOS).save('og-telemetro-v2.png')
print('ok')
