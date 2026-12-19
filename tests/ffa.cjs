'use strict';
// Headless, deterministic tests of shared battle rules and AI in 3/4-country games.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, STEP, NEUTRAL, dist, factions, landInfo, H, W, D } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match, STEP, NEUTRAL, dist, factions, landInfo, H, W, D};})()',
);
const create = (map = 0, slots = 4) =>
  new Match({ map, country: 0, enemies: [1, 2, 3].slice(0, slots - 1), diff: 1 }, terrain[map]);
const snapshot = (game) => JSON.parse(JSON.stringify(game.data()));
const restore = (data) => new Match(data.opt, terrain[data.opt.map], data);
function advance(game, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP) && game.result < 0; i++) game.tick();
}

for (const slots of [3, 4]) {
  for (let map = 0; map < terrain.length; map++) {
    const game = create(map, slots);
    assert.equal(game.p.length, slots);
    assert.equal(game.own(NEUTRAL, 'oil').length, 4);
    const bases = game.a.filter((a) => a.k === 'mcv');
    assert.equal(bases.length, slots);
    for (const [s, base] of bases.entries()) {
      assert.equal(base.s, s);
      assert.equal(game.p[s].money, 10000);
      assert.equal(game.checkSite(s, 'hq', base, true), '');
      assert.equal(game.ores.filter((o) => dist(o, base) < 950).length, 22);
      const destination = bases[(s + 1) % slots];
      assert.ok(dist(game.world.route(0, base, destination).at(-1), destination) < 1);
      const targets = new Set();
      for (let wave = 0; wave < slots - 1; wave++) targets.add(game.opponent(s, wave));
      assert.equal(targets.size, slots - 1);
      assert.ok(!targets.has(s));
    }
    assert.ok(game.deploy(bases[0]));
    advance(game, 3);
    for (const [s, base] of bases.entries()) {
      assert.equal(base.k, 'hq');
      const dock = game.suggest(s, 'dock');
      assert.ok(dock && landInfo(game.world.map, dock.x, dock.y).wet);
      assert.equal(game.checkSite(s, 'dock', dock), '');
      assert.equal(game.checkSite(base.y > H / 2 ? 1 : 0, 'dock', dock), '请选择己方海岸');
    }
    let crossfire = false;
    game.notify = (type, a) => {
      if (type === 'fire' && a.s) {
        const target = game.alive(game.bullets.at(-1).id);
        if (target && target.s !== 0 && target.s !== a.s) crossfire = true;
      }
    };
    // Let the last commander complete its first march across the larger map.
    const lastDeparture = Math.max(...game.ais.slice(1).map((a) => a.wave));
    advance(game, lastDeparture + 90 - game.time);
    assert.ok(crossfire, 'AI must fight AI');
    for (let s = 1; s < slots; s++) {
      assert.ok(game.p[s].earned > 0, 'independent economy');
      assert.ok(game.ais[s].n > 0, 'independent attack wave');
    }
    const resumed = restore(snapshot(game));
    advance(game, 8);
    advance(resumed, 8);
    assert.deepEqual(snapshot(resumed), snapshot(game));
    console.log(slots + ' countries · map ' + map + ' · deployment, resources, AI combat and resume passed');
  }
}

// Elimination is per side, not per building. Wells become neutral again.
{
  const initial = create();
  const well = initial.own(NEUTRAL, 'oil')[0];
  well.s = 2;
  initial.add('mcv', 2, 1200, 1520);
  initial.add('tank', 2, 1200, 1620);
  initial.own(2, 'mcv')[0].hp = 0;
  initial.tick();
  assert.equal(initial.p[2].eliminated, false);
  const game = restore(snapshot(initial));
  assert.equal(game.own(2, 'oil').length, 1, 'new side 2 is not neutral');
  const messages = [];
  game.notify = (type, e) => {
    if (type === 'msg') messages.push(e.text);
  };
  for (const s of [2, 1, 3]) {
    game.own(s, 'mcv')[0].hp = 0;
    game.tick();
    assert.equal(game.p[s].eliminated, true);
    assert.equal(game.result, s === 3 ? 0 : -1);
    assert.ok(!game.a.some((a) => a.s === s));
    assert.equal(game.own(NEUTRAL, 'oil').length, 4);
    if (s !== 3) assert.ok(messages.at(-1).includes(factions[game.p[s].c]));
  }
  const loss = create();
  loss.own(0, 'mcv')[0].hp = 0;
  loss.tick();
  assert.equal(loss.result, 1);
}

// Splash reaches all opposing factions but cannot harm allies or oil wells.
{
  const game = create();
  const well = game.own(NEUTRAL, 'oil')[0];
  const tanks = game.p.map((_, s) => game.add('tank', s, well.x, well.y));
  game.bullets.push({ k: 'missile', s: 2, x: well.x, y: well.y, t: 0, duration: 0, damage: 100, radius: 300 });
  game.updateShots(STEP);
  for (const t of tanks) assert.equal(t.max - t.hp, t.s === 2 ? 0 : 100);
  assert.equal(well.hp, well.max);
}

// A saved duel from the original release has no enemies array and one AI state.
{
  const initial = create(0, 2);
  advance(initial, 30);
  const legacy = snapshot(initial);
  delete legacy.opt.enemies;
  for (const p of legacy.p) delete p.eliminated;
  for (const a of legacy.a) if (a.s === NEUTRAL) a.s = 2;
  legacy.ai = legacy.ais[1];
  delete legacy.ais;
  const resumed = restore(legacy);
  advance(initial, 35);
  advance(resumed, 35);
  assert.deepEqual(snapshot(resumed), snapshot(initial));
}

// Pre-expansion saves have 4800-wide coordinates, old grid IDs, and no
// mapWidth. Orders scale with the terrain, while aircraft keep apron spacing.
{
  const m = new Match({ country: 1, enemy: 0, map: 0, diff: 1 }, terrain[0]);
  const oldPositions = [
    [800, 4180],
    [4000, 1580],
    [1850, 3830],
    [2950, 1930],
    [900, 1300],
    [3900, 4460],
  ];
  for (const [i, a] of m.a.entries()) [a.x, a.y] = oldPositions[i];
  m.ores = [{ id: 0, x: 386, y: 4450, q: 355, gem: false, seed: 0.5 }];
  const tank = m.add('tank', 0, 1800, 4200);
  tank.route = [{ x: 2200, y: 3920 }];
  tank.goal = 2212;
  tank.order = { kind: 'move', x: 2800, y: 4160 };
  const field = m.add('airfield', 0, 1270, 4100);
  field.rally = { x: 2300, y: 2800 };
  const jet = m.spawn(0, 'jet', field);
  Object.assign(jet, { ammo: 0, flight: 'resupply', refill: 4.5 });
  const fighter = m.spawn(0, 'fighter', field);
  m.scans.push({ x: 2800, y: 1800, until: 17, s: 0 });
  m.bullets.push({
    k: 'missile',
    s: 1,
    source: m.a[1].id,
    sx: 4000,
    sy: 1580,
    x: 800,
    y: 4180,
    t: 1,
    duration: 5.5,
    damage: 1400,
    radius: 348,
  });
  const legacy = snapshot(m);
  delete legacy.mapWidth;
  for (const p of legacy.p) delete p.raids;
  legacy.ais[1].wave = 120;
  const game = restore(legacy);
  assert.equal(game.mapWidth, W);
  assert.equal(game.ai.wave, m.ai.wave);
  assert.equal(game.ores[0].q, 355);
  assert.deepEqual([game.ores[0].x, game.ores[0].y], [579, 6675]);
  const moving = game.alive(tank.id);
  assert(!moving.route.length && moving.goal === undefined);
  assert.deepEqual(moving.order, { kind: 'move', x: 4200, y: 6240 });
  const home = game.alive(field.id),
    parked = game.alive(jet.id);
  assert.deepEqual(home.rally, { x: 3450, y: 4200 });
  assert.deepEqual(game.alive(fighter.id).patrol, home.rally);
  assert(dist(parked, home) < D.airfield.size && dist(parked, parked.pad) < 1);
  assert.equal(parked.refill, 4.5);
  assert.deepEqual(game.scans[0], { x: 4200, y: 2700, until: 17, s: 0 });
  const shot = game.bullets[0];
  assert.deepEqual([shot.sx, shot.sy, shot.x, shot.y], [6000, 2370, 1200, 6270]);
  assert.deepEqual(snapshot(restore(snapshot(game))), snapshot(game), 'must not enlarge twice');
  advance(game, 1);
  assert(moving.x > 2700 && moving.x < 2900, 'replanned order resumes at normal speed');
}

// A job follows the selected facility's rally point, with a live fallback on destruction.
{
  const game = create();
  assert.ok(game.deploy(game.a[0]));
  const first = game.add('barracks', 0, 500, 6400);
  const second = game.add('barracks', 0, 1400, 6400);
  first.rally = { x: 350, y: 6600 };
  second.rally = { x: 1400, y: 6600 };
  game.refresh();
  assert.ok(game.enqueue(0, 'rifle', second.id));
  assert.ok(game.enqueue(0, 'rifle', second.id));
  const resumed = restore(snapshot(game));
  resumed.production(0, 3);
  assert.equal(resumed.own(0, 'rifle')[0].order.x, second.rally.x);
  resumed.sell(resumed.alive(second.id));
  resumed.production(0, 3);
  assert.equal(resumed.own(0, 'rifle')[1].order.x, first.rally.x);
}
console.log('Elimination, splash, legacy save and production source checks passed.');
