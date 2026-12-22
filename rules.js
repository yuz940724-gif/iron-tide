'use strict';
// World distances are measured on the ground. The image plane compresses y by half.
const W = 7200,
  H = 8640,
  DOCK_REACH = 2010,
  SPEEDS = [1, 1.5, 2, 3, 0.5],
  STEP = 1 / 20;
// Keep the first two slots in their original corners for duels and old saves.
const NEUTRAL = 4,
  SX = [1000, 6200, 1000, 6200],
  SY = [6640, 2000, 2000, 6640];
const eastward = (s) => (SX[s] < W / 2 ? 1 : -1),
  southBank = (s) => SY[s] > H / 2;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y),
  between = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const clock = (n) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(Math.floor(n % 60)).padStart(2, '0');
const factions = ['中国', '美国', '德国', '英国'],
  diffNames = ['新兵', '标准', '精锐'],
  maps = ['松岭回廊', '赤岩盐原', '雪岬双港'];
const classicNames = ['松岭海峡', '赤岩峡湾', '雪线港口'];
const fieldStarts = [
  [
    [212, 1072],
    [1027, 174],
    [144, 576],
    [1024, 1031],
  ],
  [
    [204, 1079],
    [1021, 147],
    [157, 98],
    [1047, 1107],
  ],
  [
    [152, 956],
    [983, 191],
    [675, 1112],
    [971, 751],
  ],
];
const briefings = ['绕山争夺南北矿道', '西沟迂回，盐滩会战', '双港海战，雪岭夹击'];
const fieldTitle = (run) => (run.battlefield ? maps : classicNames)[run.opt.map];
const assetIndex = (map, saved) => map + (saved?.match && !saved.match.battlefield ? 0 : 3);
const inland = (id) => id === 0 || id === 1;

const tabs = ['建造', '防御', '步兵', '战车', '海空', '部队'];
// Game seconds, including travel time only after departure. Attack budgets
// count aircraft and naval support too. Army caps still cover home defenses.
const CAMPAIGN = [
  { first: 270, gap: 120, initial: 3, growth: 2, max: 7, build: 8, recruit: 14, arsenal: 720 },
  { first: 210, gap: 100, initial: 4, growth: 2, max: 12, build: 6, recruit: 10, arsenal: 600 },
  { first: 150, gap: 80, initial: 6, growth: 3, max: 18, build: 3, recruit: 7, arsenal: 480 },
];
const AI_CAP = [12, 24, 36],
  UNIT_CAP = 110;
const PATROL_RADIUS = 760,
  FIGHTER_AMMO = 4,
  FIGHTER_REFILL = 6,
  BOMBER_REFILL = 10,
  AIRFIELD_REPAIR = 40,
  AIRFIELD_CAP = 4;
const isFixedWing = (a) => a.k === 'fighter' || a.k === 'jet';
const payload = (a) => (a.k === 'jet' ? 1 : FIGHTER_AMMO);
const canBomb = (a) => a.k === 'jet' && a.homeId && a.ammo && (a.flight === 'ready' || a.flight === 'strike');
const D = {};
const isParked = (a) => !!D[a.k]?.air && (a.flight === 'ready' || a.flight === 'resupply');
const atAirfieldPad = (a) => !!a.homeId && !!a.pad && between(a, a.pad) < 1;
const isAirRepairing = (a) => isParked(a) && atAirfieldPad(a) && a.hp > 0 && a.hp < a.max;
const isFlying = (a) => !!D[a.k].air && !isParked(a);
function building(id, name, tab, size, hp, price, time, power, need, info, extra = {}) {
  D[id] = {
    id,
    name,
    tab,
    size,
    r: size * 0.56,
    hp,
    price,
    time,
    power,
    need,
    info,
    b: true,
    sight: 480,
    ...extra,
  };
}
building(
  'hq',
  '指挥中心',
  -1,
  190,
  4500,
  0,
  0,
  70,
  '',
  '核心建筑。失去所有指挥中心和基地车即战败。可在车厂生产新基地车。',
  { sight: 720 }
);
building(
  'power',
  '发电站',
  0,
  114,
  940,
  500,
  6,
  185,
  '',
  '提供 185 电力。先放置发电站才能建其他设施。缺电时生产变慢，防御和特种支援停机。'
);
building(
  'refinery',
  '矿石精炼厂',
  0,
  158,
  1450,
  1200,
  11,
  -45,
  'power',
  '每座附送一辆自动采矿车。矿车将货物送回最近的精炼厂。'
);
building('barracks', '野战兵营', 0, 126, 1050, 550, 7, -20, 'power', '训练步兵、火箭兵与可夺取油井的工程师。');
building(
  'factory',
  '战车工厂',
  0,
  172,
  1850,
  1450,
  14,
  -55,
  'refinery',
  '生产侦察车、主战坦克、机动防空车和装甲维修车。'
);
building('radar', '远程雷达', 0, 108, 970, 900, 11, -35, 'factory', '大幅扩大视野，解锁定点侦察和后续科技。', {
  sight: 1040,
});
building(
  'dock',
  '海军船坞',
  0,
  162,
  2000,
  1200,
  12,
  -40,
  'factory',
  '在己方近岸水面建造，可生产巡逻艇、护卫舰和维修船。在海湾部署舰队。',
  { water: true }
);
building(
  'airfield',
  '前线机场',
  0,
  174,
  1530,
  1500,
  15,
  -60,
  'radar',
  `共 4 个机位，排队和出击也占位。通电时每架停机飞机每秒修复 ${AIRFIELD_REPAIR} 点耐久，补弹同步进行。美国研究院解锁轰炸机。`
);
building(
  'lab',
  '技术研究院',
  0,
  142,
  1320,
  1750,
  18,
  -65,
  'radar',
  '选中研究院可强化武器与装甲，或研发国家专属科技。'
);
building('turret', '岸防炮台', 1, 80, 1120, 620, 7, -25, 'barracks', '优先拦截地面与水面部队，缺电停止射击。', {
  damage: 61,
  rate: 1.15,
  range: 395,
  sight: 500,
  splash: 32,
});
building(
  'flak',
  '防空阵列',
  1,
  80,
  840,
  760,
  8,
  -25,
  'factory',
  '近防速射炮，持续拦截直升机和突入的轰炸机。缺电停机。',
  {
    damage: 54,
    rate: 0.5,
    range: 660,
    sight: 500,
    aa: 2,
  }
);
building(
  'sam',
  '防空导弹阵地',
  1,
  108,
  970,
  1450,
  16,
  -65,
  'radar',
  '远程制导，单发威力高，装填较慢。与防空阵列交叉覆盖，缺电停机。',
  {
    damage: 184,
    rate: 2.4,
    range: 900,
    sight: 560,
    aa: 2,
  }
);
building(
  'missile',
  '战略发射井',
  1,
  118,
  1550,
  2500,
  24,
  -105,
  'lab',
  '充能 100 秒后可发射一枚远程导弹，造成大范围爆炸。限建一座。'
);
building(
  'oil',
  '中立油井',
  -1,
  90,
  1850,
  0,
  0,
  0,
  '',
  '派工程师前往占领，每秒额外收入 12。敌方油井也可再次夺取。',
  { sight: 320 }
);
function unit(id, name, tab, size, hp, price, time, from, need, speed, damage, rate, range, info, extra = {}) {
  D[id] = {
    id,
    name,
    tab,
    size,
    r: size * 0.4,
    hp,
    price,
    time,
    from,
    need,
    speed,
    damage,
    rate,
    range,
    info,
    sight: Math.max(430, range + 80),
    ...extra,
  };
}
unit(
  'rifle',
  '突击步兵',
  2,
  25,
  115,
  110,
  3,
  'barracks',
  '',
  106,
  13,
  0.53,
  190,
  '廉价且训练快，擅长对付轻步兵，能集群压制目标。',
  { inf: true }
);
unit(
  'rocket',
  '火箭兵',
  2,
  26,
  125,
  240,
  5,
  'barracks',
  '',
  88,
  48,
  1.6,
  265,
  '反装甲步兵，肩射火箭能补上前线近距离防空。',
  {
    inf: true,
    aa: 1,
    airRange: 365,
    airDamage: 55,
    splash: 26,
  }
);
unit(
  'engineer',
  '工程师',
  2,
  26,
  138,
  260,
  5,
  'barracks',
  '',
  115,
  0,
  0,
  0,
  '进入中立或敌方油井即占领，每座消耗一名工程师。可重复维修己方建筑，靠近时会自动维修。',
  { inf: true }
);
unit(
  'medic',
  '战地军医',
  2,
  27,
  105,
  300,
  6,
  'barracks',
  '',
  120,
  0,
  0,
  0,
  '自动救治己方步兵，每秒恢复 12 点生命。选中军医点步兵可跟随，优先照顾该队员。不能自疗，同一伤员的治疗不叠加。',
  { inf: true, healRange: 180, aidRange: 330, healAmount: 12 }
);
unit(
  'scout',
  '疾风侦察车',
  3,
  45,
  295,
  390,
  5,
  'factory',
  '',
  198,
  18,
  0.47,
  220,
  '快速侦察和反步兵，视野远，适合迂回突击矿区。',
  { sight: 720 }
);
unit(
  'tank',
  '主战坦克',
  3,
  58,
  590,
  720,
  8,
  'factory',
  '',
  130,
  82,
  1.69,
  295,
  '正面突击的主力，适合对付车辆和防御设施。',
  { splash: 30 }
);
unit(
  'flakcar',
  '机动防空车',
  3,
  53,
  372,
  560,
  7,
  'factory',
  '',
  152,
  17,
  0.48,
  210,
  '跟随装甲部队机动防空，优先拦截飞机，近距离可扫射地面。',
  { aa: 1, airRange: 530, airDamage: 42 }
);
unit(
  'repairvan',
  '装甲维修车',
  3,
  57,
  420,
  650,
  9,
  'factory',
  '',
  156,
  0,
  0,
  0,
  '跟随装甲部队，每秒为一辆己方地面车辆恢复最多 24 点耐久。点车辆可指定跟随，不能自修，同一目标的维修效果不叠加。',
  { healRange: 210, aidRange: 400, healAmount: 24 }
);
unit(
  'miner',
  '重载采矿车',
  3,
  66,
  770,
  640,
  8,
  'factory',
  '',
  114,
  0,
  0,
  0,
  '自动寻找矿脉。选中后点亮金矿石或蓝晶矿可指定目标。'
);
unit(
  'siege',
  '远程自行炮',
  3,
  64,
  335,
  950,
  12,
  'factory',
  'radar',
  84,
  131,
  3.45,
  555,
  '能在防御塔射程外轰击，炮弹有范围伤害，建议编队保护。',
  { splash: 93 }
);
unit(
  'heavy',
  '山岳重坦',
  3,
  70,
  950,
  1420,
  15,
  'factory',
  'lab',
  96,
  112,
  1.89,
  340,
  '厚重前装甲与大口径主炮，适合突破敌军防线。',
  { splash: 46 }
);
unit(
  'mcv',
  '基地车',
  3,
  92,
  2000,
  2350,
  22,
  'factory',
  'radar',
  79,
  0,
  0,
  0,
  '在陆地上展开，建立第二处基地，扩展建造范围。'
);
unit(
  'boat',
  '近岸巡逻艇',
  4,
  84,
  470,
  580,
  7,
  'dock',
  '',
  196,
  29,
  0.66,
  330,
  '航行于水面，能打击沿岸单位和空中目标。',
  { water: true, aa: 1, airRange: 445, airDamage: 36, sight: 650 }
);
unit(
  'tender',
  '舰队维修船',
  4,
  80,
  620,
  800,
  10,
  'dock',
  '',
  200,
  0,
  0,
  0,
  '在舰队后方自动维修己方舰艇，每秒最多恢复 32 点耐久。点军舰可指定跟随。不能自修，同一目标的维修效果不叠加。',
  { water: true, sight: 560, healRange: 260, aidRange: 480, healAmount: 32 }
);
unit(
  'ship',
  '长弓巡洋舰',
  4,
  125,
  1040,
  1620,
  16,
  'dock',
  'lab',
  114,
  100,
  3.1,
  695,
  '远程舰炮压制沿岸工事，无法对空，需护卫舰掩护。',
  { water: true, splash: 65, sight: 760 }
);
unit(
  'heli',
  '武装直升机',
  4,
  72,
  405,
  1080,
  11,
  'airfield',
  '',
  193,
  52,
  0.85,
  345,
  '越过地形猎杀战车与落单舰艇。点「返航」回机场维修，移动或攻击可再次起飞。',
  { air: true, sight: 670, splash: 38 }
);
unit(
  'fighter',
  '游隼战斗机',
  4,
  66,
  345,
  1240,
  13,
  'airfield',
  '',
  378,
  132,
  0.94,
  455,
  '点「巡逻」指定空域，自动拦截敌机。携带 4 枚导弹，交战后返航，补给 6 秒并修满后自动复飞。',
  { air: true, aa: 2, sight: 810 }
);
unit(
  'jet',
  '雨燕轰炸机',
  4,
  77,
  480,
  1580,
  16,
  'airfield',
  'lab',
  268,
  460,
  0,
  120,
  '点敌方地面目标或指定落点，投弹后自动返航。通电补给 10 秒并同步维修，补弹后即可出击。',
  { air: true, sight: 740, splash: 130 }
);
unit(
  'volley',
  '连弩火箭车',
  3,
  66,
  385,
  1120,
  12,
  'factory',
  'radar',
  124,
  59,
  3.65,
  500,
  '一次发射三枚火箭弹，擅长压制密集部队和工事。',
  { splash: 76 }
);
unit(
  'frigate',
  '护卫舰',
  4,
  103,
  850,
  1060,
  12,
  'dock',
  'radar',
  135,
  78,
  2.4,
  530,
  '中型军舰。舰炮封锁港口，舰载防空导弹掩护沿岸和船队。',
  { water: true, aa: 1, airRange: 575, airDamage: 86, splash: 45, sight: 680 }
);
// Nominal ranges are measured to the target's hull in ground coordinates.
// Pure AA uses its primary weapon. A dual-purpose unit has a separate AA profile.
function weaponRange(p, k, air = false) {
  const d = D[k];
  if (!d.damage || (air ? !d.aa : d.aa === 2)) return 0;
  const reach = air && d.airRange ? d.airRange : d.range;
  return p?.c === 3 && p.up?.[2] && (d.water || d.b) ? Math.round(reach * 1.24) : reach;
}
const unitNames = {
  rifle: '步兵',
  rocket: '火箭兵',
  engineer: '工程师',
  medic: '军医',
  scout: '侦察车',
  tank: '坦克',
  flakcar: '防空车',
  repairvan: '维修车',
  miner: '矿车',
  siege: '自行炮',
  heavy: '重坦',
  mcv: '基地车',
  boat: '巡逻艇',
  tender: '维修船',
  ship: '巡洋舰',
  heli: '直升机',
  fighter: '战斗机',
  jet: '轰炸机',
  volley: '火箭车',
  frigate: '护卫舰',
};
function shortUnitName(k) {
  return unitNames[k] || D[k].name;
}
const nations = [
  {
    special: 'volley',
    doctrine: '远程火力',
    perks: '兵营可直升雷达，雷达解锁战略发射井',
    early: 'radar',
    requires: 'barracks',
    research: '集束战斗部',
    effect: '火箭车、火箭兵和自行炮的爆炸半径增加 50%',
  },
  {
    special: 'jet',
    doctrine: '空中突击',
    perks: '精炼厂后可建机场，战机造价降低 20%',
    early: 'airfield',
    requires: 'refinery',
    research: '空中补给',
    effect: '飞行中的飞机脱离战斗 4 秒后，每秒恢复 15 耐久',
  },
  {
    special: 'heavy',
    doctrine: '装甲突破',
    perks: '电站后可建车厂，地面车辆耐久提高 15%',
    early: 'factory',
    requires: 'power',
    research: '反应装甲',
    effect: '所有地面战车受到的伤害再降低 18%',
  },
  {
    special: 'ship',
    doctrine: '近海封锁',
    perks: '精炼厂后可建船坞，舰船造价降低 20%',
    early: 'dock',
    requires: 'refinery',
    research: '火控校准',
    effect: '所有舰船与防御塔射程提高 24%',
  },
];
D.jet.need = 'lab';
D.heavy.need = 'radar';
D.ship.need = 'radar';
nations.forEach((n, c) => (D[n.special].exclusive = c));
// National paths are real prerequisites, shared by the player, AI and in-game diagrams.
const branches = [
  { missile: 'radar' },
  { lab: 'airfield' },
  { siege: 'barracks' },
  { radar: 'dock', frigate: '' },
];
// On inland maps the British radar branch comes from the refinery.
function needs(c, k, naval = true) {
  const d = D[k],
    n = nations[c],
    dep =
      !naval && c === 3 && k === 'radar' ? 'refinery' : n.early === k ? n.requires : branches[c][k] ?? d.need;
  return [d.from, dep].filter(Boolean);
}
function routeTo(c, k, naval = true) {
  const order = new Set();
  const visit = (id) => {
    for (let n of needs(c, id, naval)) visit(n);
    order.add(id);
  };
  visit(k);
  return [...order];
}
const entries = Object.values(D);
const costs = (c, k) => Math.round(D[k].price * ((c === 1 && D[k].air) || (c === 3 && D[k].water) ? 0.8 : 1));
// Support troops share selection, order and population rules with the army.
// Weapon eligibility still depends on damage, never on membership alone.
const isFieldSupport = (a) => !!D[a.k].healRange;
const isVehicle = (a) => D[a.k].tab === 3 && !D[a.k].b;
const isVessel = (a) => !!D[a.k].water && !D[a.k].b;
const canAssist = (a, b) =>
  a !== b &&
  a.s === b.s &&
  b.hp > 0 &&
  ((a.k === 'medic' && !!D[b.k].inf) ||
    (a.k === 'repairvan' && isVehicle(b)) ||
    (a.k === 'tender' && isVessel(b)));
const isArmy = (a) => !D[a.k].b && (D[a.k].damage > 0 || isFieldSupport(a));
const canDrawRank = (a) => a.hp > 0 && isArmy(a) && plane(a.k) !== 2;
function rankDomain(army) {
  const ships = army.filter(a => plane(a.k) === 1).length;
  return ships * 2 > army.length ? 1 : 0;
}
function canDeployLine(units) {
  const army = units.filter(a => a.s === 0 && canDrawRank(a));
  const domain = rankDomain(army);
  return army.filter(a => plane(a.k) === domain).length >= 2;
}
const FORMATION_ROLES = {
  armor: ['装甲前排', '#ffc468'],
  flank: ['两翼', '#9bf3ae'],
  cover: ['中排掩护', '#78dcff'],
  medical: ['战地救护', '#74ffaf'],
  recovery: ['随队维修', '#e2b4ff'],
  guns: ['后排火力', '#d3acff'],
  support: ['后勤', '#cad4dc'],
};
function formationRole(a) {
  if (a.k === 'medic') return 'medical';
  if (a.k === 'repairvan' || a.k === 'tender') return 'recovery';
  if (!isArmy(a)) return 'support';
  if (a.k === 'tank' || a.k === 'heavy') return 'armor';
  if (a.k === 'flakcar' || a.k === 'rocket') return 'cover';
  if (D[a.k].range >= 390) return 'guns';
  return 'flank';
}
const maxHp = (c, k) => Math.round(D[k].hp * (c === 2 && D[k].tab === 3 ? 1.15 : 1));
const statPower = (p) => p.out >= p.use;
const BUILD_LIMIT = 6;
// A footprint is a diamond in ground coordinates. In the original models
// size denotes the full east-west width, not the distance to the edge.
const foundationRadius = (k) => D[k].size / 2;
const buildAnchor = (k) => k === 'hq' || (D[k].b && D[k].tab === 0 && !D[k].water);
const buildGap = (k) => (D[k].tab === 1 ? 7 : 5) * CELL;
const gridDistance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const buildNames = {
  power: '发电站',
  refinery: '精炼厂',
  barracks: '兵营',
  factory: '车厂',
  radar: '雷达',
  dock: '船坞',
  airfield: '机场',
  lab: '研究院',
  turret: '炮台',
  flak: '防空阵列',
  sam: '防空导弹',
  missile: '发射井',
};
const buildName = (k) => buildNames[k] || D[k].name;
function roll(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
function inDiamond(x, y, b, size = D[b.k].size) {
  return Math.abs(x - b.x) + Math.abs(y - b.y) < size * 0.93;
}
// Manifest columns are in texture pixels. Keep terrain, routes and bridge
// collision aligned while retaining the original phone-sized texture atlas.
const terrainCache = new WeakMap();
function expandTerrain(map) {
  if (map.atlas) return map;
  if (map.top.length === W) return map;
  if (terrainCache.has(map)) return terrainCache.get(map);
  const scale = W / map.top.length;
  const shoreline = (line) =>
    Float32Array.from({ length: W }, (_, i) => {
      const x = i / scale,
        j = Math.floor(x);
      return scale * (line[j] + ((line[j + 1] ?? line[j]) - line[j]) * (x - j));
    });
  const expanded = {
    ...map,
    top: shoreline(map.top),
    bottom: shoreline(map.bottom),
    bridges: map.bridges.map((b) => ({ x: b.x * scale, w: b.w * scale })),
  };
  terrainCache.set(map, expanded);
  return expanded;
}
function landInfo(map, x, y) {
  if (map.atlas)
    return {
      wet: map.relief[clamp(Math.floor(y / CELL), 0, NY - 1)][clamp(Math.floor(x / CELL), 0, NX - 1)] === '=',
      bridge: false,
    };
  const X = clamp(Math.round(x), 0, W - 1),
    Y = y * 0.5;
  return {
    wet: Y > map.top[X] && Y < map.bottom[X],
    bridge: map.bridges.some((b) => Math.abs(b.x - x) < b.w * 0.5 - 4),
  };
}
