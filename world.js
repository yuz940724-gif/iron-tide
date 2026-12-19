'use strict';
const CELL = 40,
  NX = W / CELL,
  NY = H / CELL,
  N = NX * NY;
const ix = (x, y) => clamp(Math.floor(x / CELL), 0, NX - 1) + NX * clamp(Math.floor(y / CELL), 0, NY - 1);
const center = (i) => ({ x: (i % NX) * CELL + CELL * 0.5, y: Math.floor(i / NX) * CELL + CELL * 0.5 });
const plane = (k) => (D[k].air ? 2 : D[k].water ? 1 : 0);
const dirs = [1, -1, NX, -NX, NX + 1, NX - 1, -NX + 1, -NX - 1];
// Routing uses a shared reverse breadth-first field for each target cell.
// Within one order the whole formation can share the bridge crossing.
class World {
  constructor(map) {
    this.map = map;
    this.mask = [new Uint8Array(N), new Uint8Array(N)];
    this.paths = new Map();
    this.list = new Int32Array(N);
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
  }
  free(t, i) {
    return t === 2 || (this.mask[t][i] && !this.blocks[i]);
  }
  nearest(t, p, reachable) {
    const i = ix(p.x, p.y);
    if (this.free(t, i) && (!reachable || reachable[i] >= 0)) return i;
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
          if (!this.free(t, n) || (reachable && reachable[n] < 0)) continue;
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
  field(t, end) {
    let key = end + t * N;
    if (this.paths.has(key)) return this.paths.get(key);
    let next = new Int32Array(N);
    next.fill(-1);
    next[end] = end;
    let head = 0,
      tail = 1;
    const queue = this.list;
    queue[0] = end;
    while (head < tail) {
      let i = queue[head++],
        x = i % NX;
      for (let n = 0; n < 8; n++) {
        const v = dirs[n],
          j = i + v;
        if (j < 0 || j >= N || next[j] !== -1 || Math.abs((j % NX) - x) > 1 || !this.free(t, j)) continue;
        if (n > 3 && (!this.free(t, i + ((j % NX) - x)) || !this.free(t, j - ((j % NX) - x)))) continue;
        next[j] = i;
        queue[tail++] = j;
      }
    }
    if (this.paths.size >= 64) this.paths.delete(this.paths.keys().next().value);
    this.paths.set(key, next);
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
    let next = this.field(t, end);
    if (next[i] < 0) {
      // A nearby cell may sit in a pocket between two buildings. Approach via the connected perimeter.
      end = this.nearest(t, p, this.field(t, i));
      goal = center(end);
      next = this.field(t, end);
      if (next[i] < 0) return out;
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
    decoration = [],
    oils = [
      { x: 1850, y: 3830 },
      { x: 2950, y: 1930 },
      ffa ? { x: 1850, y: 1930 } : { x: 900, y: 1300 },
      ffa ? { x: 2950, y: 3830 } : { x: 3900, y: 4460 },
    ];
  // The extra corners have the same starting mine, reserve and gems.
  // Keep the original order (and therefore saved ore IDs) intact for duels.
  const pairs = [
    [386, 4450],
    [1200, 4790],
    [2050, 4290],
  ];
  if (!ffa) pairs.push([2950, 3900, 9, true], [3420, 4960]);
  pairs.push([500, 3610, 4, true, 420]);
  for (let side = 0; side < (ffa ? 4 : 2); side++)
    for (const [baseX, baseY, count = 9, gem = false, q = 830] of pairs) {
      const right = eastward(side) < 0,
        north = !southBank(side),
        x = right ? W - baseX : baseX,
        y = north ? H - baseY : baseY;
      for (let j = 0; j < count; j++) {
        let ang = j * 2.4,
          radius = Math.sqrt(j) * 51;
        let X = x + Math.cos(ang) * radius * (ffa && right ? -1 : 1),
          Y = y + Math.sin(ang) * radius * (ffa && north ? -1 : 1);
        if (landInfo(map, X, Y).wet) continue;
        ores.push({
          id: ores.length,
          x: X,
          y: Y,
          q,
          gem,
          seed: random(),
        });
      }
    }
  for (let o of oils) if (landInfo(map, o.x, o.y).wet) o.y += o.y < H / 2 ? -310 : 310;
  for (let i = 0; i < 172; i++) {
    let x = random() * W,
      y = random() * H,
      rock = random() < 0.2;
    for (let j = 0; j < (rock ? 5 : 12); j++) {
      let X = x + (random() - 0.5) * 320,
        Y = y + (random() - 0.5) * 370;
      if (X < 15 || X > W - 15 || Y < 20 || Y > H - 12) continue;
      let p = { x: X, y: Y };
      if (
        map.roads?.[Math.floor(Y / 48)]?.[Math.floor(X / 24)] === '1' ||
        landInfo(map, X, Y).wet ||
        map.bridges.some((b) => Math.abs(b.x - X) < b.w * 0.7 && Math.abs(Y - H / 2) < 950) ||
        oils.some((b) => dist(b, p) < 160) ||
        ores.some((b) => dist(b, p) < 89) ||
        SX.some((x, s) => s < slots && Math.hypot(x - X, SY[s] - Y) < (rock ? 580 : 710))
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
