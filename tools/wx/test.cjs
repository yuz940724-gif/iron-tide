'use strict';
// Offline smoke test with a real 2D canvas and WeChat-like platform callbacks.
// No document, localStorage, audio implementation or network is available.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const { createCanvas, Image } = require('@napi-rs/canvas');
const project = path.resolve(__dirname, '../../mini');
const config = require(path.join(project, 'project.config.json'));
const root = path.join(project, config.miniprogramRoot);
const game = require(path.join(root, 'game.json'));
assert.equal(config.compileType, 'game');
assert.equal(game.deviceOrientation, 'landscape');
const packs = new Map(game.subpackages.map((item) => [item.name, item.root]));
for (const dir of packs.values()) assert(fs.existsSync(path.join(root, dir, 'game.js')));
process.chdir(root);
const callbacks = {},
  save = new Map(),
  loaded = new Set(),
  texts = new Map();
let display,
  frame,
  now = 1600000000000,
  failOnce = true;
const wx = {
  getWindowInfo: () => ({
    windowWidth: 844,
    windowHeight: 390,
    pixelRatio: 2,
    safeArea: { left: 44, right: 800, bottom: 369 },
  }),
  getMenuButtonBoundingClientRect: () => ({ left: 695, bottom: 42 }),
  createCanvas() {
    const c = createCanvas(1, 1);
    const g = c.getContext('2d');
    g.roundRect = undefined;
    if (!display) {
      display = c;
      const text = g.fillText.bind(g);
      g.fillText = (str, x, y, ...args) => {
        texts.set(str, { clientX: x, clientY: y, identifier: 0 });
        text(str, x, y, ...args);
      };
    }
    return c;
  },
  createImage: () => new Image(),
  loadSubpackage({ name, success, fail }) {
    assert(packs.has(name), name);
    if (failOnce && name === 'map3') {
      failOnce = false;
      return fail({ errMsg: 'simulated offline package failure' });
    }
    loaded.add(name);
    success();
  },
  getStorageSync: (k) => save.get(k) || '',
  setStorageSync: (k, v) => {
    assert(Buffer.byteLength(v) < 1024 * 1024);
    save.set(k, v);
  },
  removeStorageSync: (k) => save.delete(k),
};
for (const name of [
  'Hide',
  'Show',
  'WindowResize',
  'MemoryWarning',
  'TouchStart',
  'TouchMove',
  'TouchEnd',
  'TouchCancel',
])
  wx['on' + name] = (fn) => (callbacks[name] = fn);
const failures = [];
const context = vm.createContext({
  wx,
  console: { warn: console.warn, error: (e) => failures.push(e.message) },
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  requestAnimationFrame: (fn) => (frame = fn),
  Date: class extends Date {
    static now() {
      return now;
    }
  },
  require: (file) => {
    assert.equal(file, './manifest.js');
    return require(path.resolve(root, file));
  },
});
function paint(dt = 40) {
  now += dt;
  frame();
}
function tap(label) {
  assert(texts.has(label), label + ' missing from ' + [...texts.keys()].join(' '));
  const changedTouches = [texts.get(label)];
  callbacks.TouchStart({ changedTouches });
  callbacks.TouchEnd({ changedTouches });
  texts.clear();
  paint();
}
async function waitFor(text) {
  for (let i = 0; i < 130 && !texts.has(text); i++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    paint();
  }
  assert(texts.has(text), 'Cannot find ' + text + ' ' + failures.join(' '));
}
async function check() {
  const source = fs.readFileSync('game.js', 'utf8');
  vm.runInContext(source.replace(/\}\)\(\);\s*$/, 'globalThis.findButton=id=>targets.find(t=>t.id===id);})();'), context, { filename: 'game.js' });
  paint();
  tap('开始作战');
  await waitFor('重试');
  assert.deepEqual(failures, ['map3 simulated offline package failure']);
  tap('重试');
  await waitFor('展开基地');
  assert.deepEqual([...loaded].sort(), ['buildings', 'fleet', 'map3', 'scenery']);
  tap('展开基地');
  tap('发电站');
  for (let i = 0; i < 66; i++) paint(105);
  tap('放置发电站');
  tap('确认建造');
  tap('战术');
  callbacks.MemoryWarning();
  callbacks.Hide();
  const data = JSON.parse(save.get('tide-battle'));
  assert.equal(data.match.p[0].owned.power, 1);
  assert.equal(data.commandPause, true);
  paint(20000);
  callbacks.Show();
  callbacks.WindowResize();
  paint();
  assert(texts.has('战斗暂停'));
  tap('继续战斗');
  const r=context.findButton('pause');
  assert(r);
  const changedTouches=[{clientX:r.x+r.w/2, clientY:r.y+r.h/2,identifier:0}];
  callbacks.TouchStart({changedTouches});
  callbacks.TouchEnd({changedTouches});
  paint();
  assert.equal(JSON.parse(save.get('tide-battle')).match.time, data.match.time);
  assert.equal(failures.length, 1);
  console.log(
    'PASS offline game entry without DOM, failed package retry, power, pause, memory warning, storage and resume',
  );
}
check().catch((e) => {
  console.error(e.stack.slice(-1700));
  process.exitCode = 1;
});
