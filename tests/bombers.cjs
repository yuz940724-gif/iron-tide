'use strict';
// Exercise the production/command path and save the simulation during each leg of a sortie.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const { Match, D, STEP, dist, isFlying, isParked, statPower, costs, BOMBER_REFILL } = vm.runInThisContext(
  '(() => {\n' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,D,STEP,dist,isFlying,isParked,statPower,costs,BOMBER_REFILL};})()',
);
function setup(map = 0) {
  const m = new Match({ map, country: 1, enemy: 0, diff: 1 }, terrain[map]);
  for (const s of [0, 1]) assert(m.deploy(m.own(s, 'mcv')[0]));
  m.ai.next = 3600;
  const home = m.add('airfield', 0, 1300, 6810);
  m.add('lab', 0, 730, 6810);
  const power = m.add('power', 0, 930, 7000);
  m.refresh();
  assert(statPower(m.p[0]));
  return { m, home, power };
}
function step(m, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) m.tick();
}
function wait(m, condition, seconds, label) {
  const end = m.tickID + Math.ceil(seconds / STEP);
  while (!condition() && m.tickID < end && m.result === -1) m.tick();
  assert(condition(), 'Timed out waiting for ' + label + ' at ' + m.time.toFixed(2));
}
function reload(m, a) {
  const data = JSON.parse(JSON.stringify(m.data()));
  const copy = new Match(data.opt, terrain[data.opt.map], data);
  const plane = copy.alive(a.id);
  assert.deepEqual(plane, a, 'bomber state changed on load');
  return { m: copy, a: plane };
}
function parked(a, home, ready = true) {
  assert.equal(a.homeId, home.id);
  assert.equal(a.flight, ready ? 'ready' : 'resupply');
  assert.equal(a.ammo, ready ? 1 : 0);
  assert(isParked(a) && !isFlying(a));
  assert(dist(a, home) < D.airfield.size);
}

for (const map of terrain.keys()) {
  let { m, home } = setup(map);
  const zone = { x: 2620, y: 6780 };
  assert(m.setRally(home, zone));
  const cash = m.p[0].money;
  assert(m.enqueue(0, 'jet', home.id));
  assert.equal(m.p[0].money, cash - costs(1, 'jet'));
  const decoy = m.add('power', 1, home.x + 230, home.y);
  step(m, D.jet.time + 5);
  let [a] = m.own(0, 'jet');
  parked(a, home);
  assert.equal(decoy.hp, decoy.max, 'idle bomber attacked without an order');
  const tank = m.add('tank', 0, 830, 6260);
  for (const mode of ['march', 'hold', 'stop']) {
    m.command([a, tank], zone, mode);
    m.tick();
    parked(a, home);
  }
  const hq = m.own(1, 'hq')[0];
  const heli = m.add('heli', 1, hq.x, hq.y);
  assert.equal(m.command([a], heli, 'attack', heli), 0);
  parked(a, home);
  heli.hp = 0;
  tank.hp = 0;
  assert.equal(m.command([a], hq, 'attack', hq), 1);
  assert.equal(a.flight, 'strike');
  assert.equal(a.order.kind, 'bomb');
  assert(isFlying(a));
  const distance = dist(a, hq);
  const flightTime = distance / D.jet.speed + 2;
  step(m, 1);
  assert(dist(a, hq) < distance);
  assert.equal(a.ammo, 1);
  assert.equal(hq.hp, hq.max);
  ({ m, a } = reload(m, a));
  wait(m, () => a.ammo === 0, flightTime, 'bomb release');
  assert.equal(a.flight, 'return');
  assert(isFlying(a));
  const payloads = m.bullets.filter((shot) => shot.source === a.id);
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].k, 'jet');
  assert.equal(m.command([a], zone, 'bomb'), 0);
  ({ m, a } = reload(m, a));
  const target = m.alive(hq.id);
  wait(m, () => a.flight === 'resupply', flightTime, 'landing');
  parked(a, home, false);
  assert.equal(target.hp, target.max - payloads[0].damage, 'one direct hit');
  assert.equal(a.refill, BOMBER_REFILL);
  step(m, BOMBER_REFILL / 2);
  assert.equal(m.command([a], target, 'attack', target), 0);
  parked(a, home, false);
  assert(Math.abs(a.refill - BOMBER_REFILL / 2) <= STEP);
  ({ m, a } = reload(m, a));
  step(m, BOMBER_REFILL / 2 + STEP);
  parked(a, home);
  step(m, 30);
  parked(a, home);
  assert.equal(m.alive(hq.id).hp, target.hp, 'unexpected second sortie');
  assert.equal(m.alive(decoy.id).hp, decoy.max);

  // A point strike can hit nearby ground units even without a selected enemy.
  const enemy = m.add('power', 1, zone.x + 65, zone.y);
  const friendly = m.add('power', 0, zone.x - 65, zone.y);
  const distant = m.add('power', 1, zone.x + 420, zone.y);
  let drops = 0;
  m.notify = (type, v) => {
    if (type === 'fire' && v === a) drops++;
  };
  assert.equal(m.command([a], zone, 'bomb'), 1);
  wait(m, () => a.flight === 'resupply', 20, 'second landing');
  assert.equal(drops, 1);
  assert(enemy.hp < enemy.max);
  assert.equal(friendly.hp, friendly.max);
  assert.equal(distant.hp, distant.max);
  parked(a, home, false);
  console.log('Map', map, 'targeted sortie, saves, rearming, area strike OK');
}

// Aborting a mission or losing the target must not trigger an automatic substitute strike.
for (const abort of ['return', 'stop', 'destroyed']) {
  const { m, home } = setup();
  const a = m.spawn(0, 'jet', home);
  const target = m.add('power', 1, 2750, 6760);
  const neighbor = m.add('power', 1, target.x + 110, target.y);
  m.scans.push({ s: 0, x: target.x, y: target.y, until: 100 });
  assert.equal(m.command([a], target, 'attack', target), 1);
  step(m, 2);
  if (abort === 'destroyed') target.hp = 0;
  else assert.equal(m.command([a], home, abort), 1);
  step(m, 12);
  parked(a, home);
  assert.equal(a.fire, -10);
  assert.equal(neighbor.hp, neighbor.max);
  if (abort !== 'destroyed') assert.equal(target.hp, target.max);
}

// Switching bases and power interruptions must never give a free reload.
{
  const { m, home, power } = setup();
  const backup = m.add('airfield', 0, 1850, 6960);
  m.refresh();
  const a = m.spawn(0, 'jet', home);
  assert.equal(m.command([a], { x: 2450, y: 6760 }, 'bomb'), 1);
  wait(m, () => a.flight === 'return', 10, 'return trip');
  home.hp = 0;
  m.refresh();
  wait(m, () => a.flight === 'resupply', 10, 'diversion to backup');
  parked(a, backup, false);
  step(m, 2);
  power.hp = 0;
  m.refresh();
  assert(!statPower(m.p[0]));
  const remaining = a.refill;
  step(m, BOMBER_REFILL + 1);
  parked(a, backup, false);
  assert.equal(a.refill, remaining);
  m.add('power', 0, 930, 7000);
  m.refresh();
  step(m, remaining + STEP);
  parked(a, backup);
}
console.log('Recall, destroyed targets, backup landing and power interruption OK');

// A pre-sortie save may have an airborne jet with an indefinitely repeating attack.
{
  const { m, home } = setup();
  const hq = m.own(1, 'hq')[0];
  const a = m.add('jet', 0, hq.x - 120, hq.y);
  const data = JSON.parse(JSON.stringify(m.data()));
  const old = data.a.find((v) => v.id === a.id);
  for (const field of ['ammo', 'flight', 'refill', 'homeId', 'pad']) delete old[field];
  old.order = { kind: 'attack', id: hq.id, x: hq.x, y: hq.y };
  old.victim = hq.id;
  const copy = new Match(data.opt, terrain[0], data);
  const plane = copy.alive(a.id);
  assert.equal(plane.flight, 'return');
  assert.equal(plane.ammo, 0);
  assert(!plane.order && !plane.victim);
  step(copy, dist(plane, home) / D.jet.speed + BOMBER_REFILL + 2);
  parked(plane, home);
  assert.equal(copy.alive(hq.id).hp, hq.max);
}
console.log('Pre-sortie save migration OK');
