"""Local RTFA continuity renderer. Requires Pillow and system timezone data."""
import datetime as dt
import math
import os
from pathlib import Path
import re
from zoneinfo import ZoneInfo
from PIL import Image, ImageDraw, ImageFont, ImageOps

SIZE=(1280,720)
def asset(branding, key, directory):
    name=branding.get(key,"")
    if isinstance(name,str) and re.fullmatch(r"[a-f0-9]{32}\.(png|jpg|webp|mp3|wav|ogg)",name):
        p=directory/name
        if p.is_file():return p
    return None

def font(size,family="eurostile"):
    if family=="eurostile":
        custom=os.environ.get("RTFA_EUROSTILE_FONT")
        if custom:
            return ImageFont.truetype(custom,size)
        family="sans-serif"
    names={"serif":["DejaVuSerif.ttf","times.ttf"],"monospace":["DejaVuSansMono.ttf","consola.ttf"],"sans-serif":["DejaVuSans.ttf","arial.ttf"]}
    for name in names.get(family,names["sans-serif"]):
        try:return ImageFont.truetype(name,size)
        except OSError:pass
    return ImageFont.load_default(size=size)

def color(b,key,default):
    value=b.get(key,default)
    return value if isinstance(value,str) and re.fullmatch(r"#[a-fA-F0-9]{6}",value) else default

def background(b,key,directory):
    p=asset(b,key,directory)
    if p:return ImageOps.fit(Image.open(p).convert("RGB"),SIZE)
    return Image.new("RGB",SIZE,color(b,"continuityBg","#141b35"))

def logo_layer(b,directory):
    im=Image.new("RGBA",SIZE)
    p=asset(b,"logoImage",directory)
    if p:
        logo=Image.open(p).convert("RGBA")
        logo.thumbnail((int(1280*max(5,min(25,int(b.get("width",12))))/100),180))
    else:
        label=str(b.get("logo","1"))[:24]
        logo=Image.new("RGBA",(420,90))
        d=ImageDraw.Draw(logo);d.text((5,5),label,font=font(58),fill="white",stroke_width=2,stroke_fill="#222222")
        box=logo.getbbox()
        if not box:return im
        logo=logo.crop(box)
    pos=b.get("position","top-right")
    x=51 if pos.endswith("left") else 1280-51-logo.width
    y=29 if pos.startswith("top") else 720-29-logo.height
    im.alpha_composite(logo,(x,y))
    return im

def clock_frame(b,directory,t):
    im=background(b,"clockBackground",directory);d=ImageDraw.Draw(im)
    fg=color(b,"clockColor","#ebebeb");accent=color(b,"clockAccent","#b53838")
    cx,cy=640,340;r=int(720*max(50,min(85,int(b.get("clockSize",85))))/200)
    def xy(a,dist):return (cx+math.sin(a)*dist,cy-math.cos(a)*dist)
    d.ellipse((cx-r,cy-r,cx+r,cy+r),outline=fg,width=2)
    for i in range(60):
        a=i*math.tau/60;d.line([xy(a,r-5),xy(a,r-(28 if i%5==0 else 13))],fill=fg,width=4 if i%5==0 else 1)
    style=b.get("clockStyle","classic")
    if style!="minimal":
        for i in range(1,13):
            if style=="numbers" or i%3==0:
                d.text(xy(i*math.tau/12,r-62),str(i),font=font(32),fill=fg,anchor="mm")
    now=dt.datetime.fromtimestamp(t,ZoneInfo("Europe/Paris"))
    h,m,s=now.hour,now.minute,now.second
    for value,period,length,width,fill in [(h+m/60+s/3600,12,.54,12,fg),(m+s/60,60,.79,7,fg),(s,60,.91,3,accent)]:
        d.line([(cx,cy),xy(value*math.tau/period,r*length)],fill=fill,width=width)
    d.ellipse((cx-7,cy-7,cx+7,cy+7),fill=accent)
    d.text((640,690),"LA PREMIÈRE",font=font(25),fill=fg,anchor="mm")
    return im

def guide_state(elapsed,length,total):
    t=max(0,min(1,elapsed/max(1,length)))
    def smooth(x):
        x=max(0,min(1,x));return x*x*(3-2*x)
    move=smooth((t-.18)/.12);out=smooth((t-.74)/.12)
    pages=max(1,math.ceil(total/7));progress=max(0,min(1,(t-.32)/.39))*pages
    page=min(pages-1,math.floor(progress));n=min(7,max(0,total-page*7))
    return dict(corner=move*(1-out),logoOpacity=smooth(t/.07)*(1-smooth((t-.97)/.03)),heading=move*(1-out),page=page,count=min(n,math.floor((progress-page)*n*1.6)+1) if n else 0,rowsOpacity=smooth((t-.30)/.04)*(1-smooth((t-.71)/.04)),outro=smooth((t-.85)/.05)*(1-smooth((t-.97)/.03)))

def guide_frame(b,directory,entry,elapsed):
    im=background(b,"guideBackground",directory).convert("RGBA")
    fg=color(b,"guideColor","#ffffff");family=b.get("guideFont","eurostile")
    lines=entry.get("lines",[]);state=guide_state(elapsed,float(entry["duration"]),len(lines))
    overlay=Image.new("RGBA",SIZE);d=ImageDraw.Draw(overlay)
    def ink(alpha):
        return tuple(bytes.fromhex(fg[1:]))+(round(255*alpha),)
    p=asset(b,"guideLogoMono",directory) if state["outro"]>0 else None
    p=p or asset(b,"logoImage",directory)
    if p:
        logo=Image.open(p).convert("RGBA");c=state["corner"]
        logo.thumbnail((round(1280*(.46-.27*c)),418))
        logo.putalpha(logo.getchannel("A").point(lambda x:round(x*state["logoOpacity"])))
        x=round(1280*(.5-.36*c)-logo.width/2);y=round(720*(.48-.34*c)-logo.height/2)
        overlay.alpha_composite(logo,(x,y))
    for i,title in enumerate(["LES PROGRAMMES","DE LA JOURNÉE"]):
        d.text((806,49+i*60),title,font=font(44,family),fill=ink(state["heading"]),anchor="mm")
    size=int(39*max(80,min(130,int(b.get("guideSize",100))))/100)
    for i,line in enumerate(lines[state["page"]*7:state["page"]*7+state["count"]]):
        y=234+i*67;f=font(size,family)
        d.text((64,y),str(line["time"]).replace(":","H")+" :",font=f,fill=ink(state["rowsOpacity"]),anchor="lm")
        title=str(line["title"]).upper()
        while len(title)>1 and d.textlength(title,font=f)>865:title=title[:-1]
        if title!=str(line["title"]).upper():title=title[:-1]+"…"
        d.text((340,y),title,font=f,fill=ink(state["rowsOpacity"]),anchor="lm")
    d.text((640,642),"BONNE SOIRÉE",font=font(51,family),fill=ink(state["outro"]),anchor="mm")
    return Image.alpha_composite(im,overlay).convert("RGB")

def music_frame(b,directory,title):
    im=background(b,"guideBackground",directory);d=ImageDraw.Draw(im)
    d.ellipse((515,100,765,350),fill="#182231",outline="#d6b66e",width=4)
    for radius in range(20,120,12):d.ellipse((640-radius,225-radius,640+radius,225+radius),outline="#354353",width=2)
    d.text((640,225),"♪",font=font(80),fill="#d6b66e",anchor="mm")
    d.text((640,415),"LA PREMIÈRE · MUSIQUE",font=font(30),fill="#d6b66e",anchor="mm")
    title=str(title)
    while title and d.textlength(title,font=font(34))>1150:title=title[:-1]
    d.text((640,490),title,font=font(34),fill="white",anchor="mm")
    return im
