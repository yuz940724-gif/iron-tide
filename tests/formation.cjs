'use strict';
// Deterministic tactics tests. No DOM or browser required.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, STEP, dist } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,STEP,dist};})()',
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
const kinds = ['tank', 'heavy', 'rifle', 'rifle', 'rocket', 'flakcar', 'siege', 'volley'];
const home = { x: 2000, y: 6800 };
function squad(m) {
  return kinds.map((k, i) => m.add(k, 0, 2000 + (i % 4) * 55, 6990 + Math.floor(i / 4) * 60));
}

// Unarmed targets just inside sight used to walk straight past idle infantry.
// Both classes should move into range, fire, and return to their original post.
for (const k of ['rifle', 'rocket']) {
  for (const blocked of [false, true]) {
    const m = fixture(),
      soldier = m.add(k, 0, home.x, home.y);
    const engineer = m.add('engineer', 1, home.x + 420, home.y);
    if (blocked) m.add('power', 0, home.x + 200, home.y);
    m.refresh();
    assert(m.visible(engineer));
    step(m, 6);
    assert(soldier.fire > 0 && engineer.hp < engineer.max, k + ' failed to engage');
    step(m, 13);
    assert(engineer.hp <= 0 && !soldier.guard && dist(soldier, home) < 18);
  }
  const m = fixture(),
    soldier = m.add(k, 0, home.x, home.y);
  const foe = m.add('engineer', 1, home.x + 420, home.y);
  m.command([soldier], home, 'hold');
  step(m, 3);
  assert.equal(dist(soldier, home), 0);
  assert.equal(foe.hp, foe.max);
  foe.x = home.x + 165;
  step(m, 1);
  assert(foe.hp < foe.max);
  m.command([soldier], { x: home.x - 735, y: home.y }, 'move');
  const last = soldier.fire;
  step(m, 4);
  assert.equal(soldier.fire, last);
  assert(soldier.x < home.x - 330);
}
{
  const m = fixture(),
    soldier = m.add('rifle', 0, home.x, home.y);
  const foe = m.add('engineer', 1, home.x + 480, home.y);
  step(m, 1);
  assert.equal(dist(soldier, home), 0);
  foe.x = home.x + 395;
  step(m, 1);
  assert(soldier.moving && soldier.x > home.x);
  m.command([foe], { x: 3300, y: home.y }, 'move');
  step(m, 5);
  assert(!soldier.guard && dist(soldier, home) < 18);
  const air = m.add('heli', 1, home.x + 350, home.y);
  m.command([air], air, 'hold');
  const rocket = m.add('rocket', 0, home.x, home.y - 40);
  step(m, 1);
  assert.equal(rocket.victim, air.id);
  assert.notEqual(soldier.victim, air.id);
}

function ranks(members, dir, origin) {
  const projection = (u) => (u.x - origin.x) * dir.x + (u.y - origin.y) * dir.y;
  const side = (u) => (u.y - origin.y) * dir.x - (u.x - origin.x) * dir.y;
  const line = members.map(projection);
  assert(Math.min(...line.slice(0, 2)) > Math.max(...line.slice(4, 6)) + 26, 'AA outpaced armor ' + line);
  assert(Math.min(...line.slice(4, 6)) > Math.max(...line.slice(6)) + 28, 'gun line ' + line);
  assert(
    side(members[2]) * side(members[3]) < 0 && Math.abs(side(members[2]) - side(members[3])) > 130,
    'flanks',
  );
}

for (const dir of [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
]) {
  let m = fixture(),
    team = squad(m);
  const center = { x: 2082.5, y: 7020 },
    goal = { x: center.x + dir.x * 1740, y: center.y + dir.y * 1740 };
  m.command(team, goal, 'march');
  assert.equal(new Set(team.map((a) => a.order.slot.role)).size, 4);
  step(m, 9);
  ranks(team, dir, center);
  m = reload(m);
  team = team.map((a) => m.alive(a.id));
  step(m, 25);
  assert(team.every((a) => !a.order && dist(a, goal) < 145));
  ranks(team, dir, center);
}
for (const mode of ['attack', 'march']) {
  const m = fixture(),
    team = squad(m);
  const target = m.add(mode === 'attack' ? 'power' : 'heavy', 1, 3400, 7020);
  target.hp = target.max = 50000;
  target.cool = 100;
  m.command([target], target, 'hold');
  m.refresh();
  const goal = { x: 4200, y: 7020 };
  m.command(team, mode === 'march' ? goal : target, mode, mode === 'attack' ? target : null);
  step(m, 20);
  assert(
    team.every((a) => a.fire > 0 && dist(a, target) <= m.reach(a, target) + 2),
    'all ranks firing',
  );
  ranks(team, { x: 1, y: 0 }, target);
  target.hp = 0;
  step(m, 20);
  assert(team.every((a) => !a.order));
  if (mode === 'march') ranks(team, { x: 1, y: 0 }, goal);
}
console.log('Infantry engagement, local detour, return, hold, retreat, role spacing, save and focus passed.');
