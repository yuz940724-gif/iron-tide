'use strict';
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
    if (k === 'jet' || k === 'miner') {
      const label =
        k === 'miner' ? miningSummary(members) : members.filter((a) => a.flight === 'ready').length + ' 架待命';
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
