'use strict';
// Run the actual simulation on a reproducible flat range and a one-lane pass.
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const assert = require('node:assert/strict');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const fields = JSON.parse(read('art/land/atlas.json'));
const { Match, dist, ix, NX, STEP, D } = vm.runInThisContext('(()=>{\n' +
  ['rules.js', 'world.js', 'match.js'].map(read).join('\n') +
  '\nreturn {Match,dist,ix,NX,STEP,D}})()');
function setup() {
  const m = new Match({map:0, country:0, enemy:1, diff:1}, fields[0]);
  m.ai.next = 1000;
  m.world.mask[0].fill(1);
  m.world.road.fill(0);
  m.world.height.fill(0);
  const team = ['tank','heavy','rifle','rifle','flakcar','repairvan','volley'].map(
    (k,i) => m.add(k, 0, 3000 + (i % 4) * 80, 3300 + Math.floor(i / 4) * 110));
  m.refresh();
  return {m, team};
}
const line = [{x:2800,y:2580},{x:2850,y:2580},{x:2860,y:2580},{x:3520,y:2580}];
const advance = (m,t) => {for(let i=0;i<t/STEP;i++)m.tick()};
{
  const {m,team} = setup();
  const miner=m.add('miner',0,2800,3480), air=m.add('fighter',0,2900,3500);
  const oldPatrol = air.patrol;
  const preview=m.lineFormation([...team, miner, air],line);
  const reversed=m.lineFormation(team,[...line].reverse());
  assert.equal(preview.size,team.length);
  assert(!team.some(a=>a.order));
  for (const a of team) {
    assert(dist(preview.get(a),reversed.get(a)) < 1);
    assert(preview.get(a).slot.uy < -0.95);
  }
  const slots=team.map(a=>preview.get(a));
  assert(slots[2].x < slots[0].x && slots[3].x > slots[1].x);
  assert(slots[4].y > slots[0].y && slots[5].y > slots[4].y && slots[6].y > slots[5].y);
  assert.equal(m.deployLine(preview),7);
  assert(!miner.order && air.patrol === oldPatrol);
  for(const a of team) assert(a.order.slot.post && dist(preview.get(a),a.order) < 1);
  advance(m,2);
  const saved = JSON.parse(JSON.stringify(m.data()));
  const copy = new Match(saved.opt,fields[0],saved);
  copy.world.mask[0].fill(1);
  copy.world.height.fill(0);
  copy.refresh();
  advance(copy,21);
  for(const a of team) {
    const unit=copy.alive(a.id);
    assert(unit.hold && !unit.order && dist(unit, preview.get(a)) <= 12, a.k+' missed post');
  }
  const tank=copy.alive(team[0].id), hp=tank.hp-=140;
  const foe=copy.add('engineer',1,tank.x,tank.y-190);
  copy.command([foe], foe,'hold');
  advance(copy,2);
  assert(tank.fire>0 && tank.hp>hp && dist(tank,preview.get(team[0]))<12);
  copy.command([tank], {x:2650,y:3010}, 'move');
  assert(!tank.hold && tank.order.kind==='move');
}
{
  const {m,team} = setup();
  const circle = Array.from({length:25}, (_,i)=>({x:3000+310*Math.cos(i*Math.PI/12),y:2240+310*Math.sin(i*Math.PI/12)}));
  const ring=m.lineFormation(team,circle);
  assert.equal(ring.size,team.length);
  const p={x:3000,y:2240};
  for(const a of team.slice(0,4)) {
    const v=ring.get(a);
    assert(Math.abs(dist(p,v)-310)<8);
    assert((p.x-v.x)*v.slot.ux+(p.y-v.y)*v.slot.uy>280);
  }
  assert(dist(p,ring.get(team[5]))>390);
  assert(!m.lineFormation(team, [p,p]).size);
  m.world.mask[0].fill(0, NX*74,NX*75);
  m.refresh();
  assert(!m.lineFormation(team,line).size,'disconnected line should not take orders');
  m.world.mask[0][NX*74+78]=1;
  m.world.mask[0][NX*74+79]=1;
  m.refresh();
  const ranks=m.lineFormation(team,line);
  m.deployLine(ranks);
  for(let i=0;i<36/STEP;i++){
    m.tick();
    for(const a of team) assert(m.world.free(0,ix(a.x,a.y)),a.k+' crossed ravine');
  }
  for (const a of team) assert(a.hold && dist(a,ranks.get(a)) < 18, a.k+' failed to reform '+dist(a,ranks.get(a)));
}
{
  const {m}=setup();
  m.world.mask[1].fill(1);
  const fleet=['boat','boat','ship','tender'].map((k,i)=>m.add(k,0,3000+i*115,4700));
  m.refresh();
  const ranks=m.lineFormation(fleet,[{x:2940,y:4160},{x:3600,y:4160}]);
  assert.equal(m.deployLine(ranks),fleet.length);
  advance(m,22);
  assert(fleet.every(a=>a.hold && dist(a,ranks.get(a))<=12));
}
console.log('PASS line spacing, preview parity, loop, mixed roles, save/resume, firing and repairs, narrow pass and fleet');
{
  const {m}=setup(), a=m.add('tank',0,1020,1020);
  const end={x:2020,y:1020};
  for(let x=1020;x<=2020;x+=40)m.world.road[ix(x,900)]=1;
  m.command([a],end,'move');
  let nearest=Infinity;
  for(let i=0;i<15/STEP;i++){m.tick(); nearest=Math.min(nearest,a.y)}
  assert(nearest<930 && dist(a,end)<12, 'vehicle should take bypass road');
  const fresh=m.add('tank',0,820,2220), hurt=m.add('tank',0,820,2460);
  hurt.hp*=0.15;
  for (const b of [fresh,hurt]) m.command([b],{x:1850,y:b.y},'move');
  advance(m,2);
  assert(fresh.x-hurt.x>25);
  const wall=m.add('heavy',0,1420,1820);
  wall.hold=true;
  const mover=m.add('tank',0,1020,1820);
  m.command([mover],{x:2050,y:1820},'move');
  let gap=1000;
  for(let i=0;i<15/STEP;i++){m.tick();gap=Math.min(gap,dist(wall,mover))}
  assert(gap >= D.heavy.r+D.tank.r-3 && !mover.order,'detour around stationary armor '+gap);
}
{
  const {m}=setup(), miner=m.add('miner',0,2420,2020);
  m.add('refinery',0,1120,2020);
  miner.cargo=455; miner.returning=true;
  m.refresh();
  advance(m,0.5);
  const cloud=m.add('tank',1,1720,2020);
  cloud.cool=200;
  m.command([cloud],cloud,'hold');
  const scout=m.add('rifle',0,1670,2240);
  scout.cool=200;
  m.command([scout],scout,'hold');
  let min=Infinity;
  for(let i=0;i<30/STEP&&miner.cargo;i++){m.tick();min=Math.min(min,dist(miner,cloud))}
  assert(min>m.reach(cloud,miner),'loaded truck entered firing range '+min);
  assert.equal(m.p[0].earned,455,'cargo lost on detour');
  const hidden=m.add('tank',1,miner.x,miner.y-1580);
  assert(!m.visible(hidden));
  assert(!m.haulThreats(miner).some(e=>e.id===hidden.id),'fogged units must not affect routing');
}
console.log('PASS road preference, damage slowdown, stationary armor avoidance, reroute around observed threat and payout');
// A save taken between two threat checks must resume on the same route,
// even as allied vision changes along the drive on a real battlefield.
for (const [map, field] of fields.entries()) {
  const m = new Match({map, country:0, enemies:[1,2,3], diff:1}, field);
  assert(m.world.roadGrid && m.world.road.some(Boolean));
  const base = m.own(0,'mcv')[0];
  assert(m.deploy(base));
  const p = m.suggest(0, 'refinery');
  const depot = m.add('refinery',0,p.x,p.y);
  m.refresh();
  m.spawn(0,'miner',depot);
  const miner=m.own(0,'miner')[0];
  const enemy=m.add('tank',1,miner.x+220,miner.y-30);
  enemy.cool=120;
  m.command([enemy],enemy,'hold');
  advance(m,0.7);
  assert(m.world.hauls.get(miner)?.threats.some(t=>t.id===enemy.id));
  const snapshot = game => JSON.parse(JSON.stringify(game.data()));
  const saved=snapshot(m);
  const copy=new Match(saved.opt,field,saved);
  for (const game of [m,copy]) {
    const foe = game.alive(enemy.id);
    foe.x += 1200;
    advance(game,7);
  }
  assert.deepEqual(snapshot(copy),snapshot(m));
}
console.log('PASS all three current road grids, visible threat and full match resume');
