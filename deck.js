'use strict';
const deck = $('deck'),
  teamRail = $('teamRail');
for (const bar of [teamRail, deck.querySelector('.slotRow')]) {
  for (const n of squadKeys) {
    const b = document.createElement('button');
    b.dataset.team = n;
    b.innerHTML = '<b>' + n + '</b><small>＋</small>';
    b.title = '长按保存 ' + n + ' 队，双击定位';
    let down;
    b.onpointerdown = (e) => {
      if (e.button !== 0 || paused) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      down = { at: nowMs(), x: e.clientX, y: e.clientY };
      b.classList.add('pressing');
    };
    b.onpointercancel = b.onlostpointercapture = () => {
      down = null;
      b.classList.remove('pressing');
    };
    b.onpointerup = (e) => {
      const p = down;
      b.onpointercancel();
      if (!p || !run || paused || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 15) return;
      if (nowMs() - p.at > 420) rememberSquad(n);
      else recallSquad(n);
    };
    b.onclick = (e) => {
      if (!e.detail) recallSquad(n, e.shiftKey);
    };
    b.oncontextmenu = (e) => e.preventDefault();
    bar.appendChild(b);
  }
}
for (const [i, title] of sectionNames.entries()) {
  const b = document.createElement('button');
  b.textContent = title;
  b.dataset.section = i;
  deck.querySelector('.branches').appendChild(b);
}
function resetDeck() {
  deck.hidden = true;
  teamRail.hidden = true;
  $('contact').hidden = true;
}
function deckHud() {
  const chip = $('commandButton');
  chip.classList.toggle('on', commandPause || !deck.hidden);
  chip.textContent = repeatOrder > 1 ? '×' + repeatOrder : '指挥';
  teamRail.hidden =
    !!mode || !deck.hidden || !!buildingId || tab !== ARMY_TAB || !squadKeys.some((n) => groups[n]);
  if (!teamRail.hidden || !deck.hidden) {
    for (const b of (deck.hidden ? teamRail : deck).querySelectorAll('[data-team]')) {
      const n = Number(b.dataset.team),
        list = squadUnits(n);
      if (deck.hidden) b.hidden = !groups[n];
      const selected = list.length > 0 && list.length === sel.size && list.every((a) => sel.has(a.id));
      b.classList.toggle('on', selected || (!deck.hidden && n === activeSlot));
      const status = groups[n] ? String(list.length) : '＋';
      if (b.lastChild.textContent !== status) b.lastChild.textContent = status;
      b.setAttribute('aria-label', n + ' 队，' + (groups[n] ? status + ' 个单位' : '长按保存'));
    }
  }
  const contact = $('contact');
  contact.hidden = !activeDanger() || !deck.hidden || !!buildingId || !!mode;
  if (!contact.hidden) contact.textContent = '⚠ ' + shortUnitName(danger.k) + '遇袭 ›';
  if (deck.hidden) return;
  const button = deck.querySelector('[data-a=replenish]');
  const { count, cost } = squadNeeds(activeSlot);
  button.disabled = !count;
  button.textContent =
    activeSlot +
    ' 队 · ' +
    (count ? '补员 ' + count + '　$' + fmt(cost) : groups[activeSlot] ? '无需补员' : '尚未编队');
  deck.querySelector('[data-a=tactical]').textContent = commandPause ? '继续作战' : '战术暂停';
  deck.querySelector('[data-a=retreat]').disabled = !picked().some(ownUnit);
  for (const b of deck.querySelectorAll('[data-batch]'))
    b.classList.toggle('on', Number(b.dataset.batch) === repeatOrder);
}
deck.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || b.dataset.a === 'deck' || b.dataset.team) return;
  deck.hidden = true;
  if (b.dataset.section) selectSection(Number(b.dataset.section));
  if (b.dataset.batch) {
    repeatOrder = Number(b.dataset.batch);
    announce('下次训练 ×' + repeatOrder + ' · 点兵种卡下单', null, 1.5);
  }
  deckHud();
});
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!deck.hidden && !deck.contains(e.target) && !$('commandButton').contains(e.target)) deck.hidden = true;
  },
  true
);
