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
      const { ai, traffic, ...state } = save;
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
      for (let s = 0; s < this.p.length; s++) {
        const start = this.world.start(s);
        this.add('mcv', s, start.x, start.y);
      }
      for (const b of field.oils) this.add('oil', NEUTRAL, b.x, b.y);
    }
    for (const p of this.p) p.oilIncome ??= 0;
    if (map.atlas) this.battlefield = map.atlas;
    this.mapWidth = W;
    this.opt = { ...opt, enemies, enemy: enemies[0] };
    if (save) this.reconcileAirfields();
    this.recount();
    if (save) this.reconcileConstruction();
    this.world.refresh(this.a);
    // Resume the same delivery and observation cadence, including the last
    // known position of mobile threats. Navigation grids remain transient.
    for (const { id, until, haul } of save?.traffic || []) {
      const a = this.alive(id);
      if (!a) continue;
      if (until > this.time) this.world.detours.set(a, until);
      if (!haul || a.k !== 'miner') continue;
      const site = haul.unloading ? this.alive(haul.site) : this.ores.find(o => o.id === haul.site);
      const region = this.world.landRegion(this.world.nearest(0, a));
      this.world.hauls.set(a, { ...haul, site, region });
    }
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
    const { world, trees, notify, travel, ...data } = this;
    const traffic = [];
    for (const a of this.a) {
      const trip = world.hauls.get(a), until = world.detours.get(a);
      const record = { id: a.id };
      if (until > this.time) record.until = until;
      if (trip) {
        const { region, site, point, ...info } = trip;
        record.haul = { ...info, site: site?.id, point: point && { x: point.x, y: point.y } };
      }
      if (record.haul || record.until) traffic.push(record);
    }
    if (traffic.length) data.traffic = traffic;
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
    // Every commander can see the whole home seam before placing the refinery.
    if (this.battlefield && (u.k === 'hq' || u.k === 'mcv')) return 940;
    return u.k === 'radar' && !statPower(this.p[u.s]) ? 270 : D[u.k].sight;
  }
  moveAway(a) {
    if (D[a.k].b || D[a.k].air) return;
    let t = plane(a.k),
      w = this.world;
    if (!w.free(t, ix(a.x, a.y))) {
      // When a foundation displaces a truck, use the same exit check
      // as production rather than parking it in a one-cell recess.
      const foundation =
        a.k === 'miner' &&
        this.a.find(
          (b) => D[b.k].b && b.hp > 0 && gridDistance(center(ix(a.x, a.y)), b) < foundationRadius(b.k) + 24
        );
      const q = foundation ? w.minerExit(a, foundation) : center(w.nearest(t, a));
      a.x = q.x;
      a.y = q.y;
    }
    a.route = [];
    delete a.goal;
  }
  refresh() {
    this.reconcileAirfields();
    this.recount();
    this.reconcileConstruction();
    this.world.refresh(this.a);
    for (let a of this.a) {
      // Construction elsewhere cannot eject an engineer already entering a well.
      if (a.k === 'engineer' && a.order?.kind === 'capture' && this.atWell(a, this.alive(a.order.id))) continue;
      this.moveAway(a);
    }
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
    this.msg(a.s, '指挥中心已展开，先建发电站', 'build');
    return true;
  }
  // Rotate the square lattice 45 degrees. One step along the edge of a
  // foundation changes x and y by 20 each. No relocation of existing saves.
  buildOrigin(s) {
    return this.a.find((a) => a.s === s && a.k === 'hq' && a.hp > 0) || this.world.start(s);
  }
  snapSite(s, v, origin = this.buildOrigin(s)) {
    const x = v.x - origin.x,
      y = v.y - origin.y;
    const u = Math.round((x + y) / CELL),
      w = Math.round((x - y) / CELL);
    return { x: origin.x + ((u + w) * CELL) / 2, y: origin.y + ((u - w) * CELL) / 2 };
  }
  checkSite(s, k, v, deploy = false, structures = this.a) {
    if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return '请选择建造位置';
    const d = D[k],
      r = foundationRadius(k);
    if (v.x < r || v.x > W - r || v.y < r + 20 || v.y > H - r) return '超出可用地图';
    const coast = landInfo(this.world.map, v.x, v.y);
    if (d.water && this.world.map.atlas) {
      if (!this.world.naval) return '内陆战场没有航道';
      if (!coast.wet || !this.world.waterSite(v, r)) return '请选择港湾内的深水区';
    } else if (d.water) {
      if (!coast.wet || coast.bridge || this.world.map.bridges.some((b) => Math.abs(b.x - v.x) < b.w * 0.5 + r))
        return '船坞需要远离桥梁的水面';
      const m = this.world.map,
        X = Math.round(v.x),
        depth = Math.min(v.y - m.top[X] * 2, m.bottom[X] * 2 - v.y);
      if (depth < 75 || depth > 240) return '请放在靠岸的水面';
      if (southBank(s) ? v.y < m.top[X] + m.bottom[X] : v.y > m.top[X] + m.bottom[X]) return '请选择己方海岸';
    } else {
      const slope = this.world.foundation(v.x, v.y, r);
      if (slope === WATER) return '请选一块陆地';
      if (slope) return slope === ROCK ? '山崖无法建造，请选平地' : '沟壑无法建造，请选平地';
      if (!this.world.map.atlas)
        for (let [x, y] of [
          [0, 0],
          [r, 0],
          [-r, 0],
          [0, -r],
          [0, r],
        ])
          if (landInfo(this.world.map, v.x + x, v.y + y).wet) return '请选一块陆地';
    }
    if (this.ores.some((o) => o.q > 0 && gridDistance(o, v) < r + 32)) return '不能覆盖矿脉';
    let near = deploy;
    for (let b of structures) {
      let z = D[b.k];
      if (!z.b || b.hp <= 0) continue;
      const gap = gridDistance(v, b) - r - foundationRadius(b.k);
      if (gap < CELL / 2) return b.reserved ? '这里已预留给' + buildName(b.k) : '地基重叠或间距不足';
      if (
        b.s === s &&
        !b.blockOnly &&
        buildAnchor(b.k) &&
        (d.water ? dist(b, v) <= this.world.dockReach : gap <= buildGap(k))
      )
        near = true;
    }
    return near ? '' : d.water ? '距离陆上基地太远' : '请靠近指挥中心或生产建筑';
  }
  // Reservations only exist in the player's planner. They never grant sight,
  // power or tech, block a unit route or become targetable before completion.
  // An earlier ordinary building may extend the next one's range. Defences
  // may wait for that extension, but cannot prop up a circular dependency.
  siteStructures(s, job, extend = true) {
    const list = this.a.filter((b) => D[b.k].b && b.hp > 0);
    if (!job) return list;
    let earlier = extend;
    for (const lane of [0, 1]) {
      for (const other of this.p[s].queues[lane]) {
        if (other === job) {
          earlier = false;
          continue;
        }
        if (!other.site) continue;
        list.push({ ...other.site, k: other.k, s, hp: 1, reserved: true, blockOnly: !earlier });
      }
    }
    return list;
  }
  siteError(s, job, v) {
    return this.checkSite(s, job.k, v, false, this.siteStructures(s, job));
  }
  reserveSite(s, job, v) {
    const queue = this.p[s].queues[D[job.k].tab];
    if (!D[job.k].b || !queue?.includes(job)) return false;
    const point = this.snapSite(s, v);
    const err = this.siteError(s, job, point);
    if (err) {
      this.msg(s, err, 'error');
      return false;
    }
    const moving = job.site && (job.site.x !== point.x || job.site.y !== point.y);
    if (v.turned) point.turned = true;
    job.site = point;
    if (moving && buildAnchor(job.k)) {
      // Keep paid orders while editing the layout. A downstream project that
      // lost its reach is prompted for a replacement site in the same session.
      for (const other of this.p[s].queues[0].concat(this.p[s].queues[1])) {
        if (other !== job && other.site && this.siteError(s, other, other.site)) delete other.site;
      }
    }
    this.world.buildRevision++;
    if (!job.left && queue[0] === job) this.finishSite(s, job);
    return true;
  }
  finishSite(s, job) {
    const w = this.world;
    // A faster defence lane may have finished ahead of its planned anchor.
    // Recheck only after a change to buildings or reservations, not each frame.
    if (w.waitingJob === job && w.waitingRevision === w.buildRevision) return;
    const err = this.checkSite(s, job.k, job.site, false, this.siteStructures(s, job, false));
    if (!err) {
      this.place(s, job.k, job.site);
    } else if (!this.siteError(s, job, job.site)) {
      w.waitingJob = job;
      w.waitingRevision = w.buildRevision;
    } else {
      this.cancelJob(s, job, err);
    }
  }
  // A green cell is a valid *centre* for this particular foundation. Cache
  // one layer per world. Panning, zooming and dragging change only projection.
  buildCells(s, k, job, extend = true) {
    const world = this.world,
      m = world.map;
    let oreCount = 0;
    for (const o of this.ores) if (o.q > 0) oreCount++;
    const key = [s, k, extend, world.buildRevision, oreCount].join('/');
    if (world.preview?.key === key && world.preview.job === job) return world.preview.cells;
    const origin = this.buildOrigin(s),
      stride = NX + NY + 4,
      structures = this.siteStructures(s, job, extend);
    const checked = new Set(),
      valid = new Map();
    const around = (center, reach) => {
      const x = center.x - origin.x,
        y = center.y - origin.y;
      const u0 = Math.round((x + y) / CELL),
        w0 = Math.round((x - y) / CELL);
      const n = Math.ceil(reach / CELL);
      for (let u = u0 - n; u <= u0 + n; u++)
        for (let w = w0 - n; w <= w0 + n; w++) {
          const id = u * stride + w;
          if (checked.has(id)) continue;
          checked.add(id);
          const point = { x: origin.x + ((u + w) * CELL) / 2, y: origin.y + ((u - w) * CELL) / 2 };
          if (!this.checkSite(s, k, point, false, structures)) valid.set(id, point);
        }
    };
    if (!D[k].water) {
      for (const b of structures)
        if (b.s === s && !b.blockOnly && buildAnchor(b.k))
          around(b, foundationRadius(b.k) + foundationRadius(k) + buildGap(k));
    } else if (m.atlas) {
      for (const pier of m.piers) around(pier, PIER_RADIUS * Math.SQRT2);
    } else {
      // Original river saves use variable shoreline columns, no pier markers.
      for (let x = 0; x < W; x += CELL / 2)
        around({ x, y: southBank(s) ? m.bottom[x] * 2 - 158 : m.top[x] * 2 + 158 }, 120);
    }
    for (const [id, v] of valid)
      v.edges =
        (!valid.has(id + 1) ? 1 : 0) |
        (!valid.has(id + stride) ? 2 : 0) |
        (!valid.has(id - 1) ? 4 : 0) |
        (!valid.has(id - stride) ? 8 : 0);
    const cells = Array.from(valid.values());
    world.preview = { key, cells, job };
    return cells;
  }
  suggest(s, k, focus, job, extend = true) {
    const structures = job ? this.siteStructures(s, job, extend) : this.a;
    const usable = (v) => !this.checkSite(s, k, v, false, structures);
    let anchor = this.own(s, 'hq')[0] || this.world.start(s),
      m = this.world.map;
    let offsets = {
      power: [-120, -120],
      barracks: [120, -120],
      refinery: [-140, 140],
      factory: [140, 140],
      turret: [180, -220],
      flak: [-160, -280],
      sam: [0, -360],
      lab: [0, 320],
      radar: [-280, -80],
      airfield: [320, -40],
      missile: [-120, 320],
    };
    let delta = offsets[k] || [185, 144];
    let x = anchor.x + delta[0] * (anchor.x < W / 2 ? 1 : -1),
      y = anchor.y + delta[1] * (anchor.y > H / 2 ? 1 : -1);
    const snap = (v) => this.snapSite(s, v, anchor);
    const remote = focus && dist(anchor, focus) > 410 && k !== 'dock';
    // Continue the most recent row, first along its existing bearing.
    const built = structures.filter((b) => b.s === s && b.k === k && b.hp > 0 && !b.blockOnly);
    if (!remote && built.length && k !== 'dock') {
      const last = built[built.length - 1],
        prev = built[built.length - 2];
      const stride = Math.ceil((D[k].size + CELL / 2) / CELL) * CELL;
      const steps = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.5, 0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [-0.5, -0.5],
      ];
      if (prev && gridDistance(last, prev) <= stride + CELL)
        steps.unshift([(last.x - prev.x) / stride, (last.y - prev.y) / stride]);
      for (const [dx, dy] of steps) {
        const v = snap({ x: last.x + stride * dx, y: last.y + stride * dy });
        if (usable(v)) return v;
      }
    }
    if (remote) {
      x = focus.x;
      y = focus.y;
    }
    if (k === 'dock' && m.atlas) {
      const piers = m.piers.slice().sort((a, b) => between(a, anchor) - between(b, anchor));
      for (const pier of piers) {
        for (let i = 0; i < 185; i++) {
          const r = Math.sqrt(i) * 32;
          const v = snap({
            x: pier.x + r * Math.sin(i * 2.4),
            y: pier.y + r * Math.cos(i * 2.4),
          });
          if (usable(v)) return v;
        }
      }
      return null;
    }
    if (k === 'dock') {
      for (let i = 0; i < 125; i++) {
        let X = clamp(Math.round(anchor.x + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * 40), 180, W - 180);
        let pos = snap({ x: X, y: southBank(s) ? m.bottom[X] * 2 - 164 : m.top[X] * 2 + 164 });
        if (usable(pos)) return pos;
      }
      return null;
    }
    // Search every nearby grid point, then outer bases if the home is full.
    const hubs = structures.filter((a) => a.s === s && a.hp > 0 && !a.blockOnly && buildAnchor(a.k));
    if (remote) hubs.sort((a, b) => between(a, focus) - between(b, focus));
    for (const center of [{ x, y }, ...hubs]) {
      const at = snap(center);
      for (let i = 0; i <= 12; i++) {
        for (let u = -i; u <= i; u++)
          for (let w = -i; w <= i; w++) {
            if (Math.max(Math.abs(u), Math.abs(w)) !== i) continue;
            const v = { x: at.x + ((u + w) * CELL) / 2, y: at.y + ((u - w) * CELL) / 2 };
            if (usable(v)) return v;
          }
      }
    }
    return null;
  }
  prerequisite(s, k, owned = this.p[s].owned) {
    const p = this.p[s],
      d = D[k];
    if (d.exclusive !== undefined && d.exclusive !== p.c) return '其他国家专属';
    if (!owned.hq && d.b) return '请先展开基地车';
    if (k === 'missile' && owned.missile) return '限建一座';
    if (d.water && !this.world.naval) return '内陆战场没有航道';
    if (d.b && d.tab >= 0 && k !== 'power' && !owned.power) return '需要发电站';
    let req = needs(p.c, k, this.world.naval).find((n) => !owned[n]);
    return req ? '需要' + D[req].name : '';
  }
  // Accept a building order behind a funded prerequisite. The job may
  // start only when the prerequisite has actually been placed. Unit
  // queues, available power and technology always use real structures.
  orderRequirement(s, k) {
    const p = this.p[s];
    if (!D[k].b) return this.prerequisite(s, k);
    const planned = { ...p.owned };
    for (const q of [p.queues[0], p.queues[1]]) for (const job of q) planned[job.k] = 1;
    return this.prerequisite(s, k, planned);
  }
  reconcileConstruction(side) {
    // Both queues depend only on ordinary buildings. Scan in order so a
    // lost or cancelled prerequisite never leaves an impossible head job.
    let refund = 0;
    for (let s = 0; s < this.p.length; s++) {
      if (side != null && s !== side) continue;
      const p = this.p[s];
      if (!p.queues[0].length && !p.queues[1].length) continue;
      const owned = { ...p.owned };
      let lost = 0;
      for (const q of [p.queues[0], p.queues[1]]) {
        for (let i = 0; i < q.length; ) {
          const job = q[i];
          if (this.prerequisite(s, job.k, owned) || (job.site && this.siteError(s, job, job.site))) {
            lost += job.cost;
            q.splice(i, 1);
          } else {
            owned[job.k] = 1;
            i++;
          }
        }
      }
      if (lost) {
        p.money += lost;
        refund += lost;
        if (side == null) this.msg(s, '建造条件已失效 · 队列退款 ' + fmt(lost), 'cancel');
      }
    }
    return refund;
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
        this.takeoff(a);
        if (a.k === 'heli') {
          if (!next) {
            a.order = a.guard = null;
            a.victim = 0;
            a.hold = false;
            a.flight = 'stranded';
          } else if (isParked(a) || a.flight === 'stranded') a.flight = 'return';
        } else if (isParked(a)) {
          a.refill = 0;
          a.flight = 'return';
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
    let err = this.orderRequirement(s, k);
    if (!err && d.air) {
      const field = this.airfieldFor(s, sourceId);
      if (field) sourceId = field.id;
      else err = sourceId && this.airfieldFor(s) ? '本场机位已满 · 请点另一座机场' : '机位已满 · 请增建机场';
    }
    if (!err && p.money < cost) err = '资金不足，还需 ' + fmt(cost - p.money);
    if (!err && q.length >= (d.b ? BUILD_LIMIT : 12))
      err = d.b ? '建造队列已满，最多 ' + BUILD_LIMIT + ' 项' : '生产队列已满';
    if (!err && (!d.b || k === 'refinery')) {
      const counts = this.forceCounts(s);
      if (counts.units + counts.reserved >= UNIT_CAP) err = '部队已达上限';
      if (s !== 0 && isArmy({ k }) && counts.army + counts.training >= AI_CAP[this.opt.diff])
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
  cancel(s, tab, k, sourceId, head = false) {
    const q = this.p[s].queues[tab];
    if (!q.length) return false;
    for (let i = head ? 0 : q.length - 1; i >= 0; i--) {
      if (q[i].k === k && (!sourceId || q[i].sourceId === sourceId)) return this.cancelJob(s, q[i]);
    }
    return false;
  }
  cancelJob(s, job, reason = '') {
    const p = this.p[s],
      d = D[job.k],
      q = p.queues[d.tab],
      index = q.indexOf(job);
    if (index < 0) return false;
    q.splice(index, 1);
    p.money += job.cost;
    if (d.b) this.world.buildRevision++;
    const extra = d.b ? this.reconcileConstruction(s) : 0;
    const why = reason ? '选址失效 · ' + reason : '已取消';
    this.msg(s, d.name + (extra ? '及依赖项目' : '') + why + '，返还 ' + fmt(job.cost + extra), 'cancel');
    return true;
  }
  place(s, k, v) {
    let d = D[k],
      p = this.p[s],
      q = p.queues[d.tab];
    if (!q[0] || q[0].k !== k || q[0].left > 0) return false;
    const structures = s === 0 ? this.siteStructures(s, q[0], false) : this.a;
    const err = this.prerequisite(s, k) || this.checkSite(s, k, v, false, structures);
    if (err) {
      this.msg(s, err, 'error');
      return false;
    }
    const completed = q.shift();
    let a = this.add(k, s, v.x, v.y);
    if (v.turned) a.turned = true;
    this.refresh();
    this.notify('build', a);
    if (k === 'refinery') this.spawn(s, 'miner', a);
    if (k === 'missile') p.nuke = 100;
    // Keep the combat notification area free for attacks and power failures.
    if (!completed.site || !statPower(p))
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
    if (t === 0 && this.world.steep(ix(point.x, point.y))) {
      this.msg(0, '山崖或沟壑无法集结，请选山口或平地', 'error');
      return false;
    }
    if ((t === 1 && !wet) || (t === 0 && wet && !bridge)) {
      this.msg(0, t === 1 ? '舰船只能在水面集结' : '陆军请在可通行的地面集结', 'error');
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
      sign = this.world.start(s).x < W / 2 ? 1 : -1,
      vertical = this.world.start(s).y > H / 2 ? 1 : -1,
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
    const pos = k === 'miner' ? this.world.minerExit(dest, from) : center(this.world.nearest(t, dest));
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
    // The ledger accrues continuously. Show one full payout per producing
    // well, never a global timer tick immediately after ownership changes.
    if (oil)
      for (const well of this.own(s, 'oil')) {
        if (well.paidSide !== s) {
          well.paidSide = s;
          well.payout = 0;
        }
        well.payout += dt;
        if (well.payout + 1e-8 >= 1) {
          const seconds = Math.floor(well.payout + 1e-8);
          well.payout = Math.max(0, well.payout - seconds);
          this.notify('income', { s, x: well.x, y: well.y, amount: 12 * seconds, kind: 'oil' });
        }
      }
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
      if (d.b && this.prerequisite(s, j.k)) continue;
      if (j.left > 0) {
        j.left = Math.max(0, j.left - step * (1 + 0.25 * Math.min(2, p.owned[source] - 1)));
        if (!j.left && d.b && !j.site) this.msg(s, d.name + '建造完成，点击放置', 'ready');
      }
      if (j.left <= 0 && d.b && j.site) this.finishSite(s, j);
      if (j.left <= 0 && !d.b) {
        q.shift();
        const sources = this.own(s, d.from);
        const from = sources.find((a) => a.id === j.sourceId) || sources[0];
        const a = this.spawn(s, j.k, from);
        if (a) this.notify('train', a, j.squad);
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

  // Use the bearing of the order, not screen up. The middle of each
  // rank stays open for a different role, even with a very small squad.
  formation(list, p, focus = null) {
    const orders = new Map();
    for (const t of [0, 1, 2]) {
      const group = list.filter((a) => plane(a.k) === t);
      if (group.length < 2) continue;
      const centerX = group.reduce((n, a) => n + a.x, 0) / group.length;
      const centerY = group.reduce((n, a) => n + a.y, 0) / group.length;
      const angle = Math.atan2(p.y - centerY, p.x - centerX);
      const ux = Math.cos(angle),
        uy = Math.sin(angle);
      const lateral = (a) => (a.y - centerY) * ux - (a.x - centerX) * uy;
      const range = Math.hypot(p.x - centerX, p.y - centerY);
      const pace = Math.min(...group.map((a) => D[a.k].speed));
      const convoy = t === 1 && group.some(isFieldSupport);
      const local = (t === 0 || convoy) && group.every((a) => Math.hypot(a.x - centerX, a.y - centerY) < 780);
      const bridge = local && t === 0 && this.formationBridge({ x: centerX, y: centerY }, p);
      const roles = { armor: [], flank: [], cover: [], medical: [], recovery: [], guns: [], support: [] };
      for (const a of group) roles[formationRole(a)].push(a);
      const gap = t ? Math.max(...group.map((a) => D[a.k].r * 2.7)) : 66;
      // Keep patrol boats within reach even when a cruiser occupies the middle rank.
      const rowGap = convoy ? gap * 0.84 : gap;
      const mixed = Object.values(roles).filter((row) => row.length).length > 1;
      const frontRange = Math.min(245, ...group.filter((a) => D[a.k].damage).map((a) => D[a.k].range - 56));
      const width = Math.min(6, Math.ceil(Math.sqrt(group.length * 1.55)));
      const armorWidth = Math.min(roles.armor.length, width);
      const places = [];
      function row(units, role, front, spacing = gap) {
        const cols = Math.min(width, units.length);
        for (let offset = 0; offset < units.length; offset += cols) {
          const line = units.slice(offset, offset + cols).sort((a, b) => lateral(a) - lateral(b));
          for (const [i, a] of line.entries()) {
            places.push({
              a,
              role: role || formationRole(a),
              side: (i - (line.length - 1) / 2) * spacing,
              depth: front - Math.floor(offset / cols) * gap,
            });
          }
        }
      }
      // Keep the guns behind escorts. Infantry fill the two shoulders,
      // rather than occupying the same lane as the advancing armor.
      let rear = 0;
      if (roles.armor.length) {
        row(roles.armor, 'armor', 0);
        rear = -Math.ceil(roles.armor.length / width) * gap;
      }
      if (armorWidth && roles.flank.length) {
        const wings = roles.flank.sort((a, b) => lateral(a) - lateral(b));
        const spread = ((armorWidth + 1) * gap) / 2;
        const lanes = Math.min(3, Math.ceil(wings.length / 6));
        for (const [i, a] of wings.entries()) {
          const j = Math.min(i, wings.length - 1 - i),
            col = j % lanes;
          const direction = i < wings.length / 2 ? -1 : 1;
          places.push({
            a,
            role: 'flank',
            side: direction * (spread + col * 52),
            depth: -30 - Math.floor(j / lanes) * 56,
          });
        }
      } else if (roles.flank.length) {
        row(roles.flank, 'flank', 0, t ? gap : 54);
        rear = -Math.ceil(roles.flank.length / width) * rowGap;
      }
      if (roles.cover.length) {
        row(roles.cover, 'cover', rear - (rear ? 18 : 0));
        rear -= Math.ceil(roles.cover.length / width) * gap + 18;
      }
      const crews = [...roles.recovery, ...roles.medical];
      if (t === 0 && crews.length) {
        // One shared rank keeps both support types close to the front.
        row(crews, null, rear);
        rear -= Math.ceil(crews.length / width) * gap;
      }
      if (roles.guns.length) {
        const spacing = convoy ? 0 : 64;
        row(roles.guns, 'guns', rear - (rear ? spacing : 0));
        rear -= Math.ceil(roles.guns.length / width) * rowGap + spacing;
      }
      // Even a fleet made entirely of long-range guns needs the tender astern.
      if (t === 1 && crews.length) row(crews, null, rear);
      row(roles.support, 'support', rear);
      const mid = (Math.min(...places.map((v) => v.depth)) + Math.max(...places.map((v) => v.depth))) / 2;
      const delay = Math.min(
        2,
        Math.max(
          0,
          ...places.map(
            ({ a, depth }) => (depth - mid - (a.x - centerX) * ux - (a.y - centerY) * uy) / D[a.k].speed
          )
        )
      );
      const taken = [];
      for (const { a, role, side, depth } of places) {
        const forward = depth - mid;
        let dx = ux * forward - uy * side,
          dy = uy * forward + ux * side;
        const lane = { ux, uy, side, role, frontRange: mixed && !t ? frontRange : 0 };
        if (focus) ({ dx, dy } = this.firingOffset(a, focus, lane));
        const spot = this.openSlot(a, { x: p.x + dx, y: p.y + dy }, taken, focus);
        taken.push({ ...spot, r: D[a.k].r });
        const slot = { role, dx: spot.x - p.x, dy: spot.y - p.y };
        if (bridge) {
          const margin = bridge.w / 2 - CELL;
          slot.via = {
            x: bridge.x + clamp(-bridge.direction * side, -margin, margin),
            y: bridge.y,
            direction: bridge.direction,
          };
        }
        if (!focus && !t && mixed && D[a.k].damage) slot.lane = lane;
        if (local && mixed && range > 380) {
          // First spread into lanes on open ground. At bridges the pathfinder
          // can still funnel a column and restore its ranks on the far bank.
          const lead = Math.min(range * 0.4, 320);
          const entry = {
            x: centerX + ux * (lead + forward) - uy * side,
            y: centerY + uy * (lead + forward) + ux * side,
          };
          if (
            entry.x > 24 &&
            entry.y > 24 &&
            entry.x < W - 24 &&
            entry.y < H - 24 &&
            this.world.line(t, a, entry) &&
            (!focus || dist(entry, p) > this.reach(a, focus))
          )
            slot.entry = entry;
          slot.pace = pace;
          slot.start = this.time + delay;
          slot.distance = range + (focus ? slot.dx * ux + slot.dy * uy - forward : 0);
        }
        orders.set(a, { ...spot, slot });
      }
    }
    return orders;
  }
  // Both a deliberate attack and contact on the march use the same arc.
  // Armor screens the shortest-ranged weapon. Keep AA and guns further back.
  firingOffset(a, target, { role, side, ux, uy, frontRange }) {
    const reach = this.reach(a, target);
    const radius =
      role === 'armor' && frontRange
        ? Math.min(reach - 14, frontRange + D[target.k].r)
        : reach - Math.max(14, reach * 0.055);
    const angle = Math.atan2(side, radius * 0.92);
    const back = radius * Math.cos(angle),
      lateral = radius * Math.sin(angle);
    return { dx: -ux * back - uy * lateral, dy: -uy * back + ux * lateral };
  }
  firingPost(a, target) {
    const lane = a.order?.slot?.lane;
    if (!lane || isFlying(target) || (target.x - a.x) * lane.ux + (target.y - a.y) * lane.uy < 0) return null;
    const { dx, dy } = this.firingOffset(a, target, lane);
    const post = { x: target.x + dx, y: target.y + dy };
    if (post.x < 25 || post.y < 25 || post.x > W - 25 || post.y > H - 25 || !this.world.line(0, a, post))
      return null;
    return post;
  }
  // A line is sampled by distance, not by the number or speed of pointer events.
  // Keep the preview and the orders on precisely the same reachable cells.
  lineFormation(units, stroke) {
    const w = this.world, ranks = new Map();
    const army = units.filter(canDrawRank);
    if (army.length < 2 || stroke.length < 2) return ranks;
    const domain = rankDomain(army);
    const group = army.filter(a => plane(a.k) === domain);
    if (group.length < 2) return ranks;
    const first = stroke[0], last = stroke[stroke.length - 1];
    const lengths = [0], path = [first];
    for (const v of stroke.slice(1)) {
      const i = path.length - 1, delta = dist(path[i], v);
      if (delta < 1) continue;
      lengths.push(lengths[i] + delta);
      path.push(v);
    }
    let length = lengths[lengths.length - 1];
    if (length < 35) return ranks;
    const loop = length > 215 && dist(first, last) < Math.min(105, length * 0.15);
    if (loop && dist(first, last) > 0) {
      length += dist(first, last);
      path.push(first);
      lengths.push(length);
    }
    function at(s) {
      s = loop ? (s + length) % length : clamp(s, 0, length);
      let i = 1;
      while (i < lengths.length - 1 && lengths[i] < s) i++;
      const a = path[i - 1], b = path[i], t = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    const avg = (points, key) => points.reduce((s, a) => s + a[key], 0) / points.length;
    const origin = { x: avg(group, 'x'), y: avg(group, 'y') }, mid = at(length / 2);
    const close = group.every(a => dist(a, origin) < 780);
    const bridge = !domain && close && this.formationBridge(origin, mid);
    const pace = Math.min(...group.map(a => D[a.k].speed));
    const gap = Math.max(55, ...group.map(a => D[a.k].r * 2.4 + 12));
    const axis = Math.atan2(last.y - first.y, last.x - first.x);
    const dx = Math.cos(axis), dy = Math.sin(axis);
    // Reversing the stroke shouldn't put the guns ahead of the armor.
    const side = (a) => (a.x - origin.x) * dx + (a.y - origin.y) * dy;
    const normal = (mid.y - origin.y) * dx - (mid.x - origin.x) * dy;
    let area = 0;
    for (let i = 1; i < path.length; i++)
      area += path[i - 1].x * path[i].y - path[i].x * path[i - 1].y;
    const sign = loop ? Math.sign(area) || 1 : Math.sign(normal) || (dx < 0 ? -1 : 1);
    const bySide = (a, b) => side(a) - side(b) || a.id - b.id;
    const filter = (...roles) => group.filter(a => roles.includes(formationRole(a))).sort(bySide);
    const armor = filter('armor'), flank = filter('flank');
    const half = Math.ceil(flank.length / 2);
    const rows = [[...flank.slice(0, half), ...armor, ...flank.slice(half)],
      filter('cover'), filter('medical', 'recovery'), filter('guns')].filter(row => row.length);
    const taken = [];
    let depth = 0;
    for (const row of rows) {
      const cols = Math.max(1, Math.floor(length / gap) + (loop ? 0 : 1));
      for (let j = 0; j < row.length; j += cols) {
        const members = row.slice(j, j + cols);
        const n = members.length;
        // Keep smaller support ranks centered within the main defensive line.
        const span = loop || !depth ? length : Math.min(length, gap * 2.4 * (n - 1));
        for (const [i, a] of members.entries()) {
          // Stagger isolated rear units so a line viewed from above doesn't
          // hide the medic or the gunner behind the neighboring vehicle.
          const stagger = depth && !loop ? (Math.round(depth / gap) % 2 ? -1 : 1) * Math.min(gap * 0.52, length * 0.16) : 0;
          const s = n === 1 ? length / 2 + stagger * sign : (length - span) / 2 + span * i / (loop ? n : n - 1);
          const here = at(s), before = at(s - 28), after = at(s + 28);
          const tangent = Math.atan2(after.y - before.y, after.x - before.x);
          const ux = -Math.sin(tangent) * sign, uy = Math.cos(tangent) * sign;
          const desired = { x: here.x - ux * depth, y: here.y - uy * depth };
          const region = w.regionAt(domain, w.nearest(domain, a));
          const rawCell = ix(desired.x, desired.y);
          if (!region || (w.free(domain, rawCell) && w.regionAt(domain, rawCell) !== region)) continue;
          const spot = this.openSlot(a, desired, taken, null, region);
          if (!spot) continue;
          taken.push({ ...spot, r: D[a.k].r });
          const slot = { role: formationRole(a), post: true, ux, uy, dx: spot.x - mid.x, dy: spot.y - mid.y };
          if (close) Object.assign(slot, { pace, distance: dist(a, spot), start: this.time });
          if (bridge) {
            const edge = Math.max(0, bridge.w / 2 - CELL);
            slot.via = { x: bridge.x + clamp(spot.x - mid.x, -edge, edge),
              y: bridge.y, direction: bridge.direction };
          }
          ranks.set(a, { ...spot, slot });
        }
        depth += gap;
      }
    }
    return ranks;
  }
  deployLine(ranks) {
    if (ranks.size < 2) return 0;
    // Stagger the first route lookup by at most a few simulation ticks.
    // All units receive the command immediately, even during tactical pause.
    let index = 0;
    for (const { slot } of ranks.values()) slot.depart = this.time + STEP * Math.floor(index++ / 8);
    return this.command([...ranks.keys()], null, 'march', null, ranks);
  }
  occupyPost(a, o, dt) {
    // Keep shooting while taking position, without chasing a contact off the line.
    if (isFieldSupport(a)) this.treat(a, null, false, null);
    else if (D[a.k].damage && a.cool <= 0 && (a.id + this.tickID) % 3 === 0) {
      const enemy = this.acquire(a);
      if (enemy && dist(a, enemy) <= this.reach(a, enemy) && this.clearShot(a, enemy)) {
        a.dir = Math.atan2(enemy.y - a.y, enemy.x - a.x);
        this.fire(a, enemy);
      }
    }
    if (this.time <= o.slot.depart || !this.followFormation(a, o, dt)) return;
    a.hold = true;
    a.dir = Math.atan2(o.slot.uy, o.slot.ux);
    a.order = a.goal = null;
    a.route = [];
  }
  openSlot(a, desired, taken, focus, region = 0) {
    const domain = plane(a.k),
      r = D[a.k].r;
    // Resolve overlapping ranks, shorelines, buildings and map edges once,
    // without performing an additional long route search per soldier.
    for (let i = 0; i < 90; i++) {
      const radius = Math.sqrt(i) * 31;
      const point = {
        x: clamp(desired.x + Math.cos(i * 2.4) * radius, 25, W - 25),
        y: clamp(desired.y + Math.sin(i * 2.4) * radius, 25, H - 25),
      };
      if (!this.world.free(domain, ix(point.x, point.y))) continue;
      if (region && this.world.regionAt(domain, ix(point.x, point.y)) !== region) continue;
      if (focus && dist(point, focus) > this.reach(a, focus) - 10) continue;
      if (!taken.some((b) => between(b, point) < (r + b.r + 10) ** 2)) return point;
    }
    return region ? null : center(this.world.nearest(domain, desired));
  }
  command(units, p, mode = 'move', target = null, ranks = null) {
    if (mode === 'escort') {
      if (!target || this.alive(target.id) !== target) return 0;
      units = units.filter((a) => canAssist(a, target));
    }
    if (mode === 'capture') {
      if (!target || !D[target.k]?.b || this.alive(target.id) !== target) return 0;
      units = units.filter((a) => a.k === 'engineer' && a.hp > 0 && this.alive(a.id) === a);
      if (target.k === 'oil') {
        const team = units[0]?.s;
        if (!units.length || target.s === team || this.assignedEngineer(team, target)) return 0;
        const free = units.filter((a) => a.order?.kind !== 'capture');
        const pool = free.length ? free : units;
        units = [pool.reduce((a, b) => (between(a, target) <= between(b, target) ? a : b))];
      } else units = units.filter((a) => a.s === target.s && target.hp < target.max);
    }
    const moving = mode === 'move' || mode === 'march';
    const combatMove = moving && units.some(isArmy);
    const list = units.filter((a) => !D[a.k].b && a.hp > 0 && !(combatMove && a.k === 'miner'));
    const regular = list.filter((a) => !isFixedWing(a));
    const focus = mode === 'attack' && target;
    const eligible = focus ? regular.filter((a) => this.canFire(a, focus)) : regular;
    const slots = ranks || ((moving || focus) && eligible.length > 1 ? this.formation(eligible, focus || p, focus) : null);
    let count = 0;
    for (const a of list) {
      if (isFixedWing(a)) {
        // A group advance must not pull assigned air cover off station.
        if (regular.length && (mode === 'march' || mode === 'hold')) continue;
        if (this.flightOrder(a, p, mode, target)) count++;
        continue;
      }
      if (a.k === 'heli' && mode === 'return') {
        if (!this.homeAirfield(a)) continue;
        a.order = a.guard = null;
        a.victim = 0;
        a.hold = false;
        delete a.defending;
        if (!isParked(a)) a.flight = 'return';
        count++;
        continue;
      }
      if (mode === 'patrol' || mode === 'return' || mode === 'bomb' || a.flight === 'stranded') continue;
      // Never charge harmlessly at an airborne target or drag a miner into a firefight.
      const support = isFieldSupport(a);
      const column =
        support && (focus || mode === 'march')
          ? eligible.filter((u) => plane(u.k) === plane(a.k) && D[u.k].damage)
          : null;
      const escorts = support && focus ? column.filter((u) => canAssist(a, u)) : null;
      const cover = escorts?.length;
      if (mode === 'attack' && !cover && (!target || !this.canFire(a, target))) continue;
      if (mode === 'mine' && a.k !== 'miner') continue;
      if (mode === 'hold' && !isArmy(a)) continue;
      if (a.k === 'heli' && (a.flight === 'return' || (isParked(a) && (moving || mode === 'attack')))) {
        this.takeoff(a);
        delete a.flight;
      }
      count++;
      delete a.defending;
      if (a.k === 'engineer' && a.order?.kind === 'capture') this.moveAway(a);
      a.hold = mode === 'hold';
      a.guard = null;
      a.regroupUntil = 0;
      a.order = null;
      a.victim = 0;
      if (support) {
        a.patient = a.tending = 0;
        a.healing = false;
      }
      a.route = [];
      delete a.goal;
      if (a.k === 'miner') {
        this.world.hauls.delete(a);
        delete a.mineIssue;
        delete a.trafficPriorityUntil;
      }
      if (cover || mode === 'escort') {
        // A focus order attaches support to allies, never to an enemy.
        const lead = cover
          ? escorts.reduce((b, c) => (this.escortRank(a, b) <= this.escortRank(a, c) ? b : c))
          : target;
        a.order = { kind: 'escort', id: lead.id, x: lead.x, y: lead.y };
        if (cover) a.order.squad = escorts.map((u) => u.id);
      } else if (mode === 'mine' || (mode === 'stop' && a.k === 'miner')) {
        a.ore = mode === 'mine' ? target.id : null;
        a.pinOre = a.ore;
        a.returning = mode === 'mine' ? a.cargo >= 480 : !!a.cargo;
      } else if (mode !== 'stop' && mode !== 'hold') {
        const dest = slots?.get(a) || p;
        a.order = {
          kind: mode,
          x: clamp(dest.x, 25, W - 25),
          y: clamp(dest.y, 25, H - 25),
          id: target?.id,
        };
        if (dest.slot && mode !== 'move') a.order.slot = dest.slot;
        if (mode === 'march' && column?.length) a.order.squad = column.map((u) => u.id);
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
    this.flushAirRepair(a);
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
      const busy = this.a.filter((u) => u !== a && u.hp > 0 && D[u.k].air && u.pad);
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
    a.refill = isFixedWing(a) && a.ammo < payload(a) ? (a.k === 'jet' ? BOMBER_REFILL : FIGHTER_REFILL) : 0;
    a.flight = a.refill ? 'resupply' : 'ready';
    if (!a.refill && a.patrol && a.hp >= a.max) {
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
  flushAirRepair(a) {
    if (!a.airGain) return;
    this.notify('heal', { k: a.k, s: a.s, x: a.x, y: a.y, id: a.id, amount: a.airGain });
    delete a.airGain;
  }
  serviceAircraft(a, dt) {
    if (!statPower(this.p[a.s])) return;
    if (isAirRepairing(a)) {
      const amount = Math.min(a.max - a.hp, AIRFIELD_REPAIR * dt);
      a.hp += amount;
      a.airGain = (a.airGain || 0) + amount;
      if (a.hp >= a.max || a.airGain >= AIRFIELD_REPAIR - 1e-6) this.flushAirRepair(a);
    }
    if (a.flight === 'resupply') {
      a.refill = Math.max(0, a.refill - dt);
      if (a.refill < 1e-6) {
        a.refill = 0;
        a.ammo = payload(a);
        a.flight = 'ready';
      }
    }
    // Pilots may launch manually once rearmed. Unattended patrols wait for full repairs.
    if (a.flight === 'ready' && a.patrol && a.hp >= a.max) {
      this.takeoff(a);
      a.flight = 'patrol';
    }
  }
  flyAircraft(a, dt) {
    a.cool -= dt;
    const home = this.homeAirfield(a);
    if (isParked(a)) {
      if (home && atAirfieldPad(a)) return this.serviceAircraft(a, dt);
      // Older saves can claim a parked state without a matching apron position.
      a.flight = 'return';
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
  // Economic AI sees the same enemies as the player. Ignore dormant towers,
  // parked aircraft, AA-only weapons and contacts outside the local haul.
  haulThreats(a) {
    const threats = [];
    if (!this.world.roadGrid) return threats;
    for (const e of this.a) {
      if (e.s === a.s || e.s === NEUTRAL || e.hp <= 0 || !D[e.k].damage || isParked(e) ||
          !this.canFire(e, a) || (D[e.k].b && !statPower(this.p[e.s])) ||
          between(a, e) > 2000 ** 2 || !this.visible(e, a.s)) continue;
      threats.push({ id: e.id, x: e.x, y: e.y, r: this.reach(e, a) + 80, danger: true });
    }
    return threats;
  }
  driveObstacles(a, goal) {
    const obstacles = [...(this.world.hauls.get(a)?.threats || [])];
    for (const b of this.a) {
      if (b === a || b.hp <= 0 || b.s !== a.s || plane(b.k) || D[b.k].b) continue;
      if (!b.hold && !(isVehicle(b) && !b.order && !b.guard && !b.moving && b.k !== 'miner')) continue;
      if (between(a, b) < 48 ** 2 || between(goal, b) < 62 ** 2) continue;
      if (Math.abs(b.x - a.x) + Math.abs(b.x - goal.x) > Math.abs(a.x - goal.x) + 500 ||
          Math.abs(b.y - a.y) + Math.abs(b.y - goal.y) > Math.abs(a.y - goal.y) + 500) continue;
      obstacles.push({ x: b.x, y: b.y, r: D[a.k].r + D[b.k].r + 23 });
    }
    return obstacles;
  }
  walk(a, to, dt, range = 9) {
    const type = plane(a.k),
      w = this.world;
    if (dist(a, to) <= range) return true;
    let end = ix(to.x, to.y);
    if (a.goal !== end || !a.route.length || !w.free(type, ix(a.x, a.y))) {
      if (!a.route.length && a.goal === end && a.retry > this.time) return true;
      a.goal = end;
      // Keep existing bridge approaches on maps without a navigation grid.
      const drive = w.roadGrid && type === 0 && !D[a.k].inf && dist(a, to) > 100;
      a.route = w.route(type, a, to, drive ? this.driveObstacles(a, to) : null);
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
    let speed = D[a.k].speed;
    const slot = a.order?.slot;
    if (slot?.pace && !a.guard && !(a.k === 'tender' && a.tending === to.id)) {
      // Slower units never receive a speed bonus. Let a scout or AA escort
      // catch up at full speed after a detour, but prevent it racing ahead.
      const expected = slot.distance - (this.time - slot.start) * slot.pace;
      const lag = dist(a, a.order) - expected;
      if (expected > 0) speed = Math.min(speed, Math.max(slot.pace * 0.44, slot.pace + lag * 0.9));
    }
    if (type === 0) {
      speed *= w.climb(a, v, len);
      if (isVehicle(a) && a.hp < a.max * 0.4) speed *= 0.68 + 0.8 * a.hp / a.max;
    }
    let step = Math.min(speed * dt, len);
    const x = a.x + Math.cos(angle) * step,
      y = a.y + Math.sin(angle) * step;
    // Another unit can nudge us off a previously clear line at a bridge or
    // building corner. Recompute from the new cell before crossing a wall.
    if (type !== 2 && !w.free(type, ix(x, y)) && w.free(type, ix(a.x, a.y))) {
      a.route = [];
      delete a.goal;
      return false;
    }
    const prevX = a.x,
      prevY = a.y;
    a.dir = angle;
    a.x = x;
    a.y = y;
    a.moving = true;
    if (type === 0) this.travel?.(a, prevX, prevY);
    if (len <= step + 0.01) {
      a.route.shift();
      if (!a.route.length) {
        a.retry = this.time + 0.5;
        return true;
      }
    }
    return false;
  }
  planHaul(a, region, avoid) {
    const w = this.world,
      unloading = !!a.returning;
    const threats = this.haulThreats(a);
    const trip = { region, unloading, x: a.x, y: a.y, since: this.time, threats, check: this.time + 1.4 };
    w.hauls.set(a, trip);
    let cost = Infinity,
      available = false;
    const sites = unloading ? this.own(a.s, 'refinery') : this.ores;
    const traffic = new Map();
    if (!unloading)
      for (const b of this.own(a.s, 'miner')) {
        if (b !== a && !b.returning && !b.order) traffic.set(b.ore, (traffic.get(b.ore) || 0) + 1);
      }
    for (const site of sites) {
      if (!unloading && site.q <= 0) continue;
      available = true;
      // Respect a designated vein while reachable. Spread new arrivals
      // across neighboring ore rather than stacking on a single point.
      let score = between(a, site);
      if (!unloading) {
        if (site.id === a.ore) score = -1;
        else if (traffic.get(site.id) >= 2) score += 160 ** 2;
      }
      if (site === avoid) score += 440 ** 2;
      if (unloading || a.pinOre !== site.id) {
        for (const e of threats) {
          if (between(site, e) < e.r ** 2) score += 1550 ** 2;
        }
      }
      if (score >= cost) continue;
      const point = w.servicePoint(a, site, region);
      if (!point) continue;
      trip.site = site;
      trip.point = point;
      cost = score;
    }
    if (!trip.site) {
      a.route = [];
      delete a.goal;
      if (!unloading && a.cargo) {
        a.returning = true;
        return this.planHaul(a, region);
      }
      a.mineIssue = available ? 'blocked' : unloading ? 'refinery' : 'empty';
      trip.retry = this.time + 2;
    } else {
      delete a.mineIssue;
      if (!unloading) {
        a.ore = trip.site.id;
        if (a.ore !== a.pinOre) delete a.pinOre;
      }
      // Old saves and manual orders may carry a route to a different
      // destination, even within the same grid cell.
      if (a.route.length && dist(a.route[a.route.length - 1], trip.point) > 1) {
        a.route = [];
        delete a.goal;
      }
    }
    return trip;
  }
  harvest(a, dt) {
    const w = this.world;
    const region = w.landRegion(w.nearest(0, a));
    let trip = w.hauls.get(a);
    if (
      !trip ||
      trip.region !== region ||
      trip.unloading !== !!a.returning ||
      (!trip.site
        ? this.time >= trip.retry
        : a.returning
        ? trip.site.hp <= 0
        : trip.site.q <= 0 || trip.site.id !== a.ore)
    ) {
      trip = this.planHaul(a, region);
    }
    if (trip.site && this.time >= trip.check) {
      trip.check = this.time + 1.4;
      const threats = this.haulThreats(a);
      if (threats.length !== trip.threats.length ||
          threats.some((e, i) => e.id !== trip.threats[i].id || between(e, trip.threats[i]) > 160 ** 2)) {
        a.route = [];
        delete a.goal;
        trip = this.planHaul(a, region);
      }
    }
    const site = trip.site;
    if (!site) return;
    if (a.returning ? gridDistance(a, site) >= 280 : dist(a, site) > 70) {
      if (between(a, trip) > 32 ** 2) {
        trip.x = a.x;
        trip.y = a.y;
        trip.since = this.time;
      }
      if (this.time - trip.since > 1.8) {
        a.route = [];
        delete a.goal;
        a.trafficPriorityUntil = this.time + 1.5;
        trip = this.planHaul(a, region, site);
      }
      if (trip.point) this.walk(a, trip.point, dt);
      return;
    }
    if (a.returning) {
      const p = this.p[a.s],
        amount = Math.round(a.cargo);
      p.money += amount;
      p.earned += amount;
      this.notify('income', { s: a.s, x: site.x, y: site.y, amount, kind: 'ore' });
      a.returning = false;
      a.cargo = 0;
      a.goal = null;
      a.route = [];
      return;
    }
    a.mining = true;
    a.dir = Math.atan2(site.y - a.y, site.x - a.x);
    const n = Math.min(site.q, dt * (site.gem ? 200 : 121));
    site.q -= n;
    a.cargo = (a.cargo || 0) + n;
    if (a.cargo >= 480 || (!site.q && a.cargo > 250)) {
      a.returning = true;
      a.goal = null;
      a.route = [];
    }
  }
  // One oil order commits one engineer, even when an entire squad is selected.
  assignedEngineer(s, well) {
    return this.a.some(
      (a) =>
        a.s === s && a.hp > 0 && a.k === 'engineer' && a.order?.kind === 'capture' && a.order.id === well.id
    );
  }
  atWell(a, b) {
    return b?.k === 'oil' && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= D.oil.size + 2 * CELL;
  }
  service(a, dt) {
    let order = a.order,
      b = this.alive(order?.id);
    if (order?.kind === 'capture') {
      if (!b || !D[b.k].b || (b.k === 'oil' ? b.s === a.s : b.s !== a.s || b.hp === b.max)) {
        a.order = null;
        this.moveAway(a);
        return;
      }
      if (b.k === 'oil') {
        // Ordinary pathfinding stops outside blocked buildings. Cross the
        // well's footprint at walking speed and transfer ownership on entry.
        if (!this.atWell(a, b)) {
          this.walk(a, b, dt);
          return;
        }
        const distance = dist(a, b);
        const step = D.engineer.speed * dt;
        if (distance > D.oil.r * 0.5 + step) {
          const prevX = a.x,
            prevY = a.y;
          a.dir = Math.atan2(b.y - a.y, b.x - a.x);
          a.x += Math.cos(a.dir) * step;
          a.y += Math.sin(a.dir) * step;
          a.moving = true;
          this.travel?.(a, prevX, prevY);
          return;
        }
        const previous = b.s;
        b.s = a.s;
        a.order = null;
        // Defer removal to normal tick cleanup, bypassing combat death,
        // explosions and kill/loss credit. The next actor still gets its turn.
        a.hp = 0;
        this.recount();
        this.notify('capture', { s: b.s, x: b.x, y: b.y, id: b.id, engineerId: a.id, previous });
        if (b.s === 0) this.msg(0, '工程师已进驻油井 · 每秒收入 +12', 'ready', b);
        else if (previous === 0) this.msg(0, factions[this.p[b.s].c] + '夺取了我方油井', 'alert', b);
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
  // Both ends have a cooldown. Changing orders or rotating crews cannot
  // combine several repairs on one vehicle in the same second.
  treat(a, leader, roaming, squad) {
    const d = D[a.k];
    const reach = roaming ? d.aidRange : d.healRange;
    let patient = null,
      best = -Infinity;
    for (const b of this.a) {
      if (b.hp >= b.max || !canAssist(a, b)) continue;
      const distance = between(a, b);
      if (distance > reach ** 2 || (a.guard && between(a.guard, b) > reach ** 2)) continue;
      if (squad && distance > d.healRange ** 2 && !squad.includes(b.id)) continue;
      if (b.caregiver && b.caregiver !== a.id) {
        const other = this.alive(b.caregiver);
        if (other?.tending === b.id && (other.patient === b.id || distance > d.healRange ** 2)) continue;
      }
      if (!this.world.line(plane(a.k), a, b)) continue;
      const score =
        (b === leader ? 3 : 0) +
        (1 - b.hp / b.max) +
        (distance <= d.healRange ** 2 ? 0.25 : 0) +
        (a.tending === b.id ? 0.08 : 0) -
        (0.04 * distance) / reach ** 2;
      if (score > best) {
        best = score;
        patient = b;
      }
    }
    a.patient = 0;
    a.tending = patient?.id || 0;
    if (!patient) return;
    patient.caregiver = a.id;
    if (between(a, patient) > d.healRange ** 2) return patient;
    a.patient = patient.id;
    a.healing = true;
    a.dir = Math.atan2(patient.y - a.y, patient.x - a.x);
    if (a.cool > 1e-7 || this.time + 1e-7 < patient.aidAfter) return;
    const amount = Math.min(d.healAmount, patient.max - patient.hp);
    patient.hp += amount;
    a.cool = 1;
    patient.aidAfter = this.time + 1;
    this.notify('heal', { k: a.k, s: a.s, x: patient.x, y: patient.y, id: patient.id, medicId: a.id, amount });
  }
  escortRank(a, b) {
    // Stay with the tanks instead of trailing a nearer rear battery.
    const priority = !canAssist(a, b) ? 2 : a.k === 'repairvan' && formationRole(b) !== 'armor' ? 1 : 0;
    return between(a, b) + priority * D[a.k].aidRange ** 2;
  }
  screenedRepair(a, vehicle, gap, dt) {
    // Stay on the side opposite incoming fire, without cutting across a bank.
    const domain = plane(a.k);
    if (!canAssist(a, vehicle) || between(a, vehicle) > D[a.k].aidRange ** 2) return false;
    const targetId = vehicle.order?.kind === 'attack' ? vehicle.order.id : vehicle.victim;
    const dangerId = targetId || (this.time - vehicle.hit < 2 && vehicle.attacker);
    if (!dangerId) return false;
    const threat = this.alive(dangerId);
    if (!threat || isFlying(threat) || !this.visible(threat, a.s)) return false;
    const length = dist(vehicle, threat);
    if (length < 1 || length > this.sight(vehicle) + D[threat.k].r) return false;
    const rear = {
      x: vehicle.x + ((vehicle.x - threat.x) * gap) / length,
      y: vehicle.y + ((vehicle.y - threat.y) * gap) / length,
    };
    if (
      rear.x < 25 ||
      rear.y < 25 ||
      rear.x > W - 25 ||
      rear.y > H - 25 ||
      !this.world.line(domain, a, rear) ||
      !this.world.line(domain, rear, vehicle)
    )
      return false;
    if (dist(a, rear) > 22) this.walk(a, rear, dt, 15);
    return true;
  }
  fieldSupport(a, dt) {
    const d = D[a.k];
    let o = a.order;
    let leader = o?.kind === 'escort' ? this.alive(o.id) : null;
    // A deployed construction vehicle retains its ID but is now a building.
    if (leader && !canAssist(a, leader)) leader = null;
    if (o?.squad && !leader) {
      // If the line has stopped to fight, keep the crews with it. A support
      // slot on the far side of the contact must not send them past the guns.
      let nearest = Infinity;
      let survivors = false;
      for (const b of this.a) {
        if (b.s !== a.s || b.hp <= 0 || !o.squad.includes(b.id)) continue;
        survivors = true;
        if (o.kind === 'march' && !b.victim && this.time - b.fire > 1.8) continue;
        const distance = between(a, b);
        const rank = this.escortRank(a, b);
        if (rank < nearest && (o.kind === 'escort' || distance < d.aidRange ** 2)) {
          nearest = rank;
          leader = b;
        }
      }
      if (!survivors) {
        a.order = o = null;
        a.route = [];
        delete a.goal;
      }
    }
    if (o?.kind === 'escort') {
      if (leader) Object.assign(o, { x: leader.x, y: leader.y, id: leader.id });
      else {
        a.order = o = null;
        a.route = [];
        delete a.goal;
      }
    }
    const roaming = !o && !a.hold && !(this.time < a.regroupUntil);
    const supporting = (leader || a.k === 'tender') && o?.squad;
    const approach = this.treat(a, supporting ? null : leader, roaming || supporting, supporting);
    if (a.hold) return;
    if (leader) {
      // Keep a buffer behind the escort. Heal nearby teammates while moving.
      const toward = approach || leader;
      const gap = a.k === 'tender' ? 168 : a.k === 'repairvan' ? 142 : supporting && D[toward.k].inf ? 90 : 130;
      if (a.k !== 'medic' && this.screenedRepair(a, toward, gap, dt)) return;
      if (dist(a, toward) > gap) this.walk(a, toward, dt, gap - 4);
      else if (!supporting && !this.world.line(plane(a.k), a, leader)) this.walk(a, leader, dt, 28);
      return;
    }
    if (o) {
      // Close gaps in a long moving convoy without leaving it for unrelated ships.
      if (approach && supporting) {
        this.walk(a, approach, dt, d.healRange - 48);
        return;
      }
      if (this.followFormation(a, o, dt)) {
        a.order = null;
        a.route = [];
        delete a.goal;
      }
      return;
    }
    if (approach) {
      a.guard ??= { x: a.x, y: a.y };
      this.walk(a, approach, dt, d.healRange - 4);
    } else if (!a.healing && a.guard && this.walk(a, a.guard, dt, 14)) {
      a.guard = null;
      a.route = [];
      delete a.goal;
    }
  }
  clearShot(a, b) {
    return (
      !this.battlefield ||
      isFlying(a) ||
      isFlying(b) ||
      D[a.k].water ||
      a.k === 'siege' ||
      a.k === 'volley' ||
      this.world.line(0, a, b, true)
    );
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
    if (b.s === 0) this.notify('attacked', b);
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
    const infantry = D[a.k].inf && D[a.k].damage;
    if (D[a.k].b || a.hold || (!infantry && !D[e.k].damage) || this.time < a.regroupUntil) return null;
    const limit = infantry
      ? this.sight(a) + D[e.k].r
      : Math.min(range + (a.order ? 88 : 145), this.sight(a) + D[e.k].r);
    if (distance > limit || (a.guard && between(a.guard, e) > limit ** 2)) return null;
    const fraction = (distance - range + 6) / distance;
    const point = { x: a.x + (e.x - a.x) * fraction, y: a.y + (e.y - a.y) * fraction };
    if (this.world.line(plane(a.k), a, point)) return point;
    if (!infantry) return null;
    // A friendly structure may block the direct approach. Check a few nearby
    // firing positions, never a long path around a bay or over another bridge.
    const start = a.guard || a,
      length = dist(start, e);
    if (length < range) return null;
    const ux = (e.x - start.x) / length,
      uy = (e.y - start.y) / length;
    for (const side of [80, -80, 120, -120, 160, -160, 200, -200]) {
      const alt = { x: start.x + ux * length * 0.42 - uy * side, y: start.y + uy * length * 0.42 + ux * side };
      if (alt.x < 16 || alt.y < 16 || alt.x > W - 16 || alt.y > H - 16 || !this.world.line(0, a, alt)) continue;
      const remain = dist(alt, e),
        scale = Math.min(1, (range - 6) / remain);
      const shot = { x: e.x + (alt.x - e.x) * scale, y: e.y + (alt.y - e.y) * scale };
      if (this.world.line(0, alt, shot)) return alt;
    }
    return null;
  }
  acquire(a) {
    let target = null,
      best = -Infinity;
    for (const e of this.a) {
      if (!this.canFire(a, e)) continue;
      const d = D[e.k],
        range = this.reach(a, e),
        sq = between(a, e);
      const radius = D[a.k].inf ? Math.max(range, this.sight(a) + d.r) : range + 145;
      if (sq > radius ** 2 || !this.clearShot(a, e)) continue;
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
    if (p.c === 1 && p.up[2] && isFlying(a) && this.time - a.hit > 4) a.hp = Math.min(a.hp + dt * 15, a.max);
    if (isFixedWing(a) || (a.k === 'heli' && (a.flight === 'return' || isParked(a))))
      return this.flyAircraft(a, dt);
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
    if (o?.slot?.post) return this.occupyPost(a, o, dt);
    if (d.healRange) return this.fieldSupport(a, dt);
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
        if ((this.tickID + a.id) % (d.inf ? 2 : 4) === 0 || (a.victim && a.cool <= 0 && a.cool > -dt))
          target = this.acquire(a);
        else if (a.victim) {
          const previous = this.alive(a.victim);
          if (previous && this.canFire(a, previous) && this.clearShot(a, previous)) target = previous;
        }
      }
      if (target) {
        const range = this.reach(a, target),
          distance = dist(a, target);
        const slot = o?.kind === 'attack' && o.slot;
        if (slot) {
          o.x = clamp(target.x + slot.dx, 25, W - 25);
          o.y = clamp(target.y + slot.dy, 25, H - 25);
        }
        if (distance <= range && !this.clearShot(a, target)) {
          a.victim = 0;
          if (o?.kind === 'attack' && !d.b) this.walk(a, target, dt);
          return;
        }
        if (distance <= range) {
          a.dir = Math.atan2(target.y - a.y, target.x - a.x);
          if (a.cool <= 0) this.fire(a, target);
          else if (o?.slot) {
            // Continue into a free firing lane between salvos.
            const post = slot ? o : this.firingPost(a, target);
            if (post && dist(a, post) > 12 && (!slot || this.world.line(plane(a.k), a, post))) {
              const facing = a.dir;
              this.walk(a, post, dt);
              a.dir = facing;
            }
          }
          return;
        }
        if (o?.kind === 'attack') {
          if (slot && this.world.free(plane(a.k), ix(o.x, o.y))) this.followFormation(a, o, dt);
          else this.walk(a, target, dt);
          return;
        }
        const point = this.intercept(a, target, range, distance);
        if (point) {
          if (!a.guard) a.guard = { x: a.x, y: a.y };
          this.walk(a, this.firingPost(a, target) || point, dt, 2);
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
    if (o && !d.b && this.followFormation(a, o, dt)) {
      a.order = null;
      a.goal = null;
    }
  }
  followFormation(a, o, dt) {
    const slot = o.slot;
    if (slot?.entry) {
      if (
        dist(a, o) > dist(slot.entry, o) + 24 &&
        this.time - slot.start < 6 &&
        this.world.line(plane(a.k), a, slot.entry) &&
        !this.walk(a, slot.entry, dt, 18)
      )
        return false;
      delete slot.entry;
      a.route = [];
      delete a.goal;
    }
    if (slot?.via) {
      // Release the lane near midspan, before a convoy can pile up on one
      // waypoint. Drop it sooner if a moving target has come back across.
      const via = slot.via;
      if ((o.y - via.y) * via.direction > 0 && !this.walk(a, via, dt, 3 * CELL)) return false;
      delete slot.via;
      a.route = [];
      delete a.goal;
    }
    return this.walk(a, o, dt);
  }
  formationBridge(origin, target) {
    const map = this.world.map;
    if (!map.bridges.length) return null;
    const bank = (p) => {
      const i = clamp(Math.round(p.x), 0, W - 1);
      return p.y < 2 * map.top[i] ? -1 : p.y > 2 * map.bottom[i] ? 1 : 0;
    };
    const direction = bank(target);
    if (bank(origin) * direction !== -1) return null;
    // Choose once for the whole squad. Independent paths at the watershed
    // between two bridges can otherwise separate neighboring soldiers by a river.
    let best = Infinity;
    let bridge = null;
    for (const { x, w } of map.bridges) {
      const i = Math.round(x);
      const midpoint = { x, y: map.top[i] + map.bottom[i] };
      const cost = dist(origin, midpoint) + dist(midpoint, target);
      if (cost < best) {
        best = cost;
        bridge = { ...midpoint, w, direction };
      }
    }
    return bridge;
  }
  separate() {
    const cells = new Map(),
      stride = Math.ceil(W / 96) + 2;
    for (let a of this.a) {
      if (D[a.k].b || a.hp <= 0 || isParked(a)) continue;
      const t = plane(a.k);
      let key = Math.floor(a.x / 96) + Math.floor(a.y / 96) * stride;
      for (let j = -1; j <= 1; j++)
        for (let l = -1; l <= 1; l++) {
          let line = cells.get(key + l + j * stride);
          if (!line) continue;
          for (let b of line) {
            if (plane(b.k) !== t) continue;
            let min = (D[a.k].r + D[b.k].r) * (a.s === b.s && !a.moving && !b.moving ? 1.16 : 0.96),
              dx = a.x - b.x,
              dy = a.y - b.y;
            // A unit may have parked in a lane after the convoy departed.
            // Reuse the neighbor grid to reconsider that segment before contact.
            if (!t && this.world.roadGrid && a.s === b.s && a.moving !== b.moving) {
              const car = a.moving ? a : b, parked = a.moving ? b : a;
              if (isVehicle(car) && parked.hold && car.route.length &&
                  dx * dx + dy * dy < (min + 27) ** 2 &&
                  (this.world.detours.get(car) || 0) <= this.time) {
                const next = car.route[0];
                const vx = next.x - car.x, vy = next.y - car.y;
                if (vx * (parked.x - car.x) + vy * (parked.y - car.y) > 0 &&
                    between(car, car.route[car.route.length - 1]) > 112 ** 2) {
                  car.route = [];
                  delete car.goal;
                  this.world.detours.set(car, this.time + 1.5);
                }
              }
            }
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
              // After a standstill let one loaded/approaching truck squeeze
              // through friendly traffic. Terrain and enemy collisions remain.
              if (a.s === b.s && u.trafficPriorityUntil > this.time) continue;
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
      const engineer =
        turn % 4 === 1 &&
        this.time >= (ai.engineerAfter || 0) &&
        !p.owned.engineer &&
        this.a.some((a) => a.k === 'oil' && a.s !== s);
      // Only recruit medical support after the opening wave. It replaces a
      // normal paid infantry order and counts toward both army and wave caps.
      const medic = ai.n > 0 && !p.owned.medic && army.filter((a) => D[a.k].inf && D[a.k].damage).length >= 2;
      const infantry = engineer ? 'engineer' : medic ? 'medic' : turn % 2 === 1 ? 'rocket' : 'rifle';
      // Advance the armor mix only on successful vehicle purchases. Infantry
      // and aircraft orders must not skip another country's specialty.
      const armor = [n.special, 'tank', 'flakcar', n.special, 'siege', 'tank'];
      const vehicle = armor[(ai.motor || 0) % armor.length];
      // Use a regular factory slot, after the first wave, for an existing armored force.
      // Reserve enough to replace a tank and don't divert the last factory
      // order into a support vehicle once the mines have run dry.
      // Beginner commanders keep their smaller combat budget for fighting units.
      const recovery =
        diff > 0 &&
        ai.n > 0 &&
        !p.owned.repairvan &&
        (p.owned.tank || p.owned.heavy) &&
        p.money >= costs(c, 'repairvan') + costs(c, 'tank') &&
        army.filter((a) => isVehicle(a) && D[a.k].damage && dist(a, hq) < 1250).length >= 3;
      let support = D[n.special].tab === 4 && (this.world.naval || !D[n.special].water) ? n.special : 'heli';
      // Keep berths for bombers while the US research lab is under construction.
      if (c === 1 && !p.owned.lab) support = (p.owned.heli || 0) + (p.owned.fighter || 0) < 2 ? 'heli' : 'boat';
      if (c === 3 && p.owned.ship >= 2 && !(p.owned.frigate >= 2)) support = 'frigate';
      // Spend one of the regular naval orders and a fleet slot on repairs.
      if (
        diff > 0 &&
        ai.n > 0 &&
        shipsInService >= 2 &&
        !p.owned.tender &&
        p.money >= costs(c, 'tender') + costs(c, 'boat') &&
        (D[support].water || this.prerequisite(s, support))
      )
        support = 'tender';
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
        3: recovery ? ['repairvan'] : D[vehicle].tab === 3 ? [vehicle, 'tank'] : ['tank'],
        4: support === 'boat' ? ['boat'] : [support, 'boat'],
      };
      for (const slot of new Set([priority, 3, 2, 4])) {
        if (q[slot].length || (slot === 3 && !p.owned.miner)) continue;
        if (choices[slot].some(enlist)) {
          // A new paid engineer is needed after entry. Space these orders
          // apart even if the previous engineer just reached a well.
          if (slot === 2 && engineer) ai.engineerAfter = this.time + 90;
          if (slot === 3 && !recovery) ai.motor = (ai.motor || 0) + 1;
          break;
        }
      }
    }
    for (let e of this.own(s, 'engineer')) {
      if (e.order) continue;
      const o = this.a
        .filter((a) => a.k === 'oil' && a.s !== s && !this.assignedEngineer(s, a))
        .sort((a, b) => between(a, e) - between(b, e))[0];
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
    const ground = available.filter((a) => !D[a.k].air && !D[a.k].water && !isFieldSupport(a));
    const aircraft = available.filter((a) => a.k === 'jet' && a.flight === 'ready');
    const helicopters = available.filter((a) => a.k === 'heli');
    const ships = available.filter((a) => isVessel(a) && D[a.k].damage);
    // Open with a scouting force. Siege weapons, aircraft and fleets only
    // join later waves and use the same budget as the ground column.
    const advanceGuard = ground.filter((a) => ['rifle', 'rocket', 'scout', 'flakcar', 'tank'].includes(a.k));
    if (!stage) advanceGuard.sort((a, b) => Number(!D[a.k].inf) - Number(!D[b.k].inf));
    const wing = stage ? [...aircraft, ...helicopters].slice(0, Math.min(stage, 3)) : [];
    const fleet = stage ? ships.slice(0, Math.min(stage, 2)) : [];
    const tender = available.find((a) => a.k === 'tender');
    if (stage >= 2 && tender && fleet.length && fleet.length + wing.length < limit) fleet.push(tender);
    const group = (stage ? ground : advanceGuard).slice(0, limit - wing.length - fleet.length);
    const medic = available.find((a) => a.k === 'medic');
    if (stage && medic && group.some((a) => D[a.k].inf) && group.length + wing.length + fleet.length < limit)
      group.push(medic);
    const van = available.find((a) => a.k === 'repairvan');
    if (stage && van && group.some(isVehicle) && group.length + wing.length + fleet.length < limit)
      group.push(van);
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
    if (fleet.length) {
      const v = this.world.map;
      const x = Math.round(raid.x);
      const point = v.atlas
        ? this.world.harbor(this.own(target, 'dock')[0] || raid)
        : { x: raid.x, y: raid.y > v.top[x] + v.bottom[x] ? v.bottom[x] * 2 - 60 : v.top[x] * 2 + 60 };
      if (fleet.includes(tender)) this.command(fleet, point, 'march');
      else for (const a of fleet) this.command([a], point, 'march');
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
