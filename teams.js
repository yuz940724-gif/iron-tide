'use strict';
// A slot remembers its desired composition even after its last unit is lost.
// Only orders paid through Match.enqueue count as incoming replacements.
let templates = {},
  activeSlot = 1,
  repeatOrder = 1,
  commandPause = false,
  danger = null;
let lastSlot = 0,
  lastSlotAt = -1000;
const squadKeys = [1, 2, 3, 4];
function squadUnits(n) {
  const ids = new Set(groups[n] || []);
  return run.a.filter((a) => ownUnit(a) && ids.has(a.id));
}
function rosterOf(units) {
  const counts = {};
  for (const a of units) if (isArmy(a)) counts[a.k] = (counts[a.k] || 0) + 1;
  return counts;
}
function restoreTeams(saved) {
  Object.assign(groups, saved?.groups || {});
  if (!saved?.groups && group.length) groups[1] = group.slice();
  activeSlot = saved?.activeSlot || 1;
  templates = saved?.templates || {};
  for (const n of squadKeys) if (groups[n] && !templates[n]) templates[n] = rosterOf(squadUnits(n));
  commandPause = !!saved?.commandPause;
  repeatOrder = 1;
  lastSlot = 0;
  danger = null;
  resetDeck();
}
function rememberSquad(n) {
  const list = picked().filter(ownUnit);
  if (!list.length) return announce('先选择要编队的部队');
  for (const job of run.p[0].queues.flat()) if (job.squad === n) delete job.squad;
  groups[n] = list.map((a) => a.id);
  templates[n] = rosterOf(list);
  if (squadKeys.includes(n)) {
    activeSlot = n;
    group = groups[n].slice();
  }
  lastSlot = 0;
  announce('已编入 ' + n + ' 队 · ' + list.length + ' 个单位', 'select', 1.5);
  hud();
}
function recallSquad(n, focus = false) {
  if (!groups[n]) return announce('选中部队后长按队号保存');
  const members = squadUnits(n),
    now = nowMs();
  if (squadKeys.includes(n)) {
    activeSlot = n;
    group = members.map((a) => a.id);
  }
  if (members.length) {
    adding = false;
    choose(members);
    if (focus || (lastSlot === n && now - lastSlotAt < 430)) locateSquad(members);
  } else {
    choose([]);
    announce('第 ' + n + ' 队已损失 · 可在指挥栏补员');
  }
  lastSlotAt = now;
  lastSlot = n;
  hud();
}
function squadNeeds(n) {
  const missing = { ...templates[n] };
  for (const u of [...squadUnits(n), ...run.p[0].queues.flat().filter((j) => j.squad === n)]) {
    if (missing[u.k]) missing[u.k]--;
  }
  let cost = 0,
    count = 0;
  for (const [k, v] of Object.entries(missing)) {
    count += v;
    cost += costs(run.p[0].c, k) * v;
  }
  return { missing, cost, count };
}
function reinforce(n) {
  const { missing, count } = squadNeeds(n);
  if (!count) return announce(templates[n] ? '队伍已满编或正在补充' : '先长按队号保存编队');
  let sent = 0,
    total = 0;
  for (const [k, v] of Object.entries(missing)) {
    for (let i = 0; i < v; i++) {
      if (!run.enqueue(0, k)) break;
      const q = run.p[0].queues[D[k].tab];
      q[q.length - 1].squad = n;
      total += q[q.length - 1].cost;
      sent++;
    }
  }
  if (sent)
    announce(
      n + ' 队补员 ' + sent + '/' + count + ' · 花费 ' + fmt(total) + (sent < count ? ' · 其余暂不能生产' : ''),
      'build'
    );
  hud();
}
function joinSquad(a, n) {
  if (!groups[n] || !templates[n]?.[a.k]) return;
  const members = squadUnits(n);
  groups[n].push(a.id);
  if (n === activeSlot) group = groups[n].slice();
  if (members.length && members.every((b) => sel.has(b.id)) && sel.size === members.length) sel.add(a.id);
  const anchor =
    members.find((b) => plane(b.k) === plane(a.k) && D[b.k].damage) ||
    members.find((b) => plane(b.k) === plane(a.k));
  if (!anchor || isFixedWing(a)) return;
  if (canAssist(a, anchor)) run.command([a], anchor, 'escort', anchor);
  else run.command([a], anchor, 'march');
}
function rapidOrder(k) {
  const d = D[k];
  const src = picked().find((a) => a.s === 0 && a.k === d.from)?.id;
  const requested = repeatOrder;
  repeatOrder = 1;
  let success = 0;
  for (; success < requested; success++) if (!run.enqueue(0, k, src)) break;
  if (success)
    announce(
      d.name +
        ' ×' +
        success +
        ' · 花费 ' +
        fmt(success * costs(run.p[0].c, k)) +
        (success < requested ? ' · 已达当前上限' : ''),
      'build'
    );
}
const sectionNames = ['陆军', '海军', '空军', '受损'];
function sectionUnits(index) {
  return run.a.filter((a) => ownUnit(a) && (index === 3 ? a.hp < a.max : isArmy(a) && plane(a.k) === index));
}
function selectSection(index) {
  const list = sectionUnits(index);
  if (!list.length) return announce('暂无' + sectionNames[index] + '部队');
  selectTroops(list, adding, true);
}
function retreat() {
  const list = picked().filter(ownUnit);
  if (!list.length) return announce('请先选中要撤回的部队');
  let recalled = 0;
  const ground = list.filter((a) => !plane(a.k)),
    navy = list.filter(isVessel);
  const home = base();
  if (ground.length && home) {
    const flag = run.rallySlot(ground[0], { x: home.x + 220, y: home.y + 115 });
    recalled += run.command(ground, flag, 'move');
  }
  if (navy.length) {
    const berth = run.own(0, 'dock')[0];
    const x = Math.round(berth?.x || home?.x || SX[0]);
    const map = run.world.map;
    const dest = map.atlas
      ? run.world.harbor(berth || home || map.piers[0])
      : { x, y: map.top[x] + map.bottom[x] };
    recalled += run.command(navy, dest, 'move');
  }
  recalled += run.command(
    list.filter((a) => D[a.k].air),
    cam,
    'return'
  );
  clearMode();
  announce(
    recalled ? '撤回 ' + recalled + ' 个单位 · 陆军回基地，舰艇回近岸，飞机返航' : '暂无可用撤退目标',
    'move'
  );
  hud();
}
function noteDanger(a) {
  if (!D[a.k].b && a.k !== 'miner' && !isVessel(a) && !sel.has(a.id)) return;
  const priority = D[a.k].b ? 3 : a.k === 'miner' ? 2 : 1;
  if (danger && run.time - danger.at < 4 && danger.priority >= priority) return;
  danger = { id: a.id, x: a.x, y: a.y, k: a.k, at: run.time, priority };
}
function activeDanger() {
  return danger && run.time - danger.at < 12;
}
function goDanger() {
  if (!danger) return;
  const a = run.alive(danger.id) || danger;
  clearMode();
  buildingId = 0;
  panTo(a);
  marker(a, '#ff7867');
  danger = null;
  hud();
}
function toggleTactical() {
  if (!run || paused || run.result !== -1) return;
  commandPause = !commandPause;
  lastTime = nowMs();
  acc = 0;
  announce(commandPause ? '战术暂停 · 可选兵、下令、排产' : '作战继续', 'click', 1.6);
  sounds();
  hud();
  storeGame();
}
function advanceBattle(dt) {
  if (commandPause) return;
  acc += dt * SPEEDS[pace];
  let n = 0;
  while (acc >= STEP && n++ < 9 && run.result === -1) {
    run.tick();
    acc -= STEP;
  }
}
