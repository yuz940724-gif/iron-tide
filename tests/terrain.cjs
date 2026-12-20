'use strict';
const assert = require('node:assert/strict');
const path = require('node:path'),
  fs = require('node:fs'),
  vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const data = JSON.parse(read('art/land/atlas.json')),
  design = JSON.parse(read('tools/battlefields.json'));
const { Match, World, STEP, W, H, ix, center, NO_ROUTE, ROCK, dist, routeTo, plane, D } = vm.runInThisContext(
  '(()=>{' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,World,STEP,W,H,ix,center,NO_ROUTE,ROCK,dist,routeTo,plane,D}})()',
);
const project = ([x, y]) => ({ x: (x * W) / 1254, y: (y * H) / 1254 });
function make(map, country = 0, n = 4) {
  const enemies = Array.from({ length: n - 1 }, (_, j) => (country + j + 1) % 4);
  return new Match({ map, diff: 1, country, enemies }, data[map]);
}
function checkPath(world, t, a, b) {
  const route = world.route(t, a, b);
  assert.ok(route.length && dist(route.at(-1), b) < 1);
  for (const to of route) {
    assert.ok(world.line(t, a, to));
    a = to;
  }
  return route.length;
}
for (let id = 0; id < 3; id++) {
  const m = data[id],
    draft = design[id],
    w = new World(m),
    naval = id === 2;
  assert.equal(w.naval, naval);
  assert.deepEqual(m.bridges, []);
  const field = w.field(0, ix(m.starts[0].x, m.starts[0].y));
  for (let i = 0; i < field.length; i++) if (w.mask[0][i]) assert.notEqual(field[i], NO_ROUTE, 'stranded land');
  for (const [s, p] of m.starts.entries()) {
    assert.ok(dist(p, project(draft.slots[s])) < 1);
    assert.ok(dist(p, m.ore[s]) < 840);
    for (const point of [...m.starts, ...m.ore, ...m.oil, ...m.gems]) checkPath(w, 0, p, point);
  }
  if (naval) for (const a of m.piers) for (const b of m.piers) checkPath(w, 1, a, b);
  if (id === 0) assert(checkPath(w, 0, m.starts[0], m.starts[1]) >= 3);
  if (id === 1) assert(w.line(0, project([602, 542]), project([966, 696])));
  const steep = w.height.findIndex((k) => k === ROCK),
    rock = center(steep);
  assert(!w.free(0, steep));
  const game = make(id);
  assert(game.checkSite(0, 'hq', rock, true));
  assert(!w.line(0, m.starts[0], rock));
  assert(w.line(2, m.starts[0], rock));
  assert(!game.clearShot({ ...m.starts[0], k: 'tank' }, { ...rock, k: 'tank' }));
  assert(game.clearShot({ ...m.starts[0], k: 'siege' }, { ...rock, k: 'tank' }));
  assert(
    w.height.some((z, i) => z > 0 && z < 11 && w.climb({ k: 'tank', ...center(i + 1) }, center(i), 40) < 1),
  );
  for (let n = 2; n <= 4; n++)
    for (let c = 0; c < 4; c++) {
      const g = make(id, c, n);
      for (const [s, p] of g.p.entries()) {
        const mcv = g.own(s, 'mcv')[0];
        assert.equal(g.own(s, 'mcv').length, 1);
        assert.equal(p.money, 10000);
        assert(g.ores.filter((o) => dist(mcv, o) <= g.sight(mcv)).length >= 18);
        assert(g.deploy(mcv));
        assert.equal(g.suggest(s, 'dock') !== null, naval);
        if (p.c === 3) assert.equal(routeTo(p.c, 'radar', naval).includes('dock'), naval);
        for (const k of [
          'power',
          'refinery',
          'barracks',
          'factory',
          ...(naval ? ['dock'] : []),
          'radar',
          'airfield',
          'lab',
        ]) {
          const pt = g.suggest(s, k);
          assert(pt, 'site ' + [id, n, c, s, k]);
          assert.equal(g.checkSite(s, k, pt), '');
          g.add(k, s, pt.x, pt.y);
          g.refresh();
        }
        const post = g.own(s, 'barracks')[0];
        assert.equal(g.setRally(post, rock), false);
        if (naval) {
          const dock = g.own(s, 'dock')[0];
          const ship = g.spawn(s, 'boat', dock);
          assert(g.world.free(1, ix(ship.x, ship.y)));
        }
      }
      g.recount();
      const snap = JSON.parse(JSON.stringify(g.data()));
      const resumed = new Match(snap.opt, m, snap);
      assert.equal(resumed.battlefield, id + 1);
      assert.deepEqual(resumed.p, g.p);
      assert.equal(resumed.ores.length, g.ores.length);
    }
  console.log(draft.name, 'land, placement, national prerequisites, saves and docks passed');
}
// Run real movement and unit separation through mountain and harbor approaches.
function convoy(id, sea, from, to) {
  const g = make(id),
    m = data[id],
    points = sea ? m.piers : m.starts,
    t = +sea;
  g.computer = () => {};
  const start = points[from],
    end = points[to],
    squad = [];
  for (let i = 0; i < (sea ? 6 : 18); i++) {
    const k = sea ? (i % 2 ? 'boat' : 'frigate') : ['tank', 'rocket', 'rifle'][i % 3];
    const near = { x: start.x + ((i % 4) - 1.5) * 62, y: start.y + Math.floor(i / 4) * 53 - 100 };
    const p = center(g.world.nearest(t, near));
    squad.push(g.add(k, 0, p.x, p.y));
  }
  // Remove opposing fire as a variable without changing movement.
  for (const a of g.a) if (a.k === 'mcv' && a.s > 0) a.x = 50;
  g.command(squad, end, 'move');
  for (let i = 0; i < 200 / STEP; i++) {
    g.tick();
    for (const a of squad) assert(g.world.mask[t][ix(a.x, a.y)], 'illegal step');
    if (squad.every((a) => !a.order)) break;
  }
  const arrived = squad.filter((a) => dist(a, end) < 440);
  console.log(
    design[id].name,
    sea ? 'sea' : 'land',
    from,
    to,
    'arrived',
    arrived.length + '/' + squad.length,
    Math.round(g.time),
  );
  assert.equal(
    arrived.length,
    squad.length,
    JSON.stringify(squad.filter((a) => dist(a, end) >= 440).map((a) => [a.k, a.x, a.y, a.order?.kind])),
  );
}
for (let i = 0; i < 3; i++) convoy(i, false, 0, 1);
convoy(2, true, 0, 1);
convoy(2, true, 2, 3);
