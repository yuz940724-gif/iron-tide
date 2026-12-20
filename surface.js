'use strict';
// The tactical view is a single clean plate. The battle camera additionally
// resolves fine soil grain, turf and scree at world scale, underneath the tracks.
const GRAIN = 768;
function makeGroundMaterial(biome) {
  const random = roll(7810 + biome),
    tile = makeCanvas();
  tile.width = tile.height = GRAIN;
  const g = tile.getContext('2d');
  // This layer never samples the screen canvas (important for WeChat).
  if (g.createImageData && g.putImageData) {
    const pixels = g.createImageData(GRAIN, GRAIN),
      rgba = pixels.data;
    const noise = new Float32Array(GRAIN * GRAIN);
    for (let cell of [1, 3, 6, 12, 24]) {
      const n = GRAIN / cell,
        field = Float32Array.from({ length: n * n }, () => random() - 0.5);
      const weight = cell === 1 ? 41 : cell === 3 ? 48 : cell === 6 ? 33 : cell === 12 ? 23 : 15;
      for (let y = 0; y < GRAIN; y++) {
        const y0 = Math.floor(y / cell),
          b = y0 * n,
          c = ((y0 + 1) % n) * n,
          fy = y / cell - y0;
        for (let x = 0; x < GRAIN; x++) {
          const x0 = Math.floor(x / cell),
            x1 = (x0 + 1) % n,
            fx = x / cell - x0;
          noise[y * GRAIN + x] +=
            weight *
            ((field[b + x0] * (1 - fx) + field[b + x1] * fx) * (1 - fy) +
              (field[c + x0] * (1 - fx) + field[c + x1] * fx) * fy);
        }
      }
    }
    for (let i = 0; i < noise.length; i++) {
      const v = noise[i],
        k = 4 * i;
      if (v > 0) {
        rgba[k] = 255;
        rgba[k + 1] = biome === 1 ? 225 : 255;
        rgba[k + 2] = biome === 2 ? 255 : 201;
      } else {
        rgba[k] = biome === 1 ? 85 : 14;
        rgba[k + 1] = biome === 2 ? 59 : 19;
        rgba[k + 2] = biome === 2 ? 103 : 8;
      }
      rgba[k + 3] = Math.min(70, Math.abs(v) * (biome === 2 ? 0.62 : 1.2));
    }
    g.putImageData(pixels, 0, 0);
  }
  // A strip of 24 distinct foreground clusters, reused sparsely across the level.
  const props = makeCanvas();
  props.width = 4 * 128;
  props.height = 6 * 90;
  const brush = props.getContext('2d');
  const line = (x, y, u, v, color, width) => {
    brush.strokeStyle = color;
    brush.lineWidth = width;
    brush.beginPath();
    brush.moveTo(x, y);
    brush.lineTo(u, v);
    brush.stroke();
  };
  for (let k = 0; k < 24; k++) {
    brush.save();
    brush.translate(((k % 4) + 0.5) * 128, (Math.floor(k / 4) + 0.5) * 90);
    const outcrop = k >= 16;
    if (biome === 1 && !outcrop && k % 3 === 1) {
      // Fine polygonal fractures on the salt crust.
      for (let a = 0; a < 3; a++) {
        let x = 0,
          y = 0;
        for (let j = 0; j < 6; j++) {
          const t = 2.09 * a + random() - 0.52,
            u = x + Math.cos(t) * 8,
            v = y + Math.sin(t) * 5;
          line(x, y, u, v, '#8c492671', 1.2);
          line(x, y + 1.2, u, v + 1.2, '#ffefbd77', 1);
          x = u;
          y = v;
        }
      }
    }
    for (let n = 0; n < (outcrop ? 18 : 9); n++) {
      const r = 36 * random(),
        t = random() * Math.PI * 2,
        x = Math.cos(t) * r,
        y = Math.sin(t) * r * 0.59;
      if (!biome && !outcrop && k % 5) {
        const dry = k % 4 === 1;
        for (let j = 0; j < 6; j++) {
          const u = x + random() * 11 - 6,
            v = y - 2 - random() * 8;
          line(x, y, x + 5, y + 1, '#26321c66', 1.4);
          line(x, y, u, v, dry ? '#776028af' : '#1e4219a6', 1.7);
          line((x + u) / 2, (y + v) / 2, u, v, dry ? '#e5bd6ddb' : '#b3ca6fcf', 1.3);
          if (k % 7 === 2 && j < 2) line(u, v, u + 2, v - 1, '#f7d259cf', 2.2);
        }
      } else {
        const s = (outcrop ? 7 : 3) * random() + 1;
        const dark = ['#353c27a8', '#713011ad', '#3f5673b5'][biome],
          light = ['#cfc29cbd', '#ffdb9ed9', '#ffffff'][biome];
        line(x - s * 0.35, y + 1, x + s * 1.4, y + s * 0.29, dark, 0.68 * s);
        line(x - s * 0.54, y, x + s * 0.45, y - 0.25 * s, light, 0.51 * s);
      }
    }
    brush.restore();
  }
  // Stable spacing is independent of the camera and zoom. Bucket by row for culling.
  const rows = [];
  for (let y = 0; y < H; y += 96) {
    const row = [];
    for (let x = 0; x < W; x += 110) {
      const u = x + random() * 110,
        v = y + random() * 96;
      if (v >= H || u >= W) continue;
      const i = ix(u, v);
      if (run.world.mask[1][i]) continue;
      const rock = run.world.steep(i);
      if (!rock && random() < (biome === 2 ? 0.74 : 0.46)) continue;
      const key = rock ? 16 + Math.floor(random() * 8) : Math.floor(random() * 16);
      row.push({ x: u, y: v / 2, key, scale: (0.45 + random() * 0.63) * (rock ? 1.25 : 1) });
    }
    rows.push(row);
  }
  return { tile, props, rows };
}
function drawSurface(g, x, y, w, h) {
  if (!run.battlefield) return;
  const { tile, props, rows } = (terrain.material ??= makeGroundMaterial(run.opt.map));
  g.save();
  const size = GRAIN * 0.8;
  g.globalAlpha = Math.min(1, 0.36 + cam.z * 0.63);
  for (let j = Math.floor(y / size); j * size < y + h; j++)
    for (let i = Math.floor(x / size); i * size < x + w; i++)
      g.drawImage(tile, i * size, j * size, size + 0.4, size + 0.4);
  g.globalAlpha = 0.81;
  const start = Math.max(0, Math.floor((y - 65) / 48)),
    end = Math.min(rows.length, Math.ceil((y + h + 65) / 48));
  for (let i = start; i < end; i++)
    for (const p of rows[i]) {
      if (p.x < x - 80 || p.x > x + w + 80) continue;
      const s = p.scale;
      g.drawImage(
        props,
        (p.key % 4) * 128,
        Math.floor(p.key / 4) * 90,
        128,
        90,
        p.x - 64 * s,
        p.y - 45 * s,
        128 * s,
        90 * s
      );
    }
  g.restore();
}
