'use strict';
const PIER_RADIUS = 435;
const CELL = 40,
  NX = W / CELL,
  NY = H / CELL,
  N = NX * NY;
const ix = (x, y) => clamp(Math.floor(x / CELL), 0, NX - 1) + NX * clamp(Math.floor(y / CELL), 0, NY - 1);
const center = (i) => ({ x: (i % NX) * CELL + CELL * 0.5, y: Math.floor(i / NX) * CELL + CELL * 0.5 });
// Grades sample the ground mesh in world space before camera projection.
// A..M and a..h are passable grades, # and ~ denote rock faces and ravines.
const WATER = 101,
  ROCK = 100,
  RAVINE = -100;
function reliefCode(map, i) {
  const code = map.relief?.[Math.floor(i / NX)]?.charCodeAt(i % NX);
  if (code === 35) return ROCK;
  if (code === 126) return RAVINE;
  if (code >= 65 && code <= 77) return code - 64;
  if (code >= 97 && code <= 104) return 96 - code;
  return 0;
}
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
    // The older river maps store low-resolution artwork masks rather than
    // navigation cells. Do not read those pixels as world coordinates.
    this.roadGrid = map.roads?.length === NY && map.roads[0]?.length === NX;
    this.road = new Uint8Array(N);
    this.height = new Int8Array(N);
    this.mask = [new Uint8Array(N), new Uint8Array(N)];
    this.paths = new Map();
    this.list = new RouteIndex(N);
    this.exits = [new Uint8Array(N), new Uint8Array(N)];
    for (let i = 0; i < N; i++) {
      const p = center(i),
        v = landInfo(map, p.x, p.y);
      if (this.roadGrid) this.road[i] = map.roads[Math.floor(i / NX)][i % NX] === '1' ? 1 : 0;
      this.height[i] = v.wet ? 0 : reliefCode(map, i);
      this.mask[0][i] = (!v.wet || v.bridge) && !this.steep(i);
      this.mask[1][i] = v.wet;
    }
    this.blocks = new Uint8Array(N);
    this.regions = new RouteIndex(N);
    this.refresh([]);
  }
  start(side) {
    return this.map.starts?.[side] || { x: SX[side], y: SY[side] };
  }
  get naval() {
    return !this.map.atlas || this.map.piers.length > 0;
  }
  get dockReach() {
    return this.map.atlas ? 2460 : DOCK_REACH;
  }
  // The new sea is connected around rocky islands. Reuse the actual navigation
  // grid for building sites, fleet recall and coastal AI destinations.
  harbor(point) {
    return center(this.nearest(1, point));
  }
  waterSite(v, r) {
    return (
      this.naval &&
      this.map.piers.some((p) => between(p, v) < PIER_RADIUS ** 2) &&
      !this.foundation(v.x, v.y, r, true)
    );
  }
  steep(i) {
    return Math.abs(this.height[i]) === ROCK;
  }
  // Test the entire diamond so long walls cannot straddle a narrow crevasse.
  foundation(x, y, r, sea = false) {
    for (
      let row = Math.max(0, Math.floor((y - r) / CELL));
      row <= Math.min(NY - 1, Math.floor((y + r) / CELL));
      row++
    ) {
      const reach = r - Math.max(0, Math.abs((row + 0.5) * CELL - y) - CELL / 2);
      for (
        let col = Math.max(0, Math.floor((x - reach) / CELL));
        col <= Math.min(NX - 1, Math.floor((x + reach) / CELL));
        col++
      ) {
        const i = row * NX + col;
        if (this.steep(i)) return this.height[i];
        if (this.map.atlas && !!this.mask[1][i] !== sea) return WATER;
      }
    }
    return 0;
  }
  // Look ahead along the actual segment. Flat roads and descents keep the
  // unit's base speed. A rise affects heavy vehicles more than infantry.
  climb(a, v, len) {
    const k = Math.min(1, 55 / Math.max(len, 1));
    const next = this.height[ix(a.x + (v.x - a.x) * k, a.y + (v.y - a.y) * k)];
    const rise = next - this.height[ix(a.x, a.y)];
    return rise > 0 ? 1 - Math.min(rise / 8, 1) * (D[a.k].inf ? 0.13 : 0.24) : 1;
  }
  refresh(army) {
    this.buildRevision = (this.buildRevision || 0) + 1;
    this.paths.clear();
    this.regions.fill(0);
    this.waterRegions = null;
    this.regionSizes = new Map();
    this.hauls = new WeakMap();
    this.detours = new WeakMap();
    this.blocks.fill(0);
    for (let a of army)
      if (D[a.k].b && a.hp > 0) {
        const r = foundationRadius(a.k) + 24;
        for (let i = Math.floor((a.x - r) / CELL); i <= Math.floor((a.x + r) / CELL); i++)
          for (let j = Math.floor((a.y - r) / CELL); j <= Math.floor((a.y + r) / CELL); j++) {
            if (i < 0 || i >= NX || j < 0 || j >= NY) continue;
            const p = center(i + j * NX);
            if (gridDistance(a, p) < r) this.blocks[i + j * NX] = 1;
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
  // Label a connected land mass once, on demand. All trucks reuse it until
  // the next building actually enters or leaves the movement grid.
  landRegion(i) {
    return this.regionAt(0, i);
  }
  regionAt(t, i) {
    if (!this.free(t, i)) return 0;
    const regions = t ? (this.waterRegions ??= new RouteIndex(N)) : this.regions;
    if (regions[i]) return regions[i];
    const region = i + 1;
    let head = 0,
      tail = 1;
    this.list[0] = i;
    regions[i] = region;
    while (head < tail) {
      const v = this.list[head++],
        exits = this.exits[t][v];
      for (let d = 0; d < 4; d++) {
        if (!(exits & (1 << d))) continue;
        const j = v + dirs[d];
        if (regions[j]) continue;
        regions[j] = region;
        this.list[tail++] = j;
      }
    }
    if (!t) this.regionSizes.set(region, tail);
    return region;
  }
  // A fresh truck can roll out on another side of the same building if
  // the usual door is inside a tiny pocket between foundations.
  minerExit(p, building) {
    const i = this.nearest(0, p),
      region = this.landRegion(i);
    if ((this.regionSizes.get(region) || 0) >= 64) return center(i);
    return this.servicePoint(p, building, 0) || center(i);
  }
  servicePoint(from, target, region) {
    const depot = !!D[target.k]?.b;
    const limit = depot ? 266 : 60,
      distance = depot ? gridDistance : dist;
    const cell = ix(target.x, target.y);
    if (!depot && this.free(0, cell)) return this.landRegion(cell) === region ? target : null;
    // Retain the usual approach (and round-trip timing) on clear roads.
    if (region) {
      const door = this.nearest(0, target);
      if (this.landRegion(door) === region && distance(target, center(door)) <= limit) return center(door);
    }
    // Leave room for the movement controller's stopping distance. Never use
    // the generic nearest fallback beyond the actual collection/unload range.
    let best = null,
      cost = Infinity;
    const r = Math.ceil(limit / CELL),
      cx = cell % NX,
      cy = Math.floor(cell / NX);
    for (let y = Math.max(0, cy - r); y <= Math.min(NY - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(NX - 1, cx + r); x++) {
        const i = x + y * NX;
        if (!this.free(0, i)) continue;
        const v = center(i);
        if (distance(target, v) > limit) continue;
        const area = this.landRegion(i);
        if (region ? area !== region : this.regionSizes.get(area) < 64) continue;
        const score = between(from, v);
        if (score < cost) {
          best = v;
          cost = score;
        }
      }
    }
    return best;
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
  line(t, a, b, ridgeOnly = false) {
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
      const cell = x + y * NX;
      if (ridgeOnly ? this.height[cell] === ROCK : !this.free(t, cell)) return false;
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
  // Local weighted A* for vehicles. A fixed expansion budget bounds work on
  // phones. The shared field remains the fallback for long/disconnected paths.
  drivePath(a, goal, start, end, obstacles) {
    const work = this.driveWork ??= {
      cost: new Float32Array(N), prev: new RouteIndex(N), weight: new Float32Array(N),
      heap: [], closed: new Uint8Array(N),
    };
    const { cost, prev, heap, closed, weight } = work;
    heap.length = 0;
    closed.fill(0);
    cost.fill(Infinity);
    weight.fill(0);
    for (const { x, y, r, danger } of obstacles) {
      const lo = Math.max(0, Math.floor((x - r) / CELL)), hi = Math.min(NX - 1, Math.floor((x + r) / CELL));
      for (let j = Math.max(0, Math.floor((y - r) / CELL)); j <= Math.min(NY - 1, (y + r) / CELL); j++)
        for (let i = lo; i <= hi; i++) {
          const sq = ((i + 0.5) * CELL - x) ** 2 + ((j + 0.5) * CELL - y) ** 2;
          if (sq > r * r) continue;
          const k = i + j * NX;
          weight[k] = Math.max(weight[k], danger ? 3 + 9 * (1 - sq / (r * r)) : 6);
        }
    }
    const tx = end % NX, ty = Math.floor(end / NX);
    const push = (k) => {
      const x = Math.abs(k % NX - tx), y = Math.abs(Math.floor(k / NX) - ty);
      const score = cost[k] + (Math.max(x, y) + Math.min(x, y) * 0.414) * 0.9;
      let i = heap.length;
      while (i) {
        const parent = (i - 1) >> 1;
        if (heap[parent].score <= score) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = { k, score };
    };
    const pop = () => {
      const k = heap[0].k, tail = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && heap[child + 1].score < heap[child].score) child++;
          if (heap[child].score >= tail.score) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = tail;
      }
      return k;
    };
    cost[start] = 0;
    push(start);
    let expanded = 0;
    while (heap.length && expanded < 2400) {
      const i = pop();
      if (closed[i]) continue;
      closed[i] = 1;
      expanded++;
      if (i === end) break;
      let exits = this.exits[0][i];
      while (exits) {
        const n = 31 - Math.clz32(exits & -exits);
        exits &= exits - 1;
        const j = i + dirs[n];
        if (closed[j]) continue;
        const grade = Math.max(0, this.height[j] - this.height[i]);
        const narrow = this.exits[0][j] !== 255 ? 0.17 : 0;
        const next = cost[i] + (n < 4 ? 1 : Math.SQRT2) *
          ((this.road[j] ? 0.78 : 1) + narrow + grade * 0.16 + weight[j]);
        if (next >= cost[j]) continue;
        cost[j] = next;
        prev[j] = i;
        push(j);
      }
    }
    if (!closed[end]) return null;
    const cells = [end];
    while (cells[cells.length - 1] !== start) cells.push(prev[cells[cells.length - 1]]);
    cells.reverse();
    // Simplify bends only if the shortcut keeps the benefit of the detour.
    const path = [];
    let from = a, i = 0;
    while (i < cells.length - 1) {
      let j = Math.min(cells.length - 1, i + 18);
      for (; j > i + 1; j--) {
        const v = j === cells.length - 1 ? goal : center(cells[j]);
        if (!this.line(0, from, v)) continue;
        const len = dist(from, v) / CELL, count = Math.ceil(len * 2);
        let price = 0, prevCell = cells[i];
        for (let s = 1; s <= count; s++) {
          const k = ix(from.x + (v.x - from.x) * s / count, from.y + (v.y - from.y) * s / count);
          price += ((this.road[k] ? 0.78 : 1) + weight[k]) * len / count +
            Math.max(0, this.height[k] - this.height[prevCell]) * 0.16;
          prevCell = k;
        }
        if (price <= (cost[cells[j]] - cost[cells[i]]) * 1.04 + 0.25) break;
      }
      from = j === cells.length - 1 ? goal : center(cells[j]);
      path.push(from);
      i = j;
    }
    return path;
  }
  route(t, a, p, obstacles = null) {
    if (t === 2) return [{ x: p.x, y: p.y }];
    let end = this.nearest(t, p),
      goal = end === ix(p.x, p.y) ? { x: p.x, y: p.y } : center(end);
    let i = this.nearest(t, a),
      prev = center(i);
    let out = this.free(t, ix(a.x, a.y)) ? [] : [prev];
    if (!out.length) prev = a;
    if (obstacles && !t && !out.length && i !== end &&
        (obstacles.length || (this.roadGrid && between(a, goal) > 240 ** 2))) {
      const weighted = this.drivePath(a, goal, i, end, obstacles);
      if (weighted) return weighted;
    }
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
  if (map.atlas) {
    // Each marker denotes a field, not a single load. Split each home lode
    // into two seams so more than one miner can work the same flat.
    const seam = (p, count, q, gem) => {
      for (let i = 0; i < count; i++) {
        const rad = 31 * Math.sqrt(i),
          angle = i * 2.4;
        ores.push({
          x: p.x + rad * Math.cos(angle),
          y: p.y + rad * Math.sin(angle),
          id: ores.length,
          q,
          gem,
          seed: random(),
        });
      }
    };
    for (const p of map.ore.slice(0, slots)) seam(p, 18, 1270, false);
    for (const p of map.gems) seam(p, 14, slots === 2 ? 1260 : 1050, true);
    const oils = map.oil.map((o) => ({ ...o }));
    for (let i = 0; i < 3300; i++) {
      const X = random() * W,
        Y = random() * H,
        v = { x: X, y: Y },
        c = ix(X, Y);
      const tag = map.flora[Math.floor(c / NX)][c % NX];
      if (
        tag === '0' ||
        oils.some((p) => between(p, v) < 154 ** 2) ||
        map.starts.some((p) => between(p, v) < 620 ** 2) ||
        ores.some((p) => between(p, v) < 85 ** 2)
      )
        continue;
      const rock = tag === '1' || random() < 0.09;
      if (rock && random() > 0.33) continue;
      decoration.push({
        ...v,
        prop: rock ? 'rock' : 'tree' + index,
        seed: random(),
        scale: (rock ? 0.46 : 0.64) + random() * 0.47,
      });
    }
    // Plant small stands around the forest seeds. No trees may migrate onto
    // a build pad, a road, the sea or the inside of a cliff.
    const grove = roll(12981 + index);
    if (index !== 1)
      for (const tree of decoration.slice()) {
        if (tree.prop === 'rock' || grove() < 0.38) continue;
        const count = 1 + Math.floor(4 * grove());
        for (let j = 0; j < count; j++) {
          const a = grove() * Math.PI * 2,
            r = 32 + grove() * 76,
            p = { x: tree.x + Math.sin(a) * r, y: tree.y + Math.cos(a) * r };
          if (p.x < 0 || p.x >= W || p.y < 0 || p.y >= H) continue;
          const i = ix(p.x, p.y);
          if (
            map.flora[Math.floor(i / NX)][i % NX] === '0' ||
            map.starts.some((t) => between(t, p) < 555 ** 2) ||
            oils.some((t) => between(t, p) < 145 ** 2) ||
            ores.some((t) => between(t, p) < 85 ** 2)
          )
            continue;
          decoration.push({ ...p, prop: tree.prop, seed: grove() * 0.56, scale: 0.4 + grove() * 0.52 });
        }
      }
    return { ores, decoration, oils };
  }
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
        Math.abs(reliefCode(map, ix(X, Y))) === ROCK ||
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
