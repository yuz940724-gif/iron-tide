'use strict';
// Drive the real repair events and inspect canvas output on a narrow phone.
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
      // Keep visual pulses in sync with simulation steps during synchronous draws.
      performance.now = () => run.time * 1000;
      const checks = {};
      const labels = [],
        gains = [],
        rings = [];
      let wrenches, lines, sparks;
      function spy(name, inspect) {
        const original = ctx[name].bind(ctx);
        ctx[name] = (...args) => {
          inspect(...args);
          return original(...args);
        };
      }
      spy('fillText', (text, x, y) => {
        labels.push(text);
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
        if (rx === D.tender.healRange && ry === rx / 2) rings.push({ x, y });
      });
      function frame(zoom) {
        cam.z = zoom;
        bounded();
        labels.length = gains.length = rings.length = 0;
        wrenches = lines = sparks = 0;
        draw();
      }
      const tappable = (a) => {
        const mark = unitMarks.find((m) => m.actor === a);
        return !!mark && hitTest(mark.x + 9, mark.y + 9) === a;
      };
      const clear = () =>
        gains.every(({ x, y }) =>
          unitMarks.every((m) => x + 14 < m.x || x - 14 > m.x + m.w || y + 10 < m.y || y - 10 > m.y + m.h),
        );
      const x = 2625,
        y = run.world.map.top[x] + run.world.map.bottom[x];
      const tender = run.add('tender', 0, x, y),
        boat = run.add('boat', 0, x + 114, y);
      boat.hp -= 9;
      run.command([tender], boat, 'escort', boat);
      run.tick();
      choose([tender]);
      panTo({ x: x + 57, y });
      for (const zoom of [0.45, 1.1, 2.35]) {
        frame(zoom);
        checks['tender radius ' + zoom] = rings.some((r) => r.x === tender.x && r.y === tender.y / 2);
        checks['link and welding ' + zoom] = lines === 1 && sparks === 1;
        checks['tappable wrench ' + zoom] = wrenches === 1 && tappable(tender);
        checks['ship repair ' + zoom] =
          boat.hp === boat.max && gains.length === 1 && gains[0].text === '+9' && clear();
      }
      const enemy = run.add('tender', 1, x, y + 165),
        other = run.add('boat', 1, x + 114, y + 165);
      other.hp -= 13;
      run.command([enemy], other, 'escort', other);
      run.time += 1;
      run.tick();
      choose([enemy]);
      frame(0.8);
      checks['enemy repair private'] =
        run.visible(enemy) && other.hp === other.max && !lines && !rings.length && !sparks && !gains.length;

      run.add('power', 0, 1700, 6900);
      const field = run.add('airfield', 0, 2100, 6800);
      run.refresh();
      const planes = ['jet', 'fighter', 'heli', 'jet'].map((k, i) => {
        const a = run.spawn(0, k, field);
        a.hp -= AIRFIELD_REPAIR + i + 1;
        if (isFixedWing(a)) a.ammo = 0;
        run.command([a], field, 'return');
        run.landFighter(a, field, Infinity);
        return a;
      });
      const [, fighter, heli] = planes;
      panTo({ x: field.x, y: fighter.y });
      for (let i = 0; i < 1 / STEP; i++) run.tick();
      choose([fighter]);
      for (const zoom of [0.45, 0.8, 1.1]) {
        frame(zoom);
        checks['four separate gains ' + zoom] =
          sparks === 4 &&
          gains.length === 4 &&
          clear() &&
          planes.every((a) =>
            gains.some((g) => g.text === '+' + AIRFIELD_REPAIR && Math.abs(g.x - project(a).x) < 30 * zoom),
          );
        checks['clear zoom controls ' + zoom] = gains.every(
          (g) => g.y + 10 < $('zoom').offsetTop || g.x + 16 < $('zoom').offsetLeft,
        );
        checks['parked planes tappable ' + zoom] = planes.every((a) => {
          const p = project(a);
          return flightHeight(a) < 5 && hitTest(p.x, p.y - (flightHeight(a) + 7) * zoom) === a;
        });
        const airport = project(field);
        checks['field remains tappable ' + zoom] = hitTest(airport.x, airport.y - 20 * zoom) === field;
        checks['refill with repairs ' + zoom] = labels.includes('战斗机·补给维修') && tappable(fighter);
      }
      choose([heli]);
      frame(1.1);
      checks['helicopter repairs'] =
        wrenches > 0 && labels.includes(shortUnitName('heli') + '·维修中') && tappable(heli);
      run.p[0].out = 0;
      frame(1.1);
      checks['blackout disables tools'] = !wrenches && labels.includes(shortUnitName('heli') + '·缺电');
      run.refresh();
      run.time += 1;
      run.tick();
      run.tick();
      frame(0.45);
      checks['partial repairs'] =
        !wrenches &&
        gains
          .map((g) => g.text)
          .sort()
          .join() === '+1,+2,+3,+4';
      const pad = heli.pad;
      run.command([heli], { x: field.x + 300, y: field.y }, 'move');
      for (let i = 0; i < 6; i++) run.tick();
      frame(0.8);
      checks['takeoff stops welding'] = flightHeight(heli) > 24 && flightHeight(heli) < 30 && sparks === 3;
      checks['last repair stays at pad'] =
        heli.x > pad.x && gains.some((g) => g.text === '+3' && Math.abs(g.x - project(pad).x) < 1);
      return checks;
    });
    assert.deepEqual(errors, []);
    for (const [name, pass] of Object.entries(result)) assert.ok(pass, name);
    console.log('Passed', Object.keys(result).length, 'fleet and aircraft overlay checks');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
