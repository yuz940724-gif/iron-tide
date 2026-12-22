// A card is not a paid order until either a tap or a valid drop. In a
// double-tap the first tap has already paid; only add a site to that job.
let draft = null,
  lastBuild = null;
function resetBuildTouch() {
  draft = lastBuild = null;
}
function unplaced(k) {
  return run.p[0].queues[D[k].tab].find((j) => j.k === k && !j.site);
}
function queueBuilding(k) {
  const q = run.p[0].queues[D[k].tab],
    before = q.slice();
  if (!run.enqueue(0, k)) return null;
  return q.find((j) => !before.includes(j));
}
function siteQuick(job) {
  const point = run.suggest(0, job.k, null, job, true);
  if (!point || !run.reserveSite(0, job, point)) {
    announce('没有合适空位 · 拖动卡片手动选址', 'error');
    return;
  }
  announce(buildName(job.k) + '已选址 · 完工自动放置', 'ready', 1.6);
}
function tapBuilding(k) {
  const t = nowMs();
  const prev = lastBuild;
  lastBuild = null;
  if (prev && prev.job.k === k && t - prev.at < 380) {
    if (!prev.job.site && run.p[0].queues[D[k].tab].includes(prev.job)) siteQuick(prev.job);
    return;
  }
  const waiting = unplaced(k);
  if (waiting && !waiting.left) {
    lastBuild = { job: waiting, at: t };
    return siteQuick(waiting);
  }
  const job = queueBuilding(k);
  if (!job) return;
  lastBuild = { job, at: t };
  announce('再点一次自动选址 · 或拖到地图', null, 1.7);
}
function dragBuilding(press, p, phase) {
  const id = press?.r?.id;
  if (!id?.startsWith('buy/') || !drawer || sheet || mode) return false;
  const k = id.slice(4);
  if (!D[k]?.b) return false;
  if (!draft) {
    const dx = press.p.x - p.x,
      dy = press.p.y - p.y;
    // A swipe *within* the tray still pages the cards.
    if (app.wide ? dx < 18 || p.x >= trayBox.x : dy < 18 || p.y >= trayBox.y) return false;
    lastBuild = null;
    const job = unplaced(k);
    draft = { k, s: 0, batch: true, dragging: true, job: job || { k }, paid: !!job };
  }
  const v = draft;
  const lift = app.wide ? 30 : 46;
  const site = run.snapSite(0, locate(p.x, p.y - lift));
  Object.assign(v, site);
  const hit = targetAt(p);
  const blocked = !!hit || (app.wide ? p.x >= trayBox.x : p.y >= trayBox.y);
  v.error = blocked ? '移到空地搭建' : (!v.paid && run.orderRequirement(0, k)) || run.siteError(0, v.job, v);
  const player = run.p[0];
  if (!v.paid && !v.error && !(k === 'power' && run.rescuePrice(0) !== null)) {
    if (player.money < costs(player.c, k)) v.error = '资金不足';
    else if (player.queues[D[k].tab].length >= BUILD_LIMIT) v.error = '建造队列已满';
  }
  if (phase === 'up') {
    draft = null;
    if (v.error) {
      announce((blocked ? '已取消' : v.error) + ' · 未新增订单', 'error');
    } else {
      const job = v.paid ? v.job : queueBuilding(k);
      if (job && run.reserveSite(0, job, v)) announce(buildName(k) + '已定位 · 完工自动放置', 'ready');
      else if (job && !v.paid) run.cancelJob(0, job);
    }
  }
  hud();
  return true;
}
function drawWithSite() {
  if (!draft) return draw();
  const previous = plan;
  plan = draft;
  try {
    draw();
  } finally {
    plan = previous;
  }
}
function fastPower() {
  panel('');
  const job = unplaced('power') || queueBuilding('power');
  if (job) siteQuick(job);
}
function drawGrid(d) {
  const p = run.p[0],
    ok = statPower(p);
  const w = Math.min(d.w, 425),
    x = d.x + (d.w - w) / 2,
    h = Math.min(d.h, 364),
    y = d.y + (d.h - h) / 2;
  const price = run.rescuePrice(0) ?? costs(p.c, 'power');
  const more = unplaced('power');
  const pending = ok && p.pendingLoad > 0;
  const rows = [
    ['发电站  × ' + (p.owned.power || 0), '供电 ' + p.out],
    ['设施常驻用电', String(p.idle)],
    ['建造、训练与研究', String(p.work)],
    [
      pending ? '新建筑还缺' : ok ? '剩余电力' : '供电不足',
      String(pending ? p.pendingLoad : Math.abs(p.out - p.use)),
    ],
  ];
  const dy = (h - 139) / rows.length;
  plate(x, y, w, h, '#071e28f8', rim, 10);
  words('基地电网', x + 15, y + 21, 18, ink, 'left', w - 150, true);
  words(
    pending ? '等待增建电站' : ok ? '运转正常' : p.idle ? '停电 · 等待复工' : '等待供电',
    x + w - 15,
    y + 21,
    14,
    ok ? mint : gold,
    'right',
    w / 2,
    true,
  );
  rows.forEach(([name, value], i) => {
    const t = y + 40 + dy * (i + 0.5);
    words(name, x + 15, t, 14, ink);
    words(value, x + w - 15, t, 15, i === 3 && !ok ? gold : mint, 'right', 115, true);
  });
  const span = w - 30;
  const cap = Math.max(p.out, p.use, 1);
  rect(x + 15, y + h - 89, span, 5, '#213947');
  if (p.idle) rect(x + 15, y + h - 89, (span * p.idle) / cap, 5, ok ? mint : '#ff9261');
  if (p.work) rect(x + 15 + (span * p.idle) / cap, y + h - 89, (span * p.work) / cap, 5, gold);
  words(
    price < costs(p.c, 'power')
      ? '停电可用剩余资金抢建，耗时 12 秒'
      : !ok && p.idle
        ? '停电暂停生产、研究、矿石入账、补给和塔防'
        : '每座供电 185 · 完工后释放生产用电',
    x + w / 2,
    y + h - 69,
    12,
    gold,
    'center',
    w - 22,
  );
  actionRow(
    [
      ['back', '返回'],
      ...(p.owned.hq
        ? [
            [
              'fastPower',
              more ? '自动选址' : (price < costs(p.c, 'power') ? '抢建 ' : '快建电站 ') + fmt(price),
              'primary',
            ],
          ]
        : []),
    ],
    x + 9,
    y + h - 54,
    w - 18,
    45,
  );
}
