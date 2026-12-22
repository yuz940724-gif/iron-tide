'use strict';
// One live control surface is shared by WeChat and the mobile web player.
// Field coordinates stay in screen space. Only interactive controls consume taps.
const seaGlass = '#081d29f4',
  mint = '#6af9c3',
  edge = '#7a9ca9',
  amber = '#ffbf2d';
const touchSettings = { wide: true, skipMiners: true, economy: false, ...storage.get('touch', {}) };
let skin,
  squadArt,
  endArt,
  interfaceBounds = [],
  drawer = false,
  peekQueue = false,
  quickOrders = false,
  chosenUnit = '',
  observedSelection = '',
  menuPick = '',
  waitingStrike = null,
  cardPages = 1,
  operationPages = 1,
  drawerType = '',
  quickCard = 0,
  aimDrag = null;
const infantryTiles = ['rifle', 'rocket', 'engineer', 'medic'];
const previewTiles = [
  'volley',
  'jet',
  'heavy',
  'ship',
  'radar',
  'power',
  'refinery',
  'barracks',
  'factory',
  'airfield',
  'lab',
  'dock',
];
function resetMobile() {
  drawer = peekQueue = quickOrders = false;
  observedSelection = chosenUnit = drawerType = menuPick = '';
  waitingStrike = aimDrag = null;
  quickCard = 0;
}
function skinPart(sx, sy, sw0, sh0, x, y, w, h) {
  if (skin) ui.drawImage(skin, sx, sy, sw0, sh0, x, y, w, h);
}
function glyph(k, x, y, size, tint = 0) {
  const index = iconNames.indexOf(k);
  if (index < 0 || !skin) return;
  skinPart(index * 52, tint * 52, 52, 52, x, y, size, size);
}
function nationMark(i, x, y, w) {
  skinPart(i * 76, 209, 72, 48, x, y, w, (w * 2) / 3);
}
function portraitTile(k, x, y, w, h) {
  const i = infantryTiles.indexOf(k);
  if (i !== -1 && squadArt) {
    const s = Math.min(w, h * 1.18),
      src = squadArt.width / 4;
    ui.drawImage(
      squadArt,
      src * i,
      squadArt.height * 0.17,
      src,
      src * 0.8,
      x + (w - s) / 2,
      y + h - 0.8 * s,
      s,
      0.8 * s
    );
    return true;
  }
  const j = previewTiles.indexOf(k);
  if (skin && j !== -1) {
    const s = Math.min(w, 1.4 * h);
    skinPart(j * 150, 260, 150, 104, x + (w - s) / 2, y + (h - s * 0.6933) / 2, s, s * 0.6933);
    return true;
  }
  return false;
}
// Clipped corners and a single highlight edge keep small commands distinct on bright terrain.
function plate(x, y, w, h, fill = seaGlass, border = edge, notch = 7) {
  const d = Math.min(notch, h / 4, w / 4);
  ui.beginPath();
  ui.moveTo(x + d, y);
  ui.lineTo(x + w - d, y);
  ui.lineTo(x + w, y + d);
  ui.lineTo(x + w, y + h - d);
  ui.lineTo(x + w - d, y + h);
  ui.lineTo(x + d, y + h);
  ui.lineTo(x, y + h - d);
  ui.lineTo(x, y + d);
  ui.closePath();
  ui.fillStyle = fill;
  ui.fill();
  if (border) {
    ui.strokeStyle = border;
    ui.lineWidth = 1;
    ui.stroke();
  }
}
const commandIcons = {
  home: 'base',
  focus: 'aim',
  box: 'box',
  tab0: 'build',
  tab1: 'shield',
  deck: 'troop',
  attack: 'aim',
  move: 'target',
  hold: 'shield',
  march: 'forward',
  deploy: 'full',
  assign: 'troop',
  line: 'troop',
  stop: 'stop',
  rally: 'flag',
  cancel: 'close',
  place: 'ok',
  followUnit: 'forward',
  patrol: 'patrol',
  return: 'return',
  bomb: 'strike',
  strikeConfirm: 'aim',
  sites: 'target',
  ready: 'ok',
  all: 'troop',
  screen: 'full',
  generator: 'power',
  mining: 'target',
  mineReturn: 'left',
  start: 'forward',
  again: 'forward',
  train: 'infantry',
  hangar: 'return',
  airLocate: 'aim',
  previewQueue: 'build',
  view: 'aim',
  screenAttack: 'aim',
  research: 'tree',
  repair: 'repair',
};
function button(id, label, x, y, w, h, kind = '', size = 14, icon = '') {
  const hot = kind === 'primary',
    on = kind === 'on',
    off = kind === 'off',
    alert = kind === 'alert';
  const color = hot ? '#111820' : on ? mint : off ? '#98a9b3' : alert ? '#ffbcab' : ink;
  const fill = hot ? amber : on ? '#0c3943fa' : off ? '#0f2029ed' : alert ? '#4c1d1df7' : seaGlass;
  plate(x, y + 2, w, h, '#02101ace', '');
  plate(x, y, w, h, fill, hot ? '#ffedaa' : on ? mint : off ? rim : alert ? '#ff8066' : edge);
  if (hot) {
    rect(x + 8, y + 1, w - 16, 2, '#ffdf79', '', 0);
    rect(x + 7, y + h - 4, w - 14, 3, '#e89415', '', 0);
  }
  const symbol = icon || (h >= 39 && w >= 85 ? commandIcons[id] : '');
  const g = symbol && skin ? Math.min(25, h * 0.53) : 0;
  const gap = g && label ? Math.min(7, w * 0.055) : 0;
  const tw = label
    ? Math.min(
        w - g - gap - 12,
        Array.from(label).reduce((n, a) => n + (/^[\x00-\x7f]$/.test(a) ? 0.59 : 1), 0) * size
      )
    : 0;
  const l = x + (w - tw - gap - g) / 2;
  if (g) glyph(symbol, l, y + (h - g) / 2, g, hot ? 1 : on ? 3 : 0);
  if (label)
    words(label, l + g + gap + tw / 2, y + h / 2 + 1, size, color, 'center', Math.max(tw + 2, 4), true);
  if (id && !off) spot(id, x, y, w, h);
}
function blockTouches(x, y, w, h) {
  spot('surface', x, y, w, h);
}
function dimensions() {
  const left = safeX + 10,
    right = sw - rightGap - 10,
    top = safeTop + 7;
  const foot = sh - safeBottom - 12;
  const h = clamp(sh * 0.124, 43, 58);
  return { left, right, top, foot, w: right - left, h, y: foot - h };
}
const countNames = ['1 对 1', '三国混战', '四国混战'];
function lobbyScreen() {
  const { left, right, top, foot, w } = dimensions();
  const avail = foot - top,
    z = clamp(Math.min(w / 820, avail / 360), 0.78, 1.32);
  const width = Math.min(w * 0.56, Math.max(300, Math.min(w * 0.465, 490 * z)));
  const split = right - width;
  const x = split + 14,
    bw = width - 28,
    bottom = foot;
  coverCrop(cover, 0, 0, sw, sh);
  shade(0, 0, sw, sh * 0.47, 'rgba(4,12,18,.76)', 'rgba(4,15,26,0)');
  const titleY = top + 32 * z;
  stamp(left + 8, titleY - 17 * z, 1.18 * z);
  words('钢铁潮汐', left + 52 * z, titleY, 43 * z, ink, 'left', split - left - 58 * z, true);
  words('I R O N    T I D E', left + 54 * z, titleY + 33 * z, 13 * z, gold, 'left', 155 * z, true);
  button('help', '手册', left, bottom - 40, 76, 40, '', 14, 'book');
  button(
    'sound',
    volume.effects || volume.music ? '声音' : '静音',
    left + 84,
    bottom - 40,
    76,
    40,
    '',
    14,
    'sound'
  );
  if (wx.toggleFullScreen && split - left > 236)
    button('full', '', left + 168, bottom - 40, 44, 40, '', 15, 'full');
  const headerH = Math.max(42, Math.min(avail * 0.14, 65), capsuleX < right ? capsuleBottom - top + 2 : 0);
  const y = top + headerH,
    bh = clamp(avail * 0.15, 42, 64),
    gap = clamp(avail * 0.022, 5, 12);
  const choiceH = clamp(avail * 0.12, 35, 52),
    lineH = clamp(avail * 0.127, 36, 54);
  const cy = bottom - gap - bh - choiceH - gap,
    mapY = y + choiceH + lineH;
  const mh = cy - gap - mapY;
  plate(split, top, width, avail, '#091a27f2', '#94aebe', 13);
  glyph('aim', x, top + (headerH - 26) / 2, 26);
  words('遭遇战', x + 34, top + headerH / 2, 23 * z, ink, 'left', Math.min(140, capsuleX - x - 40), true);
  const cell = (bw - 12) / 4;
  factions.forEach((label, i) => {
    const xx = x + (cell + 4) * i,
      active = i === opt.country;
    plate(xx, y, cell, choiceH, active ? '#12404b' : '#112836', active ? mint : '#405866', 4);
    if (active) rect(xx + 5, y + choiceH - 3, cell - 10, 2, mint, '', 0);
    const f = Math.min(cell * 0.32, 30);
    nationMark(i, xx + cell * 0.1, y + choiceH / 2 - f / 3, f);
    words(label, xx + cell * 0.67, y + choiceH / 2 + 1, 17 * z, ink, 'center', cell * 0.49, true);
    spot('country' + i, xx, y, cell, choiceH);
  });
  const spec = doctrine(opt.country).special,
    lineY = y + choiceH;
  showIcon(spec, x, lineY, 57, lineH);
  words(D[spec].name, x + 61, lineY + lineH / 2, 17 * z, ink, 'left', bw - 155, true);
  button('tree', '科技树', x + bw - 86, lineY + 3, 86, lineH - 6, 'on', 14, 'tree');
  if (mh > 0) {
    coverCrop(thumbs[opt.map + 3], x, mapY, bw, mh);
    shade(x, mapY, bw, mh, '#00000010', '#07171de3');
    rect(x, mapY, bw, mh, '', edge, 0);
    for (const [id, dx, dir] of [
      ['prevMap', 1, 'left'],
      ['nextMap', bw - 40, 'right'],
    ]) {
      glyph(dir, x + dx + 6, mapY + mh / 2 - 14, 28);
      spot(id, x + dx, mapY, 39, mh);
    }
    words(maps[opt.map], x + 45, mapY + mh - Math.min(21, mh / 2), 19 * z, ink, 'left', bw - 88, true);
    spot('nextMap', x + 41, mapY, bw - 82, mh);
  }
  const half = (bw - gap) / 2;
  for (const [i, label, id] of [
    [0, countNames[opt.size - 2], 'size'],
    [1, diffNames[opt.diff], 'diff'],
  ]) {
    const bx = x + i * (half + gap);
    plate(bx, cy, half, choiceH, '#102531', '#526f80', 4);
    words(label, bx + half * 0.44, cy + choiceH / 2, 16 * z, ink, 'center', half - 33, true);
    glyph('right', bx + half - 26, cy + choiceH / 2 - 9, 18);
    spot('pick/' + id, bx, cy, half, choiceH);
  }
  const by = bottom - bh - gap * 0.5;
  if (resumeSave) {
    button('resume', '继续 ' + clock(resumeSave.match.time), x, by, bw * 0.52, bh, 'on', 16);
    button('start', '新战局', x + bw * 0.52 + 8, by, bw * 0.48 - 8, bh, 'primary', 17);
  } else button('start', '开始作战', x, by, bw, bh, 'primary', 21 * z);
  if (menuPick) {
    targets = [];
    blockTouches(0, 0, sw, sh);
    const size = menuPick === 'size',
      bx = size ? x : x + half + gap;
    const choices = size ? countNames : diffNames;
    choices.forEach((a, i) =>
      button(
        menuPick + (size ? i + 2 : i),
        a,
        bx,
        cy - (2 - i) * (choiceH + 3),
        half,
        choiceH,
        opt[menuPick] === (size ? i + 2 : i) ? 'on' : '',
        15
      )
    );
  }
}

function reopenFacility() {
  observedSelection = '';
}
function syncMobile(list) {
  const key = list.map((a) => a.id + a.k).join('/');
  if (key !== observedSelection) {
    observedSelection = key;
    quickOrders = peekQueue = false;
    cardPage = operationPage = 0;
    chosenUnit = drawerType = '';
    const b = list[0];
    drawer = !!(
      b?.s === 0 &&
      D[b.k].b &&
      (producer(b) || b.k === 'hq' || (buildingId && facilityOptions(b).length))
    );
    if (drawer && b.k === 'airfield') drawerType = 'slots';
    if (drawer && producer(b) && !buildingId) {
      buildingId = b.id;
      tab = productionTabs[b.k];
    }
  }
  if (mode) {
    drawer = quickOrders = peekQueue = false;
  }
  if (mode !== 'bomb') waitingStrike = null;
  else if (waitingStrike) {
    const target = waitingStrike.target;
    if (target && target.hp > 0 && run.visible(target)) {
      waitingStrike.loc = { x: target.x, y: target.y };
    } else waitingStrike.target = null;
    bombPreview = waitingStrike.loc;
  }
  if (!projects(run.p[0]).length) peekQueue = false;
}
function statusStrip(d) {
  const { left, top, w } = d,
    player = run.p[0],
    tight = w < 660;
  const mw = Math.round(clamp(Math.min(w * 0.15, sh * 0.32), 78, 161)),
    mh = Math.round(mw * 0.61);
  plate(left, top, mw, mh, seaGlass, '#9abbbd', 6);
  ui.drawImage(radarCanvas, left + 2, top + 2, mw - 4, mh - 4);
  spot('radar', left, top, mw, mh);
  const tx = left + mw + 7,
    room = capsuleX - tx - 8;
  const f = clamp(Math.min(room / 410, sh / 390), 0.8, 1.2),
    th = Math.round(37 * f);
  const pauseW = 39 * f,
    wide = room > 397,
    a = Math.min(317 * f, room - pauseW - 7);
  plate(tx, top, a, th);
  blockTouches(tx, top, a, th);
  glyph('funds', tx + 6, top + th / 2 - 10 * f, 20 * f, 2);
  words(fmt(player.money), tx + 29 * f, top + th / 2 + 1, 16 * f, '#ffd062', 'left', a * 0.32 - 30 * f, true);
  glyph('power', tx + a * 0.33, top + th / 2 - 9 * f, 18 * f, statPower(player) ? 3 : 2);
  words(
    player.use + '/' + player.out,
    tx + a * 0.33 + 20 * f,
    top + th / 2 + 1,
    15 * f,
    statPower(player) ? mint : '#ff9582',
    'left',
    a * 0.35 - 22 * f,
    true
  );
  const speedW = Math.min(47 * f, a * 0.14);
  words(clock(run.time), tx + a * 0.76, top + th / 2 + 1, 14 * f, ink, 'center', a * 0.16, true);
  button('speed', SPEEDS[pace] + '×', tx + a - speedW, top, speedW, th, '', 14 * f);
  button('pause', skin ? '' : '暂停', tx + a + 6, top, pauseW, th, '', 13, 'pause');
  const rowX = tx + a + pauseW + 12,
    extra = room - (rowX - tx),
    mapW = 40 * f;
  if (extra > mapW) button('map', '全图', rowX, top, mapW, th, '', 13);
  if (extra > mapW + 63 || commandPause) {
    const moved = extra <= mapW + 63;
    button(
      'tactical',
      commandPause ? '继续' : '战术',
      moved ? tx : rowX + mapW + 6,
      moved ? top + th + 5 : top,
      56,
      th,
      commandPause ? 'primary' : '',
      13
    );
  }
  const urgency = run.nextRaid(),
    countdown = urgency && Math.ceil(urgency.departure - run.time);
  let warning = !statPower(player)
    ? '电力不足'
    : urgency && countdown <= 30
    ? '敌军集结 ' + clock(Math.max(0, countdown))
    : '';
  const gain = incomePulses.get('hud');
  if (!warning && waitingStrike) warning = '可重选落点';
  if (!warning && gain && nowMs() - gain.at < 900) warning = gain.text;
  if (!warning && !player.raids && urgency && !mode && !drawer && player.owned.hq && !picked().some(ownUnit))
    warning = '首波出兵 ' + clock(Math.max(0, countdown));
  if (!warning && mode && !plan) warning = modeTitles[mode];
  if (run.opt.drill && commandPause && !mode && !commandRing)
    warning = picked().some(a => a.order?.slot?.post) ? '点「继续」看部队就位' : '练习 · 点布阵画线，长按开轮盘';
  if (warning && !held && !peekQueue) {
    const bx = tx + (commandPause && extra < mapW + 63 ? 63 : 0),
      bw = Math.min(a, Math.max(78, warning.length * 13 + 21));
    plate(bx, top + th + 6, bw, 25, seaGlass, '#68848d', 4);
    words(
      warning,
      bx + bw / 2,
      top + th + 19,
      13,
      statPower(player) ? mint : '#ff937f',
      'center',
      bw - 9,
      true
    );
  }
  const sy = top + mh + 6;
  if (!drawer && !mode) {
    const list = projects(player);
    if (list.length) queueStatus(d, sy, mw, list);
    if (!peekQueue && activeDanger())
      button(
        'danger',
        shortUnitName(danger.k) + '遇袭',
        left,
        sy + (list.length ? 48 : 0),
        mw,
        37,
        'alert',
        14
      );
  }
}
function queueStatus(d, y, w, jobs) {
  const x = d.left,
    head = jobs.find((j) => j.left <= 0 && !j.site) || jobs.find((j) => !j.site) || jobs[0];
  const title = (j) =>
    !j.left && !j.site
      ? '待放置'
      : j.site && j !== run.p[0].queues[D[j.k].tab][0]
      ? '已选址'
      : buildingJobHint(j, j === run.p[0].queues[D[j.k].tab][0], 1);
  if (!peekQueue) {
    const width = Math.max(w, 132);
    plate(x, y, width, 40);
    showIcon(head.k, x + 4, y + 3, 34, 33);
    words(
      buildName(head.k) + ' ' + title(head),
      x + 40,
      y + 16,
      13,
      head.site ? ink : gold,
      'left',
      width - 45,
      true
    );
    bar(x + 40, y + 28, width - 49, 1 - head.left / D[head.k].time, mint);
    spot('queue', x, y, width, 40);
    return;
  }
  const obscures = picked().some((a) => {
    const v = project(a);
    return ownUnit(a) && v.x < x + d.w * 0.27 && v.y > y - 24 && v.y < d.y + 12;
  });
  const pw = obscures ? clamp(d.w * 0.18, 147, 172) : clamp(d.w * 0.233, 172, 243),
    h = Math.min(265, d.y - y - 9);
  const n = Math.min(jobs.length, h < 179 ? 2 : 3),
    line = clamp((h - 78) / n, 26, 35);
  const photo = h - 70 - line * n;
  plate(x, y, pw, h, seaGlass, edge, 8);
  blockTouches(x, y, pw, h);
  words('基地队列', x + 9, y + 17, 15, ink, 'left', 80, true);
  words(jobs.length + ' 项', x + pw - 44, y + 17, 13, mint, 'right', 50, true);
  glyph('close', x + pw - 29, y + 7, 19);
  spot('queue', x, y, pw, 34);
  if (photo > 27) baseView(x + 5, y + 34, pw - 10, photo - 2, jobs);
  const page = quickCard % Math.ceil(jobs.length / n);
  jobs.slice(n * page, n * (page + 1)).forEach((job, index) => {
    const bx = x + 33,
      by = y + 34 + photo + line * index;
    showIcon(job.k, x + 5, by, 26, line - 3);
    words(buildName(job.k), bx, by + line / 2, 13, ink, 'left', pw * 0.43, true);
    words(title(job), x + pw - 7, by + line / 2, 12, job.site ? mint : gold, 'right', pw * 0.39, true);
    if (job === run.p[0].queues[D[job.k].tab][0]) bar(bx, by + line - 3, pw - 46, 1 - job.left / D[job.k].time);
    spot('site/' + jobs.indexOf(job), x, by, pw, line);
    targets[targets.length - 1].job = job;
  });
  if (jobs.length > n) button('nextQueue', '下页', x + 4, y + h - 34, 51, 31, '', 12);
  const margin = jobs.length > n ? 60 : 4;
  button('previewQueue', '追加建造', x + margin, y + h - 34, pw - margin - 4, 31, 'on', 14);
}
function baseView(x, y, w, h, jobs) {
  const b = base();
  if (!b) return;
  const cx = x + w / 2,
    cy = y + h * 0.5,
    z = Math.min(w / 1000, h / 450);
  ui.save();
  ui.beginPath();
  ui.rect(x, y, w, h);
  ui.clip();
  const bg = thumbs[run.opt.map + 3];
  if (bg)
    ui.drawImage(
      bg,
      clamp(b.x / W - 0.08, 0, 0.84) * bg.width,
      clamp(b.y / H - 0.08, 0, 0.84) * bg.height,
      bg.width * 0.16,
      bg.height * 0.16,
      x,
      y,
      w,
      h
    );
  function put(s, k, planned) {
    const a = cx + (s.x - b.x) * z,
      v = cy + (s.y - b.y) * z * 0.5,
      scale = Math.max(15, D[k].size * z * 1.25);
    if (a < x - 9 || a > x + w + 9 || v < y - 10 || v > y + h + 10) return;
    if (planned) {
      ui.globalAlpha = 0.69;
      rect(a - scale / 2, v - scale * 0.34, scale, scale * 0.68, '#1dc69b80', mint, 3);
    }
    showIcon(k, a - scale / 2, v - scale * 0.58, scale, scale * 0.83);
    ui.globalAlpha = 1;
  }
  for (const unit of run.a) if (unit.s === 0 && D[unit.k].b && unit.hp > 0) put(unit, unit.k, false);
  for (const job of jobs) if (job.site) put(job.site, job.k, true);
  ui.restore();
}
function orderTiles(d) {
  const p = run.p[0],
    facility = buildingId ? run.alive(buildingId) : null;
  const constructing = tab < 2,
    roster = tab === ARMY_TAB;
  const slots = drawerType === 'slots' && facility?.k === 'airfield';
  let keys = roster
    ? [...new Set(run.a.filter(ownUnit).map((b) => b.k))]
    : (facility && producer(facility)
        ? facilityOptions(facility)
        : entries.filter(
            (o) =>
              o.tab === tab &&
              (seaAvailable() || !o.water) &&
              (o.exclusive === undefined || o.exclusive === p.c)
          )
      ).map((o) => o.id);
  if (facility?.k === 'refinery' && tab === 0) keys = ['miner', 'refinery', 'factory', 'power'];
  const { left: x, w, foot } = d,
    small = w < 670,
    hh = clamp(sh * 0.1, 34, 48),
    bh = clamp(sh * 0.185, 56, 84);
  const y = foot - bh - hh - 9,
    by = y + hh + 4;
  trayBox = { x, y, w, h: bh + hh + 9 };
  plate(x - 4, y, w + 8, hh + bh + 10, seaGlass, edge, 9);
  blockTouches(x - 4, y, w + 8, hh + bh + 10);
  const cap = small ? 3 : 4,
    amount = clamp(Math.floor((w - 145) / 111), 3, cap);
  const stamp = [tab, buildingId, amount, drawerType].join('/');
  cardPages = Math.max(1, Math.ceil(keys.length / amount));
  if (cardStamp !== stamp) {
    cardPage = 0;
    chosenUnit = '';
    cardStamp = stamp;
  }
  cardPage = Math.min(cardPage, cardPages - 1);
  const actionW = small ? 117 : Math.min(160, w * 0.19),
    end = x + w - actionW;
  const top = y + 3,
    topH = hh - 3;
  button('dismiss', '', x + w - 43, top, 40, topH, '', 14, 'close');
  if (slots) {
    const airplanes = run.a.filter((u) => ownUnit(u) && u.homeId === facility.id);
    const info = run.airfieldSlots(facility);
    words('前线机场', x + 8, top + topH / 2, 17, ink, 'left', 100, true);
    words(
      '机位 ' + (AIRFIELD_CAP - info.free) + '/' + AIRFIELD_CAP,
      x + 120,
      top + topH / 2,
      15,
      mint,
      'left',
      94,
      true
    );
    button('hangarBuild', '生产战机', x + w - 162, top, 110, topH, 'on', 14);
    const cw = (w - actionW - 12) / 4;
    for (let i = 0; i < AIRFIELD_CAP; i++) {
      const unit = airplanes[i],
        xx = x + i * cw;
      const reserved = i < airplanes.length + info.queued;
      plate(xx, by, cw - 5, bh, unit ? '#133343' : '#0b1a26', unit ? edge : rim);
      if (unit) showIcon(unit.k, xx + 4, by + 4, (cw - 10) * 0.44, bh - 6);
      const center = unit ? xx + cw * 0.69 : xx + cw * 0.5;
      words(
        unit ? shortUnitName(unit.k) : reserved ? '制造中' : '空机位',
        center,
        by + bh * (unit ? 0.32 : 0.5),
        15,
        ink,
        'center',
        unit ? cw * 0.48 : cw - 10,
        true
      );
      if (unit) words(flightStatus(unit), center, by + bh * 0.68, 13, mint, 'center', cw * 0.5, true);
      if (unit || !reserved) spot(unit ? 'air' + unit.id : 'hangarBuild', xx, by, cw - 5, bh);
    }
    button(
      airplanes.length ? 'locatePlane' : 'hangarBuild',
      airplanes.length ? '定位战机' : '生产战机',
      end,
      by + 6,
      actionW - 4,
      bh - 12,
      'primary',
      16,
      'aim'
    );
    return;
  }
  const prod = producer(facility),
    isTrain = !constructing && !roster;
  if (prod) {
    words(buildName(facility.k), x + 6, top + topH / 2, 17, ink, 'left', 80, true);
    button('rally', '集结点', x + 88, top, 86, topH, '', 14, 'flag');
    if (facility.k === 'airfield') button('hangar', '机位', x + 181, top, 56, topH, 'on', 14);
  } else if (constructing) {
    for (let j = 0; j < 2; j++)
      button('tab' + j, tabs[j], x + j * 72, top, 68, topH, tab === j ? 'on' : '', 15);
    button('tree', '科技树', x + 144, top, 75, topH, '', 14);
  } else words(tabs[tab], x + 11, top + topH / 2, 16, mint, 'left', 88, true);
  const xMenu = x + w - 93;
  button('productionTabs', '分类', xMenu - 18, top, 62, topH, '', 14);
  let margin = xMenu - 24;
  if (cardPages > 1) {
    margin -= 88;
    button('cardNext', cardPage + 1 + '/' + cardPages, margin, top, 85, topH, '', 14, 'right');
  }
  if (isTrain) {
    const cw = Math.min(62, (margin - x - (prod ? (facility.k === 'airfield' ? 245 : 177) : 85)) / 3);
    [1, 5, 10].forEach((n, i) =>
      button('batch' + n, '×' + n, margin - (3 - i) * cw, top, cw - 3, topH, repeatOrder === n ? 'on' : '', 13)
    );
  }
  const swide = roster ? 0 : actionW,
    cw = (w - swide - 6) / amount;
  const part = keys.slice(cardPage * amount, (cardPage + 1) * amount);
  if (isTrain && !part.includes(chosenUnit)) chosenUnit = part[0] || '';
  if (!keys.length) words('暂无部队', x + 60, by + bh / 2, 15, muted);
  for (const [i, k] of part.entries()) {
    const xx = x + cw * i,
      ww = cw - 5,
      meta = D[k],
      q = p.queues[meta.tab];
    const owned = roster ? run.own(0, k) : [];
    const index = roster
      ? -1
      : q.findIndex(
          (j) => j.k === k && (!meta.air || !selectedAirfield() || j.sourceId === selectedAirfield())
        );
    const j = q?.[index],
      active = roster ? owned.some((u) => sel.has(u.id)) : chosenUnit === k || j;
    const req = roster ? '' : productionHint(k, selectedAirfield());
    plate(xx, by, ww, bh, active ? '#0e393c' : '#112936', active ? mint : '#3a5765', 6);
    const iw =
        meta.b && (!req || j)
          ? Math.max(Math.round(ww * 0.47), Math.min(Math.round(ww * 0.565), ww - 68))
          : Math.round(ww * 0.47),
      rx = xx + iw + 3,
      tw = ww - iw - 7;
    ui.globalAlpha = req && !j ? 0.55 : 1;
    showIcon(k, xx + 1, by + 3, iw - 1, bh - 5);
    ui.globalAlpha = 1;
    words(meta.b ? buildName(k) : shortUnitName(k), rx, by + bh * 0.32, 16, ink, 'left', tw, true);
    const label = roster
      ? '×' + owned.length
      : req && !j
      ? req
      : j && !meta.b
      ? buildingJobHint(j, index === 0, q.filter((a) => a.k === k).length)
      : fmt(costs(p.c, k));
    if (!roster && !req && (!j || meta.b)) glyph('funds', rx, by + bh * 0.67 - 8, 14, 2);
    const off = !roster && !req && (!j || meta.b) ? 16 : 0;
    words(
      label,
      rx + off,
      by + bh * 0.68,
      14,
      roster ? mint : req && !j ? muted : gold,
      'left',
      tw - off,
      true
    );
    if (j && meta.b) {
      const count = q.filter((a) => a.k === k).length;
      const bw = count > 1 ? 36 : 20;
      plate(xx + 2, by + 2, bw, 20, mint, mint, 4);
      words(
        index + 1 + (count > 1 ? '×' + count : ''),
        xx + 2 + bw / 2,
        by + 12,
        13,
        '#062433',
        'center',
        bw - 3,
        true
      );
    }
    if (index === 0) bar(xx + 2, by + bh - 4, ww - 4, 1 - j.left / meta.time);
    spot((roster ? 'unit/' : 'buy/') + k, xx, by, ww, bh);
  }
  if (roster) return;
  if (constructing) {
    const ready = readyProject(p),
      jobs = projects(p),
      lane = p.queues[tab],
      urgent = suggestPower(p) && tab === 0;
    const action = ready && jobs.length === 1 ? 'ready' : jobs.length ? 'sites' : urgent ? 'generator' : '';
    const label =
      action === 'generator'
        ? '建发电站'
        : action === 'ready'
        ? '放置' + buildName(ready.k)
        : action === 'sites'
        ? jobs.every((j) => j.site)
          ? '调整位置'
          : '预选位置'
        : '选择建筑';
    words(
      '队列 ' + lane.length + '/' + BUILD_LIMIT,
      end + actionW / 2,
      by + 11,
      14,
      ink,
      'center',
      actionW - 8,
      true
    );
    button(action, label, end, by + 23, actionW - 4, bh - 23, action ? 'primary' : 'off', 16);
  } else if (chosenUnit) {
    words(
      '合计 ' + fmt(costs(p.c, chosenUnit) * repeatOrder),
      end + actionW * 0.5,
      by + 11,
      14,
      gold,
      'center',
      actionW - 6,
      true
    );
    button('train', '训练 ×' + repeatOrder, end, by + 23, actionW - 4, bh - 23, 'primary', 16);
  }
}

function mobileRank(k) {
  return k === 'tank' || k === 'heavy' ? 0 : D[k].inf ? 1 : 2;
}
function selectionTile(d, list) {
  const a = list[0],
    { left: x, y, h, w } = d,
    narrow = w < 670;
  if (!a && !plan) {
    const width = narrow ? 74 : 96;
    button('home', '基地', x, y, width, h, '', 16);
    button('deck', '编队', x + width + 7, y, width, h, '', 16);
    return 2 * width + 7;
  }
  const width = Math.min(w * 0.31, narrow ? 160 : 218);
  const mixed = list.length > 1 && !plan,
    k = plan?.k || a.k,
    u = plan || a;
  const slot = mixed
    ? squadKeys.find((n) => groups[n]?.length === list.length && groups[n].every((id) => sel.has(id)))
    : 0;
  if (mixed && !slot && !mode && list.every(ownUnit)) {
    const roster = Object.entries(
      list.reduce((out, b) => {
        out[b.k] = (out[b.k] || 0) + 1;
        return out;
      }, {})
    ).sort(([a], [b]) => mobileRank(a) - mobileRank(b));
    const cw = Math.min(85, width / Math.min(3, roster.length)),
      count = Math.min(3, roster.length);
    plate(x, y, cw * count, h, seaGlass, mint);
    roster.slice(0, count).forEach(([kind, qty], i) => {
      const bx = x + i * cw;
      showIcon(kind, bx + 3, y + 3, cw * 0.58, h - 7);
      words('×' + qty, bx + cw * 0.75, y + h / 2, 15, ink, 'center', cw * 0.39, true);
      spot('filter/' + kind, bx, y, cw, h);
    });
    return cw * count;
  }
  plate(x, y, width, h, seaGlass, mint);
  const iw = width * 0.33;
  showIcon(
    mixed ? list.reduce((best, t) => (mobileRank(t.k) < mobileRank(best.k) ? t : best)).k : k,
    x + 4,
    y + 2,
    iw - 4,
    h - 4,
    u.s
  );
  const name = plan
    ? buildName(k)
    : mixed
    ? (slot ? slot + '队   ' : '') + '已选 ' + list.length
    : shortUnitName(k);
  const text = plan
    ? D[k].aa
      ? '射程 ' + weaponRange(run.p[0], k, true) + '  电 ' + D[k].power
      : planTitle().split(' · ')[0]
    : mixed
    ? '点击定位'
    : D[k].b
    ? a.s === 0
      ? buildingStatus(a)
      : '耐久 ' + Math.ceil(a.hp)
    : k === 'jet' && mode === 'bomb'
    ? '投弹后自动返航'
    : isFixedWing(a)
    ? flightStatus(a)
    : unitState(a);
  const ox = x + iw + 5,
    cap = width - iw - 12;
  const mcv = !plan && k === 'mcv';
  words(name, ox, y + h * 0.32, 17, ink, 'left', cap - (mcv ? 28 : 0), true);
  if (!mcv) words(text, ox, y + h * 0.7, 13, mint, 'left', cap, true);
  else glyph('aim', x + width - 34, y + h / 2 - 11, 22);
  if (!plan) {
    bar(
      ox,
      y + h - (mcv ? 12 : 5),
      cap - (mcv ? 30 : 0),
      list.reduce((s, b) => s + b.hp / b.max, 0) / list.length
    );
    spot('focus', x, y, width, h);
  }
  return width;
}
function fieldCommands(d, list) {
  const { left, right, y, h, w } = d,
    a = list[0],
    p = run.p[0],
    small = w < 645;
  const width = selectionTile(d, list),
    actions = ordersFor(list);
  let primary,
    extra = [],
    exclusive = !!mode;
  if (mode === 'place') {
    primary = ['place', plan.batch ? '确认位置' : '确认建造'];
    extra = [
      ['cancel', '取消'],
      ['restoreSite', '撤销'],
      ['rotateSite', '旋转'],
    ];
    // Refund stays available by holding the order card; no destructive
    // control next to the confirm button while the player is placing sites.
    if (plan.batch && projects(p).length > 1) extra.push(['nextSite', '下一项']);
  } else if (mode === 'sell') {
    primary = ['sellYes', '确认回收', 'alert'];
    extra = [['cancel', '取消']];
  } else if (mode === 'bomb' && waitingStrike) {
    primary = ['strikeConfirm', '确认轰炸'];
    extra = [['cancel', '取消']];
  } else if (mode) {
    primary = ['cancel', '取消', ''];
    if (mode === 'rally' && a?.rally) extra.push(['clearRally', '清除集结点']);
  } else if (a?.k === 'mcv' && ownUnit(a)) {
    primary = ['deploy', '展开基地'];
    extra = [['move', '移动']];
  } else if (list.length && list.every((v) => ownUnit(v) && v.k === 'miner')) {
    primary = ['mining', '指定矿点'];
    extra = [['resumeMine', a.cargo ? '回厂' : '自动采矿']];
  } else if (list.length && list.every((v) => ownUnit(v) && isFieldSupport(v))) {
    primary = ['followUnit', '指定跟随'];
    extra = [
      ['stop', '停止'],
      ['hold', '驻守'],
    ];
    if (canDeployLine(list)) extra.unshift(['line', '布阵']);
  } else if (a?.k === 'fighter' && ownUnit(a) && !list.some(canFocus)) {
    primary = ['patrol', a.patrol ? '调整巡逻区' : '巡逻'];
    extra = [['return', '返航']];
  } else if (a?.k === 'jet' && ownUnit(a) && !list.some(canFocus)) {
    primary = ['bomb', '轰炸'];
    extra = [['return', '返航']];
  } else if (list.some(canFocus)) {
    primary = ['attack', '集火'];
    extra = [
      ['hold', '驻守'],
      ['march', '推进'],
    ];
    if (canDeployLine(list)) extra.unshift(['line', '布阵']);
    if (!small) button('box', '框选', left + width + 8, y, 76, h, '', 15);
    if (list.length > 1 && !groups[activeSlot])
      button('assign', '编入' + activeSlot + '队', left, y - 45, 106, 39, 'on', 14, 'troop');
  } else if (enemyTarget(a)) primary = ['screenAttack', '本屏集火'];
  else if (a?.s === 0 && producer(a)) {
    primary = ['facility', '生产'];
    extra = [
      ['rally', '集结点'],
      ['repair', '维修'],
    ];
  } else if (a?.s === 0 && a.k === 'lab') primary = ['research', '研究'];
  else {
    primary = ['tab0', '建造'];
    extra = [
      ['box', '框选'],
      ['tab1', '防御'],
    ];
  }
  const gap = 6,
    space = w - width - 12,
    pk = primary[1].length;
  const big = Math.min(clamp(pk * 17 + 68, 112, 164), space * 0.43);
  const more = exclusive ? 0 : 45;
  const reservedWidth = !small && list.some(canFocus) && !mode && extra.some(([id]) => id === 'march') ? 86 : 0;
  const unit = Math.min(103, (space - reservedWidth - big - more - gap * (extra.length + 1)) / Math.max(1, extra.length));
  let cursor = right - big;
  button(primary[0], primary[1], cursor, y, big, h, primary[2] ?? 'primary', 18);
  for (const [id, title] of extra.reverse()) {
    cursor -= unit + gap;
    button(id, title, cursor, y, unit, h, actions.find((v) => v[0] === id)?.[2] === 'on' ? 'on' : '', 16);
  }
  if (!exclusive) {
    cursor -= more + gap;
    button('quick', '更多', cursor, y, more, h, quickOrders ? 'on' : '', 14);
    const reserved = [...extra, primary].map((v) => v[0]);
    const menu = [
      ['tab0', '建造'],
      ['tab1', '防御'],
      ['tab2', '步兵'],
      ['tab3', '战车'],
      ['tab4', '海空'],
      ['tab5', '部队'],
      ['deck', '编队'],
      ['home', '基地'],
      ['map', '全图'],
      ['tactical', commandPause ? '继续' : '战术'],
      ['plus', '放大'],
      ['minus', '缩小'],
      ...actions,
    ];
    const filtered = menu.filter(
      ([id], i) => !reserved.includes(id) && menu.findIndex((a) => a[0] === id) === i
    );
    if (quickOrders) actionPopover(d, filtered);
    else if (!peekQueue && !drawer && !held) {
      const saved = squadKeys.filter((n) => groups[n]);
      if (saved.length)
        row(
          saved.map((n) => ['team' + n, n + '队 ' + squadUnits(n).length, n === activeSlot ? 'on' : '', 13]),
          right - 68 * saved.length,
          y - 43,
          68 * saved.length,
          37,
          5
        );
    }
  }
}
function actionPopover(d, items) {
  const width = Math.min(528, d.w - 4),
    cols = Math.min(6, Math.floor(width / 74));
  const count = cols * 3;
  operationPages = Math.max(1, Math.ceil(items.length / count));
  operationPage = Math.min(operationPages - 1, operationPage);
  const part = items.slice(operationPage * count, (operationPage + 1) * count);
  const rows = Math.ceil(part.length / cols),
    h = clamp(sh * 0.108, 37, 48);
  const ph = rows * (h + 4) + 9 + (operationPages > 1 ? 41 : 0),
    px = d.right - width,
    py = d.y - ph - 6;
  footerBox = { x: px, y: py, w: width, h: ph };
  plate(px, py, width, ph);
  blockTouches(px, py, width, ph);
  const col = (width - 8) / cols;
  part.forEach(([id, title, kind], i) =>
    button(
      id,
      title,
      px + 6 + (i % cols) * col,
      py + 6 + Math.floor(i / cols) * (h + 4),
      col - 4,
      h,
      kind === 'primary' ? '' : kind,
      14
    )
  );
  if (operationPages > 1)
    button(
      'page',
      '下一页 ' + (operationPage + 1) + '/' + operationPages,
      px + 6,
      py + ph - 42,
      width - 12,
      36,
      'on',
      14
    );
}
function battleScreen() {
  const list = picked(),
    d = dimensions();
  syncMobile(list);
  draw();
  ui.drawImage(stage, 0, 0, sw, sh);
  statusStrip(d);
  if (drawer) orderTiles(d);
  else fieldCommands(d, list);
  if (aimDrag) glyph('aim', aimDrag.x - 15, aimDrag.y - 15, 30, 2);
  drawCommandRing(ui);
  interfaceBounds = targets.slice();
}
function toggleDrawer(t = 0) {
  drawer = true;
  quickOrders = peekQueue = false;
  drawerType = '';
  cardPage = 0;
  if (t !== null) battleOrder('tab' + t);
}
function mobileAction(id, long) {
  if (id === 'surface') {
    menuPick = '';
    return true;
  }
  if (id === 'full') {
    wx.toggleFullScreen?.();
    return true;
  }
  if (id.startsWith('pick/')) {
    menuPick = id.slice(5);
    return true;
  }
  menuPick = '';
  if (id.startsWith('setting/')) {
    const key = id.slice(8);
    touchSettings[key] = !touchSettings[key];
    storage.put('touch', touchSettings);
    if (key === 'economy') {
      wx.setPreferredFramesPerSecond?.(touchSettings.economy ? 25 : 40);
      resize();
    }
    return true;
  }
  if (!run) return false;
  if (id === 'quick') {
    quickOrders = !quickOrders;
    peekQueue = false;
    operationPage = 0;
    return true;
  }
  if (id === 'page') return false;
  if (id === 'queue') {
    peekQueue = !peekQueue;
    quickOrders = false;
    quickCard = 0;
    return true;
  }
  if (id === 'nextQueue') {
    quickCard++;
    return true;
  }
  if (id === 'dismiss') {
    drawer = false;
    repeatOrder = 1;
    return true;
  }
  if (id === 'productionTabs') {
    drawer = false;
    quickOrders = true;
    operationPage = 0;
    return true;
  }
  quickOrders = false;
  if (id === 'previewQueue') {
    toggleDrawer();
    return true;
  }
  if (id === 'facility') {
    const a = picked()[0];
    if (a && producer(a)) {
      openBuilding(a);
      drawer = true;
      drawerType = a.k === 'airfield' ? 'slots' : '';
    }
    return true;
  }
  if (id.startsWith('tab')) {
    if (sheet) panel('');
    toggleDrawer(Number(id.slice(-1)));
    return true;
  }
  if (id === 'locatePlane') {
    const id = selectedAirfield(),
      planes = run.a.filter((u) => ownUnit(u) && u.homeId === id);
    const unit = planes.find((u) => isFlying(u)) || planes[0];
    if (unit) selectTroops([unit], false, true);
    return true;
  }
  if (id === 'hangar' || id === 'hangarBuild') {
    drawer = true;
    drawerType = id === 'hangar' ? 'slots' : 'train';
    return true;
  }
  if (id.startsWith('filter/')) {
    selectTroops(picked().filter((a) => a.k === id.slice(7)));
    return true;
  }
  if (id.startsWith('buy/')) {
    const k = id.slice(4);
    if (!long && !D[k].b && tab >= 2) {
      chosenUnit = k;
      return true;
    }
  }
  if (id === 'train') {
    if (chosenUnit) giveOrder(chosenUnit);
    return true;
  }
  if (id === 'mining' || id === 'followUnit') {
    setMode(id);
    announce(id === 'mining' ? '点矿脉指定采矿区域' : '点己方单位指定跟随目标');
    return true;
  }
  if (id === 'strikeConfirm' && waitingStrike) {
    const { loc, target } = waitingStrike;
    waitingStrike = null;
    usePoint(loc, target && run.visible(target) && target.hp > 0 ? target : null);
    return true;
  }
  if (id.startsWith('unlock/')) {
    const k = id.slice(7);
    panel('');
    toggleDrawer(D[k].tab);
    const found = projects(run.p[0]).find((j) => j.k === k);
    if (found) openPlan(found, { camera: { ...cam }, panned: true });
    else giveOrder(k);
    return true;
  }
  if (id.startsWith('site/')) {
    const job = projects(run.p[0])[Number(id.slice(5))];
    if (job) openPlan(job, { camera: { ...cam }, panned: true });
    return true;
  }
  if (id === 'rotateSite' && plan) {
    plan.turned = !plan.turned;
    return true;
  }
  if (id === 'restoreSite' && plan) {
    Object.assign(plan, { turned: false }, plan.origin);
    panTo(plan);
    return true;
  }
  if (id === 'sites') {
    beginSites();
    if (plan?.batch) plan.batch.panned = true;
    return true;
  }
  if (id === 'ready' && picked().some(ownUnit)) {
    const job = readyProject(run.p[0]);
    if (job) openPlan(job, { camera: { ...cam }, panned: true });
    return true;
  }
  if (id === 'attack') hover = null;
  return false;
}
function touchControl(press, p, end) {
  const id = press.r.id;
  if (id.startsWith('slider/')) {
    const k = id.slice(7),
      r = press.r;
    volume[k] = clamp(Math.round(((p.x - r.x) / r.w) * 20) * 5, 0, 100);
    if (end) {
      storage.put(k + 'Volume', volume[k]);
      sounds();
      if (k === 'effects') sfx.play('select');
    }
    return true;
  }
  if (id === 'attack' && (aimDrag || dist(press.p, p) > 12)) {
    const over = inside(press.r, p);
    if (!aimDrag) setMode('attack');
    aimDrag = { x: p.x, y: Math.max(6, p.y - 24) };
    const u = over ? null : focusAt(aimDrag, true);
    hover = u?.id;
    if (end) {
      if (over || targetAt(p)) clearMode();
      else usePoint(locate(aimDrag.x, aimDrag.y), u);
      aimDrag = hover = null;
    }
    return true;
  }
  if (end && press.r.job && projects(run.p[0])[Number(id.slice(5))] !== press.r.job) return true;
  return false;
}

function mobilePoint(loc, target, preview) {
  if (mode === 'bomb') {
    if (target && enemyTarget(target) && isFlying(target)) {
      announce('只能轰炸地面或水面目标');
      return true;
    }
    const foe = target && enemyTarget(target) ? target : null;
    waitingStrike = { loc: foe ? { x: foe.x, y: foe.y } : loc, target: foe };
    bombPreview = waitingStrike.loc;
    hud();
    return true;
  }
  if (mode === 'mining') {
    const p = project(loc);
    const ore = run.ores
      .filter((o) => o.q > 0 && dist(p, project(o)) < Math.max(40, cam.z * 22))
      .sort((a, b) => dist(p, project(a)) - dist(p, project(b)))[0];
    if (!ore) {
      announce('请点选有矿石的矿脉');
      return true;
    }
    if (
      run.command(
        picked().filter((a) => ownUnit(a) && a.k === 'miner'),
        ore,
        'mine',
        ore
      )
    ) {
      marker(ore);
      clearMode();
      announce('已指定矿点', 'move', 1.3);
    }
    return true;
  }
  if (mode === 'followUnit') {
    const staff = picked().filter((a) => ownUnit(a) && isFieldSupport(a));
    if (!target || !staff.some((a) => canAssist(a, target))) {
      announce('请点选可支援的己方单位');
      return true;
    }
    if (run.command(staff, target, 'escort', target)) {
      marker(target);
      clearMode();
      announce('跟随' + shortUnitName(target.k), 'move', 1.4);
    }
    return true;
  }
  if (mode === 'place' && !preview) {
    movePlan(loc);
    hud();
    return true;
  }
  return false;
}
