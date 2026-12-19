// Run the same simulator at a fixed timestep without a browser or an input bot.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const maps = JSON.parse(fs.readFileSync('art/land/manifest.json', 'utf8'));
vm.runInThisContext(['rules', 'world', 'match'].map((n) => fs.readFileSync(n + '.js', 'utf8')).join('\n'));
function run(map, country, enemy, diff, dual = false) {
  let m = new Match({ map, country, enemy, diff }, maps[map]);
  assert(m.deploy(m.a[0]));
  const ai = { ...m.ai };
  let attacked = false,
    hadSpec = [false, false],
    ever = [new Set(), new Set()];
  for (let tick = 0; tick < (dual ? 1200 : 540) / STEP && m.result < 0; tick++) {
    if (dual) m.computer(0, ai);
    m.tick();
    if (tick % Math.round(1 / STEP) === 0) {
      for (const s of [0, 1]) {
        const fleet = m.a.filter((a) => a.s === s && isArmy(a) && D[a.k].water);
        assert(
          fleet.length <= Math.floor(AI_CAP[diff] / 4),
          'a fleet must leave production capacity for land units',
        );
      }
      for (let a of m.a)
        if (a.s < 2) {
          ever[a.s].add(a.k);
          if (a.s === 1 && isArmy(a) && a.y > H / 2 + 120) attacked = true;
          if (a.k === nations[m.p[a.s].c].special) hadSpec[a.s] = true;
          assert(Number.isFinite(a.x + a.y + a.hp));
        }
    }
  }
  console.log(
    map,
    country,
    enemy,
    diff,
    'result',
    m.result,
    'time',
    Math.round(m.time),
    'income',
    m.p.map((p) => p.earned).join(':'),
    'hits',
    m.p.map((p) => p.kills).join(':'),
    'enemy across',
    attacked,
    'spec',
    hadSpec.join('/'),
    'enemy',
    Array.from(ever[1]).join(','),
  );
  if (process.env.DUMP)
    console.log(
      m.p[1],
      m.a.filter((a) => a.s === 1).map((a) => [a.k, Math.round(a.x), Math.round(a.y), a.order?.kind]),
    );
  return m;
}
if (process.argv.length > 2) run(...process.argv.slice(2).map(Number));
else
  for (let m = 0; m < 3; m++)
    for (let n = 0; n < 4; n++) {
      const battle = run(m, n, (n + 1) % 4, m, true);
      assert.notEqual(battle.result, -1, 'standard test matchup stalled on map ' + m + ', country ' + n);
    }
