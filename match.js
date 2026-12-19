'use strict';
function player(c) {
  return {
    c,
    eliminated: false,
    raids: 0,
    money: 10000,
    out: 0,
    use: 0,
    owned: {},
    queues: Array.from({ length: 5 }, () => []),
    study: null,
    up: {},
    scan: 0,
    nuke: 100,
    kills: 0,
    earned: 0,
    oilIncome: 0,
    loss: 0,
  };
}
const researches = ['武器改良', '复合装甲', '国家科技'];
const researchCost = [1200, 1100, 1500];
const researchText = ['武装部队的伤害提高 20%', '所有作战单位受到的伤害降低 15%'];
class Match {
  constructor(opt, map, save) {
    const enemies = opt.enemies || [opt.enemy];
    map = expandTerrain(map);
    this.world = new World(map);
    const field = fieldData(map, opt.map, enemies.length + 1);
    this.trees = field.decoration;
    this.notify = () => {};
    if (save) {
      // Duels saved before free-for-all used side 2 for neutral wells and a single AI timer.
      const { ai, ...state } = save;
      Object.assign(this, state);
      if (ai) {
        this.ais = [null, ai];
        for (const a of this.a) if (a.k === 'oil' && a.s === 2) a.s = NEUTRAL;
        for (const p of this.p) p.eliminated = false;
      }
      if (this.mapWidth !== W) this.expandSave(this.mapWidth || 4800, opt.diff);
    } else {
      this.p = [opt.country, ...enemies].map(player);
      this.time = 0;
      this.a = [];
      this.ores = field.ores;
      this.tickID = 0;
      this.id = 0;
      this.bullets = [];
      this.scans = [];
      this.result = -1;
      this.ais = [
        null,
        ...enemies.map((_, i) => ({
          next: 0,
          wave: CAMPAIGN[opt.diff].first + i * 12,
          turn: 0,
          n: 0,
          wait: 0,
        })),
      ];
      this.lastHit = -20;
      for (let s = 0; s < this.p.length; s++) this.add('mcv', s, SX[s], SY[s]);
      for (const b of field.oils) this.add('oil', NEUTRAL, b.x, b.y);
    }
    for (const p of this.p) p.oilIncome ??= 0;
    this.mapWidth = W;
    this.opt = { ...opt, enemies, enemy: enemies[0] };
    if (save) this.reconcileAirfields();
    this.recount();
    this.world.refresh(this.a);
  }
  expandSave(oldWidth, diff) {
    const scale = W / oldWidth;
    const resize = (v) => {
      if (!Number.isFinite(v?.x) || !Number.isFinite(v?.y)) return;
      v.x *= scale;
      v.y *= scale;
    };
    // Runways, unlike the terrain, are still the same physical size.
    for (const a of this.a) {
      if (!a.pad) continue;
      const home = this.alive(a.homeId);
      if (home?.k === 'airfield') {
        a.pad.x += (scale - 1) * home.x;
        a.pad.y += (scale - 1) * home.y;
      } else delete a.pad;
    }
    for (const a of this.a) {
      for (const point of [a, a.order, a.guard, a.rally, a.patrol, a.egress]) resize(point);
      if (isParked(a) && a.pad) Object.assign(a, a.pad);
      // Grid cell IDs are tied to the old map width. Replan on the next step.
      a.route = [];
      delete a.goal;
    }
    for (const o of this.ores) resize(o);
    for (const scan of this.scans) resize(scan);
    for (const b of this.bullets) {
      resize(b);
      b.sx *= scale;
      b.sy *= scale;
    }
    for (const [i, ai] of (this.ais || []).entries()) {
      if (ai && !ai.n) ai.wave = Math.max(ai.wave, CAMPAIGN[diff].first + (i - 1) * 12);
    }
  }
  get ai() {
    return this.ais[1];
  }
  data() {
    const { world, trees, notify, ...data } = this;
    return data;
  }
  add(k, s, x, y) {
    const hp = maxHp(this.p[s]?.c, k);
    const a = {
      id: ++this.id,
      k,
      s,
      x,
      y,
      hp,
      max: hp,
      cool: 0,
      dir: Math.atan2(H / 2 - y, W / 2 - x),
      order: null,
      route: [],
      birth: this.time,
      kills: 0,
      hit: -10,
      fire: -10,
    };
    if (k === 'fighter')
      Object.assign(a, { ammo: FIGHTER_AMMO, flight: 'patrol', patrol: { x, y }, refill: 0 });
    if (k === 'jet') Object.assign(a, { ammo: 1, flight: 'ready', refill: 0 });
    this.a.push(a);
    return a;
  }
  alive(id) {
    return this.a.find((a) => a.id === id && a.hp > 0);
  }
  own(s, k) {
    return this.a.filter((a) => a.s === s && a.k === k && a.hp > 0);
  }
  recount() {
    for (const p of this.p) {
      p.use = p.out = 0;
      p.owned = {};
    }
    for (let a of this.a) {
      if (a.hp <= 0 || a.s === NEUTRAL) continue;
      const p = this.p[a.s],
        d = D[a.k];
      p.owned[a.k] = (p.owned[a.k] || 0) + 1;
      if (d.power > 0) p.out += d.power;
      else if (d.power < 0) p.use -= d.power;
    }
  }
  msg(s, text, tone = 'click', at = null) {
    if (!s) this.notify('msg', { text, tone, at });
  }
  visible(a, s = 0) {
    if (a.s === s || a.k === 'oil' || a.k === 'hq' || a.k === 'mcv') return true;
    if (this.scans.some((b) => b.s === s && dist(a, b) < 790)) return true;
    for (const u of this.a) {
      if (u.hp <= 0 || u.s !== s) continue;
      const d = D[u.k];
      let range = this.sight(u);
      if (isFlying(a) && d.aa && (!d.b || statPower(this.p[s]))) {
        range = Math.max(range, weaponRange(this.p[s], u.k, true));
      }
      if (between(u, a) <= (range + D[a.k].r) ** 2) return true;
    }
    return false;
  }
  sight(u) {
    if (isParked(u)) return 90;
    return u.k === 'radar' && !statPower(this.p[u.s]) ? 270 : D[u.k].sight;
  }
  moveAway(a) {
    if (D[a.k].b || D[a.k].air) return;
    let t = plane(a.k),
      w = this.world;
    if (!w.free(t, ix(a.x, a.y))) {
      let q = center(w.nearest(t, a));
      a.x = q.x;
      a.y = q.y;
    }
    a.route = [];
    delete a.goal;
  }
  refresh() {
    this.reconcileAirfields();
    this.recount();
    this.world.refresh(this.a);
    for (let a of this.a) this.moveAway(a);
  }
  deploy(a) {
    if (!a || !this.a.includes(a) || a.k !== 'mcv' || a.hp <= 0) return false;
    const err = this.checkSite(a.s, 'hq', a, true);
    if (err) {
      this.msg(a.s, err, 'error');
      return false;
    }
    a.k = 'hq';
    a.hp = Math.max(1, (D.hq.hp * a.hp) / a.max);
    a.max = D.hq.hp;
    a.order = null;
    a.birth = this.time;
    a.route = [];
    this.refresh();
    this.notify('build', a);
    this.msg(a.s, '指挥中心已展开，先建涡轮电站', 'build');
    return true;
  }
  checkSite(s, k, v, deploy = false) {
    let d = D[k],
      r = d.size * 0.92;
    if (v.x < r || v.x > W - r || v.y < r + 20 || v.y > H - r) return '超出可用地图';
    const coast = landInfo(this.world.map, v.x, v.y);
    if (d.water) {
      if (!coast.wet || coast.bridge || this.world.map.bridges.some((b) => Math.abs(b.x - v.x) < b.w * 0.5 + r))
        return '船坞需要远离桥梁的水面';
      const m = this.world.map,
        X = Math.round(v.x),
        depth = Math.min(v.y - m.top[X] * 2, m.bottom[X] * 2 - v.y);
      if (depth < 75 || depth > 240) return '请放在靠岸的水面';
      if (southBank(s) ? v.y < m.top[X] + m.bottom[X] : v.y > m.top[X] + m.bottom[X]) return '请选择己方海岸';
    } else {
      for (let [x, y] of [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, -r],
        [0, r],
      ])
        if (landInfo(this.world.map, v.x + x, v.y + y).wet) return '请选一块陆地';
    }
    if (this.ores.some((o) => o.q > 0 && inDiamond(o.x, o.y, v, d.size + 39))) return '不能覆盖矿脉';
    let near = deploy;
    for (let b of this.a) {
      let z = D[b.k];
      if (!z.b || b.hp <= 0) continue;
      if (inDiamond(b.x, b.y, v, d.size + z.size + 40)) return '和已有建筑太近';
      if (b.s === s && b.k !== 'oil' && dist(b, v) < (d.water ? DOCK_REACH : b.k === 'hq' ? 620 : 455))
        near = true;
    }
    return near ? '' : '请靠近己方基地建造';
  }
  suggest(s, k, focus) {
    let anchor = this.own(s, 'hq')[0] || { x: SX[s], y: SY[s] },
      m = this.world.map;
    let offsets = {
      power: [-200, -185],
      barracks: [75, -276],
      refinery: [-216, 175],
      factory: [245, 168],
      turret: [310, -182],
      flak: [-228, -383],
      sam: [20, -485],
      lab: [80, 360],
      radar: [-410, -136],
      airfield: [465, -90],
      missile: [-101, 426],
    };
    let delta = offsets[k] || [185, 144];
    let x = anchor.x + delta[0] * eastward(s),
      y = anchor.y + delta[1] * (southBank(s) ? 1 : -1);
    if (focus && dist(anchor, focus) > 630 && k !== 'dock') {
      x = focus.x;
      y = focus.y;
    }
    if (k === 'dock') {
      for (let i = 0; i < 125; i++) {
        let X = clamp(Math.round(anchor.x + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 40), 180, W - 180);
        let pos = { x: X, y: southBank(s) ? m.bottom[X] * 2 - 164 : m.top[X] * 2 + 164 };
        if (!this.checkSite(s, k, pos)) return pos;
      }
      return null;
    }
    for (let i = 0; i < 1250; i++) {
      let rad = Math.sqrt(i) * 31,
        ang = i * 2.4;
      let v = { x: Math.round(x + Math.cos(ang) * rad), y: Math.round(y + Math.sin(ang) * rad) };
      if (!this.checkSite(s, k, v)) return v;
    }
    if (focus) return this.suggest(s, k);
    return null;
  }
  prerequisite(s, k) {
    const p = this.p[s],
      d = D[k];
    if (d.exclusive !== undefined && d.exclusive !== p.c) return '其他国家专属';
    if (!p.owned.hq && d.b) return '请先展开基地车';
    if (k === 'missile' && p.owned.missile) return '限建一座';
    let req = needs(p.c, k).find((n) => !p.owned[n]);
    return req ? '需要' + D[req].name : '';
  }
  forceCounts(s) {
    let units = 0,
      army = 0,
      training = 0,
      reserved = 0;
    for (const a of this.a) {
      if (a.s !== s || a.hp <= 0 || D[a.k].b) continue;
      units++;
      if (isArmy(a)) army++;
    }
    for (const queue of this.p[s].queues) {
      for (const job of queue) {
        if (!D[job.k].b || job.k === 'refinery') reserved++;
        if (isArmy(job)) training++;
      }
    }
    return { units, army, training, reserved };
  }
  airfieldSlots(field) {
    const assigned = this.a.filter(
      (a) => a.hp > 0 && a.s === field.s && a.homeId === field.id && D[a.k].air
    ).length;
    const queued = this.p[field.s].queues[D.jet.tab].filter(
      (j) => j.sourceId === field.id && D[j.k].air
    ).length;
    return { assigned, queued, free: Math.max(0, AIRFIELD_CAP - assigned - queued) };
  }
  airfieldFor(s, sourceId) {
    return this.own(s, 'airfield').find((f) => (!sourceId || f.id === sourceId) && this.airfieldSlots(f).free);
  }
  // Rebuild reservations on load, field changes and aircraft losses. Keep active
  // aircraft first, then paid jobs. Ships share this queue but never need a berth.
  reconcileAirfields() {
    this.p.forEach((p, s) => {
      const fields = this.own(s, 'airfield');
      const free = new Map(fields.map((f) => [f.id, AIRFIELD_CAP]));
      const reserve = (id) => {
        if (!free.get(id)) return false;
        free.set(id, free.get(id) - 1);
        return true;
      };
      const fleet = this.a.filter((a) => a.hp > 0 && a.s === s && D[a.k].air);
      for (const a of fleet) {
        if (a.k === 'jet' && !a.flight) {
          // Pre-sortie saves have no magazine and may contain a looping attack.
          Object.assign(a, { flight: 'return', ammo: 0, refill: 0, order: null, victim: 0, hold: false });
        }
      }
      const displaced = fleet.filter((a) => !reserve(a.homeId));
      for (const a of displaced) {
        const next = fields.filter((f) => free.get(f.id)).sort((u, v) => between(a, u) - between(a, v))[0];
        a.homeId = next?.id || 0;
        if (next) reserve(next.id);
        if (a.k === 'heli') {
          if (next) delete a.flight;
          else {
            a.order = a.guard = null;
            a.victim = 0;
            a.hold = false;
            a.flight = 'stranded';
          }
        } else if (isFixedWing(a)) {
          this.takeoff(a);
          if (isParked(a)) {
            a.refill = 0;
            a.flight = 'return';
          }
        }
      }
      const queue = p.queues[D.jet.tab];
      const jobs = queue.filter((j) => D[j.k].air && !reserve(j.sourceId));
      let refund = 0;
      for (const job of jobs) {
        const next = fields.find((f) => reserve(f.id));
        if (next) job.sourceId = next.id;
        else {
          queue.splice(queue.indexOf(job), 1);
          refund += job.cost;
        }
      }
      if (refund) {
        p.money += refund;
        this.msg(s, '机位不足 · 取消生产，返还 ' + fmt(refund), 'cancel');
      }
    });
  }
  enqueue(s, k, sourceId) {
    let d = D[k],
      p = this.p[s],
      cost = costs(p.c, k),
      q = p.queues[d.tab];
    let err = this.prerequisite(s, k);
    if (!err && d.air) {
      const field = this.airfieldFor(s, sourceId);
      if (field) sourceId = field.id;
      else err = sourceId && this.airfieldFor(s) ? '本场机位已满 · 请点另一座机场' : '机位已满 · 请增建机场';
    }
    if (!err && p.money < cost) err = '资金不足，还需 ' + fmt(cost - p.money);
    if (!err && q.length >= (d.b ? 1 : 12)) err = d.b ? '该栏正在建造' + D[q[0].k].name : '生产队列已满';
    if (!err && (!d.b || k === 'refinery')) {
      const counts = this.forceCounts(s);
      if (counts.units + counts.reserved >= UNIT_CAP) err = '部队已达上限';
      if (s !== 0 && !d.b && d.damage && counts.army + counts.training >= AI_CAP[this.opt.diff])
        err = '战斗部队已满';
    }
    if (err) {
      this.msg(s, err, 'error');
      return false;
    }
    p.money -= cost;
    const job = { k, cost, left: d.time };
    if (!d.b && sourceId) job.sourceId = sourceId;
    q.push(job);
    if (s === 0) this.notify('order', { k });
    return true;
  }
  cancel(s, tab, k, sourceId) {
    const p = this.p[s],
      q = p.queues[tab];
    for (let i = q.length - 1; i >= 0; i--)
      if (q[i].k === k && (!sourceId || q[i].sourceId === sourceId)) {
        const a = q.splice(i, 1)[0];
        p.money += a.cost;
        this.msg(s, D[k].name + '已取消，返还 ' + fmt(a.cost), 'cancel');
        return true;
      }
    return false;
  }
  place(s, k, v) {
    let d = D[k],
      p = this.p[s],
      q = p.queues[d.tab];
    if (!q[0] || q[0].k !== k || q[0].left > 0) return false;
    const err = this.checkSite(s, k, v);
    if (err) {
      this.msg(s, err, 'error');
      return false;
    }
    q.shift();
    let a = this.add(k, s, v.x, v.y);
    this.refresh();
    this.notify('build', a);
    if (k === 'refinery') this.spawn(s, 'miner', a);
    if (k === 'missile') p.nuke = 100;
    this.msg(s, d.name + '已就位' + (!statPower(p) ? ' · 电力不足' : ''), 'build');
    return true;
  }
  setRally(from, point) {
    if (
      !from ||
      from.s !== 0 ||
      from.hp <= 0 ||
      !this.a.includes(from) ||
      !['barracks', 'factory', 'dock', 'airfield'].includes(from.k)
    )
      return false;
    if (point === null) {
      delete from.rally;
      return true;
    }
    if (!point || !(point.x >= 0 && point.x < W && point.y >= 0 && point.y < H)) {
      this.msg(0, '请选择地图内的集结点', 'error');
      return false;
    }
    const t = from.k === 'dock' ? 1 : from.k === 'airfield' ? 2 : 0;
    const { wet, bridge } = landInfo(this.world.map, point.x, point.y);
    if ((t === 1 && !wet) || (t === 0 && wet && !bridge)) {
      this.msg(0, t === 1 ? '舰船只能在水面集结' : '陆军请在陆地或桥面集结', 'error');
      return false;
    }
    // A tap near the shoreline can fall on the other side of a pathfinding cell.
    // Move markers on roofs or impassable cells to the nearest clear ground.
    const flag = { x: clamp(point.x, 25, W - 25), y: clamp(point.y, 25, H - 25) };
    const i = ix(flag.x, flag.y);
    from.rally = this.world.free(t, i) ? flag : center(this.world.nearest(t, flag));
    return true;
  }
  // Only reserve positions for units still at, or on their way to, this flag.
  // A new wave reuses the original spaces when earlier reinforcements depart.
  rallySlot(a, point, atDoor = false) {
    // Ground Y is foreshortened in the camera. Give units more depth than
    // lateral spacing and leave extra space at home for touch selection.
    const t = plane(a.k),
      gap = Math.max(atDoor ? 58 : 36, D[a.k].r * 2.5);
    const taken = this.a.filter((u) => u !== a && u.s === a.s && u.hp > 0 && !D[u.k].b && plane(u.k) === t);
    for (let i = 0; i < 128; i++) {
      const r = Math.sqrt(i) * gap * 0.75;
      const v = { x: point.x + Math.cos(i * 2.4) * r, y: point.y + Math.sin(i * 2.4) * r * 1.5 };
      if (v.x < 25 || v.x > W - 25 || v.y < 25 || v.y > H - 25 || !this.world.free(t, ix(v.x, v.y))) continue;
      if (
        !taken.some((u) => {
          const dest = u.order || u;
          return (
            (dest.x - v.x) ** 2 + ((dest.y - v.y) / 1.5) ** 2 < Math.max(gap, D[u.k].r + D[a.k].r + 8) ** 2
          );
        })
      )
        return v;
    }
    return point;
  }
  spawn(s, k, from) {
    if (D[k].air && (!from || !this.airfieldFor(s, from.id))) return null;
    let t = plane(k),
      sign = eastward(s),
      vertical = southBank(s) ? 1 : -1,
      r = D[from.k].size;
    let dest = { x: from.x + sign * r * 0.58, y: from.y + vertical * r * 0.68 };
    if (t === 1) dest = { x: from.x + sign * r * 1.24, y: from.y - vertical * 46 };
    const flag = k !== 'miner' && k !== 'jet' && from.rally;
    if (flag) {
      // Exit the production building on the side facing the assigned destination.
      const dx = flag.x - from.x,
        dy = flag.y - from.y;
      const f = (r + 50) / Math.max(1, Math.abs(dx) + Math.abs(dy));
      const facing = { x: from.x + dx * f, y: from.y + dy * f };
      if (this.world.free(t, ix(facing.x, facing.y))) dest = facing;
    }
    const pos = center(this.world.nearest(t, dest));
    let a = this.add(k, s, pos.x, pos.y);
    if (D[k].air) a.homeId = from.id;
    if (k === 'jet') {
      this.landFighter(a, from, Infinity);
      this.msg(s, '轰炸机就绪 · 选中后点敌军或「轰炸」指定落点', null, a);
      return a;
    }
    if (k === 'fighter') {
      a.liftOff = this.time;
      this.command([a], flag || from, 'patrol');
      this.msg(s, '战斗机已起飞 · 点「巡逻」可指定空域', null, a);
      return a;
    }
    if (k !== 'miner') {
      const rally = this.rallySlot(a, flag || { x: a.x + sign * 116, y: a.y + vertical * 82 }, !flag);
      this.command([a], rally, isArmy(a) ? 'march' : 'move');
    }
    return a;
  }
  study(s, i) {
    let p = this.p[s],
      cost = researchCost[i];
    if (!p.owned.lab || p.study || p.up[i] || p.money < cost) {
      this.msg(s, '需要研究院、足够资金和空闲研究队列', 'error');
      return false;
    }
    p.money -= cost;
    p.study = { i, left: 18 };
    this.msg(s, '开始研究 · ' + (i === 2 ? nations[p.c].research : researches[i]), 'build');
    return true;
  }
  production(s, dt) {
    let p = this.p[s],
      ok = statPower(p),
      step = dt * (ok ? 1 : 0.36);
    if (s !== 0 && this.opt.diff === 0) step *= 0.78;
    if (p.owned.radar && ok) p.scan = Math.max(0, p.scan - dt);
    if (p.owned.missile && ok) p.nuke = Math.max(0, p.nuke - dt);
    const oil = dt * (p.owned.oil || 0) * 12;
    p.money += oil;
    p.oilIncome += oil;
    if (p.study && p.owned.lab && (p.study.left -= step) <= 0) {
      p.up[p.study.i] = true;
      p.study = null;
      this.msg(s, '技术研究完成', 'ready');
    }
    for (let q of p.queues) {
      let j = q[0];
      if (!j) continue;
      let d = D[j.k],
        source = d.b ? 'hq' : d.from;
      if (!p.owned[source]) {
        if (!d.b) {
          p.money += j.cost;
          q.shift();
          this.msg(s, d.name + '生产中止，资金已返还', 'cancel');
        }
        continue;
      }
      if (j.left > 0) {
        j.left = Math.max(0, j.left - step * (1 + 0.25 * Math.min(2, p.owned[source] - 1)));
        if (!j.left && d.b) this.msg(s, d.name + '建造完成，点击放置', 'ready');
      }
      if (j.left <= 0 && !d.b) {
        q.shift();
        const sources = this.own(s, d.from);
        const from = sources.find((a) => a.id === j.sourceId) || sources[0];
        const a = this.spawn(s, j.k, from);
        if (a) this.notify('train', a);
        else {
          p.money += j.cost;
          this.msg(s, '机位不足 · 生产费用已返还', 'cancel');
        }
      }
    }
  }
  action(s, ability, v) {
    const p = this.p[s];
    if (!statPower(p) || p[ability] > 0) return false;
    if (ability === 'scan' && p.owned.radar) {
      p.scan = 42;
      this.scans.push({ x: v.x, y: v.y, s, until: this.time + 17 });
      this.notify('scan', v);
      return true;
    }
    if (ability === 'nuke' && p.owned.missile) {
      p.nuke = 100;
      let a = this.own(s, 'missile')[0];
      this.bullets.push({
        sx: a.x,
        sy: a.y,
        x: v.x,
        y: v.y,
        z: 0,
        t: 0,
        duration: 5.5,
        damage: 1400,
        radius: 348,
        k: 'missile',
        s,
        source: a.id,
      });
      if (!s || this.a.some((u) => u.s === 0 && dist(u, v) < 550))
        this.notify('warning', { x: v.x, y: v.y, s });
      return true;
    }
    return false;
  }
  sell(a) {
    if (!a || !this.a.includes(a) || a.hp <= 0 || a.s !== 0 || !D[a.k].b || !D[a.k].price) return;
    let n = (costs(this.p[0].c, a.k) * 0.55 * a.hp) / a.max;
    this.p[0].money += n;
    this.a.splice(this.a.indexOf(a), 1);
    this.refresh();
    this.msg(0, '回收建筑 · +' + fmt(n), 'money');
  }

  // Arrange each movement domain independently. Short-range combatants form
  // the first ranks, and sorting each rank by lateral position limits crossing.
  formation(list, p) {
    const orders = new Map();
    for (const t of [0, 1, 2]) {
      const group = list.filter((a) => plane(a.k) === t);
      if (group.length < 2) continue;
      let dx = 0,
        dy = 0,
        gap = 44;
      for (const a of group) {
        dx += p.x - a.x;
        dy += p.y - a.y;
        gap = Math.max(gap, D[a.k].r * 2.6);
      }
      const angle = Math.atan2(dy, dx),
        cx = Math.cos(angle),
        cy = Math.sin(angle);
      const cols = Math.ceil(Math.sqrt(group.length * 1.3));
      const rows = Math.ceil(group.length / cols);
      const rank = (a) =>
        !isArmy(a) ? 3 : D[a.k].range >= 390 ? 2 : ['flakcar', 'rocket'].includes(a.k) ? 1 : 0;
      const lateral = (a) => a.y * cx - a.x * cy;
      group.sort((a, b) => rank(a) - rank(b) || lateral(a) - lateral(b));
      for (let row = 0; row < rows; row++) {
        const line = group.slice(row * cols, (row + 1) * cols).sort((a, b) => lateral(a) - lateral(b));
        for (const [i, unit] of line.entries()) {
          const side = (i - (line.length - 1) / 2) * gap;
          const depth = ((rows - 1) / 2 - row) * gap;
          const point = {
            x: clamp(p.x + cx * depth - cy * side, 25, W - 25),
            y: clamp(p.y + (cy * depth + cx * side) * 1.25, 25, H - 25),
          };
          orders.set(unit, point);
        }
      }
    }
    return orders;
  }
  command(units, p, mode = 'move', target = null) {
    const list = units.filter((a) => !D[a.k].b && a.hp > 0);
    const moving = mode === 'move' || mode === 'march';
    const regular = list.filter((a) => !isFixedWing(a));
    const slots = moving && regular.length > 1 ? this.formation(regular, p) : null;
    let count = 0;
    for (const a of list) {
      if (isFixedWing(a)) {
        // A group advance must not pull assigned air cover off station.
        if (regular.length && (mode === 'march' || mode === 'hold')) continue;
        if (this.flightOrder(a, p, mode, target)) count++;
        continue;
      }
      if (mode === 'patrol' || mode === 'return' || mode === 'bomb' || a.flight === 'stranded') continue;
      // Never charge harmlessly at an airborne target or drag a miner into a firefight.
      if (mode === 'attack' && (!target || !this.canFire(a, target))) continue;
      if (mode === 'capture' && a.k !== 'engineer') continue;
      if (mode === 'mine' && a.k !== 'miner') continue;
      if (mode === 'hold' && !isArmy(a)) continue;
      count++;
      delete a.defending;
      a.hold = mode === 'hold';
      a.guard = null;
      a.regroupUntil = 0;
      a.order = null;
      a.victim = 0;
      a.route = [];
      delete a.goal;
      a.capture = 0;
      if (mode === 'mine' || (mode === 'stop' && a.k === 'miner')) {
        a.ore = mode === 'mine' ? target.id : null;
        a.returning = mode === 'mine' ? a.cargo >= 480 : !!a.cargo;
      } else if (mode !== 'stop' && mode !== 'hold') {
        const dest = slots?.get(a) || p;
        a.order = {
          kind: mode,
          x: clamp(dest.x, 25, W - 25),
          y: clamp(dest.y, 25, H - 25),
          id: target?.id,
        };
      }
    }
    return count;
  }
  // The patrol zone is a standing assignment. Attack targets and the trip
  // home are temporary, so saving halfway through either preserves the zone.
  flightOrder(a, p, mode, target) {
    if (mode === 'return' || mode === 'stop') {
      a.patrol = null;
      a.order = null;
      a.victim = 0;
      if (!isParked(a)) a.flight = 'return';
      return true;
    }
    if (a.k === 'jet') {
      if (mode !== 'bomb' && mode !== 'attack') return false;
      if (mode === 'attack' && !target) return false;
      if (target && !this.canFire(a, target)) return false;
      const aim = target || p;
      if (!Number.isFinite(aim?.x) || !Number.isFinite(aim?.y)) return false;
      if (!this.homeAirfield(a) || !canBomb(a)) return false;
      this.takeoff(a);
      a.order = { kind: 'bomb', x: clamp(aim.x, 12, W - 12), y: clamp(aim.y, 16, H - 16) };
      if (target) a.order.id = target.id;
      a.flight = 'strike';
      return true;
    }
    if (mode === 'attack') {
      if (!target || !this.canFire(a, target) || !a.ammo || a.flight === 'resupply') return false;
      this.takeoff(a);
      a.order = { kind: 'attack', id: target.id, x: target.x, y: target.y };
      a.victim = target.id;
      a.flight = 'intercept';
      return true;
    }
    if (!['patrol', 'march', 'move', 'hold'].includes(mode)) return false;
    const point = mode === 'hold' ? a : p;
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
    a.patrol = { x: clamp(point.x, 25, W - 25), y: clamp(point.y, 25, H - 25) };
    a.order = null;
    a.victim = 0;
    // A new zone during resupply takes effect at takeoff, never refilling in midair.
    if (a.flight === 'resupply' || !a.ammo || (a.flight === 'return' && a.ammo < FIGHTER_AMMO)) return true;
    this.takeoff(a);
    a.flight = mode === 'move' ? 'ferry' : 'patrol';
    return true;
  }
  takeoff(a) {
    if (isParked(a)) a.liftOff = this.time;
    delete a.pad;
    delete a.landing;
  }
  homeAirfield(a) {
    const home = this.alive(a.homeId);
    if (home && home.s === a.s && home.k === 'airfield') return home;
    if (a.homeId || a.homeId === undefined) this.reconcileAirfields();
    return this.alive(a.homeId);
  }
  // Move continuously in the air without ground pathfinding or bridge waypoints.
  flyTo(a, dest, dt, speed = D[a.k].speed) {
    const distance = dist(a, dest);
    if (distance < 1) return true;
    const amount = Math.min(speed * dt, distance);
    a.dir = Math.atan2(dest.y - a.y, dest.x - a.x);
    a.x = clamp(a.x + ((dest.x - a.x) * amount) / distance, 12, W - 12);
    a.y = clamp(a.y + ((dest.y - a.y) * amount) / distance, 16, H - 16);
    a.moving = true;
    return amount === distance;
  }
  orbit(a, center, dt) {
    const radius = 222 + (a.id % 3) * 26;
    const x = clamp(center.x, radius + 16, W - radius - 16);
    const y = clamp(center.y, radius + 16, H - radius - 16);
    const distance = Math.hypot(a.x - x, a.y - y);
    const angle = distance < 10 ? a.id * 2.4 : Math.atan2(a.y - y, a.x - x);
    const lead = angle + (a.id % 2 ? 1 : -1) * 0.34;
    const point = { x: x + radius * Math.cos(lead), y: y + radius * Math.sin(lead) };
    this.flyTo(a, point, dt, distance > radius + 110 ? D[a.k].speed : 214);
  }
  landFighter(a, home, dt) {
    // Multiple aircraft park on separate apron positions, leaving the
    // center of the airfield available for production taps on a phone.
    if (!a.pad) {
      const busy = this.a.filter((u) => u !== a && u.hp > 0 && isFixedWing(u) && u.pad);
      // Reserve a slot, including aircraft on final approach. A loss in the
      // squadron should never shift a parked wingman into the next slot.
      for (let i = 0; i < UNIT_CAP * 6; i++) {
        const pad =
          i < AIRFIELD_CAP
            ? { x: home.x + (i - (AIRFIELD_CAP - 1) / 2) * 76, y: home.y + 98 }
            : {
                x: home.x + Math.cos(i * 2.4) * Math.sqrt(i) * 82,
                y: home.y + Math.sin(i * 2.4) * Math.sqrt(i) * 96,
              };
        if (pad.x < 32 || pad.y < 36 || pad.x > W - 32 || pad.y > H - 36) continue;
        if (!busy.some((u) => between(u.pad, pad) < 68 ** 2)) {
          a.pad = pad;
          break;
        }
      }
      if (!a.pad) return;
    }
    a.landing = clamp(dist(a, a.pad) / 220, 0, 1);
    if (!this.flyTo(a, a.pad, dt)) return;
    a.dir = -Math.PI / 4;
    a.moving = false;
    a.refill = a.ammo < payload(a) ? (a.k === 'jet' ? BOMBER_REFILL : FIGHTER_REFILL) : 0;
    a.flight = a.refill ? 'resupply' : 'ready';
    if (!a.refill && a.patrol) {
      this.takeoff(a);
      a.flight = 'patrol';
    }
  }
  coveredByShots(e) {
    let incoming = 0;
    for (const shot of this.bullets) if (shot.id === e.id) incoming += shot.damage;
    return incoming * (this.p[e.s].up[1] ? 0.85 : 1) >= e.hp;
  }
  airContact(a) {
    const zone = a.patrol;
    if (!zone || between(a, zone) > (PATROL_RADIUS + 150) ** 2) return null;
    let best = null,
      high = -Infinity;
    for (const e of this.a) {
      if (e.s === a.s || e.hp <= 0 || !isFlying(e) || between(e, zone) > PATROL_RADIUS ** 2) continue;
      const distance = dist(a, e);
      if (distance > this.sight(a) + D[e.k].r && !this.visible(e, a.s)) continue;
      if (this.coveredByShots(e)) continue;
      // Finish a current intercept, favor incoming bombers, and spread
      // wingmen over additional planes while one is already assigned.
      const assigned = this.a.some((u) => u.s === a.s && u !== a && u.k === 'fighter' && u.victim === e.id);
      const score =
        (e.k === 'jet' ? 330 : e.k === 'fighter' ? 180 : 0) +
        (a.victim === e.id ? 500 : 0) -
        distance -
        (assigned ? 650 : 0);
      if (score > high) {
        best = e;
        high = score;
      }
    }
    return best;
  }
  strike(a, dt) {
    const aim = a.order;
    const target = aim?.id && this.alive(aim.id);
    if (aim?.kind !== 'bomb' || (aim.id && (!target || !this.canFire(a, target)))) {
      a.order = null;
      a.flight = 'return';
      this.msg(a.s, '目标已失效 · 轰炸机带弹返航', null, a);
      return;
    }
    // Track visible units only. If contact is lost, approach the last sighting.
    const tracked = target && this.visible(target, a.s);
    if (tracked) {
      aim.x = target.x;
      aim.y = target.y;
    }
    this.flyTo(a, aim, dt);
    if (dist(a, aim) > D.jet.range) return;
    this.fire(a, tracked ? target : aim);
  }
  flyAircraft(a, dt) {
    a.cool -= dt;
    const home = this.homeAirfield(a);
    if (a.flight === 'ready') return;
    if (a.flight === 'resupply') {
      if (!statPower(this.p[a.s])) return;
      a.refill = Math.max(0, a.refill - dt);
      if (a.refill < 1e-6) {
        a.refill = 0;
        a.ammo = payload(a);
        if (a.patrol) this.takeoff(a);
        a.flight = a.patrol ? 'patrol' : 'ready';
      }
      return;
    }
    if (a.egress) {
      if (this.flyTo(a, a.egress, dt)) delete a.egress;
      return;
    }
    if (!a.ammo || a.flight === 'return' || a.flight === 'stranded' || !home) {
      a.victim = 0;
      a.order = null;
      if (!home) {
        if (a.flight !== 'stranded') this.msg(a.s, '暂无空闲机位 · 增建机场后自动返航', 'alert');
        a.flight = 'stranded';
        const refuge = this.own(a.s, 'hq')[0] || this.own(a.s, 'mcv')[0];
        if (refuge) this.orbit(a, refuge, dt);
        return;
      }
      a.flight = 'return';
      this.landFighter(a, home, dt);
      return;
    }
    if (a.k === 'jet') return this.strike(a, dt);
    if (a.flight === 'ferry' && a.patrol) {
      if (this.flyTo(a, a.patrol, dt)) a.flight = 'patrol';
      return;
    }
    let enemy;
    if (a.order?.kind === 'attack') {
      enemy = this.alive(a.order.id);
      if (!enemy || !this.canFire(a, enemy) || !this.visible(enemy, a.s) || this.coveredByShots(enemy)) {
        a.order = null;
        enemy = null;
      }
    }
    if (!enemy) enemy = this.airContact(a);
    if (enemy) {
      a.flight = 'intercept';
      a.victim = enemy.id;
      const range = this.reach(a, enemy);
      if (dist(a, enemy) > range * 0.6) this.flyTo(a, enemy, dt);
      else {
        // Bank through a firing pass rather than hovering over the target.
        const bearing = Math.atan2(a.y - enemy.y, a.x - enemy.x) + (a.id % 2 ? 0.3 : -0.3);
        this.flyTo(a, { x: enemy.x + Math.cos(bearing) * 210, y: enemy.y + Math.sin(bearing) * 210 }, dt, 230);
      }
      if (a.cool <= 0 && dist(a, enemy) <= range) {
        const course = a.dir;
        this.fire(a, enemy);
        a.dir = course;
        if (!a.ammo) {
          a.flight = 'return';
          a.order = null;
          a.victim = 0;
        }
      }
      return;
    }
    a.victim = 0;
    if (!a.patrol || (a.flight === 'intercept' && a.ammo < FIGHTER_AMMO)) {
      a.flight = 'return';
      return;
    }
    a.flight = 'patrol';
    this.orbit(a, a.patrol, dt);
  }
  walk(a, to, dt, range = 9) {
    const type = plane(a.k),
      w = this.world;
    if (dist(a, to) <= range) return true;
    let end = ix(to.x, to.y);
    if (a.goal !== end || !a.route.length || !w.free(type, ix(a.x, a.y))) {
      if (!a.route.length && a.goal === end && a.retry > this.time) return true;
      a.goal = end;
      a.route = w.route(type, a, to);
      if (!a.route.length) {
        a.retry = this.time + 1;
        return true;
      }
    }
    // Shared path corners are waypoints, not parking spaces. A column can
    // turn as soon as its next segment clears, even when the lead unit is
    // still passing through the exact center of a bridge entrance.
    while (a.route.length > 1 && between(a, a.route[0]) < (CELL * 2) ** 2 && w.line(type, a, a.route[1]))
      a.route.shift();
    const v = a.route[0],
      len = dist(a, v),
      angle = Math.atan2(v.y - a.y, v.x - a.x);
    let step = Math.min(D[a.k].speed * dt, len);
    const x = a.x + Math.cos(angle) * step,
      y = a.y + Math.sin(angle) * step;
    // Another unit can nudge us off a previously clear line at a bridge or
    // building corner. Recompute from the new cell before crossing a wall.
    if (type !== 2 && !w.free(type, ix(x, y)) && w.free(type, ix(a.x, a.y))) {
      a.route = [];
      delete a.goal;
      return false;
    }
    a.dir = angle;
    a.x = x;
    a.y = y;
    a.moving = true;
    if (len <= step + 0.01) {
      a.route.shift();
      if (!a.route.length) {
        a.retry = this.time + 0.5;
        return true;
      }
    }
    return false;
  }
  harvest(a, dt) {
    if (a.returning) {
      const ref = this.own(a.s, 'refinery').sort((u, v) => dist(a, u) - dist(a, v))[0];
      if (!ref) return;
      const edge = Math.abs(a.x - ref.x) + Math.abs(a.y - ref.y);
      if (edge < 280) {
        const p = this.p[a.s],
          amount = Math.round(a.cargo);
        p.money += amount;
        p.earned += amount;
        this.notify('income', { s: a.s, x: ref.x, y: ref.y, amount });
        a.returning = false;
        a.cargo = 0;
        a.goal = null;
      } else this.walk(a, ref, dt);
      return;
    }
    let o = this.ores[a.ore];
    if (!o || o.q <= 0) {
      let cost = Infinity;
      for (let z of this.ores) {
        if (z.q <= 0) continue;
        let score = between(a, z);
        if (score < cost) {
          o = z;
          cost = score;
        }
      }
      if (!o || !o.q) {
        a.returning = !!a.cargo;
        return;
      }
      a.ore = o.id;
    }
    if (dist(a, o) > 70) {
      this.walk(a, o, dt);
      return;
    }
    a.mining = true;
    a.dir = Math.atan2(o.y - a.y, o.x - a.x);
    let n = Math.min(o.q, dt * (o.gem ? 200 : 121));
    o.q -= n;
    a.cargo = (a.cargo || 0) + n;
    if (a.cargo >= 480 || (!o.q && a.cargo > 250)) {
      a.returning = true;
      a.goal = null;
    }
  }
  service(a, dt) {
    let order = a.order,
      b = this.alive(order?.id);
    if (order && order.kind === 'capture') {
      if (!b || (b.s === a.s && b.k === 'oil')) {
        a.order = null;
        return;
      }
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > D[b.k].size + 88) {
        this.walk(a, b, dt);
        return;
      }
      if (b.k === 'oil') {
        a.capture = (a.capture || 0) + dt / 3;
        if (a.capture >= 1) {
          const previous = b.s;
          b.s = a.s;
          a.order = null;
          a.capture = 0;
          this.recount();
          if (b.s === 0) this.msg(0, '油井占领成功 · 每秒收入 +12', 'ready', b);
          else if (previous === 0) this.msg(0, factions[this.p[b.s].c] + '夺取了我方油井', 'alert', b);
        }
        return;
      }
    }
    if (!b || b.hp >= b.max)
      b = this.a.find((v) => v.s === a.s && D[v.k].b && v.hp < v.max && v.hp > 0 && dist(v, a) < 230);
    if (b && b.hp < b.max && b.s === a.s) {
      if (dist(a, b) < D[b.k].size + 78) {
        b.hp = Math.min(b.max, b.hp + dt * 48);
        a.healing = true;
      } else this.walk(a, b, dt);
    } else a.order = null;
  }
  canFire(a, b) {
    let d = D[a.k];
    return (
      b.hp > 0 &&
      a.s !== b.s &&
      b.s !== NEUTRAL &&
      b.k !== 'oil' &&
      d.damage &&
      (isFlying(b) ? d.aa : d.aa !== 2)
    );
  }
  reach(a, b) {
    return weaponRange(this.p[a.s], a.k, isFlying(b)) + D[b.k].r;
  }
  fire(a, b) {
    let d = D[a.k],
      z = D[b.k] || {},
      p = this.p[a.s],
      k = a.k;
    if (k === 'jet' && (!a.ammo || a.flight !== 'strike' || (b.k && isFlying(b)))) return;
    if (k === 'fighter') {
      if (!a.ammo || isParked(a) || !isFlying(b)) return;
      a.ammo--;
    }
    const airborne = k !== 'jet' && isFlying(b);
    a.cool = d.rate * (a.kills >= 5 ? 0.86 : 1);
    a.fire = this.time;
    a.dir = Math.atan2(b.y - a.y, b.x - a.x);
    if (k === 'jet') {
      a.ammo = 0;
      a.flight = 'return';
      a.order = null;
      // Finish the pass over the impact point before turning for home.
      a.egress = {
        x: clamp(b.x + Math.cos(a.dir) * 90, 12, W - 12),
        y: clamp(b.y + Math.sin(a.dir) * 90, 16, H - 16),
      };
    }
    let damage =
      (airborne ? d.airDamage ?? d.damage : d.damage) * (p.up[0] ? 1.2 : 1) * (a.kills >= 2 ? 1.14 : 1);
    if (k === 'rifle' && !z.inf) damage *= 0.5;
    if (k === 'scout' && z.inf) damage *= 1.45;
    if (k === 'rocket' && z.inf) damage *= 0.55;
    if (k === 'siege' && z.b) damage *= 1.32;
    if (k === 'jet' && !z.inf) damage *= z.b ? 1.24 : 1.25;
    const r = (d.splash || 0) * (p.c === 0 && p.up[2] && ['rocket', 'volley', 'siege'].includes(k) ? 1.5 : 1);
    const speed = airborne
      ? k === 'sam'
        ? 1650
        : 1500
      : damage < 35
      ? 1800
      : k === 'siege' || k === 'ship'
      ? 470
      : 800;
    const duration = k === 'jet' ? 0.45 : clamp(dist(a, b) / speed, 0.09, 1.8);
    const launch = {
      sx: k === 'sam' ? a.x + Math.cos(a.dir) * 24 : a.x,
      sy: k === 'sam' ? a.y + Math.sin(a.dir) * 24 : a.y,
      x: b.x,
      y: b.y,
      z: k === 'jet' ? 52 : k === 'sam' ? 65 : d.air ? 68 : d.b ? 43 : d.inf ? 17 : 21,
      endZ: k === 'jet' ? 0 : airborne ? 66 : z.b ? 38 : z.inf ? 13 : 12,
      t: 0,
      duration,
      damage,
      radius: airborne ? 0 : r,
      k,
      s: a.s,
      source: a.id,
      id: b.id,
    };
    this.bullets.push(launch);
    if (k === 'volley')
      for (let i = 1; i <= 2; i++)
        this.bullets.push({ ...launch, t: -0.14 * i, x: b.x + (i === 1 ? -27 : 27), y: b.y + 18 });
    this.notify('fire', a);
  }
  hurt(b, h, shot) {
    if (b.hp <= 0) return;
    const p = this.p[b.s];
    if (p.up[1] && !D[b.k].b) h *= 0.85;
    if (p.c === 2 && p.up[2] && D[b.k].tab === 3) h *= 0.82;
    b.hp -= h;
    b.hit = this.time;
    b.attacker = shot.source;
    if (b.s === 0 && D[b.k].b && this.time - this.lastHit > 9) {
      this.lastHit = this.time;
      this.msg(0, '基地遇袭 · ' + D[b.k].name, 'alert', b);
    }
    if (b.hp <= 0) {
      let a = this.alive(shot.source);
      if (a) a.kills++;
      this.p[shot.s].kills++;
      p.loss++;
      this.notify('dead', b);
    }
  }
  updateShots(dt) {
    let keep = [];
    for (let shot of this.bullets) {
      shot.t += dt;
      if (shot.t < 0) {
        keep.push(shot);
        continue;
      }
      let target = this.alive(shot.id);
      if (shot.k === 'jet' && target && (isFlying(target) || dist(target, shot) > D[target.k].r + 25))
        target = null;
      if (target && shot.k !== 'siege' && shot.k !== 'ship' && shot.k !== 'jet' && shot.k !== 'volley') {
        shot.x = target.x;
        shot.y = target.y;
      }
      if (shot.t < shot.duration) {
        keep.push(shot);
        continue;
      }
      this.notify('impact', shot);
      if (target && dist(target, shot) < 100 + D[target.k].r) this.hurt(target, shot.damage, shot);
      if (!shot.radius || (target && isFlying(target))) continue;
      for (let e of this.a) {
        if (
          e === target ||
          e.hp <= 0 ||
          e.s === shot.s ||
          e.s === NEUTRAL ||
          e.k === 'oil' ||
          (isFlying(e) && shot.k !== 'missile')
        )
          continue;
        let n = Math.max(0, dist(e, shot) - D[e.k].r) / shot.radius;
        if (n < 1) this.hurt(e, shot.damage * (1 - n * 0.7) * (shot.k === 'missile' ? 1 : 0.66), shot);
      }
    }
    this.bullets = keep;
  }
  // A guard may step forward for a clear shot, but it never detours across
  // a bridge for an incidental target. Explicit focus orders can take detours.
  intercept(a, e, range, distance) {
    if (D[a.k].b || a.hold || !D[e.k].damage || this.time < a.regroupUntil) return null;
    const leash = a.order ? 88 : 145;
    if (distance > range + leash || (a.guard && between(a.guard, e) > (range + leash) ** 2)) return null;
    if (distance > this.sight(a) + D[e.k].r) return null;
    const fraction = (distance - range + 6) / distance;
    const point = { x: a.x + (e.x - a.x) * fraction, y: a.y + (e.y - a.y) * fraction };
    return this.world.line(plane(a.k), a, point) ? point : null;
  }
  acquire(a) {
    let target = null,
      best = -Infinity;
    for (const e of this.a) {
      if (!this.canFire(a, e)) continue;
      const d = D[e.k],
        range = this.reach(a, e),
        sq = between(a, e);
      if (sq > (range + 145) ** 2) continue;
      const distance = Math.sqrt(sq);
      const outside = distance > range;
      if (outside && !this.intercept(a, e, range, distance)) continue;
      // Rank immediate threats before economic targets. AA escorts must
      // reconsider a ground target as soon as a bomber comes into range.
      const armed = d.damage && (!d.b || statPower(this.p[e.s]));
      let score = armed ? 100 : e.k === 'engineer' ? 50 : 0;
      if (armed && this.canFire(e, a)) score += 25;
      if (a.attacker === e.id && this.time - a.hit < 3) score += 36;
      if (isFlying(e)) {
        score += a.k === 'flakcar' ? 190 : 95;
        // Guided shots follow their target. If a kill is already in flight,
        // let the rest of the battery cover other incoming aircraft.
        if (this.coveredByShots(e)) continue;
      }
      if (D[a.k].air && d.water) score += 80;
      if (d.inf && (a.k === 'rifle' || a.k === 'scout')) score += 28;
      if (!d.inf && !d.b && a.k === 'rocket') score += 24;
      if (d.b && (a.k === 'siege' || a.k === 'jet')) score += 26;
      if (a.victim === e.id) score += 10;
      if (outside) score -= 64;
      score -= (distance / range) * 42 + (14 * e.hp) / e.max;
      if (score > best) {
        target = e;
        best = score;
      }
    }
    a.victim = target?.id || 0;
    return target;
  }
  behave(a, dt) {
    let d = D[a.k],
      p = this.p[a.s],
      o = a.order;
    a.moving = a.mining = a.healing = false;
    if (d.b && a.repair && p.money >= 2 && a.hp < a.max) {
      a.hp = Math.min(a.hp + 62 * dt, a.max);
      p.money -= dt * 21;
    }
    if (a.hp >= a.max) a.repair = false;
    if (p.c === 1 && p.up[2] && d.air && this.time - a.hit > 4) a.hp = Math.min(a.hp + dt * 15, a.max);
    if (isFixedWing(a)) return this.flyAircraft(a, dt);
    if (a.k === 'heli' && a.flight === 'stranded') {
      const refuge = this.own(a.s, 'hq')[0] || this.own(a.s, 'mcv')[0];
      if (refuge && dist(a, refuge) > 230) this.flyTo(a, refuge, dt);
      return;
    }
    if (d.b && (!d.damage || !statPower(p))) return;
    if (a.k === 'miner' && !o) {
      this.harvest(a, dt);
      return;
    }
    if (a.k === 'engineer' && (!o || o.kind === 'capture')) {
      this.service(a, dt);
      return;
    }
    a.cool -= dt;
    if (o && o.kind === 'move') {
      if (this.walk(a, o, dt)) {
        a.order = null;
        a.route = [];
        a.goal = null;
        a.regroupUntil = this.time + 1.5;
      }
      return;
    }
    let target = o?.kind === 'attack' ? this.alive(o.id) : null;
    if (a.defending && target) {
      const home = this.own(a.s, 'hq')[0];
      if (home && dist(home, target) > 1020) {
        this.command([a], home, 'march');
        return;
      }
    }
    if (target && !this.canFire(a, target)) target = null;
    if (a.defending && !target) delete a.defending;
    if (!target && o?.kind === 'attack') o = a.order = null;
    if (d.damage) {
      if (!target) {
        if ((this.tickID + a.id) % 4 === 0 || (a.victim && a.cool <= 0 && a.cool > -dt))
          target = this.acquire(a);
        else if (a.victim) {
          const previous = this.alive(a.victim);
          if (previous && this.canFire(a, previous)) target = previous;
        }
      }
      if (target) {
        const range = this.reach(a, target),
          distance = dist(a, target);
        if (distance <= range) {
          a.dir = Math.atan2(target.y - a.y, target.x - a.x);
          if (a.cool <= 0) this.fire(a, target);
          return;
        }
        if (o?.kind === 'attack') {
          this.walk(a, target, dt);
          return;
        }
        const point = this.intercept(a, target, range, distance);
        if (point) {
          if (!a.guard) a.guard = { x: a.x, y: a.y };
          this.walk(a, point, dt, 2);
          return;
        }
        a.victim = 0;
      }
      if (a.guard) {
        if (!o && !this.walk(a, a.guard, dt, 16)) return;
        a.guard = null;
        a.route = [];
        a.goal = null;
      }
    }
    if (o && !d.b && this.walk(a, o, dt)) {
      a.order = null;
      a.goal = null;
    }
  }
  separate() {
    const cells = new Map();
    for (let a of this.a) {
      if (D[a.k].b || a.hp <= 0 || isParked(a)) continue;
      const t = plane(a.k);
      let key = Math.floor(a.x / 96) + Math.floor(a.y / 96) * 64;
      for (let j = -1; j <= 1; j++)
        for (let l = -1; l <= 1; l++) {
          let line = cells.get(key + l + j * 64);
          if (!line) continue;
          for (let b of line) {
            if (plane(b.k) !== t) continue;
            let min = (D[a.k].r + D[b.k].r) * (a.s === b.s && !a.moving && !b.moving ? 1.16 : 0.96),
              dx = a.x - b.x,
              dy = a.y - b.y;
            if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
            let r = Math.hypot(dx, dy);
            if (r >= min) continue;
            if (!r) {
              dx = Math.cos(a.id);
              dy = Math.sin(a.id);
              r = 1;
            }
            let n = Math.min(8, (min - r) * 0.4) / r;
            for (let [u, sg] of [
              [a, 1],
              [b, -1],
            ]) {
              if (u.hold) continue;
              let x = clamp(u.x + dx * n * sg, 12, W - 12),
                y = clamp(u.y + dy * n * sg, 16, H - 16);
              if (this.world.free(t, ix(x, y))) {
                u.x = x;
                u.y = y;
              }
            }
          }
        }
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(a);
    }
  }

  // Each wave uses a different offset around the surviving bases. On the same
  // wave no two commanders pick the same target, even after an elimination.
  opponent(s, wave) {
    const ring = [0, 2, 1, 3].filter((i) => this.p[i] && !this.p[i].eliminated);
    if (ring.length <= 1) return null;
    const offset = 1 + (wave % (ring.length - 1));
    return ring[(ring.indexOf(s) + offset) % ring.length];
  }
  computer(s = 1, ai = this.ais[s]) {
    if (this.p[s].eliminated) return;
    const p = this.p[s],
      c = p.c,
      n = nations[c],
      diff = this.opt.diff,
      scheme = CAMPAIGN[diff];
    let hq = this.own(s, 'hq')[0],
      mcv = this.own(s, 'mcv')[0];
    if (!hq) {
      if (mcv && this.time > 1.8) this.deploy(mcv);
      return;
    }
    if (this.time < ai.next) return;
    ai.next = this.time + [2.4, 1.45, 0.88][diff];
    for (let q of p.queues.slice(0, 2)) {
      const j = q[0];
      if (!j || j.left > 0) continue;
      const v = this.suggest(s, j.k);
      if (v) this.place(s, j.k, v);
      else this.cancel(s, D[j.k].tab, j.k);
      if (q === p.queues[0]) ai.buildAfter = this.time + scheme.build;
    }
    const q = p.queues;
    const spotted = this.a.filter((u) => u.s !== s && u.hp > 0 && isFlying(u) && this.visible(u, s));
    if (spotted.length) ai.airAlert = this.time + 85;
    const opening = [
      ['power', 'refinery', 'barracks', 'factory', 'radar'],
      ['power', 'refinery', 'airfield', 'barracks', 'factory', 'lab'],
      ['power', 'factory', 'refinery', 'barracks', 'radar'],
      ['power', 'refinery', 'dock', 'barracks', 'radar', 'factory'],
    ];
    const order = [...opening[c], 'factory', 'radar', 'lab', 'airfield', 'dock', 'missile'];
    let next = order.find((k) => !p.owned[k] && !this.prerequisite(s, k));
    if (next === 'missile' && this.time < scheme.arsenal - 100) next = null;
    if (!q[0].length && (!statPower(p) || (next && p.out - p.use < -D[next].power + 15))) next = 'power';
    if (next && !q[0].length && this.time >= (ai.buildAfter || 0)) this.enqueue(s, next);
    if (!q[1].length && p.owned.barracks && p.money > 1600) {
      let k = !p.owned.turret ? 'turret' : !p.owned.flak ? 'flak' : null;
      if (
        !k &&
        p.owned.radar &&
        !p.owned.sam &&
        p.money >= costs(c, 'sam') + 800 &&
        p.out - p.use >= -D.sam.power &&
        spotted.length >= 2
      )
        k = 'sam';
      if (k) this.enqueue(s, k);
    }
    if (p.owned.lab && !p.study && p.money > 3100) {
      const tech = (c === 1 ? [0, 1, 2] : [2, 0, 1]).find((i) => !p.up[i]);
      if (tech !== undefined) this.study(s, tech);
    }
    for (let b of this.a) if (b.s === s && D[b.k].b && b.hp < b.max * 0.78 && p.money > 400) b.repair = true;
    // The widened banks put HQs beyond naval gun range. A fleet of ships
    // alone cannot finish a match. Leave room for land and air production.
    const shipsInService = this.a.filter((a) => a.s === s && isArmy(a) && D[a.k].water).length;
    const enlist = (k) => {
      if (D[k].water && shipsInService >= Math.floor(AI_CAP[diff] / 4)) return false;
      if (!this.prerequisite(s, k) && p.money >= costs(c, k)) return this.enqueue(s, k);
    };
    if (p.owned.factory && p.owned.refinery && !q[3].length && !(p.owned.miner >= [1, 2, 3][diff])) {
      if (p.money < costs(c, 'miner') && !p.owned.miner)
        for (let tab = 1; tab < 5; tab++) if (q[tab].length) this.cancel(s, tab, q[tab][0].k);
      if (enlist('miner')) ai.wait = Math.max(ai.wait, this.time + 2);
    }
    const army = this.a.filter((a) => a.s === s && isArmy(a));
    const mobilized = Math.min(AI_CAP[diff], scheme.initial * 3 + ai.n * scheme.growth * 2);
    if (army.length < mobilized && this.time > ai.wait && p.money > (p.owned.factory ? 500 : 2600)) {
      // Issue one purchase per recruitment decision. A queue reserves capacity
      // immediately, even when another factory finishes on the same tick.
      ai.wait = this.time + scheme.recruit;
      const turn = ai.turn++;
      const engineer = !p.owned.engineer && turn % 4 === 1 && this.a.some((a) => a.k === 'oil' && a.s !== s);
      const infantry = engineer ? 'engineer' : turn % 2 === 1 ? 'rocket' : 'rifle';
      // Advance the armor mix only on successful vehicle purchases. Infantry
      // and aircraft orders must not skip another country's specialty.
      const armor = [n.special, 'tank', 'flakcar', n.special, 'siege', 'tank'];
      const vehicle = armor[(ai.motor || 0) % armor.length];
      let support = D[n.special].tab === 4 ? n.special : 'heli';
      // Keep berths for bombers while the US research lab is under construction.
      if (c === 1 && !p.owned.lab) support = (p.owned.heli || 0) + (p.owned.fighter || 0) < 2 ? 'heli' : 'boat';
      if (c === 3 && p.owned.ship >= 2 && !(p.owned.frigate >= 2)) support = 'frigate';
      const reserveBomber =
        c === 1 && !p.owned.jet && (p.owned.heli || 0) + (p.owned.fighter || 0) >= AIRFIELD_CAP - 1;
      if (
        p.owned.airfield &&
        !reserveBomber &&
        !(p.owned.fighter >= (diff === 2 ? 2 : 1)) &&
        ai.airAlert > this.time
      )
        support = 'fighter';
      const priority =
        turn % 5 === 2 || (turn % 5 === 4 && (c === 1 || c === 3)) ? 4 : turn % 5 === 0 || engineer ? 2 : 3;
      const choices = {
        2: [infantry],
        3: D[vehicle].tab === 3 ? [vehicle, 'tank'] : ['tank'],
        4: support === 'boat' ? ['boat'] : [support, 'boat'],
      };
      for (const slot of new Set([priority, 3, 2, 4])) {
        if (q[slot].length || (slot === 3 && !p.owned.miner)) continue;
        if (choices[slot].some(enlist)) {
          if (slot === 3) ai.motor = (ai.motor || 0) + 1;
          break;
        }
      }
    }
    for (let e of this.own(s, 'engineer')) {
      if (e.order) continue;
      let o = this.a.filter((a) => a.k === 'oil' && a.s !== s).sort((a, b) => between(a, e) - between(b, e))[0];
      if (o) this.command([e], o, 'capture', o);
    }
    const target = this.opponent(s, ai.n);
    let enemy = this.own(target, 'hq')[0] || this.own(target, 'mcv')[0];
    if (!enemy) return;
    if (
      p.owned.missile &&
      p.nuke <= 0 &&
      this.time >= scheme.arsenal &&
      this.time >= (this.p[target].nextNuke || 0)
    ) {
      if (this.action(s, 'nuke', enemy)) this.p[target].nextNuke = this.time + 165;
    }
    let threatened = this.a.find((a) => a.s !== s && isArmy(a) && dist(hq, a) < 795);
    if (threatened) {
      let units = army.filter(
        (a) => dist(a, hq) < 920 && !isFixedWing(a) && !D[a.k].water && this.canFire(a, threatened)
      );
      for (let a of units)
        if (a.order?.id !== threatened.id) {
          this.command([a], threatened, 'attack', threatened);
          a.defending = true;
        }
    }
    // Never pile separate armies on the same base within a short interval,
    // even if a commander drops out and the rotation changes mid-wave.
    const defending = this.p[target];
    const departure = Math.max(ai.wave, defending.nextRaid || 0);
    if (target === 0 && ai.warned !== ai.n && this.time >= departure - 30) {
      ai.warned = ai.n;
      this.notify('muster', { s, departure });
    }
    if (this.time < departure || army.length < 2) return;
    const stage = Math.min(ai.n, defending.raids ?? ai.n);
    const limit = Math.min(scheme.max, scheme.initial + stage * scheme.growth);
    const raid =
      diff === 2 && stage > 0 && ai.n % 3 === 1
        ? this.own(target, 'refinery').find((a) => this.visible(a, s)) || enemy
        : enemy;
    const available = army.filter(
      (a) => a.hp > 0 && a.flight !== 'stranded' && !a.defending && (!a.order || dist(a, hq) < 1250)
    );
    const ground = available.filter((a) => !D[a.k].air && !D[a.k].water);
    const aircraft = available.filter((a) => a.k === 'jet' && a.flight === 'ready');
    const helicopters = available.filter((a) => a.k === 'heli');
    const ships = available.filter((a) => D[a.k].water);
    // Open with a scouting force. Siege weapons, aircraft and fleets only
    // join later waves and use the same budget as the ground column.
    const advanceGuard = ground.filter((a) => ['rifle', 'rocket', 'scout', 'flakcar', 'tank'].includes(a.k));
    if (!stage) advanceGuard.sort((a, b) => Number(!D[a.k].inf) - Number(!D[b.k].inf));
    const wing = stage ? [...aircraft, ...helicopters].slice(0, Math.min(stage, 3)) : [];
    const fleet = stage ? ships.slice(0, Math.min(stage, 2)) : [];
    const group = (stage ? ground : advanceGuard).slice(0, limit - wing.length - fleet.length);
    const size = group.length + wing.length + fleet.length;
    if (!size) {
      ai.wave = this.time + 8;
      return;
    }
    ai.wave = this.time + scheme.gap;
    ai.n++;
    defending.raids = stage + 1;
    defending.nextRaid = this.time + scheme.gap * 0.8;
    if (group.length) this.command(group, raid, 'march');
    for (const a of wing) this.command([a], raid, 'attack', raid);
    for (const a of fleet) {
      const v = this.world.map;
      const x = Math.round(raid.x);
      const shore = raid.y > v.top[x] + v.bottom[x] ? v.bottom[x] * 2 - 60 : v.top[x] * 2 + 60;
      this.command([a], { x: raid.x, y: shore }, 'march');
    }
    if (target === 0) {
      this.incoming = {
        s,
        size,
        air: wing.length,
        ids: [...group, ...wing, ...fleet].map((a) => a.id),
        at: this.time,
      };
      this.notify('raid', this.incoming);
    }
  }
  nextRaid() {
    let next = null;
    for (let s = 1; s < this.p.length; s++) {
      const ai = this.ais[s];
      if (this.p[s].eliminated || this.opponent(s, ai.n) !== 0) continue;
      const departure = Math.max(ai.wave, this.p[0].nextRaid || 0);
      if (!next || departure < next.departure) next = { s, departure };
    }
    return next;
  }
  tick(dt = STEP) {
    if (this.result !== -1) return;
    this.tickID++;
    this.time += dt;
    this.scans = this.scans.filter((s) => s.until > this.time);
    for (let s = 1; s < this.p.length; s++) this.computer(s);
    for (let s = 0; s < this.p.length; s++) if (!this.p[s].eliminated) this.production(s, dt);
    for (let a of this.a) if (a.s !== NEUTRAL && a.hp > 0) this.behave(a, dt);
    this.updateShots(dt);
    if (this.tickID % 2 === 0) this.separate();
    const dead = this.a.filter((a) => a.hp <= 0);
    if (dead.length) {
      const defeated = [];
      for (const a of dead) {
        const s = a.s;
        if ((a.k !== 'hq' && a.k !== 'mcv') || this.p[s].eliminated) continue;
        if (this.own(s, 'hq').length || this.own(s, 'mcv').length) continue;
        this.p[s].eliminated = true;
        defeated.push(factions[this.p[s].c]);
      }
      if (defeated.length) {
        for (const a of this.a) if (a.k === 'oil' && this.p[a.s]?.eliminated) a.s = NEUTRAL;
        this.bullets = this.bullets.filter((b) => !this.p[b.s].eliminated);
        this.scans = this.scans.filter((b) => !this.p[b.s].eliminated);
      }
      this.a = this.a.filter((a) => a.hp > 0 && !this.p[a.s]?.eliminated);
      if (defeated.length || dead.some((a) => D[a.k].b)) this.refresh();
      else {
        if (dead.some((a) => D[a.k].air)) this.reconcileAirfields();
        this.recount();
      }
      if (defeated.length) {
        if (this.p[0].eliminated || this.p.slice(1).every((p) => p.eliminated)) {
          this.result = this.p[0].eliminated ? 1 : 0;
          this.notify('finish', this.result);
          return;
        }
        this.msg(0, defeated.join('、') + '已出局', 'ready');
      }
    }
    if (this.tickID % 12 === 0) this.recount();
  }
}
