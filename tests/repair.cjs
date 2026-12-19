'use strict';
// Deterministic tactics tests. No DOM or browser required.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, dist } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,D,STEP,dist};})()',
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
// A repair van can support ground vehicles only, even when aircraft are parked.
for (const k of ['scout', 'tank', 'heavy', 'flakcar', 'miner', 'mcv', 'siege', 'volley', 'repairvan']) {
  const m = fixture();
  const van = m.add('repairvan', 0, 2000, 6800);
  const u = m.add(k, 0, 2150, 6800);
  u.hp -= 31;
  const pulses = [];
  m.notify = (type, data) => {
    if (type === 'heal') pulses.push(data.amount);
  };
  step(m, 1.5);
  assert.equal(u.hp, u.max, k);
  assert.deepEqual(pulses, [24, 7], k);
}
{
  const m = fixture(),
    van = m.add('repairvan', 0, 2050, 6800);
  const others = [
    van,
    m.add('rifle', 0, 2100, 6730),
    m.add('heli', 0, 2060, 6740),
    m.add('boat', 0, 2090, 6830),
    m.add('tank', 1, 2180, 6800),
    m.add('barracks', 0, 2200, 6920),
  ];
  for (const a of others) {
    a.hp = 35;
    a.cool = 20;
    assert.equal(m.command([van], a, 'escort', a), 0);
  }
  const dead = m.add('tank', 0, 2160, 6800);
  dead.hp = 0;
  step(m, 1);
  assert(others.every((a) => a.hp === 35));
  assert(!m.alive(dead.id));
  assert.equal(m.command([van], others[4], 'attack', others[4]), 0);
  assert.equal(van.fire, -10);
}
// Two crews should immediately split repairs. Healing and repairs never cross.
{
  const m = fixture(),
    van = m.add('repairvan', 0, 2000, 6800),
    van2 = m.add('repairvan', 0, 2000, 6880);
  const tank = m.add('tank', 0, 2140, 6800),
    aa = m.add('flakcar', 0, 2140, 6870);
  const medic = m.add('medic', 0, 2070, 6880),
    infantry = m.add('rifle', 0, 2110, 6920);
  tank.hp = aa.hp = infantry.hp = 32;
  step(m, 0.1);
  assert.equal(tank.hp, 56);
  assert.equal(aa.hp, 56);
  assert.equal(infantry.hp, 44);
  assert.notEqual(van.patient, van2.patient);
  assert.equal(medic.patient, infantry.id);
  aa.hp = aa.max;
  assert.equal(m.command([van, van2, medic], tank, 'escort', tank), 2);
  const loaded = reload(m),
    moving = loaded.alive(tank.id);
  loaded.command([moving], { x: 3840, y: 6800 }, 'march');
  step(loaded, 0.8);
  assert.equal(moving.hp, 56);
  step(loaded, 7);
  assert.equal(moving.hp, 56 + 7 * 24);
  assert(moving.x > 3000);
  for (const u of loaded.own(0, 'repairvan')) {
    assert.equal(u.order.id, moving.id);
    assert(u.x < moving.x && dist(u, moving) < D.repairvan.healRange);
  }
  moving.hp = 0;
  step(loaded, 0.5);
  assert(loaded.own(0, 'repairvan').every((a) => !a.order && !a.patient));
}
// Hold, guard radius, explicit priority, return to post and forced withdrawal.
{
  const m = fixture(),
    van = m.add('repairvan', 0, 2000, 6800),
    tank = m.add('tank', 0, 2360, 6800);
  const home = { x: van.x, y: van.y };
  tank.hp -= 48;
  m.command([van], van, 'hold');
  step(m, 1.5);
  assert.equal(dist(van, home), 0);
  assert.equal(tank.hp, tank.max - 48);
  m.command([van], van, 'stop');
  step(m, 5);
  assert.equal(tank.hp, tank.max);
  assert(dist(van, home) < 16);
  tank.x = 2120;
  const second = m.add('heavy', 0, 2120, 6930);
  tank.hp -= 32;
  second.hp = 20;
  step(m, 0.3);
  assert.equal(second.hp, 44);
  m.command([van], tank, 'escort', tank);
  step(m, 1);
  assert.equal(tank.hp, tank.max - 8);
  m.command([van], { x: 1020, y: 6800 }, 'move');
  step(m, 2);
  assert(van.x < 1750);
  assert.equal(second.hp, 44);
  assert.equal(tank.hp, tank.max - 8);
}
{
  const m = fixture(),
    van = m.add('repairvan', 0, 2000, 6800),
    base = m.add('mcv', 0, 2200, 6800);
  m.command([van], base, 'escort', base);
  assert(m.deploy(base));
  base.hp -= 300;
  step(m, 3);
  assert.equal(base.hp, base.max - 300);
  assert(!van.order && !van.healing);
}
// Follow the armor rather than targeting a hostile unit on focus fire.
// When the front turns, reach the far side without changing the tank order.
for (const mode of ['attack', 'march']) {
  const m = fixture();
  const van = m.add('repairvan', 0, 1980, 6800),
    tank = m.add('tank', 0, 2100, 6800);
  const rifle = m.add('rifle', 0, 2100, 6690),
    gun = m.add('siege', 0, 1950, 6700);
  const foe = m.add('heavy', 1, 3700, 6800);
  foe.hp = foe.max = 90000;
  foe.cool = 100;
  m.command([foe], foe, 'hold');
  const group = [rifle, tank, van, gun];
  assert.equal(
    m.command(group, mode === 'attack' ? foe : { x: 4450, y: 6800 }, mode, mode === 'attack' ? foe : null),
    4,
  );
  if (mode === 'attack') assert.equal(van.order.id, tank.id);
  step(m, 21);
  assert(tank.fire > 0 && van.fire < 0);
  assert(van.x + 70 < tank.x && dist(van, tank) < D.repairvan.healRange, mode + ' behind the tank');
  tank.hp -= 100;
  step(m, 1.99);
  assert.equal(tank.hp, tank.max - 52);
  foe.hp = 0;
  if (mode === 'attack') {
    const newFoe = m.add('heavy', 1, tank.x - 270, tank.y);
    newFoe.cool = 50;
    newFoe.hp = 10000;
    m.command([newFoe], newFoe, 'hold');
    m.command([tank], newFoe, 'attack', newFoe);
    step(m, 4);
    assert.equal(tank.order.id, newFoe.id);
    assert(van.x > tank.x + 65 && dist(van, tank) < D.repairvan.healRange, 'changed front');
  } else {
    step(m, 22);
    assert(!van.order && van.x > 4200);
  }
}
console.log(
  'Repair eligibility, triage, movement, save/load, cooldowns, mixed combat and formation facing passed.',
);

// A full-health target is still a follow order. Verify a real river crossing,
// repairing on the far bank without an extra player command.
for (const map of terrain.keys()) {
  const m = fixture(map),
    van = m.add('repairvan', 0, 3100, 7200),
    tank = m.add('tank', 0, 3150, 7050);
  const goal = { x: 3150, y: 1650 };
  m.command([van], tank, 'escort', tank);
  m.command([tank], goal, 'march');
  step(m, 80);
  assert(dist(tank, goal) < 20 && dist(van, tank) < D.repairvan.healRange, 'failed crossing map ' + map);
  tank.hp -= 70;
  step(m, 3);
  assert.equal(tank.hp, tank.max);
}
// The commander uses a paid production slot and never gets free support
// in the first wave. Test both the population and the actual departure.
for (const [diff, waves] of [
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 1],
]) {
  const m = fixture();
  m.opt.diff = diff;
  const ai = m.ai;
  m.time = 1;
  Object.assign(ai, { turn: 3, n: waves, next: 0, buildAfter: 900, wave: 900, wait: 0 });
  const p = m.p[1];
  p.money = 2600;
  m.add('power', 1, 6200, 2350);
  m.add('factory', 1, 5900, 2000);
  m.add('miner', 1, 6000, 2650);
  for (const [i, k] of ['tank', 'tank', 'flakcar'].entries()) m.add(k, 1, 5900 + i * 90, 1600);
  m.refresh();
  m.computer(1);
  const job = p.queues[3][0];
  assert.equal(job?.k === 'repairvan', diff > 0 && waves > 0);
  if (job?.k !== 'repairvan') continue;
  assert.equal(job.cost, 650);
  assert.equal(p.money, 1950);
  assert.equal(m.forceCounts(1).training, 1);
  ai.next = 900;
  step(m, 11);
  const van = m.own(1, 'repairvan')[0];
  assert(van && m.forceCounts(1).army === 4);
  Object.assign(ai, { next: 0, wait: 900, wave: 0 });
  m.p[0].raids = 1;
  m.computer(1);
  assert.equal(m.incoming.size, 4);
  assert(m.incoming.ids.includes(van.id) && van.order?.squad.length === 3);
}
console.log('Passed full-health bridge escort on all maps and commander spending, first-wave and raid caps.');
