'use strict';
// Deterministic tactics tests. No DOM or browser required.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, dist, ix } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,D,STEP,dist,ix};})()',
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

function channel(m, x) {
  const { top, bottom } = m.world.map;
  return { x, y: top[x] + bottom[x] };
}
function put(m, k, x, s = 0) {
  const { y } = channel(m, x);
  assert(m.world.free(1, ix(x, y)));
  return m.add(k, s, x, y);
}

// All shipyards offer the tender. A British tender also gets the national discount.
for (let country = 0; country < 4; country++) {
  const m = fixture(0, country);
  assert(!m.enqueue(0, 'tender'));
  m.add('power', 0, 1200, 6150);
  const dock = put(m, 'dock', 1500);
  m.refresh();
  const before = m.p[0].money;
  assert(m.enqueue(0, 'tender', dock.id));
  assert.equal(before - m.p[0].money, country === 3 ? 640 : 800);
  assert.equal(m.p[0].queues[4][0].sourceId, dock.id);
  step(m, 10.5);
  const a = m.own(0, 'tender')[0];
  assert(a && m.world.free(1, ix(a.x, a.y)));
  assert.equal(m.forceCounts(0).army, 1);
}
for (const k of ['boat', 'frigate', 'ship', 'tender']) {
  const m = fixture(),
    a = put(m, 'tender', 2000),
    b = put(m, k, 2130);
  b.hp -= 39;
  const gains = [];
  m.notify = (type, e) => {
    if (type === 'heal') gains.push([e.k, e.id, e.amount]);
  };
  step(m, 1.3);
  assert.deepEqual(
    gains,
    [
      ['tender', b.id, 32],
      ['tender', b.id, 7],
    ],
    k,
  );
  assert.equal(b.hp, b.max);
  assert(!a.healing);
}
{
  const m = fixture(),
    a = put(m, 'tender', 2700),
    foe = put(m, 'boat', 2810, 1);
  const excluded = [a, foe, ...['repairvan', 'rifle', 'dock', 'heli'].map((k) => m.add(k, 0, a.x - 92, a.y))];
  for (const b of excluded) {
    b.hp = 35;
    b.cool = 20;
    assert.equal(m.command([a], b, 'escort', b), 0);
  }
  assert.equal(m.command([a], foe, 'attack', foe), 0);
  step(m, 1);
  assert(excluded.every((b) => b.hp === 35));
  assert.equal(a.fire, -10);
}
{
  const m = fixture(),
    a = put(m, 'tender', 2740),
    b = put(m, 'tender', 2840),
    cruiser = put(m, 'ship', 2940),
    scout = put(m, 'boat', 2620);
  cruiser.hp = 100;
  scout.hp = 249;
  m.tick();
  assert.equal(a.patient, cruiser.id);
  assert.equal(b.patient, scout.id);
  scout.hp = scout.max;
  m.command([a, b], cruiser, 'escort', cruiser);
  const loaded = reload(m);
  step(loaded, 2.5);
  assert.equal(loaded.alive(cruiser.id).hp, 196);
  assert(loaded.own(0, 'tender').every((t) => t.order.id === cruiser.id));
}
{
  const m = fixture(),
    a = put(m, 'tender', 3000),
    b = put(m, 'frigate', 3380);
  const here = { x: a.x, y: a.y };
  b.hp -= 64;
  m.command([a], here, 'hold');
  step(m, 4);
  assert.equal(dist(a, here), 0);
  assert.equal(b.hp, b.max - 64);
  m.command([a], here, 'stop');
  step(m, 1.25);
  assert(a.healing && dist(a, here) > 90);
  step(m, 4);
  assert.equal(b.hp, b.max);
  assert(dist(a, here) < 20);
}
// Follow a full-health patrol boat under every bridge and repair mid-route.
for (const map of terrain.keys())
  for (const east of [true, false]) {
    const m = fixture(map),
      a = put(m, 'tender', east ? 420 : 6780),
      b = put(m, 'boat', east ? 560 : 6640),
      goal = channel(m, east ? 6760 : 440);
    assert.equal(m.command([a], b, 'escort', b), 1);
    m.command([b], goal, 'march');
    for (let i = 0; i < 48 / STEP; i++) {
      if (i === 10 / STEP) b.hp -= 137;
      m.tick();
      assert(m.world.free(1, ix(a.x, a.y)), map + ' stayed on water');
      if (i === 18 / STEP) assert.equal(b.hp, b.max, 'en route repairs, map ' + map);
    }
    assert(dist(b, goal) < 20 && dist(a, b) < D.tender.healRange, 'passage on map ' + map);
    assert.equal(a.order.id, b.id);
    b.hp = 0;
    step(m, 0.2);
    assert(!a.order);
  }
// The faster patrol boat must remain serviceable while the fleet is underway.
for (const map of terrain.keys()) {
  const m = fixture(map),
    a = put(m, 'tender', 700),
    b = put(m, 'boat', 1100),
    frigate = put(m, 'frigate', 965),
    cruiser = put(m, 'ship', 840);
  m.command([a, b, frigate, cruiser], channel(m, 6200), 'march');
  assert(a.order.x < cruiser.order.x && cruiser.order.x < b.order.x);
  step(m, 10);
  b.hp -= 120;
  step(m, 6);
  assert(b.order && b.moving && b.hp === b.max, 'patrol boat repaired underway on map ' + map);
  assert(a.x < frigate.x && a.x < cruiser.x && a.x < b.x, 'repair ship fell out of position on map ' + map);
}
// Never chase a land platoon, attack the enemy, or sail past the front on contact.
for (const mode of ['march', 'attack']) {
  const m = fixture(),
    a = put(m, 'tender', 1940),
    b = put(m, 'frigate', 2130),
    land = m.add('tank', 0, 2310, 6500),
    foe = put(m, 'ship', 3690, 1);
  foe.cool = 100;
  foe.hp = foe.max = 90000;
  m.command([foe], foe, 'hold');
  const focus = mode === 'attack' ? foe : null;
  m.command([land, a, b], focus || channel(m, 4600), mode, focus);
  assert.deepEqual(a.order.squad, [b.id]);
  if (mode === 'march') {
    assert(a.order.x < b.order.x);
    assert.equal(a.order.slot.pace, D.frigate.speed);
    assert(!a.order.slot.via);
  }
  step(m, 20);
  assert(b.fire > 0 && a.fire < 0);
  assert(a.x + 60 < b.x && dist(a, b) < D.tender.healRange, mode + ' covered position');
  b.hp -= 80;
  step(m, 2.5);
  assert.equal(b.hp, b.max);
}
// The British AI spends a real queue slot after the first wave only.
for (const [diff, waves] of [
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 1],
]) {
  const m = fixture(0, 2),
    ai = m.ai,
    p = m.p[1];
  m.time = 1;
  m.opt.diff = diff;
  Object.assign(ai, { turn: 2, n: waves, next: 0, buildAfter: 900, wave: 900, wait: 0 });
  p.money = 3000;
  m.add('power', 1, 6200, 2350);
  put(m, 'dock', 6100, 1);
  put(m, 'ship', 5720, 1);
  put(m, 'boat', 5560, 1);
  m.refresh();
  m.computer(1);
  const job = p.queues[4][0];
  assert.equal(job?.k === 'tender', diff > 0 && waves > 0);
  if (job?.k !== 'tender') continue;
  assert.equal(p.money, 2360);
  assert.equal(m.forceCounts(1).training, 1);
  ai.next = 900;
  step(m, 11);
  const a = m.own(1, 'tender')[0];
  assert(a && m.forceCounts(1).army === 3);
  Object.assign(ai, { next: 0, wait: 900, wave: 0, n: 2 });
  m.p[0].raids = 2;
  m.computer(1);
  assert.equal(m.incoming.size, 3);
  assert(m.incoming.ids.includes(a.id) && a.order.squad.length === 2);
}
console.log(
  'Tender production, eligible ships, triage, escort, save, all channels, combat and AI spending passed.',
);
