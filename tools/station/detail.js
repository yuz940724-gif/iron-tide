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
  defense = app.defense;
  restoreBattle(defense.match.opt, null);
  sessionDrill = true;
  run.notify = eventFX;
  frontCamera();
  choose(defense.friends);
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
    writableBattle = canSave;
    restoreBattle(opts, saved);
    if (!saved) pointAtHome();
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
function go(id, long = false) {
  hud();
  if (!id || id === 'surface') return;
  if (id === 'retry') {
    retryStart?.();
    return;
  }
  if (id === 'back') {
    panel(run.result >= 0 ? 'finish' : sessionDrill && defense.done && !completed ? 'outcome' : '');
    return;
  }
  if (id === 'menu') {
    if (!sessionDrill) storeGame();
    panel('menu');
    return;
  }
  if (id === 'setup') {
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
    if (saved) return startEncounter(JSON.parse(JSON.stringify(saved)));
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
  if (id === 'front') {
    if (sessionDrill && !completed) {
      choose(defense.friends);
      frontCamera();
    } else if (squadUnits(activeSlot).length) recallSquad(activeSlot, true);
    else {
      battleOrder('all');
      if (picked().length) locateSquad();
    }
    return;
  }
  if (id === 'queue') {
    if (projects(run.p[0]).length) beginSites();
    else openBuilding(base());
    return;
  }
  if (id === 'close') {
    drawer = false;
    chosenUnit = '';
    repeatOrder = 1;
    operationPage = cardPage = 0;
    return;
  }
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
  if (id === 'more') return pageCommands(1);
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
    const q = run.p[0].queues[D[k].tab],
      n = q.length;
    giveOrder(k);
    if (q.length > n && D[k].b && q.length === 1 && !q[0].site)
      announce('已排产 · 点预选位置放下地基', null, 1.7);
    return;
  }
  if (id === 'strikeConfirm' && waitingStrike) {
    const { loc, target } = waitingStrike;
    waitingStrike = null;
    return usePoint(loc, target && run.visible(target) && target.hp > 0 ? target : null);
  }
  if (id === 'overviewClose') return panel('');
  if (id === 'deploy') {
    battleOrder('deploy');
    cam.z = clamp(app.box.w / 567, 0.53, 0.93);
    panTo(base());
    return;
  }
  if (id === 'danger') {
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
  ui.setTransform(app.scale, 0, 0, app.scale, 0, 0);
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
  const list = picked();
  syncMobile(list);
  draw();
  ui.drawImage(stage, 0, 0, sw, sh);
  const d = app.box;
  tacticalStatus(d);
  if (drawer) production(d);
  else commands(d, list);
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
  let prepared = false;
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
        run.notify = eventFX;
        if (!completed) {
          if (defense.state === 'live') commandPause = defense.frozen;
          choose(defense.friends);
          frontCamera();
          sheet = '';
          missionSeen = false;
        }
      }
      paused = !!sheet;
      lastFog = lastMini = -100;
      if (sessionDrill && defense.state === 'waiting') announce('点上方继续开战，或先布阵', null, 5);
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
    },
    onPointer(type, p, e, insideBox) {
      if (!active || suspended || loading) return;
      if (type === 'pointercancel' || !insideBox) {
        cancelTouches();
        return;
      }
      touch({ identifier: e.pointerId, clientX: p.x, clientY: p.y }, type.slice(7));
    },
    update,
    render: paint,
    playable() {
      return ready && !loading && targets.length > 0;
    },
  };
}
