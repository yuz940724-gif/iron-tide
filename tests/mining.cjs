'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { Match, STEP, ix, NX, center, gridDistance } = vm.runInThisContext(
  '(()=>{' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match, STEP, ix, NX, center, gridDistance}})()',
);
const maps = JSON.parse(read('art/land/atlas.json'));
function arena() {
  const g = new Match({ country: 0, map: 0, diff: 1, enemy: 1 }, maps[0]);
  // Split a flat test ground into two disconnected regions.
  g.a = [];
  g.world.mask[0].fill(1);
  g.world.height.fill(0);
  for (let i = 0; i < g.world.mask[0].length; i += NX) g.world.mask[0][i + 40] = 0;
  const ref = g.add('refinery', 0, 480, 1200),
    a = g.add('miner', 0, 1430, 1200);
  g.ores = [
    { id: 0, x: 1680, y: 1200, q: 3000 },
    { id: 1, x: 1360, y: 1680, q: 3000 },
  ];
  g.refresh();
  return { g, a, ref };
}
function runFor(g, seconds, done = () => false) {
  const miners = g.a.filter((a) => a.k === 'miner');
  for (let n = 0; n < seconds / STEP && !done(); n++) {
    g.time += STEP;
    g.tickID++;
    for (const a of miners) g.behave(a, STEP);
    if (n % 2) g.separate();
  }
}
{
  const { g, a } = arena();
  Object.assign(a, { ore: 0, goal: ix(1680, 1200), route: [{ x: 1580, y: 1200 }] });
  runFor(g, 25, () => g.p[0].earned > 0);
  assert(g.p[0].earned >= 480, 'skip an unreachable nearby ore, even on a stale route');
  assert.equal(g.ores[0].q, 3000);
  assert(g.ores[1].q < 3000);
}
{
  const { g, a, ref } = arena();
  g.add('refinery', 0, 1920, 1200);
  g.refresh();
  Object.assign(a, { returning: true, cargo: 410 });
  runFor(g, 15, () => !a.cargo);
  assert.equal(g.p[0].earned, 410, 'nearest refinery is across a ravine');
  assert(gridDistance(a, ref) < 280);
}
{
  const { g, a, ref } = arena();
  g.ores[1].q = 0;
  runFor(g, 3);
  assert.equal(a.mineIssue, 'blocked');
  assert.equal(g.p[0].earned, 0);
  g.world.mask[0][ix(1600, 1200)] = 1;
  g.refresh();
  runFor(g, 10, () => a.returning);
  assert(a.cargo >= 480);
  ref.hp = 0;
  g.refresh();
  runFor(g, 1);
  const cargo = a.cargo;
  assert.equal(a.mineIssue, 'refinery');
  assert.equal(g.p[0].earned, 0);
  g.add('refinery', 0, 980, 1200);
  g.refresh();
  runFor(g, 12, () => !a.cargo);
  assert.equal(g.p[0].earned, Math.round(cargo));
  g.ores[0].q = 12;
  runFor(g, 20);
  assert.equal(g.p[0].earned, Math.round(cargo) + 12);
  assert.equal(a.mineIssue, 'empty');
  assert(!a.cargo);
}
{
  const { g, a } = arena();
  const tank = g.add('tank', 0, 1300, 1100);
  g.command([a, tank], { x: 600, y: 600 }, 'march');
  assert(!a.order, 'mixed march must not pull a miner off its route');
  assert(tank.order);
  g.command([a], { x: 1200, y: 1600 }, 'move');
  assert.equal(a.order.kind, 'move');
  g.command([a], a, 'stop');
  assert(!a.order);
  runFor(g, 5);
  assert(a.mining);
}
{
  const { g, ref } = arena();
  // Block the four neighbors of the usual production exit. Returning to the
  // factory and the first trip out both have to use a different perimeter.
  const cell = ix(ref.x + 92, ref.y + 107);
  for (const i of [cell + 1, cell - 1, cell + NX, cell - NX]) g.world.mask[0][i] = 0;
  g.refresh();
  const truck = g.spawn(0, 'miner', ref);
  const start = ix(truck.x, truck.y);
  assert.notEqual(start, cell, 'an isolated parking spot is not a valid exit');
  assert.equal(g.world.landRegion(start), g.world.landRegion(ix(1360, 1680)));
  assert(g.world.free(0, cell) && g.world.exits[0][cell] === 0);
  Object.assign(truck, center(ix(1200, 1200)));
  const fresh = g.add('power', 0, truck.x, truck.y);
  g.refresh();
  assert(g.world.free(0, ix(truck.x, truck.y)));
  assert(gridDistance(truck, fresh) < 280);
}
{
  const { g, a } = arena();
  Object.assign(a, { cargo: 270, returning: true });
  // A parked line of friendly armor cannot wedge the loaded truck forever.
  for (let y = 1080; y <= 1320; y += 32) g.add('heavy', 0, 1240, y).hold = true;
  runFor(g, 20, () => !a.cargo);
  assert.equal(g.p[0].earned, 270);
}
for (const map of maps.keys()) {
  const g = new Match({ country: 0, map, diff: 1, enemies: [1, 2, 3] }, maps[map]);
  for (let s = 0; s < 4; s++) {
    g.deploy(g.own(s, 'mcv')[0]);
    for (const k of [
      'power',
      'refinery',
      'barracks',
      'factory',
      'radar',
      'power',
      'lab',
      'airfield',
      'turret',
      'flak',
      'sam',
      'power',
    ]) {
      const site = g.suggest(s, k);
      g.add(k, s, site.x, site.y);
      g.refresh();
    }
    const ref = g.own(s, 'refinery')[0];
    for (let j = 0; j < 4; j++) g.spawn(s, 'miner', ref);
  }
  const deposits = [];
  g.notify = (event, p) => {
    if (event === 'income') deposits.push(p);
  };
  runFor(g, 90);
  for (let s = 0; s < 4; s++) {
    const payouts = deposits.filter((d) => d.s === s);
    assert(payouts.length >= 12, 'multiple loads map ' + map + ' base ' + s);
    assert.equal(
      payouts.reduce((n, d) => n + d.amount, 0),
      g.p[s].earned,
    );
    for (const a of g.own(s, 'miner')) assert(!a.mineIssue);
  }
  const snapshot = JSON.parse(JSON.stringify(g.data()));
  const restored = new Match(snapshot.opt, maps[map], snapshot);
  const before = restored.p.map((p) => p.earned);
  runFor(restored, 35);
  assert(
    restored.p.every((p, s) => p.earned > before[s]),
    'a saved haul resumes on all sides',
  );
  console.log('map', map, 'loads', deposits.length);
}
console.log('OK: unreachable ore and depot, road reopened, rebuilding, last cargo, manual orders and traffic');
