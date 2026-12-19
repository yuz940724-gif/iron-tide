'use strict';
const ARMY_TAB = 5;
let adding = false,
  lastRoster = '',
  lastUnit = 0;
const producer = (a) => a?.s === 0 && ['barracks', 'factory', 'airfield', 'dock'].includes(a.k);
const ownUnit = (a) => a?.s === 0 && a.hp > 0 && !D[a.k].b;
function onScreen(a) {
  const pt = project(a);
  pt.y -= (D[a.k].air ? flightHeight(a) : 6) * cam.z;
  return pt.x >= 0 && pt.x < vw && pt.y >= 0 && pt.y < vh;
}
function weaponText(p, k, compact = false) {
  if (k === 'repairvan' || k === 'tender') return '维修半径 ' + D[k].healRange + ' · 每秒 +' + D[k].healAmount;
  if (k === 'medic') return '治疗半径 ' + D.medic.healRange + ' · 每秒 +' + D.medic.healAmount;
  if (k === 'jet') return '爆炸半径 ' + D.jet.splash;
  const ground = weaponRange(p, k),
    air = weaponRange(p, k, true);
  return [ground ? (compact ? '地' : '对地 ') + ground : '', air ? (compact ? '空' : '对空 ') + air : '']
    .filter(Boolean)
    .join(' ');
}
function rangeCaption(p, k) {
  if (k === 'repairvan' || k === 'tender')
    return '<span style="color:#e2b4ff">维修 +' + D[k].healAmount + '/秒</span>';
  if (k === 'medic') return '<span style="color:#84ffbc">治疗 +' + D.medic.healAmount + '/秒</span>';
  if (k === 'jet') return '定点轰炸';
  const g = weaponRange(p, k),
    a = weaponRange(p, k, true);
  return (
    (g ? '<span class="landRange">地 ' + g + '</span>' : '') +
    (a ? '<span class="airRange">空 ' + a + '</span>' : '')
  );
}
function flightStatus(a) {
  if (isAirRepairing(a)) {
    if (!statPower(run.p[a.s])) return a.flight === 'resupply' ? '缺电 · 补给维修暂停' : '缺电 · 维修暂停';
    const state =
      a.flight === 'resupply' ? '补给 ' + Math.ceil(a.refill) + 's' : a.k === 'heli' ? '待命' : '已装弹';
    return state + ' · 维修 ' + Math.floor((100 * a.hp) / a.max) + '%';
  }
  if (a.flight === 'resupply')
    return statPower(run.p[a.s]) ? '补给 ' + Math.ceil(a.refill) + ' 秒' : '缺电 · 补给暂停';
  if (a.flight === 'stranded' || a.k === 'heli') return unitState(a);
  return flightLabels[a.flight] + ' · 弹 ' + a.ammo + '/' + payload(a);
}
function unitState(a) {
  if ((a.flight === 'resupply' || isAirRepairing(a)) && !statPower(run.p[a.s])) return '缺电';
  if (isAirRepairing(a)) {
    return a.flight === 'resupply' ? '补给维修' : '维修中';
  }
  if (D[a.k].air && a.flight) return flightLabels[a.flight];
  if (isFieldSupport(a)) {
    const repair = a.k !== 'medic';
    if (a.healing) return repair ? '维修中' : '救治中';
    if (a.hold) return repair ? '驻守维修' : '驻守救护';
    if (a.order?.kind === 'escort') {
      const lead = run.alive(a.order.id);
      if (lead) return '跟随' + shortUnitName(lead.k);
    }
    if (a.tending) return repair ? '前往维修' : '前往救治';
    if (!a.order) return a.guard ? '归位' : repair ? '自动维修' : '自动救护';
  }
  if (a.hold) return '驻守';
  if (a.healing) return '维修';
  if (a.mining) return '采矿';
  if (a.returning) return '运矿';
  if (a.order?.kind === 'attack') return '集火';
  if (a.victim && run.alive(a.victim)) return a.moving ? '迎击' : '交火';
  if (a.order?.kind === 'march') return '推进';
  if (a.order?.kind === 'move') return isArmy(a) ? '强移' : '移动';
  if (a.order?.kind === 'capture') return run.alive(a.order.id)?.k === 'oil' ? '前往进驻' : '前往维修';
  if (a.guard) return '归位';
  return isArmy(a) ? (D[a.k].inf ? '自动警戒' : '警戒') : '待命';
}
function selectTroops(list, additive = false, focus = false) {
  if (!list.length) return;
  const before = picked().filter(ownUnit);
  const allSelected = list.every((a) => sel.has(a.id));
  let next = list;
  if (additive && before.length) {
    const ids = new Set(list.map((a) => a.id));
    next = before.filter((a) => !ids.has(a.id));
    if (!allSelected) next.push(...list);
  }
  tab = ARMY_TAB;
  choose(next);
  if (focus && !additive && (allSelected || !list.some(onScreen))) locateSquad(list);
}
function locateSquad(list = picked().filter(ownUnit)) {
  if (!list.length) return announce('点兵种卡片选中该类部队');
  // Avoid centering a dispersed squad over empty ground between its members.
  let center = { x: 0, y: 0 };
  for (const a of list) {
    center.x += a.x / list.length;
    center.y += a.y / list.length;
  }
  const lead = list.reduce((a, b) => (between(a, center) <= between(b, center) ? a : b));
  panTo({ ...lead, y: lead.y - (D[lead.k].air ? 2 * flightHeight(lead) : 26) });
}
function forcePanel(units) {
  const active = tab === ARMY_TAB;
  $('tray').hidden = active;
  $('forces').hidden = !active;
  const list = run.a.filter(ownUnit);
  const tabButton = $('tabs').children[ARMY_TAB];
  tabButton.classList.toggle('on', active);
  tabButton.setAttribute('aria-pressed', String(active));
  if (!active) return;
  const chosen = units.filter(ownUnit),
    first = chosen[0];
  const types = new Map();
  for (const a of list) {
    if (!types.has(a.k)) types.set(a.k, []);
    types.get(a.k).push(a);
  }
  const ids = [...types.keys()].sort(
    (a, b) =>
      Number(isArmy({ k: b })) - Number(isArmy({ k: a })) ||
      D[a].tab - D[b].tab ||
      Object.keys(unitNames).indexOf(a) - Object.keys(unitNames).indexOf(b)
  );
  const stamp = ids.join(',') + '/' + !!run.p[0].up[2],
    panel = $('roster');
  if (lastRoster !== stamp) {
    panel.innerHTML =
      ids
        .map((k) => {
          const info =
            rangeCaption(run.p[0], k) || { miner: '采矿', engineer: '占领 · 维修', mcv: '展开基地' }[k];
          return `<button data-unit="${k}" title="${D[k].name} · ${D[k].info}">
        <img draggable="false" src="${portrait(k)}" alt=""><i></i><b>${shortUnitName(
            k
          )}</b><small>${info}</small><em></em></button>`;
        })
        .join('') || '<div class="noUnits">建造兵营或车厂后即可生产部队</div>';
    lastRoster = stamp;
    lastUnit = 0;
  }
  let focused = null;
  for (const card of panel.querySelectorAll('[data-unit]')) {
    const k = card.dataset.unit,
      members = types.get(k);
    const selected = members.filter((a) => sel.has(a.id));
    const pool = selected.length ? selected : members;
    const hp = Math.round((100 * pool.reduce((s, a) => s + Math.max(0, a.hp) / a.max, 0)) / pool.length);
    card.classList.toggle('on', selected.length > 0);
    card.setAttribute('aria-pressed', String(!!selected.length));
    card.setAttribute('aria-label', D[k].name + '，共' + members.length + '，已选' + selected.length);
    const count =
      selected.length && selected.length < members.length
        ? selected.length + '/' + members.length
        : '×' + members.length;
    if (card.querySelector('i').textContent !== count) card.querySelector('i').textContent = count;
    card.style.setProperty('--hp', hp + '%');
    card.style.setProperty('--hpColor', hp < 32 ? '#ff7259' : hp < 60 ? '#ffd46a' : '#78dd9b');
    if (k === 'jet') {
      const label = members.filter((a) => a.flight === 'ready').length + ' 架待命';
      const small = card.querySelector('small');
      if (small.textContent !== label) small.textContent = label;
    }
    if (k === first?.k) focused = card;
  }
  if (first && focused && lastUnit !== first.id) {
    const bounds = panel.getBoundingClientRect(),
      rect = focused.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) panel.scrollLeft += rect.left - bounds.left - 3;
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) panel.scrollTop += rect.top - bounds.top - 3;
  }
  lastUnit = first?.id || 0;
  const oneType = first && chosen.every((a) => a.k === first.k);
  const title = first ? (oneType ? shortUnitName(first.k) : '已选') + ' ×' + chosen.length : '点卡片选同类';
  const ranks = chosen.filter((a) => a.order?.slot && plane(a.k) === 0);
  const status = !first
    ? ''
    : chosen.length === 1
    ? isFixedWing(first) || isAirRepairing(first)
      ? flightStatus(first)
      : unitState(first) + ' · ' + Math.ceil(first.hp) + '/' + first.max
    : new Set(ranks.map((a) => a.order.slot.role)).size > 1
    ? ranks.some((a) => a.order.kind === 'attack')
      ? '分区集火'
      : '分区推进'
    : oneType && first.k === 'jet'
    ? chosen.filter((a) => a.flight === 'ready').length + ' 待命 · ' + chosen.filter(isFlying).length + ' 在空'
    : oneType && first.k === 'fighter'
    ? chosen.filter((a) => ['patrol', 'intercept', 'ferry'].includes(a.flight)).length +
      ' 在空 · ' +
      chosen.reduce((n, a) => n + a.ammo, 0) +
      ' 弹'
    : chosen.every((a) => unitState(a) === unitState(first))
    ? unitState(first)
    : new Set(chosen.map((a) => a.k)).size + ' 种';
  const info = $('formationInfo'),
    html = icon('aim') + '<b>' + title + '</b><small>' + status + '</small>';
  if (info._label !== html) {
    info.innerHTML = html;
    info._label = html;
  }
  const multi = $('formationBar').querySelector('[data-a=multi]');
  multi.classList.toggle('on', adding);
  multi.setAttribute('aria-pressed', String(adding));
}
$('roster').onclick = (e) => {
  if (!run || paused) return;
  const card = e.target.closest('[data-unit]');
  if (!card) return;
  selectTroops(run.own(0, card.dataset.unit), adding || e.shiftKey, true);
};
