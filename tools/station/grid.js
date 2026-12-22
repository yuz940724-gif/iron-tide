// Generation is a sustained rate. Each active production line adds to the
// load, irrespective of queue length and the device's frame rate.
D.hq.power = 0;
D.power.info = '供电 185。缺电会停止建造、生产、研究、矿石结算、机场补给与固定防御。';
const workDraw = [10, 10, 15, 25, 30];
const labDraw = 25;
function loadFor(k) {
  return k === 'power' ? 0 : workDraw[D[k].tab] || 0;
}
function needsCapacity(p, k) {
  return k !== 'power' && D[k].b && p.idle - D[k].power > p.out;
}
// Reserve new buildings at their permanent draw, replacing their current
// construction draw. Do not count a future generator as live supply.
function spareCapacity(p) {
  let spare = p.out - p.idle - (p.study && p.owned.lab ? labDraw : 0);
  for (let i = 0; i < p.queues.length; i++) {
    const q = p.queues[i];
    if (i < 2) {
      for (const job of q) spare += D[job.k].power;
    } else if (q.length) spare -= loadFor(q[0].k);
  }
  return spare;
}
function gridLoad(p) {
  p.pendingLoad = 0;
  let draw = p.study && p.owned.lab ? labDraw : 0;
  for (const q of p.queues) {
    const j = q[0];
    if (j && needsCapacity(p, j.k)) {
      p.pendingLoad = Math.max(p.pendingLoad, p.idle - D[j.k].power - p.out);
      continue;
    }
    if (j?.left > 0 && p.owned[D[j.k].b ? 'hq' : D[j.k].from] && (!D[j.k].b || p.owned.power))
      draw += loadFor(j.k);
  }
  p.work = draw;
  p.use = p.idle + draw;
}
function restartNeeded(p) {
  return !!p.owned.hq && (!statPower(p) || p.pendingLoad > 0);
}
class Match extends SharedMatch {
  recount() {
    super.recount();
    for (const p of this.p) {
      p.idle = p.use;
      if (p.out) p.hadPower = true;
      gridLoad(p);
    }
  }
  orderRequirement(s, k) {
    const req = super.orderRequirement(s, k);
    if (req || k === 'power') return req;
    const p = this.p[s],
      d = D[k];
    let missing;
    if (d.b) {
      // Only prior funded generators count. A planned building can reserve
      // capacity but cannot draw any until a real generator is on line.
      missing = Math.max(-d.power, loadFor(k)) - spareCapacity(p);
    } else {
      if (!p.out) return '需要发电站';
      const added = p.queues[d.tab].length ? 0 : loadFor(k);
      missing = added - Math.min(p.out - p.use, spareCapacity(p));
    }
    return missing > 0 ? '缺电 ' + missing : '';
  }
  // A blacked-out base must be able to restart even with no ore income
  // or an occupied construction lane. Salvage takes twice as long; only
  // the actual payment can ever be refunded.
  rescuePrice(s) {
    const p = this.p[s];
    if (!restartNeeded(p) || p.queues[0].some((j) => j.k === 'power')) return null;
    return clamp(Math.floor(p.money), 0, costs(p.c, 'power'));
  }
  enqueue(s, k, sourceId) {
    const p = this.p[s],
      price = k === 'power' ? this.rescuePrice(s) : null;
    if (price !== null && (p.queues[0].length || price < costs(p.c, k))) {
      const left = D.power.time * (price < costs(p.c, k) ? 2 : 1);
      p.queues[0].unshift({ k, cost: price, left, duration: left });
      p.money -= price;
      if (!s) this.notify('order', { k });
    } else if (!super.enqueue(s, k, sourceId)) return false;
    gridLoad(p);
    return true;
  }
  cancelJob(s, j, reason = '') {
    const ok = super.cancelJob(s, j, reason);
    gridLoad(this.p[s]);
    return ok;
  }
  study(s, i) {
    const p = this.p[s];
    if (Math.min(p.out - p.use, spareCapacity(p)) < labDraw) {
      this.msg(s, '研究需要额外 ' + labDraw + ' 电力', 'error');
      return false;
    }
    const ok = super.study(s, i);
    gridLoad(p);
    return ok;
  }
  place(s, k, v) {
    if (k !== 'power' && (!statPower(this.p[s]) || needsCapacity(this.p[s], k))) return false;
    return super.place(s, k, v);
  }
  production(s, dt) {
    const p = this.p[s];
    gridLoad(p);
    if (restartNeeded(p)) {
      const q = p.queues[0],
        i = q.findIndex((j) => j.k === 'power');
      if (i > 0) {
        const [gen] = q.splice(i, 1);
        q.unshift(gen);
        if (gen.site && this.siteError(s, gen, gen.site)) delete gen.site;
        this.world.buildRevision++;
        gridLoad(p);
      }
    }
    super.production(s, dt);
    gridLoad(p);
  }
  computer(s, ai = this.ais[s]) {
    const p = this.p[s];
    if (!p.eliminated && this.time >= ai.next && restartNeeded(p) && p.idle && this.rescuePrice(s) !== null)
      this.enqueue(s, 'power');
    super.computer(s, ai);
  }
}
