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

// Pre-siting a job must not spawn an actor, grant tech or consume power.
// Save and restore with a partly built duplicate order and a second lane.
const pending = (g, k) => {
  assert(g.enqueue(0, k), k);
  const job = g.p[0].queues[D[k].tab].at(-1);
  const pos = g.suggest(0, k, null, job);
  assert(pos);
  assert(g.buildCells(0, k, job).some((v) => v.x === pos.x && v.y === pos.y));
  assert(g.reserveSite(0, job, pos));
  return job;
};
for (const id of maps.keys())
  for (let c = 0; c < 4; c++) {
    const g = make(id, c),
      p = g.p[0];
    const originalBlocks = g.world.blocks.slice(),
      originalCount = g.a.length;
    const jobs = ['power', 'refinery', 'barracks', 'power', 'turret'];
    if (g.world.naval) jobs.push('factory', 'dock');
    const expected = jobs.map((k) => pending(g, k));
    const coords = expected.map((j) => [j.site.x, j.site.y]);
    assert.equal(new Set(coords.map((v) => v.join('/'))).size, jobs.length);
    assert.equal(p.out, D.hq.power);
    assert.equal(p.use, 0);
    assert(!p.owned.barracks && !p.owned.power && !g.enqueue(0, 'rifle'));
    assert.deepEqual(g.world.blocks, originalBlocks);
    assert.equal(g.a.length, originalCount);
    const money = p.money;
    g.production(0, 2);
    const snap = JSON.parse(JSON.stringify(g.data()));
    const resume = new Match(snap.opt, maps[id], snap);
    assert.deepEqual(resume.p[0].queues, p.queues);
    assert.equal(resume.p[0].money, money);
    assert.equal(resume.p[0].queues[0][0].left, D.power.time - 2);
    for (let t = 0; t < 90 * 20; t++) resume.tick();
    for (const j of expected) {
      const { x, y } = j.site;
      assert.equal(resume.own(0, j.k).filter((a) => a.x === x && a.y === y).length, 1, j.k);
    }
    assert.equal(resume.own(0, 'miner').length, 1);
    assert(!resume.p[0].queues[0].length && !resume.p[0].queues[1].length);
  }
{
  // Two identical orders keep separate coordinates, including after a failed edit.
  const g = make(),
    p = g.p[0];
  const a = pending(g, 'power'),
    b = pending(g, 'power'),
    c = pending(g, 'power');
  // Keep the third in HQ range so its location is independent of the second.
  const independent = g.buildCells(0, 'power', c).find((v) => !g.checkSite(0, 'power', v));
  assert(g.reserveSite(0, c, independent));
  const sites = [a, b, c].map((j) => ({ ...j.site }));
  assert(!g.reserveSite(0, b, a.site));
  assert.deepEqual(b.site, sites[1]);
  assert(!g.buildCells(0, b.k, b).some((v) => v.x === a.site.x && v.y === a.site.y));
  assert(g.cancelJob(0, b));
  assert(!g.cancelJob(0, b));
  assert(!g.reserveSite(0, b, sites[1]));
  assert.equal(p.money, 10000 - 2 * D.power.price);
  for (let i = 0; i < 2; i++) g.production(0, 7);
  assert.deepEqual(
    g.own(0, 'power').map((v) => ({ x: v.x, y: v.y })),
    [sites[0], sites[2]],
  );
}
{
  // An opponent builds on the first site. Refund that job and dependants only.
  const g = make(),
    p = g.p[0],
    first = pending(g, 'power');
  pending(g, 'refinery');
  const last = pending(g, 'power');
  const safe = g.buildCells(0, 'power', last).find((v) => !g.checkSite(0, 'power', v));
  assert(g.reserveSite(0, last, safe));
  g.add('turret', 1, first.site.x, first.site.y);
  g.refresh();
  assert(!p.owned.power);
  assert.deepEqual(p.queues[0], [last]);
  assert.equal(p.money, 10000 - last.cost);
  g.production(0, 7);
  assert.equal(p.owned.power, 1);
  assert.equal(g.own(0, 'power')[0].x, last.site.x);
}
{
  // A chain can be redesigned without losing paid orders. Cancelling its
  // middle link outright immediately refunds the now disconnected tail.
  const land = { ...maps[0], relief: maps[0].relief.map((row) => '.'.repeat(row.length)) };
  const g = make(0, 0, land),
    p = g.p[0],
    base = g.buildOrigin(0);
  g.ores = [];
  const at = (dx) => ({ x: base.x + dx, y: base.y });
  const a = pending(g, 'power');
  assert(g.reserveSite(0, a, at(240)));
  const b = pending(g, 'power');
  assert(g.reserveSite(0, b, at(480)));
  const c = pending(g, 'power');
  assert(g.reserveSite(0, c, at(720)));
  assert(g.reserveSite(0, b, at(-240)));
  assert(!c.site);
  assert.equal(p.queues[0].length, 3);
  assert(g.reserveSite(0, b, at(480)));
  assert(g.reserveSite(0, c, at(720)));
  assert(g.cancelJob(0, b));
  assert.deepEqual(p.queues[0], [a]);
  assert.equal(p.money, 10000 - a.cost);
}
for (const cancel of [false, true]) {
  // A turret is ready four seconds before the refinery giving it build range.
  const land = { ...maps[0], relief: maps[0].relief.map((row) => '.'.repeat(row.length)) };
  const g = make(0, 0, land),
    p = g.p[0],
    hq = g.buildOrigin(0);
  g.ores = [];
  const east = (n) => ({ x: hq.x + n, y: hq.y });
  for (const [k, dx] of [
    ['power', -240],
    ['barracks', -400],
  ]) {
    assert(g.enqueue(0, k));
    assert(g.reserveSite(0, p.queues[0][0], east(dx)));
    g.production(0, 12);
  }
  const wallet = p.money;
  const refinery = pending(g, 'refinery');
  assert(g.reserveSite(0, refinery, east(320)));
  const tower = pending(g, 'turret');
  assert(g.checkSite(0, 'turret', east(560)));
  assert(g.reserveSite(0, tower, east(560)));
  assert(!g.reserveSite(0, refinery, tower.site));
  g.production(0, 8);
  assert.equal(tower.left, 0);
  assert(!p.owned.turret);
  if (cancel) assert(g.cancelJob(0, refinery));
  g.production(0, 5);
  assert(!p.queues[0].length && !p.queues[1].length);
  if (cancel) {
    assert(!p.owned.turret);
    assert.equal(p.money, wallet);
  } else {
    assert.equal(g.own(0, 'turret')[0].x, hq.x + 560);
    assert.equal(p.money, wallet - tower.cost - refinery.cost);
  }
}
console.log(
  'PASS auto-placement across all maps/countries, saved sites, repeated buildings, refunds and cross-lane expansion.',
);
