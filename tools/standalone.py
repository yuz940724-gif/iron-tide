"""Inline the entire site for offline play. Uses only the Python standard library."""
from pathlib import Path
import base64, sys, re, json
root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1]) if len(sys.argv)>1 else root/'IronTide.html'
if out.resolve()==root/'index.html':
    raise SystemExit("Use a different output file")
def read(f):
    return (root/f).read_text(encoding='utf-8')
def binary(f,mime):
    return "data:"+mime+";base64,"+base64.b64encode((root/f).read_bytes()).decode('ascii')
data={}
for file in sorted((root/'art').rglob('*')):
    if not file.is_file():continue
    name=file.relative_to(root).as_posix()
    if name in ['art/cover.webp','art/mark.svg']:continue
    if file.suffix=='.json':data[name]=json.loads(read(name))
    if file.suffix=='.bin':data[name]=base64.b64encode(file.read_bytes()).decode('ascii')
    if file.suffix=='.png':data[name]=binary(name,'image/png')
    if file.suffix=='.webp':data[name]=binary(name,'image/webp')
html=re.sub(r'(\.(?:css|js))\?v=[a-z0-9.-]+(?=")', r'\1', read('index.html'))
css=read('style.css').replace("art/cover.webp",binary("art/cover.webp","image/webp"))
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
html=re.sub('<link rel="preload".*?>','',html)
html=html.replace('art/mark.svg',binary('art/mark.svg','image/svg+xml'))
html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>\n'+read(m.group(1))+'\n</script>',html)
html=html.replace('</head>','<script>window.PACK='+json.dumps(data,separators=(',',':')).replace('<','\\u003c')+'</script>\n</head>')
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(html,encoding='utf-8')
print(out, out.stat().st_size, 'bytes')
