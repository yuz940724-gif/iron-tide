// Optional Chrome test. Render Web Audio offline, without opening a speaker.
const { chromium } = require('playwright-core');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  async function render(settings = {}) {
    const page = await browser.newPage();
    try {
      for (const file of ['audio.js', 'music.js']) await page.addScriptTag({ path: resolve(__dirname, '..', file) });
      return await page.evaluate(async ({ effects, score, radius = 0, shots = 1 }) => {
        const contexts = [];
        window.AudioContext = class extends OfflineAudioContext {
          constructor() {
            super(2, 24000, 24000);
            contexts.push(this);
          }
        };
        if (effects !== undefined) sfx.setVolume(effects);
        if (score !== undefined) music.setVolume(score);
        sfx.unlock();
        for (let i = 0; i < shots; i++) {
          for (const kind of ['heavy', 'light', 'boom']) sfx.play(kind, 1, 0, radius);
        }
        music.play();
        const levels = await Promise.all(
          contexts.map(async (ctx) => {
            const audio = await ctx.startRendering();
            const samples = audio.getChannelData(0);
            return {
              peak: Math.max(...samples.map(Math.abs)),
              rms: Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length),
            };
          }),
        );
        music.stop();
        return levels;
      }, settings);
    } finally {
      await page.close();
    }
  }
  try {
    const normal = await render();
    assert.equal(normal.length, 1, 'music should not start by default');
    assert.ok(normal[0].rms > 0 && normal[0].peak < 0.05);
    const [salvo] = await render({ shots: 100 });
    assert.ok(salvo.rms < normal[0].rms * 1.2, 'simultaneous gunfire should not pile up');
    const [edge] = await render({ radius: 1 });
    assert.ok(edge.rms > 0 && edge.rms < normal[0].rms / 2);
    const [offscreen] = await render({ radius: 1.3 });
    assert.equal(offscreen.peak, 0);
    const [muted, track] = await render({ effects: 0, score: 40 });
    assert.equal(muted.peak, 0);
    assert.ok(track.rms > 0 && track.peak < 0.05);
    const full = await render({ effects: 100, score: 0 });
    assert.equal(full.length, 1);
    assert.ok(full[0].rms > normal[0].rms * 2 && full[0].peak < 0.2);
    console.log('OK independent levels, muted score, salvo limits, camera attenuation and cutoff');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
