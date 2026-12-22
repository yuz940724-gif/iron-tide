'use strict';
// Transient overlays live in screen space. Only confirmed orders belong in saves.
let commandRing = null;
const ringTau = Math.PI * 2;
function commandChoices(a, team) {
  const single = team.length === 1, crew = team.every(isFieldSupport);
  const list = [], add = (id, title) => list.push({ id, title });
  if (D[a.k].b) {
    add('open', producer(a) ? '生产' : a.k === 'lab' ? '研究' : '查看');
    if (producer(a)) add('rally', '集结');
    if (D[a.k].price) add('repair', a.repair ? '停修' : '维修');
    if (D[a.k].price) add('sell', '回收');
    add('home', '基地');
    return list;
  }
  if (single && a.k === 'mcv') {
    add('deploy', '展开');
    add('move', '移动');
    add('stop', '停止');
  } else if (team.every(b => b.k === 'miner')) {
    add('mining', '采矿');
    add('resumeMine', a.cargo ? '回厂' : '自动');
    add('move', '移动');
  } else if (team.every(b => b.k === 'fighter' || b.k === 'jet')) {
    if (team.some(b => b.k === 'fighter')) add('patrol', '巡逻');
    if (team.some(b => b.k === 'jet')) add('bomb', '轰炸');
    add('return', '返航');
  } else {
    if (team.some(canFocus)) add('attack', '集火');
    if (crew) add('followUnit', '跟随');
    if (canDeployLine(team)) add('line', '布阵');
    if (team.some(canFocus)) add('march', '推进');
    if (team.some(isArmy)) add('hold', team.every(b => b.hold) ? '解守' : '驻守');
    if (team.some(b => D[b.k].air)) add('return', '返航');
    if (team.some(isArmy) && !team.some(b => D[b.k].air)) add('retreat', '撤回');
    if (!team.some(isArmy)) add('move', '移动');
    add('stop', '停止');
  }
  if (list.length < 6) add('same', '同类');
  return list;
}
function openRing(p, a) {
  if (!a || a.s !== 0 || a.hp <= 0 || run.alive(a.id) !== a) return false;
  const mobile = typeof floatingHud !== 'undefined';
  const left = mobile ? safeX + 7 : 7, right = vw - (mobile ? rightGap : 0) - 7;
  const top = mobile ? Math.max(safeTop + 8, capsuleBottom + 3) : 7;
  const bottom = vh - (mobile ? safeBottom + 7 : 7);
  const r = Math.min(106, (bottom - top - 8) / 2, (right - left - 12) / 2);
  const x = clamp(p.x, left + r + 3, right - r - 3);
  const y = clamp(p.y, top + r + 3, bottom - r - 3);
  const team = ownUnit(a) && sel.has(a.id) ? picked().filter(ownUnit) : [a];
  const candidates = [{ a, d: 0 }];
  for (const u of visible) {
    if (u === a || !ownUnit(u)) continue;
    const v = project(u);
    v.y -= (flightHeight(u) + 10 * actorScale(u)) * cam.z;
    const d = dist(v, p);
    if (d <= Math.max(38, D[u.k].size * cam.z * 0.55)) candidates.push({ a: u, d });
  }
  candidates.sort((a, b) => a.d - b.d);
  // Freeze candidate identities and order until release, even if units cross.
  const side = right - x > x - left ? 1 : -1;
  const width = Math.min(128, Math.max(right - x, x - left) - r - 10);
  const panelX = side > 0 ? x + r + 10 : x - r - 10 - width;
  commandRing = { a, x, y, r, p, team, choices: commandChoices(a, team), hot: '', page: 0,
    candidates: candidates.map(e => e.a), panelX, width };
  pairTap = { when: 0 };
  hud();
  return true;
}
function ringCards(ring) {
  const { candidates, page, y, panelX, width, r } = ring;
  if (width < 74 || (candidates.length === 1 && ring.team.length === 1)) return [];
  const rows = candidates.slice(page * 4, page * 4 + 4).map(a => ({ a, id: 'pick:' + a.id }));
  if (candidates.length > 4) rows.push({ id: 'next' });
  const h = Math.min(48, 2 * r / rows.length);
  return rows.map((row, i) => ({ ...row, x: panelX, y: y + (i - rows.length / 2) * h, w: width, h }));
}
function ringHit(p) {
  const ring = commandRing;
  for (const row of ringCards(ring)) {
    if (p.x >= row.x && p.x <= row.x + row.w && p.y >= row.y && p.y <= row.y + row.h) return row.id;
  }
  const d = dist(p, ring);
  if (d < ring.r * 0.39 || d > ring.r + 8) return '';
  const n = ring.choices.length, angle = Math.atan2(p.y - ring.y, p.x - ring.x);
  return ring.choices[Math.round((angle + Math.PI * 2.5) * n / ringTau) % n].id;
}
function finishRing(p, press) {
  const ring = commandRing;
  // A stationary lift pins the menu so the player can see under their thumb.
  if (press.openedRing && dist(p, press.p) < 15) {
    ring.hot = '';
    return;
  }
  const id = ringHit(p);
  if (id === 'next') {
    ring.page = (ring.page + 1) % Math.ceil(ring.candidates.length / 4);
    ring.hot = '';
    return;
  }
  commandRing = null;
  hud();
  if (!id) return;
  if (id.startsWith('pick:')) {
    const u = ring.candidates.find(b => b.id === Number(id.slice(5)));
    if (!u || u.hp <= 0) return;
    if (D[u.k].b) openBuilding(u);
    else selectTroops([u], adding || keys.has('Shift'));
    return;
  }
  const a = ring.a;
  if (a.hp <= 0 || a.s !== 0 || run.alive(a.id) !== a) return;
  if (id === 'open') return openBuilding(a);
  if (id === 'same') return selectTroops(run.own(0, a.k).filter(b => a === b || onScreen(b)), adding);
  const live = ring.team.filter(b => b.hp > 0 && b.s === 0);
  if (!live.length) return;
  if (!sel.has(a.id) || sel.size !== live.length) choose(live);
  adding = false;
  go(id);
}
function extendLine(press, p, final = false) {
  if (!final && dist(press.last, p) < 5) return;
  const v = locate(p.x, p.y);
  v.x = clamp(v.x, 25, W - 25);
  v.y = clamp(v.y, 25, H - 25);
  if (press.path.length >= 160) press.path = press.path.filter((_, i) => !(i % 2));
  press.path.push(v);
  press.last = p;
  // Coalesce high-frequency touch events. Recompute on release after casualties.
  press.pendingRanks = true;
  if (final) updateRanks(press);
  hud();
}
function updateRanks(press) {
  press.ranks = run.lineFormation(picked().filter(ownUnit), press.path);
  press.pendingRanks = false;
}
function releaseLine(press, p) {
  if (dist(p, press.p) < 12 && !press.drag) return announce('按住战场，拖出一条防线');
  extendLine(press, p, true);
  const count = run.deployLine(press.ranks);
  if (!count) {
    if (!canDeployLine(picked())) clearMode();
    announce('需要同为陆军或舰队的两个可达位置', null, 1.6);
    return;
  }
  const skipped = picked().length - count;
  clearMode();
  adding = false;
  announce(count + ' 个单位就位后驻守' + (skipped ? ' · 其余 ' + skipped + ' 个保留原令' : ''), 'move', 1.6);
  hud();
}
function tacticText(g, s, x, y, size, color, max) {
  g.fillStyle = color;
  g.font = 'bold ' + size + 'px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(s, x, y, max);
}
function tacticBox(g, x, y, w, h, fill, edge) {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, 6);
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = 1;
    g.stroke();
  }
}
function rankGhost(g, a, spot, scale) {
  const [m, f] = unitArt(a);
  drawSprite(g, m, f, spot.x - m.ax * scale, spot.y - m.ay * scale, m.w * scale, m.h * scale);
}
function drawLinePreview(g, h) {
  if (!h.path || h.path.length < 2) return;
  if (h.pendingRanks) updateRanks(h);
  const ranks = h.ranks;
  g.save();
  g.beginPath();
  h.path.forEach((v, i) => {
    const p = project(v);
    if (i) g.lineTo(p.x, p.y);
    else g.moveTo(p.x, p.y);
  });
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#001926ca';
  g.lineWidth = 6;
  g.stroke();
  g.strokeStyle = ranks.size > 1 ? '#83ffdc' : '#ffb686';
  g.lineWidth = 2.4;
  g.setLineDash([9, 5]);
  g.stroke();
  g.setLineDash([]);
  for (const [a, v] of ranks) {
    const p = project(v), color = FORMATION_ROLES[v.slot.role][1];
    const r = clamp(D[a.k].r * cam.z, 10, 29);
    g.beginPath();
    g.ellipse(p.x, p.y, r, r * 0.58, 0, 0, ringTau);
    g.fillStyle = '#071725c9';
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.stroke();
    const facing = Math.atan2(v.slot.uy, v.slot.ux);
    const ghost = { ...a, dir: facing, moving: false };
    const [m] = unitArt(ghost);
    g.globalAlpha = 0.78;
    rankGhost(g, ghost, p, Math.min(cam.z * actorScale(a) / m.scale, 58 / m.w));
    g.globalAlpha = 1;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(Math.atan2(v.slot.uy * 0.5, v.slot.ux));
    g.beginPath();
    g.moveTo(r + 9, 0);
    g.lineTo(r + 1, 5);
    g.lineTo(r + 1, -5);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.restore();
  }
  const s = ranks.size > 1 ? ranks.size + ' 个单位  ·  松开驻守' : '请划过可通行区域';
  const x = clamp(h.last.x, 96, vw - 96), y = h.last.y < 110 ? h.last.y + 65 : h.last.y - 64;
  tacticBox(g, x - 87, y - 15, 174, 30, '#041d29f2', '#5b958f');
  tacticText(g, s, x, y, 14, '#a4ffdc', 160);
  g.restore();
}
function drawCommandRing(g) {
  const ring = commandRing;
  if (!ring) return;
  const { a, x, y, r, choices, hot, team } = ring;
  const arc = ringTau / choices.length;
  g.save();
  g.fillStyle = '#020d1840';
  g.fillRect(0, 0, vw, vh);
  g.beginPath();
  g.arc(x, y, r + 3, 0, ringTau);
  g.fillStyle = '#03111cf7';
  g.fill();
  g.strokeStyle = '#93aeaeb0';
  g.lineWidth = 1;
  g.stroke();
  const inner = r * 0.39;
  for (const [i, item] of choices.entries()) {
    const mid = i * arc - Math.PI / 2;
    const start = mid - arc / 2 + 0.019, end = mid + arc / 2 - 0.019;
    const active = item.id === hot;
    const accent = item.id === 'attack' || item.id === 'sell' ? '#ff9882' :
      item.id === 'line' ? '#ffcc59' : '#75f8d4';
    g.beginPath();
    g.arc(x, y, r, start, end);
    g.arc(x, y, inner + 1, end, start, true);
    g.closePath();
    g.fillStyle = active ? accent : '#0d2c3d';
    g.fill();
    g.lineWidth = active ? 2 : 1;
    g.strokeStyle = active ? '#fff4c0' : '#547f91';
    g.stroke();
    g.beginPath();
    g.arc(x, y, r - 4, mid - 0.135, mid + 0.135);
    g.lineWidth = 3;
    g.strokeStyle = active ? '#0b3044' : accent;
    g.stroke();
    tacticText(g, item.title, x + r * 0.69 * Math.cos(mid), y + r * 0.69 * Math.sin(mid),
      16, active ? '#071823' : accent, r * 0.49);
  }
  const label = team.length > 1 ? team.length + ' 个单位' : shortUnitName(a.k);
  tacticText(g, label, x, y - 8, 14, '#f7fcff', inner * 1.75);
  tacticText(g, '取消', x, y + 12, 12, '#9ebec8', 48);
  const cards = ringCards(ring);
  if (cards.length && cards[0].y >= 35) {
    const { x: l, y: top, w } = cards[0];
    tacticBox(g, l, top - 26, w, 24, '#071c29ec');
    tacticText(g, cards.length > 1 ? '点选单位' : '单独选择', l + w / 2, top - 14, 12, '#85efcd', w - 10);
  }
  for (const card of cards) {
    const { a: u, x: l, y: top, w, h } = card;
    const focused = hot === card.id;
    tacticBox(g, l, top + 1, w, h - 3, focused ? '#175562' : '#071e2ff7', focused ? '#96ffe0' : '#668897');
    if (!u) {
      tacticText(g, '换一组  ' + (ring.page + 1) + '/' + Math.ceil(ring.candidates.length / 4),
        l + w / 2, top + h / 2, 13, '#a4ffdc', w - 8);
      continue;
    }
    const [m, f] = unitArt(u), s = Math.min((w * 0.38) / m.w, (h - 9) / m.h);
    drawSprite(g, m, f, l + w * 0.21 - m.w * s / 2, top + (h - m.h * s) / 2, m.w * s, m.h * s);
    const hp = clamp(u.hp / u.max, 0, 1);
    tacticText(g, hp ? shortUnitName(u.k) : '已损失', l + w * 0.68, top + h * 0.39, 14, '#e8fbff', w * 0.53);
    g.fillStyle = '#355262';
    g.fillRect(l + w * 0.43, top + h * 0.7, w * 0.49, 4);
    g.fillStyle = hp < 0.35 ? '#ff8a78' : '#57eab7';
    g.fillRect(l + w * 0.43, top + h * 0.7, w * 0.49 * hp, 4);
  }
  g.restore();
}
