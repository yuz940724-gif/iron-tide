// Layout is recomputed from the current SDK safe rectangle. Controls belong to
// the live selection or map, never to a fixed tab bar across scenes.
function actionRow(items, x, y, w, h = 48, gap = 5) {
  const bw = (w - gap * (items.length - 1)) / items.length;
  for (const [n, [id, name, style = '', size = 14, icon = '']] of items.entries())
    button(id, name, x + n * (bw + gap), y, bw, h, style, bw < 76 ? Math.min(size, 13) : size, icon);
}
function tacticalStatus({ x, y, w, h }) {
  const p = run.p[0],
    small = w < 256,
    showFocus = !mode && !drawer;
  const mw = clamp(w * 0.21, 48, 75),
    mh = small ? 44 : 57;
  const b = x + mw + 4,
    l = w - mw - 4,
    n = small || !showFocus ? 2 : 3;
  const aw = clamp((l - 76) / n - 3, 44, 54);
  const width = l - n * (aw + 3);
  const icons = width >= 76;
  const drill = sessionDrill && !completed && !drawer && !mode;
  plate(x, y + 2, mw, mh, seaGlass, edge, 5);
  ui.drawImage(radarCanvas, x + 2, y + 4, mw - 4, mh - 4);
  spot('radar', x, y, mw, mh + 2);
  if (drill) button('fullBattle', '完整对战', b, y, width, 44, 'on', width < 69 ? 11 : 13);
  else {
    const blackout = !statPower(p) && p.idle > 0;
    const needPower = restartNeeded(p) && p.hadPower;
    plate(b, y + 2, width, 40, blackout ? '#501e1ff5' : seaGlass, blackout ? '#ff9f72' : rim, 5);
    spot('grid', b, y, width, 44);
    if (p.out)
      bar(
        b + 6,
        y + 38,
        width - 12,
        p.use / p.out,
        p.use > p.out ? '#ff876a' : p.use > p.out * 0.85 ? gold : mint,
      );
    if (icons) {
      glyph('funds', b + 4, y + 6, 14, 2);
      glyph('power', b + 4, y + 22, 14, statPower(p) ? 3 : 2);
    }
    const indent = icons ? 21 : 5;
    const balance = blackout
      ? '停电 · 补电'
      : needPower
        ? '缺电 · 补电'
        : !p.out
          ? p.owned.hq
            ? '待供电'
            : '待展开'
          : p.use + '/' + p.out;
    words(fmt(p.money), b + indent, y + 13, 13, gold, 'left', width - indent - 4, true);
    words(balance, b + indent, y + 29, 12, statPower(p) ? mint : '#ffad8d', 'left', width - indent - 4, true);
  }
  const r = x + w;
  const tx = r - aw - (n - 1) * (aw + 3);
  button('tactical', commandPause ? '继续' : '暂停', tx, y, aw, 44, commandPause ? 'primary' : '', 13);
  if (showFocus)
    button('focusView', '聚焦', small ? r - aw : r - aw * 2 - 3, small ? y + 46 : y, aw, 44, '', 13);
  button('menu', '战局', r - aw, y, aw, 44, '', 13);
  const q = projects(p),
    cap = sessionDrill && !completed ? '防守 ' + defense.wave + '/3' : fieldTitle(run);
  if (!small) {
    plate(b, y + 44, l, 17, '#061d26c7', '', 3);
    words(cap, b + 6, y + 53, 11, mint, 'left', l * 0.5 - 6, true);
    words(clock(run.time) + '   ' + SPEEDS[pace] + '×', r - 6, y + 53, 11, ink, 'right', l * 0.5 - 6, true);
  }
  if (q.length && !mode) {
    const job = q.find((j) => !j.left && !j.site) || q[0];
    const u = clamp(w * 0.42, 95, 137),
      top = y + (small ? 46 : 64);
    plate(x, top + 2, u, 40, seaGlass, '#ac995c', 5);
    const name = buildName(job.k) + (q.length > 1 ? ' +' + (q.length - 1) : '');
    const state =
      job.k !== 'power' && (!statPower(p) || needsCapacity(p, job.k))
        ? '等待供电'
        : job.site
          ? '自动放置 · ' + Math.ceil(job.left) + 's'
          : job.left
            ? '预选位置'
            : '待放置';
    words(name, x + 7, top + 13, 12, gold, 'left', u - 14, true);
    words(state, x + 7, top + 28, 11, ink, 'left', u - 14);
    bar(x + 5, top + 37, u - 10, 1 - job.left / Math.max(1, job.duration || D[job.k].time));
    spot('queue', x, top, u, 44);
  }
  if (activeDanger() && !mode && !onScreen(danger)) {
    const span = Math.min(102, w * 0.4);
    button(
      'danger',
      shortUnitName(danger.k) + '遇袭',
      r - span,
      y + (small ? 91 : 64),
      span,
      44,
      'alert',
      12,
    );
  }
  const pulse = incomePulses.get('hud');
  if (!drill && pulse && nowMs() - pulse.at < 850 && !q.length) {
    words('+' + pulse.amount, b + 8, y + 72 - (nowMs() - pulse.at) * 0.009, 14, mint, 'left', 110, true);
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
// A contextual strip stays beside the player's thumb. No cycling pages:
// less frequent commands share one paused tactical screen.
function thumbRow(items, x, y, w, h) {
  const gap = 3;
  const bw = (w - (items.length - 1) * gap) / items.length;
  items.forEach(([id, text, icon, accent], i) => {
    button(id, text, x + i * (bw + gap), y, bw, h, accent, 13, icon);
  });
}
function cameraChip(d, y) {
  const { x, w } = d;
  const watched = tracking.watching.some(ownUnit);
  const near = cam.z > 2.4;
  if (!watched && !recallable()) {
    if (!near) return 0;
    button('inspect', '拉远', x + w - 64, y, 64, 44, 'on');
    return 70;
  }
  const locked = watched && tracking.locked;
  const label = locked ? '跟随中' : watched ? '跟随' : tracking.army.some(ownUnit) ? '回前线' : '选部队';
  const width = clamp(w * 0.23, 66, 86),
    l = x + w - width;
  const zoom = !drawer && (watched || near) ? clamp(w * 0.16, 45, 58) : 0;
  if (zoom) button('inspect', near ? '拉远' : '近景', l - 6 - zoom, y, zoom, 44, near ? 'on' : '', 14);
  const color = locked ? mint : gold;
  plate(l, y + 5, width, 34, locked ? '#073738fa' : '#15232bfa', color, 5);
  glyph(watched ? 'aim' : 'troop', l + 5, y + 14, 16, locked ? 3 : 2);
  words(label, l + 22 + (width - 26) / 2, y + 22, 12, color, 'center', width - 26, true);
  spot(watched ? 'camera' : 'front', l, y, width, 44);
  return width + 6 + (zoom ? zoom + 6 : 0);
}
function fieldLine(d, y, primary, secondary) {
  const { x, w } = d,
    ww = app.wide ? w : w - cameraChip(d, y);
  const message = nowMs() < toastUntil && screenMessage;
  plate(x, y + 3, ww, 38, '#081d26db', '', 5);
  if (message) {
    const pieces = screenMessage.split(' · ');
    words(pieces[0], x + 10, y + (pieces.length === 1 ? 22 : 14), 13, gold, 'left', ww - 18, true);
    if (pieces.length > 1) words(pieces.slice(1).join(' · '), x + 10, y + 31, 12, ink, 'left', ww - 18);
  } else {
    words(primary, x + 10, y + 14, 14, ink, 'left', ww - 18, true);
    words(secondary, x + 10, y + 31, 12, mint, 'left', ww - 18);
  }
}
function commandList(list) {
  const options = [],
    add = (id, name, style = '') => {
      if (!options.some((o) => o[0] === id)) options.push([id, name, style, 13]);
    };
  const own = list.filter(ownUnit);
  if (own.some(canFocus)) add('attack', '集火', 'primary');
  if (canDeployLine(list)) add('line', '布阵');
  if (own.some((a) => isArmy(a) && !isFixedWing(a))) add('advance', '全图推进', 'on');
  if (own.length && own.every(isFieldSupport)) add('followUnit', '护送');
  if (own.length && own.every((a) => a.k === 'miner')) add('mining', '采矿');
  for (const [id, label, kind] of ordersFor(list)) {
    if (
      [
        'tree',
        'ping',
        'generator',
        'sites',
        'ready',
        'screen',
        'box',
        'deselect',
        'all',
        'multi',
        'march',
      ].includes(id)
    )
      continue;
    add(id, label, kind === 'primary' ? '' : kind);
  }
  if (own.length && !own.some(isArmy)) add('move', '移动');
  add('screen', '本屏');
  add('all', '全军');
  add('box', '框选');
  add('multi', adding ? '结束加选' : '加选', adding ? 'on' : '');
  add('teams', '编队', 'on');
  add('map', '全图');
  add('ping', '敌营');
  if (list.length) add('deselect', '取消选择');
  return options;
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
  const armed = list.filter((a) => ownUnit(a) && isArmy(a));
  const waiting = !list.length || !own;
  const key = [],
    push = (...o) => key.push(o);
  let title = group ? '已选 ' + list.length + ' 个单位' : selected ? shortUnitName(selected.k) : '选择部队';
  let hint = '点地推进 · 点敌集火';
  const quickDefense = sessionDrill && !completed;
  if (waiting) {
    push('home', '基地', 'base');
    push('army', '全军', 'troop', 'primary');
    push('box', '框选', 'box');
    hint = '点选己方 · 长按空地框选';
  } else if (D[selected.k].b) {
    if (selected.k === 'hq') push('facility', '建造', 'build', 'primary');
    else push('home', '基地', 'base');
    if (selected.k === 'lab') push('research', '研究', 'tree', 'primary');
    else if (producer(selected)) push('facility', '生产', 'build', 'primary');
    else if (D[selected.k].price) push('repair', selected.repair ? '停修' : '维修', 'repair');
    if (selected.k === 'hq') push('map', '全图', 'scan');
    hint = buildingStatus(selected);
  } else if (selected.k === 'mcv' && !group) {
    push('deploy', '展开基地', 'base', 'primary');
    push('map', '全图', 'scan');
    hint = '点空地移动 · 点车展开';
  } else {
    push('home', '基地', 'base');
    if (armed.length && armed.every(isFixedWing)) {
      if (armed.some((a) => a.k === 'jet')) push('bomb', '轰炸', 'strike', 'primary');
      if (armed.some((a) => a.k === 'fighter')) push('patrol', '巡逻', 'patrol', 'primary');
      if (key.length < 3) push('return', '返航', 'return');
      hint = group ? '选定空域 · 自动返航' : flightStatus(selected);
    } else if (list.every(isFieldSupport)) {
      push('followUnit', '护送', 'repair', 'primary');
      push('stop', '停止', 'stop');
      hint = '点友军跟队支援';
    } else if (list.every((a) => a.k === 'miner')) {
      push('mining', '采矿', 'funds', 'primary');
      push('resumeMine', '自动', 'forward');
      hint = '点矿区指定开采';
    } else if (!armed.length) {
      push('map', '全图', 'scan');
      push('stop', '停止', 'stop');
      hint = selected.k === 'engineer' ? '点油井或受损建筑' : '点空地移动';
    } else {
      if (canDeployLine(list)) push('line', '布阵', 'troop', quickDefense ? 'primary' : '');
      else push('attack', '集火', 'aim');
      if (quickDefense && canDeployLine(list)) push('attack', '集火', 'aim');
      else push('advance', '推进', 'forward', 'primary');
    }
  }
  if (adding) hint = '加选中 · 点单位增减';
  else if (commandPause)
    hint = list.some((a) => a.order?.slot?.post) ? '布阵完成 · 点继续' : '已暂停 · 可继续下令';
  if (selected && inspectHUD(selected)) {
    title = shortUnitName(selected.k) + '   ' + Math.ceil(selected.hp) + ' / ' + selected.max;
    if (isFixedWing(selected)) hint = flightStatus(selected);
    else if (!commandPause) hint = tracking.locked ? '跟随近景 · 双指可缩放' : '自由近景 · 双指可缩放';
  }
  push('more', '指令', '');
  if (app.wide) {
    const n = key.length > 2 ? 2 : 1;
    const lineY = foot - (height + 1) * n - 44;
    fieldLine(d, lineY, title, hint);
    if (n === 2) thumbRow(key.slice(0, 2), x, lineY + 45, w, height);
    thumbRow(key.slice((n - 1) * 2), x, baseY, w, height);
    cameraChip(
      { ...d, w: Math.min(w, app.box.w - w - 8), x: x - Math.min(w, app.box.w - w - 8) - 8 },
      foot - 44,
    );
  } else {
    const lineY = baseY - 44;
    shade(0, lineY - 30, sw, sh - lineY + 30, '#03151b00', '#05171ec7');
    fieldLine(d, lineY, title, hint);
    thumbRow(key, x, baseY, w, height);
  }
}
function planTitleSafe() {
  return plan ? (plan.batch ? planTitle() : buildName(plan.k) + ' · 拖动选址') : '选择位置';
}
const briefNeeds = {};
for (const k of Object.keys(buildNames)) briefNeeds['需要' + D[k].name] = '需' + buildName(k);

// The heading always reserves the same 44 units. Queueing the first job
// can then reveal auto-placement without moving cards under a second tap.
function compactHeading(x, y, w, text) {
  const note = draft
    ? draft.error || '松手搭建 · ' + buildName(draft.k)
    : (nowMs() < toastUntil && screenMessage) || text;
  const lines = note.length > 9 ? note.split(/ · |，/) : [note];
  const tint = draft && !draft.error ? mint : gold;
  plate(x, y + 2, w, 39, seaGlass, draft ? tint : '', 5);
  words(lines[0], x + w / 2, y + (lines.length > 1 ? 14 : 22), 12, tint, 'center', w - 8, true);
  if (lines.length > 1)
    words(lines.slice(1).join(' · '), x + w / 2, y + 29, 11, ink, 'center', w - 8);
}
function production(d) {
  const { x, w, h, y, compact } = d,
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
  const wide = app.wide,
    cols = wide ? 2 : w > 355 ? 4 : 3;
  const reserved = compact ? 144 : 146;
  const bh = wide ? Math.min(79, (h - reserved) / 2) : clamp(h * 0.097, 65, 74),
    top = wide ? y + h - 2 * bh - reserved : y + h - 3 - buttonH - bh - 46,
    cardY = top + (wide ? 45 : 36);
  const count = wide ? 4 : cols;
  cardPages = Math.max(1, Math.ceil(items.length / count));
  cardPage %= cardPages;
  const shown = items.slice(cardPage * count, (cardPage + 1) * count),
    cw = (w - 5 * (cols - 1)) / cols;
  trayBox = { x, y: cardY, w, h: wide ? 2 * bh + 5 : bh, compact, top };
  const jobs = p.queues[tab] || [];
  const text = hangar
    ? buildingStatus(a)
    : tab < 2
      ? compact
        ? '拖放 · 双击快建'
        : '拖到地图 · 双击快建'
      : a && producer(a)
        ? buildName(a.k) + ' · 点选训练'
        : tabs[tab] + ' · 点选排队';
  const detail = jobs.length ? '在造 ' + jobs.length + ' · ' + Math.ceil(jobs[0].left) + 's' : '长按撤单';
  const lineY = wide ? top : top - 13;
  const gap = wide ? 0 : cameraChip(d, lineY);
  if (wide) cameraChip({ ...d, x: x - w - 8 }, y + h - 48);
  const unplanned = tab < 2 && projects(p).some((job) => !job.site);
  const room = w - gap;
  if (unplanned && !draft) {
    const span = room < 188 ? room : Math.min(119, room * 0.48);
    button('autoSites', '自动选址', x + room - span, lineY, span, 44, 'primary', 14);
    if (room >= 188) displayLine({ ...d, w: room - span - 5 }, wide ? top + 5 : top, detail, '', gold);
  } else if (compact) {
    compactHeading(x, lineY, w, text);
  } else {
    if (draft) {
      plate(x, lineY, room, 44, seaGlass, draft.error ? '#ff9f72' : mint);
      words(
        draft.error || '松手搭建 · ' + buildName(draft.k),
        x + room / 2,
        lineY + 22,
        14,
        draft.error ? gold : mint,
        'center',
        room - 12,
        true,
      );
    } else displayLine({ ...d, w: room }, wide ? top + 5 : top, text, room > 286 ? detail : '', gold);
  }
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
  const pressed = compact && presses.size ? presses.values().next().value.r?.id : '';
  shown.forEach((o, i) => {
    const k = hangar ? o.k : o.id,
      left = x + (i % cols) * (cw + 5),
      cy = cardY + Math.floor(i / cols) * (bh + 5);
    const id = hangar ? 'air/' + o.id : 'buy/' + k;
    const heldCard = pressed === id;
    const requirement = hangar ? '' : productionHint(k, selectedAirfield());
    const q = (p.queues[D[k].tab] || []).filter((job) => job.k === k);
    plate(
      left,
      cy,
      cw,
      bh,
      heldCard ? '#165151' : q.length ? '#0b3d42f5' : seaGlass,
      heldCard ? gold : requirement ? rim : q.length ? mint : edge,
      compact ? 5 : 7,
    );
    const badge = !hangar && bh >= 64;
    const inset = compact && badge ? 18 : 2;
    const name = compact && D[k].b ? buildName(k) : shortUnitName(k);
    ui.globalAlpha = requirement ? 0.63 : 1;
    showIcon(k, left + 3, cy + inset, cw - 6, bh - inset - (compact ? 29 : 34));
    ui.globalAlpha = 1;
    words(
      name,
      left + cw / 2,
      cy + bh - (compact ? 23 : 26),
      compact && name.length > 3 ? 12 : 13,
      ink,
      'center',
      cw - 6,
      true,
    );
    if (badge) {
      const watts = D[k].b ? D[k].power : -loadFor(k);
      const span = watts > 0 ? 47 : 39;
      plate(left + cw - span - 2, cy + 2, span, 17, '#061720e8', '', 3);
      glyph('power', left + cw - span, cy + 4, 13, watts > 0 ? 3 : 2);
      words(
        (watts > 0 ? '+' : '') + watts,
        left + cw - 5,
        cy + 11,
        11,
        watts > 0 ? mint : gold,
        'right',
        span - 16,
        true,
      );
    }
    const price = hangar
      ? flightStatus(o)
      : q.length
        ? '排队 ×' + q.length
        : requirement || fmt(k === 'power' ? (run.rescuePrice(0) ?? costs(p.c, k)) : costs(p.c, k));
    words(
      compact ? briefNeeds[price] || price : price,
      left + cw / 2,
      cy + bh - (compact ? 10 : 11),
      11,
      requirement ? muted : q.length ? mint : gold,
      'center',
      cw - 6,
      true,
    );
    if (q[0] && p.queues[D[k].tab][0] === q[0])
      bar(left + 4, cy + bh - 4, cw - 8, 1 - q[0].left / (q[0].duration || D[k].time));
    spot(id, left, cy, cw, bh);
  });
  const options = [];
  if (hangar) options.push(['trainAir', '训练', 'primary']);
  else if (tab < 2 && projects(p).length) options.push(['sites', unplanned ? '手动选址' : '调整位置', 'on']);
  else if (tab >= 2) options.push(['batch', '×' + repeatOrder, 'on']);
  if (a && a.k === 'airfield' && !hangar) options.push(['hangar', '机位']);
  else if (a && producer(a)) options.push(['rally', '集结点']);
  else options.push(['cycle', tabs[(tab + 1) % 5] + ' ›']);
  if (cardPages > 1) options.push(['cards', cardPage + 1 + '/' + cardPages + '  ›']);
  options.push(['close', '收起']);
  if (compact) {
    // Keep category and next-page fixed when site tools appear. Keep
    // collapse at bottom right even when there is only one page.
    const site = options[0][0] === 'sites' ? options.shift() : null;
    const bottom = options.splice(Math.min(2, options.length - 1));
    if (site) bottom.unshift(site);
    actionRow(options, x, y + h - 91, w, 44);
    actionRow(bottom, x, y + h - 47, w, 44);
  } else if (wide) {
    if (options.length > 2) {
      actionRow(options.slice(0, 2), x, y + h - 91, w, 44);
      actionRow(options.slice(2), x, y + h - 47, w, 44);
    } else actionRow(options, x, y + h - 91, w, 44);
  } else actionRow(options, x, y + h - buttonH - 3, w, buttonH);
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
      commands: '作战指令',
      map: mode === 'march' ? '点地图下令推进' : '战术地图',
      error: '地图载入失败',
    }[sheet] || '战局指挥';
  const state = hall ? sceneConfig : run.opt;
  const thumb = thumbs[state.map + 3];
  if (thumb) coverCrop(thumb, 0, 0, sw, sh);
  shade(0, 0, sw, sh, '#041420bc', '#061722f7');
  if (sheet === 'grid') return drawGrid(app.box);
  if (app.wide && hall) return wideSetup(app.box, thumb);
  if (app.wide && sheet === 'map') return wideMap(app.box, title);
  const short = h < 421,
    hh = short ? 38 : clamp(h * 0.124, 52, 96),
    f = clamp(h * 0.076, 48, 56);
  const left = x + 4,
    width = w - 8,
    foot = y + h - f - 2;
  const switchable = app.canTurn && (hall || sheet === 'menu');
  const titleWidth = width - (switchable ? 82 : 0);
  if (switchable)
    button('flipBattle', app.turned ? '切回竖屏' : '横握对战', left + width - 78, y, 78, 44, 'on', 13);
  if (!short) words('钢铁潮汐    /    ' + maps[state.map], left, y + 10, 12, gold, 'left', titleWidth, true);
  words(title, left, y + hh * 0.62, Math.floor(Math.min(32, hh * 0.44)), ink, 'left', titleWidth, true);
  const stack = (rows, top, bottom) => {
    if (app.wide && bottom - top < rows.length * 49) {
      const count =
        sheet === 'teams'
          ? 4
          : Math.max(
              2,
              Math.min(4, Math.ceil(rows.flat().length / Math.max(1, Math.floor((bottom - top) / 49)))),
            );
      const items = rows.flat();
      rows = [];
      for (let i = 0; i < items.length; i += count) rows.push(items.slice(i, i + count));
    }
    const step = Math.min(76, (bottom - top) / rows.length);
    rows.forEach((items, i) => actionRow(items, left, top + i * step, width, Math.min(step - 5, 56)));
  };
  const back = () =>
    button(
      'back',
      sheet === 'map' && mode === 'march' ? '取消推进' : '返回战场',
      left,
      foot,
      width,
      f,
      'on',
      16,
    );
  if (sheet === 'commands') {
    const choices = commandList(picked());
    const top = y + hh;
    const cols = app.wide
      ? Math.max(4, Math.ceil(choices.length / Math.max(1, Math.floor((foot - top - 2) / 49))))
      : choices.length > 15 || h < 450
        ? 4
        : 3;
    const n = Math.ceil(choices.length / cols);
    const step = Math.min(72, (foot - top - 2) / n);
    const cell = (width - 5 * (cols - 1)) / cols;
    choices.forEach(([id, text, style, size], i) => {
      button(
        id,
        text,
        left + (i % cols) * (cell + 5),
        top + Math.floor(i / cols) * step,
        cell,
        Math.min(58, step - 5),
        style,
        size,
      );
    });
    back();
    return;
  }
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
        ...(sessionDrill && storage.get('battle', null) ? [['resume', '继续上局', 'on']] : []),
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
    // The source radar is isometric (2:1 ground projection). Never stretch it
    // to fill the height of a portrait screen or the dots stop matching taps.
    const advance = mode === 'march';
    const sides = advance
      ? run.p.map((p, i) => i).filter((i) => i > 0 && base(i)?.hp > 0 && run.visible(base(i)))
      : [];
    const shortcuts = sides.length !== 0;
    const available = foot - y - hh;
    const mw = Math.min(
      width,
      ((available - (shortcuts ? 93 : 44)) * radarCanvas.width) / radarCanvas.height,
    );
    const mh = (mw * radarCanvas.height) / radarCanvas.width;
    const mx = x + (w - mw) / 2;
    const top = y + hh + Math.max(0, (available - mh - (shortcuts ? 118 : 60)) * 0.34);
    plate(mx - 2, top - 2, mw + 4, mh + 4, seaGlass, edge, 2);
    ui.drawImage(radarCanvas, mx, top, mw, mh);
    spot('overview', mx, top, mw, mh);
    const caption = advance
      ? '沿途自动迎敌 · 镜头跟随部队'
      : mode === 'bomb'
        ? '点轰炸位置，再确认投弹'
        : mode === 'patrol'
          ? '点地图指定巡逻区'
          : '点地图移至目标区域';
    words(caption, x + w / 2, top + mh + 18, 13, ink, 'center', width);
    if (shortcuts) {
      const cy = Math.min(foot - f - 5, top + mh + (short ? 33 : 54));
      const cw = (width - 5 * (sides.length - 1)) / sides.length;
      sides.forEach((side, i) => {
        const a = base(side),
          col = teamColors[side];
        const px = mx + (mw * a.x) / W,
          py = top + (mh * a.y) / H;
        ui.strokeStyle = col;
        ui.lineWidth = 2;
        ui.beginPath();
        ui.arc(px, py, 11, 0, Math.PI * 2);
        ui.stroke();
        const bx = left + (cw + 5) * i;
        const label = (cw >= 90 ? '进攻' : '') + factions[run.p[side].c];
        button('push/' + side, label, bx, cy, cw, f, '', 14);
        rect(bx + 9, cy + 2, cw - 18, 3, col);
      });
    }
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

function wideSetup({ x, y, w, h }, thumb) {
  const c = sceneConfig,
    unit = nations[c.country];
  const left = Math.round(w * 0.4),
    col = x + left + 14,
    right = w - left - 14;
  const cardH = h - 58,
    center = x + left / 2;
  const step = Math.min(68, (h - 83) / 3);
  const top = y + Math.max(0, (h - step * 3 - 82) * 0.5);
  coverCrop(thumb, x, y, left, cardH);
  shade(x, y, left, cardH, '#02182228', '#051517da');
  plate(x + 8, y + 8, 87, 27, '#071e27d9', '', 4);
  words('遭 遇 战', x + 51, y + 22, 14, ink, 'center', 80, true);
  if (app.canTurn) button('flipBattle', '切回竖屏', x + left - 81, y, 78, 44, 'on', 13);
  button('prevMap', '‹', x + 5, y + cardH / 2 - 23, 46, 46, '', 25);
  button('nextMap', '›', x + left - 51, y + cardH / 2 - 23, 46, 46, '', 25);
  words(maps[c.map], center, y + cardH - 43, 21, ink, 'center', left - 18, true);
  words(briefings[c.map], center, y + cardH - 18, 12, gold, 'center', left - 16);
  button('back', '返回', x, y + h - 49, left, 48);
  const select = (key, set, offset = 0) =>
    set.map((v, i) => ['set/' + key + '/' + (i + offset), v, c[key] === i + offset ? 'on' : '']);
  actionRow(select('country', factions), col, top, right, step - 5);
  const desc =
    c.country === 3 && inland(c.map) ? '纵深防御 · 火控校准增强防御塔' : unit.doctrine + ' · ' + unit.perks;
  words(desc, col + right / 2, top + step + 10, 13, gold, 'center', right - 6, true);
  actionRow(select('size', ['1 对 1', '三方混战', '四方混战'], 2), col, top + step + 24, right, step - 5);
  actionRow(select('diff', diffNames), col, top + step * 2 + 24, right, step - 5);
  const info =
    app.archive.status === 'loading'
      ? '正在读取存档'
      : app.archive.status === 'offline'
        ? '存档不可用 · 本局仅试玩'
        : previousChoice === 'replace'
          ? '再次点开始将替换已有存档'
          : '一辆基地车开局  ·  10,000 资金';
  if (h >= 344)
    words(info, col + right / 2, y + h - 62, 12, previousChoice === 'replace' ? gold : ink, 'center', right);
  else {
    plate(x + 6, y + 42, left - 12, 24, '#071e27d9', '', 3);
    words(info, center, y + 54, 12, previousChoice === 'replace' ? gold : ink, 'center', left - 18);
  }
  actionRow(
    [
      ...(sessionDrill && storage.get('battle', null) ? [['resume', '继续上局', 'on']] : []),
      ['start', previousChoice === 'replace' ? '确认开局' : '开始作战', 'primary', 16],
    ],
    col,
    y + h - 49,
    right,
    48,
  );
}

function wideMap({ x, y, w, h }, title) {
  const right = clamp(w * 0.27, 160, 252);
  const mw = Math.min(w - right - 12, (h * radarCanvas.width) / radarCanvas.height);
  const mh = (mw * radarCanvas.height) / radarCanvas.width,
    mx = x + (w - right - 12 - mw) / 2,
    my = y + (h - mh) / 2;
  ui.drawImage(radarCanvas, mx, my, mw, mh);
  spot('overview', mx, my, mw, mh);
  const col = x + w - right;
  words(title, col, y + 14, 17, ink, 'left', right, true);
  const march = mode === 'march';
  words(
    march
      ? '点敌营或地图推进'
      : mode === 'bomb'
        ? '点地图指定轰炸位置'
        : mode === 'patrol'
          ? '点地图指定巡逻区'
          : '点地图移至目标区域',
    col,
    y + 39,
    13,
    mint,
    'left',
    right,
  );
  let by = y + 55;
  if (march)
    for (let i = 1; i < run.p.length; i++) {
      const b = base(i);
      if (!b?.hp || !run.visible(b)) continue;
      button('push/' + i, '进攻' + factions[run.p[i].c], col, by, right, 44);
      rect(col + 6, by + 2, right - 12, 3, teamColors[i]);
      by += 48;
    }
  button('back', march ? '取消推进' : '返回战场', col, y + h - 45, right, 44, 'on');
}
