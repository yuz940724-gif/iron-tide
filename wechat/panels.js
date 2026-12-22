'use strict';
// These screens suspend the battle. The construction drawer and front-line
// queue instead belong to the running field, so combat orders remain live.
function mobileSheet() {
  if (!['pause', 'map', 'tree', 'finish'].includes(sheet)) return false;
  const d = dimensions();
  rect(0, 0, sw, sh, '#02101bb8', '', 0);
  if (sheet === 'finish') {
    afterAction(d);
    return true;
  }
  if (sheet === 'map') {
    tacticalView(d);
    return true;
  }
  const w = Math.min(d.w - 8, sheet === 'tree' ? 920 : 734);
  const h = Math.min(d.foot - d.top, 342);
  const x = d.left + (d.w - w) / 2,
    y = d.top + (d.foot - d.top - h) / 2;
  plate(x, y, w, h, '#081b27f9', '#94b8bf', 14);
  if (sheet === 'pause') pauseSettings(x, y, w, h);
  else technologyPanel(x, y, w, h);
  return true;
}
function pauseSettings(x, y, w, h) {
  const p = run.p[0],
    inset = 18;
  const bw = (w - 3 * inset) / 2,
    l = x + inset,
    r = x + w / 2 + inset / 2;
  glyph('pause', l, y + 13, 24, 3);
  words('战斗暂停', l + 32, y + 25, 21, ink, 'left', 121, true);
  words(
    fieldTitle(run) + '  ·  ' + clock(run.time) + '  ·  ' + factions[p.c],
    l + 148,
    y + 25,
    14,
    muted,
    'left',
    w - 262,
    true
  );
  const yy = y + h * 0.17,
    band = h * 0.44;
  rect(l, yy - 4, w - 36, 1, rim, '', 0);
  rect(x + w / 2, yy + 8, 1, band - 12, rim, '', 0);
  ['effects', 'music'].forEach((k, i) => {
    const line = yy + band * (0.5 * i + 0.15),
      v = volume[k];
    words(i ? '背景音乐' : '战斗音效', l + 4, line, 16, ink, 'left', 115, true);
    words(v + '%', l + bw - 12, line, 16, mint, 'right', 70, true);
    const bx = l + 9,
      by = line + band * 0.17,
      b = bw - 27;
    rect(bx, by - 3, b, 6, '#34505c', '', 3);
    rect(bx, by - 3, (v * b) / 100, 6, mint, '', 3);
    ui.fillStyle = '#e5fffc';
    ui.beginPath();
    ui.arc(bx + (v * b) / 100, by, 8, 0, Math.PI * 2);
    ui.fill();
    spot('slider/' + k, bx, by - 18, b, 36);
  });
  ['wide', 'skipMiners', 'economy'].forEach((k, i) => {
    const cy = yy + (band * (i + 0.5)) / 3,
      on = touchSettings[k];
    words(['扩大点选范围', '混合框选排除矿车', '低耗电模式'][i], r + 4, cy, 16, ink, 'left', bw - 68, true);
    rect(r + bw - 60, cy - 12, 49, 24, on ? '#24cc95' : '#476170', edge, 12);
    ui.fillStyle = ink;
    ui.beginPath();
    ui.arc(r + bw - (on ? 24 : 47), cy, 9, 0, Math.PI * 2);
    ui.fill();
    spot('setting/' + k, r, cy - band / 6, bw, band / 3);
  });
  row(
    [
      ['help', '手册'],
      ['tree', '科技树'],
      run.opt.drill ? ['deck', '编队'] : ['save', '保存进度'],
      run.opt.drill ? ['drill', '重置练习'] : ['restart', '重新开始'],
      ['sound', '声音'],
    ],
    l,
    y + h * 0.63,
    w - 2 * inset,
    h * 0.135
  );
  const by = y + h * 0.79;
  button('leave', run.opt.drill ? '退出练习' : '保存并退出', l, by, bw, h * 0.17, '', 17, 'base');
  button('back', '继续战斗', r, by, bw, h * 0.17, 'primary', 18, 'forward');
}
function technologyPanel(x, y, w, h) {
  const p = run?.p[0],
    c = p ? p.c : opt.country,
    n = doctrine(c),
    goal = n.special;
  const route = routeTo(c, goal, seaAvailable()),
    path = route.slice(0, -1);
  const next = path.find((k) => !p?.owned[k]);
  const head = y + Math.max(47, h * 0.17);
  nationMark(c, x + 16, y + 15, 35);
  words(factions[c] + '科技树', x + 62, y + 27, 20, ink, 'left', 137, true);
  words(n.doctrine, x + 212, y + 27, 17, mint, 'left', 150, true);
  const closeX = Math.min(x + w - 62, capsuleBottom > y + 8 ? capsuleX - 58 : x + w - 62);
  button('back', '', closeX, y + 7, 49, 38, '', 16, 'close');
  rect(x + 14, head, w - 28, 1, rim, '', 0);
  const split = x + w * 0.58,
    left = x + 17,
    area = split - left - 12;
  const top = head + 11,
    height = (h - (head - y) - 66) / 2;
  const rows = Math.min(2, Math.ceil(path.length / 2)),
    cols = Math.ceil(path.length / rows);
  const branches = c === 0 && path.length === 5;
  const staged = branches ? ['power', 'barracks', 'radar', 'refinery', 'factory'] : path;
  staged.forEach((k, i) => {
    const first = branches && i === 0;
    const col = branches ? (i ? 1 + ((i - 1) % 2) : 0) : i % cols;
    const rowN = branches ? (i > 2 ? 1 : 0) : Math.floor(i / cols);
    const bw = area / (branches ? 3 : cols),
      bx = left + bw * col;
    const by = top + height * (first ? 0.5 : rowN);
    const done = p?.owned[k],
      focus = k === next && p;
    plate(bx, by, bw - 16, height - 8, done ? '#0d373c' : '#112a39', done ? mint : focus ? amber : rim);
    showIcon(k, bx + 5, by + 2, bw - 26, (height - 9) * 0.62);
    words(buildName(k), bx + (bw - 16) * 0.5, by + height * 0.73, 14, ink, 'center', bw - 23, true);
    if (done) glyph('ok', bx + bw - 38, by + 3, 18, 3);
    if (branches ? col < 2 : col < cols - 1) glyph('right', bx + bw - 17, by + height / 2 - 12, 17, 0);
  });
  const rx = split + 8,
    rw = x + w - rx - 17,
    mid = rx + rw / 2;
  showIcon(goal, rx, top, rw, h * 0.31);
  words(D[goal].name, mid, top + h * 0.36, 20, ink, 'center', rw, true);
  const caption = !p ? n.research : next ? '还需' + buildName(next) + '  ·  ' + fmt(costs(c, next)) : '已解锁';
  words(caption, mid, top + h * 0.454, 14, mint, 'center', rw, true);
  button(
    p && next ? 'unlock/' + next : 'back',
    p && next ? '建造' + buildName(next) : '返回',
    rx,
    y + h - 59,
    rw,
    44,
    'primary',
    17,
    p && next ? 'build' : 'left'
  );
  words(n.perks, left, y + h - 34, 14, gold, 'left', area, true);
}
function tacticalView(d) {
  const x = d.left,
    top = d.top,
    bh = d.foot - top;
  const w = Math.min(d.w * 0.66, bh * (run.battlefield ? 1.28 : 1.7)),
    mx = x + (d.w * 0.66 - w) / 2;
  const rx = x + d.w * 0.68,
    rw = d.right - rx;
  plate(mx - 4, top - 3, w + 8, bh + 6, seaGlass, edge);
  ui.drawImage(radarCanvas, mx, top, w, bh);
  if (run.battlefield && showGuide) paintGuide(ui, run.opt.map, mx, top, w, bh, run.p.length);
  spot('overview', mx, top, w, bh);
  const start = Math.max(top, capsuleBottom + 3),
    h = d.foot - start;
  plate(rx, start, rw, h);
  words('战术地图', rx + 12, start + 24, 18, ink, 'left', rw - 65, true);
  button('back', '', d.right - 47, start + 5, 40, 38, '', 14, 'close');
  words(fieldTitle(run), rx + 12, start + h * 0.25, 21, ink, 'left', rw - 24, true);
  words(
    run.world.naval ? '白线主路  ·  蓝线航道' : '白线主路  ·  黄线侧路',
    rx + 12,
    start + h * 0.42,
    14,
    gold,
    'left',
    rw - 22,
    true
  );
  words('点图定位  ·  白框为视野', rx + 12, start + h * 0.52, 13, muted, 'left', rw - 22);
  if (run.battlefield)
    button(
      'routeToggle',
      showGuide ? '隐藏路线' : '显示路线',
      rx + 10,
      start + h * 0.61,
      rw - 20,
      h * 0.15,
      'on',
      15
    );
  button('back', '返回战场', rx + 10, start + h * 0.79, rw - 20, h * 0.17, 'primary', 16, 'aim');
}
function afterAction(d) {
  const win = run.result === 0,
    p = run.p[0];
  coverCrop(endArt || cover, 0, 0, sw, sh);
  if (!win) rect(0, 0, sw, sh, '#20171cab', '', 0);
  shade(0, 0, sw, sh * 0.35, '#05111cbb', '#05111c00');
  const w = Math.min(434, d.w * 0.43),
    x = d.right - w,
    y = Math.max(d.top + 8, capsuleBottom + 4),
    h = d.foot - y;
  stamp(d.left + 7, d.top + 18, 1.2);
  words(
    win ? '作战胜利' : '基地失守',
    d.left + 53,
    d.top + 39,
    clamp(d.w * 0.051, 31, 55),
    ink,
    'left',
    x - d.left - 67,
    true
  );
  plate(x, y, w, h, '#071b28f2', edge, 13);
  words(fieldTitle(run), x + 17, y + h * 0.115, 22, ink, 'left', w * 0.54, true);
  words(clock(run.time), x + w - 18, y + h * 0.115, 18, ink, 'right', w * 0.31, true);
  nationMark(p.c, x + 17, y + h * 0.258 - 12, 36);
  words(factions[p.c], x + 63, y + h * 0.258, 17, ink, 'left', 80, true);
  words(win ? '胜利' : '战败', x + w - 18, y + h * 0.258, 20, win ? gold : '#ff957e', 'right', 66, true);
  [
    ['击毁敌军', p.kills],
    ['己方损失', p.loss],
    ['收入资金', fmt(p.earned)],
  ].forEach(([label, num], i) => {
    const ry = y + h * (0.36 + i * 0.13);
    rect(x + 15, ry, w - 30, 1, rim, '', 0);
    words(label, x + 19, ry + h * 0.065, 16, ink, 'left', w * 0.46, true);
    words(num, x + w - 17, ry + h * 0.065, 19, ink, 'right', w * 0.43, true);
  });
  row(
    [
      ['leave', '返回大厅', '', 16],
      ['again', '再来一局', 'primary', 16],
    ],
    x + 12,
    y + h * 0.79,
    w - 24,
    h * 0.17,
    8
  );
}
