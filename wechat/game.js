'use strict';
let dirty = true,
  hidden = false,
  loadingNames = [],
  loadingOptions,
  loadingSave;
function hud() {
  dirty = true;
}
function announce(text, tone, seconds = 2) {
  if (tone) sfx.play(tone);
  alertText = text;
  toastUntil = nowMs() + seconds * 1000;
  hud();
}
function cancelTouches() {
  if (aimDrag) { clearMode(); aimDrag = null; }
  presses.clear();
  resetFieldInput();
}
function panel(name) {
  cancelTouches();
  menuPick='';
  sheet = name;
  // A full-screen sheet hides the battlefield. Don't run an unseen battle.
  paused = !!run && !!name;
  toastUntil = 0;
  lastTime = nowMs();
  sounds();
  hud();
}
function studyMenu() {
  panel('study');
}
function finish() {
  if (!run.opt.drill) storage.put('battle', null);
  resumeSave = null;
  panel('finish');
  bitmap('victory.jpg').then(img=>{endArt=img;hud()}).catch(err=>console.warn(err));
  sfx.play(run.result === 0 ? 'win' : 'lose');
}
// Optional command practice uses a fresh match. Ordinary matches still start
// with just the MCV. The drill never takes ownership of the user's save slot.
function commandDrill() {
  return start(null, { country: 0, map: 0, enemy: 1, enemies: [1], diff: 0, size: 2, drill: true });
}
function prepareDrill() {
  const hq = base(), x = hq.x + 740, y = hq.y - 330;
  run.deploy(hq);
  for (const k of ['power', 'refinery']) {
    const p = run.suggest(0, k);
    if (!p) break;
    const facility = run.add(k, 0, p.x, p.y);
    run.refresh();
    if (k === 'refinery') run.spawn(0, 'miner', facility);
  }
  const troop = (k, dx, dy) => run.add(k, 0, x + dx, y + dy);
  const squad = [troop('tank', -58, 25), troop('heavy', 20, 38), troop('rifle', -123, 60),
    troop('rifle', 91, 43), troop('flakcar', 58, 117), troop('repairvan', -97, 116), troop('volley', -18, 161)];
  squad[0].hp -= 210;
  const scouts = ['tank', 'rifle', 'rocket'].map((k,i) => run.add(k, 1, x - 75 + i * 80, y - 1160));
  run.refresh();
  run.command(scouts, {x, y}, 'march');
  cam = { x, y, z: Math.min(1.12, vw / 680, vh / 344) };
  bounded();
  choose(squad);
  rememberSquad(1);
  commandPause = true;
  lastFog = lastMini = -100;
}
async function start(saved = null, opts = saved?.match.opt || newBattle()) {
  if (loading) return;
  loading = true;
  loadingOptions = opts;
  loadingSave = saved;
  run = null;
  panel('');
  loadingNames = ['scenery', 'buildings', 'fleet', 'map' + assetIndex(opts.map, saved)];
  try {
    await Promise.all(
      loadingNames.map(async (name) => {
        await loadPackage(name);
        loadProgress[name] = 100;
      })
    );
    await loadArt(assetIndex(opts.map, saved));
    restoreBattle(opts, saved);
    if (opts.drill) prepareDrill();
    loadingSave = resumeSave = null;
    panel(hidden ? 'pause' : '');
    storeGame();
  } catch (e) {
    console.error(e);
    run = null;
    loadFailure = e.message || String(e);
    panel('error');
  } finally {
    loading = false;
    hud();
  }
}
function lobby() {
  if (run && run.result === -1 && !storeGame(true)) return;
  run = null;
  resetMobile();
  loadingSave = null;
  releaseTemporaryArt();
  resumeSave = storage.get('battle', null);
  panel('');
}
function pageCards(delta) {
  cardPage = (cardPage + cardPages + delta) % cardPages;
  hud();
}
function pageCommands(delta) {
  operationPage = (operationPage + operationPages + delta) % operationPages;
  hud();
}
function go(id, long = false) {
  hud();
  if (mobileAction(id,long)) return;
  const suffix = Number(id.slice(-1));
  if (['country', 'diff', 'size'].includes(id.slice(0, -1)) || id === 'nextMap' || id === 'prevMap') {
    if (id.endsWith('Map')) opt.map = (opt.map + (id === 'nextMap' ? 1 : 2)) % maps.length;
    else opt[id.slice(0, -1)] = suffix;
    storage.put('settings', opt);
    return;
  }
  if (id === 'routeToggle') {
    showGuide = !showGuide;
    return;
  }
  if (panels[id]) {
    previous = sheet;
    if (id === 'pause') storeGame();
    return panel(id);
  }
  if (id === 'back') {
    if (run && ['help', 'tree', 'sound', 'replace'].includes(sheet) && previous === 'pause') {
      previous = '';
      return panel('pause');
    }
    return panel('');
  }
  if (id === 'drill' && (!run || run.opt.drill)) return commandDrill();
  if (id === 'start') return resumeSave ? panel('replace') : start();
  if (id === 'resume') return start(resumeSave);
  if (id === 'restart') return panel('replace');
  if (id === 'confirmNew' || id === 'again') return start(null, run?.opt || newBattle());
  if (id === 'retry') return start(loadingSave, loadingOptions);
  if (id === 'leave') return lobby();
  if (id === 'save') return storeGame(true);
  if (id === 'mute' || id.startsWith('effects') || id.startsWith('music')) {
    for (const key of ['effects', 'music'])
      if (id === 'mute' || id.startsWith(key)) {
        volume[key] = id === 'mute' ? 0 : Number(id.slice(key.length));
        storage.put(key + 'Volume', volume[key]);
      }
    sounds();
    sfx.play('select');
    if (id.startsWith('music') && volume.music) music.play();
    return;
  }
  if (!run) return;
  if (id.startsWith('pace')) {
    pace = suffix;
    return panel('');
  }
  if (id.startsWith('team')) {
    if (long) rememberSquad(suffix);
    else {
      panel('');
      recallSquad(suffix);
    }
    return;
  }
  if (id.startsWith('section')) {
    panel('');
    return selectSection(suffix);
  }
  if (id.startsWith('batch')) {
    repeatOrder = Number(id.slice(5));
    if (drawer && !sheet) return;
    panel('');
    return announce('下次训练 ×' + repeatOrder + ' · 点兵种卡下单');
  }
  if (id.startsWith('study')) {
    panel('');
    return run.study(0, suffix);
  }
  if (/^air\d+$/.test(id)) {
    const unit = run.alive(Number(id.slice(3)));
    panel('');
    if (unit) selectTroops([unit], false, true);
    return;
  }
  if (id === 'page') return pageCommands(1);
  if (id === 'cardNext' || id === 'cardPrev') return pageCards(id === 'cardNext' ? 1 : -1);
  if (id === 'focus') {
    const list = picked();
    if (list.length > 1) locateSquad();
    else if (list[0]) panTo(list[0]);
    return;
  }
  if (id.startsWith('unit/')) return selectTroops(run.own(0, id.slice(5)), adding, true);
  if (id.startsWith('buy/')) {
    const k = id.slice(4),
      q = run.p[0].queues[D[k].tab];
    if (
      long &&
      !q.some((j) => j.k === k && (!D[k].air || !selectedAirfield() || j.sourceId === selectedAirfield()))
    ) {
      fieldInfo = k;
      return panel('info');
    }
    return giveOrder(k, long);
  }
  if (sheet === 'deck') panel('');
  battleOrder(id);
}

function inside(r, p) {
  return r && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
}
function targetAt(p) {
  for (let i = targets.length - 1; i >= 0; i--) if (inside(targets[i], p)) return targets[i];
}
function radarTouch(r, p, end) {
  const pt = { x: clamp((p.x - r.x) / r.w, 0, 1) * W, y: clamp((p.y - r.y) / r.h, 0, 1) * H };
  if (['march', 'move', 'scan', 'nuke', 'rally', 'patrol', 'bomb'].includes(mode)) {
    if (!end) return;
    if (sheet) panel('');
    // A remote strike still needs a visible impact preview before confirmation.
    if (mode === 'bomb') panTo(pt);
    if (!mobilePoint(pt, null, false)) usePoint(pt, null, true);
  } else {
    panTo(pt);
    lastMini = -100;
    if (end && sheet) panel('');
  }
}
function touch(t, phase) {
  if (hidden || loading) return;
  const key = t.identifier ?? 0,
    p = { x: t.clientX ?? t.pageX, y: t.clientY ?? t.pageY };
  const local = p;
  const e = { pointerId: key, pointerType: 'touch', button: 0, type: 'pointer' + phase };
  let press = presses.get(key);
  if (phase === 'down') {
    sfx.unlock();
    if (dirty) paint();
    let r = commandRing ? null : targetAt(p);
    const field = run && !sheet && local.x >= 0 && local.x < vw && local.y >= 0 && local.y < vh;
    // Once a map gesture has started, its second finger always belongs to it.
    if (points.size && field) r = null;
    if (!r && !field) return;
    if (!r && (quickOrders || peekQueue)) {
      quickOrders=peekQueue=false;hud();return;
    }
    if (presses.size && !points.size) return;
    if (points.size && r) return;
    press = { p, at: nowMs(), r, sheet, field: !r };
    presses.set(key, press);
    if (!r) {
      fieldDown(e, local);
      return;
    }
  }
  if (!press || press.sheet !== sheet) return;
  hud();
  const end = phase === 'up';
  if (end) presses.delete(key);
  if (press.field) {
    if (end) fieldUp(e, local);
    else fieldMove(e, local);
    return;
  }
  const r = press.r,
    id = r.id;
  if (id === 'radar' || id === 'overview') {
    if(id==='radar' && end && nowMs()-press.at>450 && dist(press.p,p)<12) return panel('map');
    return radarTouch(r,p,end);
  }
  if (touchControl(press,p,end)) return;
  if (!end) return;
  const dx = press.p.x - p.x,
    dy = press.p.y - p.y;
  if (run && !sheet && inside(trayBox, press.p) && Math.max(Math.abs(dx), Math.abs(dy)) > 28)
    return pageCards(Math.sign(Math.abs(dx) > Math.abs(dy) ? dx : dy));
  if (run && !sheet && inside(footerBox, press.p) && Math.abs(dx) > 30) return pageCommands(Math.sign(dx));
  if (dist(p, press.p) > 16 || targetAt(p)?.id !== id) return;
  go(id, nowMs() - press.at >= 420);
}
function onTouch(phase) {
  return (evt) => {
    for (const t of evt.changedTouches) touch(t, phase);
  };
}
function suspendGame() {
  hidden = true;
  cancelTouches();
  if (run && run.result === -1) {
    panel('pause');
    storeGame();
  }
  silence();
}
function resumeGame() {
  hidden = false;
  lastTime = nowMs();
  resize();
  hud();
}
function frame() {
  const now = nowMs(),
    dt = clamp((now - lastTime) / 1000, 0, 0.14);
  lastTime = now;
  if (!hidden) {
    if (run && !paused && !loading) {
      modelFrame(dt);
      advanceBattle(dt);
      if (now - controlsTime > 155) {
        controlsTime = now;
        fx = fx.filter((e) => run.time - e.at < e.life);
        if (run.time >= saveAt) {
          storeGame();
          saveAt = run.time + 18;
        }
      }
      if (buildingId && !run.alive(buildingId)) buildingId = 0;
      dirty = true;
    }
    if (dirty || loading || toastUntil) {
      paint();
      dirty = false;
      if (now >= toastUntil) toastUntil = 0;
    }
  }
  requestAnimationFrame(frame);
}
wx.onTouchStart(onTouch('down'));
wx.onTouchMove(onTouch('move'));
wx.onTouchEnd(onTouch('up'));
wx.onTouchCancel(cancelTouches);
wx.onWindowResize(() => {
  cancelTouches();
  resize();
  hud();
});
wx.onHide(suspendGame);
wx.onShow(resumeGame);
wx.onMemoryWarning?.(releaseTemporaryArt);
wx.onAudioInterruptionBegin?.(silence);
wx.onAudioInterruptionEnd?.(() => {
  if (!hidden) sounds();
});
wx.setPreferredFramesPerSecond?.(touchSettings.economy?25:40);
for (const [url,accept] of [['interface.png',img=>skin=img],['squad.png',img=>squadArt=img]]) {
  bitmap(url).then(img=>{accept(img);hud()}).catch(err=>console.warn(err));
}
resize();
resumeSave = storage.get('battle', null);
sounds();
bitmap('cover.webp')
  .then((img) => {
    cover = img;
    hud();
  })
  .catch((e) => console.warn(e));
maps.forEach((_, i) =>
  bitmap('art/land/thumb' + (i + 3) + '.webp')
    .then((img) => {
      thumbs[i + 3] = img;
      hud();
    })
    .catch((e) => console.warn(e))
);
requestAnimationFrame(frame);
if (wx.getLaunchOptionsSync?.().query?.drill === '1') commandDrill();
