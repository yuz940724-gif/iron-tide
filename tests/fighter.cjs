'use strict';
// Run with node tests/fighter.cjs. Exercise actual production, commands,
// missile flight and landing with fixed simulation steps and no DOM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const {
  Match,
  D,
  STEP,
  dist,
  isFlying,
  isParked,
  statPower,
  costs,
  FIGHTER_AMMO,
  FIGHTER_REFILL,
  PATROL_RADIUS,
} = vm.runInThisContext(
  '(() => {\n' +
    source +
    '\nreturn {Match,D,STEP,dist,isFlying,isParked,statPower,costs,FIGHTER_AMMO,FIGHTER_REFILL,PATROL_RADIUS};})()',
);
const zone = { x: 2320, y: 5830 };
function setup(map = 0, country = 0) {
  const m = new Match({ map, country, enemy: (country + 1) % 4, diff: 1 }, terrain[map]);
  for (const s of [0, 1]) assert(m.deploy(m.own(s, 'mcv')[0]));
  m.ai.next = 3600;
  const home = m.add('airfield', 0, 1100, 7350);
  m.refresh();
  return { m, home };
}
function step(m, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) m.tick();
}
function wait(m, condition, timeout, label) {
  const end = m.tickID + Math.ceil(timeout / STEP);
  while (!condition() && m.tickID < end && m.result === -1) m.tick();
  assert(condition(), 'Timed out waiting for ' + label + ' at ' + m.time.toFixed(2));
}
function reload(m, a) {
  const save = JSON.parse(JSON.stringify(m.data()));
  const copy = new Match(save.opt, terrain[save.opt.map], save);
  const plane = copy.alive(a.id);
  assert.deepEqual(plane, a, 'fighter state changed on load');
  return { m: copy, a: plane };
}
function scramble(m, home) {
  const a = m.spawn(0, 'fighter', home);
  assert.equal(m.command([a], zone, 'patrol'), 1);
  wait(m, () => dist(a, zone) < PATROL_RADIUS / 2, 12, 'fighter on station');
  return a;
}

// A pair takes off toward the opposite side of the patrol zone.
function attackRun(m) {
  const field = m.add('airfield', 1, zone.x - 520, zone.y);
  m.refresh();
  const raid = [m.spawn(1, 'jet', field), m.spawn(1, 'jet', field)];
  assert.equal(m.command(raid, { x: zone.x + 820, y: zone.y }, 'bomb'), 2);
  return raid;
}

// The producing airfield's rally point becomes a standing patrol. An
// out-of-zone helicopter still seen by the fighter is not grounds for a chase.
for (const map of terrain.keys()) {
  let { m, home } = setup(map, map + 1);
  assert(m.setRally(home, zone));
  const cash = m.p[0].money;
  assert(m.enqueue(0, 'fighter', home.id));
  assert.equal(m.p[0].money, cash - costs(m.p[0].c, 'fighter'));
  step(m, D.fighter.time + 8);
  let [a] = m.own(0, 'fighter');
  assert.equal(a.homeId, home.id);
  assert.deepEqual(a.patrol, zone);
  const tank = m.add('tank', 1, zone.x, zone.y);
  const hostile = m.add('heli', 1, zone.x + PATROL_RADIUS + 80, zone.y);
  m.command([hostile, tank], zone, 'hold');
  assert.equal(m.command([a], tank, 'attack', tank), 0);
  const quadrants = new Set();
  let seen = false;
  for (let i = 0; i < 12 / STEP; i++) {
    m.tick();
    assert.equal(a.flight, 'patrol');
    assert(dist(a, zone) < PATROL_RADIUS);
    if (m.visible(hostile)) seen = true;
    quadrants.add(Number(a.x > zone.x) + 2 * Number(a.y > zone.y));
  }
  assert(seen && quadrants.size === 4, 'fighter must actually circle the designated area');
  assert.equal(a.ammo, FIGHTER_AMMO);
  assert.equal(tank.hp, tank.max);
  assert.equal(hostile.hp, hostile.max);

  // One missile is sufficient. Save with the missile in flight and verify
  // automatic return even though three more missiles remain on board.
  hostile.hp = D.fighter.damage;
  assert.equal(m.command([hostile], zone, 'move'), 1);
  wait(m, () => a.ammo < FIGHTER_AMMO, 8, 'automatic interception');
  assert.equal(a.flight, 'intercept');
  assert(m.bullets.some((b) => b.source === a.id && b.id === hostile.id && !b.radius));
  ({ m, a } = reload(m, a));
  wait(m, () => !m.alive(hostile.id) && a.flight === 'return', 2, 'kill and return');
  assert.equal(a.ammo, FIGHTER_AMMO - 1);
  assert.equal(m.alive(tank.id).hp, tank.max);
  assert.equal(a.kills, 1);
  assert.deepEqual(a.patrol, zone);
  wait(m, () => a.flight === 'resupply', 12, 'landing');
  assert(isParked(a) && !isFlying(a) && !a.moving && dist(a, home) < D.airfield.size);
  assert.equal(a.refill, FIGHTER_REFILL);
  step(m, FIGHTER_REFILL / 2);
  ({ m, a } = reload(m, a));
  assert.equal(a.ammo, FIGHTER_AMMO - 1);
  const remaining = a.refill;
  step(m, remaining - STEP);
  assert(isParked(a));
  m.tick();
  assert.equal(a.ammo, FIGHTER_AMMO);
  assert.equal(a.flight, 'patrol');
  wait(m, () => dist(a, zone) < PATROL_RADIUS / 2, 12, 'return to original patrol');
  const wave2 = m.add('heli', 1, zone.x + 90, zone.y);
  wait(m, () => wave2.hp < wave2.max, 4, 'intercept a second wave without new orders');
  console.log('Map', map, 'paid production, patrol perimeter, air-only interception, rearm and repeat passed');
}

// Two simultaneous attackers outlast a magazine. No free missiles by
// reassigning a patrol, switching targets, losing power or loading a save.
{
  let { m, home } = setup();
  let a = scramble(m, home);
  attackRun(m);
  let launches = 0;
  m.notify = (type, u) => {
    if (type === 'fire' && u.id === a.id) launches++;
  };
  wait(m, () => a.ammo === 0, 9, 'last missile');
  assert.equal(launches, FIGHTER_AMMO);
  assert.equal(a.flight, 'return');
  step(m, 0.5);
  const survivor = m.own(1, 'jet')[0];
  assert(survivor);
  assert.equal(m.command([a], survivor, 'attack', survivor), 0);
  ({ m, a } = reload(m, a));
  const next = { x: 820, y: 5350 };
  assert.equal(m.command([a], next, 'patrol'), 1);
  assert.equal(a.flight, 'return');
  wait(m, () => a.flight === 'resupply', 12, 'empty magazine landing');
  step(m, 1);
  const remaining = a.refill;
  m.add('barracks', 0, 870, 7590);
  m.refresh();
  assert(!statPower(m.p[0]));
  step(m, FIGHTER_REFILL + 1);
  assert.equal(a.refill, remaining);
  assert.equal(a.ammo, 0);
  assert(isParked(a));
  assert.equal(m.command([a], next, 'patrol'), 1);
  assert.equal(a.flight, 'resupply');
  m.add('power', 0, 650, 7570);
  m.refresh();
  assert(statPower(m.p[0]));
  step(m, remaining + STEP);
  assert.equal(a.ammo, FIGHTER_AMMO);
  assert.deepEqual(a.patrol, next);
  wait(m, () => dist(a, next) < PATROL_RADIUS / 2, 10, 'new patrol after power restoration');
}

// Lose a runway mid-service, divert to the remaining friendly airport.
// Then lose the last one. No instant reload or landing at an enemy base.
{
  let { m, home } = setup();
  let a = scramble(m, home);
  const backup = m.add('airfield', 0, 1570, 7580);
  m.add('power', 0, 610, 7510);
  m.add('airfield', 1, 980, 7580);
  m.refresh();
  a.ammo = 0;
  wait(m, () => a.flight === 'resupply', 12, 'landing at home field');
  assert.equal(a.homeId, home.id);
  step(m, 1.5);
  home.hp = 0;
  m.tick();
  assert.equal(a.flight, 'return');
  assert.equal(a.homeId, backup.id);
  assert.equal(a.ammo, 0);
  wait(m, () => a.flight === 'resupply', 5, 'diversion');
  assert(dist(a, backup) < D.airfield.size);
  assert.equal(a.refill, FIGHTER_REFILL);
  m.sell(backup);
  step(m, FIGHTER_REFILL + 1);
  assert.equal(a.flight, 'stranded');
  assert.equal(a.ammo, 0);
  ({ m, a } = reload(m, a));
  const rebuilt = m.add('airfield', 0, 1250, 6970);
  m.refresh();
  wait(m, () => a.flight === 'resupply', 8, 'return to rebuilt airport');
  assert.equal(a.homeId, rebuilt.id);
  assert.equal(a.ammo, 0);
  step(m, FIGHTER_REFILL + STEP);
  assert.equal(a.flight, 'patrol');
  assert.deepEqual(a.patrol, zone);
}

// Manual return cancels the standing assignment and parks until ordered.
{
  const { m, home } = setup();
  const a = scramble(m, home);
  const tank = m.add('tank', 0, 1850, 7570);
  assert.equal(m.command([tank, a], { x: 2130, y: 7170 }, 'march'), 1);
  assert.deepEqual(a.patrol, zone, 'ground advance must not displace air patrol');
  assert.equal(m.command([tank, a], home, 'return'), 1);
  assert.equal(tank.order.kind, 'march');
  wait(m, () => a.flight === 'ready', 12, 'parked after manual return');
  assert.equal(a.patrol, null);
  const spot = { x: a.x, y: a.y };
  const enemy = m.add('heli', 1, home.x + 490, home.y);
  m.command([enemy], home, 'hold');
  step(m, 2);
  assert(isParked(a) && dist(a, spot) === 0 && enemy.hp === enemy.max);
  assert(m.canFire(enemy, a));
  assert(!m.canFire({ k: 'sam', s: 1 }, a));
  assert.equal(m.command([a], home, 'patrol'), 1);
  wait(m, () => enemy.hp < enemy.max, 4, 'takeoff after manual reassignment');
}

// Two fighters should split targets when a pair of bombers enters the zone.
{
  const { m, home } = setup();
  const wing = [m.spawn(0, 'fighter', home), m.spawn(0, 'fighter', home)];
  assert.equal(m.command(wing, zone, 'patrol'), 2);
  step(m, 8);
  const raid = attackRun(m);
  m.tick();
  assert.deepEqual(new Set(wing.map((a) => a.victim)), new Set(raid.map((a) => a.id)));
  assert(wing.every((a) => a.flight === 'intercept'));
}

// Replacing a lost aircraft must not put another one on top of a parked wingman.
{
  const { m, home } = setup();
  const fleet = Array.from({ length: 3 }, () => m.spawn(0, 'fighter', home));
  m.command(fleet, home, 'return');
  step(m, 4);
  assert(fleet.every(isParked));
  fleet[0].hp = 0;
  m.tick();
  const replacement = m.spawn(0, 'fighter', home);
  m.command([replacement], home, 'return');
  step(m, 4);
  assert(isParked(replacement));
  for (const a of fleet.slice(1)) assert(dist(a, replacement) > D.fighter.r, 'occupied parking spot');
}
console.log('Passed empty magazine, power, diversion, replacement field, manual return and parking checks');
