'use strict';
// Run with node tests/sim.cjs. Only the simulation and terrain metadata are loaded.
// The isolated scenarios delay the opposing commander's first decision. The
// save/resume scenarios below use the actual AI from the very first simulation tick.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, nations, costs, landInfo, dist, W, statPower, ix, NEUTRAL } = vm.runInThisContext(
  '(() => {\n' +
    source +
    '\nreturn {Match, D, STEP, nations, costs, landInfo, dist, W, statPower, ix, NEUTRAL};})()',
);
assert.equal(terrain.length, 3);
assert.equal(nations.length, 4);

let passed = 0,
  failed = 0;
function check(name, test) {
  try {
    test();
    passed++;
  } catch (error) {
    console.error('FAIL', name, error.stack);
    failed++;
  }
}
function nearly(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-5, label + ' ' + actual + ' vs ' + expected);
}
function create(map, country, opponentActive = false) {
  const opt = { map, country, enemy: (country + 1) % 4, diff: 1 };
  const game = new Match(opt, terrain[map]);
  if (!opponentActive) {
    assert.ok(game.deploy(game.own(1, 'mcv')[0]));
    game.ai.next = 3600;
  }
  return game;
}
function deployed(map, country) {
  const game = create(map, country);
  assert.ok(game.deploy(game.own(0, 'mcv')[0]));
  return game;
}
function advance(game, seconds) {
  for (let tick = 0; tick < Math.round(seconds / STEP); tick++) game.tick();
}
function wait(game, ready, seconds, label, monitor) {
  const deadline = game.tickID + Math.ceil(seconds / STEP);
  while (!ready() && game.result === -1 && game.tickID < deadline) {
    game.tick();
    if (monitor) monitor();
  }
  assert.ok(ready(), label + ' at t=' + game.time.toFixed(2));
}
const queue = (game, k) => game.p[0].queues[D[k].tab];
function prepare(game, k) {
  assert.ok(game.enqueue(0, k), 'cannot build ' + k + ' ' + game.prerequisite(0, k));
  assert.equal(queue(game, k)[0].k, k);
  wait(game, () => queue(game, k)[0].left === 0, D[k].time * 3 + 1, 'building ' + k);
  const site = game.suggest(0, k);
  assert.ok(site, 'no free site for ' + k);
  assert.equal(game.checkSite(0, k, site), '');
  return site;
}
function build(game, k) {
  const site = prepare(game, k);
  assert.ok(game.place(0, k, site), 'placing ' + k);
  assert.equal(queue(game, k).length, 0);
  return game.own(0, k).at(-1);
}
function train(game, k) {
  const start = game.own(0, k).length;
  const money = game.p[0].money;
  assert.ok(game.enqueue(0, k), 'cannot train ' + k);
  nearly(money - game.p[0].money, costs(game.opt.country, k), 'charged price');
  wait(game, () => game.own(0, k).length > start, D[k].time * 3 + 1, 'training ' + k);
  return game.own(0, k).at(-1);
}

const paths = [
  ['power', 'barracks', 'radar', 'refinery', 'factory', 'dock', 'airfield'],
  ['power', 'refinery', 'airfield', 'lab', 'barracks', 'factory', 'radar', 'dock'],
  ['power', 'factory', 'radar', 'refinery', 'barracks', 'dock', 'airfield'],
  ['power', 'refinery', 'dock', 'barracks', 'factory', 'radar', 'airfield'],
];
const specials = ['volley', 'jet', 'heavy', 'ship'];
for (let map = 0; map < terrain.length; map++) {
  for (let c = 0; c < nations.length; c++) {
    check('map ' + map + ', country ' + c + ' MCV deployment', () => {
      const game = create(map, c);
      const mcv = game.own(0, 'mcv')[0];
      assert.equal(game.own(0, 'hq').length, 0);
      assert.equal(game.enqueue(0, 'power'), false);
      const fraction = map === 0 ? 0.6 : 1;
      mcv.hp = mcv.max * fraction;
      assert.ok(game.deploy(mcv));
      assert.equal(game.own(0, 'hq')[0].id, mcv.id);
      assert.equal(game.own(0, 'mcv').length, 0);
      nearly(mcv.hp, D.hq.hp * fraction, 'MCV health ratio');
      assert.equal(mcv.max, D.hq.hp);
      assert.equal(game.deploy(mcv), false);
      assert.equal(game.p[0].out, D.hq.power);
    });

    check('map ' + map + ', country ' + c + ' exclusive tech tree', () => {
      const game = deployed(map, c);
      const special = specials[c];
      assert.equal(nations[c].special, special);
      assert.equal(game.enqueue(0, special), false);
      assert.ok(game.prerequisite(0, nations[c].early));
      for (const item of paths[c]) build(game, item);
      // All production buildings are now present, so a missing facility
      // cannot hide an incorrectly unlocked foreign exclusive.
      for (const other of specials) {
        if (other === special) continue;
        assert.ok(game.prerequisite(0, other), 'foreign exclusive ' + other);
        assert.equal(game.enqueue(0, other), false);
      }
      assert.equal(game.prerequisite(0, special), '');
      const unit = train(game, special);
      assert.equal(unit.s, 0);
      if (c === 2) nearly(unit.max, Math.round(D.heavy.hp * 1.15), 'armor bonus');
      if (c === 1 || c === 3) assert.equal(costs(c, special), Math.round(0.8 * D[special].price));
      if (c === 0) {
        const target = game.own(1, 'hq')[0];
        game.fire(unit, target);
        assert.equal(game.bullets.filter((b) => b.source === unit.id).length, 3);
      }
    });
  }

  check('map ' + map + ' coastal placement and navigation under all bridges', () => {
    const game = deployed(map, 3),
      stage = game.world.map;
    build(game, 'power');
    const ref = build(game, 'refinery');
    const dock = prepare(game, 'dock');
    const b = stage.bridges[0];
    const midstream = (x) => ({ x, y: stage.top[x] + stage.bottom[x] });
    assert.equal(game.place(0, 'dock', ref), false);
    assert.equal(game.place(0, 'dock', midstream(b.x)), false);
    assert.equal(game.place(0, 'dock', { x: dock.x, y: stage.top[dock.x] * 2 + 120 }), false);
    assert.equal(queue(game, 'dock').length, 1);
    assert.ok(game.place(0, 'dock', dock));
    const boat = train(game, 'boat');
    const crossed = new Set();
    assert.ok(landInfo(stage, boat.x, boat.y).wet);
    for (const target of [midstream(160), midstream(W - 160)]) {
      game.command([boat], target, 'move');
      wait(
        game,
        () => !boat.order,
        Math.ceil((W * 2) / D.boat.speed),
        'boat crossing',
        () => {
          assert.ok(
            game.world.free(1, ix(boat.x, boat.y)),
            'boat crossed blocked cell at ' +
              [boat.x, boat.y, game.world.blocks[ix(boat.x, boat.y)], landInfo(stage, boat.x, boat.y).wet],
          );
          for (const bridge of stage.bridges) {
            if (Math.abs(boat.x - bridge.x) < 12 && landInfo(stage, boat.x, boat.y).wet) crossed.add(bridge.x);
          }
        },
      );
      assert.ok(dist(boat, target) < 14, 'boat stopped short at ' + boat.x + ', ' + boat.y);
    }
    assert.equal(crossed.size, stage.bridges.length);
  });

  check('map ' + map + ' miner round trips', () => {
    const game = deployed(map, 0);
    build(game, 'power');
    const ref = build(game, 'refinery');
    const [miner] = game.own(0, 'miner');
    assert.ok(miner);
    const start = game.p[0].money;
    const incomes = [];
    game.notify = (evt, payload) => {
      if (evt === 'income' && payload.s === 0) incomes.push(payload);
    };
    for (let trip = 1; trip <= 3; trip++) {
      wait(game, () => miner.mining && miner.cargo > 0, 17, 'arriving at mine');
      assert.ok(dist(miner, game.ores[miner.ore]) < 75);
      wait(game, () => miner.returning, 8, 'gathering cargo');
      const cargo = miner.cargo;
      wait(game, () => incomes.length >= trip, 17, 'return to refinery');
      assert.equal(miner.cargo, 0);
      assert.equal(incomes.at(-1).amount, Math.round(cargo));
      assert.equal(incomes.at(-1).x, ref.x);
      assert.equal(incomes.at(-1).y, ref.y);
      assert.ok(dist(miner, ref) < 280);
    }
    assert.equal(
      game.p[0].earned,
      incomes.reduce((sum, e) => sum + e.amount, 0),
    );
    nearly(game.p[0].money - start, game.p[0].earned, 'mineral earnings');
  });

  check('map ' + map + ' engineer captures oil, generates income and repairs base', () => {
    const game = deployed(map, 0);
    build(game, 'power');
    const barracks = build(game, 'barracks');
    const eng = train(game, 'engineer');
    const oil = game.own(NEUTRAL, 'oil').sort((a, b) => dist(eng, a) - dist(eng, b))[0];
    assert.equal(game.command([eng], oil, 'capture', oil), 1);
    wait(game, () => oil.s === 0, 30, 'entering oil well');
    assert.ok(!game.alive(eng.id));
    assert.equal(game.p[0].loss, 0);
    const wallet = game.p[0].money;
    advance(game, 2);
    nearly(game.p[0].money - wallet, 24, 'oil revenue');
    const repairer = train(game, 'engineer');
    barracks.hp -= 120;
    game.command([repairer], barracks, 'capture', barracks);
    wait(game, () => barracks.hp === barracks.max, 40, 'repairing own building');
    assert.ok(dist(repairer, barracks) < D.barracks.size + 78);
    assert.ok(game.alive(repairer.id));
  });
}

for (let map = 0; map < terrain.length; map++) {
  check('map ' + map + ' interrupted queues, duplicate orders and refunds', () => {
    const game = deployed(map, 1),
      p = game.p[0];
    const start = p.money;
    assert.equal(game.enqueue(0, 'refinery'), false);
    assert.equal(p.money, start);
    assert.ok(game.enqueue(0, 'power'));
    const site = game.suggest(0, 'power');
    const head = queue(game, 'power')[0];
    assert.equal(game.enqueue(0, 'power'), true);
    assert.equal(queue(game, 'power').length, 2);
    assert.equal(p.money, start - 2 * head.cost);
    assert.ok(game.cancel(0, D.power.tab, 'power'));
    assert.equal(queue(game, 'power')[0], head);
    assert.equal(game.place(0, 'power', site), false, 'instant build');
    advance(game, 2);
    assert.ok(queue(game, 'power')[0].left > 0);
    assert.ok(queue(game, 'power')[0].left < D.power.time);
    assert.ok(game.cancel(0, D.power.tab, 'power'));
    assert.equal(game.cancel(0, D.power.tab, 'power'), false);
    assert.equal(p.money, start, 'unfinished power station refund');
    build(game, 'power');
    const barracks = build(game, 'barracks');
    const wallet = p.money;
    assert.ok(game.enqueue(0, 'rifle'));
    advance(game, 1);
    const remaining = queue(game, 'rifle')[0].left;
    assert.ok(game.enqueue(0, 'rocket'));
    assert.ok(game.enqueue(0, 'rifle'));
    assert.ok(game.cancel(0, D.rifle.tab, 'rifle'));
    assert.deepEqual(
      queue(game, 'rifle').map((i) => i.k),
      ['rifle', 'rocket'],
    );
    assert.equal(queue(game, 'rifle')[0].left, remaining, 'preserve first training timer');
    assert.ok(game.enqueue(0, 'turret'));
    assert.ok(game.enqueue(0, 'power'));
    advance(game, 1);
    assert.ok(queue(game, 'turret')[0].left < D.turret.time);
    assert.ok(queue(game, 'power')[0].left < D.power.time);
    assert.ok(game.cancel(0, D.turret.tab, 'turret'));
    assert.ok(game.cancel(0, D.power.tab, 'power'));
    wait(game, () => game.own(0, 'rifle').length === 1, 3, 'first unit trained');
    assert.equal(game.own(0, 'rocket').length, 0);
    game.sell(barracks);
    advance(game, 0.5);
    nearly(p.money, wallet - D.rifle.price + D.barracks.price * 0.55, 'destroyed production source refund');
    assert.equal(queue(game, 'rifle').length, 0);
    const after = p.money;
    game.sell(barracks);
    nearly(p.money, after, 'stale sale is ignored');
  });

  check('map ' + map + ' save and resume active AI, queues and routes', () => {
    const game = create(map, 0, true);
    assert.ok(game.deploy(game.own(0, 'mcv')[0]));
    build(game, 'power');
    build(game, 'refinery');
    build(game, 'barracks');
    assert.ok(game.enqueue(0, 'factory'));
    assert.ok(game.enqueue(0, 'rocket'));
    advance(game, 1);
    while (game.tickID % 12 !== 0) game.tick();
    assert.ok(game.own(1, 'hq').length, 'opposing base deployment');
    assert.ok(game.own(1, 'power').length, 'AI build');
    assert.ok(game.own(0, 'miner').length);
    assert.ok(queue(game, 'factory').length);
    assert.ok(queue(game, 'rocket').length);
    const snapshot = JSON.parse(JSON.stringify(game.data()));
    for (const k of ['world', 'trees', 'notify']) assert.equal(k in snapshot, false);
    const restored = new Match(snapshot.opt, terrain[map], snapshot);
    assert.notEqual(game.world, restored.world);
    assert.deepEqual(restored.trees, game.trees);
    const data = (game) => JSON.parse(JSON.stringify(game.data()));
    assert.deepEqual(data(restored), data(game));
    for (const each of [game, restored]) {
      advance(each, 18);
      const site = each.suggest(0, 'factory');
      assert.ok(each.place(0, 'factory', site));
      assert.ok(each.enqueue(0, 'tank'));
      advance(each, 9);
      const tank = each.own(0, 'tank')[0];
      assert.ok(tank);
      each.command([tank], each.own(1, 'hq')[0], 'march');
      advance(each, 24);
    }
    assert.ok(game.p[0].earned > 0);
    assert.ok(game.p[1].earned > 0);
    assert.deepEqual(data(restored), data(game), 'continuation after serialization');
  });
}

check('power deficit, technology, recon and strategic support', () => {
  const game = deployed(2, 0);
  for (const k of ['power', 'barracks', 'refinery', 'factory', 'radar', 'lab']) build(game, k);
  assert.ok(statPower(game.p[0]));
  assert.ok(game.study(0, 2));
  assert.equal(game.study(0, 2), false);
  advance(game, 19);
  assert.ok(game.p[0].up[2]);
  assert.equal(game.study(0, 2), false);
  build(game, 'missile');
  assert.equal(statPower(game.p[0]), false);
  assert.equal(game.enqueue(0, 'missile'), false);
  const target = game.own(1, 'hq')[0];
  assert.equal(game.action(0, 'scan', target), false);
  advance(game, 1);
  assert.equal(game.p[0].nuke, 100);
  build(game, 'power');
  assert.ok(statPower(game.p[0]));
  assert.ok(game.action(0, 'scan', target));
  assert.equal(game.action(0, 'scan', target), false);
  assert.equal(game.action(0, 'nuke', target), false);
  advance(game, 101);
  assert.equal(game.scans.length, 0);
  assert.ok(game.action(0, 'nuke', target));
  assert.equal(game.action(0, 'nuke', target), false);
  assert.equal(target.hp, target.max);
  advance(game, 6);
  assert.ok(target.hp < target.max);
});

if (failed) process.exitCode = 1;
console.log('Simulation regressions · ' + passed + ' passed, ' + failed + ' failed.');
