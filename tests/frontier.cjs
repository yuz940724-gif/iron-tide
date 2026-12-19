'use strict';
// node tests/frontier.cjs — run the enlarged battlefield without a DOM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, W, H, CELL, STEP, NEUTRAL, dist, landInfo, ix, center } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,D,W,H,CELL,STEP,NEUTRAL,dist,landInfo,ix,center};})()',
);
assert.deepEqual([W, H], [7200, 8640]);

function clearRoute(world, type, start, end) {
  const route = world.route(type, start, end);
  assert.ok(route.length && dist(route.at(-1), end) < 1, 'route did not reach the requested cell');
  let from = start;
  for (const to of route) {
    assert(world.line(type, from, to), 'route crosses blocked terrain');
    from = to;
  }
}

for (const map of terrain.keys()) {
  for (const slots of [2, 3, 4]) {
    const m = new Match({ map, country: 0, enemies: [1, 2, 3].slice(0, slots - 1), diff: 1 }, terrain[map]);
    // Identical orders and timings on every side. No production speed or income overrides.
    m.computer = () => {};
    const { world } = m;
    const stage = world.map;
    const wells = m.own(NEUTRAL, 'oil');
    const bases = m.a.filter((a) => a.k === 'mcv');
    assert.equal(bases.length, slots);
    assert.equal(wells.length, 4);
    assert.equal(stage.top.length, W);
    assert.equal(stage.bottom.length, W);
    assert.equal(m.ores.length, slots === 2 ? 98 : 124);
    assert.equal(
      m.ores.reduce((sum, o) => sum + o.q, 0),
      slots === 2 ? 78060 : 96360,
    );
    const onRoad = ({ x, y }) =>
      stage.roads[Math.floor((y * stage.roads.length) / H)][Math.floor((x * stage.roads[0].length) / W)] ===
      '1';
    for (const well of wells) {
      assert(!onRoad(well) && !landInfo(stage, well.x, well.y).wet);
      assert(m.ores.every((o) => dist(o, well) > 450));
    }
    assert(m.trees.every((a) => !onRoad(a) && !landInfo(stage, a.x, a.y).wet));
    for (const [i, ore] of m.ores.entries()) {
      assert.equal(i, ore.id);
      assert(world.free(0, ix(ore.x, ore.y)));
    }

    for (const base of bases) {
      const near = m.ores.filter((o) => dist(o, base) < 950);
      assert.equal(near.length, 22);
      assert.equal(near.filter((o) => o.gem).length, 4);
      assert.equal(
        near.reduce((sum, o) => sum + o.q, 0),
        16620,
      );
      for (const other of bases) {
        if (base === other) continue;
        assert(dist(base, other) >= 4600);
        clearRoute(world, 0, base, other);
      }
    }
    for (const base of bases) {
      assert(m.deploy(base));
      const dock = m.suggest(base.s, 'dock');
      assert(dock && landInfo(stage, dock.x, dock.y).wet);
      assert.equal(m.checkSite(base.s, 'dock', dock), '');
    }

    // Every bridge must carry ground units north/south. The water lane
    // underneath must remain navigable to ships from one edge to the other.
    for (const { x } of stage.bridges) {
      const start = { x, y: stage.top[x] * 2 - 240 };
      const end = { x, y: stage.bottom[x] * 2 + 240 };
      assert(world.line(0, start, end));
      assert(world.free(1, ix(x, (start.y + end.y) / 2)));
    }
    const channel = (x) => ({ x, y: stage.top[x] + stage.bottom[x] });
    clearRoute(world, 1, channel(200), channel(W - 200));

    for (const k of ['power', 'refinery']) {
      for (const { s } of bases) assert(m.enqueue(s, k));
      for (let i = 0; i < (D[k].time + 1) / STEP; i++) m.tick();
      for (const { s } of bases) assert(m.place(s, k, m.suggest(s, k)));
    }
    const first = [];
    for (let i = 0; i < 90 / STEP; i++) {
      m.tick();
      for (const { s } of bases) if (m.p[s].earned) first[s] ??= i * STEP;
    }
    assert.equal(first.length, slots);
    assert(Math.max(...first) < 10 && Math.max(...first) - Math.min(...first) < 1.5);
    for (const p of m.p) assert(p.earned > 7400 && p.earned <= 16620);
    assert(Math.max(...m.p.map((p) => p.earned)) - Math.min(...m.p.map((p) => p.earned)) <= 500);

    if (slots !== 4) continue;
    // Reuse a partial local field for a long route, then churn the cache.
    // The lower-right part of the grid has indices beyond signed 16-bit range.
    const distant = { x: W - 220, y: H - 220 };
    const near = { x: W - 460, y: H - 460 };
    assert(ix(distant.x, distant.y) > 32767);
    world.field(0, ix(distant.x, distant.y), ix(near.x, near.y));
    clearRoute(world, 0, { x: 420, y: 240 }, distant);
    for (let i = 1; i < 100; i++) {
      const start = center(ix(i * CELL, 260));
      const end = center(ix(W - i * CELL, H - 260));
      clearRoute(world, 0, start, end);
    }
    const cacheSize = Array.from(world.paths.values()).reduce((sum, p) => sum + p.next.byteLength, 0);
    assert(cacheSize <= 4 * 1024 * 1024);
    m.refresh();
    assert.equal(world.paths.size, 0);
  }
  console.log(
    'Passed map',
    map,
    '2/3/4 sides, resources, mining, docks, land and water crossings, route cache',
  );
}
