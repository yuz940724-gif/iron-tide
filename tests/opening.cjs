'use strict';
// Test a slow opening with real construction expenses, no free units, no
// tactical commands and no instant build timers. Same purchase list in every run.
const fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path');
const assert = require('node:assert/strict');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const atlas = process.argv.includes('--atlas');
const maps = JSON.parse(read(atlas ? 'art/land/atlas.json' : 'art/land/manifest.json'));
const { Match, STEP, CAMPAIGN, dist } = vm.runInThisContext(
  '(() => {\n' +
    ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
    '\nreturn {Match,STEP,CAMPAIGN,dist};})()',
);
function play(map, diff, country, slots) {
  const enemies = [1, 2, 3].map((i) => (country + i) % 4).slice(0, slots - 1);
  const m = new Match({ map, diff, country, enemies }, maps[map]);
  const hq = m.a[0],
    plan = CAMPAIGN[diff];
  const orders = new Map([
    [10, 'power'],
    [36, 'refinery'],
    [64, 'barracks'],
    [87, 'turret'],
    [92, 'rifle'],
    [103, 'rocket'],
    [118, 'rifle'],
    [132, 'rocket'],
  ]);
  const builds = new Map([
    [22, 'power'],
    [54, 'refinery'],
    [80, 'barracks'],
    [101, 'turret'],
  ]);
  const raids = [],
    notices = [];
  let contact = 0,
    losses = 0,
    hits = 0;
  m.notify = (type, a) => {
    if (type === 'muster') notices.push(m.time);
    if (type === 'raid') {
      const force = a.ids.map((id) => m.alive(id).k);
      if (!raids.length) {
        assert(m.time >= plan.first);
        assert(force.length > 0 && force.length <= plan.initial);
        assert(force.every((k) => ['rifle', 'rocket', 'tank', 'flakcar', 'scout'].includes(k)));
        assert(notices.length > 0 && notices[0] <= m.time - 26);
      } else {
        assert(m.time - raids.at(-1).at + 0.001 >= plan.gap * 0.8);
      }
      raids.push({ ...a, force });
    }
    if (type === 'fire') {
      const target = m.alive(m.bullets.at(-1).id);
      if ((target?.s === 0 && dist(hq, target) < 850) || (a.s === 0 && dist(hq, a) < 850)) {
        if (!contact) contact = m.time;
        if (!a.s) hits++;
      }
    }
    if (type === 'dead' && a.s === 0) losses++;
  };
  // In the fjords, a third country can destroy an inbound wave at the pass.
  // Continue to the next contact in those games, retaining every defense check.
  for (let i = 0; i < (plan.first + plan.gap + (atlas && !hits ? 260 : 26)) / STEP && m.result === -1; i++) {
    const t = i * STEP;
    if (t === 6) assert(m.deploy(hq));
    if (orders.has(t)) assert(m.enqueue(0, orders.get(t)));
    if (builds.has(t)) {
      const key = builds.get(t);
      assert(m.place(0, key, m.suggest(0, key)));
    }
    m.tick();
  }
  if (process.env.DETAIL)
    console.log(
      [
        map,
        diff,
        country,
        slots,
        'initial',
        raids[0]?.force?.join(','),
        't',
        raids[0]?.at.toFixed(0),
        'contact',
        Math.round(contact),
        'shots',
        hits,
        'loss',
        losses,
        'hp',
        Math.round(hq.hp),
        'raids',
        raids.length,
      ].join(' '),
    );
  assert(raids.length > 0, 'no attacks');
  assert(hits > 0 && contact > 0, 'defenders should get a chance to fire');
  assert(!contact || contact >= plan.first, 'enemy advanced before first wave');
  assert(hq.hp > 0, 'HQ lost before a counterattack');
  return { contact, hits, losses, hp: hq.hp, raids };
}
for (const diff of [0, 1, 2]) {
  const attempts = [];
  for (const map of maps.keys())
    for (let country = 0; country < 4; country++)
      for (const slots of [2, 3, 4]) attempts.push(play(map, diff, country, slots));
  console.log(
    'Level',
    diff,
    'games',
    attempts.length,
    'HQ survived',
    attempts.filter((a) => a.hp > 0).length,
    'engaged',
    attempts.filter((a) => a.hits > 0).length,
    'earliest contact',
    Math.round(Math.min(...attempts.map((a) => a.contact || Infinity))),
    'lowest HQ hp',
    Math.round(Math.min(...attempts.map((a) => a.hp))),
  );
}
