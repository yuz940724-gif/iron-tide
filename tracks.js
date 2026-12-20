'use strict';
// Travel is sampled in world space, with the same spacing at any zoom or
// simulation speed. The cosmetic ring and per-unit stride never enter saves.
const TRACK_CAP = 6144,
  MARK_W = 88,
  MARK_H = 44,
  HEADINGS = 24;
const PRINTS = [
  // Ground spacing, axle half-width, imprint width and pattern.
  [15, 3.25, 5, 'boot'],
  [15, -3.25, 5, 'boot'],
  [12, 13.3, 7.8, 'tread'],
  [12, 17, 9.4, 'tread'],
  [13, 11.3, 5.8, 'wheel'],
  [13, 16.5, 7.5, 'wheel'],
];
const SOILS = [
  ['#273319', '#91a35a', '#553f23', 0.73, 20], // grass
  ['#60391f', '#f6c985', '#986039', 0.7, 34], // red soil
  ['#3b607e', '#ffffff', '#7394ab', 0.86, 70], // packed snow
  ['#4a321e', '#f3cd91', '#845b32', 0.58, 23], // dirt roads
];
function printAtlas(map) {
  // One small atlas for the current theatre, with a separate road material.
  const plate = makeCanvas();
  plate.width = 12 * MARK_W;
  plate.height = 4 * PRINTS.length * MARK_H;
  const g = plate.getContext('2d');
  for (let row = 0; row < 2 * PRINTS.length; row++) {
    const [step, axle, width, type] = PRINTS[row % PRINTS.length];
    const [dark, rim, bed] = SOILS[row < PRINTS.length ? map : 3];
    for (let n = 0; n < HEADINGS; n++) {
      g.save();
      g.translate(((n % 12) + 0.5) * MARK_W, (row * 2 + Math.floor(n / 12) + 0.5) * MARK_H);
      g.scale(1.6, 0.8);
      g.rotate((n * 2 * Math.PI) / HEADINGS);
      const block = (x, y, w, h, color, alpha = 1) => {
        g.globalAlpha = alpha;
        g.fillStyle = color;
        g.fillRect(x, y, w, h);
      };
      if (type === 'boot') {
        g.translate(0, axle);
        g.rotate(Math.sign(axle) * 0.12);
        // Split sole with a heel, a toe, and a rim of displaced earth.
        block(-5.8, -width / 2, 11.6, width + 1.5, rim, 0.62);
        block(-5.7, -width / 2, 3.6, width, dark);
        block(-2.2, -1.6, 2.4, 3, bed, 0.78);
        block(-0.5, -width / 2, 5.2, width, dark);
        block(4.4, -width * 0.33, 1.5, width * 0.66, dark, 0.85);
      } else {
        for (let s of [-1, 1]) {
          const y = s * axle - width / 2,
            x = -step / 2;
          block(x, y - 1, step + 1, width + 2.5, rim, 0.36);
          block(x, y, step + 1, width, bed, 0.85);
          block(x, y, step + 1, 1.8, dark, 0.92);
          if (type === 'tread') {
            block(x, y + width - 1.1, step + 1, 1.1, dark, 0.75);
            for (let j = 0; j < 2; j++) {
              const t = x + j * 6;
              block(t, y, 3.9, width * 0.51, dark);
              block(t + 1, y + width * 0.48, 3.9, width * 0.52, dark);
              block(t + 4.9, y + 1, 1, width - 2, rim, 0.56);
            }
          } else {
            block(x, y + width * 0.62, step + 1, width * 0.38, dark, 0.73);
            for (let t = x; t < x + step; t += 4.4) {
              block(t, y + 1.5, 2, width * 0.48, dark, 0.92);
              block(t + 0.8, y + width * 0.5, 2, width * 0.37, dark, 0.88);
              block(t - 0.3, y + 0.3, 1.2, width * 0.36, rim, 0.25);
            }
          }
          block(x + 3, y + width + 1.3, 2.6, 1, bed, 0.65);
        }
      }
      g.restore();
    }
  }
  return plate;
}
function trackForm(a) {
  if (D[a.k].inf) return 0;
  if (a.k === 'heavy' || a.k === 'siege') return 3;
  if (a.k === 'tank' || a.k === 'flakcar') return 2;
  return a.k === 'scout' ? 4 : 5;
}
class GroundTracks {
  constructor(match) {
    this.match = match;
    this.strides = new WeakMap();
    this.marks = new Array(TRACK_CAP);
    this.head = 0;
    this.count = 0;
    this.atlas = null;
  }
  travel(a, startX, startY) {
    const match = this.match,
      map = match.world.map;
    if (plane(a.k) !== 0 || D[a.k].b) return;
    const vx = a.x - startX,
      vy = a.y - startY,
      span = Math.hypot(vx, vy);
    // Reject relocation after construction or save migration.
    if (span < 0.01 || span > 48) return;
    let stroke = this.strides.get(a);
    if (!stroke) {
      stroke = { form: trackForm(a), next: 4, left: !!(a.id % 2) };
      this.strides.set(a, stroke);
    }
    const step = PRINTS[stroke.form][0];
    const first = stroke.next;
    // Round just once at the stride boundary. Positions can differ from an
    // exact multiple by a fraction of a pixel on otherwise straight routes.
    const count = Math.max(0, 1 + Math.floor((span - first + 1e-6) / step));
    stroke.next = first + count * step - span;
    if (!count) return;
    // Don't reveal distant commanders, even though their base marker is public.
    if (
      a.s !== 0 &&
      ((a.k === 'mcv' && !match.a.some((u) => u.s === 0 && u.hp > 0 && between(a, u) < match.sight(u) ** 2)) ||
        !match.visible(a))
    )
      return;
    const heading = (Math.round((Math.atan2(vy, vx) * HEADINGS) / (2 * Math.PI)) + HEADINGS) % HEADINGS;
    for (let n = 0; n < count; n++) {
      const pos = Math.min(span, first + n * step);
      const x = startX + (vx * pos) / span,
        y = startY + (vy * pos) / span;
      const cell = ix(x, y);
      if (!match.world.mask[0][cell] || landInfo(map, x, y).wet) continue;
      const rd =
        match.opt.map !== 2 &&
        map.roads?.[Math.floor((y / H) * map.roads.length)]?.[Math.floor((x / W) * map.roads[0].length)] ===
          '1';
      const form = stroke.form === 0 ? (stroke.left ? 1 : 0) : stroke.form;
      stroke.left = !stroke.left;
      const material = SOILS[rd ? 3 : match.opt.map];
      const mark = this.marks[this.head] ?? (this.marks[this.head] = {});
      mark.x = x;
      mark.y = y / 2;
      mark.height = groundHeight(x, y);
      mark.at = match.time;
      mark.u = (heading % 12) * MARK_W;
      mark.v = ((form + (rd ? PRINTS.length : 0)) * 2 + Math.floor(heading / 12)) * MARK_H;
      const grain = ((Math.imul(Math.floor(x), 631) + Math.imul(Math.floor(y), 487)) & 255) / 255;
      mark.strength = material[3] * (form <= 1 ? 1.15 : 1) * (0.68 + 0.38 * grain);
      mark.life = material[4] * (form <= 1 ? 0.83 : 1);
      this.head = (this.head + 1) % TRACK_CAP;
      if (this.count < TRACK_CAP) this.count++;
    }
  }
  draw(g, x, y, w, h) {
    const now = this.match.time;
    const left = x - 28,
      top = y - 15,
      right = x + w + 28,
      bottom = y + h + 15;
    let j = (this.head - this.count + TRACK_CAP) % TRACK_CAP;
    while (this.count && now - this.marks[j].at >= this.marks[j].life) {
      this.count--;
      j = (j + 1) % TRACK_CAP;
    }
    if (!this.count) return;
    if (!this.atlas) this.atlas = printAtlas(this.match.opt.map);
    g.save();
    for (let i = 0; i < this.count; i++, j = (j + 1) % TRACK_CAP) {
      const m = this.marks[j];
      const ground = m.y - m.height * riseFactor();
      if (m.x < left || m.x > right || ground < top || ground > bottom) continue;
      const age = (now - m.at) / m.life;
      if (age >= 1) continue;
      g.globalAlpha = m.strength * (1 - age * age);
      g.drawImage(this.atlas, m.u, m.v, MARK_W, MARK_H, m.x - 27.5, ground - 13.75, 55, 27.5);
    }
    g.restore();
  }
}
const groundTracks = new WeakMap();
function startTracks(match) {
  const tracks = new GroundTracks(match);
  groundTracks.set(match, tracks);
  match.travel = (a, x, y) => tracks.travel(a, x, y);
}
