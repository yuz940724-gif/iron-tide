'use strict';
// node tests/hangar.cjs — exercise real queues, field loss and save migration without a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, AIRFIELD_CAP, costs, dist } = vm.runInThisContext(
  '(() => {\n' + source + '\nreturn {Match,D,STEP,AIRFIELD_CAP,costs,dist};})()',
);
assert.equal(AIRFIELD_CAP, 4);
const tab = D.jet.tab;
function setup(s = 0) {
  const m = new Match({ map: 0, country: 1, enemy: 1, diff: 1 }, terrain[0]);
  for (const side of [0, 1]) assert(m.deploy(m.own(side, 'mcv')[0]));
  m.ai.next = 3600; // Exercise the AI's production rules without autonomous spending.
  const p = m.p[s];
  p.money = 50000;
  const add = (k, x, y) => m.add(k, s, s ? 4800 - x : x, s ? 5760 - y : y);
  add('power', 600, 4550);
  add('power', 600, 3820);
  add('lab', 1060, 3800);
  const home = add('airfield', 1100, 4350);
  m.refresh();
  return { m, p, home, add };
}
function slots(m, field, used, pending) {
  const { assigned, queued, free } = m.airfieldSlots(field);
  assert.deepEqual([assigned, queued, free], [used, pending, AIRFIELD_CAP - used - pending]);
}
function reject(m, s, k, sourceId) {
  const p = m.p[s],
    before = p.money,
    length = p.queues[tab].length;
  assert.equal(m.enqueue(s, k, sourceId), false);
  assert.equal(p.money, before);
  assert.equal(p.queues[tab].length, length);
}
function fleet(m, s) {
  return m.a.filter((a) => a.s === s && a.hp > 0 && D[a.k].air);
}

// A sortie still owns its slot. The fifth order must fail both before and after takeoff.
for (const s of [0, 1]) {
  const { m, p, home, add } = setup(s);
  const wing = ['fighter', 'jet', 'heli', 'jet'];
  for (const k of wing) assert(m.enqueue(s, k, home.id));
  slots(m, home, 0, 4);
  reject(m, s, 'fighter');
  const paid = p.money;
  assert(m.cancel(s, tab, 'jet'));
  assert.equal(p.money, paid + costs(p.c, 'jet'));
  slots(m, home, 0, 3);
  assert(m.enqueue(s, 'jet'));
  assert.equal(p.money, paid);
  const seconds = wing.reduce((sum, k) => sum + D[k].time, 1);
  for (let i = 0; i < seconds / STEP; i++) m.tick();
  slots(m, home, 4, 0);
  assert.deepEqual(
    fleet(m, s).map((a) => a.k),
    wing,
  );
  assert(fleet(m, s).every((a) => a.homeId === home.id));
  const [fighter] = m.own(s, 'fighter');
  assert.equal(m.command([fighter], { x: 2400, y: 2880 }, 'patrol'), 1);
  for (let i = 0; i < 5 / STEP; i++) m.tick();
  assert(dist(fighter, home) > 800);
  slots(m, home, 4, 0);
  reject(m, s, 'heli');
  const backup = add('airfield', 1570, 4580);
  m.refresh();
  reject(m, s, 'jet', home.id);
  assert(m.enqueue(s, 'fighter'));
  assert.equal(p.queues[tab][0].sourceId, backup.id);
  slots(m, backup, 0, 1);
  fighter.hp = 0;
  m.tick();
  slots(m, home, 3, 0);
  assert(m.enqueue(s, 'heli', home.id));
  slots(m, home, 3, 1);
  assert.equal(m.spawn(s, 'jet', home), null, 'direct spawn bypassed a queued reservation');
  assert(m.enqueue(s, 'heli', backup.id));
  assert(m.cancel(s, tab, 'heli', home.id));
  slots(m, home, 3, 0);
  slots(m, backup, 0, 2);
}

// A distant rally point must never leave a newly built bomber short of its assigned pad.
{
  const { m, home } = setup();
  assert(m.setRally(home, { x: 4500, y: home.y }));
  for (let i = 0; i < AIRFIELD_CAP; i++) assert(m.enqueue(0, 'jet', home.id));
  for (let i = 0; i < (D.jet.time * AIRFIELD_CAP + 1) / STEP; i++) m.tick();
  const parked = m.own(0, 'jet');
  assert.equal(parked.length, AIRFIELD_CAP);
  for (const a of parked) {
    assert.equal(a.flight, 'ready');
    assert(a.pad && dist(a, a.pad) < 1, 'bomber stopped short of its pad');
    assert(
      parked.every((b) => a === b || dist(a, b) > D.jet.r),
      'overlapping bombers',
    );
  }
}

// Existing aircraft get first choice of spare berths. Only one paid order fits after diversion.
// Boats share the production queue with aircraft but must be unaffected by the runway loss.
{
  const { m, p, home, add } = setup();
  const backup = add('airfield', 1570, 4580);
  const dock = add('dock', 1400, 2950);
  m.refresh();
  m.spawn(0, 'fighter', backup);
  m.spawn(0, 'heli', backup);
  const diverted = m.spawn(0, 'jet', home);
  assert(m.enqueue(0, 'fighter', home.id));
  assert(m.enqueue(0, 'boat', dock.id));
  assert(m.enqueue(0, 'fighter', home.id));
  const before = p.money;
  home.hp = 0;
  m.tick();
  m.refresh();
  assert.equal(diverted.homeId, backup.id);
  slots(m, backup, 3, 1);
  assert.equal(p.money, before + costs(p.c, 'fighter'));
  assert.equal(p.queues[tab].length, 2);
  assert.equal(p.queues[tab].find((j) => j.k === 'fighter').sourceId, backup.id);
  assert.equal(p.queues[tab].find((j) => j.k === 'boat').sourceId, dock.id);
  reject(m, 0, 'jet');
  m.sell(backup);
  assert.equal(p.money, before + 2 * costs(p.c, 'fighter') + costs(p.c, 'airfield') * 0.55);
  assert.deepEqual(
    p.queues[tab].map((j) => j.k),
    ['boat'],
  );
  assert.equal(fleet(m, 0).length, 3);
  assert(fleet(m, 0).every((a) => !a.homeId));
  const [heli] = m.own(0, 'heli');
  assert.equal(m.command([heli], dock, 'march'), 0, 'an unassigned helicopter cannot continue combat');
  const rebuilt = add('airfield', 1100, 4350);
  m.refresh();
  slots(m, rebuilt, 3, 0);
  assert.equal(m.command([heli], dock, 'march'), 1);
}

// Older saves can have neither assigned homes nor reserved queues, even with too many aircraft.
{
  const { m, home, add } = setup();
  const other = add('airfield', 1570, 4580);
  m.add('airfield', 1, 3700, 1410);
  m.refresh();
  for (const k of ['jet', 'fighter', 'heli', 'jet']) m.spawn(0, k, home);
  m.spawn(0, 'heli', other);
  assert(m.enqueue(0, 'jet', other.id));
  const save = JSON.parse(JSON.stringify(m.data()));
  for (const a of save.a) delete a.homeId;
  delete save.p[0].queues[tab][0].sourceId;
  const restored = new Match(save.opt, terrain[0], structuredClone(save));
  const job = restored.p[0].queues[tab][0];
  assert(restored.own(0, 'airfield').some((field) => field.id === job.sourceId));
  assert(fleet(restored, 0).every((a) => restored.alive(a.homeId)?.s === 0));
  assert.equal(
    restored.own(0, 'airfield').reduce((n, f) => n + restored.airfieldSlots(f).free, 0),
    2,
  );
  save.a = save.a.filter((a) => a.id !== other.id);
  const before = save.p[0].money;
  const overloaded = new Match(save.opt, terrain[0], save);
  const p = overloaded.p[0];
  slots(overloaded, overloaded.alive(home.id), 4, 0);
  assert.equal(fleet(overloaded, 0).filter((a) => !a.homeId).length, 1);
  assert.equal(p.queues[tab].length, 0);
  assert.equal(p.money, before + costs(p.c, 'jet'));
  reject(overloaded, 0, 'fighter');
  const rebuilt = overloaded.add('airfield', 0, other.x, other.y);
  overloaded.refresh();
  slots(overloaded, rebuilt, 1, 0);
  assert.equal(fleet(overloaded, 0).length, 5);
  assert(fleet(overloaded, 0).every((a) => overloaded.alive(a.homeId)?.s === 0));
  assert.equal(p.money, before + costs(p.c, 'jet'));
}
// Play both sides from the normal opening budget. Send a helicopter to trigger an
// air alert. The American AI must leave room for its bomber while it builds the lab.
for (const map of terrain.keys())
  for (const diff of [1, 2]) {
    const m = new Match({ map, country: 1, enemy: 1, diff }, terrain[map]);
    assert(m.deploy(m.own(0, 'mcv')[0]));
    for (const k of ['power', 'refinery', 'airfield', 'heli']) {
      assert(m.enqueue(0, k));
      for (let i = 0; i <= D[k].time / STEP; i++) m.tick();
      if (D[k].b) assert(m.place(0, k, m.suggest(0, k)));
    }
    const [target] = m.own(1, 'hq');
    assert(m.command(m.own(0, 'heli'), target, 'attack', target));
    // Elite's opening army destroys an undefended HQ before its air wing arrives.
    // Buy ground defenses from mining income and keep the airspace open.
    const base = m.own(0, 'hq')[0];
    if (diff === 2)
      for (const k of ['barracks', 'turret', 'turret', 'power', 'turret', 'turret']) {
        assert(m.enqueue(0, k));
        while (m.p[0].queues[D[k].tab][0].left > 0 && m.result === -1) {
          if (m.p[0].owned.barracks && !m.p[0].queues[2].length && m.p[0].money > 1400) m.enqueue(0, 'rifle');
          m.tick();
        }
        const point = m.suggest(0, k, { x: base.x + 180, y: base.y - 170 });
        assert(m.place(0, k, point));
      }
    const phases = ['strike', 'return', 'resupply', 'ready'];
    let bomber;
    while (m.time < 220 && m.result === -1 && phases.length) {
      m.tick();
      const [home] = m.own(1, 'airfield');
      if (!home) continue;
      const aircraft = fleet(m, 1);
      const jobs = m.p[1].queues[tab].filter((j) => D[j.k].air);
      assert(aircraft.length + jobs.length <= AIRFIELD_CAP);
      slots(m, home, aircraft.length, jobs.length);
      if (diff === 2) {
        if (base.hp < base.max) base.repair = true;
        if (!m.p[0].queues[2].length && m.p[0].money > 450) m.enqueue(0, 'rifle');
      }
      bomber ??= m.own(1, 'jet')[0];
      if (bomber?.flight !== phases[0]) continue;
      if (bomber.flight === 'strike') {
        assert(m.own(1, 'fighter').length && m.own(1, 'heli').length);
        slots(m, home, 4, 0);
      }
      assert.equal(bomber.homeId, home.id);
      assert.equal(bomber.ammo, ['return', 'resupply'].includes(bomber.flight) ? 0 : 1);
      phases.shift();
    }
    assert.deepEqual(phases, [], 'AI failed to complete a mixed-fleet sortie on map ' + map);
  }
console.log('Passed mixed fleet, reservations, field loss, refunds, legacy saves and real AI sorties');
