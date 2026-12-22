'use strict';
function local(event, el = stage) {
  let r = el.getBoundingClientRect();
  return { x: event.clientX - r.left, y: event.clientY - r.top };
}
// A touch may reveal buttons under the finger before its synthetic click arrives.
// Block only the click belonging to this map gesture. A new press clears the guard.
let mapRelease = null;
document.addEventListener(
  'pointerdown',
  () => {
    mapRelease = null;
  },
  true
);
stage.addEventListener(
  'pointerup',
  (e) => {
    if (e.pointerType !== 'mouse') mapRelease = { x: e.clientX, y: e.clientY, at: performance.now() };
  },
  true
);
document.addEventListener(
  'click',
  (e) => {
    if (!mapRelease || !e.detail) return;
    const tap = mapRelease;
    mapRelease = null;
    if (performance.now() - tap.at < 700 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 18) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true
);
stage.oncontextmenu = (e) => e.preventDefault();
stage.addEventListener('pointerdown', (e) => {
  if (!run || paused) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  fieldDown(e, local(e));
});
stage.addEventListener('pointermove', (e) => fieldMove(e, local(e)));
function release(e) {
  fieldUp(e, local(e));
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
  const r = miniMap.getBoundingClientRect();
  return {
    x: clamp((W * (e.clientX - r.left)) / r.width, 10, W - 10),
    y: clamp((H * (e.clientY - r.top)) / r.height, 10, H - 10),
  };
}
// Make the radar an explicit tap target. Otherwise mobile browsers can
// redirect a corner tap to the nearby enemy locator before pointerdown.
miniMap.onclick = (e) => e.stopPropagation();
miniMap.oncontextmenu = (e) => e.preventDefault();
miniMap.onpointerdown = (e) => {
  if (!run || paused) return;
  const a = radarAt(e);
  if (['march', 'move', 'scan', 'nuke', 'rally', 'patrol', 'bomb'].includes(mode) || e.button === 2) {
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
  const z = productionHint(k, selectedAirfield());
  tip.innerHTML =
    '<b>' +
    d.name +
    '　$' +
    fmt(costs(p.c, k)) +
    ' · ' +
    d.time +
    ' 秒</b>' +
    d.info +
    (d.damage
      ? '<b>' + weaponText(p, k) + (k === 'jet' ? ' · 每架 1 枚' : ' · 间隔 ' + d.rate + ' 秒') + '</b>'
      : '') +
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
      const fieldId = D[k].air && selectedAirfield();
      if (run.p[0].queues[D[k].tab].some((j) => j.k === k && (!fieldId || j.sourceId === fieldId)))
        giveOrder(k, true);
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
window.addEventListener('blur', resetFieldInput);
const keyName = (e) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
window.onkeyup = (e) => keys.delete(keyName(e));
window.onkeydown = (e) => {
  if (loading) return;
  if (e.key === 'Escape') {
    if (commandRing) return resetFieldInput();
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
      rememberSquad(Number(k));
    } else if (groups[k]) recallSquad(Number(k), true);
    return;
  }
  let action = {
    ' ': 'home',
    q: 'all',
    v: 'overview',
    x: 'stop',
    c: 'attack',
    m: 'march',
    z: 'line',
    f: 'move',
    h: 'hold',
    r: 'rally',
    g: 'patrol',
    j: 'bomb',
    l: 'return',
    e: 'screen',
    p: 'pause',
    b: 'deploy',
    t: 'tree',
    '=': 'plus',
    '-': 'minus',
  }[k];
  if (action) go(action);
};
