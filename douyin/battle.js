// Runtime identity is preserved across feed/detail. No prerecorded formation playback.
import { Match, STEP, D, dist } from './engine.js';
import { firstField } from './field.js';
export const front = { x: 1957, y: 6776 };
export const formations = [
  ['重装坚守', '坦克列阵，掩护后排'],
  ['两翼包抄', '展开两侧，交叉射击'],
  ['火力压制', '集中火力，优先摧毁重车'],
];
const roster = [
  ['tank', -98, 145],
  ['heavy', 50, 150],
  ['rifle', -176, 110],
  ['rifle', 177, 119],
  ['flakcar', -148, 271],
  ['repairvan', 145, 272],
  ['volley', -2, 338],
];
const waves = [
  [
    ['rifle', -145, -324],
    ['tank', -55, -228],
    ['tank', 115, -310],
    ['rocket', 50, -405],
  ],
  [
    ['tank', -116, -480],
    ['tank', 18, -550],
    ['rocket', 150, -428],
    ['rifle', -50, -610],
  ],
  [
    ['tank', -186, -580],
    ['heavy', 43, -492],
    ['rocket', 146, -545],
    ['rifle', 210, -680],
  ],
];
export class Defense {
  constructor() {
    const m = (this.match = new Match(
      { country: 0, enemy: 1, enemies: [1], map: 0, diff: 0, size: 2, drill: true },
      firstField,
    ));
    m.deploy(m.own(0, 'mcv')[0]);
    for (const k of ['power', 'refinery']) {
      const p = m.suggest(0, k);
      if (!p) continue;
      const b = m.add(k, 0, p.x, p.y);
      m.refresh();
      if (k === 'refinery') m.spawn(0, 'miner', b);
    }
    this.team = roster.map(([k, x, y]) => this.place(k, 0, x, y));
    this.team[0].hp -= 85;
    this.frozen = false;
    this.wave = 0;
    this.choice = -1;
    this.clock = 0;
    this.change = 0;
    this.toSpawn = null;
    this.raiders = [];
    this.state = 'waiting';
    this.revision = 0;
    this.spawn();
  }
  place(k, side, x, y) {
    const a = this.match.add(k, side, front.x + x, front.y + y);
    a.dir = side ? Math.PI / 2 : -Math.PI / 2;
    return a;
  }
  spawn() {
    const m = this.match;
    this.raiders = waves[this.wave++].map(([k, x, y]) => this.place(k, 1, x, y));
    this.toSpawn = null;
    m.refresh();
    m.command(this.raiders, { x: front.x, y: front.y + 200 }, 'march');
  }
  get friends() {
    return this.team.filter((a) => a.hp > 0);
  }
  get enemies() {
    return this.raiders.filter((a) => a.hp > 0);
  }
  get done() {
    return this.state === 'won' || this.state === 'lost';
  }
  react(i) {
    const m = this.match;
    if (this.done || m.result >= 0) return;
    this.frozen = false;
    this.revision++;
    this.choice = i;
    this.change = m.time;
    this.state = 'live';
    const army = this.friends;
    const path = (
      i === 0
        ? [
            [-169, 33],
            [169, 33],
          ]
        : i === 1
          ? [
              [-215, -75],
              [-103, 107],
              [103, 107],
              [215, -75],
            ]
          : [
              [-134, -25],
              [134, -25],
            ]
    ).map(([x, y]) => ({ x: x + front.x, y: y + front.y }));
    const ranks = m.lineFormation(army, path);
    if (ranks.size >= 2) m.deployLine(ranks);
    if (i === 2) {
      const target = this.enemies.sort((a, b) => D[b.k].damage - D[a.k].damage)[0];
      if (target)
        m.command(
          army.filter((a) => D[a.k].damage),
          target,
          'attack',
          target,
        );
    }
  }
  monitor() {
    const t = this.match.time;
    if (this.state !== 'live') return;
    if (!this.friends.length) {
      this.state = 'lost';
      return;
    }
    if (!this.enemies.length) {
      if (this.wave === waves.length) {
        this.state = 'won';
        return;
      }
      if (this.toSpawn == null) this.toSpawn = t + 2.4;
      if (t >= this.toSpawn) this.spawn();
    }
  }
  tick(dt) {
    if (this.frozen || this.state !== 'live' || this.match.result >= 0) return;
    this.clock += Math.min(0.1, dt);
    while (this.clock >= STEP && !this.done) {
      this.match.tick();
      this.monitor();
      this.clock -= STEP;
    }
  }
}
