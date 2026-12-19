'use strict';
// Controlled air raids using real detection, orders, cooldowns and flight times.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const { Match, STEP, D, dist, weaponRange, statPower } = vm.runInThisContext(
  '(() => {\n' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,STEP,D,dist,weaponRange,statPower};})()',
);
const maps = JSON.parse(read('art/land/manifest.json'));
function raid(map, defense, flyer = 'jet', count = 1, blackout = false) {
  const m = new Match({ country: 0, enemy: 1, diff: 1, map }, maps[map]);
  m.computer = () => {};
  const hq = m.own(0, 'mcv')[0];
  assert(m.deploy(hq));
  assert(m.deploy(m.own(1, 'mcv')[0]));
  if (!blackout) m.add('power', 0, hq.x - 270, hq.y - 160);
  defense.forEach((k, i) =>
    m.add(
      k,
      0,
      hq.x + 220 + (i >= 2 ? 140 : 0),
      hq.y + (i % 2 === 0 ? 1 : -1) * (135 + Math.floor(i / 2) * 160),
    ),
  );
  const field = m.add('airfield', 1, hq.x + 1550, hq.y);
  m.refresh();
  assert.equal(statPower(m.p[0]), !blackout);
  const planes = Array.from({ length: count }, () => m.spawn(1, flyer, field));
  assert.equal(m.command(planes, hq, 'attack', hq), count);
  const result = { first: Infinity, shots: 0, drops: 0, hpAtRelease: 0 };
  const released = new Set();
  m.notify = (type, a) => {
    if (type !== 'fire') return;
    if (a.s === 0) {
      const target = m.alive(m.bullets.at(-1).id);
      const range = m.reach(a, target);
      assert(dist(a, target) <= range, a.k + ' fired beyond range');
      if (!result.shots) {
        assert(dist(a, target) > range - 95, a.k + ' waited too long to fire');
        result.first = m.time;
      }
      result.shots++;
    } else if (a.k === flyer) {
      if (flyer === 'jet') {
        assert(!released.has(a.id), 'multiple drops on a single sortie');
        released.add(a.id);
      }
      result.drops++;
      result.hpAtRelease += a.hp;
    }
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
  assert.equal(open.drops, 1);
  assert(open.damage > 0 && open.alive === 1);
  const blackedOut = wave(['flakcar', ...layers], 'jet', 1, true);
  // Target acquisition is staggered by unit ID. Adding towers may move the first shot by one tick.
  assert(Math.abs(blackedOut.first - escort.first) <= STEP + 1e-6);
  assert.equal(blackedOut.hpAtRelease, escort.hpAtRelease, 'mobile escort still active in blackout');
  assert.equal(blackedOut.shots, escort.shots);
  assert(far.first < near.first && near.first < escort.first && escort.first < rocket.first);
  const single = [open, rocket, escort, near, far];
  for (const [i, raid] of single.entries()) {
    assert.equal(raid.drops, 1);
    assert.equal(raid.damage, open.damage);
    if (i > 0)
      assert(raid.hpAtRelease < single[i - 1].hpAtRelease, 'stronger AA must deal more damage before release');
  }
  assert.equal(rocket.alive, 1, 'a lone infantryman should only damage the bomber');
  assert.equal(near.alive + far.alive, 0, 'both tower types should down an unescorted bomber on its way back');
  assert.equal(layered.drops + layered.alive + layered.damage, 0);
  assert.equal(wave(layers, 'heli').damage, 0);
  const unopposed = wave([], 'jet', 3);
  assert.equal(unopposed.drops, 3);
  assert(swarm.drops > 0 && swarm.drops < unopposed.drops);
  assert(swarm.damage > 0 && swarm.damage < unopposed.damage);
  assert(Math.abs(swarm.damage - swarm.drops * open.damage) < 1e-6);
  console.log(
    'Map',
    map,
    'HP at release (open, rocket, escort, flak, SAM, both)',
    [open, rocket, escort, near, far, layered].map((r) => r.hpAtRelease).join('/'),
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
  m.add('power', 0, 730, 6480);
  const pair = [m.add('sam', 0, 1200, 6660), m.add('sam', 0, 1200, 6960)];
  m.refresh();
  const first = m.add('heli', 1, 1950, 6810);
  first.hp = 90;
  for (const a of pair) {
    const target = m.acquire(a);
    if (target) m.fire(a, target);
  }
  assert.equal(m.bullets.length, 1);
  const second = m.add('heli', 1, 1970, 6880);
  assert.equal(m.acquire(pair[1]), second);
}
