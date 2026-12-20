'use strict';
// Collect actual browser frame intervals during a repeatable 3.5 s simulation.
// Run with CAPTURE=/tmp/tide for per-frame samples and HUD screenshots.
const { chromium } = require('playwright-core'),
  fs = require('fs'),
  url = process.argv[2] || 'http://127.0.0.1:8000/mini/';
async function testLoad(count) {
  const first = performance.now();
  await start(null, { map: 0, country: 0, diff: 1, enemies: [1, 2, 3] });
  paused = true;
  if (modelLoading) await modelLoading;
  if (!modelPack) throw Error('3D model pack unavailable');
  const vehicle = base(),
    army = [],
    { x, y } = vehicle;
  for (let i = 0; i < count; i++) {
    const u = run.add(
      ['tank', 'heavy', 'scout', 'rifle', 'rocket', 'medic'][i % 6],
      0,
      x + ((i % (count === 96 ? 12 : 4)) - (count === 96 ? 5.5 : 1.5)) * (count === 96 ? 40 : 48),
      y + (Math.floor(i / (count === 96 ? 12 : 4)) - (count === 96 ? 3.5 : 1)) * 46,
    );
    army.push(u);
  }
  sel.clear();
  vehicle.x = x - 380;
  vehicle.y = y + 185;
  run.refresh();
  run.command(army, { x: x + 460, y: y - 490 }, 'move');
  cam.z = count === 96 ? 1.25 : 3.4;
  panTo({ x, y });
  paint();
  const ready = performance.now() - first;
  const frames = [],
    times = [],
    visible = [],
    meshes = [],
    draws = [],
    triangles = [];
  let last;
  for (let i = -30; i < 180; i++) {
    let t = await new Promise(requestAnimationFrame),
      begin = performance.now();
    if (last) modelFrame((t - last) / 1000);
    advanceBattle(1 / 60);
    // Pan across the ridge while the mixed formation moves through it.
    if (i % 2 === 0) {
      let sx = 0,
        sy = 0;
      for (const u of army) {
        sx += u.x;
        sy += u.y;
      }
      panTo({ x: sx / army.length, y: sy / army.length });
    }
    paint();
    if (i >= 0) {
      frames.push(t - last);
      times.push(performance.now() - begin);
      visible.push(modelStats.visible);
      meshes.push(modelStats.meshes);
      draws.push(modelStats.draws);
      triangles.push(modelStats.triangles);
    }
    last = t;
  }
  const stat = (r) => ({
    avg: Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 100) / 100,
    p95: +r
      .slice()
      .sort((a, b) => a - b)
      [Math.ceil(r.length * 0.95) - 1].toFixed(2),
    max: +Math.max(...r).toFixed(2),
    min: +Math.min(...r).toFixed(2),
  });
  return {
    ready,
    w: sw,
    h: sh,
    dpr: ratio,
    field: [vw, vh],
    zoom: cam.z,
    interval: stat(frames),
    cpu: stat(times),
    visible: stat(visible),
    meshes: stat(meshes),
    draws: stat(draws),
    triangles: stat(triangles),
    economy: modelEconomy,
    gameTime: run.time,
    moving: army.filter((a) => a.moving).length,
    frames,
    times,
  };
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    p.on('pageerror', (e) => console.error(e));
    await p.route('**/game/game.js*', async (r) => {
      const response = await r.fetch({ timeout: 65000 }),
        src = (await response.text()).trimEnd();
      await r.fulfill({
        response,
        body: src.slice(0, -5) + 'globalThis.testLoad=' + testLoad.toString() + ';})();',
      });
    });
    await p.goto(url, { timeout: 65000 });
    for (const n of [96, 12]) {
      const info = await p.evaluate((n) => window.testLoad(n), n);
      if (process.env.CAPTURE) {
        fs.writeFileSync(process.env.CAPTURE + '-' + n + '.json', JSON.stringify(info));
        await p.screenshot({ path: process.env.CAPTURE + '-' + n + '.jpg', quality: 95 });
      }
      if (!info.meshes.max || !info.moving || info.triangles.max > 115000)
        throw Error('Invalid benchmark scene');
      delete info.frames;
      delete info.times;
      console.log(info);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
