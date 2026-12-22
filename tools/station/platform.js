// Compiled next to the shared world renderer. No wx or tt API in the bundle.
import { front } from '../battle.js';
function nowMs() {
  return Date.now();
}
function makeCanvas(w = 1, h = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
let app = null,
  defense = null,
  dirty = true,
  hidden = false,
  screenMessage = '',
  loadingError = '',
  previousChoice = '',
  suspended = false,
  completed = false,
  missionSeen = false;
let writableBattle = false;
const storage = {
  get(k, fallback) {
    return app?.archive.get(k, fallback) ?? fallback;
  },
  put(k, value) {
    if (k === 'battle' && !writableBattle) return false;
    if (k === 'battle' && value && tracking) value.stationView = cameraSave();
    return app?.archive.put(k, value) ?? false;
  },
};
const sfx = {
  unlock() {
    app.audio.unlock();
  },
  play(k, v = 1, _pan = 0, distance = 0) {
    if (!app || hidden || !volume.effects || distance > 1.15) return;
    app.audio.play(k, Math.min(1, (v * volume.effects) / 55) * (1 - Math.min(distance, 0.95) * 0.6));
  },
};
function sounds() {
  app?.audio.background(!!volume.music && !hidden && !commandPause && !paused);
}
function jsonFile(p) {
  return assetMetadata[p];
}
const prepareAtlas = (img) => img;
const pathFor = (file) => (app.host.assetRoot || 'detail/assets/') + file;
async function modelBytes() {
  const response = await fetch(pathFor('models/tide.bin'));
  if (response.ok === false) throw Error('模型未载入');
  return response.arrayBuffer();
}
function fileImage(file) {
  return new Promise((ok, no) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = () => no(Error('素材未载入 ' + file));
    image.src = pathFor(file);
  });
}
function resize() {
  if (!app) return;
  const { box: b, width, height, scale } = app;
  sw = vw = width;
  sh = vh = height;
  safeX = b.x;
  safeTop = b.y;
  rightGap = width - b.x - b.w;
  safeBottom = height - b.y - b.h;
  capsuleX = b.x + b.w;
  capsuleBottom = b.y;
  buttonH = clamp(b.h * 0.077, 48, 56);
  ratio = uiRatio = Math.min(scale, touchSettings.economy ? 1.25 : 2);
  const w = Math.round(vw * ratio),
    h = Math.round(vh * ratio);
  if (stage.width !== w || stage.height !== h) {
    stage.width = w;
    stage.height = h;
    mask.width = Math.ceil(vw / 4);
    mask.height = Math.ceil(vh / 4);
  }
  bounded();
  lastFog = lastMini = -100;
  hud();
}
function hud() {
  dirty = true;
}
function constructionInset() {
  return safeBottom + buttonH + 48;
}
function pageCards(delta) {
  cardPage = (cardPage + cardPages + delta) % cardPages;
  hud();
}
function pageCommands(delta) {
  operationPage = (operationPage + operationPages + delta) % operationPages;
  hud();
}
function announce(text, tone, seconds = 2) {
  screenMessage = text;
  toastUntil = nowMs() + seconds * 1000;
  if (tone) sfx.play(tone);
  hud();
}
function cancelTouches() {
  resetBuildTouch();
  if (aimDrag) {
    clearMode();
    aimDrag = null;
  }
  presses.clear();
  resetFieldInput();
}
function panel(name) {
  cancelTouches();
  sheet = name;
  previousChoice = '';
  paused = !!sheet;
  toastUntil = 0;
  acc = 0;
  sounds();
  hud();
}
function studyMenu() {
  panel('study');
}
function finish() {
  if (!run.opt.drill) storage.put('battle', null);
  panel('finish');
  sfx.play(run.result === 0 ? 'win' : 'lose');
}
function frontCamera() {
  const box = app.box;
  const zoom = app.wide
    ? clamp((box.h - 68) / 473, 0.45, 1.06)
    : clamp(Math.min(box.w / 506, (box.h - 244) / 452), 0.34, 1.06);
  const center = box.h * 0.5 - (box.h < 530 ? 34 : 20);
  cam = {
    x: front.x + (sw / 2 - box.x - box.w / 2) / zoom,
    y: 2 * groundY(front) + (2 * (sh / 2 - box.y - center)) / zoom,
    z: zoom,
  };
  if (app.wide) centerStation(front);
  bounded();
  lastMini = lastFog = -100;
}
function pointAtHome() {
  const b = base();
  if (!b) return;
  clearMode();
  choose([b]);
  tab = 0;
  drawer = b.k === 'hq';
  cam.z = b.k === 'mcv' ? 1.37 : homeZoom();
  panTo(b);
  lastMini = lastFog = -100;
}
