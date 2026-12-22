'use strict';
// Produce a portable H5 project. The public preview reuses the v19 files by
// path. A station, including its local preview, must carry every file it reads.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '../..');
if (!process.argv[2]) throw Error('请指定新的导出目录');
const dest = path.resolve(process.argv[2]),
  source = path.join(root, 'douyin'),
  media = path.join(root, 'mini/game');
if (dest.startsWith(root + path.sep) || fs.existsSync(dest)) throw Error('请使用仓库外的新目录');
const h5 = path.join(dest, 'h5'),
  art = path.join(h5, 'detail/assets');
const copy = (from, to) => fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
const read = (f) => fs.readFileSync(f, 'utf8');
const put = (f, s) => fs.writeFileSync(f, s, { flag: 'wx' });
fs.mkdirSync(h5, { recursive: true });
for (const entry of [
  'assets',
  'detail',
  'scenes',
  'surface.js',
  'view-options.js',
  'main.js',
  'services.js',
  'battle.js',
  'engine.js',
  'sprites.js',
  'field.js',
  'openplay.json',
])
  copy(path.join(source, entry), path.join(h5, entry));
for (const dir of ['buildings', 'fleet', 'scenery', 'models', 'map3', 'map4', 'map5']) {
  for (const name of fs.readdirSync(path.join(media, dir)).filter((f) => /\.(bin|jpg|png)$/.test(f))) {
    copy(path.join(media, dir, name), path.join(art, dir, name));
  }
}
for (const file of ['interface.png', 'squad.png', 'thumb3.jpg', 'thumb4.jpg', 'thumb5.jpg'])
  copy(path.join(media, file), path.join(art, file));
put(path.join(h5, 'host.js'), read(path.join(source, 'host.js')).replace('../mini/game/', 'detail/assets/'));
put(path.join(h5, 'index.html'), read(path.join(source, 'index.html')).replace('../art/mark.svg', 'data:,'));
copy(path.join(__dirname, 'prepare.cjs'), path.join(dest, 'prepare.cjs'));
copy(path.join(source, 'README.md'), path.join(dest, 'README.md'));
const files = fs.readdirSync(h5, { recursive: true }).filter((f) => fs.statSync(path.join(h5, f)).isFile());
for (const file of files) {
  if (!/\.(js|json|html|mp3|jpg|png|bin)$/.test(file)) throw Error('Unexpected type ' + file);
  if (
    /\.(js|html|json)$/.test(file) &&
    /\.\.\/(art|mini)\/|__station|stationTest|https?:\/\//.test(read(path.join(h5, file)))
  )
    throw Error('External or debug reference ' + file);
}
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(h5, f)).size, 0);
console.log('H5 源码和素材', files.length, '个文件', bytes, '字节', dest);
