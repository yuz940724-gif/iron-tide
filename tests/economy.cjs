'use strict';
// Use the real queues and commanders. Run with node tests/economy.cjs.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const maps = JSON.parse(read('art/land/manifest.json'));
const code = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, costs, isArmy, AI_CAP, UNIT_CAP, researchCost } = vm.runInThisContext(
  '(() => {\n' + code + '\nreturn {Match,D,STEP,costs,isArmy,AI_CAP,UNIT_CAP,researchCost};})()',
);

function fixture(diff, country = 0) {
  const m = new Match({ country, enemy: country, diff, map: 0 }, maps[0]);
  for (const s of [0, 1]) {
    const base = m.own(s, 'mcv')[0];
    assert(m.deploy(base));
    for (const k of [
      'power',
      'power',
      'power',
      'refinery',
      'barracks',
      'factory',
      'radar',
      'lab',
      'airfield',
      'dock',
    ]) {
      m.add(k, s, base.x, base.y);
    }
  }
  m.recount();
  return m;
}

// Match discounts by country, then check every job at insufficient and exact funds.
for (const diff of [0, 1, 2]) {
  for (const country of [0, 1, 2, 3]) {
    const m = fixture(diff, country);
    for (const d of Object.values(D)) {
      if (d.tab < 0 || (d.exclusive !== undefined && d.exclusive !== country)) continue;
      const price = costs(country, d.id);
      for (const [s, p] of m.p.entries()) {
        p.money = price - 1;
        assert(!m.enqueue(s, d.id), d.id);
        assert.equal(p.money, price - 1);
        p.money = price;
        assert(m.enqueue(s, d.id), d.id);
        assert.equal(p.money, 0);
        assert.equal(p.queues[d.tab][0].left, d.time);
        assert(m.cancel(s, d.tab, d.id));
        assert.equal(p.money, price);
        assert(!m.cancel(s, d.tab, d.id));
        assert.equal(p.money, price);
      }
    }
  }
  for (const lowPower of [false, true]) {
    const m = fixture(diff);
    for (const [s, p] of m.p.entries()) {
      if (lowPower) p.out = 0;
      for (const k of ['power', 'turret', 'rifle', 'tank', 'heli']) assert(m.enqueue(s, k));
      assert(m.study(s, 0));
      m.production(s, 1);
      for (const j of [...p.queues.flat(), p.study]) {
        const progress = (j.k ? D[j.k].time : 18) - j.left;
        const expected = (lowPower ? 0.36 : 1) * (s === 1 && diff === 0 ? 0.78 : 1);
        assert(Math.abs(progress - expected) < 1e-8, 'unfair speed for ' + (j.k || 'research'));
      }
    }
    assert.equal(m.p[1].money, m.p[0].money);
  }

  // Different training queues compete for the same last two army slots.
  const m = fixture(diff);
  assert.equal(AI_CAP[diff], [12, 24, 36][diff]);
  for (let n = 0; n < AI_CAP[diff] - 2; n++) m.add('rifle', 1, 6200, 1650);
  assert(m.enqueue(1, 'rifle'));
  assert(m.enqueue(1, 'tank'));
  const money = m.p[1].money;
  assert(!m.enqueue(1, 'heli'));
  assert(!m.enqueue(1, 'medic'));
  assert(!m.enqueue(1, 'repairvan'));
  assert(!m.enqueue(1, 'tender'));
  assert.equal(m.p[1].money, money);
  assert(m.cancel(1, 3, 'tank'));
  assert(m.enqueue(1, 'heli'));
  assert(m.enqueue(1, 'engineer'));
}
console.log('All countries and difficulties passed prices, refunds, production speeds and combat caps.');

// A pending refinery also reserves space for the miner bundled in its price.
assert.equal(UNIT_CAP, 110);
for (const s of [0, 1]) {
  const m = fixture(1);
  for (let n = 0; n < UNIT_CAP - 1; n++) m.add('miner', s, 1450, 6400);
  assert(m.enqueue(s, 'refinery'));
  assert(!m.enqueue(s, 'rifle'));
  assert(m.cancel(s, 0, 'refinery'));
  assert(m.enqueue(s, 'rifle'));
  assert(!m.enqueue(s, 'refinery'));
  const queue = fixture(1);
  for (let n = 0; n < 12; n++) assert(queue.enqueue(s, 'engineer'));
  assert(!queue.enqueue(s, 'engineer'));
}

// Track all new actors, including those lost in combat, against each country's
// available income. Count a refinery miner once, and never credit lost troops.
function audit(diff, slots, depleted = false) {
  const m = new Match({ country: 0, enemies: [1, 2, 3].slice(0, slots - 1), diff, map: 0 }, maps[0]);
  assert(m.deploy(m.a[0]));
  if (depleted) {
    m.a = m.a.filter((a) => a.k !== 'oil');
    for (const ore of m.ores) ore.q = 0;
    m.refresh();
  }
  const accounts = m.p.map((p) => {
    assert.equal(p.money, 10000);
    return { spent: 0, oil: 0, mined: 0, miners: 0, refineries: 0, trained: 0 };
  });
  const add = m.add.bind(m);
  m.add = (k, s, x, y) => {
    const a = add(k, s, x, y),
      ledger = accounts[s];
    if (k === 'refinery') ledger.refineries++;
    ledger.spent += costs(m.p[s].c, k);
    if (isArmy(a)) ledger.trained++;
    return a;
  };
  const spawn = m.spawn.bind(m);
  m.spawn = (s, k, from) => {
    const a = spawn(s, k, from);
    if (from.k === 'refinery') {
      assert.equal(k, 'miner');
      accounts[s].miners++;
      accounts[s].spent -= costs(m.p[s].c, k);
    }
    return a;
  };
  m.notify = (event, a) => {
    if (event === 'income' && a.kind === 'ore') accounts[a.s].mined += a.amount;
  };
  const seconds = Math.ceil(Math.max(...m.ais.slice(1).map((a) => a.wave))) + 50;
  for (let tick = 0; tick < seconds / STEP && m.result < 0; tick++) {
    for (const [s, p] of m.p.entries()) accounts[s].oil += (p.owned.oil || 0) * 12 * STEP;
    m.tick();
    for (const [s, p] of m.p.entries()) {
      assert(p.money >= 0);
      if (tick % 20 !== 0 && m.result < 0 && tick + 1 < seconds / STEP) continue;
      const ledger = accounts[s],
        queued = p.queues.flat();
      const tech = researchCost.reduce((n, cost, i) => n + (p.up[i] || p.study?.i === i ? cost : 0), 0);
      const reserved = queued.reduce((n, j) => n + j.cost, 0);
      const available = 10000 + ledger.mined + ledger.oil;
      assert.equal(ledger.mined, p.earned);
      assert.equal(ledger.miners, ledger.refineries);
      assert(Math.abs(ledger.oil - p.oilIncome) < 1e-5);
      // Repairs can reduce the remaining balance but cannot increase it.
      assert(ledger.spent + tech + reserved + p.money <= available + 1e-5, 'unfunded army for side ' + s);
      if (s) {
        const active = m.a.filter((a) => a.s === s && isArmy(a)).length;
        assert(active + queued.filter(isArmy).length <= AI_CAP[diff]);
      }
    }
  }
  assert(accounts.slice(1).every((a) => a.refineries && a.trained));
  if (depleted) {
    assert(m.ores.every((o) => o.q === 0));
    assert(accounts.every((a) => a.mined === 0 && a.oil === 0));
  } else {
    assert(accounts.slice(1).every((a) => a.mined > 0));
    assert(
      m.ais.slice(1).some((ai) => ai.n > 0),
      'the AI must still launch attacks',
    );
  }
  console.log(
    'Difficulty',
    diff,
    'sides',
    slots,
    depleted ? 'depleted' : 'normal',
    'trained',
    accounts.slice(1).map((a) => a.trained),
  );
}
for (const diff of [0, 1, 2]) {
  audit(diff, 2, true);
  audit(diff, 2);
  audit(diff, 4);
}
