'use strict';
// Small props on the relief mesh and extra soil grain on 2D-only devices.
const GRAIN = 768;
function makeGroundMaterial(biome) {
  const random = roll(7810 + biome),
    tile = makeCanvas();
  tile.width = tile.height = GRAIN;
  const g = tile.getContext('2d');
  // This layer never samples the screen canvas (important for WeChat).
  if (terrain.relief?.software && g.createImageData && g.putImageData) {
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
  const detail = 2;
  props.width = 4 * 128 * detail;
  props.height = 6 * 90 * detail;
  const brush = props.getContext('2d');
  brush.scale(detail, detail);
  function pebble(x, y, s) {
    const palette = [
      ['#19221979', '#42443d', '#727160', '#a19978', '#cbc59c'],
      ['#54220d77', '#78391c', '#9b552f', '#c98852', '#f1bc7f'],
      ['#26384d59', '#394d60', '#657882', '#a7b9c9', '#f1f8ff'],
    ][biome];
    const face = (shade, ...pts) => {
      brush.beginPath();
      brush.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) brush.lineTo(pts[i], pts[i + 1]);
      brush.closePath();
      brush.fillStyle = palette[shade];
      brush.fill();
    };
    brush.save();
    brush.translate(x, y);
    brush.scale(s * (0.69 + random() * 0.62), s * (0.46 + random() * 0.63));
    const u = random() * 0.57 - 0.38,
      h = 0.51 + random() * 0.67,
      a = 0.53 + random() * 0.39;
    brush.rotate((random() - 0.5) * 0.52);
    face(0, -1, 0, 0, -0.51, 1.92, 0, 2.28, 0.37, 0.55, 0.61, -0.84, 0.28);
    face(1, -1, 0, -0.65, -h * 0.61, u, -h, a, -0.58 * h, 1, 0.1, 0.24, 0.36, -0.66, 0.22);
    face(2, -0.94, 0, -0.62, -h * 0.6, u, -h, u + 0.14, 0.08, -0.62, 0.18);
    face(3, -0.68, -h * 0.61, u, -h, a, -0.58 * h, u + 0.2, -h * 0.31);
    face(4, -0.68, -h * 0.61, u, -h, a, -0.58 * h, u, -h * 0.65, -0.55, -h * 0.36);
    brush.restore();
  }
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
    for (let n = 0; n < (outcrop ? 12 : 8); n++) {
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
        const s = (outcrop ? 5.4 : 1.9) * Math.pow(random(), 2) + 0.73;
        pebble(x, y, s);
        if (outcrop) pebble(x - 4 - random() * 7, y + random() * 4, s * 0.38);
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
      if (run.world.steep(i) || run.world.map.roads[Math.floor(i / NX)][i % NX] === '1') continue;
      const rock = run.world.height[i] > 5 && random() < 0.43;
      if (!rock && random() < (biome === 2 ? 0.74 : 0.46)) continue;
      const key = rock ? 16 + Math.floor(random() * 8) : Math.floor(random() * 16);
      row.push({
        x: u,
        y: v / 2,
        height: groundHeight(u, v),
        key,
        scale: (0.45 + random() * 0.63) * (rock ? 1.25 : 1),
      });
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
  if (terrain.relief?.software)
    for (let j = Math.floor(y / size); j * size < y + h; j++)
      for (let i = Math.floor(x / size); i * size < x + w; i++)
        g.drawImage(tile, i * size, j * size, size + 0.4, size + 0.4);
  g.globalAlpha = 0.81;
  const start = Math.max(0, Math.floor((y - 65) / 48)),
    end = Math.min(rows.length, Math.ceil((y + h + 140) / 48));
  for (let i = start; i < end; i++)
    for (const p of rows[i]) {
      if (p.x < x - 80 || p.x > x + w + 80) continue;
      const s = p.scale;
      g.drawImage(
        props,
        (p.key % 4) * 256,
        Math.floor(p.key / 4) * 180,
        256,
        180,
        p.x - 64 * s,
        p.y - p.height * riseFactor() - 45 * s,
        128 * s,
        90 * s
      );
    }
  g.restore();
}
