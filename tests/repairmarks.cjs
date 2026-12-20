'use strict';
// Observe the actual repair overlay, including label hit targets on a narrow phone.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const input = process.argv[2] || 'IronTide.html';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (!input.includes('://')) await page.context().setOffline(true);
    await page.goto(input.includes('://') ? input : pathToFileURL(input).href, { timeout: 60000 });
    const result = await page.evaluate(async () => {
      await start(null, { country: 0, enemy: 1, map: 0, diff: 0 });
      paused = true;
      const van = run.add('repairvan', 0, 2100, 6800),
        tank = run.add('tank', 0, 2220, 6800);
      tank.hp -= 7;
      run.command([van], tank, 'escort', tank);
      run.tick();
      panTo({ x: 2160, y: 6800 });
      choose([van]);
      const checks = {};
      let gains = [],
        wrenches,
        lines,
        sparks,
        rings;
      function spy(name, check) {
        const original = ctx[name].bind(ctx);
        ctx[name] = (...args) => {
          check(...args);
          return original(...args);
        };
      }
      spy('fillText', (text, x, y) => {
        if (ctx.fillStyle === repairColor && text.startsWith('+')) gains.push({ text, x, y });
      });
      spy('fill', (path) => {
        if (path === repairTool) wrenches++;
      });
      spy('stroke', () => {
        if (ctx.strokeStyle === repairColor && ctx.getLineDash().length) lines++;
        if (ctx.strokeStyle === '#ffdc86') sparks++;
      });
      spy('ellipse', (x, y, rx, ry) => {
        if (rx === D.repairvan.healRange && ry === rx / 2) rings.push({ x, y });
      });
      function frame() {
        gains = [];
        rings = [];
        wrenches = lines = sparks = 0;
        draw();
      }
      for (const zoom of [0.45, 1.1, 2.35]) {
        cam.z = zoom;
        bounded();
        frame();
        checks['own range ' + zoom] = rings.some((r) => r.x === van.x && r.y === groundY(van));
        checks['link ' + zoom] = lines === 1;
        checks['tool ' + zoom] = wrenches === 1;
        const badge = unitMarks.find((m) => m.actor === van);
        checks['tap wrench ' + zoom] = !!badge && hitTest(badge.x + 9, badge.y + 9) === van;
        const gain = gains[0];
        checks['actual repair ' + zoom] = gains.length === 1 && gain.text === '+7' && tank.hp === tank.max;
        checks['clear badge ' + zoom] =
          !!gain &&
          unitMarks.every(
            (m) => gain.x + 12 < m.x || gain.x - 12 > m.x + m.w || gain.y + 10 < m.y || gain.y - 10 > m.y + m.h,
          );
        checks['welding ' + zoom] = sparks === 1;
      }
      const troops = [van, tank];
      for (let i = 0; i < 4; i++) troops.push(run.add('rifle', 0, 2000 + i * 85, 6900));
      cam.z = 0.8;
      choose(troops);
      frame();
      checks['hide links in a large group'] = lines === 0 && rings.length === 0;
      const enemy = run.add('repairvan', 1, 2080, 7010),
        other = run.add('tank', 1, 2220, 7010);
      other.hp -= 9;
      run.command([enemy], other, 'escort', other);
      run.tick();
      choose([enemy]);
      frame();
      checks['no enemy link or repair figure'] =
        enemy.patient === other.id &&
        run.visible(enemy) &&
        lines === 0 &&
        rings.length === 0 &&
        !gains.some((g) => g.text === '+9');
      return checks;
    });
    assert.deepEqual(errors, []);
    for (const [name, pass] of Object.entries(result)) assert.ok(pass, name);
    console.log('Passed', Object.keys(result).length, 'repair overlay checks');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
