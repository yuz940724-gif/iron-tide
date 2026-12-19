'use strict';
// Run with node tests/render.cjs http://127.0.0.1:8000/ or an offline build.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const target = process.argv[2] || 'http://127.0.0.1:8000/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(target.includes('://') ? target : pathToFileURL(target).href);
    const checks = await page.evaluate(async () => {
      await start(null, { country: 2, enemy: 0, enemies: [0, 3, 1], diff: 1, map: 0 });
      paused = true;
      const results = {},
        sides = [0, 1, 2, 3],
        labels = [],
        fillText = ctx.fillText.bind(ctx);
      ctx.fillText = (text, ...args) => {
        labels.push(text);
        fillText(text, ...args);
      };
      for (const kind of ['mcv', 'hq']) {
        for (const s of sides) {
          const a = base(s);
          if (kind === 'hq') run.deploy(a);
          panTo(a);
          labels.length = 0;
          draw();
          minimap();
          const x = Math.round(a.x / 12),
            y = Math.round(a.y / 24),
            rgba = mini.getImageData(x, y, 1, 1).data;
          const color = '#' + [...rgba.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
          results[kind + ' radar ' + s] = a.k === kind && color === teamColors[s];
          const p = project(a);
          results[kind + ' tap ' + s] = hitTest(p.x, p.y - 8)?.id === a.id;
          if (s) results[kind + ' country ' + s] = labels.includes(factions[run.p[s].c] + ' · ' + D[kind].name);
        }
      }
      for (const k of ['hq', 'mcv', 'tank', 'rifle', 'turret', 'oil']) {
        const teams = k === 'oil' ? [...sides, NEUTRAL] : sides;
        results[k + ' distinct paint'] = new Set(teams.map((s) => portrait(k, s))).size === teams.length;
      }
      const enemy = run.add('tank', 3, base(3).x - 150, base(3).y);
      const shot = { s: enemy.s, k: enemy.k, x: enemy.x, y: enemy.y };
      sel = new Set([enemy.id]);
      run.tickID++;
      draw();
      results['enemy hidden in fog'] = !visible.includes(enemy) && !shotVisible(shot) && !picked().length;
      results['distant missile hidden'] = !shotVisible({ ...shot, k: 'missile' });
      results['own shots remain visible'] = shotVisible({ ...shot, s: 0 });
      results['incoming rounds visible'] = shotVisible({ ...shot, x: base().x, y: base().y });
      results['incoming missiles visible'] = shotVisible({ ...shot, k: 'missile', x: base().x, y: base().y });
      run.scans.push({ s: 0, x: enemy.x, y: enemy.y, until: run.time + 15 });
      run.tickID++;
      shake = 10;
      draw();
      results['scan reveals enemy'] = visible.includes(enemy) && shotVisible(shot) && picked()[0] === enemy;
      results['reduced motion'] = shake === 0;
      return results;
    });
    for (const [name, result] of Object.entries(checks)) assert.ok(result, name);
    assert.deepEqual(errors, []);
    console.log('Passed', Object.keys(checks).length, 'mobile rendering checks');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
