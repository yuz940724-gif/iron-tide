'use strict';
const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('tide-' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  put(key, v) {
    try {
      localStorage.setItem('tide-' + key, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
const opt = storage.get('settings', { country: 0, diff: 1, map: 0 });
if (![2, 3, 4].includes(opt.size)) opt.size = 4;
const volume = {
  effects: storage.get('effectsVolume', storage.get('sound', true) ? 30 : 0),
  music: storage.get('musicVolume', 0),
};
let patrolPreview = null;
let bombPreview = null;
let enemyCursor = 0,
  buildingId = 0,
  modal = '',
  previous = '',
  loading = false,
  toastUntil = 0,
  trayKey = '',
  hudKey = '',
  supportKey = '';
let controlsTime = 0,
  lastTime = performance.now(),
  acc = 0,
  saveAt = 0;
const btn = (a, t, i = '', cl = '') =>
  '<button data-a="' + a + '" class="' + cl + '">' + (i ? icon(i) : '') + t + '</button>';
const flagText = (c) => flag(c) + factions[c];
const school = (c) => nations[c].doctrine + ' · ' + D[nations[c].special].name;
function sounds(preview = false) {
  sfx.setVolume(volume.effects);
  music.setVolume(volume.music);
  document.querySelectorAll('#topbar [data-a=sound], .lobbyBar [data-a=sound]').forEach((b) => {
    b.innerHTML = icon(volume.effects || volume.music ? 'sound' : 'muted');
    b.setAttribute('aria-label', '声音设置');
  });
  if (volume.music && (preview || (run && !paused && run.result < 0))) music.play();
  else music.stop();
}
function soundMenu() {
  if (modal === 'pause') previous = 'pause';
  const slider = (key, name) =>
    `<label class="volume"><span>${name}</span><input type="range" min="0" max="100" value="${volume[key]}" data-volume="${key}"><output>${volume[key]}%</output></label>`;
  popup(
    'sound',
    '声音设置',
    slider('effects', '游戏音效') +
      slider('music', '背景音乐') +
      '<div class="actions">' +
      btn('mute', '全部静音', 'muted') +
      btn('back', '完成', 'ok', 'gold') +
      '</div>'
  );
}
function changeVolume(input, preview = true) {
  const key = input.dataset.volume;
  volume[key] = input.valueAsNumber;
  storage.put(key + 'Volume', volume[key]);
  input.nextElementSibling.textContent = volume[key] + '%';
  sounds(preview && key === 'music');
}
$('popup').addEventListener('input', (e) => {
  if (e.target.dataset.volume) changeVolume(e.target);
});
$('popup').addEventListener('change', (e) => {
  if (e.target.dataset.volume === 'effects') sfx.play('select');
});
function newBattle() {
  const pool = factions.map((_, i) => i).filter((i) => i !== opt.country);
  const enemies = [];
  while (enemies.length < opt.size - 1)
    enemies.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
  return { ...opt, enemy: enemies[0], enemies };
}
function roster() {
  return (
    '<div class="roster">' +
    run.p
      .map(
        (p, s) =>
          `<span class="${p.eliminated ? 'out' : ''}" style="--team:${teamColors[s]}">${factions[p.c]}${
            !s ? ' · 我' : p.eliminated ? ' · 出局' : ''
          }</span>`
      )
      .join('') +
    '</div>'
  );
}
function lobby() {
  for (let i = 0; i < 4; i++) $('nations').children[i].classList.toggle('on', i === opt.country);
  for (let i = 0; i < 3; i++) {
    $('levels').children[i].classList.toggle('on', i === opt.diff);
    $('levels').children[i].setAttribute('aria-pressed', String(i === opt.diff));
  }
  for (const [i, item] of [...$('sizes').children].entries()) {
    item.classList.toggle('on', i + 2 === opt.size);
    item.setAttribute('aria-pressed', String(i + 2 === opt.size));
  }
  $('matchSize').innerHTML = '玩家 1 <i>+</i> 电脑 ' + (opt.size - 1);
  const n = nations[opt.country],
    i = opt.map;
  $('intro').innerHTML =
    '<b>' + n.doctrine + '</b><span>专属 · ' + D[n.special].name + '</span><div>' + n.perks + '</div>';
  $('countMap').innerHTML = '<b>0' + (i + 1) + '</b> / 03';
  $('mapTitle').textContent = maps[i];
  $('mapInfo').textContent = ['三桥争夺 · 温带', '双桥迂回 · 旱地', '多线突袭 · 冻原'][i];
  $('mapExtent').textContent = W + ' × ' + H;
  $('mapGrowth').textContent = '原面积的 ' + (W * H) / (4800 * 5760) + ' 倍';
  $('startPins').innerHTML = startPins(opt.size);
  const img = 'art/land/thumb' + i + '.webp';
  $('mapPreview').src = window.PACK ? PACK[img] : img;
  $('continue').hidden = !storage.get('battle', null)?.match;
  storage.put('settings', opt);
}
function overview() {
  const playing = !!run;
  const options = playing ? run.opt : opt;
  let hint = '已暂停 · 白框为当前视野，点地图定位并继续';
  if (!playing) {
    // Compare straight-line spawn distances. Ground routes also depend on the bridge.
    const before = options.size === 2 ? Math.hypot(3200, 2600) : 2600;
    const now = Math.min(...SX.slice(1, options.size).map((x, i) => Math.hypot(x - SX[0], SY[i + 1] - SY[0])));
    hint = '虚线为旧图大小 · 最近敌军直线距离 ' + Math.round(before) + ' → ' + Math.round(now);
  }
  const title = maps[options.map] + (playing ? ' · 战术地图' : ' · 出生点');
  popup(
    'overview',
    title,
    '<div id="strategicMap" class="' +
      (playing ? 'liveMap' : 'sizeMap') +
      '">' +
      '<img alt="" draggable="false">' +
      (playing ? overviewPins() : startPins(options.size)) +
      '</div><div class="mapLegend">' +
      (playing
        ? '<span class="oreKey">矿区</span><span class="oilKey">油井</span>'
        : '<span>4800 × 5760 → ' + W + ' × ' + H + '</span>') +
      '<b>' +
      $('mapGrowth').textContent +
      '</b></div><div class="mapNote">' +
      hint +
      '</div>'
  );
  const board = $('strategicMap');
  // Lobby thumbnails include illustrative ore deposits. Use the bare terrain in battle.
  board.querySelector('img').src = playing ? terrain.img.src : $('mapPreview').src;
  if (playing) {
    updateCameraFrame();
    board.onclick = (e) => {
      const rect = board.getBoundingClientRect();
      panTo({ x: (W * (e.clientX - rect.left)) / rect.width, y: (H * (e.clientY - rect.top)) / rect.height });
      hideModal();
      hud();
      draw();
    };
  }
}
function boot() {
  $('funds').innerHTML = '<span id="fundsValue"></span><span id="fundsGain" hidden></span>';
  document
    .querySelectorAll('[data-icon]')
    .forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)));
  $('nations').innerHTML = factions.map((n, i) => btn('nation' + i, flagText(i))).join('');
  $('levels').innerHTML = diffNames
    .map((n, i) => btn('diff' + i, n + '<small>' + clock(CAMPAIGN[i].first) + '</small>'))
    .join('');
  $('sizes').innerHTML = ['1 对 1', '三国混战', '四国混战'].map((n, i) => btn('size' + (i + 2), n)).join('');
  $('tabs').innerHTML = tabs
    .map((n, i) => btn('tab' + i, n, ['build', 'shield', 'infantry', 'armor', 'sea', 'troop'][i]))
    .join('');
  sounds();
  lobby();
}
function announce(text, tone, life = 2.7) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastUntil = performance.now() + life * 1000;
  if (tone) sfx.play(tone);
}
// Keep a receipt readable for the same duration at every simulation speed.
// Combine simultaneous payouts in the HUD. Each building displays its own contribution.
const incomePulses = new Map();
function recordIncome(a) {
  const now = performance.now();
  const add = (key) => {
    let pulse = incomePulses.get(key);
    if (!pulse || now - pulse.at >= 720) {
      pulse = { x: a.x, y: a.y, oil: a.kind === 'oil', at: now, amount: 0 };
      incomePulses.set(key, pulse);
    }
    pulse.amount += a.amount;
    pulse.text = '+' + fmt(pulse.amount);
    return pulse;
  };
  add(a.x + '/' + a.y);
  const previous = incomePulses.get('hud');
  const total = add('hud');
  const gain = $('fundsGain');
  gain.textContent = total.text;
  if (total !== previous) {
    for (const animation of gain.getAnimations()) animation.cancel();
    gain.hidden = false;
    const offset = reducedMotion.matches ? 0 : 4;
    const animation = gain.animate(
      [
        { opacity: 0.6, transform: 'translateY(' + offset + 'px)' },
        { opacity: 1, transform: 'none', offset: 0.13 },
        { opacity: 1, transform: 'none', offset: 0.78 },
        { opacity: 0, transform: 'none' },
      ],
      1200
    );
    animation.onfinish = () => {
      if (!gain.getAnimations().length) gain.hidden = true;
    };
  }
}
function eventFX(type, a) {
  if (type === 'heal') {
    if (a.s === 0) showHealing(a);
    return;
  }
  if (type === 'capture') {
    if (a.s === 0) {
      sel.delete(a.engineerId);
      group = group.filter((id) => id !== a.engineerId);
      for (const key of Object.keys(groups)) groups[key] = groups[key].filter((id) => id !== a.engineerId);
      marker(a, '#ffda66');
    }
    return;
  }
  if (type === 'muster' || type === 'raid') {
    const accelerated = SPEEDS[pace] > 1;
    if (accelerated) pace = 0;
    const country = factions[run.p[a.s].c];
    const report =
      type === 'muster'
        ? country + '正在集结 · 约 ' + Math.ceil(a.departure - run.time) + ' 秒后出兵'
        : country + '出动 ' + a.size + ' 个单位' + (a.air ? ' · 含 ' + a.air + ' 架飞机' : ' · 注意地面防御');
    announce(report + (accelerated ? ' · 已回到 1×' : ''), null, 4.5);
    return;
  }
  if (type === 'msg') {
    announce(a.text, a.tone);
    return;
  }
  if (type === 'finish') {
    finish();
    return;
  }
  if (type === 'order') {
    sfx.play('build');
    return;
  }
  if (type === 'warning') {
    announce(a.s === 0 ? '战略导弹已发射' : '战略导弹来袭 · 注意红色落点', a.s === 0 ? 'ready' : 'alert', 5.5);
    return;
  }
  const p = project(a),
    seen = p.x > -80 && p.x < vw + 80 && p.y > -80 && p.y < vh + 80;
  if (type === 'income') {
    if (a.s === 0 && a.amount > 0) {
      recordIncome(a);
      if (seen && a.kind !== 'oil') sfx.play('money', 0.44);
    }
    return;
  }
  if (type === 'train') {
    if (a.s === 0) sfx.play('ready', 0.44);
    return;
  }
  if (!seen) return;
  if (type === 'impact' ? !shotVisible(a) : a.k && !run.visible(a)) return;
  let pan = clamp((p.x / vw - 0.5) * 1.6, -1, 1);
  const distance = Math.hypot((2 * p.x) / vw - 1, (2 * p.y) / vh - 1);
  if (type === 'build') particles('dust', { ...a, size: D[a.k].size * 0.65 }, 18);
  if (type === 'fire') {
    let d = D[a.k];
    const rapid = a.k === 'flak' || a.k === 'flakcar';
    sfx.play(rapid || d.damage < 40 ? 'light' : 'heavy', rapid ? 0.49 : 0.76, pan, distance);
    let reach = a.k === 'sam' ? 23 : d.b ? 34 : d.size * 0.52;
    particles('boom', {
      x: a.x + Math.cos(a.dir) * reach,
      y: a.y + Math.sin(a.dir) * reach,
      z: a.k === 'sam' ? 66 : d.air ? 71 : d.b ? 33 : 18,
      size: rapid || d.damage < 40 ? 7 : 14,
      life: 0.13,
    });
  }
  if (type === 'dead' || type === 'impact') {
    let heavy = type === 'dead',
      big = a.k === 'missile',
      size = big ? 154 : heavy ? D[a.k].size * 0.64 : Math.min(32, 6 + a.damage * 0.18);
    if (heavy || big) {
      sfx.play('boom', 0.85, pan, distance);
      shake = Math.max(shake, big ? 4 : Math.min(size / 30, 2));
    }
    particles('boom', { ...a, z: a.endZ || 9, size, life: big ? 1.8 : heavy ? 0.88 : 0.34 });
    particles(
      'debris',
      { ...a, z: a.endZ || 9, size: size * 1.35, life: heavy ? 0.9 : 0.46 },
      big ? 34 : heavy ? 12 : 3
    );
  }
}
function storeGame(show = false) {
  if (!run || run.result !== -1) return;
  const ok = storage.put('battle', { match: run.data(), cam, pace, group, tab, selected: [...sel] });
  if (show) announce(ok ? '已保存到当前浏览器' : '存储空间不足，请不要关闭页面', ok ? 'ready' : 'error');
}
async function start(saved = null, chosen = null) {
  if (loading) return;
  loading = true;
  paused = true;
  music.stop();
  sfx.unlock();
  const opts = saved?.match.opt || chosen || newBattle();
  $('veil').hidden = false;
  $('popup').innerHTML =
    '<h2>正在部署部队</h2><p>' +
    maps[opts.map] +
    '　/　' +
    factions[opts.country] +
    ' 对阵 ' +
    (opts.enemies || [opts.enemy]).map((c) => factions[c]).join('、') +
    '</p><progress></progress>';
  try {
    await loadArt(opts.map);
    run = new Match(opts, scenes[opts.map], saved?.match);
    run.notify = eventFX;
    $('game').hidden = false;
    $('lobby').hidden = true;
    $('veil').hidden = true;
    $('toast').hidden = true;
    $('tip').hidden = true;
    modal = '';
    paused = false;
    group = saved?.group || [];
    sel = new Set(saved?.selected || [base().id]);
    tab = saved?.tab || 0;
    mode = '';
    patrolPreview = bombPreview = null;
    box = hover = plan = null;
    fx = [];
    incomePulses.clear();
    $('fundsGain').hidden = true;
    shake = 0;
    // Do not resume a battle at fast-forward before the player can react.
    pace = SPEEDS[saved?.pace] === 0.5 ? saved.pace : 0;
    pending = null;
    enemyCursor = buildingId = lastUnit = 0;
    lastRoster = '';
    adding = false;
    previous = '';
    quickReset();
    resize();
    cam = saved?.cam || { x: SX[0], y: SY[0] - 35, z: clamp(Math.min(vw / 838, vh / 448), 0.82, 1.62) };
    if (saved?.cam) {
      const ratio = W / (saved.match.mapWidth || 4800);
      cam = { ...cam, x: cam.x * ratio, y: cam.y * ratio };
    }
    bounded();
    hudKey = trayKey = supportKey = '';
    lastTime = performance.now();
    acc = 0;
    saveAt = run.time + 18;
    hud();
    draw();
    sounds();
    sfx.play('ready');
    storeGame();
  } catch (e) {
    console.error(e);
    run = null;
    $('game').hidden = true;
    $('lobby').hidden = false;
    popup(
      'error',
      '载入未完成',
      '<p>战场文件未能完整载入。检查网络后可以重试。</p><button class="big gold" id="retryBattle">重新载入</button>'
    );
    // Retry the same attempt, particularly when the player was loading a save.
    $('retryBattle').onclick = () => start(saved, opts);
  } finally {
    loading = false;
  }
}
function exit() {
  if (run?.result < 0) storeGame();
  run = null;
  modal = '';
  paused = false;
  music.stop();
  $('veil').hidden = true;
  $('game').hidden = true;
  $('tip').hidden = true;
  $('lobby').hidden = false;
  lobby();
}
function popup(kind, title, html, close = true) {
  if (run) paused = true;
  music.stop();
  modal = kind;
  $('tip').hidden = true;
  $('popup').innerHTML =
    '<h2><span>' +
    title +
    '</span>' +
    (close ? '<button class="x" data-a="back" aria-label="关闭">' + icon('close') + '</button>' : '') +
    '</h2>' +
    html;
  $('veil').hidden = false;
  $('popup').scrollTop = 0;
}
function hideModal() {
  if (modal === 'end' || loading) return;
  if (previous === 'pause' && modal !== 'pause') {
    previous = '';
    pauseMenu();
    return;
  }
  previous = modal = '';
  paused = false;
  $('veil').hidden = true;
  lastTime = performance.now();
  hudKey = '';
  sounds();
}
function economyReport() {
  const cap = AI_CAP[run.opt.diff];
  const rows = run.p
    .map((p, s) => {
      const { army, training } = run.forceCounts(s);
      const label = factions[p.c] + (s ? '' : '·我');
      return (
        '<tr><th style="color:' +
        teamColors[s] +
        '">' +
        label +
        '</th>' +
        (p.eliminated
          ? '<td colspan="5">已出局</td>'
          : '<td>' +
            fmt(p.money) +
            '</td><td>' +
            army +
            '</td><td>' +
            training +
            '</td><td>' +
            (p.owned.miner || 0) +
            '</td><td>' +
            (p.owned.oil || 0) +
            '</td>') +
        '</tr>'
      );
    })
    .join('');
  return (
    '<details class="economy"><summary>各国资金与兵力 <small>每名电脑上限 ' +
    cap +
    '</small></summary>' +
    '<table><thead><tr><th>国家</th><th>资金</th><th>在场</th><th>在训</th><th>矿车</th><th>油井</th></tr></thead><tbody>' +
    rows +
    '</tbody></table>' +
    '<p>在场和在训的战斗单位合计占用名额。每国开局 10,000 资金，矿石有限，油井每座每秒收入 12。' +
    (run.opt.diff === 0 ? '新兵的生产速度为你的 78%。' : '相同条件下，电脑和你的生产速度相同。') +
    '当前全场速度为 ' +
    SPEEDS[pace] +
    '×，双方同步。' +
    '</p></details>'
  );
}
function pauseMenu() {
  if (!run || run.result !== -1 || loading) return;
  keys.clear();
  held = box = pinch = null;
  points.clear();
  storeGame();
  previous = '';
  popup(
    'pause',
    '战局暂停',
    '<div class="row"><span>' +
      maps[run.opt.map] +
      ' · ' +
      diffNames[run.opt.diff] +
      '</span><b>' +
      clock(run.time) +
      '</b></div>' +
      roster() +
      economyReport() +
      '<div class="actions">' +
      btn('tree', '科技树', 'tree') +
      btn('help', '作战手册', 'book') +
      btn('save', '保存进度', 'save') +
      btn('full', '全屏切换', 'full') +
      btn('sound', '声音设置', volume.effects || volume.music ? 'sound' : 'muted') +
      btn(
        'mute',
        volume.effects || volume.music ? '全部静音' : '恢复音效',
        volume.effects || volume.music ? 'muted' : 'sound'
      ) +
      btn('restart', '重新开局') +
      btn('leave', '返回主菜单') +
      '</div>' +
      btn('back', '继续作战', 'forward', 'big gold')
  );
}
function finish() {
  const won = run.result === 0,
    p = run.p[0];
  paused = true;
  storage.put('battle', null);
  sfx.play(won ? 'win' : 'lose');
  popup(
    'end',
    won ? '战斗胜利' : '作战失利',
    '<p>' +
      maps[run.opt.map] +
      '</p>' +
      roster() +
      economyReport() +
      '<p>' +
      (won ? '敌方指挥中心和基地车已全部摧毁。' : '我方已失去全部指挥中心和基地车。') +
      '</p>' +
      [
        ['作战时长', clock(run.time)],
        ['采矿收入', fmt(p.earned)],
        ['油井收入', fmt(p.oilIncome)],
        ['摧毁目标', p.kills],
        ['我方损失', p.loss],
      ]
        .map((a) => '<div class="row">' + a[0] + '<b>' + a[1] + '</b></div>')
        .join('') +
      '<div class="actions">' +
      btn('leave', '主菜单') +
      btn('again', '再战一局', 'forward', 'gold') +
      '</div>',
    false
  );
}
function tree() {
  const c = run ? run.p[0].c : opt.country,
    n = nations[c];
  if (modal === 'pause') previous = 'pause';
  let list = entries.filter((d) => d.tab >= 0 && (d.exclusive === undefined || d.exclusive === c));
  const row = (a, b) => '<div class="row"><b>' + a + '</b><span>' + b + '</span></div>';
  const path = routeTo(c, n.special);
  const techflow = path
    .map((k, i) => {
      let state = run ? (run.p[0].owned[k] ? 'learned' : run.prerequisite(0, k) ? 'waiting' : 'available') : '';
      const short = {
        power: '电站',
        factory: '车厂',
        refinery: '精炼厂',
        barracks: '兵营',
        radar: '雷达',
        lab: '研究院',
        airfield: '机场',
        dock: '船坞',
      };
      const node = short[k] || D[k].name;
      const img = bank[art[k + '0']?.file]
        ? '<img src="' + portrait(k) + '" alt="">'
        : icon(
            {
              refinery: 'funds',
              power: 'power',
              barracks: 'infantry',
              factory: 'build',
              radar: 'scan',
              lab: 'tree',
              airfield: 'aim',
              dock: 'sea',
            }[k] || (D[k].water ? 'sea' : D[k].air ? 'strike' : 'armor')
          );
      return (
        '<div class="' +
        state +
        '"><small>' +
        (state === 'learned' ? '已建成' : state === 'available' ? '可生产' : String(i + 1).padStart(2, '0')) +
        '</small>' +
        img +
        '<b>' +
        node +
        '</b></div>'
      );
    })
    .join('<i>›</i>');
  let html =
    '<div class="techflow">' +
    techflow +
    '</div><p><b>' +
    school(c) +
    '</b></p><p>' +
    n.perks +
    '。' +
    D[n.special].info +
    '</p>' +
    row(n.research, n.effect) +
    '<p>上方是专属单位的推荐建造顺序。下方列出各设施的前置要求。</p>';
  for (let d of list.filter((d) => d.b)) {
    let units = list
      .filter((u) => u.from === d.id)
      .map((u) => u.name + (needs(c, u.id)[1] ? '（需' + D[needs(c, u.id)[1]].name + '）' : ''))
      .join('、');
    html += row(
      d.name,
      needs(c, d.id)
        .map((k) => D[k].name)
        .join(' + ') || '指挥中心'
    );
    if (units) html += '<p>' + units + '</p>';
  }
  popup('tree', flagText(c) + ' · 科技树', html + btn('back', '返回', '', 'big'));
}
function help() {
  if (modal === 'pause') previous = 'pause';
  popup(
    'help',
    '作战手册',
    '<p><b>开局布防</b>　首波最早出兵时间为新兵 04:30、标准 03:30、精锐 02:30，最多派 3、4、6 个地面单位。先造精炼厂、兵营和炮塔，留些兵力守基地。后续会有飞机和远程火力。</p>' +
      '<p><b>速度与预警</b>　点右上角的倍速可切换到 0.5× 慢速。倍速会同时影响所有国家。敌军集结时提前约 30 秒提醒，若在快进会恢复至 1×。主动进攻敌方基地会遭到反击。</p>' +
      '<p><b>胜利目标</b>　蓝色是你，从左下角出发。每国一辆基地车、10,000 资金。失去全部基地车和指挥中心即出局，最后存活的一方获胜。</p>' +
      '<p><b>建设</b>　点基地车展开。点指挥中心，依次建电站、精炼厂、兵营和车厂。倒计时结束后点指挥中心或「放置」，点绿色预览建成。长按或右键点生产栏卡片可取消并退款。缺电会减慢生产，防御塔与支援停机。</p>' +
      '<p><b>集结</b>　点兵营、车厂、机场或船坞，再点空地插旗。远处可点「集结点」再点小地图。选中哪栋建筑下单，新兵就从那里出发。船坞请点水面。矿车自动采矿。</p>' +
      '<p><b>选兵</b>　点单位或名称，双击选本屏同类。长按战场再拖动可框选。打开「部队」，点卡片选全地图同类，再点定位。「加选」可增减兵种或单个单位。</p>' +
      '<p><b>交战</b>　步兵自动迎击视野内的敌人，守点时打完会归位。点空地沿路迎战，点敌人集中火力。「强移」用于撤退，途中不开火。「驻守」只在原地迎敌，再点一次恢复警戒。</p>' +
      '<p><b>混编</b>　框选多种地面部队一起推进，坦克在前，步兵分列两翼，火箭兵和防空车居中，军医随队，远程炮兵压后。彩色标记显示各自的落位。</p>' +
      '<p><b>救护</b>　兵营训练战地军医。军医会走近伤员，绿色圈内每秒为一名己方步兵恢复 12 点生命。单选军医再点步兵可跟随并优先救治，点「停止」解除。驻守时只在原地治疗。不能自疗，治疗效果不叠加。</p>' +
      '<p><b>随队维修</b>　战车工厂生产装甲维修车。单选维修车再点己方坦克等车辆可跟随，满耐久也会跟队。紫圈内每秒修复最多 24 点耐久。点「停止」解除跟随，「驻守」可原地维修。不能自修，维修效果不叠加。</p>' +
      '<p><b>机场机位</b>　每座机场有 4 个机位，直升机、战斗机与轰炸机共用。排队和出击中的飞机都占位，点机场可查看或选中每架飞机。失去机场后飞机优先转场，没有机位的生产订单自动退款。</p>' +
      '<p><b>舰队维修</b>　船坞可生产舰队维修船。和军舰一起点水面推进，维修船会列在后方。也可单选维修船再点一艘己方军舰跟随。每秒修复最多 32 点耐久，不能自修，效果不叠加。点「停止」解除跟随，「驻守」可原地维修。</p>' +
      '<p><b>机场维修</b>　飞机落地后补给和维修同步进行，每架每秒修复 ' +
      AIRFIELD_REPAIR +
      ' 点，缺电暂停。自动巡逻会等修满后复飞，装弹完毕也可手动出击。直升机点「返航」回机位维修，移动或攻击即可起飞。</p>' +
      '<p><b>定点轰炸</b>　美国建成机场和研究院后可生产雨燕轰炸机。选中后直接点敌军，或点「轰炸」在战场、小地图上指定落点。每架每次投一枚炸弹，返航后通电补给 10 秒，原地待命。集结点不影响轰炸机。J 轰炸，L 返航。</p>' +
      '<p><b>空中巡逻</b>　四国机场均可生产游隼战斗机。默认守卫机场或机场集结点。选战斗机点「巡逻」再点战场或小地图，绿色圈内发现敌机就会出击。每架携带 4 枚空空导弹，交战结束或打空后自动返航，供电正常时补给 6 秒，修满后再回原区。手动「返航」会取消巡逻。G 巡逻，L 返航。</p>' +
      '<p><b>防空</b>　选中单位或放置防御塔时，<span class="landRange">金色实线</span>代表对地射程，<span class="airRange">蓝色虚线</span>代表对空射程。防空阵列速射近防，建雷达后可造远程导弹阵地。搭配防空车护送部队，护卫舰保护船队。</p>' +
      '<p><b>经济与科技</b>　精炼厂附带矿车。矿石会采空，蓝晶矿采集更快。选工程师点油井，每座进驻一人，进驻后每秒 +12。维修己方建筑不会消耗工程师。雷达可定点侦察，点研究院升级科技。</p>' +
      '<p><b>视角</b>　单指拖地图，双指缩放。拖动小地图，点准星依次查看各国基地。点「全图」或按 V 暂停查看战场，点地图定位并继续。鼠标滚轮缩放，中键拖动或 WASD 移视角，空格回基地。</p>' +
      '<p><b>快捷键</b>　左键框选，Shift 加选，右键下令。Q 全军，E 本屏，R 集结，M 推进，F 强移，H 驻守，X 停止，Ctrl + 数字编队，数字选队，Esc 暂停或取消指令。</p>' +
      '<p><b>存档</b>　每 18 秒自动保存一份战局至当前浏览器。新局会替换旧存档。</p>' +
      btn('back', '了解', 'ok', 'big gold')
  );
}
function studyMenu() {
  const p = run.p[0],
    n = nations[p.c];
  let html = '<p>研究期间其他生产队列照常运转。</p>';
  for (let i = 0; i < 3; i++)
    html += btn(
      'study' + i,
      '<span><b>' +
        (i === 2 ? n.research : researches[i]) +
        '</b><small>' +
        (i === 2 ? n.effect : researchText[i]) +
        '</small></span><i>' +
        (p.up[i]
          ? '已完成'
          : p.study?.i === i
          ? '剩 ' + Math.ceil(p.study.left) + ' 秒'
          : fmt(researchCost[i])) +
        '</i>',
      '',
      'tech'
    );
  popup('study', '技术研究院', html);
}
function openPlan(k) {
  const pos = run.suggest(0, k, cam);
  if (!pos) {
    announce('附近没有合适位置，请调整建筑布局', 'error');
    return;
  }
  toastUntil = 0;
  mode = 'place';
  plan = { ...pos, k };
  hudKey = '';
  if (
    k === 'dock' ||
    Math.abs(project(pos).x - vw / 2) > vw * 0.28 ||
    Math.abs(project(pos).y - vh / 2) > vh * 0.24
  )
    panTo(pos);
  hud();
}
function selectedAirfield() {
  return picked().find((a) => a.s === 0 && a.k === 'airfield')?.id;
}
function productionHint(k, fieldId) {
  const req = run.prerequisite(0, k);
  if (!req && D[k].air && !run.airfieldFor(0, fieldId)) return '机位已满';
  return req;
}
function giveOrder(k, cancel = false) {
  if (!run || paused) return;
  const p = run.p[0],
    d = D[k],
    q = p.queues[d.tab];
  if (cancel) {
    if (run.cancel(0, d.tab, k, d.air ? selectedAirfield() : undefined) && plan?.k === k) clearMode();
    hud();
    return;
  }
  if (mode === 'place') clearMode();
  if (q[0]?.k === k && d.b) {
    if (q[0].left === 0) openPlan(k);
    else announce('还需 ' + Math.ceil(q[0].left) + ' 秒 · 长按可退款');
  } else if (run.enqueue(0, k, picked().find((a) => a.s === 0 && a.k === d.from)?.id) && d.b)
    announce(d.name + '开始建造');
  hud();
}
function clearMode() {
  patrolPreview = bombPreview = null;
  mode = '';
  box = null;
  plan = null;
  hudKey = '';
}
function choose(people, pan = false) {
  clearMode();
  buildingId = 0;
  if (people.some((a) => ownUnit(a) && a.k !== 'mcv')) tab = ARMY_TAB;
  else adding = false;
  $('tip').hidden = true;
  sel = new Set(people.map((a) => a.id));
  if (pan && people.length) panTo(people[0]);
  hud();
  sfx.play('select');
}
function setMode(m) {
  clearMode();
  mode = m;
  hud();
}
function ability(i) {
  let m = mode === i ? '' : i;
  setMode(m);
}
function deploy() {
  let m = picked().find((a) => a.s === 0 && a.k === 'mcv');
  if (m && run.deploy(m)) {
    tab = 0;
    choose([m], true);
    zoomTo(Math.max(0.63, Math.min(cam.z, vw / 940, vh / 490)));
    hud();
  }
}

function hud() {
  if (!run) return;
  const p = run.p[0],
    u = picked(),
    a = u[0],
    d = a && D[a.k],
    now = performance.now();
  if (now > toastUntil) $('toast').hidden = true;
  const put = (id, h) => {
    if ($(id)._value !== h) {
      $(id).innerHTML = h;
      $(id)._value = h;
    }
  };
  put('fundsValue', fmt(p.money));
  put('power', icon('power') + p.use + '/' + p.out);
  $('power').classList.toggle('bad', !statPower(p));
  put('pop', icon('troop') + run.a.filter((a) => a.s === 0 && !D[a.k].b).length);
  put('time', clock(run.time));
  put('speed', SPEEDS[pace] + '×');
  const job = p.queues[0][0],
    ready = p.queues.find((q) => q.length && D[q[0].k].b && q[0].left === 0)?.[0];
  let goal = !p.owned.hq
    ? '点基地车展开'
    : !statPower(p)
    ? '电力不足 · 补建电站'
    : ready
    ? '点指挥中心放置' + D[ready.k].name
    : job
    ? D[job.k].name + ' ' + Math.ceil(job.left) + ' 秒'
    : !p.owned.power
    ? '建造涡轮电站'
    : !p.owned.refinery
    ? '建造矿石精炼厂'
    : !p.owned.barracks
    ? '建造野战兵营'
    : !p.owned.factory
    ? '建造战车工厂'
    : '摧毁敌方指挥中心';
  const rivals = run.p
    .slice(1)
    .map((r, i) => (r.eliminated ? '' : `<span style="--team:${teamColors[i + 1]}">${factions[r.c]}</span>`))
    .join('');
  const raid = run.nextRaid(),
    incoming = run.incoming;
  const active = incoming && run.time - incoming.at < 80 && incoming.ids.some((id) => run.alive(id));
  const remaining = raid && Math.ceil(raid.departure - run.time);
  const urgent = raid && remaining <= 30;
  let warning = '';
  if (urgent) warning = factions[run.p[raid.s].c] + (remaining > 0 ? '出兵 ' + clock(remaining) : '正在集结');
  else if (active) warning = factions[run.p[incoming.s].c] + '来袭 · ' + incoming.size + ' 单位';
  else if (raid && !p.raids) warning = '首波出兵 ' + clock(remaining);
  if (p.owned.barracks && !p.raids && !job && !ready && statPower(p) && !p.owned.turret && !p.queues[1].length)
    goal = '在基地前方建炮塔';
  $('mission').classList.toggle('urgent', !!(urgent || active));
  put(
    'mission',
    flag(p.c) +
      '<span>' +
      goal +
      (warning ? '<em>' + warning + '</em>' : '') +
      '</span><small>' +
      rivals +
      '</small>'
  );
  for (let i = 0; i < 5; i++) {
    const item = $('tabs').children[i],
      job = p.queues[i][0];
    item.classList.toggle('on', tab === i);
    let badge = item.querySelector('i');
    if (!job) {
      if (badge) badge.remove();
      continue;
    }
    if (!badge) {
      badge = document.createElement('i');
      item.append(badge);
    }
    badge.className = job.left ? '' : 'ready';
  }
  forcePanel(u);
  const cards = entries.filter((o) => o.tab === tab && (o.exclusive === undefined || o.exclusive === p.c));
  const tk = tab + '-' + p.c + '-' + !!p.up[2];
  if (trayKey !== tk) {
    $('tray').innerHTML = cards
      .map(
        (o) =>
          '<button type="button" class="card" data-k="' +
          o.id +
          '" aria-label="' +
          o.name +
          '"><em hidden></em><img alt="" draggable="false" src="' +
          portrait(o.id) +
          '">' +
          (o.aa ? '<label class="aaTag">空 ' + weaponRange(p, o.id, true) + '</label>' : '') +
          '<b>' +
          o.name +
          '</b><span></span><i hidden></i>' +
          icon('lock') +
          (o.exclusive !== undefined ? '<strong>★</strong>' : '') +
          '</button>'
      )
      .join('');
    $('tray').scrollTop = $('tray').scrollLeft = 0;
    trayKey = tk;
  }
  for (let i = 0; i < cards.length; i++) {
    const o = cards[i],
      k = o.id,
      b = $('tray').children[i],
      fieldId = o.air && selectedAirfield(),
      req = productionHint(k, fieldId),
      q = p.queues[tab].filter((j) => !fieldId || j.sourceId === fieldId),
      cur = q[0]?.k === k && q[0] === p.queues[tab][0] ? q[0] : null;
    const count = q.filter((j) => j.k === k).length,
      done = cur && !cur.left,
      price = costs(p.c, k);
    b.className = 'card' + (req ? ' locked' : '') + (done ? ' done' : '');
    const lock = b.querySelector('svg');
    lock.style.display = req ? 'block' : 'none';
    const hint = b.querySelector('span');
    hint.textContent = done
      ? '点击放置'
      : req
      ? req.replace('请先展开基地车', '展开基地车')
      : '$ ' + fmt(price);
    hint.style.color = !req && !done && price > p.money ? '#ef9583' : '';
    let progress = b.querySelector('em');
    progress.hidden = !cur;
    if (cur) progress.style.height = (1 - cur.left / o.time) * 100 + '%';
    const num = b.querySelector('i');
    num.hidden = !count || done;
    if (count && !done)
      num.textContent = (count > 1 ? '×' + count + ' ' : '') + (cur ? Math.ceil(cur.left) + 's' : '排队');
  }
  let title = '',
    small = '';
  if (!a) {
    title = factions[p.c];
    small = '已就绪';
  } else if (u.length === 1) {
    title = a.k === 'oil' && a.s !== NEUTRAL ? '油井' : d.name;
    small =
      a.k === 'airfield' && a.s === 0
        ? buildingStatus(a)
        : d.air && a.flight && a.s === 0
        ? flightStatus(a)
        : a.k === 'lab' && p.study
        ? '研究 ' + Math.ceil(p.study.left) + 's'
        : Math.ceil(a.hp) + ' / ' + a.max;
  } else {
    title = '已选 ' + u.length + ' 个单位';
    small = u.filter(isArmy).length + ' 个战斗单位';
  }
  put(
    'selection',
    (a ? '<img src="' + portrait(a.k, a.s) + '" alt="">' : '') +
      '<div><b>' +
      title +
      '</b><small>' +
      small +
      '</small></div>'
  );
  let hints = {
    place:
      plan && D[plan.k].damage
        ? p.out < p.use - D[plan.k].power
          ? '<span style="color:#ffa382">建造后将缺电，防御停机</span>'
          : rangeCaption(p, plan.k) + ' · 拖动调整，点绿色预览建造'
        : '点绿色预览建造 · 拖动可调整位置',
    box: '拖动框选部队',
    march: '点战场或小地图推进，沿途迎战',
    move: '点战场或小地图强制移动，途中不开火',
    scan: '点选区域进行侦察',
    nuke: '点选导弹落点',
    rally: '点战场或小地图设置集结点',
    patrol: '点战场或小地图划定巡逻区 · 可拖动预览',
    bomb: '点敌军或小地图指定落点 · 拖动预览爆炸范围',
    sell: '再点一次确认回收',
    attack: '请选择进攻目标',
  };
  $('modeHint').hidden = !mode && !held?.longPress;
  put('modeHint', held?.longPress ? '拖动框选，松开选中' : hints[mode] || '');
  const soldiers = u.filter((v) => v.s === 0 && isArmy(v));
  const fighters = soldiers.filter((v) => v.k === 'fighter');
  const bombers = soldiers.filter((v) => v.k === 'jet');
  const other = soldiers.filter((v) => !isFixedWing(v));
  const holding = other.length && other.every((v) => v.hold);
  let key = [mode, holding, !!a?.rally, ...u.map((b) => b.id), a?.k, a?.repair, ready?.k, group.length].join(
    ','
  );
  if (key !== hudKey) {
    const orders = $('orders');
    let html = '';
    if (mode) {
      if (mode === 'place') html += btn('place', '确认建造', 'ok', 'confirm') + btn('refund', '退款', 'sell');
      if (mode === 'rally' && a?.rally) html += btn('clearRally', '清除集结点', 'flag');
      if (mode === 'sell') html += btn('sellYes', '确认回收', 'sell', 'danger');
      html += btn('cancel', '取消', 'close');
    } else {
      if (u.some((m) => m.s === 0 && m.k === 'mcv')) html += btn('deploy', '展开基地', 'build', 'primary');
      if (ready) html += btn('ready', '放置' + D[ready.k].name, 'ok', 'confirm');
      if (a && d.b && a.s === 0) {
        if (a.k === 'lab') html += btn('research', '研究', 'tree', 'primary');
        if (producer(a)) html += btn('rally', a.rally ? '改集结点' : '集结点', 'flag', 'primary');
        if (d.price)
          html +=
            btn('repair', a.repair ? '停修' : '维修', 'repair', a.repair ? 'on' : '') +
            btn('sell', '回收', 'sell');
      }
      if (bombers.length) html += btn('bomb', '轰炸', 'strike', 'primary');
      if (fighters.length) html += btn('patrol', '巡逻', 'patrol', 'primary');
      if (soldiers.some((v) => D[v.k].air)) html += btn('return', '返航', 'return');
      if (other.length)
        html +=
          btn('march', '推进', 'target', 'primary') +
          btn('move', '强移', 'forward') +
          btn('hold', '驻守', 'shield', holding ? 'on' : '');
      if (fighters.length && !other.length) html += btn('move', '强移', 'forward');
      if (ownUnit(a) && a.k !== 'mcv' && (!isFixedWing(a) || other.length)) html += btn('stop', '停止', 'stop');
      html += btn('all', '全军', 'troop') + btn('box', '框选', 'box') + btn('home', '基地', 'base');
      if (a) html += btn('deselect', '取消', 'close');
      if (a && a.s === 0 && !d.b) html += btn('assign', '编队', 'rank');
      if (group.length) html += btn('recall', '选队', 'flag');
    }
    orders.innerHTML = html;
    orders.scrollLeft = 0;
    hudKey = key;
  }
  updateBuildingMenu(a);
  const sk = [
    p.owned.radar,
    p.owned.missile,
    p.owned.lab,
    Math.ceil(p.scan),
    Math.ceil(p.nuke),
    statPower(p),
    !!p.study,
  ].join(':');
  if (sk !== supportKey) {
    let h = '';
    if (p.owned.lab) h += btn('research', p.study ? '研究中' : '研究', 'tree');
    for (let [id, k, n, k2] of [
      ['scan', 'radar', '侦察', 'scan'],
      ['nuke', 'missile', '导弹', 'strike'],
    ]) {
      if (!p.owned[k]) continue;
      let left = Math.ceil(p[id]),
        busy = !statPower(p) || left > 0;
      h +=
        '<button data-a="' +
        id +
        '" ' +
        (busy ? 'disabled' : '') +
        '>' +
        icon(k2) +
        (!statPower(p) ? '缺电' : left ? left + 's' : n) +
        '</button>';
    }
    $('support').innerHTML = h;
    supportKey = sk;
  }
}
function go(a) {
  if (loading) return;
  sfx.unlock();
  if (a === 'full') {
    const e = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (e.requestFullscreen)
      e.requestFullscreen().catch(() => announce('当前浏览器未开放全屏，可横屏游玩'));
    else if (e.webkitRequestFullscreen) e.webkitRequestFullscreen();
    else if (run) announce('可将网页添加到主屏幕再打开');
    else
      popup(
        'full',
        '全屏游玩',
        '<p>当前浏览器不支持页面全屏。可以横屏游玩，或在浏览器分享菜单选择「添加到主屏幕」。</p>'
      );
    return;
  }
  if (a === 'sound') return soundMenu();
  if (a === 'mute') {
    const silent = !volume.effects && !volume.music;
    volume.effects = silent && modal === 'pause' ? 30 : 0;
    volume.music = 0;
    storage.put('effectsVolume', volume.effects);
    storage.put('musicVolume', 0);
    sounds();
    if (modal === 'pause') pauseMenu();
    else if (modal === 'sound') soundMenu();
    return;
  }
  sfx.play('click', 0.55);
  if (a === 'back') return hideModal();
  if (a === 'overview' && !modal) return overview();
  if (a === 'help') return help();
  if (a === 'tree') return tree();
  if (a === 'prev' || a === 'next') {
    opt.map = (opt.map + (a === 'next' ? 1 : 2)) % 3;
    lobby();
    return;
  }
  if (a.startsWith('nation')) {
    opt.country = Number(a.at(-1));
    lobby();
    return;
  }
  if (a.startsWith('diff')) {
    opt.diff = Number(a.at(-1));
    lobby();
    return;
  }
  if (a.startsWith('size')) {
    opt.size = Number(a.at(-1));
    lobby();
    return;
  }
  if (a === 'start' && storage.get('battle', null)?.match?.time > 15 && modal !== 'confirm') {
    popup(
      'confirm',
      '开始新的作战',
      '<p>新战局会替换当前浏览器保存的进度。</p><div class="actions">' +
        btn('back', '取消') +
        btn('start', '开始新战局', '', 'gold') +
        '</div>'
    );
    return;
  }
  if (a === 'start' || a === 'resume' || a === 'again') {
    previous = '';
    start(a === 'resume' ? storage.get('battle', null) : null, a === 'again' ? run.opt : null);
    return;
  }
  if (!run) return;
  if (a === 'speed' && !paused) {
    const speeds = [...SPEEDS]
      .sort((a, b) => a - b)
      .map((speed) => {
        const i = SPEEDS.indexOf(speed);
        return btn('pace' + i, speed + '×', '', i === pace ? 'on' : '');
      });
    popup(
      'speed',
      '全场速度',
      '<p>双方同步变速。需要时间布防时，可以选择半速。敌军集结或出兵时，快进会自动恢复到 1×。</p>' +
        '<div class="paceOptions">' +
        speeds.join('') +
        '</div>'
    );
    return;
  }
  if (modal === 'speed' && a.startsWith('pace')) {
    const selected = Number(a.slice(4));
    if (SPEEDS[selected]) pace = selected;
    hideModal();
    hud();
    return;
  }
  if (a === 'pause') {
    pauseMenu();
    return;
  }
  if (a === 'restart') {
    previous = 'pause';
    popup(
      'confirm',
      '重新开局',
      '<p>当前进度会被替换。确认在同一战场重新开局？</p><div class="actions">' +
        btn('back', '返回') +
        btn('again', '重新开局', '', 'gold') +
        '</div>'
    );
    return;
  }
  if (a === 'leave') return exit();
  if (a === 'save') {
    hideModal();
    storeGame(true);
    return;
  }
  if (a.startsWith('study')) {
    hideModal();
    run.study(0, Number(a.at(-1)));
    hud();
    return;
  }
  if (paused) return;
  let units = picked(),
    u = units[0];
  if (a.startsWith('tab')) {
    tab = Number(a.at(-1));
    if (tab !== ARMY_TAB) adding = false;
    buildingId = 0;
    clearMode();
    $('tip').hidden = true;
  } else
    switch (a) {
      case 'home':
        panTo(base());
        if (base() && !units.some(ownUnit)) choose([base()]);
        break;
      case 'ping': {
        for (let i = 1; i < run.p.length; i++) {
          enemyCursor = (enemyCursor % (run.p.length - 1)) + 1;
          const target = base(enemyCursor);
          if (!target) continue;
          panTo(target);
          announce(factions[run.p[enemyCursor].c] + ' · ' + D[target.k].name, null, 1.6);
          break;
        }
        break;
      }
      case 'plus':
      case 'minus':
        zoomTo(cam.z * (a === 'plus' ? 1.24 : 1 / 1.24));
        break;
      case 'all': {
        const soldiers = run.a.filter((v) => v.s === 0 && isArmy(v));
        if (!soldiers.length) {
          announce('还没有战斗部队');
          break;
        }
        choose(soldiers);
        announce('已选 ' + soldiers.length + ' · 点地面推进，点敌军集火', null, 1.5);
        break;
      }
      case 'screen': {
        const visibleArmy = run.a.filter((v) => ownUnit(v) && isArmy(v) && onScreen(v));
        if (visibleArmy.length) selectTroops(visibleArmy, adding);
        else announce('当前画面没有我方战斗部队');
        break;
      }
      case 'multi':
        adding = !adding;
        if (adding) announce('点单位或兵种卡片加选，再点移出', null, 1.7);
        break;
      case 'locate':
        locateSquad();
        break;
      case 'bomb': {
        const jets = units.filter((v) => ownUnit(v) && v.k === 'jet');
        if (!jets.length) break;
        if (!jets.some(canBomb)) {
          announce('轰炸机尚未就绪 · ' + flightStatus(jets[0]));
          break;
        }
        ability('bomb');
        if (mode === 'bomb') bombPreview = { x: cam.x, y: cam.y };
        break;
      }
      case 'patrol':
        if (units.some((v) => v.s === 0 && v.k === 'fighter')) {
          ability('patrol');
          if (mode === 'patrol') patrolPreview = { x: cam.x, y: cam.y };
        }
        break;
      case 'return': {
        const n = run.command(units.filter(ownUnit), cam, 'return');
        const stranded = units.some((v) => ownUnit(v) && D[v.k].air && !v.homeId);
        if (!n && !stranded) break;
        clearMode();
        announce(stranded ? '需要空闲机位才能返航' : '已召回 · 落地后自动补给维修', null, 1.7);
        break;
      }
      case 'clearRally':
        if (run.setRally(u, null)) announce('新部队将留在建筑附近');
        clearMode();
        break;
      case 'hold': {
        const combatants = units.filter((v) => ownUnit(v) && isArmy(v) && !isFixedWing(v));
        if (!combatants.length) break;
        const active = combatants.every((v) => v.hold);
        run.command(combatants, cam, active ? 'stop' : 'hold');
        const staff = combatants.every(isFieldSupport);
        const action = combatants.every((a) => a.k === 'repairvan' || a.k === 'tender')
          ? '维修'
          : combatants.every((a) => a.k === 'medic')
          ? '救护'
          : '支援';
        announce(
          staff
            ? active
              ? '恢复自动' + action
              : '驻守 · 原地' + action
            : active
            ? '解除驻守 · 恢复警戒'
            : '原地驻守 · 只打射程内的敌人',
          null,
          1.6
        );
        clearMode();
        break;
      }
      case 'select':
      case 'deselect':
        choose([]);
        break;
      case 'deploy':
        deploy();
        break;
      case 'research':
        studyMenu();
        break;
      case 'stop':
        run.command(
          units.filter((v) => v.s === 0),
          cam,
          'stop'
        );
        clearMode();
        break;
      case 'repair':
        if (u && u.s === 0 && D[u.k].b) {
          u.repair = u.hp < u.max && !u.repair;
          announce(u.hp >= u.max ? '建筑完好' : u.repair ? '维修中，每秒消耗 21 资金' : '已停止维修');
        }
        break;
      case 'sellYes':
        run.sell(u);
        choose([]);
        break;
      case 'ready': {
        const j = run.p[0].queues.find((q) => q[0] && D[q[0].k].b && !q[0].left)?.[0];
        if (j) openPlan(j.k);
        break;
      }
      case 'place':
        if (plan && run.place(0, plan.k, plan)) {
          clearMode();
          buildingId = 0;
          sel.clear();
        }
        break;
      case 'refund':
        if (plan) run.cancel(0, D[plan.k].tab, plan.k);
        clearMode();
        break;
      case 'cancel':
        clearMode();
        break;
      case 'assign':
        group = [...sel];
        announce('已编入快速小队 · ' + group.length);
        break;
      case 'recall':
        choose(
          run.a.filter((a) => group.includes(a.id)),
          true
        );
        break;
      case 'scan':
      case 'nuke':
      case 'sell':
      case 'march':
      case 'move':
      case 'box':
      case 'rally':
        if (a === 'rally' && !producer(u)) break;
        if (['move', 'march'].includes(a) && !units.some(ownUnit)) break;
        ability(a);
        break;
    }
  hud();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (b && !b.disabled) go(b.dataset.a);
});
function frame(now) {
  const delta = clamp((now - lastTime) / 1000, 0, 0.14);
  lastTime = now;
  if (run && !paused && !loading) {
    acc += delta * SPEEDS[pace];
    let count = 0;
    moveCamera(delta);
    while (acc >= STEP && count < 9 && run.result === -1) {
      run.tick();
      acc -= STEP;
      count++;
    }
    if (now - controlsTime > 155) {
      controlsTime = now;
      hud();
      fx = fx.filter((e) => run.time - e.at < e.life);
      if (run.time >= saveAt) {
        storeGame();
        saveAt = run.time + 18;
      }
    }
    if (buildingId && !mode) followBuilding();
    draw();
  }
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => {
  resize();
  if (run && paused) draw();
  if (run && modal === 'overview') updateCameraFrame();
  if (run && buildingId) hud();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    music.stop();
    if (run && !paused) pauseMenu();
  }
});
window.addEventListener('pagehide', () => {
  if (!loading) storeGame();
});
boot();
requestAnimationFrame(frame);
