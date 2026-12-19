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
const home = { x: 2050, y: 6800 };
for (let country = 0; country < 4; country++) {
  const m = fixture(0, country);
  assert(!m.enqueue(0, 'medic'));
  m.add('power', 0, 1350, 6950);
  const b = m.add('barracks', 0, 1750, 6900);
  m.refresh();
  m.setRally(b, { x: 2550, y: 7100 });
  const before = m.p[0].money;
  assert(m.enqueue(0, 'medic', b.id));
  assert.equal(before - m.p[0].money, 300);
  assert.equal(m.forceCounts(0).training, 1);
  step(m, 5.9);
  assert.equal(m.own(0, 'medic').length, 0);
  step(m, 10);
  const doc = m.own(0, 'medic')[0];
  assert(doc && dist(doc, b.rally) < 18 && m.forceCounts(0).army === 1);
}
// Triage: no self-healing, enemy healing, armor/structure repairs, or resurrections.
{
  const m = fixture(),
    doc = m.add('medic', 0, 2050, 6800);
  const invalid = [
    doc,
    m.add('engineer', 1, 1960, 6760),
    m.add('tank', 0, 2130, 6810),
    m.add('power', 0, 2020, 6670),
  ];
  for (const u of invalid) {
    u.hp = 30;
    u.cool = 90;
    assert.equal(m.command([doc], u, 'escort', u), 0);
  }
  const dead = m.add('rifle', 0, 2000, 6860);
  dead.hp = 0;
  step(m, 2);
  assert(invalid.every((u) => u.hp === 30) && !m.alive(dead.id));
  assert.equal(doc.fire, -10);
  assert(!m.command([doc], invalid[1], 'attack', invalid[1]));
}
{
  const m = fixture(),
    doc = m.add('medic', 0, 2050, 6800);
  const light = m.add('rifle', 0, 2100, 6800),
    critical = m.add('rocket', 0, 2180, 6850);
  const engineer = m.add('engineer', 0, 2070, 6910);
  light.hp -= 25;
  critical.hp = 21;
  engineer.hp -= 3;
  const log = [];
  m.notify = (k, a) => {
    if (k === 'heal') log.push(a);
  };
  step(m, 0.3);
  assert.equal(critical.hp, 33);
  assert.equal(log.length, 1);
  assert(m.command([doc], light, 'escort', light));
  step(m, 0.85);
  assert.equal(log[1].id, light.id);
  assert.equal(light.hp, light.max - 13);
  step(m, 16);
  assert([light, critical, engineer].every((a) => a.hp === a.max));
  assert.equal(
    log.reduce((n, e) => n + e.amount, 0),
    critical.max - 21 + 25 + 3,
  );
  assert.equal(log.at(-1).amount, 3);
}
{
  // Two doctors split assignments and cannot stack treatment, even after
  // changing orders or reloading between pulses.
  const m = fixture(),
    d1 = m.add('medic', 0, 2050, 6800),
    d2 = m.add('medic', 0, 2070, 6740);
  const a = m.add('rifle', 0, 2110, 6780),
    b = m.add('rocket', 0, 2110, 6830);
  a.hp = b.hp = 20;
  step(m, 0.45);
  assert.equal(a.hp, 32);
  assert.equal(b.hp, 32);
  assert.notEqual(d1.patient, d2.patient);
  b.hp = b.max;
  m.command([d1, d2], a, 'escort', a);
  const saved = reload(m),
    patient = saved.alive(a.id);
  step(saved, 0.5);
  assert.equal(patient.hp, 32);
  step(saved, 2);
  assert.equal(patient.hp, 56);
  assert.equal(saved.alive(d2.id).order.id, a.id);
  saved.command([patient], { x: 3250, y: 6800 }, 'march');
  step(saved, 8);
  assert(patient.x > 2800 && patient.hp === patient.max);
  for (const doc of saved.own(0, 'medic')) assert(dist(doc, patient) < D.medic.healRange);
  patient.hp = 0;
  step(saved, 0.4);
  assert(saved.own(0, 'medic').every((u) => !u.order && !u.patient));
}
{
  const m = fixture(),
    doc = m.add('medic', 0, home.x, home.y);
  const a = m.add('rifle', 0, home.x + 310, home.y);
  a.hp -= 36;
  assert(m.command([doc], doc, 'hold'));
  step(m, 2);
  assert.equal(dist(doc, home), 0);
  assert.equal(a.hp, a.max - 36);
  a.x = home.x + 110;
  step(m, 0.5);
  assert.equal(a.hp, a.max - 24);
  a.x = home.x + 310;
  m.command([doc], doc, 'stop');
  step(m, 2);
  assert(doc.x > home.x + 100 && a.hp === a.max - 12);
  step(m, 4);
  assert(a.hp === a.max && dist(doc, home) <= 15 && !doc.guard);
  a.x = home.x + 65;
  a.hp -= 35;
  m.command([doc], { x: home.x - 560, y: home.y }, 'move');
  step(m, 3);
  assert.equal(a.hp, a.max - 35);
  assert(doc.x < home.x - 300);
}
for (const mode of ['march', 'attack']) {
  const m = fixture(),
    doc = m.add('medic', 0, 2000, 6800);
  const soldier = m.add('rifle', 0, 2120, 6800),
    rocket = m.add('rocket', 0, 2100, 6900);
  const enemy = m.add('heavy', 1, 3200, 6800);
  enemy.hp = enemy.max = 10000;
  enemy.cool = 50;
  m.command([enemy], enemy, 'hold');
  const destination = { x: 3900, y: 6800 };
  assert.equal(
    m.command(
      [soldier, rocket, doc],
      mode === 'march' ? destination : enemy,
      mode,
      mode === 'march' ? null : enemy,
    ),
    3,
  );
  step(m, 14);
  assert(soldier.fire > 0 && rocket.fire > 0);
  assert(
    doc.x + 60 < soldier.x && dist(doc, soldier) < D.medic.healRange,
    'stay within support range behind soldiers',
  );
  soldier.hp -= 40;
  step(m, 2);
  assert.equal(soldier.hp, soldier.max - 16);
  assert.equal(doc.fire, -10);
  assert(doc.order?.id !== enemy.id);
  enemy.hp = 0;
  step(m, 18);
  if (mode === 'march') assert(!doc.order && dist(doc, destination) < 130);
  else assert.equal(doc.order.kind, 'escort');
}
console.log(
  'Passed medic recruitment, triage, priority, cooldowns, escort, save/load, hold, retreat and mixed combat.',
);
// Equal equipment, real projectiles. A doctor should buy time under fire
// without overpowering sustained rifle damage or stacking with a second doctor.
function survival(count) {
  const m = fixture();
  const engineer = m.add('engineer', 0, 2220, 6800);
  const rifle = m.add('rifle', 1, 2390, 6800);
  for (let i = 0; i < count; i++) m.add('medic', 0, 2090, 6770 + i * 60);
  m.command([rifle], engineer, 'attack', engineer);
  while (engineer.hp > 0 && m.time < 18) m.tick();
  assert(engineer.hp <= 0);
  return m.time;
}
const unaided = survival(0),
  aided = survival(1);
assert(aided > unaided + 2);
assert.equal(survival(2), aided);
console.log(
  'Rifle exposure, seconds until loss:',
  unaided.toFixed(2),
  'without aid,',
  aided.toFixed(2),
  'with aid.',
);
