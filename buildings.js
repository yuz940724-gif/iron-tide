'use strict';
// Direct orders stay attached to the structure that the player tapped.
const buildingMenu = $('buildingMenu');
let menuStamp = '',
  menuView = '';
const productionTabs = {
  hq: 0,
  power: 0,
  refinery: 0,
  barracks: 2,
  factory: 3,
  dock: 4,
  airfield: 4,
  turret: 1,
  flak: 1,
  sam: 1,
};
function openBuilding(a) {
  if (a.s !== 0) return;
  toastUntil = 0;
  tab = productionTabs[a.k] ?? tab;
  choose([a]);
  if (a.k === 'lab') return studyMenu();
  if (a.k === 'hq') {
    const finished = run.p[0].queues.slice(0, 2).find((q) => q[0]?.left === 0);
    if (finished) return openPlan(finished[0].k);
  }
  buildingId = a.id;
  menuStamp = '';
  hud();
}
function facilityOptions(a) {
  const c = run.p[0].c;
  if (a.k === 'hq') return entries.filter((d) => d.b && d.tab >= 0);
  if (a.k === 'power') return [D.power, D.refinery, D.barracks];
  if (a.k === 'refinery') return [D.miner, D.refinery, D.factory];
  if (D[a.k].damage) return [D.turret, D.flak, D.sam, D.missile];
  return entries.filter((d) => d.from === a.k && (d.exclusive === undefined || d.exclusive === c));
}
function buildingStatus(a) {
  const p = run.p[0];
  if (a.k === 'airfield') return '机位 ' + (AIRFIELD_CAP - run.airfieldSlots(a).free) + '/' + AIRFIELD_CAP;
  if (a.k === 'power') return '供电 +' + D.power.power;
  if (a.k === 'refinery') return '矿车 ×' + (p.owned.miner || 0);
  if (a.k === 'oil') return '每秒 +12';
  if (D[a.k].damage) return statPower(p) ? weaponText(p, a.k) : '缺电停机';
  return Math.ceil(a.hp) + ' / ' + a.max;
}
function updateHangar(field) {
  const wing = run.a.filter((a) => a.s === 0 && a.hp > 0 && a.homeId === field.id && D[a.k].air);
  const queue = run.p[0].queues[D.jet.tab];
  const jobs = queue.filter((j) => j.sourceId === field.id && D[j.k].air);
  const buttons = buildingMenu.querySelectorAll('.hangar button');
  buttons.forEach((button, i) => {
    const aircraft = wing[i],
      job = jobs[i - wing.length],
      k = (aircraft || job)?.k;
    const damaged = aircraft && isAirRepairing(aircraft);
    const state = !k
      ? '空位'
      : job
      ? queue[0] === job
        ? '生产中'
        : '排队'
      : damaged
      ? unitState(aircraft)
      : aircraft.flight === 'resupply'
      ? statPower(run.p[0])
        ? '补给' + Math.ceil(aircraft.refill) + 's'
        : '缺电'
      : unitState(aircraft);
    const name = k ? shortUnitName(k) : '0' + (i + 1);
    const hp = damaged ? Math.floor((100 * aircraft.hp) / aircraft.max) + '%' : '';
    const label = name + ' · ' + state + (hp ? ' ' + hp : '');
    if (button.title !== label) {
      button.title = label;
      button.querySelector('b').textContent = name;
      button.querySelector('small').textContent = state;
      button.className = job ? 'pending' : damaged ? 'repairing' : aircraft?.flight === 'ready' ? 'armed' : '';
      button.style.setProperty('--repair-hp', hp);
      button.setAttribute('aria-label', label);
    }
    button.disabled = !aircraft;
    button.dataset.plane = aircraft?.id || '';
  });
}
function updateBuildingMenu(a) {
  if (!a || buildingId !== a.id || a.s !== 0 || mode || !D[a.k].b) {
    buildingMenu.hidden = true;
    return;
  }
  const opts = facilityOptions(a),
    p = run.p[0];
  const skill = a.k === 'radar' ? 'scan' : a.k === 'missile' ? 'nuke' : '';
  const canFix = a.hp < a.max && a.k !== 'oil';
  const stamp = [a.id, canFix, a.repair, !!a.rally].join('/');
  if (stamp !== menuStamp) {
    const action = (id, title, key) =>
      `<button data-a="${id}" title="${title}" aria-label="${title}">${icon(key)}</button>`;
    const cards = opts
      .map(
        (d) =>
          `<button data-quick="${d.id}" aria-label="${d.name}"><img draggable="false" alt="" src="${portrait(
            d.id
          )}"><b>${d.name}</b><small></small></button>`
      )
      .join('');
    const name = a.k === 'oil' ? '油井' : D[a.k].name;
    buildingMenu.innerHTML =
      `<div class="facility"><b>${name}</b><span></span>` +
      (canFix ? action('repair', a.repair ? '停止维修' : '维修', 'repair') : '') +
      (D[a.k].price ? action('sell', '回收', 'sell') : '') +
      action('deselect', '关闭', 'close') +
      '</div>' +
      (cards
        ? `<div class="quickRow"><div class="quickCards">${cards}</div>` +
          (opts.length > 4 ? `<button data-more aria-label="下一组">${icon('right')}</button>` : '') +
          '</div>'
        : '') +
      (a.k === 'airfield'
        ? '<div class="hangar">' +
          '<button disabled><b></b><small></small></button>'.repeat(AIRFIELD_CAP) +
          '</div>'
        : '') +
      (skill ? btn(skill, '', skill === 'scan' ? 'scan' : 'strike', 'facilitySkill') : '') +
      (producer(a)
        ? '<div class="flagRow">' +
          btn('rally', a.rally ? '更改集结点' : a.k === 'dock' ? '点水面设集结点' : '点空地设集结点', 'flag') +
          (a.rally ? btn('clearRally', '清除') : '') +
          '</div>'
        : '');
    menuStamp = stamp;
    buildingMenu.hidden = false;
  }
  if (a.k === 'airfield') updateHangar(a);
  const status = buildingMenu.querySelector('.facility span');
  status.textContent = buildingStatus(a);
  status.classList.toggle('damaged', canFix);
  if (skill) {
    const button = buildingMenu.querySelector('.facilitySkill');
    const busy = !statPower(p) || p[skill] > 0;
    button.disabled = busy;
    button.textContent = !statPower(p)
      ? '电力不足'
      : busy
      ? '充能 ' + Math.ceil(p[skill]) + ' 秒'
      : skill === 'scan'
      ? '定点侦察'
      : '选择打击目标';
  }
  for (const button of buildingMenu.querySelectorAll('[data-quick]')) {
    const k = button.dataset.quick,
      d = D[k],
      req = productionHint(k, a.id);
    const queue = p.queues[d.tab],
      orders = queue.filter((j) => j.k === k && (!d.air || j.sourceId === a.id)),
      count = orders.length;
    const job = orders[0] === queue[0] ? orders[0] : null;
    const done = d.b && job && !job.left;
    const hint = done
      ? '点此放置'
      : job
      ? Math.ceil(job.left) + 's' + (count > 1 ? ' ×' + count : '')
      : count
      ? '排队 ×' + count
      : req
      ? req === '机位已满'
        ? req
        : '未解锁'
      : '$' + fmt(costs(p.c, k));
    button.classList.toggle('locked', !!req && !count);
    button.classList.toggle('ready', !!done);
    button.classList.toggle('queued', !!count);
    button.querySelector('small').textContent = hint;
    button.title = d.name + ' · ' + (req || hint);
  }
  positionMenu(a);
}
function followBuilding() {
  if (menuView !== [cam.x, cam.y, cam.z, vw, vh].join('/')) {
    const a = run.alive(buildingId);
    if (a && sel.has(a.id) && a.s === 0) positionMenu(a);
    else buildingMenu.hidden = true;
  }
}
function positionMenu(a) {
  menuView = [cam.x, cam.y, cam.z, vw, vh].join('/');
  const pt = project(a);
  buildingMenu.hidden = pt.x < 0 || pt.x > vw || pt.y < 0 || pt.y > vh;
  if (buildingMenu.hidden) return;
  const width = buildingMenu.offsetWidth,
    height = buildingMenu.offsetHeight;
  const top = 5,
    bottom = Math.max(
      top,
      vh -
        height -
        (getComputedStyle($('commands')).position === 'static' ? 6 : $('commands').offsetHeight + 15)
    );
  // Choose an open side of the structure so the next building remains tappable.
  // Leave the four apron positions and repair numbers visible when the hangar fits beside them.
  const apron = a.k === 'airfield' && run.a.some((u) => u.homeId === a.id && isParked(u));
  const below = pt.y + (apron ? 82 * cam.z + 68 : D[a.k].size * cam.z * 0.28 + 9);
  const above = pt.y - (art[a.k + '0'].ay / art[a.k + '0'].scale) * cam.z - 14 - height;
  const side = (apron ? 152 : D[a.k].size * 0.51) * cam.z + 8;
  const mid = pt.x - width / 2;
  const obstacles = [];
  for (const b of run.a) {
    if (b.s !== 0) continue;
    if (!D[b.k].b) {
      const pt = project(b),
        y = pt.y - (D[b.k].air ? flightHeight(b) : 8) * cam.z;
      if (pt.x > 0 && pt.x < vw && y > 0 && y < vh) obstacles.push([pt.x - 15, y - 24, pt.x + 15, y + 12, 1.6]);
      continue;
    }
    const { x, y } = project(b),
      half = (D[b.k].size * cam.z) / 2;
    obstacles.push([x - half, y - half * 0.83, x + half, y + half * 0.5, b === a ? 5 : 1]);
  }
  if (a.rally) {
    const pt = project(a.rally);
    obstacles.push([pt.x - 10, pt.y - 32, pt.x + 24, pt.y + 8, 5]);
  }
  const origin = stage.getBoundingClientRect();
  for (const id of ['mini', 'support', 'zoom', 'mission']) {
    const rect = $(id).getBoundingClientRect();
    if (rect.width && rect.height)
      obstacles.push([
        rect.left - origin.left,
        rect.top - origin.top,
        rect.right - origin.left,
        rect.bottom - origin.top,
        4,
      ]);
  }
  let best = Infinity,
    left,
    upper;
  for (const [x, y] of [
    [mid, below],
    [mid, above],
    [pt.x + side, pt.y - height / 2],
    [pt.x - side - width, pt.y - height / 2],
    [mid, bottom],
    [mid, top],
  ]) {
    const l = clamp(x, 4, vw - width - 4),
      t = clamp(y, top, bottom);
    let score =
      (Math.abs(x - l) + Math.abs(y - t)) * 10 + Math.hypot(l + width / 2 - pt.x, t + height / 2 - pt.y);
    for (const [x0, y0, x1, y1, weight] of obstacles)
      score +=
        weight *
        Math.max(0, Math.min(l + width, x1) - Math.max(l, x0)) *
        Math.max(0, Math.min(t + height, y1) - Math.max(t, y0));
    if (score < best) {
      best = score;
      left = l;
      upper = t;
    }
  }
  buildingMenu.style.left = Math.round(left) + 'px';
  buildingMenu.style.top = Math.round(upper) + 'px';
}
buildingMenu.addEventListener('click', (event) => {
  if (paused || !buildingId) return;
  const id = event.target.closest('[data-plane]')?.dataset.plane;
  if (id) {
    const a = run.alive(Number(id));
    if (a?.s === 0 && a.homeId === buildingId) choose([a], true);
    return;
  }
  if (!event.target.closest('[data-more]')) return;
  const strip = buildingMenu.querySelector('.quickCards');
  strip.scrollLeft =
    strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2 ? 0 : strip.scrollLeft + strip.clientWidth;
});
