'use strict';
const CELL = 40,
  NX = W / CELL,
  NY = H / CELL,
  N = NX * NY;
const ix = (x, y) => clamp(Math.floor(x / CELL), 0, NX - 1) + NX * clamp(Math.floor(y / CELL), 0, NY - 1);
const center = (i) => ({ x: (i % NX) * CELL + CELL * 0.5, y: Math.floor(i / NX) * CELL + CELL * 0.5 });
const plane = (k) => (D[k].air ? 2 : D[k].water ? 1 : 0);
// Each cached entry records one cell index. Keep the cache under 4 MiB
// as the battlefield grows, including maps that outgrow 16-bit indices.
const RouteIndex = N < 0xffff ? Uint16Array : Uint32Array;
const NO_ROUTE = RouteIndex === Uint16Array ? 0xffff : 0xffffffff;
const MAX_FIELDS = Math.max(1, Math.floor((4 * 1024 ** 2) / (N * RouteIndex.BYTES_PER_ELEMENT)));
const dirs = [1, -1, NX, -NX, NX + 1, NX - 1, -NX + 1, -NX - 1];
// Routing uses a shared reverse breadth-first field for each target cell.
// Within one order the whole formation can share the bridge crossing.
class World {
  constructor(map) {
    this.map = map;
    this.mask = [new Uint8Array(N), new Uint8Array(N)];
    this.paths = new Map();
    this.list = new RouteIndex(N);
    this.exits = [new Uint8Array(N), new Uint8Array(N)];
    for (let i = 0; i < N; i++) {
      const p = center(i),
        v = landInfo(map, p.x, p.y);
      this.mask[0][i] = !v.wet || v.bridge;
      this.mask[1][i] = v.wet;
    }
    this.blocks = new Uint8Array(N);
    this.refresh([]);
  }
  refresh(army) {
    this.paths.clear();
    this.blocks.fill(0);
    for (let a of army)
      if (D[a.k].b && a.hp > 0) {
        const r = D[a.k].size + 48;
        for (let i = Math.floor((a.x - r) / CELL); i <= Math.floor((a.x + r) / CELL); i++)
          for (let j = Math.floor((a.y - r) / CELL); j <= Math.floor((a.y + r) / CELL); j++) {
            if (i < 0 || i >= NX || j < 0 || j >= NY) continue;
            const p = center(i + j * NX);
            if (inDiamond(p.x, p.y, a, r - 24)) this.blocks[i + j * NX] = 1;
          }
      }
    // Only terrain and buildings impede movement. Test walls and corners
    // once per rebuild instead of repeating those checks for every route.
    for (let t = 0; t < 2; t++) {
      const open = this.list; // Reuse the BFS work buffer until the first query.
      for (let i = 0; i < N; i++) open[i] = this.mask[t][i] && !this.blocks[i] ? 1 : 0;
      for (let i = 0; i < N; i++) {
        if (!open[i]) {
          this.exits[t][i] = 0;
          continue;
        }
        const east = (i + 1) % NX && open[i + 1],
          west = i % NX && open[i - 1],
          south = open[i + NX],
          north = open[i - NX];
        let bits = (east ? 1 : 0) | (west ? 2 : 0) | (south ? 4 : 0) | (north ? 8 : 0);
        if (south && east && open[i + NX + 1]) bits |= 16;
        if (south && west && open[i + NX - 1]) bits |= 32;
        if (north && east && open[i - NX + 1]) bits |= 64;
        if (north && west && open[i - NX - 1]) bits |= 128;
        this.exits[t][i] = bits;
      }
    }
  }
  free(t, i) {
    return t === 2 || (this.mask[t][i] && !this.blocks[i]);
  }
  nearest(t, p, reachable) {
    const i = ix(p.x, p.y);
    if (this.free(t, i) && (!reachable || reachable[i] !== NO_ROUTE)) return i;
    let best = -1,
      cost = Infinity;
    for (let r = 1; r < Math.max(NX, NY); r++) {
      const cx = i % NX,
        cy = Math.floor(i / NX);
      for (let j = -r; j <= r; j++)
        for (let k = 0; k < 4; k++) {
          const u = cx + (k < 2 ? j : k === 2 ? -r : r),
            v = cy + (k >= 2 ? j : k === 0 ? -r : r);
          if (u < 0 || u >= NX || v < 0 || v >= NY) continue;
          let n = u + v * NX;
          if (!this.free(t, n) || (reachable && reachable[n] === NO_ROUTE)) continue;
          const dd = between(p, center(n));
          if (dd < cost) {
            cost = dd;
            best = n;
          }
        }
      if (cost < (r * CELL - 20) ** 2) return best;
    }
    return best >= 0 ? best : i;
  }
  line(t, a, b) {
    if (t === 2) return true;
    const vx = b.x - a.x,
      vy = b.y - a.y,
      sx = Math.sign(vx),
      sy = Math.sign(vy);
    let x = Math.floor(a.x / CELL),
      y = Math.floor(a.y / CELL);
    const tx = Math.floor(b.x / CELL),
      ty = Math.floor(b.y / CELL);
    const dx = vx ? CELL / Math.abs(vx) : Infinity,
      dy = vy ? CELL / Math.abs(vy) : Infinity;
    let mx = vx ? ((x + (vx > 0 ? 1 : 0)) * CELL - a.x) / vx : Infinity;
    let my = vy ? ((y + (vy > 0 ? 1 : 0)) * CELL - a.y) / vy : Infinity;
    while (x !== tx || y !== ty) {
      if (y === ty || (x !== tx && mx < my)) {
        x += sx;
        mx += dx;
      } else {
        y += sy;
        my += dy;
      }
      if (!this.free(t, x + y * NX)) return false;
    }
    return true;
  }
  field(t, end, from = -1) {
    const key = end + t * N;
    // A local detour (e.g. around the refinery) only needs a small part
    // of the field. Rebuild if another unit lies outside that explored area.
    const cached = this.paths.get(key);
    if (cached && (cached.complete || (from >= 0 && cached.next[from] !== NO_ROUTE))) return cached.next;
    const next = cached?.next || new RouteIndex(N);
    next.fill(NO_ROUTE);
    next[end] = end;
    let head = 0,
      tail = 1;
    const queue = this.list;
    const exits = this.exits[t];
    queue[0] = end;
    while (head < tail && (from < 0 || next[from] === NO_ROUTE)) {
      const i = queue[head++];
      // Visit open directions in the original order, lowest set bit first.
      let mask = exits[i];
      while (mask) {
        const n = 31 - Math.clz32(mask & -mask);
        mask &= mask - 1;
        const j = i + dirs[n];
        if (next[j] !== NO_ROUTE) continue;
        next[j] = i;
        queue[tail++] = j;
      }
    }
    if (!cached && this.paths.size >= MAX_FIELDS) this.paths.delete(this.paths.keys().next().value);
    this.paths.set(key, { next, complete: head === tail });
    return next;
  }
  route(t, a, p) {
    if (t === 2) return [{ x: p.x, y: p.y }];
    let end = this.nearest(t, p),
      goal = end === ix(p.x, p.y) ? { x: p.x, y: p.y } : center(end);
    let i = this.nearest(t, a),
      prev = center(i);
    let out = this.free(t, ix(a.x, a.y)) ? [] : [prev];
    if (!out.length) prev = a;
    if (this.line(t, prev, goal)) return [...out, goal];
    let next = this.field(t, end, i);
    if (next[i] === NO_ROUTE) {
      // A nearby cell may sit in a pocket between two buildings. Approach via the connected perimeter.
      end = this.nearest(t, p, this.field(t, i));
      goal = center(end);
      next = this.field(t, end, i);
      if (next[i] === NO_ROUTE) return out;
    }
    let far = prev;
    for (let n = 0; n < N && i !== end; n++) {
      i = next[i];
      let v = i === end ? goal : center(i);
      if (!this.line(t, prev, v)) {
        out.push(far);
        prev = far;
      }
      far = v;
    }
    out.push(goal);
    return out;
  }
}
function fieldData(map, index, slots = 2) {
  const ffa = slots > 2;
  const random = roll(index + 9471),
    ores = [],
    decoration = [];
  const point = (s, dx, dy) => ({
    x: SX[s] + dx * eastward(s),
    y: SY[s] + dy * (southBank(s) ? 1 : -1),
  });
  // Retain four oil wells. In duels two are on the far side of the river.
  const oils = SX.map((_, s) => (ffa || s < 2 ? point(s, 1410, -630) : point(s, 240, 290)));
  // Preserve short opening hauls and the original finite ore budget. The
  // third deposit now sits near the middle of each bank and needs an escort.
  // Match the local turns in each map's roads without blocking bridge approaches.
  const bank = [
    [2340, 430],
    [1960, -310],
    [2040, -630],
  ][index];
  const deposits = [[-414, 270], [400, 610], bank];
  if (!ffa) deposits.push([3280, [-900, -440, -600][index], 9, true], [4260, 910]);
  deposits.push([-300, -570, 4, true, 420]);
  for (let side = 0; side < (ffa ? 4 : 2); side++) {
    for (const [dx, dy, count = 9, gem = false, q = 830] of deposits) {
      for (let j = 0; j < count; j++) {
        const angle = j * 2.4,
          radius = Math.sqrt(j) * 51;
        const pos = point(side, dx + Math.cos(angle) * radius, dy + Math.sin(angle) * radius);
        if (landInfo(map, pos.x, pos.y).wet) continue;
        ores.push({ id: ores.length, ...pos, q, gem, seed: random() });
      }
    }
  }
  const roadH = map.roads?.length,
    roadW = map.roads?.[0].length;
  for (let i = 0; i < 330; i++) {
    let x = random() * W,
      y = random() * H,
      rock = random() < 0.2;
    for (let j = 0; j < (rock ? 5 : 12); j++) {
      let X = x + (random() - 0.5) * 320,
        Y = y + (random() - 0.5) * 370;
      if (X < 15 || X > W - 15 || Y < 20 || Y > H - 12) continue;
      let p = { x: X, y: Y };
      if (
        map.roads?.[Math.floor((Y * roadH) / H)]?.[Math.floor((X * roadW) / W)] === '1' ||
        landInfo(map, X, Y).wet ||
        map.bridges.some((b) => Math.abs(b.x - X) < b.w * 0.7 && Math.abs(Y - H / 2) < 1450) ||
        oils.some((b) => between(b, p) < 160 ** 2) ||
        ores.some((b) => between(b, p) < 89 ** 2) ||
        SX.some((x, s) => s < slots && (x - X) ** 2 + (SY[s] - Y) ** 2 < (rock ? 580 : 710) ** 2)
      )
        continue;
      decoration.push({
        ...p,
        prop: rock ? 'rock' : 'tree' + index,
        seed: random(),
        scale: 0.65 + random() * 0.63,
      });
    }
  }
  return { ores, decoration, oils };
}
