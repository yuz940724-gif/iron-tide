// Scene ownership and input are deliberately separate from the recommendation.
// The campaign keeps its own archive slot, while the short defense lives in memory.
let active = false,
  loadSequence = 0,
  lastDefense = null,
  savedRevision = 0,
  ready = false,
  sessionDrill = false;
const sceneConfig = { country: 0, diff: 0, map: 0, size: 4 };
async function preloadArt(id) {
  await Promise.all([
    loadArt(id),
    bitmap('interface.png').then((v) => (skin = v)),
    bitmap('squad.png').then((v) => (squadArt = v)),
    ...[3, 4, 5].map((i) => bitmap('art/land/thumb' + i + '.webp').then((v) => (thumbs[i] = v))),
  ]);
}
function attachDefense() {
  app.setBattleView(false);
  focusBattle = false;
  defense = app.defense;
  restoreBattle(defense.match.opt, null);
  sessionDrill = true;
  run.notify = eventFX;
  frontCamera();
  choose(defense.friends);
  resetTracking();
  if (defense.friends.length) rememberSquad(1);
  commandPause = defense.state === 'waiting' || defense.done || defense.frozen;
  missionSeen = false;
  completed = false;
  sheet = '';
  toastUntil = 0;
}
let retryStart = null;
async function startEncounter(saved = null, prepared = null) {
  if (loading) return;
  const opts = saved?.match.opt || prepared || newBattle();
  // An encounter begun before a failed first read must never overwrite a
  // previously invisible save if a later foreground retry succeeds.
  const canSave = !!saved || ['ok', 'retry'].includes(app.archive.status);
  const id = ++loadSequence;
  cancelTouches();
  loading = true;
  loadingError = '';
  paused = true;
  dirty = true;
  retryStart = () => startEncounter(saved, opts);
  try {
    await preloadArt(assetIndex(opts.map, saved));
    if (id !== loadSequence) return;
    sessionDrill = false;
    focusBattle = true;
    writableBattle = canSave;
    restoreBattle(opts, saved);
    if (!saved) pointAtHome();
    // Restoring the previous selection is not a tap on a production building.
    // Prime the shared selection cache so only a fresh tap opens its drawer.
    syncMobile(picked());
    closeProduction();
    resetTracking(saved);
    toastUntil = 0;
    missionSeen = false;
    sheet = '';
    storage.put('settings', { ...opt });
    storeGame();
    if (!active) paused = true;
  } catch (e) {
    loadingError = String(e);
    sheet = 'error';
    console.error(e);
  } finally {
    if (id === loadSequence) {
      loading = false;
      hud();
      sounds();
    }
  }
}
function selectMission(reset) {
  app.setBattleView(false);
  if (!sessionDrill && run.result === -1) storeGame();
  if (reset) app.restart();
  retryStart = () => selectMission(false);
  const id = ++loadSequence;
  paused = true;
  loading = true;
  cancelTouches();
  preloadArt(3)
    .then(() => {
      if (id === loadSequence) {
        attachDefense();
        if (!active) paused = true;
      }
    })
    .catch((e) => {
      loadingError = String(e);
      sheet = 'error';
      console.error(e);
    })
    .finally(() => {
      if (id === loadSequence) {
        loading = false;
        hud();
        sounds();
      }
    });
}
function planRemainingSites() {
  // Suggest and reserve in queue order so later projects respect earlier
  // footprints. Already-reserved positions are never silently replaced.
  const waiting = projects(run.p[0]).filter((job) => !job.site);
  let placed = 0;
  for (const job of waiting) {
    const site = run.suggest(0, job.k, null, job, true);
    if (site && run.reserveSite(0, job, site)) placed++;
  }
  const left = waiting.length - placed;
  announce(
    placed + ' 项已选址' + (left ? ' · 剩余 ' + left + ' 项请手动选址' : ' · 完工自动放置'),
    placed ? 'ready' : 'error',
    2.5,
  );
}
function go(id, long = false) {
  hud();
  if (!id || id === 'surface') return;
  if (id === 'retry') {
    retryStart?.();
    return;
  }
  if (!id.startsWith('buy/') || long) lastBuild = null;
  if (id === 'flipBattle') return app.flipBattle();
  if (id === 'focusView') return toggleFocus();
  if (id === 'grid') return panel('grid');
  if (id === 'fastPower') return fastPower();
  if (id === 'inspect') return inspectUnit();
  if (id === 'more') {
    panel('commands');
    return;
  }
  if (sheet === 'commands' && id !== 'back') panel('');
  if (id === 'back') {
    if (sheet === 'setup' && sessionDrill) app.setBattleView(false);
    if (sheet === 'map' && mode === 'march') clearMode();
    panel(run.result >= 0 ? 'finish' : sessionDrill && defense.done && !completed ? 'outcome' : '');
    return;
  }
  if (id === 'menu') {
    if (!sessionDrill) storeGame();
    panel('menu');
    return;
  }
  if (id === 'fullBattle' || id === 'setup' || id === 'directSetup') {
    app.setBattleView(true, id === 'directSetup');
    Object.assign(sceneConfig, opt);
    panel('setup');
    return;
  }
  if (id === 'map' || id === 'teams' || id === 'tech' || id === 'study') {
    panel(id);
    return;
  }
  if (id === 'nextMap' || id === 'prevMap') {
    sceneConfig.map = (sceneConfig.map + (id === 'nextMap' ? 1 : 2)) % 3;
    return;
  }
  if (id.startsWith('set/')) {
    const [, key, value] = id.split('/');
    sceneConfig[key] = Number(value);
    return;
  }
  if (id === 'start') {
    if (app.archive.status === 'loading') {
      previousChoice = 'loading';
      return;
    }
    if (storage.get('battle', null) && previousChoice !== 'replace') {
      previousChoice = 'replace';
      return;
    }
    previousChoice = '';
    Object.assign(opt, sceneConfig);
    return startEncounter();
  }
  if (id === 'resume') {
    const saved = storage.get('battle', null);
    if (saved) {
      app.setBattleView(true);
      return startEncounter(JSON.parse(JSON.stringify(saved)));
    }
    return;
  }
  if (id === 'restartDefense') return selectMission(true);
  if (id === 'returnDefense') return selectMission(false);
  if (id === 'continueDefense') {
    completed = true;
    commandPause = false;
    panel('');
    pointAtHome();
    return;
  }
  if (id === 'music' || id === 'effects') {
    volume[id] = volume[id] ? 0 : id === 'music' ? 24 : 32;
    storage.put(id + 'Volume', volume[id]);
    sounds();
    sfx.play('select');
    return;
  }
  if (id === 'eco') {
    touchSettings.economy = !touchSettings.economy;
    resize();
    storage.put('touch', touchSettings);
    return;
  }
  if (id === 'speed') {
    pace = ([0, 1, 2, 4].indexOf(pace) + 1) % 4;
    pace = [0, 1, 2, 4][pace];
    return;
  }
  if (id === 'tactical') {
    if (sessionDrill && defense.state === 'waiting') defense.state = 'live';
    toggleTactical();
    if (sessionDrill) defense.frozen = commandPause;
    return;
  }
  if (id === 'home') {
    pointAtHome();
    return;
  }
  if (id === 'front') return returnToAction();
  if (id === 'camera') {
    if (tracking.locked) releaseCamera();
    else returnToAction();
    return;
  }
  if (id.startsWith('push/')) {
    const side = Number(id.slice(5)),
      target = base(side);
    if (sheet !== 'map' || mode !== 'march' || !target || !enemyTarget(target) || !run.visible(target))
      return;
    panel('');
    usePoint({ x: target.x, y: target.y }, null, true);
    returnToAction();
    return;
  }
  if (id === 'advance') {
    battleOrder('march');
    if (mode === 'march') panel('map');
    return;
  }
  if (id === 'army') {
    battleOrder('all');
    syncTracking();
    if (tracking.watching.length) returnToAction();
    return;
  }
  if (id === 'ping') releaseCamera();
  if (id === 'autoSites') return planRemainingSites();
  if (id === 'queue') {
    if (projects(run.p[0]).length) beginSites();
    else openBuilding(base());
    return;
  }
  if (id === 'close') return closeProduction();
  if (id === 'build') {
    buildingId = 0;
    drawer = true;
    drawerType = '';
    tab = 0;
    cardPage = 0;
    return;
  }
  if (id === 'facility') {
    const a = picked()[0];
    if (a) openBuilding(a);
    return;
  }
  if (id === 'cycle') {
    buildingId = 0;
    tab = (tab + 1) % 5;
    drawerType = '';
    cardPage = 0;
    return;
  }
  if (id === 'rotateSite' && plan) {
    plan.turned = !plan.turned;
    return;
  }

  if (id === 'cards') return pageCards(1);
  if (id === 'batch') {
    repeatOrder = repeatOrder === 1 ? 5 : repeatOrder === 5 ? 10 : 1;
    return;
  }
  if (id === 'hangar' || id === 'trainAir') {
    drawer = true;
    drawerType = id === 'hangar' ? 'slots' : 'train';
    cardPage = 0;
    return;
  }
  if (id === 'favor') {
    adding = !adding;
    return;
  }
  if (id === 'focus') {
    if (picked().length) locateSquad();
    return;
  }
  if (id === 'recall') {
    if (long) rememberSquad(1);
    else recallSquad(1, true);
    return;
  }
  if (id.startsWith('team/')) {
    const n = Number(id.slice(5));
    if (long) rememberSquad(n);
    else {
      panel('');
      recallSquad(n, true);
    }
    return;
  }
  if (id.startsWith('section/')) {
    panel('');
    selectSection(Number(id.slice(8)));
    return;
  }
  if (id.startsWith('fill/')) {
    reinforce(Number(id.slice(5)));
    panel('');
    return;
  }
  if (id.startsWith('study/')) {
    panel('');
    run.study(0, Number(id.slice(6)));
    return;
  }
  if (id.startsWith('air/')) {
    const aircraft = run.alive(Number(id.slice(4)));
    if (aircraft) selectTroops([aircraft], false, true);
    return;
  }
  if (id.startsWith('buy/')) {
    const k = id.slice(4);
    if (long) {
      giveOrder(k, true);
      return;
    }
    if (D[k].b) return tapBuilding(k);
    giveOrder(k);
    return;
  }
  if (id === 'strikeConfirm' && waitingStrike) {
    const { loc, target } = waitingStrike;
    waitingStrike = null;
    usePoint(loc, target && run.visible(target) && target.hp > 0 ? target : null);
    if (picked().some((a) => a.flight === 'strike')) returnToAction();
    return;
  }
  if (id === 'overviewClose') return panel('');
  if (id === 'deploy') return battleOrder('deploy');
  if (id === 'danger') {
    releaseCamera();
    goDanger();
    return;
  }
  if (id === 'tree') return panel('tech');
  if (id === 'hold' || id === 'attack' || id === 'line' || id === 'march' || id === 'move') drawer = false;
  battleOrder(id);
}
function paint() {
  targets = [];
  trayBox = footerBox = null;
  app.applyView(ui);
  ui.fillStyle = '#07171e';
  ui.fillRect(0, 0, sw, sh);
  if (loading) {
    words('正在展开战场…', sw / 2, sh / 2, 18, ink, 'center');
    return;
  }
  if (sheet) {
    strategyScreen();
    return;
  }
  syncTracking();
  const list = picked();
  syncMobile(list);
  drawWithSite();
  ui.drawImage(stage, 0, 0, sw, sh);
  const d = app.box;
  const deck = app.wide ? sideDeck(d) : d;
  if (inFocus()) focusOverlay(d, list);
  else {
    // Keep the space gained from the slim drawer on the battlefield.
    const statusW = Math.min(323, d.w - Math.max(181, deck.w) - 12);
    tacticalStatus(app.wide ? { ...d, w: statusW } : d);
    if (drawer) production(deck);
    else commands(mode ? d : deck, list);
  }
  if (aimDrag) glyph('aim', aimDrag.x - 15, aimDrag.y - 15, 30, 2);
  drawCommandRing(ui);
  interfaceBounds = targets.slice();
}
function update(dt) {
  if (!run || loading || paused || !active) return;
  const s = sessionDrill ? defense : null;
  if (s && !completed && s.state === 'waiting') commandPause = true;
  if (!commandPause) {
    modelFrame(dt);
    advanceBattle(dt);
    if (s && !completed) s.monitor();
  }
  if (run.result !== -1) return;
  moveCamera(dt);
  if (s?.done && !completed && !missionSeen) {
    missionSeen = true;
    panel('outcome');
    sfx.play(s.state === 'won' ? 'win' : 'lose');
    return;
  }
  fx = fx.filter((e) => run.time - e.at < e.life);
  if (run.time >= saveAt) {
    storeGame();
    saveAt = run.time + 18;
  }
  if (buildingId && !run.alive(buildingId)) buildingId = 0;
  dirty = true;
}
function sleep() {
  cancelTouches();
  app.audio.stop();
  if (run && !sessionDrill && !loading && run.result === -1) storeGame();
}
export function createScene() {
  let prepared = false,
    firstEntry = true;
  return {
    async prepareScene(context) {
      app = context;
      if (!prepared) {
        await preloadArt(3);
        prepared = true;
        app.archive.initial.then(() => {
          Object.assign(opt, storage.get('settings', {}));
          Object.assign(touchSettings, storage.get('touch', {}));
          volume.music = storage.get('musicVolume', 0);
          volume.effects = storage.get('effectsVolume', 30);
          hud();
        });
      }
      if (
        run &&
        !sessionDrill &&
        (lastDefense !== app.defense || savedRevision !== app.defense.revision) &&
        app.defense.revision > 0
      ) {
        if (run.result === -1) storeGame();
        await preloadArt(3);
        sessionDrill = true;
        defense = null;
      }
    },
    mount() {
      active = true;
      hidden = false;
      suspended = false;
      if (!run || (sessionDrill && defense !== app.defense)) attachDefense();
      else if (sessionDrill) {
        if (!completed) app.setBattleView(false);
        run.notify = eventFX;
        if (!completed) {
          if (defense.state === 'live') commandPause = defense.frozen;
          if (savedRevision !== defense.revision) {
            choose(defense.friends);
            frontCamera();
            resetTracking();
          }
          sheet = '';
          missionSeen = false;
        }
      }
      if (firstEntry && app.preview && app.host.skirmish) go('directSetup');
      firstEntry = false;
      paused = !!sheet;
      lastFog = lastMini = -100;
      if (!sheet && sessionDrill && defense.state === 'waiting')
        announce('点上方继续开战，或先布阵', null, 5);
      sounds();
      ready = true;
      hud();
    },
    unmount() {
      if (sessionDrill && defense) defense.frozen = commandPause;
      sleep();
      lastDefense = app.defense;
      savedRevision = app.defense.revision;
      active = false;
      hidden = true;
      ready = false;
    },
    suspend() {
      suspended = true;
      sleep();
    },
    resume() {
      suspended = false;
      sounds();
      hud();
    },
    onLayout() {
      cancelTouches();
      resize();
      if (run && tracking && !sheet) {
        if (tracking.locked && !mode) moveCamera(0, true);
        else if (!mode && drawer && picked()[0]?.k === 'hq') {
          cam.z = homeZoom();
          panTo(picked()[0]);
        } else if (mode === 'place' && plan) panTo(plan);
      }
    },
    onPointer(type, p, e, insideBox) {
      if (!active || suspended || loading) return;
      if (type === 'pointercancel' || !insideBox) {
        cancelTouches();
        return;
      }
      trackGesture(e.pointerId, type.slice(7), p);
    },
    update,
    render: paint,
    playable() {
      return ready && !loading && targets.length > 0;
    },
  };
}
