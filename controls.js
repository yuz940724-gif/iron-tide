'use strict';
const points = new Map(),
  keys = new Set(),
  groups = {};
let held = null,
  pinch = null,
  pairTap = { when: 0 },
  holdTimer = 0,
  suppress = null;
function quickReset() {
  points.clear();
  keys.clear();
  clearTimeout(holdTimer);
  suppress = null;
  held = null;
  pinch = null;
  pairTap = { when: 0 };
  for (let key of Object.keys(groups)) delete groups[key];
}
function local(event, el = stage) {
  let r = el.getBoundingClientRect();
  return { x: event.clientX - r.left, y: event.clientY - r.top };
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
    const c = document.createElement('canvas');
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
  let front = null,
    depth = -Infinity,
    closest = null,
    cost = Infinity;
  for (const u of visible) {
    if (u.hp <= 0) continue;
    const p = project(u),
      d = D[u.k],
      dx = (x - p.x) / cam.z,
      dy = (y - p.y) / cam.z + (d.air ? 52 + Math.sin(run.time * 3 + u.id) * 2 : 0);
    if (Math.abs(dx) > 150 || Math.abs(dy) > 160) continue;
    const [m, f] = unitArt(u);
    if (onSprite(m, f, dx, dy)) {
      const z = u.y + (d.air ? H : d.water && !d.b ? -H : 0);
      if (z >= depth) {
        front = u;
        depth = z;
      }
    }
    const size = d.size * cam.z;
    const r = Math.max(isTouch ? 21 : 10, size * (d.b ? 0.48 : 0.52));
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
function usePoint(loc, u, force = false, onPreview = false) {
  const a = picked(),
    team = a.filter((z) => z.s === 0 && !D[z.k].b);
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
  if (mode === 'rally' && a[0]) {
    if (u?.s === 0 && D[u.k].b) return openBuilding(u);
    a[0].rally = { ...loc };
    marker(loc, '#ffa94f');
    clearMode();
    announce('已设置生产集结点');
    hud();
    return;
  }
  if (mode === 'box') {
    clearMode();
    hud();
    return;
  }
  let engineer = team.some((b) => b.k === 'engineer');
  if (team.length && u && (u.k === 'oil' || (u.s === 0 && D[u.k].b && u.hp < u.max)) && engineer) {
    run.command(team, u, 'capture', u);
    marker(u);
    clearMode();
    announce(u.k === 'oil' ? '工程师前往油井' : '工程师前往维修', 'move');
    hud();
    return;
  }
  if (u && u.s === 0 && !force && mode !== 'march') {
    if (D[u.k].b) return openBuilding(u);
    let now = performance.now(),
      twice = now - pairTap.when < 370 && pairTap.id === u.id;
    pairTap = { id: u.id, when: now };
    if (u.k === 'mcv' && sel.size === 1 && sel.has(u.id) && !keys.has('Shift')) {
      pairTap = { when: 0 };
      deploy();
      return;
    }
    if (twice && !D[u.k].b) {
      choose(run.a.filter((b) => b.k === u.k && b.s === 0 && dist(b, u) < 1050));
      return;
    }
    if (keys.has('Shift')) {
      if (sel.has(u.id)) sel.delete(u.id);
      else if (!D[u.k].b) {
        if (a[0] && D[a[0].k].b) sel.clear();
        sel.add(u.id);
      }
      hud();
      return;
    }
    choose([u]);
    if (u.k === 'miner') announce('自动采矿中 · 可点矿脉指定目标');
    else if (u.k === 'engineer') announce('点油井占领，或点受损建筑维修');
    return;
  }
  if (!team.length) {
    if (u) {
      choose([u]);
      if (u.k === 'oil') announce('派工程师占领，每秒收入增加 12');
      else if (u.s !== 0)
        announce(factions[run.p[u.s].c] + ' · ' + D[u.k].name + '  ' + Math.ceil(u.hp) + ' / ' + u.max);
    } else if (force && a[0]?.s === 0 && ['factory', 'barracks', 'airfield', 'dock'].includes(a[0].k)) {
      a[0].rally = loc;
      marker(loc);
      announce('已设置集结点');
    } else choose([]);
    return;
  }
  if (u?.k === 'oil') {
    announce('选中工程师后点油井即可占领');
    return;
  }
  let order = mode === 'march' ? 'march' : 'move',
    goal = null;
  if (u && u.s !== 0 && u.s !== NEUTRAL && mode !== 'march') {
    order = 'attack';
    goal = u;
  } else if (team.some((a) => a.k === 'miner')) {
    let ore = run.ores.find((a) => a.q > 0 && dist(loc, a) < 72 / cam.z);
    if (ore) {
      order = 'mine';
      goal = ore;
    }
  }
  run.command(team, goal || loc, order, goal);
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
stage.oncontextmenu = (e) => e.preventDefault();
stage.addEventListener('pointerdown', (e) => {
  if (paused || !run) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  sfx.unlock();
  let p = local(e);
  points.set(e.pointerId, p);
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
  held = { p, cam: { ...cam }, mouse, drag: false, select, placing, button: e.button };
});
stage.addEventListener('pointermove', (e) => {
  if (paused || !run) return;
  let p = local(e);
  if (e.pointerType === 'mouse' && !held) {
    hover = hitTest(p.x, p.y, false)?.id;
    stage.style.cursor = mode ? 'crosshair' : hover || inTag(p) ? 'pointer' : 'crosshair';
    if (mode === 'place' && plan) Object.assign(plan, locate(p.x, p.y));
  }
  if (!points.has(e.pointerId)) return;
  points.set(e.pointerId, p);
  if (pinch && points.size >= 2) {
    let z = twoPointers();
    zoomTo((z.d / pinch.d) * pinch.zoom, z.x, z.y);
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
  if (held.select) box = { ...held.p, w: dx, h: dy };
  else if (held.placing && plan) Object.assign(plan, locate(p.x, p.y));
  else {
    cam.x = held.cam.x - dx / cam.z;
    cam.y = held.cam.y - (dy * 2) / cam.z;
    bounded();
  }
});
function release(e) {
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
  let p = local(e);
  if (box) {
    const x0 = Math.min(p.x, h.p.x),
      x1 = Math.max(p.x, h.p.x),
      y0 = Math.min(p.y, h.p.y),
      y1 = Math.max(p.y, h.p.y);
    let units = run.a.filter((a) => {
      if (a.s !== 0 || D[a.k].b) return false;
      let v = project(a);
      v.y -= (D[a.k].air ? 65 : 10) * cam.z;
      return v.x >= x0 && v.y >= y0 && v.x <= x1 && v.y <= y1;
    });
    if (units.some(isArmy)) units = units.filter((a) => a.k !== 'miner' && a.k !== 'mcv');
    choose(units);
    return;
  }
  if (h.drag || h.button === 1) return;
  if (h.button === 2 && mode && mode !== 'march') {
    clearMode();
    hud();
    return;
  }
  if (!h.button && !mode && inTag(p)) return deploy();
  const target = hitTest(p.x, p.y, !h.mouse);
  const preview = h.placing && plan && !run.checkSite(0, plan.k, plan);
  usePoint(locate(p.x, p.y), target, h.button === 2, preview);
}
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
stage.addEventListener(
  'wheel',
  (e) => {
    if (!run || paused) return;
    e.preventDefault();
    let p = local(e);
    zoomTo(cam.z * Math.exp(-e.deltaY * 0.00145), p.x, p.y);
  },
  { passive: false }
);
const miniMap = $('radar');
function radarAt(e) {
  const o = local(e, miniMap);
  return {
    x: clamp((W * o.x) / miniMap.clientWidth, 10, W - 10),
    y: clamp((H * o.y) / miniMap.clientHeight, 10, H - 10),
  };
}
miniMap.oncontextmenu = (e) => e.preventDefault();
miniMap.onpointerdown = (e) => {
  if (!run || paused) return;
  const a = radarAt(e);
  if (['march', 'scan', 'nuke', 'rally'].includes(mode) || e.button === 2) {
    usePoint(a, null, true);
    return;
  }
  miniMap.setPointerCapture(e.pointerId);
  panTo(a);
};
miniMap.onpointermove = (e) => {
  if (miniMap.hasPointerCapture(e.pointerId) && !paused) panTo(radarAt(e));
};
function cardTip(card) {
  const k = card.dataset.k || card.dataset.quick,
    d = D[k],
    p = run.p[0],
    tip = $('tip'),
    r = card.getBoundingClientRect();
  const z = run.prerequisite(0, k);
  tip.innerHTML =
    '<b>' +
    d.name +
    '　$' +
    fmt(costs(p.c, k)) +
    ' · ' +
    d.time +
    ' 秒</b>' +
    d.info +
    (d.power ? ' 电力 ' + (d.power > 0 ? '+' : '') + d.power : '') +
    (z ? '<b>' + z + '</b>' : '');
  tip.hidden = false;
  tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 8, r.left - tip.offsetWidth - 9)) + 'px';
  tip.style.top = Math.max(4, Math.min(innerHeight - tip.offsetHeight - 4, r.top)) + 'px';
}
$('tray').onpointerover = (e) => {
  const c = e.target.closest('.card');
  if (c && e.pointerType === 'mouse') cardTip(c);
};
$('tray').onpointerout = (e) => {
  if (e.pointerType === 'mouse') $('tip').hidden = true;
};
// The tray and on-map options share the same queue and refund gestures.
function productionInputs(panel, selector) {
  const id = (c) => c.dataset.k || c.dataset.quick;
  panel.oncontextmenu = (e) => {
    e.preventDefault();
    const c = e.target.closest(selector);
    if (c && e.pointerType !== 'touch' && suppress !== c) giveOrder(id(c), true);
  };
  panel.onpointerdown = (e) => {
    const c = e.target.closest(selector);
    if (!c || e.button !== 0) return;
    clearTimeout(holdTimer);
    suppress = null;
    holdTimer = setTimeout(() => {
      if (!run || paused || !c.isConnected || panel.hidden) return;
      suppress = c;
      const k = id(c);
      if (run.p[0].queues[D[k].tab].some((j) => j.k === k)) giveOrder(k, true);
      else cardTip(c);
    }, 550);
  };
  function endHold() {
    clearTimeout(holdTimer);
    if (suppress) {
      const prev = suppress;
      setTimeout(() => {
        if (suppress === prev) {
          $('tip').hidden = true;
          suppress = null;
        }
      }, 900);
    }
  }
  for (const name of ['pointercancel', 'pointerup', 'pointerleave']) panel.addEventListener(name, endHold);
  panel.onclick = (e) => {
    const c = e.target.closest(selector);
    if (!c || suppress === c || paused || panel.hidden) return;
    const k = id(c);
    if (c.dataset.quick) tab = D[k].tab;
    giveOrder(k);
  };
}
productionInputs($('tray'), '.card');
productionInputs(buildingMenu, '[data-quick]');
function moveCamera(dt) {
  const amount = (dt * 610) / cam.z;
  if (keys.has('a') || keys.has('ArrowLeft')) cam.x -= amount;
  if (keys.has('d') || keys.has('ArrowRight')) cam.x += amount;
  if (keys.has('w') || keys.has('ArrowUp')) cam.y -= amount * 2;
  if (keys.has('s') || keys.has('ArrowDown')) cam.y += amount * 2;
  bounded();
}
window.addEventListener('blur', () => {
  keys.clear();
  held = pinch = box = null;
  points.clear();
});
const keyName = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
window.onkeyup = (e) => keys.delete(keyName(e));
window.onkeydown = (e) => {
  if (loading) return;
  if (e.key === 'Escape') {
    if (modal) return hideModal();
    if (run) go(mode ? 'cancel' : 'pause');
    return;
  }
  if (!run || paused || e.metaKey || e.altKey) return;
  let k = keyName(e);
  if (e.ctrlKey && !/^[1-9]$/.test(k)) return;
  if ([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  keys.add(k);
  if (e.repeat) return;
  if (/^\d$/.test(k)) {
    if (e.ctrlKey) {
      e.preventDefault();
      groups[k] = [...sel];
      announce('已记录编队 ' + k);
    } else if (groups[k])
      choose(
        run.a.filter((a) => groups[k].includes(a.id)),
        true
      );
    return;
  }
  let action = {
    ' ': 'home',
    q: 'all',
    x: 'stop',
    m: 'march',
    p: 'pause',
    b: 'deploy',
    t: 'tree',
    '=': 'plus',
    '-': 'minus',
  }[k];
  if (action) go(action);
};
