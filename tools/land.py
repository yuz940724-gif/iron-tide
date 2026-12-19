"""Standalone terrain and stage-prop builder. Python 3.9+, Pillow >=10, NumPy >=1.23.

Run python3 tools/land.py at the project root. No external images required.
The default command regenerates all ten files in art/land and validates them.
For selected assets use 0, 1, 2, props, manifest, thumb and/or check as arguments.
Tested with Python 3.9.6, Pillow 11.3.0 and NumPy 2.0.2.

The ground plane is 4800 by 5760 world units. Elevation is represented by
vertical offsets in the 4800 by 2880 background. Terrain manifests record
projected screen coordinates. Texture rectangles and anchors use atlas pixels.
"""
from math import cos,sin,pi,sqrt,ceil,floor
from pathlib import Path
import json, sys, random
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageChops
OUT=Path(__file__).resolve().parent.parent/'art'/'land'
OUT.mkdir(exist_ok=True, parents=True)
W,H=4800,2880
BRIDGES=[[(1100,172),(2400,196),(3700,172)],[(1390,196),(3420,196)],[(790,160),(2260,188),(4070,160)]]
def smooth(t): return t*t*(3-2*t)
def sat(t): return np.clip(t,0,1)
def cf(rgb,f): return tuple(max(0,min(255,int(s*f+.5))) for s in rgb)
def geography(m):
    xs=np.arange(W)
    rng=np.random.default_rng(244+m)
    def trace(stops):
        v=np.array(stops,dtype=np.float32)
        t=xs*(len(stops)-1)/W
        j=np.floor(t).astype(np.int32)
        u=smooth(t-j)
        return v[j]+(v[j+1]-v[j])*u
    center=trace([[1310,1428,1510,1390,1560,1445,1368],
                  [1580,1420,1230,1720,1370,1460,1250],
                  [1360,1446,1620,1360,1290,1444,1520]][m])
    width=trace([[205,232,200,243,180,234,207],
                 [165,224,196,219,182,232,197],
                 [246,231,175,190,200,229,170]][m])
    a=[]
    influence=np.ones(W)
    for b,bw in BRIDGES[m]: influence*=.08+.92*smooth(sat((np.abs(xs-b)-bw*.6)/142))
    for sign in [-1,1]:
        rough=0
        for scale,amt in [(383,27),(177,20),(93,11),(48,7),(25,4.4),(11,3),(6,1.8),(3,1.2),(1,.9)]:
            rough+=trace(rng.uniform(-amt,amt,ceil(W/scale)+1))
        raw=center+width*sign+rough*influence
        for b,bw in BRIDGES[m]:
            raw+=(raw[b]-raw)*(1-smooth(sat((np.abs(xs-b)-bw*.55)/105)))
        for b,target in [(4000,1212),(800,1668)]:
            if (sign<0)==(b==4000):raw+=(target-raw[b])*(1-smooth(sat((np.abs(xs-b)-80)/265)))
        a.append(raw.round().astype(np.int32).tolist())
    return dict(top=a[0],bottom=a[1],bridges=[dict(x=x,w=w) for x,w in BRIDGES[m]])

STAGES=[geography(m) for m in range(3)]

def roads(m):
    s=STAGES[m]
    # Physical coordinates are screen X and twice screen Y.
    def extend(x):
        return [(x,s['bottom'][x]+8),(x,s['top'][x]-8)]
    corners=[
        [
        [(-220,2640),(320,2380),(785,2130),(1060,1900),(1100,1740),*extend(1100),(1100,1020),(940,822),(432,530),(-146,385)],
        [(1370,-155),(1760,416),(2170,690),(2390,960),*extend(2400)[::-1],(2410,1830),(2540,1990),(3250,2430),(3440,2670),(3450,3090)],
        [(5012,420),(4450,580),(4020,750),(3730,969),(3700,1090),*extend(3700)[::-1],(3700,1920),(3830,2090),(4370,2350),(4960,2440)],
        [(779,2130),(1300,2145),(1850,2025),(2280,2011),(2540,1990)],
        [(4020,750),(3380,730),(2900,850),(2440,804),(2170,690)],
        [(939,823),(1180,715),(1530,544),(1760,416)],
        [(3260,2430),(3600,2265),(3830,2090)]],
        [
        [(-150,2330),(500,2180),(876,2050),(1350,1720),*extend(1390),(1390,875),(1120,495),(1130,-100)],
        [(5010,540),(4490,606),(4010,746),(3500,1000),*extend(3420)[::-1],(3390,2050),(3710,2350),(3860,3070)],
        [(1120,495),(1790,520),(2340,805),(2730,906),(3500,1000)],
        [(876,2050),(1700,2200),(2310,2380),(3060,2220),(3390,2050)],
        [(2340,805),(2650,492),(2750,-100)],
        [(2310,2380),(2380,2660),(2640,3100)],
        [(-210,720),(480,716),(1120,495)],
        [(3710,2350),(4300,2140),(4810,2000)]],
        [
        [(-150,2610),(420,2290),(770,2040),*extend(790),(780,850),(460,576),(20,-80)],
        [(2420,-200),(2710,290),(2380,720),(2260,952),*extend(2260)[::-1],(2270,2020),(2030,2320),(1600,2500),(1220,3060)],
        [(5090,380),(4540,530),(4095,798),*extend(4070)[::-1],(4090,1970),(4280,2430),(4480,3120)],
        [(770,2040),(1140,2280),(1740,2360),(2030,2320)],
        [(4095,798),(3740,665),(3150,367),(2710,290)],
        [(780,850),(1220,714),(1760,648),(2380,720)],
        [(2270,2020),(2930,2140),(3440,2110),(4090,1970)]]][m]
    def curve(p):
        p=[p[0]]+p+[p[-1]]
        pts=[]
        for i in range(len(p)-3):
            for t in np.linspace(0,1,42,endpoint=False):
                q=[]
                for a,b,c,d in zip(*p[i:i+4]):
                    q.append(int(b+(c-a)*.5*t+(2*a-5*b+4*c-d)*.5*t*t+(-a+3*b-3*c+d)*.5*t*t*t))
                pts.append(tuple(q))
        return pts+[p[-1]]
    # Intensity-profile strokes in an unprojected workspace provide rounded shoulders and paired ruts.
    surface=Image.new('L',(W,H*2))
    gouge=Image.new('L',(W,H*2))
    for i,p in enumerate(corners):
        work=Image.new('L',surface.size)
        wheel=Image.new('L',work.size)
        pts=curve([(x,2*y) for x,y in p])
        broad=i<len(s['bridges'])
        profile=[(154,24),(143,55),(134,105),(128,154),(123,190),(118,215),(113,235),(90,245),(56,193),(43,210),(22,239),(12,215),(4,180)]
        for r,k in profile:
            ImageDraw.Draw(work).line(pts,fill=k,width=r if broad else int(r*.67),joint='curve')
        for r,k in [(104,125),(96,207),(86,7),(29,72),(23,192),(14,12)]:
            ImageDraw.Draw(wheel).line(pts,fill=k,width=r if broad else int(r*.67),joint='curve')
        gouge=ImageChops.lighter(gouge,wheel)
        surface=ImageChops.lighter(surface,work)
    return [im.resize((W,H),Image.Resampling.BILINEAR) for im in (surface,gouge)]

def manifest():
    # At 24x24 screen pixels per cell the occupancy map keeps runtime decor off the road shoulders.
    for m,s in enumerate(STAGES):
        thumb=roads(m)[0].resize((W//24,H//24),Image.Resampling.BOX)
        bits=(np.asarray(thumb)>21).astype(np.uint8)+48
        s['roads']=[row.tobytes().decode('ascii') for row in bits]
    path=OUT/'manifest.json'
    path.with_suffix('.tmp').write_text(json.dumps(STAGES,separators=(',',':'))+'\n')
    path.with_suffix('.tmp').replace(path)

class Multi:
    def __init__(self,seed):
        self.seed=seed
        self.bank={}
    def __call__(self,k,cell,sy=None):
        if k not in self.bank:
            rng=np.random.default_rng(self.seed+k)
            a=rng.standard_normal((ceil(H/(sy or (cell*.57)))+3,ceil(W/cell)+3),dtype=np.float32)
            self.bank[k]=Image.fromarray(a)
        im=self.bank[k]
        w,h=im.size
        box=(1,1+(h-3)*self.y0/H,w-2,1+(h-3)*self.y1/H)
        return np.asarray(im.resize((W,self.y1-self.y0),Image.Resampling.BICUBIC,box))
def field(m):
    print('Painting terrain',m,flush=True)
    s=STAGES[m]
    top=np.array(s['top'],np.float32)
    bottom=np.array(s['bottom'],np.float32)
    noise=Multi(579+225*m)
    base=Image.new("RGB",(W,H))
    road,rut=roads(m)
    rng=np.random.default_rng(556300+m*400)
    palette=[
       ((76,113,55),(154,164,82),(188,154,99),(55,94,63),(116,89,56),(188,156,99),(221,203,142),(30,77,103),(49,138,152),(119,179,149)),
       ((133,99,69),(203,150,80),(222,178,115),(129,122,63),(152,110,66),(210,171,106),(228,193,129),(32,75,88),(69,125,125),(165,165,111)),
       ((110,123,126),(193,205,207),(182,179,158),(77,99,113),(98,100,99),(161,155,140),(182,190,186),(29,67,99),(42,111,148),(142,184,195))
    ][m]
    for yy in range(0,H,144):
        lo,hi=max(0,yy-2),min(H,yy+146)
        noise.y0,noise.y1=lo,hi
        height=hi-lo
        sy=np.arange(lo,hi,dtype=np.float32)[:,None]
        border=np.maximum(top-sy,sy-bottom)
        detail=rng.standard_normal((height,W),dtype=np.float32)
        a,b,c,d,e,g,h,j,k,l,n,u,v,w=[noise(i,scale) for i,scale in enumerate((596,321,209,116,71,41,24,14,8,5,3.3,190,61,21))]
        micro=j*.37+k*.32+l*.27+n*.23
        gravel=l*.55+n*.42+detail*.42
        bump=a*18+b*13+c*9+d*7+e*4+g*3+h*1.7+micro*3
        dy,dx=np.gradient(bump)
        shade=sat(.50+(dx+dy*.66)*.13)*26-13
        shrub=(u*.56+v*.4+w*.31+d*.22+micro*.25)
        green=sat(.41+a*.21+c*.11+d*.095+e*.065+g*.051+h*.035+micro*.078)
        land=sat((b*.5+d*.28+e*.15+h*.166+micro*.24+detail*.06-.68)*1.4)
        riverbank=sat(1-border/180+shrub*.39)
        rougher=sat(.18+shrub*.43-b*.16)
        scatter=shade+gravel*(6+rougher*5)+micro*5+detail*2.2
        if m==2:
            green=sat(.61+b*.15+a*.23+shrub*.19+micro*.115)
            land*=.46
            rougher=sat(rougher*.47-shrub*.08)
            scatter*=.80
        elif m==1:
            green=sat(.55+a*.115+b*.112+e*.072+shrub*.19+micro*.074)
            rougher=sat(rougher-.44)
        # Disturbed sod under the wheels and feathered edges on either side of the trails.
        row=np.asarray(road.crop((0,lo,W,hi)),dtype=np.float32)/255
        ruts=np.asarray(rut.crop((0,lo,W,hi)),dtype=np.float32)/255
        tr=sat(row*1.13+(micro*.19+v*.12+h*.08+detail*.07)*sat(row*4))
        clay=sat(.61+j*.06+v*.105+g*.06+gravel*.08-ruts*.62)
        # Shore shelves and banded exposed rock.
        lip=border+g*6+h*4+k*2+detail*.84
        cliff=sat((w*.42+u*.39+v*.6+micro*.4-.06)*1.68)*sat((lip-8)*.33)*sat((52-lip)*.1)
        beach=sat((42-lip+u*9+g*8+gravel*4)*.052)
        erode=sat((6-np.abs(lip-32))*2)*cliff
        wet=sat((14-border+micro*3)*.12)
        coast=sat(1+border*.36)
        shallow=sat(1+border/109+u*.11+g*.07+h*.05+micro*.04)
        shelf=sat(1+border/35+g*.11+h*.11)
        # Layered specular streaks in the current.
        waves=noise(23,24,3)*.57+noise(24,13,1.6)*.38+noise(25,94,12)*.42
        sparkle=sat((waves+.3*micro-1.24)*2)*36+waves*4.9+micro*3.1+u*3.4
        wash=sat(1-np.abs(border+4+waves*2.7+g*2)*.21)*sat(.62+h*.27+j*.33)
        wash+=sat(1-np.abs(border+14+waves*3.5+g*6)*.37)*sat(.38+j*.25+v*.33)*.58
        rgb=np.empty((height,W,3),dtype=np.uint8)
        for channel in range(3):
            def mix(under,over,amt): return under+(over-under)*amt
            ca,cb,cc,cd,ce,cg,ch,cj,ck,cl=[v0[channel] for v0 in palette]
            grass=mix(ca,cb,green)
            grass=mix(grass,cc,land*.77)
            grass=mix(grass,cd,sat(rougher*.48+riverbank*.38))
            if m==2:
                grass=mix(grass,(218,226,229)[channel],sat((green-.42)*2.5)*.87)
            grass=mix(grass,mix(ce*.96,cg,clay),tr)
            grass=mix(grass,ch,beach)
            grass=mix(grass,(ce*.65+cc*.16)+shade*3+gravel*14,cliff)
            grass+=scatter*(1-tr*.48)-wet*26-erode*22
            water=mix(cj,ck,shallow**1.2)
            water=mix(water,cl,shelf*.78)
            water+=sparkle
            water=mix(water,248,sat(wash)*.84)
            rgb[:,:,channel]=np.clip(mix(water,grass,coast),0,255)
        base.paste(Image.fromarray(rgb[yy-lo:min(yy+144,H)-lo]),(0,yy))
    del noise
    decorate(base,m,road)
    for b in s['bridges']:
        bridge(base,b['x'],b['w'],s['top'][b['x']],s['bottom'][b['x']],m)
    path=OUT/f'{m}.webp'
    base.save(path.with_suffix('.tmp'),'WEBP',quality=79,method=5)
    path.with_suffix('.tmp').replace(path)
    print(path.name, path.stat().st_size,flush=True)

# Props are rendered at 4x, then integrated to a 2x texture atlas.
R=4
def pair(x,y):
    return int(x*R+.5),int(y*R+.5)
class Pane:
    def __init__(self,seed):
        self.canvas=Image.new('RGBA',(R*160,R*155))
        self.dr=ImageDraw.Draw(self.canvas)
        self.mask=Image.new('L',self.canvas.size)
        self.ms=ImageDraw.Draw(self.mask)
        self.r=random.Random(seed)
        self.q=self.r.uniform
        self.ax,self.ay=57,116
    def xy(self,p):
        return pair(self.ax+p[0],self.ay+p[1])
    def line(self,p,q,c,w=1):
        self.dr.line((self.xy(p),self.xy(q)),fill=c,width=max(1,int(w*R+.5)))
    def poly(self,pts,c):
        self.dr.polygon([self.xy(p) for p in pts],c)
    def dot(self,x,y,s,c,t=None):
        if t is None:t=s*.8
        self.dr.ellipse((self.xy((x-s,y-t)),self.xy((x+s,y+t))),c)
    def shadow(self,x,y,s,t,v):
        self.ms.ellipse((self.xy((x-s,y-t)),self.xy((x+s,y+t))),v)
    def finish(self):
        sh=Image.new('RGBA',self.canvas.size,(12,18,22,0))
        sh.putalpha(self.mask.filter(ImageFilter.GaussianBlur(R*1.5)))
        sh.alpha_composite(self.canvas)
        sh=sh.resize((self.canvas.width//2,self.canvas.height//2),Image.Resampling.LANCZOS)
        x,y,w,h=sh.getbbox()
        return sh.crop((x,y,w,h)),2*self.ax-x,2*self.ay-y
    def stone(self,x,y,s,col,snow=False,point=False):
        q=self.q
        m=self.r.randint(6,10)
        ds=(pi*2/m)
        start=q(0,pi*2)
        height=q(.45,.84)*s if not point else q(.91,1.32)*s
        verts=[(x+cos(start+ds*i)*q(.81,1.075)*s,y+sin(start+ds*i)*q(.4,.63)*s) for i in range(m)]
        dx=q(-.30,.30)*s
        dy=q(-.2,.1)*s-height
        top=[(x+dx+(a-x)*q(.25,.75),y+dy+(b-y)*q(.28,.85)) for a,b in verts]
        self.dot(x,y,s*1.07,cf(col,.43),s*.48)
        self.poly(verts,cf(col,.53))
        for i in sorted(range(m),key=lambda i:verts[i][1]+verts[i-1][1]):
            a,b=verts[i-1],verts[i]
            c,d=top[i],top[i-1]
            t=start+ds*(i-.5)
            br=q(.86,1.13)*(.79-.28*cos(t)-.21*sin(t))
            self.poly([a,b,c,d],cf(col,br))
            self.poly([a,d,c],cf(col,br*q(.7,1.12)))
            if s>4:
                self.line(a,d,cf(col,br*.68),.43)
                e=[.52*g+.48*j for g,j in zip(a,d)]
                f=[.67*g+.33*j for g,j in zip(b,c)]
                self.line(e,f,cf(col,br*.8),.48)
        if snow: col=(164,187,197)
        self.poly(top,cf(col,1.16))
        if s>3:
            for i in range(m):
                br=q(.97,1.28)
                self.poly([top[i],top[i-1],(x+dx,y+dy)],cf(col,br))
                self.line(top[i],top[i-1],cf(col,br*1.16),.52)
            for _ in range(ceil(s)):
                a,b=self.r.choice(top)
                p=q(.46,.92)
                self.dot(a*(1-p)+(x+dx)*p,b*(1-p)+(y+dy)*p,q(.09,.51),cf(col,q(.74,1.25)))
    def crystal(self,x,y,s,angle,gem):
        q=self.q
        u,v=cos(angle),sin(angle)
        def pt(w,h):
            return x+w*u+h*v,y+w*v-h*u
        w=q(.145,.24)*s
        # A cut, tapered mineral column with one strong planar reflection.
        bottom=[pt(-w*.6,0),pt(w*.28,-w*.2),pt(w*.72,w*.22)]
        mid=[pt(-w,s*.63),pt(-w*.34,s*.74),pt(w*.35,s*.68),pt(w,s*.75)]
        cap=pt(-w*.02,s)
        if gem:
            pal=['#123050','#155689','#078bbb','#22cfff','#a0ffff','#efffff','#3954cc','#144288']
        else:
            pal=['#6c3006','#b05507','#f48906','#ffc519','#ffeb63','#ffffd5','#e7a237','#904403']
        self.poly([bottom[0],mid[0],cap,mid[3],bottom[2],bottom[1]],pal[0])
        self.poly([bottom[0],mid[0],mid[1],bottom[1]],pal[4])
        self.poly([bottom[0],mid[1],bottom[1]],pal[6])
        self.poly([mid[1],bottom[1],mid[2]],pal[3])
        self.poly([mid[2],bottom[1],bottom[2],mid[3]],pal[1])
        self.poly([mid[2],pt(w*.51,s*.36),mid[3]],pal[2])
        self.poly([cap,mid[0],mid[1]],pal[5])
        self.poly([cap,mid[1],mid[2]],pal[4 if self.r.random()>.5 else 5])
        self.poly([cap,mid[2],mid[3]],pal[3])
        self.line(mid[2],cap,pal[5],.50)
        self.line(mid[1],bottom[1],pal[5],.49)
        self.line(bottom[0],mid[0],pal[3],.49)
        self.line(mid[3],bottom[2],pal[7],.42)
    def lode(self,gem):
        q=self.q
        self.shadow(6,3,29,12,97)
        self.shadow(1,.5,24,10,133)
        self.dot(-1,0,24,(88,73,62),9)
        rock=(82,101,109) if gem else (133,93,47)
        for _ in range(35):
            a=q(0,2*pi)
            d=q(6,26)
            self.stone(d*cos(a),d*sin(a)*.44,q(2,6),rock)
        loc=[]
        for _ in range(28):
            a=q(0,2*pi)
            d=q(1,21)
            loc.append((d*sin(a)*.42,d*cos(a),q(.55,1.16)*((23-d)*.76+9),cos(a)*q(.1,1.28)))
        loc.append((-1,q(-5,5),q(25,30),q(-.24,.3)))
        for y,x,s,a in sorted(loc):
            self.crystal(x,y,s,a,gem)
        for _ in range(27):
            a=q(.02,pi-.02)
            d=q(17,28)
            x,y=d*cos(a),d*sin(a)*.43
            self.stone(x,y,q(.48,3.11),rock)
            self.crystal(x+q(-2,2),y+q(0,1),q(3,7),q(-1.04,1.04),gem)
        for _ in range(21):
            a=q(0,pi*2);x,y=q(22,31)*cos(a),q(9,15)*sin(a)
            self.dot(x,y,1.28,cf(rock,.7),.68)
            self.dot(x-.23,y-.49,q(.6,1.45),'#84faff' if gem else '#ffe252',.79)
    def crag(self):
        q=self.q
        col=self.r.choice([(118,112,102),(141,130,99),(132,120,111),(115,122,125)])
        xscale=q(.59,1.12)
        self.shadow(7,3,30*xscale,12*xscale,97)
        self.shadow(2,1,23*xscale,10*xscale,128)
        for k in range(5):
            self.stone(q(-14,14)*xscale,q(-6,-1)*xscale,q(5,14)*xscale,cf(col,q(.84,1.12)),point=self.r.random()>.5)
        self.stone(q(-5,5)*xscale,1.2*xscale,q(12,21)*xscale,col,point=True)
        for i in range(25):
            a=q(-.51,pi+.51);d=q(13,28)*xscale
            self.stone(d*cos(a),d*sin(a)*.45,q(.62,5.25)*xscale,cf(col,q(.8,1.15)))
    def treebase(self,t):
        q=self.q
        self.shadow(1,1,8,3.7,124)
        self.shadow(4,1.4,4,1.9,167)
        self.ms.line([self.xy((0,0)),self.xy((t*.51,t*.17))],fill=108,width=3*R)
        for i in range(4):
            a=i*pi/2+q(0,pi*.5)
            self.line((6*cos(a),2.6*sin(a)),(0,-6),(68,48,31),q(1,2))
        self.poly([(-3,0),(-1.1,-t),(1.1,-t),(3,0),(2,1),(-1,.5)],(51,40,29))
        self.poly([(-2.7,0),(-1.1,-t),(-.3,-t),(.7,.1)],(126,90,52))
        self.line((-2,0),(-1,-t),(176,127,74),.7)
        for _ in range(27): self.dot(q(-2,1.4),q(-t,-1),q(.2,.51),(69,52,34),q(.5,1.5))
    def pine(self,pal,h,snow):
        q=self.q
        self.treebase(h)
        radial=q(.189,.25)*h
        count=self.r.randint(11,15)
        self.shadow(h*.3,h*.12,radial*1.28,radial*.47,68)
        for level in range(count):
            u=level/count
            ro=(1-u)**.9*radial
            y=-h*(.215+.785*u)
            branches=self.r.randint(8,11)
            ang=level*.81+q(-.5,.5)
            # Branches extend from the trunk, droop at the base and curl up at their tips.
            for j in sorted(range(branches),key=lambda j:sin(ang+2*pi*j/branches)):
                a=ang+2*pi*j/branches+q(-.2,.2)
                r=ro*q(.64,1.1)+.7
                dx=r*cos(a);dy=.50*r*sin(a)
                light=(.76-.17*cos(a)-.05*sin(a)+u*.51)*q(.82,1.18)
                anchor=(dx*.1,y+dy*.1)
                out=(dx,y+dy+.20*r)
                self.line(anchor,out,cf(pal[0],.6),q(1,2.5))
                self.ms.line((self.xy((-y*.44,-y*.17)),self.xy((-y*.44+dx,-y*.17+dy))),fill=self.r.randint(79,118),width=int(R*q(1.1,3.4)))
                # A dark underlayer followed by paired bright needles.
                pts=[]
                for j1 in range(9):
                    t=(j1+.8)/10
                    sx=dx*t
                    sy=y+dy*t+(.21*t+.39*sin(t*pi))*r*.72
                    span=(1.12-.62*t)*r
                    self.dot(sx,sy,max(1,span*.19),cf(pal[0],light*.85),max(1,span*.12))
                    for side in [-1,1]:
                        tx=sx+q(.09,.24)*dx+side*q(.15,.33)*span*sin(a)
                        ty=sy+q(.09,.24)*dy-side*q(.12,.21)*span*cos(a)+q(-.11,.13)*span
                        pts.append((sx,sy,tx,ty))
                        self.line((sx,sy),(tx,ty),cf(pal[0],light),1.42)
                for sx,sy,tx,ty in pts:
                    z=light*q(.93,1.16)
                    self.line((sx,sy-.2),(tx,ty-.15),cf(pal[1],z),.91)
                    self.line((sx*.43+tx*.57,sy*.43+ty*.57-.36),(tx,ty-.5),cf(pal[2],z*q(.68,1.04)),q(.29,.7))
                    if snow and q(0,1)<.22+u*.45:
                        self.line((sx,sy-1.12),(tx,ty-1.06),cf((166,194,215),z),q(.69,1.77))
                        self.dot(tx-.22,ty-1.56,q(.41,.83),cf((204,222,226),z))
        for _ in range(11):
            self.line((0,-h*.929),(q(-1,1),-h-q(-2,2)),cf(pal[2],q(.91,1.25)),.62)
    def broad(self,pal,h,snow):
        q=self.q
        self.treebase(h*.76)
        self.shadow(h*.39,h*.155,h*.33,h*.152,82)
        points=[]
        for y0 in range(3):
            a0=q(0,2*pi)
            m=7-y0
            for i in range(m):
                a=a0+i*2*pi/m
                d=h*(.257-.065*y0)*q(.60,1.25)
                x=d*cos(a)
                y=-h*(.5+.18*y0)+d*.45*sin(a)+q(-4,4)
                elbow=(q(.15,.51)*x,y+h*.165)
                self.line((0,y+h*.225),elbow,(53,42,31),q(1.26,2.04))
                self.line(elbow,(x,y),(84,56,35),1.24)
                self.line((elbow[0]-.4,elbow[1]),(x-.43,y),(136,99,64),.78)
                points.append((x,y,q(.102,.212)*h,(.77-.14*cos(a)-.09*sin(a)+y0*.17)*q(.82,1.15)))
        points.append((-3,-h*.9,.146*h,1.17))
        for x,y,d,light in points:
            self.shadow(x-y*.42,-y*.19+x*.11,d*.93,d*.64,self.r.randint(65,115))
            self.dot(x,y,d*.8,cf(pal[0],light*.76),d*.68)
            for j in range(26):
                a=q(0,2*pi); dist=q(0,.97)*d
                u=x+cos(a)*dist
                v=y+sin(a)*dist*.77
                g=light*(.82-.12*cos(a)-.2*sin(a))*q(.84,1.14)
                size=q(.15,.43)*d
                self.dot(u,v,size,cf(pal[0],g))
                self.dot(u-size*.16,v-size*.2,size*.80,cf(pal[1],g))
                for _ in range(15):
                    f=q(-1,1);e=q(-1,1)
                    wi=q(.37,1.14)
                    k=cf(pal[2] if e+f<-.4 else pal[1],g*q(.88,1.41))
                    if snow and e+f<-.4:k=cf((201,216,222),g*1.1)
                    self.dot(u+f*size,v+e*size*.82,wi,k,q(.35,.89))
def props():
    names=['tree0','tree1','tree2','rock','gold','gem']
    atlas=Image.new('RGBA',(2048,1536))
    data={}
    x=y=ty=0
    for k,name in enumerate(names):
        data[name]=[]
        for j in range(9 if k<=2 else 6):
            p=Pane(5014+151*k+j*7)
            if k<=2:
                cold=k==2
                if j<5:
                    pal=p.r.choice([
                        [(20,47,36),(37,88,52),(94,136,76)],
                        [(19,56,42),(43,95,58),(82,135,72)],
                        [(24,49,37),(44,94,59),(129,155,62)]])
                    if k==1:pal=[(55,54,25),(111,104,38),(181,154,70)]
                    if cold:pal=[(20,44,47),(43,79,84),(72,113,111)]
                    p.pine(pal,58+j*10,cold)
                else:
                    pal=p.r.choice([
                        [(33,61,33),(65,107,38),(131,164,55)],
                        [(56,72,34),(93,130,39),(166,178,67)],
                        [(30,64,38),(66,110,53),(133,168,81)]])
                    if k==1:
                        pal=p.r.choice([
                             [(88,45,20),(164,82,27),(224,148,53)],
                             [(83,61,28),(150,110,33),(242,187,55)],
                             [(93,48,26),(168,64,28),(246,125,46)]])
                    if cold:pal=[(32,55,57),(76,100,86),(126,146,128)]
                    p.broad(pal,56+(j-5)*8,cold)
            elif name=='rock':p.crag()
            else:p.lode(name=='gem')
            im,ax,ay=p.finish()
            if x+im.width+2>=atlas.width: x=0;y=ty
            assert y+im.height+2<atlas.height
            atlas.alpha_composite(im,(x+1,y+1))
            data[name].append(dict(file='props.webp',x=x+1,y=y+1,w=im.width,h=im.height,ax=ax,ay=ay,scale=2))
            x+=im.width+3
            ty=max(ty,y+im.height+3)
    atlas.crop((0,0,atlas.width,ty)).save(OUT/'props.webp','WEBP',quality=94,method=5)
    (OUT/'props.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
    print('Props built',ty,flush=True)

def decorate(img,m,road):
    s=STAGES[m]
    rng=random.Random(5022+m)
    q=rng.uniform
    # Clusters of scrub and pebble beds follow the margins of the meadows.
    d=ImageDraw.Draw(img,'RGBA')
    def oval(x,y,a,b,c):
        d.ellipse((x-a,y-b,x+a,y+b),c)
    def line(x,y,ex,ey,c,w=1):
        d.line([x,y,ex,ey],fill=c,width=w)
    def dry(x,y):
        return x>=0 and x<W and y>=0 and y<H and (y<=s['top'][int(x)] or y>=s['bottom'][int(x)])
    tones=[[(117,136,52),(77,120,51),(165,157,54),(59,98,49)],
           [(152,124,55),(176,145,64),(207,141,56),(93,103,52)],
           [(102,129,116),(111,124,131),(145,136,95),(95,103,83)]][m]
    dust=(54,42,32) if m!=2 else (48,70,75)
    def tuft(x,y,r,pal,flowers):
        oval(x+1,y+.31*r,r*.92,r*.32,dust+(41,))
        oval(x,y,r*.54,r*.26,dust+(71,))
        for i in range(int(r*2.3)):
            sx=x+q(-.44,.51)*r
            sy=y+q(-.12,.15)*r
            a=q(-1.17,1.06)
            size=q(.26,1.23)*r
            ox=int(sx+size*sin(a))
            oy=int(sy-size*cos(a)*.84)
            line(sx,sy,ox,oy,cf(pal,q(.48,.85))+(193,))
            line(.50*(sx+ox)-.5,.5*(sy+oy),ox-.66,oy-.75,cf(pal,q(1.02,1.59))+(175,))
            if flowers and q(0,1)<.31:
                d.point((ox,oy-1),rng.choice([(223,199,84,229),(246,233,182,238),(249,172,73,212)]))
    def chip(x,y,r,shore):
        if m==1:stone=(167,103,62)
        else:stone=(112,111,99) if m==0 else (110,121,137)
        mid=cf(stone,q(.81,1.28))
        oval(x+r*.4,y+.4*r,r*1.01,r*.54,(33,31,30,77))
        oval(x,y,r,r*.59,cf(mid,.73)+(230,))
        oval(x-r*.23,y-r*.26,r*.69,r*.36,cf(mid,1.41)+(220,))
        d.point((x-r*.31,y-r*.6),cf(mid,1.65)+(198,))
    # Disturb the shoulders and leave the wheel lanes comparatively bare.
    for i in range(5400):
        cx,cy=rng.randrange(W),rng.randrange(H)
        if not dry(cx,cy): continue
        pal=rng.choice(tones)
        patch=rng.random()
        flowers=rng.random()<.23
        size=q(.6,1.55)
        track=road.getpixel((cx,cy))
        if track>82:
            for _ in range(rng.randint(3,17)):
                x,y=int(rng.gauss(cx,28)),int(rng.gauss(cy,14))
                if dry(x,y):
                    oval(x+1,y+.25,q(.6,2.5),q(.27,1.35),dust+(rng.randint(21,66),))
                    line(x-1,y-1,x+1,y-1,(219,183,133,89))
            continue
        for _ in range(rng.randint(3,15)):
            x,y=int(rng.gauss(cx,23)),int(rng.gauss(cy,13))
            if not dry(x,y) or road.getpixel((x,y))>128: continue
            if patch<.10:
                chip(x,y,q(.56,2.4)*size,False)
            elif patch<.46:
                tuft(x,y,q(1.9,4.24)*size,pal,flowers)
            else:
                for _ in range(4):
                    xx,yy=int(q(-5,4)+x),int(q(-3,4)+y)
                    line(xx,yy,xx+q(-2,2),yy-q(.1,3.3),cf(pal,q(.71,1.35))+(144,))
    # Patches of broken wet shale, exposed rock ridges and reeds along the water.
    for side in [-1,1]:
        edge=s['top'] if side<0 else s['bottom']
        clusters=sorted([rng.randrange(W) for _ in range(140)])
        for cx in clusters:
            if any(abs(cx-b['x'])<b['w']*.5+29 for b in s['bridges']):continue
            radius=q(6,63)
            for _ in range(rng.randint(9,21)):
                x=int(rng.gauss(cx,radius*.54))
                if x<0 or x>=W:continue
                y=edge[x]+side*q(-3,34)
                chip(x,y,q(.65,2.6),True)
            if q(0,1)>.65:
                mo=tuple(rng.choice([tones[0],tones[-1]]))
                for _ in range(rng.randint(5,13)):
                    x=int(rng.gauss(cx,radius*.34))
                    if 0<=x<W:tuft(x,edge[x]+side*q(3,38),q(3,9),mo,False)
            if q(0,1)>.79:
                p=Pane(rng.randint(0,100000))
                p.shadow(5,1,29,10,68)
                col=[(94,89,81),(132,80,49),(93,110,120)][m]
                for _ in range(14):
                    x=q(-32,32);y=q(-6,6)
                    p.stone(x,y,q(2,11),cf(col,q(.84,1.04)),snow=m==2 and rng.random()>.5)
                tiles,ax,ay=p.finish()
                im=tiles.resize((tiles.width//2,tiles.height//2),Image.Resampling.LANCZOS)
                img.paste(im,(cx-ax//2,edge[cx]+side*16-ay//2),im)
        # Water glints break up the bands parallel to the shoreline.
        for i in range(2300):
            x=rng.randrange(W)
            y=edge[x]-side*q(6,180)
            dx=q(2,15)
            d.line((x,y,x+dx,y+q(-.6,.6)),(188,239,243,rng.randint(15,52)))

def bridge(img,bx,bw,north,south,m):
    seed=bx+m*864
    rng=random.Random(seed)
    q=rng.uniform
    # Deck, deck depth, vapor-deposited grit, expansion plates, steel girders, pylons.
    x0=bx-bw//2-4
    x1=bx+bw//2+4
    y0=north-49
    y1=south+45
    d=ImageDraw.Draw(img,'RGBA')
    def rect(x,y,X,Y,c):d.rectangle((int(x),int(y),int(X),int(Y)),fill=c)
    def seg(x,y,X,Y,c,w=1):d.line((int(x),int(y),int(X),int(Y)),fill=c,width=w)
    def ell(x,y,r,h,c):d.ellipse((int(x-r),int(y-h),int(x+r),int(y+h)),fill=c)
    def poly(v,c):d.polygon([(int(x),int(y)) for x,y in v],fill=c)
    dark=(34,39,40)
    bluegray=[(73,89,92),(103,85,65),(78,97,111)][m]
    slab=[(126,122,106),(145,128,105),(128,140,141)][m]
    # Shadow of the elevated deck, with piers visible against the water at screen right.
    poly([(x0+3,y0),(x1,y0),(x1+29,north+29),(x1+29,south-7),(x1+4,y1+14),(x0+17,y1+10)],(12,20,20,117))
    rect(x1,north,x1+20,south,(8,25,38,69))
    rect(x0-7,north,x1+6,south,(17,28,24,51))
    for yy in np.linspace(north+19,south-28,4):
        for x in [x0,x1]:
            ell(x+15,yy+25,31,8,(7,36,48,87))
            ell(x,yy+24,24,6,(209,242,241,78))
            rect(x-14,yy-1,x+13,yy+23,(58,61,54))
            rect(x+6,yy-1,x+11,yy+21,(35,45,48))
            rect(x-13,yy-3,x+13,yy+4,slab)
            seg(x-13,yy-3,x+13,yy-3,cf(slab,1.3))
            rect(x-14,yy+20,x+13,yy+23,(33,40,44,150))
            for _ in range(8):
                dx=x+rng.randint(-23,19);dy=yy+rng.randint(23,28)
                seg(dx,dy,dx+rng.randint(2,10),dy,(228,246,225,87))
    # Dusted, beveled concrete ramp.
    for end,sign in [(y0,-1),(y1,1)]:
        for i in range(28):
            y=end+sign*i
            shade=cf(slab,1.05+q(-.09,.08))+(int((1-i/28)*180),)
            seg(x0+3+i*.47,y,x1-3-i*.47,y,shade)
        for _ in range(400):
            x=rng.randrange(x0+15,x1-15);y=end+sign*rng.randrange(29)
            seg(x,y,x+q(0,3),y,cf(slab,q(.43,1.87))+(85,))
    rect(x0,y0,x1,y1,dark)
    rect(x0+2,y0+1,x1-3,y1-3,cf(slab,.92))
    # Actual deck pixels, with cumulative oxidation and tire stain masks.
    h,w=y1-y0-5,x1-x0-26
    g=np.random.default_rng(seed)
    rough=g.standard_normal((h,w),dtype=np.float32)*7
    rough+=np.array(Image.fromarray(g.standard_normal((h//17,w//17),dtype=np.float32)).resize((w,h),Image.Resampling.BICUBIC))*5
    tire=np.arange(w,dtype=np.float32)-w*.5
    for r in [-.371,-.13,.13,.371]:
        rough-=np.exp(-((tire-r*w)/(w*.04))**2)*14
    rough-=sat((15-np.minimum(np.arange(w),w-np.arange(w)))/15)*29
    colors=np.array([cf(slab,.74)],np.float32)
    deck=np.clip(rough[:,:,None]+colors,0,255).astype(np.uint8)
    img.paste(Image.fromarray(deck),(x0+13,y0+2))
    for side in [-1,1]:
        x=bx+side*(w//2-8)
        seg(x,y0+1,x,y1-5,(227,213,160,177),2)
        for y in range(y0+3,y1-16,30):
            z=bx+side*2
            seg(z,y,z,y+16,(239,194,80,178),2)
    # Seams and grates.
    for j,y in enumerate(range(y0+6,y1-12,36)):
        seg(x0+12,y,x1-12,y,(34,39,36,134))
        seg(x0+12,y+1,x1-12,y+1,(201,194,157,65))
        if j%4==2:
            rect(x0+12,y-3,x1-13,y+2,dark)
            for k in range(3):
                seg(x0+12,y-3+k*2,x1-13,y-3+k*2,cf(bluegray,1.55))
            for x in range(x0+14,x1-13,5):
                seg(x,y-2,x,y+2,dark)
        if j%3==1:
            for _ in range(rng.randint(2,4)):
                x=rng.randint(x0+15,x1-19)
                d.line([(x,y),(x+4,y+2),(x+1,y+3),(x+4,y+5)],fill=(55,50,40,99))
    # Recessed steel edges with diagonal truss webbing and short shadows.
    for side in [-1,1]:
        x=bx+side*(bw//2-1)
        rect(x-7,y0,x+7,y1,dark)
        rect(x-5,y0,x+5,y1-3,cf(bluegray,.84))
        seg(x-6,y0-1,x-6,y1-2,cf(slab,1.38),2)
        seg(x+6,y0-1,x+6,y1-2,(42,50,52),3)
        seg(x+4,y0,x+4,y1-3,cf(bluegray,1.4))
        for i,y in enumerate(range(y0+7,y1-20,15)):
            a=1 if i%2 else -1
            seg(x-5*a,y,x+5*a,y+15,cf(bluegray,.48),4)
            seg(x-5*a,y-1,x+5*a,y+14,cf(bluegray,1.67),2)
            seg(x-5*a,y,x+5*a,y+15,cf(bluegray,1.20),1)
        rect(x+6,y0+11,x+11,y1,(23,29,30,59))
        for y in range(y0+8,y1-4,31):
            rect(x-6,y-3,x+6,y+3,dark)
            rect(x-6,y-3,x+5,y,cf(bluegray,1.32))
            seg(x-6,y-3,x+5,y-3,cf(bluegray,1.72))
            for xx in [x-4,x+4]:ell(xx,y,1,1,cf(bluegray,.65))
        # Steel blocks, hazard stripes and white alignment strips.
        for y in [y0+6,north+11,(north+south)//2,south-9,y1-8]:
            x2=x+side*3
            poly([(x2+3,y-3),(x2+26,y+7),(x2+26,y+15),(x2-4,y+5)],(19,28,30,82))
            rect(x2-12,y-15,x2+11,y+6,cf(slab,.45))
            rect(x2-11,y-14,x2+10,y+1,cf(slab,.69))
            rect(x2-10,y-5,x2+9,y-1,cf(slab,.52))
            rect(x2-6,y-12,x2+6,y+2,cf(bluegray,.77))
            rect(x2-11,y-19,x2+11,y-8,dark)
            rect(x2-10,y-18,x2+10,y-10,cf(slab,1.24))
            seg(x2-10,y-18,x2+9,y-18,cf(slab,1.57))
            rect(x2-8,y-17,x2+8,y-12,cf(bluegray,.57))
            if y in (y0+6,y1-8):
                for j in range(0,17,6):
                    poly([(x2-8+j,y-12),(x2-5+j,y-12),(x2-2+j,y-17),(x2-5+j,y-17)],(229,171,46))
                rect(x2-4,y-8,x2+4,y-4,dark)
                seg(x2-3,y-7,x2+3,y-7,(226,118,31),2)
                seg(x2-2,y-7,x2+2,y-7,(254,226,137))
            else:
                rect(x2-3,y-16,x2+3,y-13,cf(bluegray,1.46))
        # Worn snow piled against the outer edge.
        if m==2:
            for _ in range(95):
                xx=x+q(-6,6);yy=q(y0,y1)
                ell(xx,yy,q(.9,2.4),q(.8,3.8),(224,237,243,rng.randint(59,152)))
    for y in [y0,y1-3]:
        rect(x0+13,y,x1-12,y+3,(45,42,34))
        for x in range(x0+13,x1-21,11):
            poly([(x,y),(x+6,y),(x+9,y+3),(x+3,y+3)],(218,172,52))
        seg(x0+11,y-1,x1-12,y-1,cf(slab,1.42))
        seg(x0+11,y+4,x1-12,y+4,cf(slab,.47))

def thumbnail(m,stage):
    # Mirror the seeded field layout in world.js so players can see the real resource locations.
    seed=m+9471
    def unit():
        nonlocal seed
        seed=(1664525*seed+1013904223)&0xffffffff
        return seed/4294967296
    def wet(x,y):
        ix=max(0,min(W-1,floor(x+.5)))
        return stage['top'][ix]<y/2<stage['bottom'][ix]
    oils=[(1850,3830),(2950,1930),(900,1300),(3900,4460)]
    pairs=[(386,4450),(1200,4790),(2050,4290),(2950,3900),(3420,4960),(500,3610)]
    spots,items=[],[]
    for side in (0,1):
        for i,(x,y) in enumerate(pairs):
            if side:x,y=W-x,H*2-y
            for j in range(4 if i==5 else 9):
                ang=j*2.4
                radius=sqrt(j)*51
                xx,yy=x+cos(ang)*radius,y+sin(ang)*radius
                if wet(xx,yy):continue
                spots.append((xx,yy))
                items.append((yy,xx,'gem' if i in (3,5) else 'gold',unit(),1.30))
    oils=[(x,y+((-310 if y<H else 310) if wet(x,y) else 0)) for x,y in oils]
    for _ in range(172):
        cx,cy,rock=unit()*W,unit()*H*2,unit()<.2
        for j in range(5 if rock else 12):
            x,y=cx+(unit()-.5)*320,cy+(unit()-.5)*370
            if x<15 or x>W-15 or y<20 or y>H*2-12:continue
            if stage['roads'][int(y/48)][int(x/24)]=='1' or wet(x,y):continue
            if any(abs(b['x']-x)<b['w']*.7 and abs(y-H)<950 for b in stage['bridges']):continue
            def near(points,r):return any((a-x)**2+(b-y)**2<r*r for a,b in points)
            if near(oils,160) or near(spots,89) or near([(800,4180),(4000,1580)],580 if rock else 710):continue
            items.append((y,x,'rock' if rock else f'tree{m}',unit(),(.65+unit()*.63)*1.16))
    props=json.loads((OUT/'props.json').read_text())
    atlas=Image.open(OUT/'props.webp').convert('RGBA')
    bg=Image.open(OUT/f'{m}.webp').convert('RGB')
    cache={}
    for y,x,group,u,amp in sorted(items):
        pg=props[group]
        idx=floor(u*len(pg))
        tile=pg[idx]
        key=group,idx,round(amp*10)
        if key not in cache:
            sc=key[2]*.1/tile['scale']
            tx,ty,w,h=map(tile.get,'xywh')
            crop=atlas.crop((tx,ty,tx+w,ty+h))
            resized=crop.resize((round(w*sc),round(h*sc)),Image.Resampling.LANCZOS)
            cache[key]=(resized,round(tile['ax']*sc),round(tile['ay']*sc))
        spr,ax,ay=cache[key]
        bg.paste(spr,(round(x)-ax,round(y/2)-ay),spr)
    small=bg.resize((640,384),Image.Resampling.LANCZOS)
    small=small.filter(ImageFilter.UnsharpMask(radius=1.10,percent=103,threshold=2))
    small.save(OUT/f'thumb{m}.webp','WEBP',quality=83,method=5)
    print(f'thumb{m}.webp',len(items),flush=True)

def check():
    js=json.loads((OUT/'manifest.json').read_text())
    assets=json.loads((OUT/'props.json').read_text())
    assert len(js)==3
    for m,stage in enumerate(js):
        assert len(stage['top'])==len(stage['bottom'])==W
        assert all(0<top<bottom<H for top,bottom in zip(stage['top'],stage['bottom']))
        assert len(stage['roads'])==120 and all(len(row)==200 for row in stage['roads'])
        assert 365<=2090-stage['bottom'][800]<=450
        assert 365<=stage['top'][4000]-790<=450
        assert len(stage['bridges'])>=2
        for b in stage['bridges']:
            assert b['w']>=145
            assert b['w']/2<b['x']<W-b['w']/2
        assert Image.open(OUT/f'{m}.webp').size==(W,H)
        assert Image.open(OUT/f'thumb{m}.webp').size==(640,384)
    atlas=Image.open(OUT/'props.webp')
    assert atlas.mode=='RGBA'
    count=0
    for k in ('tree0','tree1','tree2','rock','gold','gem'):
        for t in assets[k]:
            x,y,w,h=map(t.get,'xywh')
            assert 0<=x<x+w<=atlas.width and 0<=y<y+h<=atlas.height
            assert 0<t['ax']<w and 0<t['ay']<h and t['scale']==2
            count+=1
    print('Verified',len(js),'maps and',count,'props')

if __name__=='__main__':
    args=sys.argv[1:] or ['props','0','1','2','thumb','check']
    if 'manifest' in args or any(str(m) in args for m in range(3)):manifest()
    if 'props' in args:props()
    for m in range(3):
        if str(m) in args:field(m)
    if 'thumb' in args:
        for m,s in enumerate(json.loads((OUT/'manifest.json').read_text())):
            thumbnail(m,s)
    if 'check' in args:check()
