import { Defense } from './battle.js';
import { createScene } from './scenes/feed.js';
import { createArchive, makeAudio } from './services.js';
import { canvas } from './surface.js';
import { testCanvasRotation } from './view-options.js';

// dy is installed by the platform SDK. Only the separate preview page supplies
// a web host. No redirect or in-game entry button inside the recommendation.
const ready = dy.deferFeedReady();
const g = canvas.getContext('2d');
const feed = createScene();
const app = {
  canvas,
  g,
  host: dy,
  preview: !!dy.assetRoot,
  audio: makeAudio(),
  archive: createArchive(dy),
  defense: new Defense(),
  scene: '',
  safe: null,
  width: 0,
  height: 0,
  scale: 1,
  active: true,
  canvasTrial: testCanvasRotation || (!!dy.assetRoot && !!dy.canvasTrial),
  battleOpen: false,
  wantsTurn: false,
  turned: false,
  canTurn: false,
  setBattleView(on, direct) {
    if (!this.canvasTrial) {
      if (this.preview) this.host.setBattleView?.(on, direct);
      return;
    }
    if (this.battleOpen === on) return;
    this.battleOpen = this.wantsTurn = on;
    layout();
  },
  flipBattle() {
    if (!this.canTurn) return;
    this.wantsTurn = !this.wantsTurn;
    layout();
  },
  applyView(ctx) {
    // Only the game scene rotates. Preserve the host, display canvas
    // dimensions and physical coordinate system on every transition.
    const z = this.scale;
    if (this.turned) ctx.setTransform(0, z, -z, 0, canvas.width, 0);
    else ctx.setTransform(z, 0, 0, z, 0, 0);
  },
  restart() {
    this.defense = new Defense();
  },
};
let current = null,
  detail = null,
  importing = null,
  seq = 0,
  readySent = false,
  failure = '',
  last = 0,
  raf = null,
  lastPaint = 0;
const fit = (x, a, b) => Math.min(b, Math.max(a, x));
function layout(snapshot) {
  if (snapshot !== undefined) app.safe = snapshot;
  const viewportW = app.preview ? canvas.clientWidth : window.innerWidth,
    viewportH = app.preview ? canvas.clientHeight : window.innerHeight;
  // In the portrait SDK, 44 logical units cover at least 88 design units
  // at a reference width of 720. Keep the safe area in viewport coordinates
  // until after all host obstructions are removed.
  const stationLayout = !app.preview || (app.canvasTrial && viewportW < viewportH);
  const unit = stationLayout ? Math.max(1, viewportW / 360) : 1;
  const w = viewportW / unit,
    h = viewportH / unit;
  const scale = (app.scale = Math.max(
    1,
    Math.min(2, (window.devicePixelRatio || 1) * unit, Math.sqrt(1850000 / w / h)),
  ));
  if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
  if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale);
  const detailMode = app.scene === 'detail',
    margin = stationLayout ? 6 : 0;
  const s = app.safe?.safeArea;
  const valid =
    s &&
    Array.isArray(app.safe.avoidAreas) &&
    (s.right ?? s.left + s.width) > s.left &&
    (s.bottom ?? s.top + s.height) > s.top;
  const box = valid
    ? { l: s.left, t: s.top, r: s.right ?? s.left + s.width, b: s.bottom ?? s.top + s.height }
    : { l: (viewportW * 56) / 720, t: (viewportH * 196) / 1560, r: viewportW * 0.8, b: viewportH * 0.75 };
  if (stationLayout && detailMode) box.r = Math.min(box.r, viewportW - 44);
  // Remove each actual obstruction along the edge that retains the most playable area.
  for (const raw of app.safe?.avoidAreas || []) {
    const v = raw.rect || raw;
    const x = v.left ?? v.x,
      y = v.top ?? v.y,
      r = v.right ?? x + v.width,
      b = v.bottom ?? y + v.height;
    if (!(x < box.r && r > box.l && y < box.b && b > box.t)) continue;
    const w0 = box.r - box.l,
      h0 = box.b - box.t;
    const side = [
      ['r', x, (x - box.l) * h0],
      ['l', r, (box.r - r) * h0],
      ['t', b, (box.b - b) * w0],
      ['b', y, (y - box.t) * w0],
    ].sort((u, v) => v[2] - u[2])[0];
    box[side[0]] = side[1];
  }
  for (const edge of Object.keys(box)) box[edge] /= unit;
  // Rotate the usable rectangle after clipping host gestures in portrait.
  // On an exceptionally narrow device or on a missing safe snapshot, keep
  // the upright layout rather than shrink targets into the host controls.
  app.canTurn = !!(
    app.canvasTrial &&
    detailMode &&
    app.battleOpen &&
    valid &&
    h > w &&
    box.b - box.t >= 460 &&
    box.r - box.l >= 248 + 2 * margin
  );
  app.turned = app.canTurn && app.wantsTurn;
  app.width = app.turned ? h : w;
  app.height = app.turned ? w : h;
  if (app.turned) {
    const { l, r, t, b } = box;
    Object.assign(box, { l: t, r: b, t: w - r, b: w - l });
  }
  app.wide = detailMode && app.width > app.height && box.r - box.l >= 460 && box.b - box.t >= 248;
  const fieldW = app.wide
    ? box.r - box.l - margin * 2
    : Math.min(box.r - box.l - margin * 2, Math.max(390, h * 0.73), 560);
  app.box = {
    x: Math.round((box.l + box.r - fieldW) / 2),
    y: Math.round(box.t + margin),
    w: Math.floor(fieldW),
    h: Math.floor(box.b - box.t - 2 * margin),
  };
  current?.onLayout?.();
}
function frame(ts) {
  raf = null;
  if (!app.active) return;
  const n = Number.isFinite(ts) ? ts : Date.now();
  if (n - lastPaint < 21 && lastPaint > 0) {
    schedule();
    return;
  }
  lastPaint = n;
  const dt = last ? fit((n - last) / 1000, 0, 0.1) : 0;
  last = n;
  app.applyView(g);
  if (current) {
    current.update(dt);
    current.render(g);
    if (!readySent && current.playable()) {
      readySent = true;
      ready();
      if (current === feed) preload().catch(() => {});
    }
  } else {
    g.fillStyle = '#0c1d25';
    g.fillRect(0, 0, app.width, app.height);
    const { x, y, w, h } = app.box;
    g.textAlign = 'center';
    g.fillStyle = '#ffce65';
    g.font = 'bold 24px sans-serif';
    g.fillText('钢铁潮汐', x + w / 2, y + h * 0.45);
    g.fillStyle = '#d6ecec';
    g.font = '15px sans-serif';
    g.fillText(failure ? '加载失败 · 点按重试' : '正在展开战场…', x + w / 2, y + h * 0.52);
  }
  schedule();
}
function schedule() {
  if (app.active && raf === null) raf = requestAnimationFrame(frame);
}
function preload() {
  if (!importing)
    importing = import('./scenes/detail.js').catch((e) => {
      importing = null;
      throw e;
    });
  return importing;
}
async function switchScene(name, force = false) {
  if (!force && app.scene === name) return;
  const turn = ++seq;
  current?.unmount();
  current = null;
  app.scene = name;
  last = 0;
  failure = '';
  layout(dy.getSafeArea?.());
  dy.refreshSafeArea?.();
  schedule();
  try {
    let next;
    if (name === 'feed') next = feed;
    else {
      const module = await preload();
      if (turn !== seq) return;
      next = detail || (detail = module.createScene());
    }
    await next.prepareScene(app);
    if (turn !== seq) return;
    next.mount(app);
    current = next;
    next.onLayout();
    last = 0;
  } catch (err) {
    if (turn === seq) {
      failure = String(err);
      console.error('场景加载失败', err);
    }
  }
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, (e) => {
    if (!app.active) return;
    const r = canvas.getBoundingClientRect?.() || {
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };
    const uv =
      Number.isFinite(e.canvasX) && Number.isFinite(e.canvasY)
        ? { x: e.canvasX / canvas.width, y: e.canvasY / canvas.height }
        : (app.preview && app.host.viewPoint?.(e, r)) || {
            x: (e.clientX - r.left) / (r.width || window.innerWidth),
            y: (e.clientY - r.top) / (r.height || window.innerHeight),
          };
    const p = app.turned
      ? { x: uv.y * app.width, y: (1 - uv.x) * app.height }
      : { x: uv.x * app.width, y: uv.y * app.height };
    const rect = app.box;
    const inside = p.x >= rect.x && p.x < rect.x + rect.w && p.y >= rect.y && p.y < rect.y + rect.h;
    if (type === 'pointerdown' && !inside) return;
    if (type === 'pointerdown') {
      app.audio.unlock();
      if (app.scene === 'detail')
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch (_) {}
    }
    if (type === 'pointerup' && failure && inside) {
      switchScene(app.scene, true);
      return;
    }
    current?.onPointer(type, p, e, inside);
  });
}
const changed = (s) => layout(s);
if (dy.watchSafeArea) dy.watchSafeArea(changed);
else dy.onSafeAreaChange?.(changed);
window.addEventListener('resize', () => {
  layout(dy.getSafeArea?.());
  dy.refreshSafeArea?.();
});
dy.onLifecycleChange((state) => {
  app.active = state.type !== 'hide' && state.visible !== false;
  if (!app.active) {
    current?.suspend?.();
    app.audio.stop();
    app.archive.flush();
    last = 0;
    return;
  }
  if (state.type === 'show') {
    last = 0;
    lastPaint = 0;
    app.archive.retry();
    current?.resume?.();
    layout(dy.getSafeArea?.());
  }
  if (state.type === 'init' || state.type === 'scene' || state.type === 'show' || state.scene)
    switchScene(state.scene === 'detail' ? 'detail' : 'feed');
  schedule();
});
