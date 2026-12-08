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

def guide_frame(b,directory,entry,elapsed):
    im=background(b,"guideBackground",directory);d=ImageDraw.Draw(im)
    fg=color(b,"guideColor","#ffffff");accent=color(b,"guideAccent","#f2d89b")
    family=b.get("guideFont","eurostile");size=int(32*max(80,min(130,int(b.get("guideSize",100))))/100)
    d.text((640,78),"AU PROGRAMME AUJOURD’HUI",font=font(39,family),fill=accent,anchor="mm")
    d.line((100,119,1180,119),fill=accent,width=2)
    lines=entry.get("lines",[])
    count=min(len(lines),int(elapsed/max(.5,(float(entry["duration"])-2)/max(1,len(lines))))+1)
    page=max(0,count-1)//7
    for i,line in enumerate(lines[page*7:count]):
        y=165+i*72
        d.text((285,y),str(line["time"]),font=font(size,family),fill=accent,anchor="rm")
        title=str(line["title"])
        while title and d.textlength(title,font=font(size,family))>835:title=title[:-1]
        if title!=line["title"]:title=title[:-1]+"…"
        d.text((330,y),title,font=font(size,family),fill=fg,anchor="lm")
    return im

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
