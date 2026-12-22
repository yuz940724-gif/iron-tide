'use strict';
// Common battle session, order handling and selection for both front ends.
const seaAvailable = () => (run ? run.world.naval : !inland(opt.map));
function doctrine(c) {
  if (c !== 3 || seaAvailable()) return nations[c];
  return {
    ...nations[c],
    doctrine: '纵深防御',
    special: 'radar',
    perks: '精炼厂后可建雷达，火控校准增强防御塔',
    effect: '所有防御塔射程提高 24%',
  };
}
const opt = storage.get('settings', { country: 0, diff: typeof floatingHud === 'undefined' ? 1 : 0, map: 0 });
if (![2, 3, 4].includes(opt.size)) opt.size = 4;
const volume = {
  effects: storage.get('effectsVolume', storage.get('sound', true) ? 30 : 0),
  music: storage.get('musicVolume', 0),
};
let patrolPreview = null;
let bombPreview = null;
let enemyCursor = 0,
  buildingId = 0,
  modal = '',
  previous = '',
  loading = false,
  toastUntil = 0,
  trayKey = '',
  hudKey = '',
  supportKey = '';
let controlsTime = 0,
  lastTime = nowMs(),
  acc = 0,
  saveAt = 0;
function newBattle() {
  const pool = factions.map((_, i) => i).filter((i) => i !== opt.country);
  const enemies = [];
  while (enemies.length < opt.size - 1)
    enemies.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
  return { ...opt, enemy: enemies[0], enemies };
}
// Keep a receipt readable for the same duration at every simulation speed.
// Combine simultaneous payouts in the HUD. Each building displays its own contribution.
const incomePulses = new Map();
function recordIncome(a) {
  const now = nowMs();
  const add = (key) => {
    let pulse = incomePulses.get(key);
    if (!pulse || now - pulse.at >= 720) {
      pulse = { x: a.x, y: a.y, oil: a.kind === 'oil', at: now, amount: 0 };
      incomePulses.set(key, pulse);
    }
    pulse.amount += a.amount;
    pulse.text = '+' + fmt(pulse.amount);
    return pulse;
  };
  add(a.x + '/' + a.y);
  const previous = incomePulses.get('hud');
  const total = add('hud');
  showFundsGain(total, previous);
}
function eventFX(type, a, squad) {
  if (type === 'attacked') return noteDanger(a);
  if (type === 'heal') {
    if (a.s === 0) showHealing(a);
    return;
  }
  if (type === 'capture') {
    if (a.s === 0) {
      sel.delete(a.engineerId);
      group = group.filter((id) => id !== a.engineerId);
      for (const key of Object.keys(groups)) groups[key] = groups[key].filter((id) => id !== a.engineerId);
      marker(a, '#ffda66');
    }
    return;
  }
  if (type === 'muster' || type === 'raid') {
    const accelerated = SPEEDS[pace] > 1;
    if (accelerated) pace = 0;
    const country = factions[run.p[a.s].c];
    const report =
      type === 'muster'
        ? country + '正在集结 · 约 ' + Math.ceil(a.departure - run.time) + ' 秒后出兵'
        : country + '出动 ' + a.size + ' 个单位' + (a.air ? ' · 含 ' + a.air + ' 架飞机' : ' · 注意地面防御');
    announce(report + (accelerated ? ' · 已回到 1×' : ''), null, 4.5);
    return;
  }
  if (type === 'msg') {
    announce(a.text, a.tone);
    return;
  }
  if (type === 'finish') {
    finish();
    return;
  }
  if (type === 'order') {
    sfx.play('build');
    return;
  }
  if (type === 'warning') {
    announce(a.s === 0 ? '战略导弹已发射' : '战略导弹来袭 · 注意红色落点', a.s === 0 ? 'ready' : 'alert', 5.5);
    return;
  }
  const p = project(a),
    seen = p.x > -80 && p.x < vw + 80 && p.y > -80 && p.y < vh + 80;
  if (type === 'income') {
    if (a.s === 0 && a.amount > 0) {
      recordIncome(a);
      if (seen && a.kind !== 'oil') sfx.play('money', 0.44);
    }
    return;
  }
  if (type === 'train') {
    if (a.s === 0 && squad) joinSquad(a, squad);
    if (a.s === 0) sfx.play('ready', 0.44);
    return;
  }
  if (!seen) return;
  if (type === 'impact' ? !shotVisible(a) : a.k && !run.visible(a)) return;
  let pan = clamp((p.x / vw - 0.5) * 1.6, -1, 1);
  const distance = Math.hypot((2 * p.x) / vw - 1, (2 * p.y) / vh - 1);
  if (type === 'build') particles('dust', { ...a, size: D[a.k].size * 0.65 }, 18);
  if (type === 'fire') {
    let d = D[a.k];
    const rapid = a.k === 'flak' || a.k === 'flakcar';
    sfx.play(rapid || d.damage < 40 ? 'light' : 'heavy', rapid ? 0.49 : 0.76, pan, distance);
    let reach = a.k === 'sam' ? 23 : d.b ? 34 : d.size * 0.52;
    particles('boom', {
      x: a.x + Math.cos(a.dir) * reach,
      y: a.y + Math.sin(a.dir) * reach,
      z: a.k === 'sam' ? 66 : d.air ? 71 : d.b ? 33 : 18,
      size: rapid || d.damage < 40 ? 7 : 14,
      life: 0.13,
    });
  }
  if (type === 'dead' || type === 'impact') {
    let heavy = type === 'dead',
      big = a.k === 'missile',
      size = big ? 154 : heavy ? D[a.k].size * 0.64 : Math.min(32, 6 + a.damage * 0.18);
    if (heavy || big) {
      sfx.play('boom', 0.85, pan, distance);
      shake = Math.max(shake, big ? 4 : Math.min(size / 30, 2));
    }
    particles('boom', { ...a, z: a.endZ || 9, size, life: big ? 1.8 : heavy ? 0.88 : 0.34 });
    particles(
      'debris',
      { ...a, z: a.endZ || 9, size: size * 1.35, life: heavy ? 0.9 : 0.46 },
      big ? 34 : heavy ? 12 : 3
    );
  }
}
function storeGame(show = false) {
  if (run?.opt.drill) return true;
  if (!run || run.result !== -1) return;
  const ok = storage.put('battle', {
    match: run.data(),
    // Persist the point on the ground. This also works across clients with
    // different projection angles, and v12 saves already use these coordinates.
    cam: { ...cam, y: unprojectY(cam.x, cam.y / 2) },
    pace,
    group,
    groups,
    activeSlot,
    templates,
    commandPause,
    tab,
    selected: [...sel],
  });
  if (show) announce(ok ? '已保存到本机' : '存储空间不足，请不要关闭页面', ok ? 'ready' : 'error');
  return ok;
}
function restoreBattle(opts, saved) {
  run = new Match(opts, scenes[assetIndex(opts.map, saved)], saved?.match);
  run.notify = eventFX;
  startTracks(run);
  paused = false;
  group = saved?.group || [];
  sel = new Set(saved?.selected || [base().id]);
  tab = saved?.tab || 0;
  mode = '';
  patrolPreview = bombPreview = null;
  box = hover = plan = null;
  fx = [];
  incomePulses.clear();
  shake = 0;
  // Do not resume a battle at fast-forward before the player can react.
  pace = SPEEDS[saved?.pace] === 0.5 ? saved.pace : 0;
  pending = null;
  enemyCursor = buildingId = lastUnit = 0;
  lastRoster = '';
  adding = false;
  previous = '';
  quickReset();
  restoreTeams(saved);
  resize();
  // Frame the pass above the vehicle while keeping the deploy tag above
  // the bottom commands on short screens. Existing saves keep their camera.
  const openingZoom = clamp(Math.min(vw / 1080, vh / 832), vw < 480 ? 0.64 : 0.56, 1.12);
  const mobileHud = typeof floatingHud !== 'undefined';
  const lead = mobileHud ? -14 : Math.max(0, Math.min(vh * 0.11, vh / 2 - 117));
  cam = saved?.cam || { x: base().x, y: base().y, z: mobileHud ? clamp(vh/225, 1.15, 2.1) : openingZoom };
  if (!saved?.cam) cam.y = 2 * (groundY(base()) - lead / cam.z);
  if (saved?.cam) {
    const ratio = W / (saved.match.mapWidth || 4800);
    cam = { ...cam, x: cam.x * ratio, y: cam.y * ratio };
    cam.y = 2 * groundY(cam);
  }
  bounded();
  hudKey = trayKey = supportKey = '';
  lastTime = nowMs();
  acc = 0;
  saveAt = run.time + 18;
}
const projects = (p) => p.queues[0].concat(p.queues[1]);
const readyProject = (p) => p.queues.slice(0, 2).find((q) => q[0]?.left === 0 && !q[0].site)?.[0];
function siteButton(p) {
  const jobs = projects(p);
  if (!jobs.length) return '';
  if (jobs.some((j) => !j.site)) return jobs.length === 1 && readyProject(p) ? '' : '预选位置';
  return tab < 2 ? '调整位置' : '';
}
function planTitle() {
  const jobs = projects(run.p[0]);
  const index = jobs.indexOf(plan.job);
  return (plan.job.site ? '调整' : '选址') + ' ' + (index + 1) + '/' + jobs.length + ' · ' + buildName(plan.k);
}
function beginSites() {
  const jobs = projects(run.p[0]),
    first = jobs.find((j) => !j.site) || jobs[0];
  if (first) openPlan(first, { camera: { ...cam } });
}
function openPlan(job, batch = null) {
  const k = job.k,
    focus = locate(vw / 2, vh / 2);
  const pos = job.site || run.suggest(0, k, focus, job, !!batch);
  if (!pos) {
    if (batch && plan) closeSitePlan();
    announce(buildName(k) + '附近没有空位，请调整布局或退单', 'error');
    return;
  }
  toastUntil = 0;
  mode = 'place';
  plan = { ...pos, k, s: 0, job, batch, origin: { ...pos } };
  hudKey = '';
  const screen = project(pos);
  if (k === 'dock' || Math.abs(screen.x - vw / 2) > vw * 0.28 || Math.abs(screen.y - vh / 2) > vh * 0.24) {
    if (batch) batch.panned = true;
    panTo(pos);
  }
  hud();
}
function closeSitePlan() {
  const batch = plan?.batch;
  clearMode();
  if (batch?.panned) {
    Object.assign(cam, batch.camera);
    bounded();
  }
}
function confirmSite() {
  if (!plan || !pendingPlan()) return;
  const { job, batch, k } = plan;
  if (!batch) {
    if (run.place(0, k, plan)) {
      clearMode();
      buildingId = 0;
      sel.clear();
    }
    return;
  }
  if (!run.reserveSite(0, job, plan)) return;
  const jobs = projects(run.p[0]),
    next = jobs.find((j) => !j.site);
  if (next) return openPlan(next, batch);
  closeSitePlan();
  if (jobs.length) announce('选址完成 · ' + jobs.length + ' 项将自动放置', null, 1.8);
}
function nextSite() {
  if (!plan?.batch) return;
  const jobs = projects(run.p[0]),
    i = jobs.indexOf(plan.job);
  if (i >= 0 && jobs.length > 1) openPlan(jobs[(i + 1) % jobs.length], plan.batch);
}
function previewError() {
  if (!plan.job) return run.checkSite(0, plan.k, plan);
  return plan.batch
    ? run.siteError(0, plan.job, plan)
    : run.checkSite(0, plan.k, plan, false, run.siteStructures(0, plan.job, false));
}
function selectedAirfield() {
  return picked().find((a) => a.s === 0 && a.k === 'airfield')?.id;
}
function suggestPower(p) {
  return !!p.owned.hq && (!p.owned.power || !statPower(p)) && !p.queues[0].some((j) => j.k === 'power');
}
function buildingJobHint(job, head, count) {
  if (!job) return '';
  const n = count > 1 ? ' ×' + count : '';
  if (!head) return (job.site ? '已选址' : '排队') + n;
  if (!job.left) return (job.site ? '等扩建' : '点此放置') + n;
  const wait = run.prerequisite(0, job.k);
  return wait
    ? '等' + buildName(needs(run.p[0].c, job.k, run.world.naval).find((k) => !run.p[0].owned[k]) || 'power')
    : (job.site ? '自动 ' : '') + Math.ceil(job.left) + 's' + n;
}
function constructionHint(p) {
  const ready = readyProject(p);
  if (ready)
    return '放置' + buildName(ready.k) + (p.queues[D[ready.k].tab].length > 1 ? ' · 下一项将开工' : '');
  if (suggestPower(p)) return p.owned.power ? '缺电 · 补建发电站' : '先建发电站';
  const job = p.queues[0][0] || p.queues[1][0];
  if (job)
    return (
      buildName(job.k) +
      ' · ' +
      (job.site
        ? !job.left
          ? '等扩建'
          : run.prerequisite(0, job.k)
          ? '等前置建筑'
          : Math.ceil(job.left) + ' 秒后自动放置'
        : '可预选位置')
    );
  return '';
}
function productionHint(k, fieldId) {
  const req = run.orderRequirement(0, k);
  if (!req && D[k].air && !run.airfieldFor(0, fieldId)) return '机位已满';
  return req;
}
function giveOrder(k, cancel = false) {
  if (!run || paused) return;
  const p = run.p[0],
    d = D[k],
    q = p.queues[d.tab];
  if (cancel) {
    run.cancel(0, d.tab, k, d.air ? selectedAirfield() : undefined);
    if (plan && !pendingPlan()) closeSitePlan();
    hud();
    return;
  }
  if (mode === 'place' && !d.b) clearMode();
  if (!d.b && repeatOrder > 1) {
    rapidOrder(k);
    hud();
    return;
  }
  if (d.b && q[0]?.k === k && q[0].left === 0 && !q[0].site && !plan?.batch) openPlan(q[0]);
  else if (run.enqueue(0, k, picked().find((a) => a.s === 0 && a.k === d.from)?.id) && d.b) {
    const wait = run.prerequisite(0, k);
    announce(
      buildName(k) +
        (q.length > 1 ? ' · 排队第 ' + q.length + ' 项' : wait ? ' · 等待前置建筑' : '开始建造') +
        (plan?.batch ? '' : ' · 可预选位置'),
      null,
      1.5
    );
  }
  hud();
}
function pendingPlan() {
  return run.p[0].queues[D[plan.k].tab].includes(plan.job);
}
function movePlan(loc) {
  if (plan) Object.assign(plan, run.snapSite(0, loc));
}
function clearMode() {
  commandRing = null;
  patrolPreview = bombPreview = null;
  mode = '';
  box = null;
  plan = null;
  hudKey = '';
}
function choose(people, pan = false) {
  clearMode();
  buildingId = 0;
  if (people.some((a) => ownUnit(a) && a.k !== 'mcv')) tab = ARMY_TAB;
  else adding = false;
  hideTip();
  sel = new Set(people.map((a) => a.id));
  if (pan && people.length) panTo(people[0]);
  hud();
  sfx.play('select');
}
function setMode(m) {
  clearMode();
  mode = m;
  hud();
}
function ability(i) {
  let m = mode === i ? '' : i;
  setMode(m);
}
function deploy() {
  let m = picked().find((a) => a.s === 0 && a.k === 'mcv');
  if (m && run.deploy(m)) {
    tab = 0;
    choose([m], true);
    zoomTo(typeof floatingHud !== 'undefined' ? clamp(vh/430, 0.68, 1.3) : Math.max(0.63, Math.min(cam.z, vw / 940, vh / 490)));
    hud();
  }
}

function battleOrder(a) {
  let units = picked(),
    u = units[0];
  if (a.startsWith('tab')) {
    tab = Number(a.slice(-1));
    if (tab !== ARMY_TAB) adding = false;
    buildingId = 0;
    clearMode();
    hideTip();
  } else
    switch (a) {
      case 'home':
        panTo(base());
        if (base() && !units.some(ownUnit)) choose([base()]);
        break;
      case 'ping': {
        for (let i = 1; i < run.p.length; i++) {
          enemyCursor = (enemyCursor % (run.p.length - 1)) + 1;
          const target = base(enemyCursor);
          if (!target) continue;
          panTo(target);
          announce(factions[run.p[enemyCursor].c] + ' · ' + D[target.k].name, null, 1.6);
          break;
        }
        break;
      }
      case 'plus':
      case 'minus':
        zoomTo(cam.z * (a === 'plus' ? 1.24 : 1 / 1.24));
        break;
      case 'all': {
        const soldiers = run.a.filter((v) => v.s === 0 && isArmy(v));
        if (!soldiers.length) {
          announce('还没有战斗部队');
          break;
        }
        choose(soldiers);
        announce('已选 ' + soldiers.length + ' · 点地面推进，点敌军集火', null, 1.5);
        break;
      }
      case 'screen': {
        const visibleArmy = run.a.filter((v) => ownUnit(v) && isArmy(v) && onScreen(v));
        if (visibleArmy.length) selectTroops(visibleArmy, adding);
        else announce('当前画面没有我方战斗部队');
        break;
      }
      case 'line':
        if (!canDeployLine(units)) return announce('选中至少两名地面部队或两艘舰艇');
        ability('line');
        break;
      case 'followUnit':
      case 'mining':
        ability(a);
        break;
      case 'attack':
        if (units.some(canFocus)) ability(a);
        break;
      case 'screenAttack': {
        if (!enemyTarget(u) || !run.visible(u)) break;
        const troops = run.a.filter((v) => canFocus(v) && onScreen(v) && run.canFire(v, u));
        if (!troops.length) {
          announce(isFlying(u) ? '本屏没有可对空的部队' : '本屏没有可攻击该目标的部队');
          break;
        }
        adding = false;
        choose(troops);
        usePoint(u, u);
        break;
      }
      case 'resumeMine': {
        const miners = units.filter((v) => ownUnit(v) && v.k === 'miner');
        if (!miners.length) break;
        run.command(miners, cam, 'stop');
        clearMode();
        announce(miners.some((v) => v.cargo) ? '先交矿，再自动找矿' : '重新寻找可达的矿脉', null, 1.4);
        break;
      }
      case 'multi':
        adding = !adding;
        if (adding) announce('点单位或兵种卡片加选，再点移出', null, 1.7);
        break;
      case 'locate':
        locateSquad();
        break;
      case 'bomb': {
        const jets = units.filter((v) => ownUnit(v) && v.k === 'jet');
        if (!jets.length) break;
        if (!jets.some(canBomb)) {
          announce('轰炸机尚未就绪 · ' + flightStatus(jets[0]));
          break;
        }
        ability('bomb');
        if (mode === 'bomb') bombPreview = locate(vw / 2, vh / 2);
        break;
      }
      case 'patrol':
        if (units.some((v) => v.s === 0 && v.k === 'fighter')) {
          ability('patrol');
          if (mode === 'patrol') patrolPreview = locate(vw / 2, vh / 2);
        }
        break;
      case 'return': {
        const n = run.command(units.filter(ownUnit), cam, 'return');
        const stranded = units.some((v) => ownUnit(v) && D[v.k].air && !v.homeId);
        if (!n && !stranded) break;
        clearMode();
        announce(stranded ? '需要空闲机位才能返航' : '已召回 · 落地后自动补给维修', null, 1.7);
        break;
      }
      case 'clearRally':
        if (run.setRally(u, null)) announce('新部队将留在建筑附近');
        clearMode();
        break;
      case 'hold': {
        const combatants = units.filter((v) => ownUnit(v) && isArmy(v) && !isFixedWing(v));
        if (!combatants.length) break;
        const active = combatants.every((v) => v.hold);
        run.command(combatants, cam, active ? 'stop' : 'hold');
        const staff = combatants.every(isFieldSupport);
        const action = combatants.every((a) => a.k === 'repairvan' || a.k === 'tender')
          ? '维修'
          : combatants.every((a) => a.k === 'medic')
          ? '救护'
          : '支援';
        announce(
          staff
            ? active
              ? '恢复自动' + action
              : '驻守 · 原地' + action
            : active
            ? '解除驻守 · 恢复警戒'
            : '原地驻守 · 只打射程内的敌人',
          null,
          1.6
        );
        clearMode();
        break;
      }
      case 'select':
      case 'deselect':
        choose([]);
        break;
      case 'generator':
        tab = 0;
        buildingId = 0;
        giveOrder('power');
        break;
      case 'deploy':
        deploy();
        break;
      case 'research':
        studyMenu();
        break;
      case 'stop':
        run.command(
          units.filter((v) => v.s === 0),
          cam,
          'stop'
        );
        clearMode();
        break;
      case 'repair':
        if (u && u.s === 0 && D[u.k].b) {
          u.repair = u.hp < u.max && !u.repair;
          announce(u.hp >= u.max ? '建筑完好' : u.repair ? '维修中，每秒消耗 21 资金' : '已停止维修');
        }
        break;
      case 'sellYes':
        run.sell(u);
        choose([]);
        break;
      case 'sites':
        beginSites();
        break;
      case 'nextSite':
        nextSite();
        break;
      case 'ready': {
        const j = readyProject(run.p[0]);
        if (j) openPlan(j);
        break;
      }
      case 'place':
        confirmSite();
        break;
      case 'refund':
        if (plan?.job) run.cancelJob(0, plan.job);
        closeSitePlan();
        break;
      case 'cancel':
        closeSitePlan();
        break;
      case 'assign':
        rememberSquad(activeSlot);
        break;
      case 'recall':
        recallSquad(activeSlot, true);
        break;
      case 'tactical':
        toggleTactical();
        break;
      case 'retreat':
        retreat();
        break;
      case 'danger':
        goDanger();
        break;
      case 'replenish':
        reinforce(activeSlot);
        break;
      case 'scan':
      case 'nuke':
      case 'sell':
      case 'march':
      case 'move':
      case 'box':
      case 'rally':
        if (a === 'rally' && !producer(u)) break;
        if (['move', 'march'].includes(a) && !units.some(ownUnit)) break;
        ability(a);
        break;
    }
  hud();
}
const ARMY_TAB = 5;
let adding = false,
  lastRoster = '',
  lastUnit = 0;
const producer = (a) => a?.s === 0 && ['barracks', 'factory', 'airfield', 'dock'].includes(a.k);
const ownUnit = (a) => a?.s === 0 && a.hp > 0 && !D[a.k].b;
const canFocus = (a) => ownUnit(a) && D[a.k].damage > 0 && !isFixedWing(a) && a.flight !== 'stranded';
const enemyTarget = (a) => a?.hp > 0 && a.s !== 0 && a.s !== NEUTRAL && a.k !== 'oil';
function onScreen(a) {
  const pt = project(a);
  pt.y -= (D[a.k].air ? flightHeight(a) : 6) * cam.z;
  return pt.x >= 0 && pt.x < vw && pt.y >= 0 && pt.y < vh;
}
function weaponText(p, k, compact = false) {
  if (k === 'repairvan' || k === 'tender') return '维修半径 ' + D[k].healRange + ' · 每秒 +' + D[k].healAmount;
  if (k === 'medic') return '治疗半径 ' + D.medic.healRange + ' · 每秒 +' + D.medic.healAmount;
  if (k === 'jet') return '爆炸半径 ' + D.jet.splash;
  const ground = weaponRange(p, k),
    air = weaponRange(p, k, true);
  return [ground ? (compact ? '地' : '对地 ') + ground : '', air ? (compact ? '空' : '对空 ') + air : '']
    .filter(Boolean)
    .join(' ');
}
function flightStatus(a) {
  if (isAirRepairing(a)) {
    if (!statPower(run.p[a.s])) return a.flight === 'resupply' ? '缺电 · 补给维修暂停' : '缺电 · 维修暂停';
    const state =
      a.flight === 'resupply' ? '补给 ' + Math.ceil(a.refill) + 's' : a.k === 'heli' ? '待命' : '已装弹';
    return state + ' · 维修 ' + Math.floor((100 * a.hp) / a.max) + '%';
  }
  if (a.flight === 'resupply')
    return statPower(run.p[a.s]) ? '补给 ' + Math.ceil(a.refill) + ' 秒' : '缺电 · 补给暂停';
  if (a.flight === 'stranded' || a.k === 'heli') return unitState(a);
  return flightLabels[a.flight] + ' · 弹 ' + a.ammo + '/' + payload(a);
}
function miningSummary(trucks) {
  if (trucks.length === 1) return unitState(trucks[0]);
  const stopped = trucks.filter((a) => a.mineIssue);
  if (
    stopped.length &&
    stopped.every((a) => a.mineIssue === stopped[0].mineIssue && a.returning === stopped[0].returning)
  ) {
    return (stopped.length === trucks.length ? '' : stopped.length + '辆') + unitState(stopped[0]);
  }
  return stopped.length
    ? stopped.length + '辆停工'
    : '采运中 ' + trucks.filter((a) => !a.order).length + '/' + trucks.length;
}
function unitState(a) {
  if (a.k === 'miner' && !a.order) {
    if (a.mineIssue === 'empty') return '矿脉已采完';
    if (a.mineIssue === 'refinery') return '缺精炼厂';
    if (a.mineIssue === 'blocked') return a.returning ? '交矿路被堵' : '采矿路被堵';
    if (!a.mining && run.world.hauls.get(a)?.threats.length) return a.returning ? '避敌回厂' : '避敌采矿';
    return a.returning ? '运矿回厂' : a.mining ? '采矿中' : '前往矿区';
  }
  if ((a.flight === 'resupply' || isAirRepairing(a)) && !statPower(run.p[a.s])) return '缺电';
  if (isAirRepairing(a)) {
    return a.flight === 'resupply' ? '补给维修' : '维修中';
  }
  if (D[a.k].air && a.flight) return flightLabels[a.flight];
  if (isFieldSupport(a)) {
    const repair = a.k !== 'medic';
    if (a.healing) return repair ? '维修中' : '救治中';
    if (a.hold) return repair ? '驻守维修' : '驻守救护';
    if (a.order?.kind === 'escort') {
      const lead = run.alive(a.order.id);
      if (lead) return '跟随' + shortUnitName(lead.k);
    }
    if (a.tending) return repair ? '前往维修' : '前往救治';
    if (!a.order) return a.guard ? '归位' : repair ? '自动维修' : '自动救护';
  }
  if (a.order?.slot?.post) return '前往布阵';
  if (a.moving && isVehicle(a) && a.hp < a.max * 0.4) return '重伤减速';
  if (a.hold) return '驻守';
  if (a.healing) return '维修';
  if (a.mining) return '采矿';
  if (a.returning) return '运矿';
  if (a.order?.kind === 'attack') return '集火';
  if (a.victim && run.alive(a.victim)) return a.moving ? '迎击' : '交火';
  if (a.order?.kind === 'march') return '推进';
  if (a.order?.kind === 'move') return isArmy(a) ? '强移' : '移动';
  if (a.order?.kind === 'capture') return run.alive(a.order.id)?.k === 'oil' ? '前往进驻' : '前往维修';
  if (a.guard) return '归位';
  return isArmy(a) ? (D[a.k].inf ? '自动警戒' : '警戒') : '待命';
}
function selectTroops(list, additive = false, focus = false) {
  if (!list.length) return;
  const before = picked().filter(ownUnit);
  const allSelected = list.every((a) => sel.has(a.id));
  let next = list;
  if (additive && before.length) {
    const ids = new Set(list.map((a) => a.id));
    next = before.filter((a) => !ids.has(a.id));
    if (!allSelected) next.push(...list);
  }
  tab = ARMY_TAB;
  choose(next);
  if (focus && !additive && (allSelected || !list.some(onScreen))) locateSquad(list);
}
function locateSquad(list = picked().filter(ownUnit)) {
  if (!list.length) return announce('点兵种卡片选中该类部队');
  // Avoid centering a dispersed squad over empty ground between its members.
  let center = { x: 0, y: 0 };
  for (const a of list) {
    center.x += a.x / list.length;
    center.y += a.y / list.length;
  }
  const lead = list.reduce((a, b) => (between(a, center) <= between(b, center) ? a : b));
  panTo({ ...lead, y: lead.y - (D[lead.k].air ? 2 * flightHeight(lead) : 26) });
}
const productionTabs = {
  hq: 0,
  power: 0,
  refinery: 0,
  barracks: 2,
  factory: 3,
  dock: 4,
  airfield: 4,
  turret: 1,
  flak: 1,
  sam: 1,
};
function openBuilding(a) {
  if (a.s !== 0) return;
  toastUntil = 0;
  tab = productionTabs[a.k] ?? tab;
  choose([a]);
  if (a.k === 'lab') return studyMenu();
  if (a.k === 'hq') {
    const finished = readyProject(run.p[0]);
    if (finished) return openPlan(finished);
  }
  buildingId = a.id;
  if (typeof reopenFacility === 'function') reopenFacility();
  menuStamp = '';
  hud();
}
function facilityOptions(a) {
  const c = run.p[0].c;
  if (a.k === 'hq') return entries.filter((d) => d.b && d.tab >= 0 && (run.world.naval || !d.water));
  if (a.k === 'power') return [D.power, D.refinery, D.barracks];
  if (a.k === 'refinery') return [D.miner, D.refinery, D.factory];
  if (D[a.k].damage) return [D.turret, D.flak, D.sam, D.missile];
  return entries.filter((d) => d.from === a.k && (d.exclusive === undefined || d.exclusive === c));
}
function buildingStatus(a) {
  const p = run.p[0];
  if (a.k === 'airfield') return '机位 ' + (AIRFIELD_CAP - run.airfieldSlots(a).free) + '/' + AIRFIELD_CAP;
  if (a.k === 'power') return '供电 +' + D.power.power;
  if (a.k === 'refinery') return '矿车 ×' + (p.owned.miner || 0);
  if (a.k === 'oil') return '每秒 +12';
  if (D[a.k].damage) return statPower(p) ? weaponText(p, a.k) : '缺电停机';
  return Math.ceil(a.hp) + ' / ' + a.max;
}
let menuStamp = '';
