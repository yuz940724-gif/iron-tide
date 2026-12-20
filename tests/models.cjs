'use strict';
// Verify the real battlefield renderer, then replay the same fixture using
// the packaged mini-game entry. Only the routed test copy contains a probe.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const target = process.argv[2] || 'IronTide.html';
const mini = target.includes('/mini/');
async function exercise({ mini, fail }) {
  const check = (v, label) => {
    if (!v) throw Error(label);
  };
  const begin = Date.now();
  await start(null, { map: 0, country: 0, diff: 1, enemies: [1, 2, 3] });
  paused = true;
  const loaded = Date.now() - begin;
  if (modelLoading) await modelLoading.catch(() => {});
  const mcv = base(),
    { x, y } = mcv;
  zoomTo(9);
  panTo(mcv);
  draw();
  check(cam.z === 3.4, 'pinch ceiling');
  function tap(a) {
    const p = project(a);
    return hitTest(p.x, p.y - (flightHeight(a) + (D[a.k].b ? 14 : 9)) * cam.z) === a;
  }
  check(tap(mcv), 'pick starting vehicle');
  if (fail) {
    check(!modelPack && !modelTiles.size, 'missing data fallback');
    run.deploy(mcv);
    run.tickID++;
    draw();
    check(mcv.k === 'hq' && tap(mcv), 'deployment fallback');
    return 'fallback';
  }
  check(modelPack?.size === 35, 'mesh pack');
  check(modelTiles.has(mcv), '3D initial selection');
  const original = JSON.stringify(run.data());
  draw();
  check(!modelStats.draws, 'static cache');
  check(original === JSON.stringify(run.data()), 'render wrote simulation state');
  sel.clear();
  const gl = modelGPU.canvas.getContext('webgl');
  const n = makeCanvas();
  n.width = n.height = 64;
  const g = n.getContext('2d', { willReadFrequently: true });
  let maxBuffer = 0;
  function replace(k) {
    run.a = run.a.filter((a) => a.s !== 0);
    const a = run.add(k, 0, x, y);
    a.birth = -10;
    a.dir = 0.36;
    if (k === 'jet') a.flight = 'strike';
    run.tickID++;
    return a;
  }
  for (let [key, mesh] of modelPack) {
    const k = key === 'minerfull' ? 'miner' : key;
    check(D[k] && mesh.total > 900, 'mesh ' + k);
    const a = replace(k);
    if (k !== key) a.cargo = 300;
    draw();
    const t = modelTiles.get(a);
    check(t?.mesh.name === key && tap(a), 'projection ' + key);
    g.clearRect(0, 0, 64, 64);
    g.drawImage(modelGPU.canvas, t.x, t.y, t.w, t.h, 0, 0, 64, 64);
    const px = g.getImageData(0, 0, 64, 64).data;
    let filled = 0;
    for (let j = 3; j < px.length; j += 4) if (px[j] > 180) filled++;
    check(filled > 50, 'invisible mesh ' + key);
    check(gl.getError() === gl.NO_ERROR, 'GL ' + key);
    maxBuffer = Math.max(modelStats.buffers, maxBuffer);
  }
  check(maxBuffer <= 4200000, 'buffer cap');
  for (const k of ['heavy', 'ship', 'turret', 'frigate', 'flakcar']) {
    const a = replace(k);
    draw();
    const t = modelTiles.get(a);
    a.dir = 1.6;
    a.fire = run.time;
    draw();
    const aimed = modelTiles.get(a);
    check(
      aimed.pose.yaw === t.pose.yaw && aimed.pose.aim !== t.pose.aim && aimed.pose.recoil > 0,
      'traverse ' + k,
    );
    check(tap(a), 'rotated pick ' + k);
  }
  const plane = replace('fighter');
  draw();
  plane.dir += 0.3;
  run.time += 0.05;
  draw();
  check(modelTiles.get(plane).pose.roll > 0 && modelTiles.get(plane).airShadow, 'bank & shadow');
  const radar = replace('radar');
  run.p[0].out = 9999;
  draw();
  const phase = modelTiles.get(radar).pose.phase;
  run.time += 0.5;
  draw();
  check(phase !== modelTiles.get(radar).pose.phase, 'dish');
  // Same pose and paint share a tile at different world coordinates.
  // Use infantry here as vehicles pitch and roll with their individual wheelbases.
  const t = replace('rifle');
  for (let i = 0; i < 9; i++) run.add('rifle', 0, x + (i - 4) * 20, y + 65).dir = t.dir;
  draw();
  check(modelStats.poses === 1 && modelStats.meshes >= 7, 'reuse');
  cam.z = 0.45;
  draw();
  check(modelTiles.size === 0, 'overview');
  cam.z = 3.4;
  draw();
  for (let i = 0; i < 20; i++) modelFrame(0.052);
  check(modelEconomy, 'slow-device response');
  for (let i = 0; i < 90; i++) modelFrame(0.025);
  check(!modelEconomy, 'recover');
  if (mini) releaseTemporaryArt();
  else releaseModels(true);
  draw();
  check(!modelTiles.size && !modelPack && modelStats.buffers === 0 && tap(t), 'memory fallback');
  const truck = replace('mcv');
  draw();
  check(tap(truck) && run.deploy(truck), 'deploy after warning');
  run.tickID++;
  draw();
  check(truck.k === 'hq' && tap(truck), 'headquarters after warning');
  return { loaded, maxBuffer, models: 35 };
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const fail of [false, true]) {
      if (fail && !target.includes('://')) continue;
      const page = await browser.newPage({
        viewport: { width: 844, height: 390 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'warning') console.log(m.text().slice(0, 120));
      });
      page.setDefaultTimeout(65000);
      if (mini)
        await page.route('**/game/game.js*', async (route) => {
          const response = await route.fetch({ timeout: 65000 }),
            src = (await response.text()).trimEnd();
          assert(src.endsWith('})();'));
          await route.fulfill({
            response,
            body: src.slice(0, -5) + 'globalThis.exercise=' + exercise.toString() + ';})();',
          });
        });
      if (fail) await page.route('**/*.bin*', (r) => r.abort());
      await page.goto(target.includes('://') ? target : pathToFileURL(target).href);
      const result = await page.evaluate(mini ? (opts) => window.exercise(opts) : exercise, { mini, fail });
      assert.deepEqual(errors, []);
      console.log('PASS', mini ? 'mini' : 'web', result);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
