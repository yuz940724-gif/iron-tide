"""Create the original Tide units using the bundled C++ software renderer.

Requirements: Python 3, Pillow, clang++ with C++17 and cwebp.
Run python3 tools/units.py from the project root.
Use --check to measure per-model margins. --preview tank heavy generates a sample.
All geometry and lighting are built from scratch with no input art.
"""
import ctypes as ct
import json
from PIL import Image
import os
import sys
import subprocess as sp
from pathlib import Path
import tempfile
base=Path(__file__).resolve().parent
art=base.parent/'art'/'units'
kinds={'tank':(105,72,42,46),'heavy':(116,78,49,50)}
kinds.update({'scout':(73,56,32,38),'miner':(110,78,47,53),'minerfull':(110,78,47,53),'siege':(124,94,48,64),'flakcar':(90,79,40,56),'mcv':(130,108,54,76)})
kinds.update({'volley':(116,85,50,59),'jet':(108,77,54,48),'heli':(106,80,53,54)})
kinds['fighter']=(90,72,45,44)
kinds['repairvan']=(128,90,49,62)
kinds['tender']=(106,94,53,61)
separate_pages=('fighter','medic','repairvan','tender')
kinds.update({'boat':(90,59,45,34),'frigate':(108,81,54,50),'ship':(128,94,64,58)})
for prefix in ['rifle','rocket','engineer','medic']:
    for step in ['','walkA','walkB']:kinds[prefix+step]=(66,49,23,35)
with tempfile.TemporaryDirectory() as tmp:
    lib=Path(tmp)/'units.so'
    sp.check_call(['clang++','-std=c++17','-O3','-ffast-math','-fPIC','-shared',str(base/'unitsDriver.cpp'),'-o',str(lib)])
    native=ct.CDLL(str(lib))
    native.draw.restype=None
    def frame(kind,team,angle,ss=2):
        w,h,ax,ay=[i*2 for i in kinds[kind]]
        b=ct.create_string_buffer(w*h*4)
        native.draw(kind.encode(),team,angle,ss,w,h,ax,ay,b)
        return Image.frombytes('RGBA',(w,h),b.raw)
    def preview(names):
        pic=Image.new('RGB',(1180,len(names)*204),'#788254')
        for i,key in enumerate(names):
            for j,angle in enumerate([1,5,10,14]):
                im=frame(key,j%2,angle,3)
                if not im.getbbox():continue
                im=im.crop(im.getbbox());im.thumbnail((280,171),Image.Resampling.LANCZOS)
                if im.width<56:im=im.resize((im.width*3,im.height*3),Image.Resampling.NEAREST)
                pic.paste(im,(147+j*295-im.width//2,i*204+(158-im.height)//2),im)
                im.thumbnail((120,67),Image.Resampling.LANCZOS)
                pic.paste(im,(147+j*295-im.width//2,i*204+164-im.height//2),im)
        pic.save(base/'unitsPreview.png')
    def sheetpack(samples,check=False):
        sheets={}
        info={}
        for key in kinds:
            scale=2
            w,h,ax,ay=[k*scale for k in kinds[key]]
            clips=[]
            for side in range(1 if check else 2):
                for a in range(16):
                    clips.append(frame(key,side,a,samples))
            masks=[im.getbbox() for im in clips]
            crops=[min(v[0] for v in masks),min(v[1] for v in masks),min(w-v[2] for v in masks),min(h-v[3] for v in masks)]
            print(key, 'margin', crops, flush=True)
            if check:continue
            assert min(crops)>0,key+' touches the edge'
            left,top,right,bottom=[max(0,k//2*2-2) for k in crops]
            fw=w-left-right
            fh=h-top-bottom
            assert 16*fw<=4096
            for side in (0,1):
                strip=Image.new('RGBA',(fw*16,fh))
                for a in range(16):
                    im=clips[side*16+a].crop((left,top,w-right,h-bottom))
                    strip.paste(im,(a*fw,0))
                name=key+str(side)
                sheets[name]=strip
                info[name]={'w':fw,'h':fh,'ax':ax-left,'ay':ay-top,'scale':scale,'n':16}
        if check:return
        # Keep sheets well within minimum mobile texture resolution.
        art.mkdir(exist_ok=True,parents=True)
        pages=[]
        x=y=rh=0
        for key,tile in sorted(sheets.items(),key=lambda kv:-kv[1].width):
            # Preserve the original cached atlases when adding new units.
            if key.startswith(separate_pages): continue
            if x+tile.width>4096:
                y+=rh;x=rh=0
            if not pages or y+tile.height>2816:
                pages.append(Image.new('RGBA',(4096,2816)))
                x=y=rh=0
            pages[-1].paste(tile,(x,y))
            info[key].update({'x':x,'y':y,'file':f'u{len(pages)}.webp'})
            x+=tile.width
            rh=max(rh,tile.height)
        textures={f'u{i+1}.webp':pg for i,pg in enumerate(pages)}
        for prefix in separate_pages:
            rows=[(key,tile) for key,tile in sheets.items() if key.startswith(prefix)]
            w=max(strip.width for _,strip in rows)
            h=sum(strip.height for _,strip in rows)
            name=prefix+'.webp'
            layer=textures[name]=Image.new('RGBA',(w,h))
            y=0
            for key,strip in rows:
                layer.paste(strip,(0,y))
                info[key].update({'x':0,'y':y,'file':name})
                y+=strip.height
        for name,pg in textures.items():
            pieces=[m for m in info.values() if m['file']==name]
            width=max(m['x']+16*m['w'] for m in pieces)
            height=max(m['y']+m['h'] for m in pieces)
            dest=art/name
            pg=pg.crop((0,0,width,height))
            raw=Path(tmp)/'raw.png'
            pg.save(raw,compress_level=2)
            target=Path(tmp)/name
            sp.check_call(['cwebp','-quiet','-m','5','-q','91','-sharp_yuv',str(raw),'-o',str(target)])
            # The alpha channel includes contact shadows and subpixel silhouettes.
            final=Image.open(target).convert('RGBA')
            assert pg.getchannel('A').tobytes() == final.getchannel('A').tobytes()
            for m in pieces:
                for a in range(m['n']):
                    x,y=m['x']+m['w']*a,m['y']
                    final_frame=final.crop((x,y,x+m['w'],y+m['h']))
                    x0,y0,x1,y1=final_frame.getbbox()
                    assert 0<x0<x1<m['w'] and 0<y0<y1<m['h']
            os.replace(target,dest)
            print(name,pg.size, dest.stat().st_size)
        (art/'manifest.json').write_text(json.dumps(info,indent=2)+'\n')
    if '--check' in sys.argv:sheetpack(1,True)
    elif '--preview' in sys.argv:preview(sys.argv[2:] or list(kinds))
    else:sheetpack(3)
