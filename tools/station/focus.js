// Compact faces sit inside full-size, non-overlapping touch targets.
// Keep the same targets for keyboard-free browser and native host input.
function button(id, label, x, y, w, h, kind = '', size = 14, icon = '') {
  const hot = kind === 'primary',
    on = kind === 'on',
    alarm = kind === 'alert',
    off = kind === 'off';
  const pressed = [...presses.values()].some((p) => p.r?.id === id);
  const foreground = pressed || hot ? '#09191e' : on ? mint : alarm ? '#ffb39c' : off ? muted : ink;
  const fill = pressed ? mint : hot ? amber : on ? '#0b3640ed' : alarm ? '#4c1d1df7' : '#071d28eb';
  const edgeColor = hot ? '#ffde89' : on ? '#56cdb3' : alarm ? '#ff8066' : off ? rim : '#61818c';
  const face = Math.min(h - 4, sheet ? (hot ? 43 : 39) : hot ? 37 : 34);
  const top = y + (h - face) / 2;
  const inset = w >= 110 ? 3 : w >= 60 ? 2 : 1;
  plate(x + inset, top, w - inset * 2, face, fill, edgeColor, 5);
  const textSize = size > 20 ? 20 : Math.min(size, sheet ? (hot ? 15 : 14) : 13);
  const symbol = icon || (w >= 85 ? commandIcons[id] : '');
  const textWidth = Array.from(label).reduce((n, c) => n + (c.charCodeAt(0) < 128 ? 0.57 : 1), 0) * textSize;
  const withIcon = symbol && skin && w >= textWidth + 29;
  const cx = x + w / 2,
    cy = y + h / 2;
  if (withIcon) glyph(symbol, cx - (textWidth + 21) / 2, cy - 8, 16, hot || pressed ? 1 : on ? 3 : 0);
  words(
    label,
    cx + (withIcon ? 10 : 0),
    cy + 0.5,
    textSize,
    foreground,
    'center',
    w - (withIcon ? 32 : 10),
    true,
  );
  if (id && !off) spot(id, x, y, w, h);
}

let focusBattle = false;
function inFocus() {
  return focusBattle && !sheet && !drawer && !mode;
}
function closeProduction() {
  if (drawer) toastUntil = 0;
  drawer = false;
  chosenUnit = drawerType = '';
  repeatOrder = 1;
  operationPage = cardPage = 0;
  lastBuild = null;
}
function toggleFocus() {
  focusBattle = !focusBattle;
  if (focusBattle) {
    closeProduction();
    adding = false;
    quickOrders = peekQueue = false;
    toastUntil = 0;
  }
  syncTracking();
  if (tracking.locked) moveCamera(0, true);
  lastMini = lastFog = -100;
  hud();
}
// Preserve contextual actions without leaving a full command deck in view.
// Tapping the battlefield, the command ring and box selection stay live.
function focusOrders(list) {
  const a = list[0],
    team = list.filter(ownUnit);
  if (a?.s === 0 && D[a.k].b) {
    if (a.k === 'hq' || producer(a)) return ['facility', a.k === 'hq' ? '建造' : '生产', 'build'];
    if (a.k === 'lab') return ['research', '研究', 'tree'];
  }
  if (!team.length) return recallable() ? ['army', '全军', 'troop'] : ['home', '基地', 'base'];
  if (team.length === 1 && a.k === 'mcv') return ['deploy', '展开基地', 'base'];
  if (team.every(isFixedWing))
    return team.some((u) => u.k === 'jet') ? ['bomb', '轰炸', 'strike'] : ['patrol', '巡逻', 'patrol'];
  if (team.every(isFieldSupport)) return ['followUnit', '护送', 'repair'];
  if (team.every((u) => u.k === 'miner')) return ['mining', '采矿', 'funds'];
  if (sessionDrill && !completed && canDeployLine(team)) return ['line', '布阵', 'troop'];
  return team.some(isArmy) ? ['advance', '推进', 'forward'] : ['move', '移动', 'forward'];
}
// The same live radar texture and player ledger are used in both views.
// A small drawn face still has a 44-unit hit area for tapping or holding.
function focusStatus(d, p) {
  const { x, y, w } = d;
  const stacked = w < 213;
  const pauseW = w < 277 ? 44 : 50,
    expandW = w < 277 ? 50 : 66;
  const buttons = stacked ? expandW : pauseW + expandW + 2;
  const space = Math.min(154, w - buttons - 5);
  const mapW = clamp(Math.round(space * 0.4), 44, 61),
    sx = x + mapW + 3,
    readoutW = space - mapW - 3;
  const alarm = activeDanger();
  plate(x, y, mapW, 44, seaGlass, alarm ? '#ff9176' : edge, 5);
  ui.drawImage(radarCanvas, x + 2, y + 2, mapW - 4, 40);
  spot('radar', x, y, mapW, 44);
  if (alarm) {
    // Keep attacks legible even when individual blips are only a pixel.
    const mx = x + clamp((mapW * danger.x) / W, 6, mapW - 6);
    const my = y + clamp((44 * danger.y) / H, 6, 38);
    ui.save();
    ui.beginPath();
    ui.arc(mx, my, 4, 0, Math.PI * 2);
    ui.fillStyle = '#f34932';
    ui.fill();
    ui.lineWidth = 1.5;
    ui.strokeStyle = '#fff1b3';
    ui.stroke();
    ui.restore();
    if (!onScreen(danger)) {
      const beside = w >= space + buttons + 108;
      const title = danger.k === 'hq' ? '基地' : shortUnitName(danger.k);
      button(
        'danger',
        title + '遇袭',
        beside ? sx + readoutW + 5 : x,
        beside ? y : y + 46,
        96,
        44,
        'alert',
        12,
      );
    }
  }
  const outage = !statPower(p) && (p.use > 0 || p.hadPower);
  const waiting = p.pendingLoad > 0;
  const load = p.out ? p.use / p.out : 0;
  const label = outage ? '停电' : waiting ? '缺电' : !p.out ? (p.owned.hq ? '待供电' : '待展开') : '';
  const tint = outage ? '#ffad94' : waiting || load > 0.85 ? gold : p.out ? mint : muted;
  plate(sx, y, readoutW, 44, outage ? '#481b1afa' : seaGlass, outage ? '#ff8366' : waiting ? gold : rim, 5);
  const margin = readoutW < 75 ? 3 : 5,
    icon = readoutW < 75 ? 12 : 14;
  glyph('funds', sx + margin, y + 5, icon, 2);
  glyph('power', sx + margin, y + 22, icon, statPower(p) && !waiting ? 3 : 2);
  const tx = sx + margin + icon + 3,
    textW = sx + readoutW - margin - tx;
  words(fmt(p.money), tx, y + 12, 13, gold, 'left', textW, true);
  const balance = p.use + '/' + p.out;
  const power = label && (outage || waiting || textW >= 62) ? label + ' ' + balance : balance;
  words(power, tx, y + 29, 12, tint, 'left', textW, true);
  bar(sx + margin, y + 38, readoutW - 2 * margin, outage ? 1 : load, tint);
  spot('grid', sx, y, readoutW, 44);
  button(
    'tactical',
    commandPause ? '继续' : '暂停',
    x + w - (stacked ? pauseW : buttons),
    y,
    pauseW,
    44,
    commandPause ? 'primary' : '',
  );
  button('focusView', '展开', x + w - expandW, y + (stacked ? 46 : 0), expandW, 44, 'on', 13, 'full');
}
function focusOverlay(d, list) {
  const { x, y, w, h } = d,
    right = x + w;
  const p = run.p[0],
    a = list[0];
  focusStatus(d, p);
  const footer = y + h - 45;
  const [id, title, icon] = focusOrders(list);
  const width = id === 'deploy' ? 94 : 74;
  // Keep a one-tap route home when the tracked squad has left the base.
  if (!sessionDrill && p.owned.hq && id !== 'home' && !(a?.s === 0 && a.k === 'hq')) {
    const room = w - width - 94;
    if (room >= 44) button('home', '基地', x, footer, Math.min(68, room), 44, '', 13, 'base');
  }
  button(id, title, right - width, footer, width, 44, 'primary', 13, icon);
  const watched = tracking.watching.some(ownUnit);
  if (watched) {
    const left = right - width - 88;
    button(
      'camera',
      tracking.locked ? '跟随中' : '跟随',
      left,
      footer,
      86,
      44,
      tracking.locked ? 'on' : '',
      13,
      'aim',
    );
  } else if (id !== 'army' && recallable()) {
    button('front', '回前线', right - width - 88, footer, 86, 44, 'on', 13, 'troop');
  }
  // Keep only one short line for critical feedback and close-up readouts.
  const note =
    nowMs() < toastUntil && screenMessage
      ? screenMessage
      : a && inspectHUD(a)
        ? shortUnitName(a.k) +
          '  ' +
          Math.ceil(a.hp) +
          '/' +
          a.max +
          (isFixedWing(a) ? '  ' + flightStatus(a) : '')
        : '';
  if (note) {
    const size = Math.min(w, Math.max(105, note.length * 13 + 25));
    const tx = x + (w - size) / 2,
      ty = footer - 31;
    plate(tx, ty, size, 27, '#061e26d5', '', 4);
    words(note, tx + size / 2, ty + 14, 12, ink, 'center', size - 14, true);
  }
}
