'use strict';
const $ = (id) => document.getElementById(id);
const nowMs = () => performance.now();
const makeCanvas = () => document.createElement('canvas');
const stage = $('field'),
  ctx = stage.getContext('2d', { alpha: false }),
  radarCanvas = $('radar'),
  mini = radarCanvas.getContext('2d', { alpha: false });
const mask = document.createElement('canvas'),
  fog = mask.getContext('2d');
const repairTool = new Path2D(paths.repair);
function drawWrench() {
  ctx.fill(repairTool);
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const landURL = (p) => (p.startsWith('art/land/') ? p + '?v=18' : p);
const jsonFile = (p) =>
  window.PACK
    ? Promise.resolve(PACK[p])
    : fetch(
        p === 'art/units/manifest.json'
          ? p + '?v=10'
          : p === 'art/structures/manifest.json'
          ? p + '?v=4'
          : landURL(p)
      ).then((r) => {
        if (!r.ok) throw Error(p);
        return r.json();
      });
async function modelBytes() {
  if (window.PACK) {
    const raw = atob(PACK['art/models.bin']);
    const data = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
    return data.buffer;
  }
  const response = await fetch('art/models.bin?v=18');
  if (!response.ok) throw Error('模型文件 ' + response.status);
  return response.arrayBuffer();
}
function bitmap(p) {
  if (!cache[p])
    cache[p] = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => {
        delete cache[p];
        rej(Error(p));
      };
      img.src = window.PACK ? PACK[p] : landURL(p);
    });
  return cache[p];
}
async function prepareAtlas(img, path) {
  return path !== 'land' && window.createImageBitmap ? await createImageBitmap(img).catch(() => img) : img;
}
function portrait(k, s = 0) {
  if (portraits[k + s]) return portraits[k + s];
  const c = document.createElement('canvas');
  c.width = 168;
  c.height = 98;
  const g = c.getContext('2d'),
    m = art[k + s],
    dir = m.n ? 2 : 0;
  const size = Math.min(c.width / m.w, c.height / m.h) * 1.09;
  const w = m.w * size,
    h = m.h * size;
  g.imageSmoothingQuality = 'high';
  drawSprite(g, m, dir, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return (portraits[k + s] = c.toDataURL());
}
let orderBarHeight = 0;
function constructionInset() {
  return orderBarHeight || (!$('teamRail').hidden ? 46 : 0);
}
function resize() {
  if (!run) return;
  vw = stage.clientWidth;
  vh = stage.clientHeight;
  orderBarHeight = Math.max(
    0,
    stage.getBoundingClientRect().bottom - $('commands').getBoundingClientRect().top
  );
  ratio = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4200000 / (vw * vh)));
  stage.width = Math.round(vw * ratio);
  stage.height = Math.round(vh * ratio);
  mask.width = Math.ceil(vw / 4);
  mask.height = Math.ceil(vh / 4);
  bounded();
  lastMini = lastFog = -10;
}
// The overview uses the same ground coordinates as radar and leaves all orders untouched.
function mapPin(point, kind, color, label = '') {
  return (
    '<span class="mapPin ' +
    kind +
    '" style="left:' +
    (100 * point.x) / W +
    '%;top:' +
    (100 * point.y) / H +
    '%;--team:' +
    color +
    '">' +
    label +
    '</span>'
  );
}
function startPins(size) {
  return fieldStarts[opt.map]
    .slice(0, size)
    .map(([x, y], s) =>
      mapPin({ x: (x * W) / 1254, y: (y * H) / 1254 }, 'basePin', teamColors[s], s ? String(s) : '我')
    )
    .join('');
}
function updateCameraFrame() {
  const frame = $('cameraFrame');
  if (!frame) return;
  const width = vw / cam.z,
    height = (2 * vh) / cam.z;
  frame.style.left = (100 * (cam.x - width / 2)) / W + '%';
  frame.style.top = (100 * (unprojectY(cam.x, cam.y * 0.5) - height / 2)) / H + '%';
  frame.style.width = (100 * width) / W + '%';
  frame.style.height = (100 * height) / H + '%';
}
function overviewPins() {
  const markers = [];
  const scouts = run.a.filter((u) => u.s === 0 && u.hp > 0);
  for (const node of run.ores) {
    if (node.q <= 1) continue;
    if (
      scouts.some((a) => between(node, a) <= run.sight(a) ** 2) ||
      run.scans.some((a) => a.s === 0 && between(node, a) < 790 ** 2)
    )
      markers.push(mapPin(node, 'orePin', node.gem ? '#81faff' : '#ffdc71'));
  }
  for (const a of run.a) {
    if (a.hp <= 0 || !run.visible(a)) continue;
    const color = teamColors[a.s];
    if (a.k === 'mcv' || a.k === 'hq')
      markers.push(mapPin(a, 'basePin', color, '<b>' + (a.s ? factions[run.p[a.s].c] : '我') + '</b>'));
    else if (a.k === 'oil') markers.push(mapPin(a, 'oilPin', color));
    else markers.push(mapPin(a, D[a.k].b ? 'structurePin' : 'unitPin', color));
  }
  markers.push('<span id="cameraFrame"></span>');
  return markers.join('');
}
function markObstacles(blocked) {
  const buttons = $('zoom');
  const controls = {
    x: buttons.offsetLeft,
    y: buttons.offsetTop,
    w: buttons.offsetWidth,
    h: buttons.offsetHeight,
  };
  blocked.push(controls);
  const origin = stage.getBoundingClientRect();
  for (const panel of [buildingMenu, $('commands'), $('teamRail'), $('contact')]) {
    if (panel.hidden) continue;
    const r = panel.getBoundingClientRect();
    if (r.top < origin.bottom)
      blocked.push({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
  }
  return controls;
}
function drawTerrain(x, y, w, h) {
  const image = terrain.img;
  const sx = image.naturalWidth / W;
  const sy = (image.naturalHeight * 2) / H;
  ctx.drawImage(image, x * sx, y * sy, w * sx, h * sy, x, y, w, h);
}
const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('tide-' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  put(key, v) {
    try {
      localStorage.setItem('tide-' + key, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
function showFundsGain(total, previous) {
  const gain = $('fundsGain');
  gain.textContent = total.text;
  if (total !== previous) {
    for (const animation of gain.getAnimations()) animation.cancel();
    gain.hidden = false;
    const offset = reducedMotion.matches ? 0 : 4;
    const animation = gain.animate(
      [
        { opacity: 0.6, transform: 'translateY(' + offset + 'px)' },
        { opacity: 1, transform: 'none', offset: 0.13 },
        { opacity: 1, transform: 'none', offset: 0.78 },
        { opacity: 0, transform: 'none' },
      ],
      1200
    );
    animation.onfinish = () => {
      if (!gain.getAnimations().length) gain.hidden = true;
    };
  }
}
function hideTip() {
  $('tip').hidden = true;
}
function showBoxHint() {
  $('modeHint').textContent = '拖动框选，松开选中';
  $('modeHint')._value = null;
  $('modeHint').hidden = false;
}
function setCursor(p) {
  stage.style.cursor = mode ? 'crosshair' : hover || inTag(p) ? 'pointer' : 'crosshair';
}
