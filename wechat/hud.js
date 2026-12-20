'use strict';
// Touch targets and pixels are laid out together in logical screen coordinates.
const ink = '#eff6f5',
  muted = '#a1bac9',
  gold = '#ffd078',
  rim = '#395565',
  teal = '#78d8fb',
  green = '#90e7ad';
let targets = [],
  presses = new Map(),
  operationPage = 0,
  cardPage = 0,
  cardStamp = '',
  trayBox = null,
  footerBox = null;
let alertText = '',
  cover,
  resumeSave,
  loadFailure = '',
  sheet = '',
  fieldInfo = '',
  lastSelection = '';

function resetDeck() {
  sheet = '';
  cardPage = operationPage = 0;
  cardStamp = lastSelection = '';
}
function rect(x, y, w, h, fill, border = '', radius = 4) {
  ui.beginPath();
  if (radius) ui.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius);
  else ui.rect(x, y, w, h);
  if (fill) {
    ui.fillStyle = fill;
    ui.fill();
  }
  if (border) {
    ui.strokeStyle = border;
    ui.lineWidth = 1;
    ui.stroke();
  }
}
function shade(x, y, w, h, from, to, vertical = true) {
  const g = ui.createLinearGradient(x, y, x + (vertical ? 0 : w), y + (vertical ? h : 0));
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ui.fillStyle = g;
  ui.fillRect(x, y, w, h);
}
function words(s, x, y, size = 13, color = ink, align = 'left', width = sw, bold = false) {
  ui.fillStyle = color;
  ui.textBaseline = 'middle';
  ui.textAlign = align;
  ui.font = (bold ? 'bold ' : '') + Math.round(size) + 'px sans-serif';
  ui.fillText(String(s), x, y, Math.max(5, width));
}
function spot(id, x, y, w, h) {
  targets.push({ id, x, y, w, h });
}
function button(id, label, x, y, w, h, kind = '', size = 13) {
  const colors =
    kind === 'primary'
      ? ['#efb34f', '#ffda89', '#211c14']
      : kind === 'on'
      ? ['#1b465c', '#6ac8ec', '#b5eeff']
      : kind === 'alert'
      ? ['#5c2a27', '#d68365', '#ffccb1']
      : kind === 'off'
      ? ['#0e1b24', '#263d4a', '#8398a3']
      : ['#192f3e', rim, ink];
  rect(x, y, w, h, colors[0], colors[1]);
  if (kind === 'primary') rect(x + 2, y + 2, w - 4, 2, '#ffe1a4', '', 0);
  words(label, x + w / 2, y + h / 2 + 1, size, colors[2], 'center', w - 7, true);
  if (id && kind !== 'off') spot(id, x, y, w, h);
}
function bar(x, y, w, percent, color = green) {
  rect(x, y, w, 3, '#08121a', '', 0);
  if (percent > 0) rect(x, y, w * clamp(percent, 0, 1), 3, color, '', 0);
}
function row(items, x, y, w, h, gap = 4) {
  const bw = (w - gap * (items.length - 1)) / items.length;
  items.forEach(([id, label, kind, size], i) => button(id, label, x + (bw + gap) * i, y, bw, h, kind, size));
}
function stamp(x, y, z) {
  ui.save();
  ui.translate(x, y);
  ui.scale(z, z);
  for (let i = 0; i < 3; i++) {
    ui.fillStyle = i === 2 ? '#e29534' : gold;
    ui.beginPath();
    ui.moveTo(0, 8 * i);
    ui.lineTo(14, 8 * i + 7);
    ui.lineTo(28, 8 * i);
    ui.lineTo(24, 8 * i + 8);
    ui.lineTo(14, 8 * i + 13);
    ui.lineTo(4, 8 * i + 8);
    ui.fill();
  }
  ui.restore();
}
function coverCrop(image, x, y, w, h) {
  if (!image) return;
  const z = Math.max(w / image.width, h / image.height);
  const dx = (image.width - w / z) * 0.54,
    dy = (image.height - h / z) / 2;
  ui.drawImage(image, dx, dy, w / z, h / z, x, y, w, h);
}
function pins(x, y, w, h) {
  for (let i = 0; i < opt.size; i++)
    rect(
      x + (w * fieldStarts[opt.map][i][0]) / 1254 - 4,
      y + (h * fieldStarts[opt.map][i][1]) / 1254 - 4,
      9,
      9,
      teamColors[i],
      '#ffffed',
      1
    );
}
function lobbyScreen() {
  const foot = sh - safeBottom,
    compact = foot < 356,
    left = safeX + 16;
  const area = sw - safeX - rightGap;
  const split = Math.round(safeX + clamp(area * 0.445, area - 524, area - 305));
  const pane = sw - rightGap - split,
    px = split + 16,
    pw = pane - 32;
  coverCrop(cover, 0, 0, split, sh);
  shade(0, 0, split, sh, 'rgba(2,13,22,0.23)', 'rgba(2,13,22,0.03)');
  shade(0, sh * 0.35, split, sh * 0.65, 'rgba(2,12,19,0)', 'rgba(2,12,19,.98)');
  shade(split - 50, 0, 50, sh, 'rgba(4,14,23,0)', 'rgba(4,14,23,.76)', false);
  const z = clamp(area / 800, 0.75, 1.45);
  const ty = foot - 64 * z;
  stamp(left, ty - 21 * z, 1.24 * z);
  words('钢铁潮汐', left + 45 * z, ty, 43 * z, ink, 'left', split - left - 52 * z, true);
  words('I R O N   T I D E', left + 47 * z, ty + 34 * z, 13 * z, gold, 'left', 192 * z, true);
  button('help', '手册', left, 12, 54, 34, '', 12);
  button('sound', volume.effects || volume.music ? '声音' : '静音', left + 60, 12, 54, 34, '', 12);
  shade(split, 0, pane + rightGap, sh, '#172b39', '#09131c');
  rect(split, 0, 2, sh, '#56636a', '', 0);
  const top = Math.max(24, barH / 2);
  words('遭遇战', px, top, 19, gold, 'left', 100, true);
  words('单机  /  对抗电脑', px + 78, top + 1, 11, muted, 'left', Math.max(16, capsuleX - px - 84));
  const start = top + 20,
    end = foot - 10,
    ch = clamp(foot * 0.098, 31, 47),
    bh = clamp(foot * 0.12, 38, 56),
    gap = compact ? 5 : 9;
  row(
    factions.map((s, i) => ['country' + i, s, i === opt.country ? 'on' : '', 14]),
    px,
    start,
    pw,
    ch
  );
  const n = doctrine(opt.country);
  words(n.doctrine + '  ·  ' + D[n.special].name, px, start + ch + 13, 13, ink, 'left', pw - 52, true);
  words('科技树 ›', px + pw, start + ch + 13, 12, teal, 'right', 56);
  spot('tree', px, start + ch, pw, 26);
  const mainY = end - bh;
  const diffY = mainY - ch - gap;
  const sizeY = diffY - ch - gap;
  const mapY = start + ch + 26,
    mapH = sizeY - mapY - gap;
  rect(px, mapY, pw, mapH, '#0a1921', rim);
  const tw = Math.min(pw * 0.42, mapH - 6),
    t = thumbs[opt.map + 3];
  if (t) {
    ui.drawImage(t, px + 3, mapY + 3, tw, mapH - 6);
    pins(px + 3, mapY + 3, tw, mapH - 6);
  }
  spot('nextMap', px, mapY, tw + 4, mapH);
  const mx = px + tw + 8,
    mw = pw - tw - 13;
  button('prevMap', '‹', mx, mapY + mapH / 2 - 17, 30, 34, '', 22);
  button('nextMap', '›', px + pw - 35, mapY + mapH / 2 - 17, 30, 34, '', 22);
  words(maps[opt.map], mx + mw / 2, mapY + mapH / 2 - 7, 16, ink, 'center', mw - 64, true);
  words(briefings[opt.map], mx + mw / 2, mapY + mapH / 2 + 12, 11, muted, 'center', mw - 60);
  const nx = px + 51;
  words('规模', px + 2, sizeY + ch / 2, 13, muted);
  row(
    ['1 对 1', '三国战', '四国战'].map((s, i) => ['size' + (i + 2), s, i + 2 === opt.size ? 'on' : '']),
    nx,
    sizeY,
    pw - 51,
    ch
  );
  words('难度', px + 2, diffY + ch / 2, 13, muted);
  row(
    diffNames.map((s, i) => ['diff' + i, s, i === opt.diff ? 'on' : '']),
    nx,
    diffY,
    pw - 51,
    ch
  );
  if (resumeSave)
    row(
      [
        ['resume', '继续 ' + clock(resumeSave.match.time), 'on', 14],
        ['start', '新战局', 'primary', 16],
      ],
      px,
      mainY,
      pw,
      bh,
      8
    );
  else button('start', '开始作战   ›', px, mainY, pw, bh, 'primary', 17);
}
function topBar() {
  shade(0, 0, sw, barH, '#233b4b', '#11202d');
  const p = run.p[0];
  const w = capsuleX - safeX - 8,
    small = w < 600;
  const sideWidth = Math.min(w * 0.51, small ? 237 : 291);
  const fundsWidth = w - sideWidth - 8,
    mid = barH / 2;
  const size = small ? 12 : 14;
  words('$ ' + fmt(p.money), safeX + 9, mid, size, gold, 'left', fundsWidth * 0.35, true);
  words(
    '电 ' + p.use + '/' + p.out,
    safeX + fundsWidth * 0.39,
    mid,
    size,
    statPower(p) ? green : '#ff967c',
    'left',
    fundsWidth * 0.34,
    true
  );
  words(clock(run.time), safeX + fundsWidth * 0.76, mid, size - 1, muted, 'left', fundsWidth * 0.22);
  row(
    [
      ['deck', repeatOrder > 1 ? '训练×' + repeatOrder : '指挥', sheet === 'deck' ? 'on' : ''],
      ['tactical', commandPause ? '继续' : '战术', commandPause ? 'primary' : ''],
      ['speed', SPEEDS[pace] + '×'],
      ['pause', '暂停'],
    ],
    capsuleX - sideWidth - 4,
    4,
    sideWidth,
    barH - 8,
    4
  );
}
function showIcon(k, x, y, w, h, team = 0) {
  const meta = art[k + team];
  if (!meta) return;
  const scale = Math.min(w / meta.w, h / meta.h);
  const width = meta.w * scale,
    height = meta.h * scale;
  drawSprite(ui, meta, meta.n ? 2 : 0, x + (w - width) / 2, y + (h - height) / 2, width, height);
}
function tabCard(k, x, y, w, h) {
  const p = run.p[0],
    d = D[k],
    army = tab === ARMY_TAB;
  const members = army ? run.own(0, k) : [];
  const on = army && members.some((u) => sel.has(u.id));
  const jobs = army
    ? []
    : p.queues[d.tab].filter(
        (j) => j.k === k && (!d.air || !selectedAirfield() || j.sourceId === selectedAirfield())
      );
  const job = jobs[0],
    head = job && job === p.queues[d.tab][0];
  const req = army ? '' : productionHint(k, selectedAirfield());
  const ready = head && job.left === 0 && !job.site;
  const starter = !army && k === 'power' && suggestPower(p);
  rect(
    x,
    y,
    w,
    h,
    on ? '#144059' : ready ? '#244838' : starter ? '#3e3923' : req && !job ? '#101d27' : '#182d3c',
    on ? teal : ready ? green : starter ? gold : rim
  );
  const tall = h > 49;
  const name = army ? shortUnitName(k) + ' ×' + members.length : shortUnitName(k);
  const label = army
    ? k === 'miner'
      ? miningSummary(members)
      : members.length === 1
      ? unitState(members[0])
      : '选中同类'
    : job && d.b
    ? buildingJobHint(job, head, jobs.length)
    : job
    ? (head ? Math.ceil(job.left) + 's' : '排队') + (jobs.length > 1 ? ' ×' + jobs.length : '')
    : req
    ? req === '机位已满'
      ? req
      : req === '需要发电站'
      ? '需发电站'
      : '待解锁'
    : (d.b && run.prerequisite(0, k) ? '可排 $' : '$ ') + fmt(costs(p.c, k));
  ui.globalAlpha = req && !job ? 0.55 : 1;
  if (tall) showIcon(k, x + 3, y + 1, w - 6, h - 28);
  ui.globalAlpha = 1;
  words(
    name,
    x + w / 2,
    tall ? y + h - 22 : y + h * 0.32,
    12,
    req && !job ? muted : ink,
    'center',
    w - 6,
    true
  );
  words(
    label,
    x + w / 2,
    tall ? y + h - 9 : y + h * 0.69,
    11,
    army ? teal : req && !job ? muted : gold,
    'center',
    w - 4
  );
  if (head) bar(x + 2, y + h - 4, w - 4, 1 - job.left / d.time);
  if (army) bar(x + 2, y + h - 4, w - 4, members.reduce((n, u) => n + u.hp / u.max, 0) / members.length);
  spot((army ? 'unit/' : 'buy/') + k, x, y, w, h);
}

let cardPages = 1,
  operationPages = 1;
function sidebar() {
  const x = safeX + vw + 5,
    y = barH + 3,
    w = sideW - 10,
    foot = sh - safeBottom;
  const radarH = Math.min(122, Math.floor(w * 0.59), Math.round((foot - y) * 0.27));
  const h = clamp(Math.round((foot - y) * 0.1), 29, 40);
  shade(x - 5, barH, sideW + rightGap, sh - barH, '#142935', '#0b1721');
  rect(x - 5, barH, 2, sh - barH, rim, '', 0);
  ui.drawImage(radarCanvas, x, y, w, radarH);
  rect(x, y, w, radarH, '', '#59747b', 0);
  spot('radar', x, y, w, radarH);
  const p = run.p[0],
    items = tabs.map((s, i) => ['tab' + i, s, i === tab ? 'on' : '', 12]);
  const top = y + radarH + 4;
  for (let i = 0; i < 2; i++) row(items.slice(i * 3, i * 3 + 3), x, top + i * (h + 3), w, h, 3);
  for (let i = 0; i < 5; i++) {
    const j = p.queues[i][0];
    if (j)
      bar(
        x + ((i % 3) * (w + 3)) / 3 + 2,
        top + Math.floor(i / 3) * (h + 3) + h - 4,
        (w - 6) / 3 - 4,
        1 - j.left / D[j.k].time,
        gold
      );
  }
  const building = buildingId ? run.alive(buildingId) : null;
  let list = building ? facilityOptions(building) : [];
  const facility = list.length && tab !== ARMY_TAB;
  if (tab === ARMY_TAB) list = [...new Set(run.a.filter(ownUnit).map((a) => a.k))];
  else
    list = (
      facility
        ? list
        : entries.filter(
            (d) =>
              d.tab === tab &&
              (seaAvailable() || !d.water) &&
              (d.exclusive === undefined || d.exclusive === p.c)
          )
    ).map((d) => d.id);
  const head = top + 2 * (h + 3),
    ty = head + h + 3,
    area = foot - ty - 4;
  const rows = clamp(Math.floor((area + 3) / 53), 1, 4),
    count = 2 * rows;
  cardPages = Math.max(1, Math.ceil(list.length / count));
  const stamp = tab + '/' + buildingId + '/' + rows;
  if (stamp !== cardStamp) {
    cardStamp = stamp;
    cardPage = 0;
  }
  cardPage = Math.min(cardPage, cardPages - 1);
  const title = facility ? shortUnitName(building.k) : tab === ARMY_TAB ? '全体部队' : tabs[tab] + '清单';
  words(title, x + 3, head + h / 2, 12, gold, 'left', cardPages > 1 ? w - 94 : w - 58, true);
  if (cardPages > 1) {
    button('cardPrev', '‹', x + w - 90, head, 30, h, '', 20);
    words(cardPage + 1 + '/' + cardPages, x + w - 45, head + h / 2, 11, muted, 'center', 30);
    button('cardNext', '›', x + w - 30, head, 30, h, '', 20);
  } else button('tree', '科技树', x + w - 54, head, 54, h, '', 12);
  trayBox = { x, y: ty, w, h: area };
  if (!list.length) words('暂无部队', x + w / 2, ty + area / 2, 13, muted, 'center');
  const cw = (w - 3) / 2,
    ch = (area + 3) / rows - 3;
  list
    .slice(cardPage * count, (cardPage + 1) * count)
    .forEach((k, i) => tabCard(k, x + (i % 2) * (cw + 3), ty + Math.floor(i / 2) * (ch + 3), cw, ch));
}
const modeTitles = {
  place: '绿格可建 · 拖动对齐，点预览确认',
  attack: '点敌军集火 · 拖动瞄准，松开下令',
  march: '点目标推进，沿途迎战',
  move: '强制移动，途中不开火',
  box: '拖动框选',
  rally: '点战场或雷达设置集结点',
  sell: '确认回收所选建筑？',
  patrol: '指定战斗机巡逻区',
  bomb: '指定轰炸落点',
  scan: '指定侦察区域',
  nuke: '指定导弹落点',
};
function ordersFor(list) {
  const a = list[0],
    p = run.p[0],
    actions = [];
  const add = (id, label, kind = '') => actions.push([id, label, kind, 13]);
  if (mode) {
    if (mode === 'place') {
      add('place', plan?.batch ? '确认位置' : '确认建造', 'primary');
      if (plan?.batch && projects(p).length > 1) add('nextSite', '下一项');
      add('refund', '退款');
    }
    if (mode === 'sell') add('sellYes', '确认回收', 'alert');
    if (mode === 'rally' && a?.rally) add('clearRally', '清除集结点');
    add('cancel', plan?.batch ? '退出选址' : '取消', 'on');
    return actions;
  }
  const ready = readyProject(p),
    siteLabel = siteButton(p);
  if (list.some((v) => v.k === 'mcv' && ownUnit(v))) add('deploy', '展开基地', 'primary');
  if (list.some(canFocus)) add('attack', '集火', 'primary');
  if (enemyTarget(a)) add('screenAttack', '本屏集火', 'primary');
  if (list.some((v) => ownUnit(v) && v.k === 'miner')) add('resumeMine', '自动采矿', 'primary');
  if (siteLabel) add('sites', siteLabel, siteLabel === '预选位置' ? 'primary' : 'on');
  if (ready) add('ready', '放置' + shortUnitName(ready.k), 'primary');
  if (suggestPower(p)) add('generator', '建发电站', 'primary');
  if (a?.s === 0 && D[a.k].b) {
    if (producer(a)) add('rally', a.rally ? '改集结点' : '集结点', 'primary');
    if (a.k === 'airfield') add('hangar', '机位', 'on');
    if (a.k === 'lab') add('research', '研究', 'primary');
    if (D[a.k].price) {
      add('repair', a.repair ? '停修' : '维修', a.repair ? 'on' : '');
      add('sell', '回收');
    }
  }
  const troops = list.filter(ownUnit);
  const regular = troops.filter((v) => isArmy(v) && !isFixedWing(v));
  if (troops.some((v) => v.k === 'fighter')) add('patrol', '巡逻', 'primary');
  if (troops.some((v) => v.k === 'jet')) add('bomb', '轰炸', 'primary');
  if (troops.some((v) => D[v.k].air)) add('return', '返航');
  if (regular.length) {
    add('march', '推进', 'primary');
    add('move', '强移');
    add('hold', '驻守', regular.every((v) => v.hold) ? 'on' : '');
  }
  if (troops.some(isArmy)) add('retreat', '撤回');
  if (troops.some((v) => !isFixedWing(v) && v.k !== 'mcv' && v.k !== 'miner')) add('stop', '停止');
  add('screen', '本屏');
  add('box', '框选');
  if (a) add('deselect', '取消');
  add('all', '全军');
  add('multi', '加选', adding ? 'on' : '');
  for (const [k, id, name] of [
    ['radar', 'scan', '侦察'],
    ['missile', 'nuke', '导弹'],
  ]) {
    if (p.owned[k])
      add(id, name + (p[id] > 0 ? Math.ceil(p[id]) : ''), p[id] > 0 || !statPower(p) ? 'off' : 'on');
  }
  if (p.owned.lab && a?.k !== 'lab') add('research', '研究');
  add('tree', '科技树');
  add('ping', '敌营');
  return actions;
}
function footer() {
  const x = safeX + 5,
    y = barH + vh + 3,
    w = vw - 10,
    h = buttonH - 6;
  const list = picked(),
    a = list[0],
    b = Math.min(138, w * 0.27);
  shade(0, y - 3, vw + safeX, sh - y + 3, '#1e3544', '#0b1721');
  if (a) {
    const hp = list.reduce((t, u) => t + u.hp / u.max, 0) / list.length;
    const name = list.length > 1 ? '已选 ' + list.length + ' 个单位' : shortUnitName(a.k);
    const sub =
      list.length > 1
        ? '点击定位'
        : D[a.k].b
        ? a.s === 0
          ? buildingStatus(a)
          : '耐久 ' + Math.ceil(a.hp)
        : unitState(a);
    if (b >= 109) showIcon(a.k, x, y + 1, 38, h - 4, a.s);
    const left = b >= 109 ? x + 40 : x + 2;
    words(name, left, y + h * 0.28, 13, ink, 'left', x + b - left - 3, true);
    words(sub, left, y + h * 0.68, 11, muted, 'left', x + b - left - 3);
    bar(x, y + h - 3, b - 3, hp, hp > 0.35 ? green : '#ff8d70');
    spot('focus', x, y, b, h);
  } else button('home', '返回基地', x, y, b, h, 'on');
  const l = x + b + 6,
    width = w - b - 6;
  const actions = ordersFor(list);
  const count =
    actions.length <= Math.floor(width / 61) ? actions.length : Math.max(2, Math.floor((width - 46) / 60));
  operationPages = Math.ceil(actions.length / count);
  const key = [mode, a?.id, a?.k, list.length, actions[0][0], count].join('/');
  if (key !== lastSelection) {
    operationPage = 0;
    lastSelection = key;
  }
  operationPage = Math.min(operationPage, operationPages - 1);
  footerBox = { x: l, y, w: width, h };
  row(
    actions.slice(operationPage * count, (operationPage + 1) * count),
    l,
    y,
    width - (operationPages > 1 ? 46 : 0),
    h
  );
  if (operationPages > 1) button('page', '更多', x + w - 42, y, 42, h, 'on', 12);
}

function battleScreen() {
  draw();
  ui.drawImage(stage, safeX, barH, vw, vh);
  topBar();
  sidebar();
  footer();
  const x = safeX + 7,
    y = barH + 6,
    right = safeX + vw - 6;
  const raid = run.nextRaid(),
    p = run.p[0],
    first = raid && !p.raids;
  const timer = raid && Math.ceil(raid.departure - run.time);
  const construction = constructionHint(p);
  const hint =
    (plan?.batch
      ? planTitle() + ' · 拖动对齐'
      : plan && p.out < p.use - D[plan.k].power
      ? '建造后将缺电，防御停机'
      : modeTitles[mode]) ||
    (commandPause
      ? '战术暂停 · 仍可下令'
      : !p.owned.hq
      ? '展开基地车'
      : construction
      ? construction
      : !p.owned.refinery
      ? '建造精炼厂'
      : !p.owned.barracks
      ? '建造兵营'
      : '');
  const goal = [
    hint,
    raid && (first || timer <= 30) ? (first ? '首波出兵 ' : '敌军集结 ') + clock(Math.max(0, timer)) : '',
  ]
    .filter(Boolean)
    .join('  /  ');
  if (goal) {
    const w = Math.min(vw - 110, goal.length * 12 + 15);
    rect(x, y, w, 25, 'rgba(4,15,20,.81)');
    words(goal, x + 8, y + 13, 12, commandPause || mode ? gold : ink, 'left', w - 16, true);
  }
  const gain = incomePulses.get('hud');
  if (gain && nowMs() - gain.at < 860)
    words(gain.text, x + 6, y + (goal ? 39 : 13), 15, green, 'left', 75, true);
  button('home', '基地', right - 50, y, 50, 33, '', 13);
  button('map', '全图', right - 50, y + 37, 50, 33, '', 13);
  if (activeDanger() && !mode)
    button('danger', shortUnitName(danger.k) + '遇袭 ›', x, y + 31, 112, 34, 'alert');
  const bottom = barH + vh - 5;
  button('plus', '＋', right - 36, bottom - 76, 36, 36, '', 18);
  button('minus', '−', right - 36, bottom - 36, 36, 36, '', 21);
  if (!mode) {
    const saved = squadKeys.filter((n) => groups[n]);
    if (saved.length)
      row(
        saved.map((n) => ['team' + n, n + '队 ' + squadUnits(n).length, n === activeSlot ? 'on' : '', 12]),
        x,
        bottom - 35,
        Math.min(62 * saved.length, vw - 56),
        35
      );
  }
}
function toast() {
  if (nowMs() >= toastUntil || !alertText || loading) return;
  const area = run && !sheet ? vw : sw - safeX - rightGap;
  const w = Math.min(area - 24, alertText.length * 14 + 28),
    x = safeX + (area - w) / 2;
  const y = sheet
    ? sh - safeBottom - 33
    : barH + vh - 39 - constructionInset() - (visibleConstructionQueue() ? 30 : 0);
  rect(x, y, w, 30, 'rgba(4,16,25,.93)', '#597478');
  words(alertText, x + w / 2, y + 16, 13, gold, 'center', w - 16, true);
}
const panels = {
  pause: '战局暂停',
  deck: '战术指挥',
  help: '战地手册',
  sound: '声音设置',
  speed: '作战速度',
  tree: '国家科技树',
  study: '技术研究院',
  hangar: '机场调度',
  info: '作战资料',
  replace: '开始新战局？',
  finish: '战报',
  map: '战术地图',
  error: '资源加载失败',
};
function showSheet() {
  targets = [];
  ui.fillStyle = 'rgba(0,7,13,.74)';
  ui.fillRect(0, 0, sw, sh);
  const cw = Math.min(538, sw - safeX - rightGap - 20),
    ch = Math.min(338, sh - safeBottom - 14);
  const left = (sw + safeX - rightGap - cw) / 2,
    top = (sh - safeBottom - ch) / 2;
  rect(left, top, cw, ch, '#0f202d', '#6c8898', 8);
  const x = left + 16,
    y = top + 49,
    w = cw - 32,
    h = ch - 62;
  const r = h / 5,
    gap = 5,
    unit = r - gap;
  const line = (s, i, color = ink, size = 14) =>
    words(s, x + 2, y + r * (i + 0.5), size, color, 'left', w - 4, true);
  const buttons = (list, i, height = unit) => row(list, x, y + r * i, w, height, 6);
  const p = run?.p[0],
    c = p ? p.c : opt.country,
    n = doctrine(c);
  const title = sheet === 'tree' ? factions[c] + '  /  ' + n.doctrine : panels[sheet];
  words(title, x, top + 25, 18, gold, 'left', w - 84, true);
  if (!['replace', 'finish', 'error'].includes(sheet))
    button('back', sheet === 'pause' ? '继续' : '返回', x + w - 67, top + 7, 67, 35, 'on');
  rect(x, top + 45, w, 2, rim, '', 0);
  switch (sheet) {
    case 'deck': {
      const need = squadNeeds(activeSlot);
      buttons(
        squadKeys.map((i) => [
          'team' + i,
          i + ' 队   ' + (groups[i] ? squadUnits(i).length : '＋'),
          i === activeSlot ? 'on' : '',
        ]),
        0
      );
      line('长按队号保存选中单位，点按选队，双击定位', 1, muted, 13);
      buttons(
        sectionNames.map((s, i) => ['section' + i, s + ' ' + sectionUnits(i).length]),
        2
      );
      buttons(
        [
          [
            'replenish',
            activeSlot + ' 队 ' + (need.count ? '补员 ' + need.count + '  $' + fmt(need.cost) : '无需补员'),
            need.count ? 'primary' : 'off',
          ],
          ['retreat', '撤回所选', picked().some(ownUnit) ? '' : 'off'],
          ['tactical', commandPause ? '继续作战' : '战术暂停', 'on'],
        ],
        3
      );
      words('下次训练', x + 3, y + r * 4.5, 13, muted);
      row(
        [1, 5, 10].map((i) => ['batch' + i, '× ' + i, repeatOrder === i ? 'on' : '']),
        x + 80,
        y + r * 4,
        w - 80,
        unit
      );
      break;
    }
    case 'pause':
      line(
        fieldTitle(run) +
          '   /   ' +
          diffNames[run.opt.diff] +
          '   /   ' +
          clock(run.time) +
          '   /   ' +
          factions[c],
        0
      );
      line(
        '对手   ' +
          run.p
            .slice(1)
            .map((q) => factions[q.c] + (q.eliminated ? '（已淘汰）' : ''))
            .join('    '),
        1,
        muted
      );
      buttons(
        [
          ['help', '手册'],
          ['tree', '科技树'],
          ['sound', '声音'],
        ],
        2
      );
      buttons(
        [
          ['save', '保存进度'],
          ['restart', '重新开始'],
          ['leave', '保存并退出'],
        ],
        3
      );
      buttons([['back', '继续作战', 'primary']], 4);
      break;
    case 'help':
      [
        '展开基地车，点建发电站。可接着排精炼厂、兵营。',
        '点「预选位置」，拖到绿格逐个确认，完工自动放置。点「调整位置」可重选，长按卡片退款。',
        '拖地图，双指缩放。长按拖动框选，双击选同类。「本屏」选画面里的战斗部队。',
        '点地面推进。「集火」可拖动瞄准，松开下令。也可先点敌军，再点「本屏集火」。',
        '指挥可编队、补员。战术暂停期间可下令。左右滑动切换命令。',
      ].forEach((s, i) => line(s, i, i % 2 ? muted : ink));
      break;
    case 'sound':
      ['effects', 'music'].forEach((key, i) => {
        line((i ? '背景音乐' : '战场音效') + '    ' + volume[key] + '%', 2 * i);
        buttons(
          [0, 10, 30, 60, 100].map((v) => [key + v, v ? v + '%' : '静音', volume[key] === v ? 'on' : '']),
          2 * i + 1
        );
      });
      buttons(
        [
          ['mute', '全部静音'],
          ['back', '完成', 'primary'],
        ],
        4
      );
      break;
    case 'speed':
      line('行军、采矿和生产对各方同步变速', 0, muted);
      buttons(
        [4, 0, 1, 2, 3].map((i) => ['pace' + i, SPEEDS[i] + '×', i === pace ? 'on' : '']),
        1
      );
      line('首次交锋建议使用 0.5× 或 1×', 2);
      line('敌军集结或出动时，高速模式自动恢复到 1×', 3, muted);
      buttons([['back', '返回战场', 'primary']], 4);
      break;

    case 'tree':
      line(n.perks, 0);
      line('特色科技     ' + D[n.special].name, 1, gold);
      line(
        routeTo(c, n.special, seaAvailable())
          .map((k) => shortUnitName(k))
          .join('  ›  '),
        2,
        teal
      );
      line(n.research + '    ' + n.effect, 3);
      buttons([['back', '知道了', 'primary']], 4);
      break;
    case 'study':
      researches.forEach((label, i) => {
        const y0 = y + (i * h) / 3;
        words(i === 2 ? n.research : label, x, y0 + h / 16, 15, ink, 'left', w - 128, true);
        words(i === 2 ? n.effect : researchText[i], x, y0 + h / 5, 13, muted, 'left', w - 128);
        button(
          'study' + i,
          p.up[i]
            ? '已完成'
            : p.study?.i === i
            ? '还需 ' + Math.ceil(p.study.left) + 's'
            : '$ ' + fmt(researchCost[i]),
          x + w - 113,
          y0 + 5,
          113,
          h / 3 - 11,
          p.up[i] || p.study ? 'off' : 'on'
        );
      });
      break;
    case 'hangar': {
      const a = picked()[0];
      const units = a ? run.a.filter((u) => ownUnit(u) && u.homeId === a.id) : [];
      line(
        '驻机 ' +
          units.length +
          ' / ' +
          AIRFIELD_CAP +
          '     训练中 ' +
          (a ? run.airfieldSlots(a).queued : 0) +
          '    ·    点击飞机选中',
        0,
        gold
      );
      for (let i = 0; i < AIRFIELD_CAP; i++) {
        const u = units[i];
        buttons(
          [
            [
              'air' + u?.id,
              '0' + (i + 1) + '     ' + (u ? D[u.k].name + '     ' + flightStatus(u) : '空闲机位'),
              u ? 'on' : 'off',
            ],
          ],
          i + 1
        );
      }
      break;
    }
    case 'info': {
      const d = D[fieldInfo];
      line(d.name + '   /   $ ' + fmt(costs(c, d.id)) + '   /   ' + d.time + ' 秒', 0, gold, 16);
      line(d.info.slice(0, 31), 1);
      line(d.info.slice(31), 2);
      line('耐久 ' + maxHp(c, d.id) + '      ' + weaponText(p, d.id), 3, teal);
      line(
        routeTo(c, d.id, seaAvailable())
          .map((k) => shortUnitName(k))
          .join('  ›  '),
        4,
        muted
      );
      break;
    }
    case 'map': {
      const mw = Math.min(w, run.battlefield ? h : (h * W * 2) / H),
        mx = x + (w - mw) / 2;
      ui.drawImage(radarCanvas, mx, y, mw, h);
      if (run.battlefield) {
        if (showGuide) paintGuide(ui, run.opt.map, mx, y, mw, h, run.p.length);
        button(
          'routeToggle',
          showGuide ? '隐藏路线' : '显示路线',
          x + w - 158,
          top + 7,
          85,
          35,
          showGuide ? 'on' : '',
          13
        );
        const side = mx - x - 8;
        if (side > 69) {
          words(fieldTitle(run), x, y + 22, 16, gold, 'left', side, true);
          words('白线 主路', x, y + 57, 13, ink, 'left', side);
          words('黄线 侧路', x, y + 84, 13, '#ffca70', 'left', side);
          if (run.world.naval) words('蓝线 航道', x, y + 111, 13, teal, 'left', side);
          words('点图定位', x, y + h - 20, 13, muted, 'left', side);
        }
      }
      spot('overview', mx, y, mw, h);
      break;
    }
    case 'replace':
      line('开始新战局将覆盖本机的上一局进度。', 1);
      buttons(
        [
          ['back', '保留进度'],
          ['confirmNew', '开始新战局', 'primary'],
        ],
        3
      );
      break;
    case 'finish':
      line(run.result === 0 ? '胜利  /  敌方基地已被摧毁' : '战败  /  基地已失守', 0, gold, 19);
      line(fieldTitle(run) + '    ' + factions[c] + '    ' + clock(run.time), 1);
      line('击毁 ' + p.kills + '     损失 ' + p.loss + '     收入 $ ' + fmt(p.earned), 2, teal);
      buttons(
        [
          ['leave', '返回大厅'],
          ['again', '再战一局', 'primary'],
        ],
        4
      );
      break;
    case 'error':
      line(loadFailure, 1);
      buttons(
        [
          ['leave', '返回大厅'],
          ['retry', '重试', 'primary'],
        ],
        3
      );
      break;
  }
}
function paint() {
  targets = [];
  ui.setTransform(uiRatio, 0, 0, uiRatio, 0, 0);
  ui.fillStyle = '#08131c';
  ui.fillRect(0, 0, sw, sh);
  if (loading) {
    const width = Math.min(320, sw * 0.6);
    const progress = loadingNames.reduce((n, k) => n + (loadProgress[k] || 0), 0) / (100 * loadingNames.length);
    words('钢铁潮汐    /    ' + maps[loadingOptions.map], sw / 2, sh / 2 - 32, 21, gold, 'center', width, true);
    bar((sw - width) / 2, sh / 2, width, 0.08 + 0.92 * progress, teal);
    words(progress < 1 ? '正在加载战场和部队…' : '正在准备战场…', sw / 2, sh / 2 + 28, 14, muted, 'center');
    return;
  }
  if (run) battleScreen();
  else lobbyScreen();
  if (sheet) showSheet();
  toast();
}
