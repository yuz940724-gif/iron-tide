'use strict';
// node tests/airrepair.cjs — exercise real flight orders and powered apron service.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'))[0];
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, STEP, isParked, isFlying, isAirRepairing, statPower, dist, AIRFIELD_REPAIR, FIGHTER_AMMO } =
  vm.runInThisContext(
    '(() => {\n' +
      source +
      '\nreturn {Match, STEP, isParked, isFlying, isAirRepairing, statPower, dist, AIRFIELD_REPAIR, FIGHTER_AMMO};})()',
  );
const zone = { x: 2530, y: 5810 };
function setup() {
  const m = new Match({ map: 0, country: 1, enemy: 2, diff: 1 }, terrain);
  for (const s of [0, 1]) assert(m.deploy(m.own(s, 'mcv')[0]));
  m.ai.next = 3600;
  const home = m.add('airfield', 0, 1300, 6810);
  m.refresh();
  assert(statPower(m.p[0]));
  return { m, home };
}
function step(m, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) m.tick();
}
function wait(m, condition) {
  for (let i = 0; i < 30 / STEP && !condition(); i++) m.tick();
  assert(condition(), 'flight timed out at ' + m.time.toFixed(2));
}
function reload(m) {
  const saved = JSON.parse(JSON.stringify(m.data()));
  return new Match(saved.opt, terrain, saved);
}
function heals(m) {
  const events = [];
  m.notify = (event, data) => {
    if (event === 'heal') events.push(data);
  };
  return events;
}
assert.equal(AIRFIELD_REPAIR, 40);

// Re-arm on the original six-second clock. A badly damaged fighter waits for
// complete repairs before resuming its old patrol, unless relaunched manually.
for (const manual of [false, true]) {
  const { m, home } = setup();
  const a = m.spawn(0, 'fighter', home);
  assert.equal(m.command([a], zone, 'patrol'), 1);
  step(m, 3);
  a.ammo = 0;
  a.hp = a.max - 301;
  const events = heals(m);
  wait(m, () => isParked(a));
  assert.equal(a.hp, a.max - 301);
  assert.equal(a.refill, 6);
  step(m, 6 - STEP);
  assert.equal(a.ammo, 0);
  m.tick();
  assert.equal(a.ammo, FIGHTER_AMMO);
  assert.equal(a.flight, 'ready');
  assert(isAirRepairing(a));
  assert.equal(a.hp, a.max - 61);
  assert.deepEqual(
    events.map((e) => e.amount),
    Array(6).fill(40),
  );
  if (manual) {
    step(m, 0.25);
    assert.equal(m.command([a], zone, 'patrol'), 1);
    assert.equal(events.at(-1).amount, 10);
    step(m, 3);
    assert.equal(a.hp, a.max - 51);
  } else {
    step(m, 1.5);
    assert.equal(a.hp, a.max - 1);
    m.tick();
    assert.equal(a.hp, a.max);
    assert.equal(events.at(-1).amount, 21);
  }
  assert.equal(a.flight, 'patrol');
  assert.deepEqual(a.patrol, zone);
  assert(isFlying(a) && !a.pad);
}

// Real bomb release and return. Blackout and save/load must freeze both clocks,
// even with the US airborne recovery upgrade. Count only actual HP gained.
{
  let { m, home } = setup();
  let a = m.spawn(0, 'jet', home);
  assert.equal(m.command([a], zone, 'bomb'), 1);
  wait(m, () => !a.ammo);
  a.hp = 21;
  wait(m, () => isParked(a));
  assert.equal(a.hp, 21);
  assert.equal(a.refill, 10);
  step(m, 0.5);
  assert.equal(a.hp, 41);
  const remaining = a.refill;
  m.p[0].up[2] = true;
  m.add('barracks', 0, 1540, 6900);
  m.refresh();
  m = reload(m);
  a = m.alive(a.id);
  assert(!statPower(m.p[0]));
  const events = heals(m);
  step(m, 12);
  assert.equal(a.hp, 41);
  assert.equal(a.ammo, 0);
  assert.equal(a.refill, remaining);
  assert.equal(events.length, 0);
  m.add('power', 0, 1170, 7060);
  m.refresh();
  step(m, 9.5);
  assert.equal(a.hp, 421);
  assert.equal(events.length, 10);
  assert.equal(a.ammo, 1);
  assert(isAirRepairing(a));
  assert.equal(m.command([a], zone, 'bomb'), 1);
  step(m, 1);
  assert.equal(a.hp, 436, 'airborne upgrade must still work');
}

// A stale parking flag in a save cannot service an aircraft in transit.
{
  const { m, home } = setup();
  const a = m.spawn(0, 'jet', home);
  Object.assign(a, { x: a.x + 1000, hp: 100, ammo: 0, refill: 10, flight: 'resupply' });
  const copy = reload(m);
  const jet = copy.alive(a.id);
  step(copy, 1);
  assert.equal(jet.flight, 'return');
  assert.equal(jet.hp, 100);
  wait(copy, () => isParked(jet));
  assert.equal(jet.refill, 10);
  assert.equal(jet.hp, 100);
  step(copy, 1);
  assert.equal(jet.hp, 140);
}

// All four pads can service aircraft at once. A grounded helicopter waits for a
// new combat or movement order, even when a target is in range.
{
  const { m, home } = setup();
  const wing = ['heli', 'heli', 'jet', 'fighter'].map((k) => m.spawn(0, k, home));
  const [a, b] = wing;
  assert.equal(m.command(wing, home, 'return'), 4);
  wait(m, () => wing.every(isParked));
  assert(wing.every((u) => u.homeId === home.id && dist(u, u.pad) < 1));
  assert(wing.every((u) => wing.every((v) => u === v || dist(u, v) >= 68)));
  assert.equal(m.airfieldSlots(home).free, 0);
  const target = m.add('miner', 1, a.x + 160, a.y);
  const events = heals(m);
  const cash = m.p[0].money;
  for (const u of wing) u.hp -= 57;
  step(m, 3);
  assert.equal(m.p[0].money, cash);
  assert.equal(target.hp, target.max);
  for (const u of wing) {
    assert.equal(u.hp, u.max);
    assert(!isAirRepairing(u) && !isFlying(u));
    assert.deepEqual(
      events.filter((e) => e.id === u.id && e.k === u.k).map((e) => e.amount),
      [40, 17],
    );
  }
  assert.equal(m.command([a], target, 'attack', target), 1);
  assert.equal(m.command([b], zone, 'move'), 1);
  assert(isFlying(a) && isFlying(b) && !a.pad && !b.pad);
  assert.equal(a.liftOff, m.time);
  wait(m, () => target.hp < target.max);
  assert.equal(m.airfieldSlots(home).free, 0);
}

// Losing a helicopter pad diverts to an available friendly runway. With no
// replacement, there is no field repair or free mission until a berth opens up.
{
  let { m, home } = setup();
  let a = m.spawn(0, 'heli', home);
  assert.equal(m.command([a], zone, 'march'), 1);
  step(m, 4);
  a.hp = 58;
  assert.equal(m.command([a], home, 'return'), 1);
  step(m, 0.5);
  assert(a.pad && isFlying(a));
  m = reload(m);
  a = m.alive(a.id);
  home = m.alive(home.id);
  wait(m, () => isParked(a));
  assert.equal(a.hp, 58);
  step(m, 1);
  const other = m.add('airfield', 0, 2300, 6700);
  home.hp = 0;
  m.tick();
  assert.equal(a.homeId, other.id);
  assert.equal(a.flight, 'return');
  wait(m, () => isParked(a));
  assert(dist(a, other) < 175);
  assert.equal(a.hp, 98);
  step(m, 1);
  assert.equal(a.hp, 138);
  m.sell(other);
  step(m, 4);
  assert.equal(a.flight, 'stranded');
  assert.equal(a.hp, 138);
  assert(!a.pad && !a.homeId);
  assert.equal(m.command([a], zone, 'march'), 0);
  const rebuilt = m.add('airfield', 0, home.x, home.y);
  m.refresh();
  wait(m, () => isParked(a));
  assert.equal(a.homeId, rebuilt.id);
  assert.equal(a.hp, 138);
  step(m, 10);
  assert.equal(a.hp, a.max);
}
console.log('Passed simultaneous repairs, rearming, patrol resume, manual takeoff, power, saves and diversion');
