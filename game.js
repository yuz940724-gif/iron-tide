'use strict';
const btn = (a, t, i = '', cl = '') =>
  '<button data-a="' + a + '" class="' + cl + '">' + (i ? icon(i) : '') + t + '</button>';
const flagText = (c) => flag(c) + factions[c];
const school = (c) => doctrine(c).doctrine + ' · ' + D[doctrine(c).special].name;
function sounds(preview = false) {
  sfx.setVolume(volume.effects);
  music.setVolume(volume.music);
  document.querySelectorAll('#topbar [data-a=sound], .lobbyBar [data-a=sound]').forEach((b) => {
    b.innerHTML = icon(volume.effects || volume.music ? 'sound' : 'muted');
    b.setAttribute('aria-label', '声音设置');
  });
  if (volume.music && (preview || (run && !paused && !commandPause && run.result < 0))) music.play();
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
  const n = doctrine(opt.country),
    i = opt.map;
  $('intro').innerHTML =
    '<b>' + n.doctrine + '</b><span>特色 · ' + D[n.special].name + '</span><div>' + n.perks + '</div>';
  $('countMap').innerHTML = '<b>0' + (i + 1) + '</b> / 03';
  $('mapTitle').textContent = maps[i];
  $('mapInfo').textContent = briefings[i];
  $('mapExtent').textContent = W + ' × ' + H;
  $('mapGrowth').textContent = '原面积的 ' + (W * H) / (4800 * 5760) + ' 倍';
  $('startPins').innerHTML = startPins(opt.size);
  const img = 'art/land/thumb' + (i + 3) + '.webp';
  $('mapPreview').src = window.PACK ? PACK[img] : landURL(img);
  $('continue').hidden = !storage.get('battle', null)?.match;
  storage.put('settings', opt);
}
function overview() {
  const playing = !!run;
  const options = playing ? run.opt : opt;
  let hint = '已暂停 · 白框为当前视野，点地图定位并继续';
  if (!playing) {
    hint = [
      '主峰不可穿越，北鞍口和南麓林场都有蓝晶矿',
      '坦克可在盐滩展开，轻车能穿过西侧的干沟',
      '山路贯通两港，船坞可建在海湾的深水区',
    ][options.map];
  }
  const title = (playing ? fieldTitle(run) : maps[options.map]) + (playing ? ' · 战术地图' : ' · 出生点');
  const classic = playing && !run.battlefield;
  const keys = classic
    ? ''
    : '<span class="lineKey">主路</span><span class="lineKey sideKey">侧路</span>' +
      (options.map === 2 ? '<span class="lineKey seaKey">航道</span><span class="dockKey">港湾</span>' : '') +
      '<span class="gemKey">蓝晶</span>';
  popup(
    'overview',
    title,
    '<div id="strategicMap" class="' +
      (playing ? 'liveMap' : 'sizeMap') +
      (classic ? ' oldField' : '') +
      '">' +
      '<img alt="" draggable="false">' +
      (classic ? '' : '<canvas id="routeLayer" width="1050" height="1050"></canvas>') +
      (playing ? overviewPins() : startPins(options.size)) +
      '</div>' +
      '<div class="mapLegend">' +
      keys +
      '<span class="oreKey">矿区</span><span class="oilKey">油井</span>' +
      (classic ? '' : '<button id="toggleRoutes"></button>') +
      '</div><div class="mapNote">' +
      hint +
      '</div>'
  );
  const board = $('strategicMap');
  board.querySelector('img').src = playing ? terrain.img.src : $('mapPreview').src;
  if (!classic) {
    const layer = $('routeLayer'),
      button = $('toggleRoutes');
    paintGuide(layer.getContext('2d'), options.map, 0, 0, layer.width, layer.height, options.size, !playing);
    function refreshLayer() {
      layer.hidden = !showGuide;
      button.textContent = showGuide ? '隐藏标注' : '显示标注';
      button.setAttribute('aria-pressed', String(showGuide));
    }
    button.onclick = () => {
      showGuide = !showGuide;
      refreshLayer();
    };
    refreshLayer();
  }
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
    (assetIndex(opts.map, saved) < 3 ? classicNames : maps)[opts.map] +
    '　/　' +
    factions[opts.country] +
    ' 对阵 ' +
    (opts.enemies || [opts.enemy]).map((c) => factions[c]).join('、') +
    '</p><progress></progress>';
  try {
    await loadArt(assetIndex(opts.map, saved));
    $('game').hidden = false;
    $('lobby').hidden = true;
    $('veil').hidden = true;
    $('toast').hidden = true;
    $('fundsGain').hidden = true;
    restoreBattle(opts, saved);
    $('tip').hidden = true;
    modal = '';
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
  releaseModels();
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
  resetFieldInput();
  storeGame();
  previous = '';
  popup(
    'pause',
    '战局暂停',
    '<div class="row"><span>' +
      fieldTitle(run) +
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
      fieldTitle(run) +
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
    n = doctrine(c);
  if (modal === 'pause') previous = 'pause';
  let list = entries.filter(
    (d) => d.tab >= 0 && (seaAvailable() || !d.water) && (d.exclusive === undefined || d.exclusive === c)
  );
  const row = (a, b) => '<div class="row"><b>' + a + '</b><span>' + b + '</span></div>';
  const path = routeTo(c, n.special, seaAvailable());
  const techflow = path
    .map((k, i) => {
      let state = run ? (run.p[0].owned[k] ? 'learned' : run.prerequisite(0, k) ? 'waiting' : 'available') : '';
      const short = {
        power: '发电站',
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
    '<p>上方是本国特色科技的建造顺序。下方列出各设施的前置要求。</p>';
  for (let d of list.filter((d) => d.b)) {
    let units = list
      .filter((u) => u.from === d.id)
      .map(
        (u) =>
          u.name +
          (needs(c, u.id, seaAvailable())[1] ? '（需' + D[needs(c, u.id, seaAvailable())[1]].name + '）' : '')
      )
      .join('、');
    html += row(
      d.name,
      needs(c, d.id, seaAvailable())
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
      '<p><b>建设</b>　点基地车展开，先建发电站。建造和防御各排 6 项。连续点建筑卡片下单，再点「预选位置」，拖到绿色格子并逐栋确认。选好后完工自动放置，下一栋自动开工。可点「调整位置」重选，未选址的建筑完工后等你手动放置。长按或右键从最后一单开始退款，失去前置的订单也会退回。缺电会减慢生产，防御塔与支援停机。</p>' +
      '<p><b>地形</b>　陡壁和沟壑会挡住部队，地面部队上坡会减速。松岭、赤岩以陆空作战为主。雪岬双港可造船，点全图查看航道。脚印、车辙和履带印会逐渐消退。</p>' +
      '<p><b>集结</b>　点兵营、车厂、机场或船坞，再点空地插旗。远处可点「集结点」再点小地图。选中哪栋建筑下单，新兵就从那里出发。船坞请点水面。矿车会自动绕路、换矿和交矿。选中后可点矿脉指定目标，或点「自动采矿」重选路线。</p>' +
      '<p><b>选兵</b>　点「本屏」选画面里的战斗部队。点单位或名称可单选，双击选本屏同类。长按空地拖动框选，长按己方单位打开轮盘。点旁边的头像精确选兵。打开「部队」，点卡片选全地图同类，再点定位。「加选」可增减兵种或单个单位。</p>' +
      '<p><b>交战</b>　步兵自动迎击视野内的敌人，守点时打完会归位。点空地沿路迎战，点敌人集中火力。点「集火」可拖动瞄准，松开锁定红框内的敌人。也可先点敌人，再点「本屏集火」派出画面里的可用火力，战斗机和轰炸机单独指挥。「强移」用于撤退，途中不开火。「驻守」只在原地迎敌，再点一次恢复警戒。</p>' +
      '<p><b>混编</b>　框选多种地面部队一起推进，坦克在前，步兵分列两翼，火箭兵和防空车居中，军医随队，远程炮兵压后。彩色标记显示各自的落位。选中至少两名陆军或两艘舰艇，点「布阵」或按 Z，画线后松开即可前往驻守。</p>' +
      '<p><b>救护</b>　兵营训练战地军医。军医会走近伤员，绿色圈内每秒为一名己方步兵恢复 12 点生命。单选军医再点步兵可跟随并优先救治，点「停止」解除。驻守时只在原地治疗。不能自疗，治疗效果不叠加。</p>' +
      '<p><b>地形</b>　陡崖、深沟与冰裂谷不能通行或建造，陆军会绕行山口，上坡时车辆减速更明显。步兵留下脚印，坦克压出履带纹，轮式车辆留下双道车辙。雪地最容易辨认，草地恢复最快。</p>' +
      '<p><b>触屏指挥</b>　点顶栏「指挥」可分选陆军、海军、空军或受损单位。选中部队后长按 1 至 4 保存编队，轻点选队，双击定位。补员按原兵种与缺额付费排产。可指定下一次训练 5 或 10 个，长按生产卡仍可撤单。战术暂停时可布置命令，点「继续」恢复。</p>' +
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
      '<p><b>快捷键</b>　左键框选，Shift 加选，右键下令。Q 全军，E 本屏，R 集结，C 集火，M 推进，F 强移，H 驻守，X 停止，Ctrl + 数字编队，数字选队，Esc 暂停或取消指令。</p>' +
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
  put('speed', commandPause ? '继续' : SPEEDS[pace] + '×');
  $('speed').classList.toggle('resumeBattle', commandPause);
  $('speed').title = commandPause ? '结束战术暂停' : '调整全场速度';
  const construction = constructionHint(p),
    ready = readyProject(p),
    siteLabel = siteButton(p),
    canCycle = plan?.batch && projects(p).length > 1;
  const queuedPreview = plan && visibleConstructionQueue();
  let goal = plan?.batch
    ? planTitle()
    : queuedPreview
    ? p.out < p.use - D[plan.k].power
      ? '建造后缺电 · 防御停机'
      : D[plan.k].damage
      ? '绿格可建 · ' + rangeCaption(p, plan.k)
      : '绿格可建 · 拖动对齐'
    : commandPause
    ? '战术暂停 · 仍可下令'
    : !p.owned.hq
    ? '点基地车展开'
    : construction
    ? construction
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
  if (
    !commandPause &&
    p.owned.barracks &&
    !p.raids &&
    !construction &&
    statPower(p) &&
    !p.owned.turret &&
    !p.queues[1].length
  )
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
    badge.className = job.left || job.site ? '' : 'ready';
  }
  forcePanel(u);
  deckHud();
  const cards = entries.filter(
    (o) => o.tab === tab && (seaAvailable() || !o.water) && (o.exclusive === undefined || o.exclusive === p.c)
  );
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
      done = cur && !cur.left && !cur.site,
      price = costs(p.c, k);
    b.className =
      'card' +
      (req && !count ? ' locked' : '') +
      (done ? ' done' : '') +
      (k === 'power' && suggestPower(p) ? ' starter' : '');
    const lock = b.querySelector('svg');
    lock.style.display = req && !count ? 'block' : 'none';
    const hint = b.querySelector('span');
    hint.textContent = done
      ? '放置' + (count > 1 ? ' ×' + count : '')
      : o.b && !count && !req && run.prerequisite(0, k)
      ? '可排队 $' + price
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
      num.textContent = o.b
        ? buildingJobHint(
            q.find((j) => j.k === k),
            !!cur,
            count
          )
        : (count > 1 ? '×' + count + ' ' : '') + (cur ? Math.ceil(cur.left) + 's' : '排队');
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
        : a.k === 'miner' && ownUnit(a)
        ? unitState(a) + ' · ' + Math.floor(a.cargo || 0)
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
    place: plan?.batch
      ? '拖动对齐 · 确认位置后自动放置'
      : plan && p.out < p.use - D[plan.k].power
      ? '<span style="color:#ffa382">建造后将缺电，防御停机</span>'
      : plan && D[plan.k].damage
      ? rangeCaption(p, plan.k) + ' · 绿格可建，拖动对齐'
      : '绿格可建 · 拖动对齐，点预览确认',
    line: '拖出直线、弧线或圆圈，松开布阵并驻守',
    mining: '点矿脉指定采矿区域',
    followUnit: '点选要跟随的友军',
    box: '拖动框选部队',
    march: '点战场或小地图推进，沿途迎战',
    move: '点战场或小地图强制移动，途中不开火',
    scan: '点选区域进行侦察',
    nuke: '点选导弹落点',
    rally: '点战场或小地图设置集结点',
    patrol: '点战场或小地图划定巡逻区 · 可拖动预览',
    bomb: '点敌军或小地图指定落点 · 拖动预览爆炸范围',
    sell: '再点一次确认回收',
    attack: '点敌军集火 · 可拖动瞄准，松开下令',
  };
  $('modeHint').hidden = !!queuedPreview || (!mode && !held?.longPress);
  put('modeHint', held?.longPress ? '拖动框选，松开选中' : hints[mode] || '');
  const soldiers = u.filter((v) => v.s === 0 && isArmy(v));
  const fighters = soldiers.filter((v) => v.k === 'fighter');
  const bombers = soldiers.filter((v) => v.k === 'jet');
  const other = soldiers.filter((v) => !isFixedWing(v));
  const holding = other.length && other.every((v) => v.hold);
  let key = [
    mode,
    suggestPower(p),
    holding,
    u.some(canFocus),
    !!a?.rally,
    ...u.map((b) => b.id),
    a?.k,
    a?.repair,
    ready?.k,
    siteLabel,
    !!canCycle,
    group.length,
  ].join(',');
  if (key !== hudKey) {
    const orders = $('orders');
    let html = '';
    if (mode) {
      if (mode === 'place') {
        html += btn('place', plan?.batch ? '确认位置' : '确认建造', 'ok', 'confirm');
        if (canCycle) html += btn('nextSite', '下一项', 'target');
        html += btn('refund', '退款', 'sell');
      }
      if (mode === 'rally' && a?.rally) html += btn('clearRally', '清除集结点', 'flag');
      if (mode === 'sell') html += btn('sellYes', '确认回收', 'sell', 'danger');
      html += btn('cancel', plan?.batch ? '退出选址' : '取消', 'close');
    } else {
      if (u.some((m) => m.s === 0 && m.k === 'mcv')) html += btn('deploy', '展开基地', 'build', 'primary');
      if (u.some(canFocus)) html += btn('attack', '集火', 'aim', 'primary');
      if (enemyTarget(a)) html += btn('screenAttack', '本屏集火', 'aim', 'primary');
      if (u.some((v) => ownUnit(v) && v.k === 'miner'))
        html += btn('resumeMine', '自动采矿', 'funds', 'primary');
      if (siteLabel) html += btn('sites', siteLabel, 'flag', siteLabel === '预选位置' ? 'primary' : '');
      if (ready) html += btn('ready', '放置' + D[ready.k].name, 'ok', 'confirm');
      if (suggestPower(p)) html += btn('generator', '建发电站', 'power', 'primary');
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
      if (canDeployLine(u)) html += btn('line', '布阵', 'troop', 'primary');
      if (other.length)
        html +=
          btn('march', '推进', 'target', 'primary') +
          btn('move', '强移', 'forward') +
          btn('hold', '驻守', 'shield', holding ? 'on' : '');
      if (soldiers.length) html += btn('retreat', '撤回', 'base');
      if (fighters.length && !other.length) html += btn('move', '强移', 'forward');
      if (
        ownUnit(a) &&
        a.k !== 'mcv' &&
        (a.k !== 'miner' || soldiers.length) &&
        (!isFixedWing(a) || other.length)
      )
        html += btn('stop', '停止', 'stop');
      if (!soldiers.length) html += btn('screen', '本屏', 'troop');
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
  if (a === 'deck' && run && !paused) {
    $('deck').hidden = !$('deck').hidden;
    deckHud();
    return;
  }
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
  if (a === 'speed' && commandPause && !paused) return toggleTactical();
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
  battleOrder(a);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (b && !b.disabled) go(b.dataset.a);
});
function frame(now) {
  const delta = clamp((now - lastTime) / 1000, 0, 0.14);
  lastTime = now;
  if (run && !paused && !loading) {
    modelFrame(delta);
    moveCamera(delta);
    advanceBattle(delta);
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
  resetFieldInput();
  resize();
  if (run && paused) draw();
  if (run && modal === 'overview') updateCameraFrame();
  if (run && buildingId) hud();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetFieldInput();
    music.stop();
    if (run && !paused) pauseMenu();
  }
});
window.addEventListener('pagehide', () => {
  if (!loading) storeGame();
});
boot();
requestAnimationFrame(frame);
