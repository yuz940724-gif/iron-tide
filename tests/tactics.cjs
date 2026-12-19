'use strict';
// Deterministic tactics tests. No DOM or browser required.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, dist, ix, plane, weaponRange } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,D,STEP,dist,ix,plane,weaponRange};})()',
);
function fixture(map = 0, country = 0) {
  const m = new Match({ map, country, enemy: (country + 1) % 4, diff: 1 }, terrain[map]);
  for (const a of m.a.slice(0, 2)) m.deploy(a);
  m.ai.next = 900;
  return m;
}
function step(m, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) m.tick();
}

function reload(m) {
  const save = JSON.parse(JSON.stringify(m.data()));
  return new Match(save.opt, terrain[save.opt.map], save);
}
function close(n, expected) {
  assert(Math.abs(n - expected) < 1e-6);
}
const home = { x: 2000, y: 6900 },
  goal = { x: 2700, y: home.y };

// Parked units may pursue briefly, then return. Hold prevents pursuit but
// never prevents firing. March resumes after contact. Move forces a retreat.
for (const mode of ['stop', 'hold', 'march', 'move']) {
  const m = fixture();
  const tank = m.add('tank', 0, home.x, home.y);
  const reach = weaponRange(m.p[0], 'tank');
  const intruder = m.add('rifle', 1, home.x + reach + 95, home.y);
  m.command([intruder], intruder, 'hold');
  m.command([tank], goal, mode);
  step(m, 2);
  if (mode === 'move') {
    assert(tank.x > home.x + 200);
    assert.equal(intruder.hp, intruder.max);
    assert.equal(tank.fire, -10);
  } else if (mode === 'hold') {
    assert.equal(tank.x, home.x);
    assert.equal(tank.fire, -10);
    intruder.x -= 115;
    step(m, 1);
    assert(tank.fire > 0);
    assert.equal(tank.x, home.x);
    assert(reload(m).alive(tank.id).hold);
    m.command([tank], goal, 'march');
    assert(!tank.hold);
  } else {
    assert(tank.fire > 0 && tank.x > home.x);
    step(m, 9);
    assert(intruder.hp <= 0);
    assert(dist(tank, mode === 'march' ? goal : home) < 18);
    assert(!tank.order && !tank.guard);
  }
}

// No automatic pursuit to the other side of the map. Ground-only
// units cannot be ordered to chase aircraft. Miners keep their work order.
{
  const m = fixture();
  const tank = m.add('tank', 0, home.x, home.y);
  const runner = m.add('scout', 1, home.x + weaponRange(m.p[0], 'tank') + 100, home.y);
  m.command([runner], runner, 'hold');
  step(m, 0.5);
  assert(tank.x > home.x);
  m.command([runner], { x: 4150, y: home.y }, 'move');
  step(m, 5);
  assert(dist(tank, home) < 18 && !tank.guard);
  const miner = m.add('miner', 0, 1600, 7200),
    air = m.add('heli', 1, 2200, 6700);
  assert.equal(m.command([tank, miner], air, 'attack', air), 0);
  assert(!tank.order && !miner.order);
}

// Automatic retargeting away from economic targets. Explicit focus overrides it.
{
  const m = fixture();
  const tank = m.add('tank', 0, home.x, home.y);
  const miner = m.add('miner', 1, home.x + 70, home.y);
  step(m, 0.25);
  assert.equal(tank.victim, miner.id);
  const threat = m.add('tank', 1, home.x + 185, home.y);
  step(m, 0.25);
  assert.equal(tank.victim, threat.id);
  m.command([tank], miner, 'attack', miner);
  step(m, 1);
  assert.equal(tank.order.id, miner.id);
}

// Anti-air detection is separate from ground vision. Armor is not hit by
// aerial bursts even when directly underneath the aircraft.
for (const k of ['sam', 'flak', 'flakcar', 'rocket', 'boat', 'frigate']) {
  const m = fixture(0, 3);
  m.p[0].up[2] = true;
  const defender = m.add(k, 0, home.x, home.y);
  const range = weaponRange(m.p[0], k, true);
  const target = m.add('heli', 1, home.x + range - 8, home.y);
  const underneath = m.add('tank', 1, target.x, target.y);
  assert(m.visible(target));
  if (k === 'sam') {
    assert(!m.visible(underneath));
    m.p[0].use = 999;
    assert(!m.visible(target));
    m.p[0].use = 0;
  }
  close(m.reach(defender, target), range + D.heli.r);
  assert(m.canFire(defender, target));
  m.fire(defender, target);
  const shot = m.bullets[0];
  assert.equal(shot.damage, D[k].airDamage ?? D[k].damage);
  close(shot.duration, (range - 8) / (k === 'sam' ? 1650 : 1500));
  m.updateShots(2);
  assert.equal(target.hp, target.max - shot.damage);
  assert.equal(underneath.hp, underneath.max);
}
{
  const m = fixture();
  const aa = m.add('flakcar', 0, home.x, home.y);
  const rifle = m.add('rifle', 1, home.x + 115, home.y);
  m.command([rifle], rifle, 'hold');
  step(m, 0.25);
  assert.equal(aa.victim, rifle.id);
  const incoming = m.add('heli', 1, home.x + weaponRange(m.p[0], aa.k, true) - 10, home.y);
  m.command([incoming], incoming, 'hold');
  step(m, 0.25);
  assert.equal(aa.victim, incoming.id);
}

// A second battery should cover the next aircraft once a lethal shot is in flight.
{
  const m = fixture();
  m.add('sam', 0, 2000, home.y);
  m.add('sam', 0, 2000, home.y - 200);
  const first = m.add('heli', 1, 2350, home.y - 100),
    second = m.add('heli', 1, 2530, home.y - 120);
  first.hp = 110;
  m.command([first, second], first, 'hold');
  step(m, 0.2);
  assert.deepEqual(
    m.bullets.filter((b) => b.k === 'sam').map((b) => b.id),
    [first.id, second.id],
  );
}

// The computer adds a single long-range battery in response to a
// build-up of aircraft, provided the base has power and money to spare.
{
  const m = fixture();
  for (const k of ['power', 'power', 'power', 'factory', 'radar', 'refinery', 'barracks', 'flak', 'turret']) {
    const point = m.suggest(1, k);
    m.add(k, 1, point.x, point.y);
  }
  m.refresh();
  m.ai.next = 0;
  m.computer(1);
  assert.equal(m.p[1].queues[1].length, 0);
  for (let i = 0; i < 2; i++) m.add('heli', 0, 1500 + 200 * i, 6400);
  step(m, 2);
  assert.equal(m.p[1].queues[1].length, 0, 'AI must not react to aircraft in fog');
  m.scans.push({ s: 1, x: 1600, y: 6400, until: m.time + 8 });
  step(m, 2);
  assert.equal(m.p[1].queues[1][0].k, 'sam');
  step(m, 40);
  assert.equal(m.p[1].owned.sam, 1);
  assert(!m.p[1].queues[1].some((j) => j.k === 'sam'));
}

// The default muster area leaves gaps between infantry for touch selection.
{
  const m = fixture();
  const b = m.add('barracks', 0, 1075, 6364);
  m.refresh();
  const troops = [];
  for (let i = 0; i < 8; i++) {
    troops.push(m.spawn(0, 'rifle', b));
    step(m, 3);
  }
  step(m, 6);
  for (const a of troops)
    for (const other of troops) if (a !== other) assert(Math.hypot(a.x - other.x, (a.y - other.y) / 1.5) > 50);
}

// Orders placed at two barracks must come out of their respective doors
// even if a saved game is reloaded while both jobs are in the shared queue.
{
  let m = fixture();
  const stations = [m.add('barracks', 0, 1500, 6600), m.add('barracks', 0, 2410, 6600)];
  m.refresh();
  for (const [i, station] of stations.entries()) {
    assert(m.setRally(station, { x: station.x, y: 7100 }));
    assert(m.enqueue(0, i ? 'rocket' : 'rifle', station.id));
  }
  m = reload(m);
  step(m, 16);
  for (const [i, b] of stations.entries()) {
    const troop = m.own(0, i ? 'rocket' : 'rifle')[0];
    assert(troop && dist(troop, b.rally) < 20);
  }
}

// Production flags belong to individual buildings and survive save/reload.
for (const map of terrain.keys()) {
  const m = fixture(map);
  const stage = m.world.map;
  const b = m.add('barracks', 0, 1800, 6800),
    fac = m.add('factory', 0, 2200, 7000);
  const shipyard = m.add('dock', 0, 700, stage.bottom[700] * 2 - 160);
  const airport = m.add('airfield', 0, 1400, 7300);
  m.refresh();
  const water = { x: 2475, y: stage.top[2475] + stage.bottom[2475] };
  const flag = { x: 3375, y: 1800 };
  assert(m.setRally(b, flag));
  assert(!m.setRally(b, water));
  assert.deepEqual(b.rally, flag);
  assert(m.setRally(fac, goal));
  assert(m.setRally(shipyard, water));
  assert(!m.setRally(shipyard, goal));
  assert(m.setRally(airport, water));
  assert.deepEqual(reload(m).alive(fac.id).rally, goal);
  const miner = m.spawn(0, 'miner', fac);
  assert(!miner.order);
  const vehicles = [m.spawn(0, 'tank', fac), m.spawn(0, 'boat', shipyard), m.spawn(0, 'heli', airport)];
  const army = [];
  for (let i = 0; i < 8; i++) {
    army.push(m.spawn(0, i % 2 ? 'rocket' : 'rifle', b));
    step(m, 1);
  }
  assert(army.every((a) => a.order?.kind === 'march'));
  assert.equal(new Set(army.map((a) => a.order.x + ',' + a.order.y)).size, 8);
  assert(m.setRally(b, null) && !b.rally);
  step(m, 114);
  assert(army.every((a) => !a.order && dist(a, flag) < 140));
  assert(vehicles.every((a, i) => !a.order && dist(a, i === 0 ? goal : water) < 20));

  // Reproduce the original crowd jam at shared bridge waypoints.
  const convoy = fixture(map);
  const kinds = ['rifle', 'tank', 'rocket', 'siege', 'heavy', 'scout'];
  const group = Array.from({ length: 36 }, (_, i) =>
    convoy.add(kinds[i % 6], 0, 2925 + (i % 8) * 64, 7050 + Math.floor(i / 8) * 64),
  );
  const target = { x: 3150, y: 1650 };
  convoy.command(group, target, 'march');
  for (let i = 0; i < 135 / STEP; i++) {
    convoy.tick();
    for (const u of group) assert(convoy.world.free(plane(u.k), ix(u.x, u.y)));
  }
  assert(group.every((a) => !a.order && dist(a, target) < 365));
  console.log('Passed rally, terrain and 36-unit crossing on map', map);
}
console.log('Passed hold, guard, retreat, march, focus, threat priority and AA checks');
