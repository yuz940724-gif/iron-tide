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
  commandRing = null;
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
function hitTest(x, y, isTouch = true, accept = null) {
  const tag = unitMarkAt(x, y);
  if (tag && tag.hp > 0 && (!accept || accept(tag))) return tag;
  let front = null,
    depth = -Infinity,
    closest = null,
    cost = Infinity;
  for (const u of visible) {
    if (u.hp <= 0 || (accept && !accept(u))) continue;
    const p = project(u),
      d = D[u.k],
      dx = (x - p.x) / cam.z,
      dy = (y - p.y) / cam.z + flightHeight(u);
    if (Math.abs(dx) > 150 || Math.abs(dy) > 160) continue;
    const [m, f] = unitArt(u);
    const boost = actorScale(u);
    const model = modelTiles.get(u);
    if (model ? onModel(model, dx / boost, dy / boost) : onSprite(m, f, (u.turned ? -dx : dx) / boost, dy / boost)) {
      const z = u.y + (d.air ? H : d.water && !d.b ? -H : 0);
      if (z >= depth) {
        front = u;
        depth = z;
      }
    }
    const size = d.size * cam.z * boost;
    const wide = isTouch && typeof touchSettings !== 'undefined' && touchSettings.wide;
    const r = Math.max(accept ? (wide ? 47 : isTouch ? 40 : 22) : wide ? 30 : isTouch ? 26 : 12, size * (d.b ? 0.47 : 0.53));
    const score = Math.hypot(dx, (dy + (d.b ? d.size * 0.16 : d.inf ? 11 : 9)) * (d.b ? 1.3 : 1.1)) * cam.z;
    if (score < r && score < cost) {
      cost = score;
      closest = u;
    }
  }
  return front || closest;
}
// In focus mode the whole touch radius belongs to valid hostile targets.
// A friendly nameplate or the roof of a nearby structure cannot intercept it.
function focusAt(p, touch) {
  const squad = picked().filter(canFocus);
  return hitTest(p.x, p.y, touch, (u) => enemyTarget(u) && squad.some((a) => run.canFire(a, u)));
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
  if (
    mode === 'attack' &&
    (!enemyTarget(u) || !run.visible(u) || !team.some((a) => canFocus(a) && run.canFire(a, u)))
  ) {
    announce(
      enemyTarget(u)
        ? isFlying(u)
          ? '所选部队无法对空'
          : '所选部队无法攻击该目标'
        : '未锁定 · 请点红色标记附近',
      null,
      1.4
    );
    return;
  }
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
    if (!onPreview) movePlan(loc);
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
  if (mode === 'followUnit') {
    if (u && run.command(team, u, 'escort', u)) {
      clearMode();
      marker(u);
      announce('跟随' + shortUnitName(u.k), 'move', 1.4);
    } else announce('点选可支援的友军');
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
    if (u.k === 'miner')
      announce(
        unitState(u) +
          ' · ' +
          (u.mineIssue === 'refinery'
            ? '重建后自动交矿'
            : u.mineIssue === 'empty'
            ? '可派工程师进驻油井'
            : u.mineIssue === 'blocked'
            ? '通路恢复后自动重试'
            : '点矿脉可指定目标')
      );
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
  if (adding && !force && !mode && !u) {
    announce('加选中 · 点己方单位增减，再点「加选」结束');
    return;
  }
  if (!mode && u?.k === 'oil') {
    announce('选中工程师后点油井即可占领');
    return;
  }
  let order = mode === 'move' || !team.some(isArmy) ? 'move' : 'march',
    goal = null;
  if (enemyTarget(u) && (!mode || mode === 'march' || mode === 'attack')) {
    order = 'attack';
    goal = u;
  } else if ((!mode || mode === 'mining') && team.every((a) => a.k === 'miner')) {
    const pointer = project(loc);
    let nearest = Math.max(36, cam.z * 20);
    for (const ore of run.ores) {
      if (ore.q <= 0) continue;
      const distance = dist(pointer, project(ore));
      if (distance >= nearest) continue;
      nearest = distance;
      goal = ore;
      order = 'mine';
    }
  }
  if (mode === 'mining' && !goal) return announce('请点选有矿石的矿脉');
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
  else if (order === 'attack') announce('已锁定 · ' + shortUnitName(u.k), null, 1.05);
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
    commandRing = null;
    pinch = { ...twoPointers(), zoom: cam.z };
    held = null;
    box = null;
    return;
  }
  if (commandRing) {
    held = { p, ring: true };
    commandRing.hot = ringHit(p);
    return;
  }
  if (mode === 'line' && !e.button) {
    held = { p, last: p, path: [], ranks: new Map() };
    extendLine(held, p, true);
    return;
  }
  let mouse = e.pointerType === 'mouse',
    placing =
      mode === 'place' &&
      plan &&
      e.button === 0 &&
      Math.abs(project(plan).x - p.x) <= Math.max(24, D[plan.k].size * cam.z * 0.5) &&
      Math.abs(project(plan).y - p.y) <=
        Math.max(28, D[plan.k].size * cam.z * 0.44, (D[plan.k].size * cam.z) / 4 + 16);
  let select = mode === 'box' || (mouse && e.button === 0 && !mode && !keys.has(' ') && !inTag(p));
  // An aircraft can cross several tap targets before a finger lifts at 3×.
  // Remember what was under the finger, but never act until a tap is confirmed.
  const pressed = mode === 'attack' ? focusAt(p, !mouse) : mode ? null : hitTest(p.x, p.y, !mouse);
  held = { p, cam: { ...cam }, mouse, drag: false, select, placing, button: e.button, pressed };
  const ringTarget = !mode && !e.button && pressed?.s === 0 && !keys.has(' ') && !keys.has('Shift');
  if ((!mouse || ringTarget) && !mode && !inTag(p)) {
    const press = held;
    fieldHold = setTimeout(() => {
      if (held !== press || held.drag || paused || mode || points.size !== 1) return;
      if (ringTarget && openRing(p, pressed)) {
        held.ring = held.openedRing = true;
        held.select = false;
        return;
      }
      if (mouse) return;
      held.select = true;
      held.longPress = true;
      box = { x: p.x - 13, y: p.y - 13, w: 26, h: 26 };
      showBoxHint();
    }, 340);
  }
}
function fieldMove(e, p) {
  if (paused || !run) return;
  if (commandRing) {
    if (held?.ring || !held) commandRing.hot = ringHit(p);
    return;
  }
  if (e.pointerType === 'mouse' && !held) {
    hover = (mode === 'attack' ? focusAt(p, false) : hitTest(p.x, p.y, false))?.id;
    setCursor(p);
    if (mode === 'patrol') patrolPreview = locate(p.x, p.y);
    if (mode === 'bomb') bombPreview = locate(p.x, p.y);
    if (mode === 'place' && plan) movePlan(locate(p.x, p.y));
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
  if (held.path) {
    if (mode !== 'line') return;
    if (dist(held.p, p) > 12) held.drag = true;
    extendLine(held, p);
    return;
  }
  if (dist(p, held.p) > (held.mouse ? 5 : held.pressed && !held.select ? 14 : 9)) held.drag = true;
  if (!held.drag) return;
  let dx = p.x - held.p.x,
    dy = p.y - held.p.y;
  if (mode === 'attack') held.pressed = focusAt(p, !held.mouse);
  else if (mode === 'patrol') patrolPreview = locate(p.x, p.y);
  else if (mode === 'bomb') bombPreview = locate(p.x, p.y);
  else if (held.select) box = { ...held.p, w: dx, h: dy };
  else if (held.placing && plan) movePlan(locate(p.x, p.y));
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
    commandRing = null;
    return;
  }
  if (h.ring) {
    if (commandRing) finishRing(p, h);
    return;
  }
  if (h.path) {
    if (mode === 'line') releaseLine(h, p);
    return;
  }
  if (box) {
    const margin = h.longPress && !h.drag ? 32 : h.mouse ? 3 : 10;
    const x0 = Math.min(p.x, h.p.x) - margin,
      x1 = Math.max(p.x, h.p.x) + margin,
      y0 = Math.min(p.y, h.p.y) - margin,
      y1 = Math.max(p.y, h.p.y) + margin;
    let units = run.a.filter((a) => {
      if (!ownUnit(a)) return false;
      let v = project(a);
      v.y -= (D[a.k].air ? flightHeight(a) + 8 * actorScale(a) : 10 * actorScale(a)) * cam.z;
      // Count the inner body, not only the unit pivot or its whole shadow.
      const pad = Math.min(13, D[a.k].size * cam.z * actorScale(a) * 0.28);
      return v.x + pad >= x0 && v.y + pad >= y0 && v.x - pad <= x1 && v.y - pad <= y1;
    });
    if ((typeof touchSettings === "undefined" || touchSettings.skipMiners) && units.some(isArmy)) units = units.filter(isArmy);
    if (units.length) selectTroops(units, keys.has('Shift') || adding);
    else {
      clearMode();
      hud();
    }
    return;
  }
  if ((h.drag && !['attack', 'patrol', 'bomb'].includes(mode)) || h.button === 1) return;
  if (h.button === 2 && mode && !['attack', 'march', 'move', 'rally', 'patrol', 'bomb'].includes(mode)) {
    closeSitePlan();
    hud();
    return;
  }
  if (!h.button && !mode && inTag(p) && inTag(h.p)) return deploy();
  if (!mode && h.pressed && (!run.alive(h.pressed.id) || !run.visible(h.pressed))) return;
  const target =
    mode === 'attack'
      ? h.pressed || hitTest(p.x, p.y, !h.mouse)
      : mode
      ? hitTest(p.x, p.y, !h.mouse)
      : h.pressed;
  const preview = h.placing && plan && !previewError();
  const destination = locate(p.x, p.y);
  if (typeof mobilePoint === 'function' && mobilePoint(destination,target,preview)) return;
  usePoint(destination, target, h.button === 2, preview);
}
