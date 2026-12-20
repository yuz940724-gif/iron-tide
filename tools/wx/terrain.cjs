'use strict';
// Compile the approved 1254-square battlefield drawings into navigation,
// gradients, scenery and road grids. Drawings only feed these grids and radar.
// Run after editing tools/battlefields.json. No hand-placed paths at runtime.
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const { loadImage, createCanvas, Path2D } = require('@napi-rs/canvas');
const maps = require('../battlefields.json');
const root = path.resolve(__dirname, '../..'),
  art = path.join(root, 'art/land');
const { W, H, CELL, fieldStarts } = vm.runInNewContext(
  ['rules.js', 'world.js'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n') +
    '\n;({W,H,CELL,fieldStarts})',
);
const E = 1254,
  nx = W / CELL,
  ny = H / CELL,
  N = nx * ny;
const project = ([x, y]) => ({ x: Math.round((x * W) / E), y: Math.round((y * H) / E) });
const at = (p) => Math.floor(p.x / CELL) + nx * Math.floor(p.y / CELL);
function surface() {
  const canvas = createCanvas(nx, ny),
    g = canvas.getContext('2d');
  g.scale(nx / E, ny / E);
  g.lineJoin = g.lineCap = 'round';
  const read = () => {
    const a = g.getImageData(0, 0, nx, ny).data;
    return Uint8Array.from({ length: N }, (_, i) => +(a[i * 4 + 3] > 124));
  };
  return { g, read };
}
function shape(polys) {
  const { g, read } = surface();
  for (let p of polys) g.fill(new Path2D('M' + p + 'Z'));
  return read();
}
function lines(paths, width) {
  const { g, read } = surface();
  g.lineWidth = width;
  for (let p of paths || []) g.stroke(new Path2D(p));
  return read();
}
function keepComponent(grid, value, start, other) {
  if (grid[start] !== value) throw Error('Bad seed ' + start);
  let q = [start],
    seen = new Uint8Array(N);
  seen[start] = 1;
  for (let i = 0; i < q.length; i++)
    for (let d of [1, -1, nx, -nx]) {
      const a = q[i],
        j = a + d;
      if ((d === 1 && a % nx === nx - 1) || (d === -1 && !(a % nx)) || seen[j] || grid[j] !== value) continue;
      q.push(j);
      seen[j] = 1;
    }
  for (let i = 0; i < N; i++) if (grid[i] === value && !seen[i]) grid[i] = other;
}
function rows(data) {
  return Array.from({ length: ny }, (_, y) => data.slice(y * nx, (y + 1) * nx).join(''));
}
async function compile(m, id) {
  const image = await loadImage(path.join(__dirname, 'drafts', id + 3 + '.webp'));
  const mini = createCanvas(640, 640),
    ctx = mini.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, 640, 640);
  fs.writeFileSync(path.join(art, 'thumb' + (id + 3) + '.webp'), mini.toBuffer('image/webp', 92));
  // Sample the biome under each small foreground prop, not the painted shadows.
  const { g } = surface();
  g.drawImage(image, 0, 0, E, E);
  const rgb = g.getImageData(0, 0, nx, ny).data;
  const rocks = shape(m.stone),
    wet = shape(m.water.slice(0, m.water.length - (m.islands || 0))),
    reefs = shape(m.islands ? m.water.slice(-m.islands) : []),
    lanes = lines(m.paths.land, 33),
    flanks = lines(m.paths.side, 23),
    shipping = lines(m.paths.sea, 31),
    grid = new Uint8Array(N),
    height = new Uint8Array(N);
  if (m.slots.some(([x, y], s) => x !== fieldStarts[id][s][0] || y !== fieldStarts[id][s][1]))
    throw Error('Lobby starts differ from plan');
  const starts = m.slots.map(project),
    ore = m.local.map(project),
    gems = m.crystal.map(project),
    oil = m.wells.map(project),
    piers = m.dock.map(project);
  for (let i = 0; i < N; i++) {
    const x = ((i % nx) + 0.5) * CELL,
      y = (Math.floor(i / nx) + 0.5) * CELL;
    const near = (p, r) => (x - p.x) ** 2 + (y - p.y) ** 2 < r * r;
    grid[i] = shipping[i] ? 2 : reefs[i] ? 1 : wet[i] ? 2 : rocks[i] && !lanes[i] && !flanks[i] ? 1 : 0;
    if (
      starts.some((p) => near(p, 479)) ||
      [...ore, ...gems].some((p) => near(p, 188)) ||
      oil.some((p) => near(p, 128))
    )
      grid[i] = 0;
    if (piers.some((p) => near(p, 167))) grid[i] = 2;
  }
  keepComponent(grid, 0, at(starts[0]), 1);
  if (piers.length) keepComponent(grid, 2, at(piers[0]), 1);
  // Distance from the nearest cliff drives the short uphill grades on pass approaches.
  for (let i = 0; i < N; i++) height[i] = grid[i] === 1 ? 11 : 0;
  for (let pass = 10; pass > 0; pass--)
    for (let i = 0; i < N; i++) {
      if (grid[i] || height[i]) continue;
      if (
        (i % nx && height[i - 1] > pass) ||
        (i % nx !== nx - 1 && height[i + 1] > pass) ||
        height[i - nx] > pass ||
        height[i + nx] > pass
      )
        height[i] = pass;
    }
  const relief = [],
    roads = [],
    flora = [];
  for (let i = 0; i < N; i++) {
    const x = i % nx,
      y = Math.floor(i / nx),
      r = rgb[i * 4],
      v = rgb[i * 4 + 1],
      b = rgb[i * 4 + 2];
    const ravine = id === 1 && x < 66 && y > 64 && y < 153;
    const rise = Math.round(height[i] * (lanes[i] ? 0.32 : flanks[i] ? 0.52 : 0.93));
    relief.push(
      grid[i] === 2 ? '=' : grid[i] === 1 ? (ravine ? '~' : '#') : rise ? String.fromCharCode(64 + rise) : '.',
    );
    roads.push(!grid[i] && (lanes[i] || flanks[i]) ? '1' : '0');
    const woods = id === 0 ? v > r * 0.95 && v > b * 1.4 && v < 87 : id === 2 && r < 117 && v < 128 && v >= r;
    flora.push(grid[i] || lanes[i] || flanks[i] ? '0' : woods ? '2' : height[i] >= 4 ? '1' : '0');
  }
  console.log(
    m.name,
    grid.reduce((c, v) => (c[v]++, c), [0, 0, 0]),
    piers,
  );
  return {
    atlas: id + 1,
    bridges: [],
    starts,
    ore,
    gems,
    oil,
    piers,
    relief: rows(relief),
    roads: rows(roads),
    flora: rows(flora),
  };
}
const plans = maps.map(({ local, crystal, wells, dock, labels, paths }) => ({
  local,
  crystal,
  wells,
  dock,
  labels,
  paths,
}));
fs.writeFileSync(
  path.join(art, 'plans.js'),
  '// Generated by tools/wx/terrain.cjs\nconst atlasPlans=' + JSON.stringify(plans) + ';\n',
);
Promise.all(maps.map(compile))
  .then((data) => fs.writeFileSync(path.join(art, 'atlas.json'), JSON.stringify(data) + '\n'))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
