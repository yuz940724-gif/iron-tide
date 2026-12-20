'use strict';
// From the hand-authored route and collision masks, bake sunlight, material
// colours and a lossless elevation grid. The game projects the mesh at runtime.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process');
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const maps = require('../battlefields.json'),
  atlas = require('../../art/land/atlas.json');
const root = path.join(__dirname, '../../art/land');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'iron-terrain-'));
const exe = path.join(temp, 'relief');
const W = 2880,
  H = 3456;
function pack(raw, offset, w, h, file, q) {
  const c = createCanvas(w, h),
    g = c.getContext('2d'),
    img = g.createImageData(w, h);
  img.data.set(raw.subarray(offset, offset + w * h * 4));
  g.putImageData(img, 0, 0);
  const data = q ? c.toBuffer('image/webp', q) : c.toBuffer('image/png');
  fs.writeFileSync(path.join(root, file), data);
  console.log(file, w, h, data.length);
}
function compile(id) {
  const m = maps[id],
    a = atlas[id],
    c = createCanvas(W, H),
    g = c.getContext('2d');
  g.scale(W / 1254, H / 1254);
  g.lineJoin = g.lineCap = 'round';
  // Brush a narrow road centreline. The sculptor computes shoulders, ruts and cuts.
  for (const [kind, color] of [
    ['side', '#777'],
    ['land', '#fff'],
  ]) {
    g.lineWidth = 0.96;
    g.strokeStyle = color;
    for (const s of m.paths[kind]) g.stroke(new Path2D(s));
  }
  const rgb = g.getImageData(0, 0, W, H).data;
  const roads = Buffer.alloc(W * H);
  for (let i = 0; i < roads.length; i++) roads[i] = rgb[4 * i + 3] > 42 ? rgb[4 * i] : 0;
  const input = Buffer.concat([Buffer.from(a.relief.join('')), Buffer.from(a.flora.join('')), roads]);
  const raw = cp.execFileSync(exe, [id], { input, maxBuffer: 64e6, stdio: ['pipe', 'pipe', 'inherit'] });
  pack(raw, 0, W, H, id + 3 + '.webp', 89);
  const grid = raw.subarray(W * H * 4);
  pack(grid, 0, W / 4 + 1, H / 4 + 1, 'height' + (id + 3) + '.png');
  // Use heights from the same mesh in the simulation. Preserve all existing
  // blocked cells, water, port boundaries and the original road topology.
  a.relief = a.relief.map((line, y) =>
    Array.from(line, (tag, x) => {
      if ('#~='.includes(tag)) return tag;
      const offset = 4 * ((4 * y + 2) * (W / 4 + 1) + 4 * x + 2);
      const height = 4 * grid[offset] + grid[offset + 1] / 4 - 256;
      const level = Math.max(-8, Math.min(13, Math.round(height / 4)));
      return level ? String.fromCharCode(level > 0 ? 64 + level : 96 - level) : '.';
    }).join(''),
  );
}
try {
  cp.execFileSync(process.env.CXX || 'c++', [
    '-std=c++17',
    '-O3',
    '-fno-math-errno',
    path.join(__dirname, 'relief.cpp'),
    '-o',
    exe,
  ]);
  for (const id of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [0, 1, 2]) compile(id);
  fs.writeFileSync(path.join(root, 'atlas.json'), JSON.stringify(atlas) + '\n');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
