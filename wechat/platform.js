'use strict';
// No DOM adapter. WeChat owns the first canvas, clocks, storage and package loading.
const nowMs = () => Date.now();
const display = wx.createCanvas();
function makeCanvas(w = 1, h = 1) {
  const c = wx.createCanvas();
  c.width = w;
  c.height = h;
  return c;
}
function context(c) {
  const g = c.getContext('2d');
  if (!g.ellipse)
    g.ellipse = function (x, y, rx, ry, rotation, start, end, ccw) {
      this.save();
      this.translate(x, y);
      this.rotate(rotation);
      this.scale(rx, ry);
      this.arc(0, 0, 1, start, end, ccw);
      this.restore();
    };
  if (!g.roundRect)
    g.roundRect = function (x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y);
      this.quadraticCurveTo(x + w, y, x + w, y + r);
      this.lineTo(x + w, y + h - r);
      this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      this.lineTo(x + r, y + h);
      this.quadraticCurveTo(x, y + h, x, y + h - r);
      this.lineTo(x, y + r);
      this.quadraticCurveTo(x, y, x + r, y);
      this.closePath();
    };
  if (!g.setLineDash) g.setLineDash = () => {};
  return g;
}
const ui = context(display),
  stage = makeCanvas(),
  ctx = context(stage),
  radarCanvas = makeCanvas(320, 192),
  mini = context(radarCanvas),
  mask = makeCanvas(),
  fog = context(mask),
  reducedMotion = { matches: false };
const storage = {
  get(key, fallback) {
    try {
      const raw = wx.getStorageSync('tide-' + key);
      return raw ? JSON.parse(raw) ?? fallback : fallback;
    } catch (_) {
      return fallback;
    }
  },
  put(key, value) {
    try {
      const name = 'tide-' + key;
      if (value == null) wx.removeStorageSync(name);
      else wx.setStorageSync(name, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn('本机存档写入失败', e.message);
      return false;
    }
  },
};
const soundContexts = [];
function wxSoundContext() {
  if (!wx.createWebAudioContext) throw Error('此设备不支持 Web Audio');
  const c = wx.createWebAudioContext();
  soundContexts.push(c);
  return c;
}
function silence() {
  music.stop();
  for (const c of soundContexts)
    if (c.state === 'running' && c.suspend) Promise.resolve(c.suspend()).catch(() => {});
}
function sounds() {
  sfx.setVolume(volume.effects);
  music.setVolume(volume.music);
  if (volume.music && run && !paused && !commandPause) music.play();
  else music.stop();
}
function drawWrench() {
  ctx.beginPath();
  ctx.moveTo(20, 4);
  ctx.lineTo(19, 10);
  ctx.lineTo(14, 13);
  ctx.lineTo(7, 21);
  ctx.lineTo(3, 21);
  ctx.lineTo(1, 17);
  ctx.lineTo(10, 9);
  ctx.lineTo(11, 4);
  ctx.lineTo(17, 1);
  ctx.lineTo(14, 6);
  ctx.lineTo(17, 8);
  ctx.closePath();
  ctx.fill();
}
const packages = new Map();
function loadPackage(name) {
  if (!packages.has(name)) {
    const promise = new Promise((resolve, reject) => {
      const task = wx.loadSubpackage({
        name,
        success: resolve,
        fail: (err) => reject(Error(name + ' ' + err.errMsg)),
      });
      if (task?.onProgressUpdate)
        task.onProgressUpdate((e) => {
          loadProgress[name] = e.progress;
        });
    }).catch((e) => {
      packages.delete(name);
      throw e;
    });
    packages.set(name, promise);
  }
  return packages.get(name);
}
const loadProgress = {};
const jsonFile = (p) => assetMetadata[p];
const prepareAtlas = (img) => img;
async function modelBytes() {
  await loadPackage('models');
  const fs = wx.getFileSystemManager();
  return new Promise((resolve, reject) =>
    fs.readFile({
      filePath: 'models/tide.bin',
      success: (result) => resolve(result.data),
      fail: reject,
    })
  );
}
function fileImage(file) {
  return new Promise((resolve, reject) => {
    const img = wx.createImage();
    img.onload = () => resolve(img);
    img.onerror = () => reject(Error('无法加载 ' + file));
    img.src = file;
  });
}
function bitmap(p) {
  if (!cache[p]) {
    const file = p.replace(/^art\/(land|units|structures)\//, '');
    const load = /^height\d\.png$/.test(file)
      ? fileImage('map' + file[6] + '/height.png')
      : /^\d\.webp$/.test(file)
      ? Promise.all([0, 1, 2, 3].map((n) => fileImage('map' + file[0] + '/' + n + '.jpg')))
      : fileImage(file.replace(/\.webp$/, '.jpg'));
    cache[p] = load.catch((e) => {
      delete cache[p];
      throw e;
    });
  }
  return cache[p];
}
function drawTerrain(x, y, w, h) {
  // Clip each read, including shake margins, to valid texture coordinates.
  const tw = W / 2,
    th = H / 4;
  for (let j = 0; j < 4; j++) {
    const left = (j % 2) * tw,
      top = (j >> 1) * th;
    const dx = Math.max(x, left),
      dy = Math.max(y, top);
    const dw = Math.min(x + w, left + tw) - dx,
      dh = Math.min(y + h, top + th) - dy;
    if (dw <= 0 || dh <= 0) continue;
    const img = terrain.img[j],
      sx = img.width / tw,
      sy = img.height / th;
    ctx.drawImage(img, (dx - left) * sx, (dy - top) * sy, dw * sx, dh * sy, dx, dy, dw + 0.4, dh + 0.4);
  }
}
function releaseTemporaryArt() {
  releaseModels(!!run);
  hitMasks.clear();
  releaseRelief();
  for (const sprite of Object.values(art)) if (sprite.strip) delete sprite.strip;
  if (!run && !loading && terrain) {
    delete cache['art/land/' + terrain.id + '.webp'];
    terrain = null;
  }
}
let sw = 0,
  sh = 0,
  safeX = 0,
  rightGap = 0,
  safeBottom = 0,
  capsuleX = 0,
  barH = 0,
  buttonH = 0,
  sideW = 0,
  uiRatio = 1;
function resize() {
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  sw = info.windowWidth;
  sh = info.windowHeight;
  const safe = info.safeArea || { left: 0, right: sw, bottom: sh };
  safeX = clamp(safe.left || 0, 0, sw * 0.12);
  rightGap = clamp(sw - safe.right, 0, sw * 0.12);
  safeBottom = clamp(sh - safe.bottom, 0, 28);
  const menu = wx.getMenuButtonBoundingClientRect?.();
  capsuleX = menu?.left > sw * 0.55 ? menu.left - 8 : sw - rightGap;
  barH = Math.max(40, Math.min(66, (menu?.bottom || 34) + 5));
  buttonH = clamp(sh * 0.121, 42, 58);
  sideW = Math.round(clamp((sw - safeX - rightGap) * 0.245, 156, 244));
  vw = Math.floor(sw - safeX - sideW - rightGap);
  vh = Math.floor(sh - barH - buttonH - safeBottom);
  uiRatio = clamp(Math.min(info.pixelRatio || 1, Math.sqrt(2300000 / (sw * sh))), 1, 2);
  display.width = Math.round(sw * uiRatio);
  display.height = Math.round(sh * uiRatio);
  // Preserve a 1:1 pixel copy from the field to the phone display. The
  // uiRatio budget already bounds the total number of pixels on tablets.
  ratio = uiRatio;
  stage.width = Math.round(vw * ratio);
  stage.height = Math.round(vh * ratio);
  mask.width = Math.ceil(vw / 4);
  mask.height = Math.ceil(vh / 4);
  bounded();
  lastFog = lastMini = -100;
}
function constructionInset() {
  return !mode && squadKeys.some((n) => groups[n]) ? 40 : 0;
}
function markObstacles(blocked) {
  const rect = { x: vw - 42, y: vh - 80, w: 42, h: 80 };
  blocked.push(rect, { x: vw - 58, y: 0, w: 58, h: 78 });
  if (!mode && squadKeys.some((n) => groups[n]))
    blocked.push({ x: 0, y: vh - 43, w: 62 * squadKeys.filter((n) => groups[n]).length + 10, h: 43 });
  return rect;
}
function hideTip() {}
function showBoxHint() {
  announce('拖动框选，松开选中');
}
function setCursor() {}
function showFundsGain() {} // The canvas HUD reads incomePulses directly.
