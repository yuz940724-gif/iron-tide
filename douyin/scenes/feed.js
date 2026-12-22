import { front, formations } from '../battle.js';
import { atlas } from '../sprites.js';
import { D, clamp, clock } from '../engine.js';
const yellow = '#ffd065',
  mint = '#84e3d7',
  white = '#f7f6ec',
  ink = '#071921';
function bitmap(name) {
  return new Promise((ok, no) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = () => no(Error('资源未就绪 ' + name));
    image.src = 'assets/' + name;
  });
}
function stroke(c, list, color, width = 1, fill) {
  c.beginPath();
  list.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.lineWidth = width;
  if (fill) {
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  if (color) {
    c.strokeStyle = color;
    c.stroke();
  }
}
function plate(c, x, y, w, h, color, rim, cut = 8) {
  stroke(
    c,
    [
      [x + cut, y],
      [x + w, y],
      [x + w, y + h - cut],
      [x + w - cut, y + h],
      [x, y + h],
      [x, y + cut],
      [x + cut, y],
    ],
    rim,
    1,
    color,
  );
}
function label(c, value, x, y, size, color = white, align = 'left', width = 900, weight = 700) {
  c.fillStyle = color;
  c.font = weight + ' ' + size + 'px sans-serif';
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(value, x, y, width);
}
function icon(c, i, x, y, col) {
  c.save();
  c.translate(x, y);
  if (i === 0) {
    stroke(
      c,
      [
        [-11, -9],
        [0, -12],
        [11, -9],
        [10, 2],
        [6, 8],
        [0, 12],
        [-6, 8],
        [-10, 2],
        [-11, -9],
      ],
      col,
      2,
    );
    stroke(
      c,
      [
        [-6, 0],
        [0, -5],
        [6, 0],
      ],
      col,
      2.6,
    );
    stroke(
      c,
      [
        [-5, 5],
        [0, 1],
        [5, 5],
      ],
      col,
      2,
    );
  } else if (i === 1) {
    for (const d of [-1, 1]) {
      stroke(
        c,
        [
          [d * 4, 10],
          [d * 11, 4],
          [d * 11, -4],
          [d * 3, -10],
        ],
        col,
        2.4,
      );
      stroke(
        c,
        [
          [d * 3, -3],
          [d * 3, -10],
          [d * 10, -11],
        ],
        col,
        2.4,
      );
    }
  } else {
    c.beginPath();
    c.arc(0, 0, 9, 0, Math.PI * 2);
    c.strokeStyle = col;
    c.lineWidth = 2;
    c.stroke();
    for (let j = 0; j < 4; j++) {
      c.rotate(Math.PI / 2);
      stroke(
        c,
        [
          [0, -13],
          [0, -6],
        ],
        col,
        2,
      );
    }
    c.fillStyle = col;
    c.fillRect(-2, -2, 4, 4);
  }
  c.restore();
}
export function createScene() {
  let app,
    images,
    buttons = [],
    press = null,
    phase = 0,
    events = [],
    marks = [],
    field,
    matched;
  let centerX = 0,
    centerY = 0,
    scaleFactor = 1;
  function followFight(s, dt) {
    // Keep both sides of the engagement visible with a slow, bounded
    // pan. The three tap targets stay still even when a wave spawns.
    if (s.frozen || s.done || s.state === 'waiting') return;
    const actors = s.friends.concat(s.enemies);
    if (!actors.length) return;
    const xs = actors.map((a) => a.x - front.x),
      ys = actors.map((a) => (a.y - front.y) * 0.5);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys);
    const k = 1 - Math.exp(-dt * 2.65);
    centerX += (clamp((left + right) * 0.5, -95, 95) - centerX) * k;
    centerY += (clamp((top + bottom) * 0.5, -195, 145) - centerY) * k;
    const zoom = clamp(Math.min(476 / (right - left + 64), 480 / (bottom - top + 74)), 0.65, 1.18);
    scaleFactor += (zoom - scaleFactor) * k;
  }
  function notify(type, a) {
    if (type !== 'impact' && type !== 'fire' && type !== 'heal') return;
    if (Math.abs(a.x - front.x) > 440 || Math.abs(a.y - front.y) > 920) return;
    if (type === 'heal' && a.s !== 0) return;
    events.push({ type, x: a.x, y: a.y, time: phase, id: a.id || 0, dir: a.dir, amount: a.amount });
    if (type !== 'heal')
      app.audio.play(
        type === 'impact' ? 'boom' : D[a.k]?.inf ? 'light' : 'heavy',
        type === 'impact' ? 0.32 : 0.52,
      );
  }
  function bind() {
    matched = app.defense;
    centerX = centerY = 0;
    scaleFactor = 1;
    matched.match.notify = notify;
    marks = [];
    events = [];
  }
  function position(p) {
    return [field.cx + (p.x - front.x) * field.k, field.cy + (p.y - front.y) * field.k * 0.5];
  }
  function world(c, s) {
    const { cx, cy, k } = field;
    const { width: w, height: h } = app;
    c.fillStyle = '#254234';
    c.fillRect(0, 0, w, h);
    const [bg, sprites] = images;
    const scale = Math.max(
      k / 1.25,
      (2 * Math.max(cx, w - cx)) / bg.width,
      cy / (bg.height / 2),
      (h - cy) / (bg.height / 2),
    );
    c.drawImage(
      bg,
      cx - (bg.width * scale) / 2,
      cy - (bg.height * scale) / 2,
      bg.width * scale,
      bg.height * scale,
    );
    c.fillStyle = '#08272531';
    c.fillRect(0, 0, w, h);
    const shadow = c.createLinearGradient(0, 0, 0, h);
    shadow.addColorStop(0, '#03131cf9');
    shadow.addColorStop(clamp(field.top / h, 0, 0.47), '#05202dc9');
    shadow.addColorStop(0.48, '#13242004');
    shadow.addColorStop(0.59, '#0925260b');
    shadow.addColorStop(0.81, '#071a21e0');
    shadow.addColorStop(1, '#061620');
    c.fillStyle = shadow;
    c.fillRect(0, 0, w, h);
    for (let i = -4; i <= 4; i++) {
      stroke(
        c,
        [
          [cx + i * 77 * k, field.top],
          [cx + i * 77 * k, field.bottom],
        ],
        '#cef7de12',
      );
      stroke(
        c,
        [
          [0, cy + i * 78 * k],
          [w, cy + i * 78 * k],
        ],
        '#cef7de14',
      );
    }
    // Motor pool tracks and planned posts in map coordinates.
    for (const m of marks) {
      const [x, y] = position(m);
      c.save();
      c.globalAlpha = 0.32 * (1 - (phase - m.at) / 3);
      c.translate(x, y);
      c.scale(1, 0.56);
      c.rotate(m.dir);
      c.fillStyle = '#312918';
      for (let d of [-1, 1]) c.fillRect(-3 * k, d * 10 * k, 6 * k, 4 * k);
      c.restore();
    }
    const units = s.enemies.concat(s.friends).sort((a, b) => a.y - b.y);
    for (const a of units) {
      if (!a.order?.slot?.post || a.s) continue;
      const [x, y] = position(a),
        [tx, ty] = position(a.order);
      c.setLineDash([5, 5]);
      stroke(
        c,
        [
          [x, y],
          [tx, ty],
        ],
        '#a3fff5b0',
        1.5,
      );
      c.setLineDash([]);
      c.beginPath();
      c.ellipse(tx, ty, 17 * k, 10 * k, 0, 0, 2 * Math.PI);
      c.strokeStyle = mint;
      c.stroke();
    }
    if (s.state === 'waiting') {
      const split = cy - 25 * k;
      c.setLineDash([9, 8]);
      stroke(
        c,
        [
          [cx - 212 * k, split],
          [cx + 212 * k, split],
        ],
        '#ffda8faa',
        1.5,
      );
      c.setLineDash([]);
      for (let i = -1; i <= 1; i++) {
        const x = cx + 125 * k * i,
          y = split - 19 + 4 * Math.sin(phase * 3 + i * 0.2);
        stroke(
          c,
          [
            [x - 7, y],
            [x, y + 4],
            [x + 7, y],
          ],
          '#ffd898cc',
          2,
        );
      }
    }
    for (const a of units) {
      const m = atlas[a.k + a.s];
      if (!m) continue;
      const [x, y] = position(a),
        r = D[a.k].inf ? 13 : 30,
        col = a.s ? '#ff7764' : '#64e7fc';
      const sz = k * (D[a.k].inf ? 1.95 : 1.36);
      if (a.s === 0 && a.hold) {
        c.strokeStyle = '#b0ffedbb';
        c.lineWidth = 1.2;
        c.beginPath();
        c.ellipse(x, y, r * k, 0.56 * r * k, 0, 0, Math.PI * 2);
        c.stroke();
      }
      const n = (Math.round((a.dir * m.n) / (2 * Math.PI)) + m.n) % m.n;
      c.drawImage(sprites, m.w * n, m.y, m.w, m.h, x - m.ax * sz, y - m.ay * sz, m.w * sz, m.h * sz);
      const bw = clamp(1.3 * r * k, 15, 42),
        by = y - (D[a.k].inf ? 39 : 41) * k;
      c.fillStyle = '#03171ee0';
      c.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 5);
      c.fillStyle = col;
      c.fillRect(x - bw / 2, by, (bw * a.hp) / a.max, 3);
      if (a.s)
        stroke(
          c,
          [
            [x - 4, by - 7],
            [x, by - 4],
            [x + 4, by - 7],
          ],
          col,
          2,
        );
    }
    for (const b of s.match.bullets) {
      if (b.t < 0) continue;
      const t = clamp(b.t / b.duration, 0, 1),
        p = (u) =>
          position({
            x: b.sx + (b.x - b.sx) * u,
            y: b.sy + (b.y - b.sy) * u - 35 - 70 * Math.sin(u * Math.PI),
          });
      stroke(c, [p(Math.max(0, t - 0.32)), p(t)], b.s ? '#ff7444' : '#ffdf91', 2);
      stroke(c, [p(Math.max(0, t - 0.13)), p(t)], '#ffffd6', 2.6);
    }
    for (const f of events) {
      let [x, y] = position(f);
      const dt = phase - f.time;
      if (f.type === 'heal') {
        label(c, '+' + Math.round(f.amount || 24), x + 22, y - 18 - 42 * dt, 13, '#a5ffb4', 'center');
        continue;
      }
      const impact = f.type === 'impact',
        life = impact ? 0.56 : 0.17;
      if (dt > life) continue;
      if (!impact) {
        x += Math.cos(f.dir) * 23 * k;
        y += Math.sin(f.dir) * 13 * k;
      }
      const r = k * (impact ? 48 : 23) * (0.45 + dt / life);
      const flash = c.createRadialGradient(x, y - 6, 0, x, y - 6, r);
      flash.addColorStop(0, '#fffacf');
      flash.addColorStop(0.28, '#ffc951');
      flash.addColorStop(0.56, '#fe7420a6');
      flash.addColorStop(1, '#f04c0e00');
      c.globalAlpha = 1 - dt / life;
      c.fillStyle = flash;
      c.fillRect(x - r, y - 6 - r, 2 * r, 2 * r);
      c.globalAlpha = 1;
    }
  }
  function render(c) {
    const s = app.defense,
      b = app.box,
      { x, y, w, h } = b;
    const compact = h < 530,
      pad = Math.max(5, w * 0.021),
      cx = x + w / 2;
    const head = Math.min(h * 0.21, 144),
      foot = Math.min(120, Math.max(96, h * 0.18));
    const top = y + head,
      bottom = y + h - foot;
    const k = Math.min(w / 505, (bottom - top) / 532, 1.02) * scaleFactor;
    field = { cx: cx - centerX * k, cy: (top + bottom) / 2 + (18 - centerY) * k, k, top, bottom };
    c.save();
    world(c, s);
    const notch = compact ? 5 : 8;
    for (let i = 0; i < 3; i++) {
      const xx = x + pad + 6 * i,
        yy = y + 15;
      stroke(
        c,
        [
          [xx, yy + 6],
          [xx + 4, yy - 6],
          [xx + 8, yy - 6],
          [xx + 4, yy + 6],
        ],
        null,
        1,
        yellow,
      );
    }
    label(c, '钢 铁 潮 汐', x + pad + 28, y + 15, 13, yellow);
    label(
      c,
      (w < 247 ? '0' : '松岭回廊    /    0') + s.wave + ' – 03',
      x + w - pad,
      y + 15,
      12,
      '#bdd8d7',
      'right',
      w * 0.53,
    );
    const title = s.done
      ? s.state === 'won'
        ? '守住了！'
        : '防线失守'
      : s.state === 'waiting'
        ? '守住松岭防线'
        : '第 ' + s.wave + ' 波攻势';
    const font = Math.floor(Math.min(42, w * 0.108, head * 0.34));
    const yy = y + head * 0.5;
    c.save();
    c.translate(x + pad, yy);
    c.transform(1, 0, -0.1, 1, 0, 0);
    label(c, title, 1, 2, font, '#00141baa', 'left', w - 12, 900);
    label(c, title, 0, 0, font, white, 'left', w - 12, 900);
    c.restore();
    const sy = y + head * 0.83;
    label(c, '我方  ' + s.friends.length, x + pad, sy, 14, '#9aeaff');
    label(c, '敌军  ' + s.enemies.length, x + w - pad, sy, 14, '#ffaf94', 'right');
    const barW = Math.min(124, w * 0.35);
    c.fillStyle = '#e56847';
    c.fillRect(cx - barW / 2, sy - 2, barW, 4);
    c.fillStyle = '#65e7ff';
    c.fillRect(
      cx - barW / 2,
      sy - 2,
      (barW * s.friends.length) / Math.max(1, s.enemies.length + s.friends.length),
      4,
    );
    const bh = clamp(foot * 0.54, 53, 64),
      by = y + h - bh - 3;
    const prompt = s.done
      ? '坚持 ' + clock(s.match.time) + '  ·  击破 ' + s.match.p[0].kills + ' 个目标'
      : s.frozen && s.state === 'live'
        ? '战术暂停 · 点选阵型继续'
        : s.toSpawn != null
          ? '下一波即将抵达 · 调整阵型'
          : s.choice < 0
            ? '敌军压境，你怎么守？'
            : formations[s.choice][1];
    label(c, prompt, cx, (bottom + by) / 2, compact ? 15 : 18, white, 'center', w);
    buttons = [];
    const len = s.done ? 1 : 3,
      bw = (w - pad * (len + 1)) / len;
    for (let i = 0; i < len; i++) {
      const bx = x + pad + i * (bw + pad),
        hot = s.done || s.choice === i || press?.i === i;
      buttons.push({ x: bx, y: by, w: bw, h: bh, i });
      const f = hot ? '#152120' : white;
      plate(
        c,
        bx + 2,
        by + 2,
        bw - 4,
        bh - 4,
        hot ? yellow : '#0b2730f5',
        hot ? '#ffe59f' : '#709693',
        notch,
      );
      if (!s.done) icon(c, i, bx + bw / 2, by + bh * 0.33, hot ? ink : mint);
      label(
        c,
        s.done ? '重新布防' : formations[i][0],
        bx + bw / 2,
        by + bh * (s.done ? 0.51 : 0.736),
        Math.min(14, Math.floor(bw / 5.1)),
        f,
        'center',
        bw - 6,
      );
    }
    c.restore();
  }
  const hit = (p) => buttons.find((b) => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.w && p.y <= b.y + b.h);
  return {
    async prepareScene() {
      if (!images) images = await Promise.all([bitmap('pass.jpg'), bitmap('column.png')]);
    },
    mount(a) {
      app = a;
      bind();
    },
    unmount() {
      press = null;
      matched.match.notify = () => {};
      app.audio.stop();
    },
    suspend() {
      press = null;
    },
    playable: () => !!images && !!buttons.length,
    onLayout() {
      press = null;
    },
    onPointer(type, p, e, inside) {
      if (type === 'pointerdown') {
        const item = hit(p);
        press =
          !press && item && e.isPrimary !== false
            ? { ...p, i: item.i, id: e.pointerId, start: Date.now() }
            : null;
        return;
      }
      if (!press) return;
      if (
        type === 'pointercancel' ||
        press.id !== e.pointerId ||
        !inside ||
        Math.hypot(p.x - press.x, p.y - press.y) > 9
      ) {
        press = null;
        return;
      }
      if (type !== 'pointerup') return;
      const { i, start } = press;
      press = null;
      if (Date.now() - start >= 420 || hit(p)?.i !== i) return;
      if (app.defense.done) {
        app.restart();
        bind();
      } else app.defense.react(i);
      app.audio.play('move', 0.6);
    },
    update(dt) {
      phase += dt;
      const s = app.defense;
      if (s !== matched) bind();
      s.tick(dt);
      followFight(s, dt);
      events = events.filter((a) => a.time > phase - 0.64);
      marks = marks.filter((a) => a.at > phase - 3);
      if (Math.floor(phase * 7) !== Math.floor((phase - dt) * 7))
        for (const a of s.team.concat(s.raiders))
          if (a.moving && a.hp > 0 && !D[a.k].inf) marks.push({ x: a.x, y: a.y, dir: a.dir, at: phase });
    },
    render,
  };
}
