'use strict';
// Controlled air raids using real detection, orders, cooldowns and flight times.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const { Match, STEP, D, weaponRange, statPower } = vm.runInThisContext(
  '(() => {\n' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,STEP,D,weaponRange,statPower};})()',
);
const maps = JSON.parse(read('art/land/manifest.json'));
function raid(map, defense, flyer = 'jet', count = 1, blackout = false) {
  const m = new Match({ country: 0, enemy: 1, diff: 1, map }, maps[map]);
  m.computer = () => {};
  const hq = m.own(0, 'mcv')[0];
  assert(m.deploy(hq));
  if (!blackout) m.add('power', 0, 530, 4020);
  defense.forEach((k, i) =>
    m.add(
      k,
      0,
      hq.x + 220 + (i >= 2 ? 140 : 0),
      hq.y + (i % 2 === 0 ? 1 : -1) * (135 + Math.floor(i / 2) * 160),
    ),
  );
  m.refresh();
  assert.equal(statPower(m.p[0]), !blackout);
  const planes = Array.from({ length: count }, (_, i) =>
    m.add(flyer, 1, hq.x + 1550, hq.y + (i - (count - 1) / 2) * 110),
  );
  m.command(planes, hq, 'attack', hq);
  const result = { first: Infinity, shots: 0, drops: 0 };
  m.notify = (type, a) => {
    if (type !== 'fire') return;
    if (a.s === 0) {
      result.shots++;
      result.first = Math.min(result.first, m.time);
    } else if (a.k === flyer) result.drops++;
  };
  for (let i = 0; i < 22 / STEP && m.result < 0; i++) m.tick();
  result.damage = hq.max - hq.hp;
  result.alive = planes.filter((v) => v.hp > 0).length;
  return result;
}
for (const map of maps.keys()) {
  const wave = (...args) => raid(map, ...args);
  const open = wave([]),
    rocket = wave(['rocket']),
    escort = wave(['flakcar']),
    near = wave(['flak']),
    far = wave(['sam']);
  const layers = ['sam', 'flak'],
    layered = wave(layers),
    swarm = wave(layers, 'jet', 3);
  assert.deepEqual(wave(['turret']), open, 'ground turrets cannot fire at aircraft');
  assert.deepEqual(wave(layers, 'jet', 1, true), open, 'blackout disables both towers');
  assert(
    wave([...layers, 'flakcar'], 'jet', 1, true).drops < open.drops,
    'mobile escort still active in blackout',
  );
  assert(far.first < near.first && near.first < escort.first && escort.first < rocket.first);
  assert(open.drops > rocket.drops && rocket.drops > escort.drops && escort.drops > near.drops);
  assert(far.drops > 0 && near.drops > 0);
  assert.equal(layered.drops + layered.alive + layered.damage, 0);
  assert.equal(wave(layers, 'heli').damage, 0);
  assert(swarm.drops > 0 && swarm.damage < wave([], 'jet', 3).damage);
  console.log(
    'Map',
    map,
    'single bomber drops (open, rocket, escort, flak, SAM, both)',
    [open, rocket, escort, near, far, layered].map((r) => r.drops).join('/'),
    'three bombers against both',
    swarm.drops,
  );
}
const british = { c: 3, up: [false, false, true] };
for (const k of ['rocket', 'flakcar', 'boat', 'frigate', 'flak', 'sam']) {
  assert.equal(
    weaponRange(british, k, true),
    Math.round(weaponRange(null, k, true) * (D[k].water || D[k].b ? 1.24 : 1)),
  );
  assert.equal(weaponRange(null, k) === 0, D[k].aa === 2);
}
// Only one missile is needed to finish the first aircraft. The second
// launcher must remain ready for a new attacker on the next tick.
{
  const m = new Match({ country: 0, enemy: 1, diff: 1, map: 0 }, maps[0]);
  m.deploy(m.own(0, 'mcv')[0]);
  m.add('power', 0, 530, 4020);
  const pair = [m.add('sam', 0, 1000, 4200), m.add('sam', 0, 1000, 4500)];
  m.refresh();
  const first = m.add('jet', 1, 1750, 4350);
  first.hp = 90;
  for (const a of pair) {
    const target = m.acquire(a);
    if (target) m.fire(a, target);
  }
  assert.equal(m.bullets.length, 1);
  const second = m.add('jet', 1, 1770, 4420);
  assert.equal(m.acquire(pair[1]), second);
}
