'use strict';
// Exercise bridge choice from both banks, starting between competing routes.
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const maps = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, STEP, dist, ix } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn { Match, STEP, dist, ix };})()',
);
const kinds = ['tank', 'heavy', 'rifle', 'rifle', 'rocket', 'flakcar', 'siege', 'volley'];
function setup(map, northbound) {
  const m = new Match({ map, country: 0, enemy: 1, diff: 1 }, maps[map]);
  for (const a of m.a.slice(0, 2)) m.deploy(a);
  m.ai.next = 900;
  const x = [2625, 3520, 4660][map];
  const y = northbound ? 7050 : 1650;
  const squad = kinds.map((k, i) => m.add(k, 0, x + (i % 4) * 55, y + Math.floor(i / 4) * 60));
  return { m, squad, goal: { x: x + 80, y: 8700 - y } };
}

for (const map of maps.keys()) {
  for (const northbound of [true, false]) {
    const { m, squad, goal } = setup(map, northbound);
    m.command(squad, goal, 'march');
    const { top, bottom, bridges } = m.world.map;
    const crossed = new Set();
    const used = new Set();
    for (let i = 0; i < 110 / STEP && squad.some((a) => a.order); i++) {
      m.tick();
      for (const a of squad) {
        assert(m.world.free(0, ix(a.x, a.y)));
        // Measure the actual crossing, independently of waypoint assignment.
        const x = Math.round(a.x);
        if (a.y <= 2 * top[x] + 100 || a.y >= 2 * bottom[x] - 100) continue;
        const bridge = bridges.find((b) => Math.abs(b.x - a.x) < b.w / 2 + 20);
        assert(bridge, 'unit left the bridge');
        crossed.add(a.id);
        used.add(bridge.x);
      }
    }
    assert.equal(crossed.size, squad.length);
    assert.equal(used.size, 1, 'the squad split across different bridges on map ' + map);
    assert(
      squad.every((a) => !a.order && dist(a, goal) < 175),
      'failed to regroup',
    );
  }
}

// A retreat, a local maneuver or troops already spread out across the map
// should never be redirected through a shared mid-river waypoint.
{
  const { m, squad, goal } = setup(0, true);
  m.command(squad, goal, 'move');
  assert(squad.every((a) => !a.order.slot));
  m.command(squad, { ...goal, y: 6400 }, 'march');
  assert(squad.every((a) => !a.order.slot?.via));
  squad[0].x += 2000;
  m.command(squad, goal, 'march');
  assert(squad.every((a) => !a.order.slot?.via));
}
console.log('Passed squad crossings in both directions on all maps, free retreats and dispersed orders');
