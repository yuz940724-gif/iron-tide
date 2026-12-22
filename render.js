'use strict';
let run = null,
  sel = new Set(),
  mode = '',
  plan = null,
  box = null,
  hover = null,
  tab = 0,
  group = [],
  paused = false,
  pace = 0,
  pending = null;
let cam = { x: SX[0], y: SY[0], z: 1 },
  vw = 900,
  vh = 600,
  ratio = 1;
const teamColors = ['#43caff', '#ff6855', '#ffb433', '#cd92ff', '#c7d2d9'];
const healColor = '#68f7aa';
const repairColor = FORMATION_ROLES.recovery[1];
const aidColor = (k) => (k === 'medic' ? healColor : repairColor);
const bank = {},
  art = {},
  landfill = [],
  thumbs = {},
  portraits = {},
  cache = {};
let terrain = null,
  props,
  scenes,
  fx = [],
  shake = 0,
  lastMini = -100,
  lastFog = -100,
  visible = [],
  unitMarks = [],
  tagPos = null;
async function loadArt(id) {
  modelSleep = false;
  warmModels();
  const metas = ['land/manifest', 'land/props', 'structures/manifest', 'units/manifest', 'land/atlas'];
  if (!scenes) {
    const [m, p, b, u, fields] = await Promise.all(metas.map((s) => jsonFile('art/' + s + '.json')));
    props = p;
    Object.assign(art, b, u);
    // Only the team paint differs between the two original sprite sheets.
    // Keep the same anchors and alpha masks for selection and hit testing.
    for (const [key, red] of Object.entries(art)) {
      if (!/^[a-zA-Z]+1(_\d)?$/.test(key)) continue;
      const blue = art[key.replace('1', '0')];
      for (const team of [2, 3]) art[key.replace('1', team)] = { ...red, blue, team };
    }
    art['oil' + NEUTRAL] = { ...b.oil1, blue: b.oil0, team: NEUTRAL };
    const loads = [];
    for (let [path, entries] of [
      ['land', Object.values(p).flat()],
      ['structures', Object.values(b)],
      ['units', Object.values(u)],
    ]) {
      for (let f of new Set(entries.map((a) => a.file))) {
        const url = 'art/' + path + '/' + f;
        loads.push(
          bitmap(url).then(async (img) => {
            // Decode during loading so the first tap or new unit doesn't have
            // to synchronously decompress an entire atlas for pixel reads.
            bank[f] = await prepareAtlas(img, path);
            delete cache[url];
          })
        );
      }
    }
    await Promise.all(loads);
    scenes = m.concat(fields);
  }
  if (terrain?.id === id && thumbs[id]) return;
  if (terrain && terrain.id !== id) {
    releaseRelief();
    delete cache['art/land/' + terrain.id + '.webp'];
    terrain = null;
  }
  const elevation = 'art/land/height' + id + '.png';
  const [img, profile] = await Promise.all([
    bitmap('art/land/' + id + '.webp'),
    id >= 3 ? bitmap(elevation) : null,
  ]);
  try {
    terrain = { img, id, relief: profile ? readRelief(profile) : null };
  } finally {
    delete cache[elevation];
  }
  thumbs[id] = await bitmap('art/land/thumb' + id + '.webp');
}
function unitArt(a) {
  let k = a.k,
    dir = 0;
  if (k === 'miner' && a.cargo >= 120) k = 'minerfull';
  if (a.moving && D[a.k].inf) k += 'walk' + (Math.sin(run.time * 21 + a.id) > 0 ? 'A' : 'B');
  let key = k + a.s;
  if (k === 'flak' || k === 'turret' || k === 'sam') key += '_' + ((Math.round((a.dir * 4) / Math.PI) + 8) % 8);
  const m = art[key];
  if (m.n) dir = (Math.round((a.dir * m.n) / (2 * Math.PI)) + m.n) % m.n;
  return [m, dir];
}
// Infantry occupy less than ten pixels at the widest zoom. Enlarge their
// art a little on the overview while preserving ground positions and ranges.
// The pointer code uses this exact scale when sampling the sprite's alpha.
function actorScale(a) {
  const d = D[a.k];
  if (d.inf) return clamp(1.08 / cam.z, 1, 1.55);
  if (a.k === 'fighter') return clamp(0.64 / cam.z, 1, 1.25);
  if (!d.b && !d.air && !d.water && d.size <= 70) return clamp(0.8 / cam.z, 1, 1.23);
  return 1;
}
// Use the same elevation for artwork, labels, targeting and box selection.
function flightPhase(a) {
  if (isParked(a)) return 0;
  const climb = a.liftOff == null ? 1 : clamp((run.time - a.liftOff) / 0.6, 0, 1);
  const phase = a.flight === 'return' ? Math.min(a.landing ?? 1, climb) : climb;
  return phase * phase * (3 - 2 * phase);
}
function flightHeight(a) {
  if (!D[a.k].air) return 0;
  const cruise = 52 + Math.sin(run.time * 3 + a.id) * 2;
  return 3 + (cruise - 3) * flightPhase(a);
}
const flightLabels = {
  patrol: '巡逻',
  intercept: '拦截',
  strike: '出击',
  return: '返航',
  resupply: '补给',
  ready: '待命',
  ferry: '转场',
  stranded: '等待机位',
};
// Cache one directional strip on first use, rather than cloning both full
// atlases. Comparing both original paint jobs preserves lights and metalwork.
function paintStrip(m) {
  const strip = makeCanvas(),
    w = (strip.width = m.w * (m.n || 1)),
    h = (strip.height = m.h),
    g = strip.getContext('2d', { willReadFrequently: true });
  function read(source) {
    g.clearRect(0, 0, w, h);
    g.drawImage(bank[source.file], source.x, source.y, w, h, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  }
  const pixels = read(m),
    red = pixels.data,
    blue = read(m.blue).data;
  const [dr, dg, db] =
    m.team === 2 ? [0.14, 0.6, -0.04] : m.team === 3 ? [-0.22, 0.12, 1.07] : [-0.3, 0.6, 0.75];
  for (let i = 0; i < red.length; i += 4) {
    const paint = (red[i] - blue[i] + blue[i + 2] - red[i + 2]) * 0.5;
    if (paint < 12) continue;
    red[i] += paint * dr;
    red[i + 1] += paint * dg;
    red[i + 2] += paint * db;
  }
  g.putImageData(pixels, 0, 0);
  return strip;
}
function drawSprite(g, m, f, x, y, w, h) {
  if (m.blue) {
    if (!m.strip) m.strip = paintStrip(m);
    g.drawImage(m.strip, m.w * f, 0, m.w, m.h, x, y, w, h);
  } else g.drawImage(bank[m.file], m.x + m.w * f, m.y, m.w, m.h, x, y, w, h);
}
function sprite(m, x, y, f = 0, r = 1) {
  let s = r / m.scale;
  drawSprite(ctx, m, f, x - m.ax * s, y - m.ay * s, m.w * s, m.h * s);
}
function bounded() {
  cam.z = clamp(cam.z, Math.max(0.45, vw / W, (vh * 2) / H), 3.4);
  cam.x = clamp(cam.x, vw / (2 * cam.z), W - vw / (2 * cam.z));
  cam.y = clamp(cam.y, vh / cam.z, H - vh / cam.z);
}
function panTo(a) {
  if (a) {
    cam.x = a.x;
    cam.y = 2 * groundY(a);
    bounded();
  }
}
function project(p) {
  return { x: (p.x - cam.x) * cam.z + vw / 2, y: (groundY(p) - cam.y * 0.5) * cam.z + vh / 2 };
}
function locate(x, y) {
  const wx = cam.x + (x - vw / 2) / cam.z;
  return { x: wx, y: unprojectY(wx, cam.y * 0.5 + (y - vh / 2) / cam.z) };
}
function zoomTo(z, x = vw / 2, y = vh / 2) {
  const a = locate(x, y);
  cam.z = z;
  bounded();
  cam.x = a.x - (x - vw / 2) / cam.z;
  cam.y = 2 * (groundY(a) - (y - vh / 2) / cam.z);
  bounded();
}
function base(s = 0) {
  return run.a.find((a) => a.s === s && a.k === 'hq') || run.a.find((a) => a.s === s && a.k === 'mcv');
}
const picked = () => run.a.filter((a) => sel.has(a.id) && a.hp > 0 && run.visible(a));
function circle(x, y, r, fill, stroke, h = r) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, r), Math.max(0.1, h), 0, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function diamond(x, y, w, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x, y - w / 4);
  ctx.lineTo(x + w / 2, y);
  ctx.lineTo(x, y + w / 4);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.stroke();
}
function label(x, y, text, color = '#fff', size = 13) {
  ctx.save();
  ctx.font = 'bold ' + size / cam.z + 'px system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#081a22ef';
  ctx.lineWidth = 3 / cam.z;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}
function particles(type, a, n = 1) {
  if (fx.length > 350) fx.splice(0, 35);
  for (let i = 0; i < n; i++)
    fx.push({
      type,
      x: a.x,
      y: groundY(a) - (a.z || 0),
      at: run.time,
      r: Math.random(),
      angle: Math.random() * 6.28,
      life: a.life || 0.7,
      color: a.color,
      size: a.size || 18,
    });
}
function fogOfWar() {
  const sx = mask.width / vw,
    sy = mask.height / vh;
  fog.setTransform(1, 0, 0, 1, 0, 0);
  fog.clearRect(0, 0, mask.width, mask.height);
  fog.fillStyle = '#08212d64';
  fog.fillRect(0, 0, mask.width, mask.height);
  fog.globalCompositeOperation = 'destination-out';
  fog.setTransform(
    sx * cam.z,
    0,
    0,
    sy * cam.z * 0.5,
    sx * (vw / 2 - cam.x * cam.z),
    sy * (vh / 2 - cam.y * cam.z * 0.5)
  );
  const left = cam.x - vw / (2 * cam.z),
    right = cam.x + vw / (2 * cam.z),
    top = cam.y - vh / cam.z,
    bottom = cam.y + vh / cam.z;
  for (let a of [...run.a, ...run.scans]) {
    if (a.s !== 0) continue;
    let r = a.k ? run.sight(a) : 790;
    if (a.x < left - r || a.x > right + r || a.y < top - r || a.y > bottom + r) continue;
    const yy = 2 * groundY(a);
    let gr = fog.createRadialGradient(a.x, yy, r * 0.69, a.x, yy, r * 1.14);
    gr.addColorStop(0, '#000');
    gr.addColorStop(1, '#0000');
    fog.fillStyle = gr;
    fog.fillRect(a.x - r * 1.15, yy - r * 1.15, r * 2.3, r * 2.3);
  }
  fog.globalCompositeOperation = 'source-over';
}
// Markers, camera, orders and radar taps use the same world-to-canvas ratios.
const miniX = (x) => (x * radarCanvas.width) / W;
const miniY = (y) => (y * radarCanvas.height) / H;
function minimapMark(a, command) {
  const x = Math.round(miniX(a.x)),
    y = Math.round(miniY(a.y)),
    r = command ? 7 : D[a.k].b ? 5 : 3;
  if (isFlying(a) && a.s === 0 && sel.has(a.id)) {
    mini.save();
    mini.translate(x, y);
    mini.rotate(Math.atan2(Math.sin(a.dir) / 2, Math.cos(a.dir)));
    mini.beginPath();
    mini.moveTo(12, 0);
    mini.lineTo(-8, -7);
    mini.lineTo(-4, 0);
    mini.lineTo(-8, 7);
    mini.closePath();
    mini.fillStyle = a.flight === 'return' ? '#ffcd64' : a.flight === 'strike' ? '#ff9771' : '#b2fff4';
    mini.strokeStyle = '#0a2032';
    mini.lineWidth = 2.5;
    mini.stroke();
    mini.fill();
    mini.restore();
    return;
  }
  mini.fillStyle = '#121719';
  mini.fillRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
  mini.fillStyle = teamColors[a.s];
  mini.fillRect(x - r, y - r, r * 2, r * 2);
  if (command || sel.has(a.id) || a.k === 'oil') {
    mini.strokeStyle = a.k === 'oil' ? '#ffe29f' : '#fff';
    mini.lineWidth = command ? 2.5 : 1.6;
    mini.strokeRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
  }
}
function rallyBuilding() {
  if (sel.size !== 1) return null;
  const a = run.alive(sel.values().next().value);
  return a?.s === 0 && a.rally && D[a.k].b ? a : null;
}
function routeLine(g, x, y, tx, ty, color) {
  g.save();
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(tx, ty);
  g.setLineDash([6, 4]);
  g.lineWidth = 3;
  g.strokeStyle = '#041821ad';
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = color;
  g.stroke();
  g.restore();
}
function rallyFlag(g, x, y) {
  g.save();
  g.translate(Math.round(x), Math.round(y));
  if (x > (g === mini ? radarCanvas.width : vw) - 23) g.scale(-1, 1);
  if (g === mini && y < 25) g.scale(1, -1);
  g.lineWidth = 2;
  g.strokeStyle = '#211708';
  g.fillStyle = '#ffca48';
  g.beginPath();
  g.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-1.5, 0);
  g.lineTo(-1.5, -24);
  g.lineTo(17, -24);
  g.lineTo(12, -18);
  g.lineTo(17, -13);
  g.lineTo(1.5, -13);
  g.lineTo(1.5, 0);
  g.fill();
  g.stroke();
  g.restore();
}
function minimap() {
  if (!run || !terrain) return;
  const { width: w, height: h } = radarCanvas;
  mini.drawImage(thumbs[terrain.id], 0, 0, w, h);
  mini.fillStyle = '#06111672';
  mini.fillRect(0, 0, w, h);
  // The outer range may exceed the phone's viewport, so keep it visible here.
  drawRanges(mini, true);
  // Keep command markers above the garrison even on the smallest radar.
  for (let a of visible) if (a.k !== 'mcv' && a.k !== 'hq') minimapMark(a, false);
  for (let a of visible) if (a.k === 'mcv' || a.k === 'hq') minimapMark(a, true);
  drawBombTargets(mini, true);
  for (let e of run.bullets)
    if (e.k === 'missile' && shotVisible(e)) {
      mini.strokeStyle = '#ff553d';
      mini.lineWidth = 3;
      mini.beginPath();
      mini.ellipse(miniX(e.x), miniY(e.y), miniX(e.radius), miniY(e.radius), 0, 0, Math.PI * 2);
      mini.stroke();
    }
  const rx = miniX(vw / cam.z),
    ry = miniY((vh * 2) / cam.z);
  mini.lineWidth = 2.5;
  mini.strokeStyle = '#f6ffe7';
  mini.strokeRect(miniX(cam.x) - rx / 2, miniY(unprojectY(cam.x, cam.y / 2)) - ry / 2, rx, ry);
  const rally = rallyBuilding();
  if (rally) {
    const { x, y } = rally.rally;
    routeLine(mini, miniX(rally.x), miniY(rally.y), miniX(x), miniY(y), '#ffce53');
    rallyFlag(mini, miniX(x), miniY(y));
  }
}
const chimneys = {
  power: [
    [-4, -74],
    [14, -65],
  ],
  refinery: [
    [38, -62],
    [23, -44],
  ],
  factory: [
    [63, -47],
    [50, -31],
  ],
};
const lighting = {
  hq: [12, -113],
  radar: [27, -69],
  airfield: [0, -100],
  dock: [-20, -68],
  missile: [6, -104],
};
// The two isometric facings share one footprint. Keep the low-detail sprite
// and alpha hit-test in sync with the high-detail rotated model.
function orientedSprite(a,m,x,y,f=0,scale=1){
  if(!a.turned) return sprite(m,x,y,f,scale);
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(-1,1);
  sprite(m,0,0,f,scale);
  ctx.restore();
}
function drawActor(a) {
  const t = run.time,
    x = a.x,
    y = groundY(a),
    d = D[a.k],
    scale = actorScale(a),
    [m, f] = unitArt(a);
  const up = flightHeight(a);
  const tile = modelTiles.get(a);
  const vertical = tile ? tile.lift / 0.8660254 : 1;
  const roof = ((m.ay * scale) / m.scale) * Math.max(1, vertical);
  const focus = sel.has(a.id),
    selected = focus || hover === a.id;
  if (
    d.air &&
    !drawModel(tile?.airShadow, x + up * 0.41, (isParked(a) ? y : terrainY(a.x, a.y)) + up * 0.1, scale)
  )
    circle(
      x + 1 + up * 0.115,
      (isParked(a) ? y : terrainY(a.x, a.y)) + 3,
      a.k === 'fighter' ? 24 * scale : 32,
      '#11191c5b',
      null,
      10
    );
  if (d.water && a.moving) {
    ctx.strokeStyle = '#defaff88';
    ctx.lineWidth = 1.3;
    for (let j = 0; j < 7; j++) {
      let p = (j / 7 + t * 0.66) % 1,
        dx = Math.cos(a.dir),
        dy = Math.sin(a.dir);
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.moveTo(x - dx * (28 + 68 * p) + dy * (20 + 24 * p), y - dy * (14 + 34 * p) - dx * (10 + 12 * p));
      ctx.lineTo(x - dx * 56 * p, y - dy * 28 * p);
      ctx.lineTo(x - dx * (28 + 68 * p) - dy * (20 + 24 * p), y - dy * (14 + 34 * p) + dx * (10 + 12 * p));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (selected) {
    const color = a.s === 0 ? (focus ? '#70ffe1' : '#d2fff8') : teamColors[a.s];
    ctx.lineWidth = 2 / cam.z;
    if (d.b) diamond(x, y, d.size * 1.12, color + '32', color);
    else {
      const r = isParked(a) ? 35 : Math.max(d.size * scale * 0.65, (sel.size > 4 ? 10 : 14) / cam.z);
      ctx.lineWidth = 4 / cam.z;
      circle(x, y, r, color + '39', '#07181bd1', r * 0.52);
      ctx.lineWidth = (focus ? 2 : 1.5) / cam.z;
      circle(x, y, r, null, color, r * 0.52);
    }
  }
  if (isFixedWing(a) && a.moving && !isParked(a) && !reducedMotion.matches) {
    // Align the engine trails with the current airframe.
    const angle = tile ? tile.pose.yaw : (f / m.n) * Math.PI * 2,
      bomber = a.k === 'jet';
    ctx.save();
    ctx.translate(x, y - up - (bomber ? 8 : 6.5) * scale);
    ctx.scale(scale, 0.5 * scale);
    ctx.rotate(angle);
    ctx.translate(bomber ? -36 : -31, 0);
    const length = ((a.flight === 'intercept' ? 48 : 26) + 3 * Math.sin(25 * t)) * clamp(up / 50, 0.1, 1);
    const trail = ctx.createLinearGradient(0, 0, -length, 0);
    trail.addColorStop(0, '#fff8bf');
    trail.addColorStop(0.23, '#a1eaffad');
    trail.addColorStop(1, '#72ceff00');
    ctx.fillStyle = trail;
    ctx.beginPath();
    for (const offset of bomber ? [-7.3, 7.3] : [0]) {
      ctx.moveTo(0, offset - 3);
      ctx.lineTo(-length, offset - 1);
      ctx.lineTo(-length, offset + 1);
      ctx.lineTo(0, offset + 3);
    }
    ctx.fill();
    ctx.restore();
  }
  if (d.b && a.k !== 'oil' && t - a.birth < 0.75) {
    let p = clamp((t - a.birth) * 1.5, 0, 1);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 150, y + 64, 300, -235 * (p + 0.1));
    ctx.clip();
    if (!drawModel(tile, x, y, scale)) orientedSprite(a,m,x,y,f);
    ctx.restore();
    if (p < 0.85) {
      ctx.fillStyle = '#ffcd6cbb';
      ctx.fillRect(x - d.size * 0.46, y + 43 - 200 * p, d.size * 0.92, 2);
    }
  } else if (!drawModel(tile, x, y - up, scale)) orientedSprite(a,m,x,y-up,f,scale);
  if (a.k === 'heli' && !modelTiles.has(a)) {
    ctx.save();
    ctx.translate(x, y - up - 23);
    ctx.scale(1, 0.5);
    ctx.rotate(isParked(a) ? Math.PI / 4 : t * 42);
    ctx.fillStyle = '#1f2937cc';
    ctx.fillRect(-37, -1.8, 74, 3.6);
    ctx.fillRect(-1.8, -37, 3.6, 74);
    if (!isParked(a)) circle(0, 0, 36, '#142a3717', '#c5d4d044');
    ctx.restore();
  }
  if (d.b && lighting[a.k] && Math.sin(t * 4 + a.id) > 0) {
    const [dx, height] = lighting[a.k],
      dy = height * vertical;
    circle(x + dx, y + dy, 4, '#ff43206a');
    circle(x + dx, y + dy, 1.7, '#ffad6d');
  }
  if (d.b && chimneys[a.k]) {
    for (let [dx, dy] of chimneys[a.k])
      for (let i = 0; i < 5; i++) {
        const p = (i * 0.2 + t * 0.6 + a.id * 0.17) % 1;
        ctx.globalAlpha = (1 - p) * 0.32;
        circle(x + dx + 12 * p + 3 * Math.sin(7 * p + dy), y + dy * vertical - p * 28, 2 + p * 9, '#dbded7');
      }
    ctx.globalAlpha = 1;
  }
  if (a.hp < a.max * 0.48 && !d.inf) {
    for (let j = 0; j < 6; j++) {
      let p = (j / 6 + t * 0.85) % 1;
      ctx.globalAlpha = (1 - p) * 0.74;
      circle(x + 8 * Math.sin(a.id + p * 3) + p * 11, y - up - (d.b ? 38 : 15) - p * 44, 3 + p * 10, '#332f29');
    }
    ctx.globalAlpha = 1;
  }
  if (a.mining) {
    for (let i = 0; i < 4; i++) {
      let p = (t * 2 + i / 4) % 1;
      circle(x + Math.cos(a.dir) * 25 + p * 8, y + Math.sin(a.dir) * 12 - 9 - p * 13, 2 - p, '#ffdd68');
    }
  }
  if ((a.healing && !isFieldSupport(a)) || a.repair)
    label(x - 26 / cam.z, y - up - roof - 10 / cam.z, '✚', '#87ff9f', 15);
  if (a.k === 'miner' && a.cargo && focus)
    label(x, y + 30, '矿 ' + Math.min(100, Math.floor(a.cargo / 4.8)) + '%', '#ffdc77', 11);
  if (selected || a.hp < a.max * 0.99 || (a.s !== 0 && a.k !== 'oil')) {
    const capacity = selected && a.s === 0 && a.k === 'airfield',
      gauge = capacity || (selected && isFixedWing(a) && a.s === 0);
    const ww = clamp(d.size * 0.68 * cam.z, gauge ? 30 : 22, 89) / cam.z,
      h = 4 / cam.z,
      xx = x - ww / 2,
      yy = y - up - roof - (gauge ? 11 : 5) / cam.z;
    ctx.fillStyle = '#091218d9';
    ctx.fillRect(xx - 1, yy - 1, ww + 2, h + 2);
    ctx.fillStyle =
      a.s !== 0
        ? teamColors[a.s]
        : a.hp < a.max * 0.32
        ? '#ff5533'
        : a.hp < a.max * 0.56
        ? '#fbce3e'
        : '#67e282';
    const remaining = (ww * a.hp) / a.max;
    ctx.fillRect(xx, yy, remaining, h);
    if (t - a.hit < 0.23) {
      ctx.globalAlpha = 1 - (t - a.hit) / 0.23;
      ctx.fillStyle = '#ffdf9c';
      ctx.fillRect(xx + remaining, yy, Math.min(ww - remaining, 9 / cam.z), h);
      ctx.globalAlpha = 1;
    }
    if (a.kills >= 2) label(xx - 7, yy + 4, a.kills >= 5 ? '★★' : '★', '#ffd253', 10);
    if (gauge) {
      const bottom = yy + 6 / cam.z;
      ctx.fillStyle = '#051821';
      ctx.fillRect(xx - 1 / cam.z, bottom - 1 / cam.z, ww + 2 / cam.z, 5 / cam.z);
      if (a.flight === 'resupply') {
        ctx.fillStyle = '#ffcd64';
        const duration = a.k === 'jet' ? BOMBER_REFILL : FIGHTER_REFILL;
        ctx.fillRect(xx, bottom, ww * clamp(1 - a.refill / duration, 0, 1), 3 / cam.z);
      } else {
        const { assigned, queued } = capacity ? run.airfieldSlots(a) : { assigned: a.ammo, queued: 0 };
        const count = capacity ? AIRFIELD_CAP : payload(a),
          gap = 2 / cam.z,
          width = (ww + gap) / count;
        for (let i = 0; i < count; i++) {
          ctx.fillStyle = i < assigned ? '#8aeaff' : i < assigned + queued ? '#ffcd64' : '#4e6069';
          ctx.fillRect(xx + width * i, bottom, width - gap, 3 / cam.z);
        }
      }
    }
  }
}
function drawMapLabels(nearby) {
  for (const a of nearby) {
    const oil = a.k === 'oil';
    if (!oil && (a.s === 0 || (a.k !== 'hq' && a.k !== 'mcv'))) continue;
    const m = art[a.k + a.s],
      y = groundY(a) - m.ay / m.scale - (a.repair ? 27 : 13) / cam.z;
    if (a.s === NEUTRAL) label(a.x, y, '油井', '#ffdc75', 12);
    else {
      const text = factions[run.p[a.s].c] + (oil ? ' +12/s' : ' · ' + D[a.k].name);
      label(a.x, y, text, teamColors[a.s], oil ? 12 : 13);
    }
  }
}

// Labels use CSS pixels, so zooming out never shrinks the text or its hit
// box. Reserve the bodies of other units first and keep label hits disjoint.
function unitMarkAt(x, y) {
  for (const m of unitMarks) {
    if (x < m.x || x > m.x + m.w || y < m.y || y > m.y + m.h) continue;
    const p = project(m.actor);
    if (
      Math.abs(p.x - m.px) < 1 &&
      Math.abs(p.y - m.py) < 1 &&
      run.alive(m.actor.id) === m.actor &&
      run.visible(m.actor)
    )
      return m.actor;
  }
  return null;
}
// Actor identity prevents gains leaking into the next battle. Keep the pad
// so a fighter resuming patrol can leave its last repair number at the field.
const healingPulses = new WeakMap();
function showHealing(a) {
  if (a.s !== 0 || !(a.amount > 0)) return;
  const patient = run.alive(a.id);
  if (patient?.s !== 0) return;
  const now = nowMs(),
    previous = healingPulses.get(patient);
  if (previous && now - previous.at < 420) previous.amount += a.amount;
  else
    healingPulses.set(patient, {
      at: now,
      amount: a.amount,
      repair: a.k !== 'medic',
      pad: patient.pad && { ...patient.pad, apron: patient.homeId },
    });
}
// A brief welding burst follows its recipient. Paint before
// labels so the spark never covers a name or changes its touch target.
function weldingBurst(x, y, age) {
  if (reducedMotion.matches || age >= 0.4) return;
  const p = age / 0.4;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 1 - p;
  circle(0, 0, 5, '#cbacff88');
  circle(0, 0, 2.5, '#f4ffff');
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#ffdc86';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const angle = -2.82 + i * 0.75;
    const reach = 3 + (10 + 3 * (i % 2)) * p;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    ctx.moveTo(dx * reach, dy * reach + 9 * p * p);
    ctx.lineTo(dx * (reach + 4), dy * (reach + 4) + 9 * p * p);
  }
  ctx.stroke();
  ctx.restore();
}
// Brackets are drawn above models in screen pixels. Only nearby, visible
// enemies enter this pass, including when a target leaves vision mid-order.
function drawFocus(nearby) {
  if (!sel.size) return;
  const aiming = mode === 'attack';
  const team = picked().filter(canFocus);
  if (!team.length) return;
  const target = aiming
    ? held
      ? held.pressed?.id
      : hover
    : team.find((a) => a.order?.kind === 'attack')?.order.id;
  if (!aiming && !target) return;
  let marked;
  ctx.save();
  for (const a of nearby) {
    if (!enemyTarget(a) || (!aiming && target !== a.id) || !team.some((v) => run.canFire(v, a))) continue;
    const active = target === a.id;
    const p = project(a),
      d = D[a.k],
      scale = cam.z * actorScale(a);
    const w = Math.max(15, d.size * scale * 0.51);
    const h = Math.max(12, w * (d.b ? 0.83 : 0.65));
    const x = Math.round(p.x),
      y = Math.round(p.y - flightHeight(a) * cam.z - (d.b ? d.size * 0.16 : d.inf ? 11 : 9) * scale);
    const leg = active ? Math.min(w * 0.55, 14) : 6;
    ctx.beginPath();
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        ctx.moveTo(x + dx * (w - leg), y + dy * h);
        ctx.lineTo(x + dx * w, y + dy * h);
        ctx.lineTo(x + dx * w, y + dy * (h - leg));
      }
    ctx.strokeStyle = '#230c0ba6';
    ctx.lineWidth = active ? 5 : 3;
    ctx.stroke();
    ctx.strokeStyle = active ? '#ff634a' : '#ffac87';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
    if (active) marked = a;
  }
  ctx.restore();
  return marked;
}
function drawUnitMarks(nearby) {
  const locked = drawFocus(nearby);
  unitMarks = [];
  const bodies = [],
    gains = [],
    now = nowMs(),
    candidates = [];
  for (const a of nearby) {
    const d = D[a.k],
      p = project(a),
      scale = cam.z * actorScale(a);
    const x = Math.round(p.x),
      y = Math.round(p.y - cam.z * flightHeight(a));
    const m = art[a.k + a.s];
    const ordnance = isFixedWing(a) && a.s === 0 && (sel.has(a.id) || hover === a.id);
    const rise = (m.ay * scale) / m.scale + (ordnance ? 6 : 0);
    const hw = d.size * scale * 0.43;
    bodies.push({ x: x - hw, y: y - rise * 0.9, w: hw * 2, h: rise * 0.9 + hw / 2 });
    if (d.b || (a.k === 'mcv' && a.s !== 0) || x < 0 || x > vw || y < 0 || y - rise > vh) continue;
    const gain = healingPulses.get(a);
    if (gain && a.hp > 0 && a.s === 0) {
      const age = (now - gain.at) / 900;
      if (age < 1) {
        if (gain.repair && !isFlying(a)) weldingBurst(x - hw * 0.54, y - rise * 0.32, age);
        const anchor = gain.pad ? project(gain.pad) : { x, y };
        gains.push({
          ...anchor,
          rise,
          hw,
          age,
          parked: !!gain.pad,
          repair: gain.repair,
          text: '+' + Math.ceil(gain.amount),
        });
      } else healingPulses.delete(a);
    }
    const active = sel.has(a.id),
      detail = locked === a || hover === a.id || (active && sel.size === 1);
    candidates.push({
      a,
      p,
      x,
      y,
      rise,
      hw,
      active,
      detail,
      priority: locked === a ? -1 : detail ? 0 : active ? 1 : a.s === 0 ? 2 : 3,
    });
  }
  if (!candidates.length) return;
  // Give different roles a label before repeating a nearby type.
  const seen = new Set();
  for (const unit of candidates) {
    const key = [unit.priority, unit.a.s, unit.a.k].join('/');
    unit.repeat = Number(seen.has(key));
    seen.add(key);
  }
  candidates.sort((a, b) => a.priority - b.priority || a.repeat - b.repeat || a.a.id - b.a.id);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { a, p, x, y, rise, hw, active, detail, repeat } of candidates) {
    // Each surviving role stays identifiable without a wall of repeated
    // nameplates. Health bars and hit testing on every unit are unaffected.
    const portable = typeof floatingHud !== 'undefined';
    if (portable && !detail && repeat && !a.mineIssue) continue;
    if (portable && active && sel.size === 1 && !a.mineIssue && !isFieldSupport(a) && !D[a.k].air) continue;
    const size = detail ? 12 : 11;
    const flight = D[a.k].air && a.s === 0 && (active || detail) && flightLabels[a.flight];
    const repairing = a.s === 0 && isAirRepairing(a) && statPower(run.p[0]);
    const role = active && a.s === 0 && plane(a.k) === 0 && a.order?.slot?.role;
    const rank = role && FORMATION_ROLES[role];
    const name =
      locked === a
        ? (mode === 'attack' ? '瞄准·' : '集火·') + shortUnitName(a.k)
        : flight ||
          (a.s === 0 &&
            (a.mineIssue || (detail && (a.k === 'miner' || (D[a.k].inf && isArmy(a)) || isFieldSupport(a)))))
        ? shortUnitName(a.k) + '·' + unitState(a)
        : detail && rank
        ? shortUnitName(a.k) + '·' + rank[0]
        : detail
        ? D[a.k].name
        : shortUnitName(a.k);
    const shield = a.s === 0 && a.hold,
      support = isFieldSupport(a) || repairing;
    const icons = (shield ? 12 : 0) + (support ? 12 : 0);
    const w = size * name.length + 10 + icons,
      h = size + 7;
    let left = clamp(x - Math.floor(w / 2), 2, vw - w - 2);
    const above = Math.round(y - rise - h - 9);
    let top = above;
    function free() {
      if (top < 1 || top + h > vh - 1) return false;
      const overlaps = (b) =>
        left < b.x + b.w + 2 && left + w + 2 > b.x && top < b.y + b.h + 2 && top + h + 2 > b.y;
      return !unitMarks.some(overlaps) && !bodies.some(overlaps)
        && (!portable || !interfaceBounds.some(overlaps));
    }
    // Leave a short leader for the inspected actor inside a tight crowd.
    // Avoid pushing a label directly above the next row of units.
    let placed = free();
    if (!placed && detail) {
      for (const offset of [14, 28, 42]) {
        top = above - offset;
        placed = free();
        if (placed) break;
      }
    }
    // Try a side label for an isolated role surrounded by other troops.
    if (!placed && (detail || !unitMarks.some((m) => m.actor.s === a.s && m.actor.k === a.k))) {
      const start = left;
      for (const dx of [-1, 1]) {
        left = dx < 0 ? Math.round(x - hw - w - 8) : Math.round(x + hw + 8);
        if (left < 2 || left + w > vw - 2) continue;
        top = Math.round(y - rise * 0.68 - h / 2);
        if (free()) {
          placed = true;
          break;
        }
      }
      if (!placed) left = start;
    }
    if (!placed) {
      if (a.k === 'mcv' || a.k === 'miner') continue;
      top = Math.round(y + hw * 0.65 + 5);
      if (!free() || bodies.some((b) => b.y >= top && b.y < top + h + 22 && b.x < left + w && b.x + b.w > left))
        continue;
    }
    const team = teamColors[a.s],
      color =
        a.s === 0 && a.mineIssue
          ? '#ffd580'
          : locked === a
          ? '#ff9173'
          : flight && !repairing && ['return', 'resupply', 'stranded'].includes(a.flight)
          ? '#ffcd64'
          : support && a.s === 0
          ? aidColor(a.k)
          : rank
          ? rank[1]
          : active && a.s === 0
          ? '#73ffe3'
          : team;
    const highlight = active || detail;
    const aboveUnit = top < y,
      startY = aboveUnit ? top + h : top,
      endY = aboveUnit ? y - rise - 4 : y + hw * 0.6;
    ctx.beginPath();
    if (x < left || x > left + w) {
      const side = x < left ? 1 : -1;
      ctx.moveTo(side > 0 ? left : left + w, top + h / 2);
      ctx.lineTo(x + side * hw, y - rise * 0.64);
    } else {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#071a24cf';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(left + 0.5, top + 0.5, w - 1, h - 1, 3);
    ctx.fillStyle = highlight ? color : '#061420e6';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = highlight ? '#071a24' : color;
    ctx.stroke();
    ctx.fillStyle = highlight ? '#05151c' : '#effaff';
    if (shield) {
      ctx.beginPath();
      ctx.moveTo(left + 4, top + 4);
      ctx.lineTo(left + 13, top + 4);
      ctx.lineTo(left + 12, top + 11);
      ctx.lineTo(left + 8.5, top + 14);
      ctx.lineTo(left + 5, top + 11);
      ctx.fill();
    }
    if (support) {
      const cx = left + (shield ? 21 : 9),
        cy = top + Math.floor(h / 2);
      ctx.save();
      if (a.k !== 'medic') {
        ctx.translate(cx - 6, cy - 6);
        ctx.scale(0.55, 0.55);
        ctx.fillStyle = highlight ? '#2e113e' : repairColor;
        drawWrench();
      } else {
        ctx.fillStyle = highlight ? '#06452c' : healColor;
        ctx.fillRect(cx - 5, cy - 2, 10, 4);
        ctx.fillRect(cx - 2, cy - 5, 4, 10);
      }
      ctx.restore();
    }
    ctx.font = 'bold ' + size + 'px system-ui,sans-serif';
    ctx.fillText(name, left + (w + icons) / 2, top + h / 2 + 0.5);
    unitMarks.push({ x: left, y: top, w, h, actor: a, px: p.x, py: p.y });
  }
  ctx.restore();
  if (gains.length) return { gains, bodies };
}

function drawHealing({ gains, bodies }) {
  // Reserve health bars, names, income and each number's full vertical travel.
  // Don't push tappable names around as the number fades.
  const blocked = bodies
    .map((b) => ({
      x: b.x + b.w / 2 - Math.max(b.w / 2, 13),
      y: b.y - 10,
      w: Math.max(b.w, 26),
      h: b.h + 10,
    }))
    .concat(unitMarks);
  const controls = markObstacles(blocked);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 13px system-ui,sans-serif';
  const travel = reducedMotion.matches ? 0 : 14;
  for (const { x, y, rise, hw, age, text, repair, parked } of gains) {
    // Parked aircraft are only 34 pixels apart at minimum zoom. Use the
    // space below their labels so the runway and health bars stay clear.
    const w = Math.ceil(ctx.measureText(text).width / 2) + (parked && cam.z < 0.55 ? 2 : 5);
    const bar = y - rise;
    const offset = Math.max(hw, 14) + w + 4;
    const positions = [
      [x, bar - 41],
      [x + offset, bar + 7],
      [x - offset, bar + 7],
      [x, y + hw / 2 + travel + 14],
    ];
    if (parked) {
      const below = y + hw * 0.65 + travel + 38;
      const edge = controls.w && below + 10 > controls.y ? controls.x : vw;
      positions.unshift([clamp(x, w + 2, edge - w - 2), below]);
      // Prefer a second row at the same pad over hiding one of four
      // simultaneous repairs behind another aircraft's name on narrow screens.
      for (const dy of [0, 18, 39]) {
        for (const dx of [0, 21, -21]) positions.push([clamp(x + dx, w + 2, edge - w - 2), below + dy]);
      }
      positions.push([x - offset, below - 11], [x + offset, below - 11]);
    }
    for (const [cx, cy] of positions) {
      const left = cx - w,
        right = cx + w,
        top = cy - 10 - travel,
        bottom = cy + 10;
      if (left < 2 || right > vw - 2 || top < 1 || bottom > vh - 1) continue;
      if (
        blocked.some((b) => left < b.x + b.w + 1 && right > b.x - 1 && top < b.y + b.h + 1 && bottom > b.y - 1)
      )
        continue;
      blocked.push({ x: left, y: top, w: w * 2, h: bottom - top });
      const py = cy - travel * (1 - (1 - age) ** 2);
      ctx.globalAlpha = Math.min(1, (1 - age) * 4);
      ctx.fillStyle = repair ? '#221234eb' : '#06271deb';
      ctx.beginPath();
      ctx.roundRect(left, py - 10, 2 * w, 20, 6);
      ctx.fill();
      ctx.fillStyle = repair ? repairColor : healColor;
      ctx.fillText(text, cx, py);
      break;
    }
  }
  ctx.restore();
}

// A patrol belongs to the ground location, even when every fighter in the
// squadron is away rearming. Draw it once per shared location on each map.
function drawFlightRoutes(g, small, planes) {
  const preview = mode === 'patrol' && patrolPreview;
  const sx = small ? radarCanvas.width / W : cam.z;
  const sy = small ? radarCanvas.height / H : cam.z / 2;
  const point = small ? (a) => ({ x: a.x * sx, y: a.y * sy }) : project;
  const centers = [],
    returns = new Set();
  g.save();
  if (!small) g.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (preview) centers.push(preview);
  else
    for (const a of planes) {
      if (a.patrol && centers.length < 4 && !centers.some((p) => between(p, a.patrol) < 25))
        centers.push(a.patrol);
      if (a.flight !== 'return' || returns.size >= 3 || returns.has(a.homeId)) continue;
      const home = run.alive(a.homeId);
      if (home?.k !== 'airfield' || home.s !== a.s) continue;
      const p = point(a),
        q = point(a.pad || home);
      routeLine(g, p.x, p.y - (small ? 0 : flightHeight(a) * cam.z), q.x, q.y, '#ffcd64');
      returns.add(a.homeId);
    }
  const rx = PATROL_RADIUS * sx,
    ry = PATROL_RADIUS * sy;
  for (const center of centers) {
    const { x, y } = point(center);
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#09272bcc';
    g.fillStyle = preview ? '#7fffa51d' : '#7fffa50c';
    g.lineWidth = small ? 5 : 3.5;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
    g.strokeStyle = '#8affb5';
    g.lineWidth = small ? 3 : 1.65;
    g.stroke();
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i * Math.PI) / 2);
      const r = i % 2 ? rx : ry;
      g.moveTo(-5, -r - 4);
      g.lineTo(6, -r);
      g.lineTo(-5, -r + 4);
      g.closePath();
      g.restore();
    }
    g.strokeStyle = '#0c2520';
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = '#8affb5';
    g.fill();
    // The center stays visible on phones when the perimeter is offscreen.
    g.beginPath();
    g.arc(0, 0, small ? 5 : 8, 0, 2 * Math.PI);
    g.fillStyle = '#102a2bcc';
    g.fill();
    g.lineWidth = small ? 3 : 1.5;
    g.strokeStyle = '#8affb5';
    g.stroke();
    if (!small) {
      g.fillStyle = '#8affb5';
      g.fillRect(-4, -1, 8, 2);
      g.fillRect(-1, -4, 2, 8);
      g.font = 'bold 11px system-ui,sans-serif';
      g.lineJoin = 'round';
      g.lineWidth = 3;
      g.strokeStyle = '#061f25';
      g.textAlign = 'center';
      g.strokeText('巡逻区', 0, 23);
      g.fillText('巡逻区', 0, 23);
    }
    g.restore();
  }
  g.restore();
}

// Draw after the fog and buildings so the selected impact point is still
// legible on top of a tall structure. Never follow a target into the fog.
function drawBombTargets(g, small = false) {
  if (!sel.size || plan || mode === 'patrol') return;
  const sx = small ? radarCanvas.width / W : cam.z,
    sy = small ? radarCanvas.height / H : cam.z / 2;
  const point = small ? (a) => ({ x: a.x * sx, y: a.y * sy }) : project;
  const targets = [];
  for (const plane of visible) {
    if (plane.k !== 'jet' || plane.s !== 0 || !sel.has(plane.id)) continue;
    const target = mode === 'bomb' ? bombPreview : plane.order?.kind === 'bomb' && plane.order;
    if (!target || targets.some((p) => between(p, target) < 25)) continue;
    targets.push(target);
    const p = point(plane),
      q = point(target);
    g.save();
    if (!small) g.setTransform(ratio, 0, 0, ratio, 0, 0);
    routeLine(g, p.x, p.y - (small ? 0 : flightHeight(plane) * cam.z), q.x, q.y, '#ff9771');
    if (mode==='bomb' && typeof floatingHud!=='undefined' && plane.homeId) {
      const home=run.alive(plane.homeId);
      if(home){
        const back=point(home);
        routeLine(g,q.x,q.y,back.x,back.y,'#64ffd0');
      }
    }
    g.translate(q.x, q.y);
    g.beginPath();
    g.ellipse(0, 0, D.jet.splash * sx, D.jet.splash * sy, 0, 0, 2 * Math.PI);
    g.fillStyle = mode === 'bomb' ? '#ff784d32' : '#ff784d19';
    g.fill();
    const r = small ? 10 : 6;
    if (!small) {
      g.moveTo(r, 0);
      g.arc(0, 0, r, 0, 2 * Math.PI);
    }
    for (let i = 0; i < 4; i++) {
      g.moveTo(r - 2, 0);
      g.lineTo(r + 6, 0);
      g.rotate(Math.PI / 2);
    }
    g.strokeStyle = '#30140dde';
    g.lineWidth = small ? 5 : 3.5;
    g.stroke();
    g.strokeStyle = '#ff9771';
    g.lineWidth = small ? 3 : 1.75;
    g.stroke();
    g.restore();
    if (targets.length === 4 || mode === 'bomb') break;
  }
}

// Range is measured on the ground, before the top-down projection halves y.
// Never paint another commander's technology or hidden orders.
function drawRanges(g, small = false) {
  if (mode === 'bomb' || (!plan && !sel.size)) return;
  const units = plan
    ? []
    : visible.filter((a) => a.s === 0 && sel.has(a.id) && (D[a.k].damage || D[a.k].healRange));
  const planes = units.filter((a) => D[a.k].air);
  if (planes.length) drawFlightRoutes(g, small, planes);
  if (mode === 'patrol') return;
  const focus =
    plan ||
    units.find((a) => a.id === hover) ||
    (units.length <= 4 && units.every((a) => a.k === units[0].k) && units[0]);
  if (!focus || (!D[focus.k].damage && !D[focus.k].healRange) || focus.k === 'jet') return;
  if (isParked(focus) || focus.flight === 'return' || (focus.k === 'fighter' && !focus.ammo)) return;
  const p = run.p[0],
    d = D[focus.k];
  const offline = d.b && p.out < p.use - (plan ? d.power : 0);
  const scaleX = small ? radarCanvas.width / W : 1;
  const scaleY = small ? radarCanvas.height / H : 0.5;
  const line = small ? 1.7 : 1 / cam.z;
  g.save();
  function rim(a, air, background = false) {
    const heal = D[a.k].healRange;
    const reach = heal ? (air ? 0 : heal) : weaponRange(p, a.k, air);
    if (!reach) return;
    const color = heal ? aidColor(a.k) : offline ? '#ffa382' : air ? '#60e2ff' : '#ffcb63';
    g.beginPath();
    g.ellipse(
      a.x * scaleX,
      small ? a.y * scaleY : groundY(a),
      reach * scaleX,
      reach * scaleY,
      0,
      0,
      Math.PI * 2
    );
    g.setLineDash(air ? [7 * line, 5 * line] : []);
    g.fillStyle = color + (background ? '08' : small ? '2b' : '0d');
    g.fill();
    if (!background) {
      g.lineWidth = 3 * line;
      g.strokeStyle = '#16212977';
      g.stroke();
    }
    g.lineWidth = (background ? 1.1 : 1.65) * line;
    g.strokeStyle = background ? color + '99' : color;
    g.stroke();
  }
  // Fainter rings show the other fixed batteries. Leave mobile escorts out
  // so a passing convoy can't make an unguarded site look safe.
  if (d.b && d.aa) {
    for (const a of visible) {
      if (a !== focus && a.s === 0 && a.hp > 0 && D[a.k].b && D[a.k].aa) rim(a, true, true);
    }
  }
  rim(focus, false);
  rim(focus, true);
  g.restore();
}
function drawOrders() {
  if (mode === 'patrol' || mode === 'bomb') return;
  const rally = rallyBuilding();
  ctx.save();
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (rally) {
    const p = project(rally),
      q = project(rally.rally);
    routeLine(ctx, p.x, p.y, q.x, q.y, '#ffce53');
  } else if (sel.size) {
    // The selected squad and its reserved positions share role colors.
    for (const id of sel) {
      const a = run.alive(id),
        order = a?.order;
      if (!order?.slot || a.s !== 0 || plane(a.k) !== 0 || dist(a, order) < 24) continue;
      if (order.kind === 'attack' && !visible.some((b) => b.id === order.id)) continue;
      const q = project(order);
      if (q.x < 0 || q.y < 0 || q.x > vw || q.y > vh) continue;
      const color = FORMATION_ROLES[order.slot.role][1];
      ctx.lineWidth = 1.6;
      circle(q.x, q.y, 8, '#091a22ac', color, 5);
      circle(q.x, q.y, 2.4, color, null, 1.6);
    }
    let lines = 0;
    for (const a of visible) {
      if (a.s !== 0 || !sel.has(a.id) || D[a.k].b) continue;
      if (a.k === 'jet' || isParked(a) || a.flight === 'return') continue;
      const order = a.flight === 'ferry' && a.patrol ? { ...a.patrol, kind: 'move' } : a.order;
      // Support crews may also serve nearby units while on escort duty.
      // Mixed groups retain their main attack/march line, never a red line to a friend.
      if (isFieldSupport(a) && (a.patient || a.tending || order?.kind === 'escort')) {
        const patient = run.alive(a.patient || a.tending || order?.id);
        if (patient?.s === 0 && (sel.size === 1 || hover === a.id || (sel.size <= 4 && !sel.has(patient.id)))) {
          const from = project(a),
            to = project(patient);
          const color = aidColor(a.k);
          routeLine(ctx, from.x, from.y, to.x, to.y, color);
          const radius = Math.max(14, D[patient.k].size * actorScale(patient) * cam.z * 0.74);
          ctx.lineWidth = 2;
          circle(to.x, to.y, radius, null, color, radius * 0.5);
        }
        continue;
      }
      const attack = order?.kind === 'attack',
        auto = (sel.size === 1 || a.flight === 'intercept') && a.victim && order?.kind !== 'move';
      const target = (attack || auto) && visible.find((b) => b.id === (attack ? order.id : a.victim));
      if ((!order || order.kind === 'patrol') && !target) continue;
      const p = project(a),
        q = project(target || order);
      p.y -= flightHeight(a) * cam.z;
      if (target) q.y -= flightHeight(target) * cam.z;
      const color = attack || target ? '#ff8163' : order.kind === 'move' ? '#b5e4ff' : '#93ffbb';
      // Keep one representative line instead of a fan of crossing paths.
      if (!lines || (sel.size <= 3 && !attack)) {
        routeLine(ctx, p.x, p.y, q.x, q.y, color);
        lines++;
        const r = target ? Math.max(13, D[target.k].size * 0.6 * cam.z) : 7;
        ctx.lineWidth = 2;
        circle(q.x, q.y, r, null, color, r * 0.52);
      }
      if (target || attack) break;
      if (order.slot && plane(a.k) === 0) continue;
      if (q.x < 0 || q.y < 0 || q.x > vw || q.y > vh) continue;
      ctx.lineWidth = 1;
      circle(q.x, q.y, 2.7, color, '#10291e');
    }
  }
  ctx.restore();
}

function shotVisible(shot) {
  // Our shots and rounds headed for our troops remain visible. Keep
  // strategic warnings in sync with the simulation's 550-unit danger zone.
  return (
    shot.s === 0 ||
    run.visible(shot) ||
    (shot.k === 'missile' && run.a.some((a) => a.s === 0 && between(a, shot) < 550 ** 2))
  );
}
function drawFallingBomb(b, p) {
  // Keep horizontal velocity after release. Vertical velocity increases until
  // impact, so the nose of the bomb pitches down along its actual trajectory.
  const dx = b.x - b.sx,
    start = shotY(b.sx, b.sy, true),
    dy = groundY(b) - start,
    fall = b.z - (b.endZ || 0),
    x = b.sx + dx * p,
    ground = terrainY(x, b.sy + (b.y - b.sy) * p),
    y = start + dy * p - b.z + fall * p * p;
  circle(x, ground, 9, '#12141aa6', null, 4);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy + 2 * fall * p, dx));
  const scale = clamp(0.8 / cam.z, 1, 1.6);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-11, -5);
  ctx.lineTo(-4, -3);
  ctx.bezierCurveTo(14, -9, 14, 9, -4, 3);
  ctx.lineTo(-11, 5);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#291914';
  ctx.stroke();
  ctx.fillStyle = '#ff853f';
  ctx.fill();
  ctx.fillStyle = '#fff2af';
  ctx.fillRect(1, -4, 3, 8);
  ctx.restore();
}
function drawEffects() {
  for (let b of run.bullets) {
    const p = b.t / b.duration;
    if (p < 0 || !shotVisible(b)) continue;
    if (b.k === 'jet') {
      drawFallingBomb(b, p);
      continue;
    }
    let x = b.sx + (b.x - b.sx) * p,
      y = (shotY(b.sx, b.sy, D[b.k]?.air) - b.z) * (1 - p) + (shotY(b.x, b.y, b.endZ > 60) - (b.endZ || 0)) * p;
    let arc = b.k === 'missile' ? 620 : ['siege', 'ship', 'volley', 'frigate'].includes(b.k) ? 105 : 6;
    y -= arc * 4 * p * (1 - p);
    if (b.k === 'missile') {
      circle(b.x, groundY(b), 348, '#f9301828', '#ff7343', 174);
      circle(b.x, groundY(b), 348 * (1 - p), null, '#ffe5ac', 174 * (1 - p));
      label(b.x, groundY(b), '导弹落点  ' + Math.ceil(b.duration - b.t), '#ffbea4', 16);
    }
    if (b.endZ > 60) {
      const interceptor = b.k === 'sam' || b.k === 'fighter';
      const dx = b.x - b.sx,
        dy = (b.y - b.sy) * 0.5 + b.z - b.endZ;
      const tail = Math.min(p, (interceptor ? 82 : 36) / Math.max(1, Math.hypot(dx, dy)));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - dx * tail, y - dy * tail + arc * (1 - 2 * p) * 4 * tail);
      ctx.lineWidth = interceptor ? 6 : 4;
      ctx.strokeStyle = '#58cfff66';
      ctx.stroke();
      ctx.lineWidth = interceptor ? 2.5 : 1.5;
      ctx.strokeStyle = '#a3f4ff';
      ctx.stroke();
      circle(x, y, interceptor ? 4.2 : 2.3, '#f3ffff', '#5bdbff');
      continue;
    }
    ctx.strokeStyle = b.damage > 30 ? '#ffdf88' : '#ffffb7';
    ctx.lineWidth = b.k === 'missile' ? 6 : b.damage > 30 ? 2.3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - (b.x - b.sx) * 0.055, y - (b.y - b.sy) * 0.027 + arc * (1 - 2 * p) * 0.15);
    ctx.stroke();
    circle(x, y, b.damage > 30 ? 3 : 1.5, '#fff2ac');
  }
  for (let e of fx) {
    let q = (run.time - e.at) / e.life;
    if (q < 0 || q >= 1) continue;
    ctx.globalAlpha = 1 - q;
    let r = e.size,
      x = e.x,
      y = e.y;
    if (e.type === 'boom') {
      let l = r * (0.28 + Math.sqrt(q)),
        gr = ctx.createRadialGradient(x, y, 0, x, y, l);
      if (q < 0.56) {
        gr.addColorStop(0, '#fffddb');
        gr.addColorStop(0.32, '#ffcf66');
        gr.addColorStop(0.69, '#f75417c9');
      } else {
        gr.addColorStop(0, '#594639');
        gr.addColorStop(0.6, '#332b23cc');
      }
      gr.addColorStop(1, '#251b0d00');
      circle(x, y - q * r * 0.26, l, gr);
      if (r >= 26) {
        ctx.lineWidth = 1.3 / cam.z;
        circle(x, y, l * 1.28, null, '#ffd07d62', l * 0.56);
      }
    } else if (e.type === 'debris') {
      let v = r * (0.36 + e.r) * q,
        dx = Math.cos(e.angle) * v,
        dy = Math.sin(e.angle) * v * 0.54 - r * Math.sin(q * 3) * 0.38;
      ctx.fillStyle = q < 0.45 ? '#ffcc71' : '#352c24';
      ctx.fillRect(x + dx, y + dy, 2 + e.r * 4, 2 + e.r);
    } else if (e.type === 'dust') {
      let n = e.r * 6 + 5;
      ctx.globalAlpha = 0.35 * (1 - q);
      circle(x + r * Math.cos(e.angle) * q, y + r * 0.4 * Math.sin(e.angle) * q - q * 8, n + q * 10, '#dac9aa');
    } else if (e.type === 'order') {
      let rad = r * (1.2 - q);
      ctx.lineWidth = 2.4 / cam.z;
      circle(x, y, rad, null, e.color, rad * 0.57);
      circle(x, y, 4, e.color);
    }
  }
  ctx.globalAlpha = 1;
  for (let s of run.scans)
    if (s.s === 0) {
      const r = (790 * ((s.until - run.time) % 2)) / 2;
      circle(s.x, groundY(s), r, '#68deff0e', '#7cd7dcaa', r * 0.5);
    }
}
// Screen-space labels retain their size and travel distance at every zoom.
// Leave the well's permanent ownership and production label readable.
function drawIncome(reserved) {
  if (!incomePulses.size) return;
  const now = nowMs();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [key, pulse] of incomePulses) {
    const age = (now - pulse.at) / (pulse.oil ? 1050 : 1550);
    if (age >= 1) {
      incomePulses.delete(key);
      continue;
    }
    if (key === 'hud') continue;
    const p = project(pulse);
    if (p.x < 0 || p.x > vw || p.y < 0 || p.y > vh) continue;
    const sprite = art[pulse.oil ? 'oil0' : 'refinery0'];
    const roof = p.y - (sprite.ay / sprite.scale) * cam.z;
    const start = roof - (pulse.oil ? 41 : 22);
    const rise = reducedMotion.matches ? 0 : 32 * (1 - (1 - age) ** 2);
    const y = start > 50 ? start - rise : p.y + ((sprite.h - sprite.ay) / sprite.scale) * cam.z + 48 - rise;
    ctx.font = '800 ' + (pulse.oil ? 14 : 16) + 'px system-ui, sans-serif';
    const w = Math.ceil(ctx.measureText(pulse.text).width / 2) + 6;
    const x = clamp(Math.round(p.x), w + 2, vw - w - 2);
    reserved?.push({ x: x - w, y: y - 11, w: 2 * w, h: 22 });
    ctx.globalAlpha = Math.min(1, (1 - age) * 3.5);
    ctx.fillStyle = '#07171fe8';
    ctx.beginPath();
    ctx.roundRect(x - w, y - 11, 2 * w, 22, 5);
    ctx.fill();
    ctx.fillStyle = pulse.oil ? '#88ffd1' : '#ffdc72';
    ctx.fillText(pulse.text, x, y);
  }
  ctx.restore();
}
// Render the raised terrain and all sprite feet in the same projected space.
// Old saves retain the original flat river crossings and bridge decks.
// The highlighted cells and the drop check share one rule. Match terrain
// height at the four corners so the lines meet even on uneven ground.
function drawBuildGrid(near) {
  const c = ctx,
    half = CELL / 2;
  const cells = run.buildCells(0, plan.k, plan.job, !!plan.batch);
  const snow = run.opt.map === 2 && !D[plan.k].water;
  c.save();
  c.lineJoin = 'round';
  for (let outline = 0; outline < 2; outline++) {
    c.beginPath();
    for (const v of cells) {
      if ((outline && !v.edges) || !near(v, CELL)) continue;
      const { x, y, edges } = v;
      const top = terrainY(x, y - half),
        right = terrainY(x + half, y),
        bottom = terrainY(x, y + half),
        left = terrainY(x - half, y);
      if (!outline) {
        c.moveTo(x, top);
        c.lineTo(x + half, right);
        c.lineTo(x, bottom);
        c.lineTo(x - half, left);
        c.closePath();
      } else {
        if (edges & 1) {
          c.moveTo(x, top);
          c.lineTo(x + half, right);
        }
        if (edges & 2) {
          c.moveTo(x + half, right);
          c.lineTo(x, bottom);
        }
        if (edges & 4) {
          c.moveTo(x, bottom);
          c.lineTo(x - half, left);
        }
        if (edges & 8) {
          c.moveTo(x - half, left);
          c.lineTo(x, top);
        }
      }
    }
    if (!outline) {
      c.fillStyle = snow ? '#008c6059' : '#26ea982d';
      c.fill();
    }
    c.lineWidth = (outline ? 1.65 : 0.75) / cam.z;
    c.strokeStyle = snow ? (outline ? '#065543e8' : '#075d524f') : outline ? '#8affcdde' : '#a0ffd653';
    c.stroke();
  }
  c.restore();
}
// Ghosts use the inexpensive sprite layer. They have no actor IDs or hit
// regions, and disappear the instant the corresponding order leaves the queue.
function drawReservedSites(near) {
  const c = ctx,
    z = cam.z;
  let n = 0;
  for (const lane of [0, 1]) {
    const q = run.p[0].queues[lane];
    for (const j of q) {
      n++;
      if (!j.site || j === plan?.job || !near(j.site, 150)) continue;
      const { x } = j.site,
        y = groundY(j.site),
        d = D[j.k];
      const active = j === q[0] && !run.prerequisite(0, j.k);
      c.save();
      c.lineWidth = 1.6 / z;
      c.setLineDash([5 / z, 3 / z]);
      diamond(x, y, d.size, '#56dfff45', '#a3edff');
      c.globalAlpha = active ? 0.55 : 0.34;
      orientedSprite(j.site,art[j.k + '0'],x,y);
      c.restore();
      const status = active ? (j.left ? Math.ceil(j.left) + 's' : '等扩建') : '已选址';
      label(x, y + d.size / 4 + 11 / z, plan ? n + ' ' + buildName(j.k) : status, '#a6eeff', 11);
    }
  }
}
function drawAlignment(p) {
  let best = null,
    limit = 10 * CELL;
  for (const b of run.siteStructures(0, p.job)) {
    if (b.s !== 0 || b.hp <= 0 || b.k !== p.k) continue;
    const dx = Math.abs(p.x - b.x),
      dy = Math.abs(p.y - b.y);
    if (dx + dy >= limit || Math.min(dx, dy, Math.abs(dx - dy)) > 0.01) continue;
    best = b;
    limit = dx + dy;
  }
  if (!best) return;
  ctx.save();
  ctx.strokeStyle = '#ffffbc';
  ctx.lineWidth = 1.5 / cam.z;
  ctx.setLineDash([5 / cam.z, 3 / cam.z]);
  ctx.beginPath();
  ctx.moveTo(best.x, groundY(best));
  ctx.lineTo(p.x, groundY(p));
  ctx.stroke();
  ctx.restore();
}
function visibleConstructionQueue() {
  if (!run || (mode && mode !== 'place') || held?.longPress) return null;
  const queues = run.p[0].queues;
  let lane = plan ? D[plan.k].tab : tab === 1 ? 1 : 0;
  if (!plan && queues[lane].length < 2) lane = 1 - lane;
  return queues[lane].length > 1 ? queues[lane] : null;
}
function drawConstructionQueue() {
  const q = visibleConstructionQueue();
  if (!q) return;
  const head = q[0],
    d = D[head.k];
  const next = q
    .slice(1)
    .map((j) => (j.site ? '✓' : '') + buildName(j.k))
    .join('  ›  ');
  const status = head.left || head.site ? buildingJobHint(head, true, 1) : '待放置';
  const title = (d.tab ? '防御' : '建造') + ' ' + q.length + '/' + BUILD_LIMIT;
  const c = ctx,
    x = 8,
    y = vh - 33 - constructionInset();
  c.save();
  c.font = 'bold 12px system-ui,sans-serif';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  const current = buildName(head.k) + ' ' + status;
  const w = Math.min(vw - 68, 89 + c.measureText(current + '  ›  ' + next).width);
  c.beginPath();
  c.roundRect(x, y, w, 26, 5);
  c.fillStyle = '#071922ed';
  c.fill();
  c.strokeStyle = '#72b7bc8a';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = '#f3c874';
  c.fillText(title, x + 8, y + 13, 53);
  const fw = Math.min(c.measureText(current).width, w * 0.36);
  c.fillStyle = '#79ffcf';
  c.fillText(current, x + 68, y + 13, fw);
  c.fillStyle = '#ddebf3';
  c.fillText('›  ' + next, x + 74 + fw, y + 13, Math.max(12, w - 81 - fw));
  c.fillStyle = '#6ff3c5';
  c.fillRect(x + 5, y + 24, (w - 10) * (1 - head.left / d.time), 2);
  c.restore();
}
function draw() {
  if (!vw || !run || !terrain) return;
  if (mode === 'place' && plan && !pendingPlan()) closeSitePlan();
  const c = ctx,
    z = cam.z,
    halfX = vw / (2 * z),
    halfY = vh / (2 * z),
    t = run.time;
  let x = cam.x - halfX,
    y = cam.y * 0.5 - halfY;
  const near = (a, p = 128) =>
    Math.abs(a.x - cam.x) < halfX + p && Math.abs(groundY(a) - cam.y * 0.5) < halfY + p;
  const kick = reducedMotion.matches ? 0 : clamp(shake, 0, 2.4);
  shake = kick * 0.68;
  c.setTransform(
    ratio * z,
    0,
    0,
    ratio * z,
    -x * z * ratio + (Math.random() - 0.5) * kick,
    -y * z * ratio + (Math.random() - 0.5) * kick
  );
  const margin = 3 / z;
  (terrain.relief ? drawRelief : drawTerrain)(
    x - margin,
    y - margin,
    2 * (halfX + margin),
    2 * (halfY + margin)
  );
  drawSurface(c, x, y, 2 * halfX, 2 * halfY);
  groundTracks.get(run)?.draw(c, x, y, 2 * halfX, 2 * halfY);
  c.lineWidth = 1.4 / z;
  const scene = run.world.map;
  for (let i = 0; i < (scene.atlas ? (scene.piers.length ? 630 : 0) : 136); i++) {
    const X = (241 * i + 11 * t) % (W - 5),
      mx = run.world.map,
      at = Math.floor(X);
    const Y = mx.atlas ? (i * 181.17) % (H / 2) : mx.top[at] + (mx.bottom[at] - mx.top[at]) * ((i * 0.618) % 1);
    if (
      X < x ||
      X > x + 2 * halfX ||
      Y < y ||
      Y > y + 2 * halfY ||
      (mx.atlas ? !run.world.mask[1][ix(X, Y * 2)] : mx.bridges.some((b) => Math.abs(b.x - X) < b.w / 2 + 10))
    )
      continue;
    c.fillStyle = '#d6f6ff3a';
    c.fillRect(X, Y, 5 + Math.sin(t * 2 + i) * 5, 1.45);
  }
  for (let o of run.ores)
    if (o.q > 1 && near(o, 68)) {
      const list = o.gem ? props.gem : props.gold;
      sprite(list[Math.floor(o.seed * list.length)], o.x, groundY(o), 0, 0.5 + 0.54 * Math.min(1, o.q / 510));
      if (Math.sin(t * 3 + o.id * 12) > 0.965) {
        let xx = o.x - 9 + 18 * o.seed,
          yy = groundY(o) - 14;
        c.fillStyle = '#fffac6';
        c.fillRect(xx - 4, yy, 9, 1);
        c.fillRect(xx, yy - 4, 1, 9);
      }
    }
  if (plan) drawBuildGrid(near);
  drawReservedSites(near);
  if (lastFog !== run.tickID || lastFog < 0) {
    visible = run.a.filter((a) => run.visible(a));
    lastFog = run.tickID;
  }
  let nearby = visible.filter((a) => near(a, 190));
  prepareModels(plan && plan.s === 0 ? nearby.concat(plan) : nearby);
  drawRanges(ctx);
  drawOrders();
  let ships = nearby.filter((a) => D[a.k].water && !D[a.k].b);
  for (let a of ships) drawActor(a);
  if (ships.length)
    for (let b of run.world.map.bridges) {
      const mx = run.world.map,
        column = Math.round(b.x),
        by = mx.top[column] - 36,
        w = b.w + 14,
        bx = b.x - w / 2,
        h = mx.bottom[column] - by + 36;
      if (ships.some((a) => Math.abs(a.x - b.x) < w / 2 + 100)) drawTerrain(bx, by, w, h);
    }
  const layers = nearby.filter((a) => !D[a.k].air && (!D[a.k].water || D[a.k].b));
  for (let a of run.trees)
    if (near(a, 125) && !nearby.some((b) => D[b.k].b && inDiamond(a.x, a.y, b, D[b.k].size + 75)))
      layers.push(a);
  layers.sort((a, b) => a.y - b.y);
  for (let a of layers)
    if (a.prop) {
      const list = props[a.prop];
      if (nearby.some((b) => !D[b.k].b && Math.abs(a.x - b.x) < 40 && b.y < a.y && b.y > a.y - 135))
        c.globalAlpha = 0.32;
      sprite(list[Math.floor(a.seed * list.length)], a.x, groundY(a), 0, a.scale);
      c.globalAlpha = 1;
    } else drawActor(a);
  for (let a of nearby) if (D[a.k].air) drawActor(a);
  fogOfWar();
  c.drawImage(mask, x, y, 2 * halfX, 2 * halfY);
  drawBombTargets(ctx);
  drawEffects();
  drawMapLabels(nearby);
  if (plan) {
    let x = plan.x,
      y = groundY(plan),
      bad = previewError(),
      d = D[plan.k],
      color = bad ? '#ff5734' : '#69ffb3';
    if (!bad) drawAlignment(plan);
    c.lineWidth = 2.6 / z;
    diamond(x, y, d.size, color + '69', color);
    c.globalAlpha = 0.77;
    if (!drawModel(modelTiles.get(plan), x, y, 1)) orientedSprite(plan,art[plan.k + '0'],x,y);
    c.globalAlpha = 1;
    label(x, y + d.size / 4 + 14 / z, bad || (plan.batch ? '点此定址' : '点此建造'), color, 14);
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  let healing;
  if (!plan) {
    const rally = rallyBuilding();
    if (rally) {
      const p = project(rally.rally);
      rallyFlag(c, p.x, p.y);
    }
    healing = drawUnitMarks(nearby);
  } else unitMarks = [];
  drawIncome(healing?.bodies);
  if (healing) drawHealing(healing);
  if (typeof floatingHud === 'undefined') drawConstructionQueue();
  if (held?.path && mode === 'line') drawLinePreview(c, held);
  if (typeof floatingHud === 'undefined') drawCommandRing(c);
  if (box) {
    c.lineWidth = 1.3;
    c.strokeStyle = '#80fee1';
    c.fillStyle = '#20e5c221';
    c.fillRect(box.x, box.y, box.w, box.h);
    c.strokeRect(box.x, box.y, box.w, box.h);
  }
  let a = nearby.find((u) => u.s === 0 && u.k === 'mcv' && sel.has(u.id) && !u.moving);
  tagPos = null;
  if (typeof floatingHud === 'undefined' && a && mode === '' && sel.size === 1) {
    const p = project(a);
    if (p.x > 60 && p.x < vw - 60 && p.y > 65 && p.y < vh - 82) {
      tagPos = { x: p.x - 55, y: p.y + Math.min(50, z * 35 + 10), w: 110, h: 36 };
      let { x, y, w, h } = tagPos;
      c.fillStyle = '#071618ec';
      c.strokeStyle = '#ffce63';
      c.lineWidth = 1.5;
      c.beginPath();
      c.roundRect(x, y, w, h, 3);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffcf69';
      c.font = 'bold 14px system-ui';
      c.textAlign = 'center';
      c.fillText('展开基地车', p.x, y + 23);
      c.beginPath();
      c.moveTo(p.x - 5, y);
      c.lineTo(p.x, y - 5);
      c.lineTo(p.x + 5, y);
      c.fill();
    }
  }
  if (nowMs() - lastMini > 95) {
    lastMini = nowMs();
    minimap();
  }
}
