// Layout is recomputed from the current SDK safe rectangle. Controls belong to
// the live selection or map, never to a fixed tab bar across scenes.
function actionRow(items, x, y, w, h = 48, gap = 5) {
  const bw = (w - gap * (items.length - 1)) / items.length;
  for (const [n, [id, name, style = '', size = 14, icon = '']] of items.entries())
    button(id, name, x + n * (bw + gap), y, bw, h, style, bw < 76 ? Math.min(size, 13) : size, icon);
}
function tacticalStatus({ x, y, w, h }) {
  const p = run.p[0],
    compact = w < 245,
    mw = clamp(w * 0.26, compact ? 54 : 68, 104),
    mh = clamp(mw * 0.76, 53, 78);
  const b = x + mw + 6,
    l = w - mw - 6;
  shade(0, 0, sw, y + mh + 40, '#061620fa', '#06162000');
  plate(x, y, mw, mh, seaGlass, edge);
  ui.drawImage(radarCanvas, x + 3, y + 3, mw - 6, mh - 6);
  spot('radar', x, y, mw, mh);
  const aw = clamp(l * 0.233, compact ? 44 : 48, 69);
  plate(b, y, l - aw * 2 - 9, 49, seaGlass, rim);
  const available = l - aw * 2 - 22;
  glyph('funds', b + 4, y + 6, 17, 2);
  words(fmt(p.money), b + 24, y + 15, 14, gold, 'left', available - 14, true);
  glyph('power', b + 4, y + 26, 16, statPower(p) ? 3 : 2);
  words(
    p.use + '/' + p.out,
    b + 24,
    y + 35,
    12,
    statPower(p) ? mint : '#ff9981',
    'left',
    available - 14,
    true,
  );
  button(
    'tactical',
    commandPause ? '继续' : '战术',
    x + w - 2 * aw - 5,
    y,
    aw,
    49,
    commandPause ? 'primary' : '',
    14,
  );
  button('menu', '战局', x + w - aw, y, aw, 49, '', 14);
  const q = projects(p),
    cap = sessionDrill && !completed ? '防守  ' + defense.wave + '/3' : fieldTitle(run);
  const tt = clock(run.time) + '   ' + SPEEDS[pace] + '×';
  plate(b, y + 53, l, 25, '#061d26dc', '', 4);
  words(cap, b + 9, y + 65, 12, mint, 'left', l * 0.5 - 6, true);
  words(tt, x + w - 9, y + 65, 12, ink, 'right', l * 0.5 - 8, true);
  if (q.length && !mode) {
    const job = q.find((j) => !j.left && !j.site) || q[0];
    const u = clamp(w * 0.44, 98, 172);
    plate(x, y + 84, u, 48, seaGlass, '#c9ae65');
    words(
      buildName(job.k) + (q.length > 1 ? ' +' + (q.length - 1) : ''),
      x + 10,
      y + 99,
      13,
      gold,
      'left',
      u - 16,
      true,
    );
    words(
      job.site ? '自动放置 · ' + Math.ceil(job.left) + 's' : job.left ? '点此预选位置' : '待放置',
      x + 10,
      y + 117,
      12,
      ink,
      'left',
      u - 16,
    );
    bar(x + 7, y + 126, u - 14, 1 - job.left / Math.max(1, D[job.k].time));
    spot('queue', x, y + 84, u, 48);
  }
  if (activeDanger() && !mode) {
    const span = Math.min(124, w * 0.46);
    button('danger', shortUnitName(danger.k) + '遇袭', x + w - span, y + 84, span, 48, 'alert', 13);
  }
  const pulse = incomePulses.get('hud');
  if (pulse && nowMs() - pulse.at < 850 && !q.length) {
    words('+' + pulse.amount, b + 8, y + 91 - (nowMs() - pulse.at) * 0.009, 14, mint, 'left', 110, true);
  }
}
function displayLine(d, y, main, secondary = '', tint = ink) {
  const { x, w } = d;
  const content = nowMs() < toastUntil && screenMessage && !mode ? screenMessage : main;
  const hasRight = secondary && content === main;
  plate(x, y, w, 33, '#071d26e8', '', 5);
  words(
    content,
    x + 10,
    y + 17,
    13,
    content === main ? tint : gold,
    'left',
    hasRight ? w * 0.66 - 12 : w - 20,
    true,
  );
  if (hasRight) words(secondary, x + w - 10, y + 17, 12, mint, 'right', w * 0.33 - 5, true);
}
function commands(d, list) {
  const { x, w, y, h } = d,
    p = run.p[0],
    height = buttonH;
  const foot = y + h - 3,
    baseY = foot - height;
  const selected = list[0],
    own = selected?.s === 0,
    group = list.length > 1;
  const all = ordersFor(list);
  const actions = [];
  const add = (id, name, style = '', size = 14) => {
    if (!actions.some((b) => b[0] === id)) actions.push([id, name, style, size]);
  };
  if (mode) {
    if (mode === 'bomb' && waitingStrike) add('strikeConfirm', '确认投弹', 'primary');
    if (mode === 'place') {
      add('place', '确认位置', 'primary');
      add('rotateSite', '转向');
      if (plan?.batch && projects(p).length > 1) add('nextSite', '下一项');
    }
    if (['move', 'march', 'rally', 'patrol', 'bomb', 'scan', 'nuke'].includes(mode) && !waitingStrike)
      add('map', '全图');
    for (const a of all) if (a[0] !== 'refund' || actions.length < 2) add(...a);
    const text =
      mode === 'place'
        ? previewError() || planTitleSafe()
        : mode === 'line'
          ? '拖出防线，松手驻守'
          : modeTitles[mode];
    if (mode === 'place' && plan && actions.length < 4) add('refund', '退款');
    displayLine(d, baseY - 40, text || '点战场下令', commandPause ? '战术暂停' : '');
    actionRow(actions, x, baseY, w, height);
    return;
  }
  if (own && D[selected.k].b) {
    add(
      'facility',
      selected.k === 'hq' ? '建造' : selected.k === 'lab' ? '研究' : producer(selected) ? '生产' : '管理',
      'primary',
    );
    if (selected.k === 'airfield') add('hangar', '机位', 'on');
  }
  if (list.some((a) => a.s === 0 && a.k === 'mcv')) add('deploy', '展开基地', 'primary');
  if (canDeployLine(list)) add('line', '布阵', 'primary');
  if (list.some(canFocus)) add('attack', '集火', canDeployLine(list) ? '' : 'primary');
  if (list.some((a) => ownUnit(a) && isArmy(a) && !isFixedWing(a))) add('march', '推进');
  if (list.length && list.every(isFieldSupport)) add('followUnit', '跟随', 'primary');
  if (list.length && list.every((a) => a.k === 'miner' && ownUnit(a))) add('mining', '采矿', 'primary');
  if (!list.length) {
    add('all', '全军', 'primary');
    add('screen', '本屏');
    add('box', '框选');
  }
  for (const [id, title, kind] of all)
    if (!['tree', 'ping', 'generator', 'sites', 'ready'].includes(id))
      add(id, title, kind === 'primary' && actions.length ? '' : kind);
  add('box', '框选');
  add('teams', '编队');
  add('ping', '敌营');
  add('plus', '放大');
  add('minus', '缩小');
  const count = actions.length <= 4 ? actions.length : 3;
  operationPages = Math.ceil(actions.length / count);
  operationPage %= operationPages;
  const visible = actions.slice(operationPage * count, (operationPage + 1) * count);
  if (operationPages > 1)
    visible.push(['more', operationPage === 0 ? '更多' : '更多 ' + (operationPage + 1), '', 13]);
  const line2 = baseY - height - 6;
  shade(0, line2 - 65, sw, sh - line2 + 65, '#03151b00', '#05171ef0');
  const label = group ? '已选 ' + list.length + ' 个单位' : selected ? shortUnitName(selected.k) : '待命';
  const small = group
    ? '点地面移动'
    : selected
      ? D[selected.k].b
        ? buildingStatus(selected)
        : unitState(selected)
      : '长按空地框选';
  displayLine(
    d,
    line2 - 39,
    commandPause && list.some((a) => a.order?.slot?.post) ? '阵线已定 · 点顶部继续' : label,
    commandPause ? '战术暂停' : small,
    teal,
  );
  const slot = squadUnits(1);
  const quick = [
    ['home', '基地'],
    ['front', sessionDrill && !completed ? '前线' : '部队'],
    slot.length ? ['recall', '1队 · ' + slot.length, 'on'] : ['teams', '编队'],
    ['map', '全图'],
  ];
  actionRow(quick, x, line2, w, height);
  footerBox = { x, y: baseY, w, h: height };
  actionRow(visible, x, baseY, w, height);
}
function planTitleSafe() {
  return plan ? (plan.batch ? planTitle() : buildName(plan.k) + ' · 拖动选址') : '选择位置';
}
function production(d) {
  const { x, w, h, y } = d,
    p = run.p[0],
    a = buildingId && run.alive(buildingId);
  const hangar = a?.k === 'airfield' && drawerType === 'slots';
  const items = hangar
    ? run.a.filter((u) => u.s === 0 && u.hp > 0 && D[u.k].air && u.homeId === a.id)
    : a && producer(a)
      ? facilityOptions(a)
      : entries.filter(
          (v) =>
            v.tab === tab &&
            (seaAvailable() || !v.water) &&
            (v.exclusive === undefined || v.exclusive === p.c),
        );
  const bh = clamp(h * 0.12, 68, 92),
    top = y + h - 3 - buttonH - bh - 46,
    cardY = top + 36;
  const count = w > 355 ? 4 : 3;
  cardPages = Math.max(1, Math.ceil(items.length / count));
  cardPage %= cardPages;
  const shown = items.slice(cardPage * count, (cardPage + 1) * count),
    cw = (w - 5 * (count - 1)) / count;
  trayBox = { x, y: cardY, w, h: bh };
  const jobs = p.queues[tab] || [];
  const text = hangar
    ? buildingStatus(a)
    : a && producer(a)
      ? buildName(a.k) + ' · 点选训练'
      : tabs[tab] + ' · 点选排队';
  const detail = jobs.length ? '在造 ' + jobs.length + ' · ' + Math.ceil(jobs[0].left) + 's' : '长按撤单';
  displayLine(d, top, text, detail, gold);
  if (!shown.length)
    words(
      hangar ? '暂无飞机 · 点训练造机' : '此处暂无可生产单位',
      x + w / 2,
      cardY + bh / 2,
      14,
      ink,
      'center',
      w,
    );
  shown.forEach((o, i) => {
    const k = hangar ? o.k : o.id,
      left = x + i * (cw + 5);
    const requirement = hangar ? '' : productionHint(k, selectedAirfield());
    const q = jobs.filter((job) => job.k === k);
    plate(left, cardY, cw, bh, q.length ? '#0b3d42f5' : seaGlass, requirement ? rim : q.length ? mint : edge);
    ui.globalAlpha = requirement ? 0.63 : 1;
    showIcon(k, left + 3, cardY + 2, cw - 6, bh - 36);
    ui.globalAlpha = 1;
    words(shortUnitName(k), left + cw / 2, cardY + bh - 26, 13, ink, 'center', cw - 6, true);
    const price = hangar
      ? flightStatus(o)
      : q.length
        ? '排队 ×' + q.length
        : requirement || fmt(costs(p.c, k));
    words(
      price,
      left + cw / 2,
      cardY + bh - 11,
      11,
      requirement ? muted : q.length ? mint : gold,
      'center',
      cw - 6,
      true,
    );
    if (q[0] && jobs[0] === q[0]) bar(left + 4, cardY + bh - 4, cw - 8, 1 - q[0].left / D[k].time);
    spot(hangar ? 'air/' + o.id : 'buy/' + k, left, cardY, cw, bh);
  });
  const options = [];
  if (hangar) options.push(['trainAir', '训练', 'primary']);
  else if (tab < 2 && projects(p).length) options.push(['sites', siteButton(p) || '调整位置', 'primary']);
  else if (tab >= 2) options.push(['batch', '×' + repeatOrder, 'on']);
  if (a && a.k === 'airfield' && !hangar) options.push(['hangar', '机位']);
  else if (a && producer(a)) options.push(['rally', '集结点']);
  else options.push(['cycle', tabs[(tab + 1) % 5] + ' ›']);
  if (cardPages > 1) options.push(['cards', cardPage + 1 + '/' + cardPages + '  ›']);
  options.push(['close', '收起']);
  actionRow(options, x, y + h - buttonH - 3, w, buttonH);
}
function strategyScreen() {
  const { x, y, w, h } = app.box;
  const p = run?.p[0],
    hall = sheet === 'setup',
    report = sheet === 'outcome' || sheet === 'finish';
  const title =
    {
      menu: '战局指挥',
      setup: '遭遇战',
      study: '技术研究院',
      tech: '阵营科技',
      teams: '编队指挥',
      outcome: defense?.state === 'won' ? '防线守住了' : '防线失守',
      finish: run?.result === 0 ? '作战胜利' : '作战失利',
      map: '战术地图',
      error: '地图载入失败',
    }[sheet] || '战局指挥';
  const state = hall ? sceneConfig : run.opt;
  const thumb = thumbs[state.map + 3];
  if (thumb) coverCrop(thumb, 0, 0, sw, sh);
  shade(0, 0, sw, sh, '#041420bc', '#061722f7');
  const short = h < 421,
    hh = short ? 38 : clamp(h * 0.124, 52, 96),
    f = clamp(h * 0.076, 48, 56);
  const left = x + 4,
    width = w - 8,
    foot = y + h - f - 2;
  if (!short) words('钢铁潮汐    /    ' + maps[state.map], left, y + 10, 12, gold, 'left', width, true);
  words(title, left, y + hh * 0.62, Math.floor(Math.min(32, hh * 0.44)), ink, 'left', width, true);
  const stack = (rows, top, bottom) => {
    const step = Math.min(76, (bottom - top) / rows.length);
    rows.forEach((items, i) => actionRow(items, left, top + i * step, width, Math.min(step - 5, 56)));
  };
  const back = () => button('back', '返回战场', left, foot, width, f, 'on', 16);
  if (hall) {
    const c = sceneConfig,
      unit = nations[c.country],
      t = y + hh;
    const rowHeight = clamp((foot - t - 80) / 5, 49, 67);
    const mapHeight = Math.max(49, foot - t - rowHeight * 3 - (short ? 55 : 69));
    coverCrop(thumb, left, t, width, mapHeight);
    shade(left, t, width, mapHeight, '#03151d00', '#03151dc2');
    const center = x + w / 2;
    button('prevMap', '‹', left + 4, t + mapHeight / 2 - 24, 48, 48, '', 26);
    button('nextMap', '›', left + width - 52, t + mapHeight / 2 - 24, 48, 48, '', 26);
    plate(center - width * 0.3, t + mapHeight / 2 - 23, width * 0.6, 46, '#001720bf', '', 5);
    words(maps[c.map], center, t + mapHeight / 2 - 6, 17, ink, 'center', width - 112, true);
    words(briefings[c.map], center, t + mapHeight / 2 + 12, 11, gold, 'center', width - 115);
    const a = t + mapHeight + 7;
    const choice = (key, items, offset = 0) =>
      items.map((v, i) => ['set/' + key + '/' + (i + offset), v, c[key] === i + offset ? 'on' : '']);
    actionRow(choice('country', factions), left, a, width, rowHeight - 5);
    const desc =
      c.country === 3 && inland(c.map) ? '纵深防御 · 火控校准增强防御塔' : unit.doctrine + ' · ' + unit.perks;
    words(desc, center, a + rowHeight + 10, 13, gold, 'center', width - 4, true);
    actionRow(
      choice('size', ['1 对 1', '三方混战', '四方混战'], 2),
      left,
      a + rowHeight + (short ? 24 : 32),
      width,
      rowHeight - 5,
    );
    actionRow(choice('diff', diffNames), left, a + rowHeight * 2 + (short ? 24 : 32), width, rowHeight - 5);
    const info =
      app.archive.status === 'loading'
        ? '正在读取存档'
        : app.archive.status === 'offline'
          ? '存档不可用 · 本局仅试玩'
          : previousChoice === 'replace'
            ? '再次点开始将替换已有存档'
            : '一辆基地车开局  ·  10,000 资金';
    words(info, center, foot - 16, 12, previousChoice === 'replace' ? '#ffb996' : muted, 'center', width);
    actionRow(
      [
        ['back', '返回'],
        ['start', previousChoice === 'replace' ? '确认开局' : '开始作战', 'primary', 16],
      ],
      left,
      foot,
      width,
      f,
    );
    return;
  }
  if (sheet === 'map') {
    const mh = Math.min(foot - y - hh - 34, width * 1.16),
      top = y + hh;
    ui.drawImage(radarCanvas, left, top, width, mh);
    spot('overview', left, top, width, mh);
    words('点地图移至目标区域', x + w / 2, top + mh + 19, 14, ink, 'center', width);
    back();
    return;
  }
  if (sheet === 'teams') {
    if (!short) words('长按保存编队，轻点选中并定位', left, y + hh + 12, 13, mint, 'left', width);
    stack(
      [
        ...squadKeys.map((n) => [
          ['team/' + n, n + ' 队   ' + squadUnits(n).length + ' 人', n === activeSlot ? 'on' : ''],
          ['fill/' + n, '补员'],
        ]),
        sectionNames.map((v, i) => ['section/' + i, v]),
      ],
      y + hh + (short ? 1 : 40),
      foot - (short ? 3 : 8),
    );
    back();
    return;
  }
  if (sheet === 'study' || sheet === 'tech') {
    const country = doctrine(run.opt.country);
    const rows = researches.map((v, i) => [
      [
        'study/' + i,
        (i === 2 ? country.research : v) +
          '   ' +
          (p.up[i] ? '已掌握' : p.study?.i === i ? '研究中' : fmt(researchCost[i])),
        p.up[i] ? 'on' : '',
      ],
    ]);
    words(country.doctrine + '   ' + country.perks, left, y + hh + 19, 14, gold, 'left', width, true);
    words(country.effect, left, y + hh + 49, 14, ink, 'left', width);
    stack(rows, y + hh + (short ? 75 : 90), foot - (short ? 5 : 54));
    back();
    return;
  }
  if (report) {
    const won = sheet === 'outcome' ? defense.state === 'won' : run.result === 0;
    words(
      clock(run.time) + '   /   击破 ' + p.kills + '   /   收入 ' + fmt(p.earned),
      left,
      y + hh + 23,
      15,
      won ? mint : gold,
      'left',
      width,
      true,
    );
    const rows = [];
    if (sheet === 'outcome') rows.push([['continueDefense', '接管基地，继续本局', 'primary']]);
    rows.push([['setup', '新建遭遇战', 'on']], [['restartDefense', '重新守卫松岭']]);
    if (storage.get('battle', null)) rows.push([['resume', '读取遭遇战存档']]);
    stack(rows, y + hh + (short ? 48 : 68), foot);
    return;
  }
  if (sheet === 'error') {
    words(loadingError, left, y + hh + 23, 12, gold, 'left', width);
    button('retry', '重新加载', left, foot, width, f, 'primary');
    return;
  }
  const rows = [[['setup', '新建遭遇战', 'primary', 16]]];
  if (sessionDrill && storage.get('battle', null)) {
    if (short) rows[0].push(['resume', '读档', 'on']);
    else rows.push([['resume', '继续上次遭遇战', 'on']]);
  }
  rows.push(
    [
      ['teams', '编队'],
      ['tech', '科技'],
      ['speed', SPEEDS[pace] + '× 速度'],
    ],
    [
      ['music', volume.music ? '配乐开' : '配乐关', volume.music ? 'on' : ''],
      ['effects', volume.effects ? '音效开' : '音效关', volume.effects ? 'on' : ''],
      ['eco', touchSettings.economy ? '省电开' : '省电关', touchSettings.economy ? 'on' : ''],
    ],
    [[sessionDrill ? 'restartDefense' : 'returnDefense', sessionDrill ? '重试防守战' : '进入防守战']],
  );
  const archive =
    writableBattle && app.archive.status === 'ok' && !app.archive.full
      ? app.preview
        ? '本机进度'
        : '云存档可用'
      : '存档未同步';
  words(
    sessionDrill
      ? '松岭防线  ·  本场不会覆盖遭遇战'
      : factions[p.c] + '  ·  ' + clock(run.time) + '  ·  ' + archive,
    left,
    y + hh + 11,
    13,
    mint,
    'left',
    width,
    true,
  );
  stack(rows, y + hh + (short ? 29 : 43), foot - (short ? 5 : 50));
  if (!short) words('长按己方单位下令，长按空地框选', x + w / 2, foot - 24, 13, muted, 'center', width);
  back();
}
