'use strict';
// Construction rules shared by the web build, the mini-game and all AI sides.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { Match, D, CELL, BUILD_LIMIT, statPower } = vm.runInThisContext(
  '(()=>{' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,D,CELL,BUILD_LIMIT,statPower}})()',
);
const maps = JSON.parse(read('art/land/atlas.json'));
const legacy = JSON.parse(read('art/land/manifest.json'));
const make = (map = 0, country = 0, land = maps[map]) => {
  const g = new Match({ map, country, enemies: [1, 2, 3].map((i) => (country + i) % 4), diff: 1 }, land);
  assert(!g.enqueue(0, 'power'));
  assert(g.deploy(g.own(0, 'mcv')[0]));
  return g;
};
function place(g, k) {
  const site = g.suggest(0, k);
  assert(site, k);
  assert.deepEqual(g.snapSite(0, site), site);
  assert(
    g.buildCells(0, k).some((p) => p.x === site.x && p.y === site.y),
    k + ' recommended outside green area',
  );
  assert(g.place(0, k, site));
  return site;
}
function finish(g, k) {
  g.production(0, D[k].time + 1);
  return place(g, k);
}
for (const id of maps.keys())
  for (let c = 0; c < 4; c++) {
    const g = make(id, c),
      p = g.p[0],
      [build, defense] = p.queues;
    assert.equal(g.prerequisite(0, 'barracks'), '需要发电站');
    assert(!g.enqueue(0, 'refinery'));
    for (const k of ['power', 'refinery', 'barracks', 'turret', 'power']) assert(g.enqueue(0, k), k);
    assert(!g.enqueue(0, 'rifle'));
    const paid = build.concat(defense).reduce((n, j) => n + j.cost, 0);
    assert.equal(p.money, 10000 - paid);
    g.production(0, 30);
    assert.equal(build[0].left, 0);
    assert.equal(build[1].left, D.refinery.time);
    assert.equal(defense[0].left, D.turret.time);
    assert(!g.place(0, 'power', g.buildOrigin(0)), 'overlapping HQ should fail');
    assert.equal(build.length, 4);
    assert.equal(p.money, 10000 - paid);
    const save = JSON.parse(JSON.stringify(g.data()));
    const resume = new Match(save.opt, maps[id], save);
    assert.deepEqual(resume.p[0].queues, p.queues);
    place(g, 'power');
    assert.equal(p.out, D.hq.power + D.power.power);
    finish(g, 'refinery');
    assert.equal(g.own(0, 'miner').length, 1);
    assert.equal(defense[0].left, D.turret.time);
    finish(g, 'barracks');
    assert.equal(defense[0].left, D.turret.time);
    assert(g.enqueue(0, 'rifle'));
    g.production(0, 1);
    assert(build[0].left < D.power.time && defense[0].left < D.turret.time);
    finish(g, 'power');
    finish(g, 'turret');
    assert(!build.length && !defense.length);
    assert.equal(g.own(0, 'power').length, 2);
  }
{
  const g = make(),
    p = g.p[0];
  for (const k of ['power', 'refinery', 'barracks', 'turret', 'power']) assert(g.enqueue(0, k));
  g.production(0, 7);
  assert(g.cancel(0, 0, 'power', undefined, true));
  assert.deepEqual(
    p.queues[0].map((j) => j.k),
    ['power'],
  );
  assert.equal(p.queues[0][0].left, D.power.time);
  assert(!p.queues[1].length);
  assert.equal(p.money, 10000 - D.power.price);
  finish(g, 'power');
  for (const k of ['barracks', 'refinery', 'turret']) assert(g.enqueue(0, k));
  g.sell(g.own(0, 'power')[0]);
  assert.equal(p.money, 10000 - 0.45 * D.power.price);
  assert(!p.queues[0].length && !p.queues[1].length);
}
{
  const g = make(),
    p = g.p[0];
  p.money = 30000;
  for (const k of ['power', 'barracks', 'radar', 'missile']) assert(g.enqueue(0, k));
  assert(!g.enqueue(0, 'missile'));
  for (const [lane, k] of [
    [0, 'power'],
    [1, 'turret'],
  ]) {
    while (p.queues[lane].length < BUILD_LIMIT) assert(g.enqueue(0, k));
    const before = p.money;
    assert(!g.enqueue(0, k));
    assert.equal(p.money, before);
  }
  g.own(0, 'hq')[0].hp = 0;
  g.refresh();
  assert.equal(p.money, 30000);
}
{
  const g = make(),
    p = g.p[0],
    hq = g.buildOrigin(0);
  for (const k of ['power', 'barracks', 'turret']) {
    assert(g.enqueue(0, k));
    finish(g, k);
  }
  g.sell(g.own(0, 'power')[0]);
  assert.match(g.prerequisite(0, 'turret'), /发电站/);
  assert(!g.enqueue(0, 'turret'));
  assert(g.enqueue(0, 'power'));
  assert(g.enqueue(0, 'turret'));
  assert(!g.place(0, 'turret', hq));
  g.production(0, 1);
  assert.equal(p.queues[1][0].left, D.turret.time);
  // The HQ alone cannot supply a large base. A shortage slows the generator too.
  const pos = g.suggest(0, 'lab');
  g.add('lab', 0, pos.x, pos.y);
  g.refresh();
  assert(!statPower(p));
  g.production(0, 1);
  assert(Math.abs(p.queues[0][0].left - (D.power.time - 1 - 0.36)) < 0.00001);
}
{
  // Isolate spacing from terrain on a flat copy. Test both sides of each edge.
  const plain = { ...maps[0], relief: maps[0].relief.map((row) => '.'.repeat(row.length)) };
  const g = make(0, 0, plain),
    hq = g.buildOrigin(0);
  g.ores = [];
  const east = (dx) => ({ x: hq.x + dx, y: hq.y });
  for (const [k, steps] of [
    ['power', 5],
    ['turret', 7],
  ]) {
    const r = (D.hq.size + D[k].size) / 2;
    assert(g.checkSite(0, k, east(r + CELL / 2 - 1)));
    assert(!g.checkSite(0, k, east(r + CELL / 2)));
    assert(!g.checkSite(0, k, east(r + steps * CELL)));
    assert(g.checkSite(0, k, east(r + steps * CELL + 1)));
  }
  const before = g.buildCells(0, 'power');
  assert.equal(before, g.buildCells(0, 'power'));
  const b = g.add('turret', 0, hq.x + 320, hq.y);
  g.refresh();
  assert.notEqual(before, g.buildCells(0, 'power'));
  assert(g.checkSite(0, 'power', east(520)));
  b.k = 'oil';
  assert(g.checkSite(0, 'power', east(520)));
  b.k = 'power';
  assert(!g.checkSite(0, 'power', east(520)));
  g.refresh();
  const pick = east(520),
    inOverlay = () => g.buildCells(0, 'power').some((p) => p.x === pick.x && p.y === pick.y);
  assert(inOverlay());
  g.ores.push({ ...pick, q: 1 });
  assert(!inOverlay());
  g.ores[0].q = 0;
  assert(inOverlay());
  const row = [];
  for (let i = 0; i < 3; i++) {
    assert(g.enqueue(0, 'barracks'));
    row.push(finish(g, 'barracks'));
  }
  assert.equal(row[0].y, row[1].y);
  assert.equal(row[1].y, row[2].y);
  assert.equal(row[1].x - row[0].x, row[2].x - row[1].x);
}
let checked = 0;
for (const collection of [maps, legacy])
  for (const id of collection.keys()) {
    const g = make(id, 0, collection[id]);
    for (const k of ['power', 'factory', 'turret', 'dock']) {
      const cells = g.buildCells(0, k);
      const keys = new Set(cells.map((v) => v.x + '/' + v.y));
      assert.equal(keys.size, cells.length);
      for (const v of cells) {
        assert.equal(g.checkSite(0, k, v), '');
        checked++;
      }
      if (k === 'dock') {
        const v = g.suggest(0, k);
        if (!g.world.naval) assert.equal(cells.length, 0);
        else assert(v && keys.has(v.x + '/' + v.y));
      } else {
        const origin = g.buildOrigin(0);
        for (let i = -13; i <= 13; i++)
          for (let j = -13; j <= 13; j++) {
            const x = origin.x + ((i + j) * CELL) / 2,
              y = origin.y + ((i - j) * CELL) / 2;
            assert.equal(keys.has(x + '/' + y), !g.checkSite(0, k, { x, y }));
          }
      }
    }
  }
console.log(
  'PASS 12 map/country queues, funding, save, refunds, blackout, row placement, 5/7 cell boundaries and',
  checked,
  'green centres including legacy maps.',
);
