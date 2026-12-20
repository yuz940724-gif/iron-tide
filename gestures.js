'use strict';
const points = new Map(),
  keys = new Set(),
  groups = {};
let held = null,
  pinch = null,
  pairTap = { when: 0 },
  holdTimer = 0,
  fieldHold = 0,
  suppress = null;
function resetFieldInput() {
  box = null;
  points.clear();
  keys.clear();
  clearTimeout(holdTimer);
  suppress = null;
  clearTimeout(fieldHold);
  held = null;
  pinch = null;
  pairTap = { when: 0 };
}
function quickReset() {
  resetFieldInput();
  for (let key of Object.keys(groups)) delete groups[key];
}
// Project the pointer back into the same sprite frame used to draw the unit.
// Test opaque paint before using a small touch fallback so overlapping roofs,
// shadows and nearby infantry don't steal each other's taps.
const hitMasks = new Map();
function onSprite(m, frame, dx, dy) {
  const x = Math.floor(dx + m.ax / m.scale),
    y = Math.floor(dy + m.ay / m.scale),
    w = Math.ceil(m.w / m.scale),
    h = Math.ceil(m.h / m.scale);
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const key = [m.file, m.x, m.y, frame].join('/');
  let pixels = hitMasks.get(key);
  if (!pixels) {
    const c = makeCanvas();
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bank[m.file], m.x + frame * m.w, m.y, m.w, m.h, 0, 0, w, h);
    pixels = g.getImageData(0, 0, w, h).data;
    if (hitMasks.size >= 96) hitMasks.delete(hitMasks.keys().next().value);
    hitMasks.set(key, pixels);
  }
  return pixels[4 * (y * w + x) + 3] >= 125;
}
function hitTest(x, y, isTouch = true) {
  const tag = unitMarkAt(x, y);
  if (tag && tag.hp > 0) return tag;
  let front = null,
    depth = -Infinity,
    closest = null,
    cost = Infinity;
  for (const u of visible) {
    if (u.hp <= 0) continue;
    const p = project(u),
      d = D[u.k],
      dx = (x - p.x) / cam.z,
      dy = (y - p.y) / cam.z + flightHeight(u);
    if (Math.abs(dx) > 150 || Math.abs(dy) > 160) continue;
    const [m, f] = unitArt(u);
    const boost = actorScale(u);
    const model = modelTiles.get(u);
    if (model ? onModel(model, dx / boost, dy / boost) : onSprite(m, f, dx / boost, dy / boost)) {
      const z = u.y + (d.air ? H : d.water && !d.b ? -H : 0);
      if (z >= depth) {
        front = u;
        depth = z;
      }
    }
    const size = d.size * cam.z * boost;
    const r = Math.max(isTouch ? 23 : 11, size * (d.b ? 0.47 : 0.53));
    const score = Math.hypot(dx, (dy + (d.b ? d.size * 0.16 : d.inf ? 11 : 9)) * (d.b ? 1.3 : 1.1)) * cam.z;
    if (score < r && score < cost) {
      cost = score;
      closest = u;
    }
  }
  return front || closest;
}
function marker(p, color = '#93ffad') {
  particles('order', { ...p, size: 29 / cam.z, life: 0.66, color });
}
function flagAt(from, loc) {
  if (run.setRally(from, loc)) {
    clearMode();
    marker(from.rally, '#ffce53');
    announce(D[from.k].name + ' · 集结点已设定', 'move', 1.5);
  }
  hud();
}
function usePoint(loc, u, force = false, onPreview = false) {
  const a = picked(),
    team = a.filter((z) => z.s === 0 && !D[z.k].b);
  if (mode === 'bomb') {
    const target = u && u.s !== 0 && u.s !== NEUTRAL && u.k !== 'oil' ? u : null;
    if (target && isFlying(target)) {
      announce('只能轰炸地面或水面目标');
      return;
    }
    const count = run.command(team, target || loc, 'bomb', target);
    clearMode();
    if (count) {
      adding = false;
      marker(target || loc, '#ff9163');
      announce(count + ' 架出击 · 投弹后自动返航', 'attack', 1.6);
    } else announce('轰炸机尚未就绪');
    hud();
    return;
  }
  if (mode === 'patrol') {
    const count = run.command(team, loc, 'patrol');
    clearMode();
    if (count) {
      adding = false;
      marker(loc, '#78ffcc');
      announce(count + ' 架战斗机 · 已指定巡逻区', 'move', 1.5);
    }
    hud();
    return;
  }
  if (mode === 'place') {
    if (!plan) return;
    if (u?.s === 0 && D[u.k].b && !onPreview) return openBuilding(u);
    if (!onPreview) Object.assign(plan, loc);
    go('place');
    return;
  }
  if (mode === 'sell') {
    clearMode();
    hud();
    return;
  }
  if (mode === 'scan' || mode === 'nuke') {
    if (run.action(0, mode, loc)) {
      sfx.play('ready');
      marker(loc, '#6ecdf3');
    }
    clearMode();
    hud();
    return;
  }
  if (mode === 'rally') {
    if (producer(a[0])) return flagAt(a[0], loc);
    clearMode();
    hud();
    return;
  }
  if (!mode && producer(a[0]) && (force || !u)) return flagAt(a[0], loc);
  if (mode === 'box') {
    clearMode();
    hud();
    return;
  }
  const engineer = team.some((b) => b.k === 'engineer');
  const support = team.length && team.every(isFieldSupport);
  if (
    !mode &&
    support &&
    u &&
    !isFieldSupport(u) &&
    team.some((b) => canAssist(b, u)) &&
    !adding &&
    !keys.has('Shift')
  ) {
    if (run.command(team, u, 'escort', u)) {
      const repair = isVehicle(u) || isVessel(u);
      marker(u, repair ? FORMATION_ROLES.recovery[1] : FORMATION_ROLES.medical[1]);
      announce(
        '跟随' + shortUnitName(u.k) + (repair ? ' · 优先维修' : ' · 优先救治') + '，点停止解除',
        null,
        1.8
      );
      hud();
    }
    return;
  }
  if (!mode && support && u && ((u.s !== 0 && u.s !== NEUTRAL) || force)) {
    announce(
      team.every((b) => b.k === 'tender')
        ? '维修船只维修己方舰艇 · 点水面可前往待命'
        : team.every((b) => b.k === 'repairvan')
        ? '维修车只维修己方地面车辆 · 点地面可前往待命'
        : team.every((b) => b.k === 'medic')
        ? '军医只救治己方步兵 · 点地面可前往待命'
        : '点己方步兵、车辆或舰艇指定跟随'
    );
    return;
  }
  if (!mode && engineer && u && (u.k === 'oil' ? u.s !== 0 : u.s === 0 && D[u.k].b && u.hp < u.max)) {
    if (!run.command(team, u, 'capture', u)) {
      announce(u.k === 'oil' ? '已有工程师前往这座油井' : '该建筑无需维修');
      return;
    }
    marker(u);
    clearMode();
    announce(u.k === 'oil' ? '工程师前往油井 · 进驻后离队' : '工程师前往维修', 'move');
    hud();
    return;
  }
  if (u && u.s === 0 && !force && !mode) {
    if (D[u.k].b) return openBuilding(u);
    let now = nowMs(),
      twice = now - pairTap.when < 370 && pairTap.id === u.id;
    pairTap = { id: u.id, when: now };
    const append = keys.has('Shift') || adding;
    if (u.k === 'mcv' && sel.size === 1 && sel.has(u.id) && !append) {
      pairTap = { when: 0 };
      deploy();
      return;
    }
    if (twice && !append && u.k !== 'mcv') {
      selectTroops(run.own(0, u.k).filter((v) => v === u || onScreen(v)));
      return;
    }
    if (append) {
      selectTroops([u], true);
      return;
    }
    choose([u]);
    if (u.k === 'miner') announce('自动采矿中 · 可点矿脉指定目标');
    else if (u.k === 'medic') announce('自动救治附近伤员 · 点己方步兵跟随');
    else if (u.k === 'tender') announce('自动维修附近舰艇 · 点己方军舰跟随');
    else if (u.k === 'repairvan') announce('自动维修附近车辆 · 点己方车辆跟随');
    else if (u.k === 'engineer') announce('点油井进驻，或点受损建筑维修');
    return;
  }
  if (!team.length) {
    if (u) {
      choose([u]);
      if (u.k === 'oil') announce('派工程师占领，每秒收入增加 12');
      else if (u.s !== 0)
        announce(factions[run.p[u.s].c] + ' · ' + D[u.k].name + '  ' + Math.ceil(u.hp) + ' / ' + u.max);
    } else choose([]);
    return;
  }
  if (!mode && u?.k === 'oil') {
    announce('选中工程师后点油井即可占领');
    return;
  }
  let order = mode === 'move' || !team.some(isArmy) ? 'move' : 'march',
    goal = null;
  if (u && u.s !== 0 && u.s !== NEUTRAL && !mode) {
    order = 'attack';
    goal = u;
  } else if (!mode && team.some((a) => a.k === 'miner')) {
    let ore = run.ores.find((a) => a.q > 0 && dist(loc, a) < 72 / cam.z);
    if (ore) {
      order = 'mine';
      goal = ore;
    }
  }
  if (!goal && team.every((v) => plane(v.k) === 0)) {
    const i = ix(loc.x, loc.y);
    if (run.world.steep(i)) {
      const label = run.world.height[i] === ROCK ? '陡崖' : run.opt.map === 2 ? '冰裂谷' : '深沟';
      loc = center(run.world.nearest(0, loc));
      announce(label + '无法通行 · 已改到附近的平地', null, 1.6);
    }
  }
  const accepted = run.command(team, goal || loc, order, goal);
  if (!accepted) {
    if (team.every((a) => a.flight === 'stranded')) announce('需要空闲机位 · 请增建机场');
    else if (team.every((a) => a.k === 'jet')) {
      if (u && isFlying(u)) announce('只能轰炸地面或水面目标');
      else if (team.some(canBomb)) announce('点敌军出击，或点「轰炸」指定落点');
      else announce('轰炸机尚未就绪 · ' + flightStatus(team[0]));
    } else if (team.every((a) => a.k === 'fighter'))
      announce(u && isFlying(u) ? '战斗机需要先返航补给' : '战斗机只拦截空中目标');
    else announce(D[u?.k]?.air ? '所选部队不能对空，试试防空车或火箭兵' : '所选单位无法攻击这个目标');
    return;
  }
  if (order === 'attack' && team.every((a) => a.k === 'jet'))
    announce(accepted + ' 架出击 · 投弹后自动返航', null, 1.6);
  if (order === 'march' && team.every((a) => a.k === 'fighter'))
    announce('已指定巡逻区 · 补给后自动复飞', null, 1.6);
  adding = false;
  marker(goal || loc, order === 'attack' ? '#ff7758' : order === 'march' ? '#ffdd7a' : '#97ffba');
  sfx.play(order === 'attack' ? 'attack' : 'move');
  clearMode();
  hud();
}
function inTag(p) {
  return (
    tagPos && p.x >= tagPos.x && p.y >= tagPos.y && p.x <= tagPos.x + tagPos.w && p.y <= tagPos.y + tagPos.h
  );
}
function twoPointers() {
  const [a, b] = [...points.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(5, dist(a, b)) };
}
function fieldDown(e, p) {
  if (paused || !run) return;
  sfx.unlock();
  points.set(e.pointerId, p);
  clearTimeout(fieldHold);
  if (points.size >= 2) {
    pinch = { ...twoPointers(), zoom: cam.z };
    held = null;
    box = null;
    return;
  }
  let mouse = e.pointerType === 'mouse',
    placing =
      mode === 'place' &&
      plan &&
      e.button === 0 &&
      Math.abs(project(plan).x - p.x) <= Math.max(24, D[plan.k].size * cam.z * 0.5) &&
      Math.abs(project(plan).y - p.y) <= Math.max(28, D[plan.k].size * cam.z * 0.44);
  let select = mode === 'box' || (mouse && e.button === 0 && !mode && !keys.has(' ') && !inTag(p));
  // An aircraft can cross several tap targets before a finger lifts at 3×.
  // Remember what was under the finger, but never act until a tap is confirmed.
  const pressed = mode ? null : hitTest(p.x, p.y, !mouse);
  held = { p, cam: { ...cam }, mouse, drag: false, select, placing, button: e.button, pressed };
  if (!mouse && !mode && !inTag(p)) {
    const press = held;
    fieldHold = setTimeout(() => {
      if (held !== press || held.drag || paused || mode || points.size !== 1) return;
      held.select = true;
      held.longPress = true;
      box = { x: p.x - 13, y: p.y - 13, w: 26, h: 26 };
      showBoxHint();
    }, 340);
  }
}
function fieldMove(e, p) {
  if (paused || !run) return;
  if (e.pointerType === 'mouse' && !held) {
    hover = hitTest(p.x, p.y, false)?.id;
    setCursor(p);
    if (mode === 'patrol') patrolPreview = locate(p.x, p.y);
    if (mode === 'bomb') bombPreview = locate(p.x, p.y);
    if (mode === 'place' && plan) Object.assign(plan, locate(p.x, p.y));
  }
  if (!points.has(e.pointerId)) return;
  points.set(e.pointerId, p);
  if (pinch && points.size >= 2) {
    let z = twoPointers();
    zoomTo((z.d / pinch.d) * pinch.zoom, pinch.x, pinch.y);
    cam.x += (pinch.x - z.x) / cam.z;
    cam.y += ((pinch.y - z.y) * 2) / cam.z;
    pinch.x = z.x;
    pinch.y = z.y;
    bounded();
    return;
  }
  if (!held) return;
  if (dist(p, held.p) > (held.mouse ? 5 : 9)) held.drag = true;
  if (!held.drag) return;
  let dx = p.x - held.p.x,
    dy = p.y - held.p.y;
  if (mode === 'patrol') patrolPreview = locate(p.x, p.y);
  else if (mode === 'bomb') bombPreview = locate(p.x, p.y);
  else if (held.select) box = { ...held.p, w: dx, h: dy };
  else if (held.placing && plan) Object.assign(plan, locate(p.x, p.y));
  else {
    cam.x = held.cam.x - dx / cam.z;
    cam.y = held.cam.y - (dy * 2) / cam.z;
    bounded();
  }
}
function fieldUp(e, p) {
  clearTimeout(fieldHold);
  if (!points.has(e.pointerId)) return;
  points.delete(e.pointerId);
  if (points.size) return;
  const h = held;
  held = null;
  pinch = null;
  if (!h || paused || e.type === 'pointercancel') {
    box = null;
    return;
  }
  if (box) {
    const margin = h.longPress && !h.drag ? 32 : h.mouse ? 3 : 10;
    const x0 = Math.min(p.x, h.p.x) - margin,
      x1 = Math.max(p.x, h.p.x) + margin,
      y0 = Math.min(p.y, h.p.y) - margin,
      y1 = Math.max(p.y, h.p.y) + margin;
    let units = run.a.filter((a) => {
      if (a.s !== 0 || D[a.k].b) return false;
      let v = project(a);
      v.y -= (D[a.k].air ? flightHeight(a) + 8 * actorScale(a) : 10 * actorScale(a)) * cam.z;
      return v.x >= x0 && v.y >= y0 && v.x <= x1 && v.y <= y1;
    });
    if (units.some(isArmy)) units = units.filter((a) => a.k !== 'miner' && a.k !== 'mcv');
    if (units.length) selectTroops(units, keys.has('Shift') || adding);
    else {
      clearMode();
      hud();
    }
    return;
  }
  if ((h.drag && mode !== 'patrol' && mode !== 'bomb') || h.button === 1) return;
  if (h.button === 2 && mode && !['march', 'move', 'rally', 'patrol', 'bomb'].includes(mode)) {
    clearMode();
    hud();
    return;
  }
  if (!h.button && !mode && inTag(p) && inTag(h.p)) return deploy();
  if (!mode && h.pressed && (!run.alive(h.pressed.id) || !run.visible(h.pressed))) return;
  const target = mode ? hitTest(p.x, p.y, !h.mouse) : h.pressed;
  const preview = h.placing && plan && !run.checkSite(0, plan.k, plan);
  usePoint(locate(p.x, p.y), target, h.button === 2, preview);
}
