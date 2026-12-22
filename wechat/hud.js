'use strict';
// Touch targets and pixels are laid out together in logical screen coordinates.
const ink = '#eff6f5',
  muted = '#a1bac9',
  gold = '#ffd078',
  rim = '#395565',
  teal = '#78d8fb',
  green = '#69ffc0';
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
  resetMobile();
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
function showIcon(k, x, y, w, h, team = 0) {
  if (!team && portraitTile(k,x,y,w,h)) return;
  const meta = art[k + team];
  if (!meta || !bank[meta.file]) return;
  const scale = Math.min(w / meta.w, h / meta.h);
  const width = meta.w * scale,
    height = meta.h * scale;
  drawSprite(ui, meta, meta.n ? 2 : 0, x + (w - width) / 2, y + (h - height) / 2, width, height);
}
const modeTitles = {
  place: '绿格可建 · 拖动对齐，点预览确认',
  attack: '点敌军集火 · 拖动瞄准，松开下令',
  followUnit: '点选要跟随的友军',
  mining: '点选目标矿脉',
  march: '点目标推进，沿途迎战',
  line: '画线或圈，松开驻守',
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
    if (canDeployLine(troops)) add('line', '布阵');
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
function toast() {
  if (commandRing || nowMs() >= toastUntil || !alertText || loading) return;
  const area = sw - safeX - rightGap;
  const w = Math.min(area - 24, alertText.length * 14 + 28),
    x = (sw + safeX - rightGap - w) / 2;
  const y = sheet ? sh - safeBottom - 34 : (drawer && trayBox ? trayBox.y-36 : sh-safeBottom-buttonH-48);
  if (!sheet && (y < safeTop + 50 || held || box || peekQueue || quickOrders)) return;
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
  if (mobileSheet()) return;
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
    button('back','返回',Math.min(x+w-67,top+7<capsuleBottom?capsuleX-70:x+w-67),top+7,67,35,'on');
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
    case 'help':
      [
        '展开基地车，点建发电站。可接着排精炼厂、兵营。',
        '点「预选位置」，拖到绿格逐个确认，完工自动放置。点「调整位置」可重选，长按卡片退款。',
        '双指缩放，长按空地框选。长按己方开轮盘，点旁边的头像精确选兵。',
        '点地推进，拖「集火」瞄准。选两名陆军或两艘舰艇，点「布阵」画线，松开驻守。',
        '点「更多」可编队和补员。战术暂停时仍可下令。长按小地图打开全图。',
      ].forEach((s, i) => { if (run || i < 4) line(s, i, i % 2 ? muted : ink); });
      if (!run) buttons([['drill', '进入指挥练习  ·  不影响存档', 'primary']], 4);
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
  trayBox = footerBox = null;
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
