'use strict';
// Bake the desktop icon library once. The mini game doesn't require SVG support,
// Path2D, remote fonts or a DOM. Also include lightweight lobby portraits so that
// viewing a country never downloads the fleet/battlefield packages.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createCanvas, loadImage, Path2D } = require('@napi-rs/canvas');
module.exports = async function buildInterface(root, put) {
  const read = (f) => fs.readFileSync(path.join(root, f));
  const { paths, flag } = vm.runInNewContext(read('icons.js').toString() + '\n;({paths,flag})');
  const keys = Object.keys(paths);
  const palette = ['#f4fbff', '#10171c', '#ffcd55', '#68ffbf'];
  const sheet = createCanvas(keys.length * 52, 4 * 52 + 50 + 110);
  const g = sheet.getContext('2d');
  for (const [i, key] of keys.entries()) {
    const glyph = new Path2D(paths[key]);
    for (const [j, color] of palette.entries()) {
      g.save();
      g.translate(i * 52 + 2, j * 52 + 2);
      g.scale(2, 2);
      g.strokeStyle = color;
      g.fillStyle = color;
      g.lineWidth = key === 'pause' ? 4 : 2.3;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      if (key === 'power') g.fill(glyph);
      else g.stroke(glyph);
      g.restore();
    }
  }
  for (let i = 0; i < 4; i++) {
    const svg = flag(i).replace('class="flag"', 'width="72" height="48" xmlns="http://www.w3.org/2000/svg"');
    const img = await loadImage(Buffer.from(svg));
    g.drawImage(img, 76 * i, 209, 72, 48);
  }
  for (const [i, k] of [
    'volley',
    'jet',
    'heavy',
    'ship',
    'radar',
    'power',
    'refinery',
    'barracks',
    'factory',
    'airfield',
    'lab',
    'dock',
  ].entries()) {
    const group = i < 4 ? 'units' : 'structures';
    const asset = JSON.parse(read('art/' + group + '/manifest.json'))[k + '0'];
    const im = await loadImage(read('art/' + group + '/' + asset.file));
    const s = Math.min(144 / asset.w, 104 / asset.h);
    const w = asset.w * s,
      h = asset.h * s;
    g.drawImage(
      im,
      asset.x + (asset.n ? 2 * asset.w : 0),
      asset.y,
      asset.w,
      asset.h,
      150 * i + 75 - w / 2,
      312 - h / 2,
      w,
      h
    );
  }
  put('interface.png', sheet.toBuffer('image/png'));
  put('victory.jpg', read('art/victory.jpg'));
  put('squad.png', read('art/squad.png'));
  return keys;
};
