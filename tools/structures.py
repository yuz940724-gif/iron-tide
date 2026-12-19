"""Build the original Tide building atlas. Requires C++17, Python 3 and Pillow.
If cwebp is available, quantize flat areas without chroma subsampling.
PREVIEW=1 writes inspection sheets to tools/.
"""
from pathlib import Path
from PIL import Image
from tempfile import TemporaryDirectory
import json
import os
import shutil
import subprocess as sp

root = Path(__file__).resolve().parent
out = root.parent / "art" / "structures"
out.mkdir(parents=True, exist_ok=True)
items = {}
with TemporaryDirectory() as tmp:
    work = Path(tmp)
    sp.run([os.getenv("CXX", "c++"), "-O3", "-std=c++17",
            str(root/"structures.cpp"), "-o", str(work/"structures")],check=True)
    sp.run([str(work/"structures"), tmp],check=True)
    for p in work.glob("*.raw"):
        with p.open("rb") as f:
            w,h,ax,ay = map(int, f.readline().split())
            im=Image.frombytes("RGBA",(w,h),f.read()).resize((w//2,h//2),Image.Resampling.LANCZOS)
            items[p.stem] = im,ax//2,ay//2

atlas=Image.new("RGBA",(2048,4096))
x=y=r=0
manifest={}
for name,(im,ax,ay) in sorted(items.items(),key=lambda a:(-a[1][0].height,a[0])):
    if x+im.width>2048:
        y += r
        x=r=0
    atlas.paste(im,(x,y))
    manifest[name]=dict(file="industrial.webp",x=x,y=y,w=im.width,h=im.height,ax=ax,ay=ay,scale=2)
    x+=im.width
    r=max(r,im.height)
assert y+r<=4096
atlas=atlas.crop((0,0,2048,y+r))
# Leave transparent margin on every cell. This also guards against stray
# triangles and interpolation bleeding when drawing neighbouring sprites.
for name,(im,ax,ay) in items.items():
    left, top, right, bottom = im.getbbox()
    assert 0<ax<im.width and 0<ay<im.height, name
    assert min(left,top,im.width-right,im.height-bottom)>=1, name
with TemporaryDirectory() as tmp:
    target=Path(tmp)/"industrial.webp"
    encoder=shutil.which("cwebp")
    if encoder:
        src=Path(tmp)/"industrial.png"
        atlas.save(src,compress_level=0)
        sp.run([encoder,"-quiet","-near_lossless","50","-m","5",
                str(src),"-o",str(target)], check=True)
    else:
        atlas.save(target,lossless=True,method=4)
    with Image.open(target) as decoded:
        assert decoded.size==atlas.size and decoded.mode=="RGBA"
        decoded.load()
    (out/target.name).write_bytes(target.read_bytes())
for key,angle in (("turret",7),("flak",1)):
    for i in range(2):
        name=key+str(i)
        variant=f"{name}_{angle}"
        manifest[name]=manifest[variant]
        items[name]=items[variant]
(out/"manifest.json").write_text(json.dumps(manifest,indent=2,sort_keys=True)+"\n")
print(len(manifest),atlas.size, "bytes:",(out/"industrial.webp").stat().st_size)

# Review at native game size and 2x on a muted grass-like fill.
if os.getenv("PREVIEW"):
    order="hq power refinery barracks factory radar lab airfield dock turret flak missile oil".split()
    for k in (1,2):
        names=[key+str(i) for i in (0,1,2) for key in order if key+str(i) in items]
        cols=4 if k==2 else 6
        if k==2:names=[n for n in names if n.endswith("0")]
        cw,ch=236*k,180*k
        review=Image.new("RGB",(min(cols,len(names))*cw,((len(names)+cols-1)//cols)*ch),"#74875c")
        for j,name in enumerate(names):
            im,ax,ay=items[name]
            if k==1: im=im.resize((im.width//2,im.height//2),Image.Resampling.LANCZOS)
            left=(j%cols)*cw+cw//2-ax*k//2
            top=(j//cols)*ch+ch-54*k-ay*k//2
            review.paste(im,(left,top),im)
        review.save(root/("structures-preview"+str(k)+".png"))

    directions=Image.new("RGB",(8*190,4*176),"#716b59")
    for k,key in enumerate(("turret0","flak0","turret1","flak1")):
        for j in range(8):
            im,x,y=items[f"{key}_{j}"]
            directions.paste(im,(j*190+94-x,k*176+129-y),im)
    directions.save(root/"structures-directions.png")
