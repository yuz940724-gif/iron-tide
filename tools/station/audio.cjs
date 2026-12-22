// Development-only audio bake. Render the original composition and radio vocabulary
// with an offline mixer. No synthesizer, audio filters or browser helpers ship.
const fs = require('node:fs'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '../..');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
async function bake() {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage();
    const dest = path.join(root, 'douyin/assets/sound');
    fs.mkdirSync(dest, { recursive: true });
    const track = read('music.js').replace(
      'return { setVolume, play, stop };',
      'return {mix(){init();master.gain.value=0.085; for(let i=0;i<48;i++)playBar(i,i*measure);}};',
    );
    const effects = read('audio.js').replace("if (ac.state !== 'running') ac.resume().catch(() => {});", '');
    for (const key of [
      'click',
      'select',
      'move',
      'attack',
      'build',
      'ready',
      'cancel',
      'error',
      'money',
      'alert',
      'win',
      'lose',
      'light',
      'heavy',
      'boom',
      'breakwater',
    ]) {
      const score = key === 'breakwater',
        ch = score ? 2 : 1;
      const folder = score ? path.join(root, 'douyin/detail/assets/sound') : dest;
      fs.mkdirSync(folder, { recursive: true });
      const seconds = score
        ? (48 * 4 * 60) / 116
        : { win: 1.3, lose: 1.35, boom: 0.65, alert: 0.5, ready: 0.35, heavy: 0.32 }[key] || 0.29;
      await page.evaluate(
        async ({ score, key, seconds, ch, src }) => {
          const context = new OfflineAudioContext(ch, Math.ceil(seconds * 44100), 44100);
          const offline = function () {
            return context;
          };
          new Function(
            'wxSoundContext',
            src + '\n' + (score ? 'music.mix()' : 'sfx.setVolume(95);sfx.unlock();sfx.play("' + key + '");'),
          )(offline);
          const audio = await context.startRendering();
          const buffer = new Int16Array(audio.length * ch);
          for (let c = 0; c < ch; c++) {
            const data = audio.getChannelData(c);
            for (let k = 0; k < data.length; k++)
              buffer[k * ch + c] = Math.max(-32767, Math.min(32767, data[k] * 32767));
          }
          window.recording = new Uint8Array(buffer.buffer);
        },
        { score, key, seconds, ch, src: score ? track : effects },
      );
      const size = await page.evaluate(() => window.recording.length),
        parts = [];
      for (let offset = 0; offset < size; offset += 2 ** 20) {
        parts.push(
          Buffer.from(
            await page.evaluate(
              ({ offset, end }) => {
                let s = '';
                for (let i = offset; i < end; i += 32768)
                  s += String.fromCharCode(...window.recording.subarray(i, i + 32768));
                return btoa(s);
              },
              { offset, end: Math.min(size, offset + 2 ** 20) },
            ),
            'base64',
          ),
        );
      }
      const input = Buffer.concat(parts);
      if (!input.some((n) => n)) throw Error('silent ' + key);
      const r = spawnSync(
        ffmpeg,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-f',
          's16le',
          '-ar',
          '44100',
          '-ac',
          String(ch),
          '-i',
          'pipe:0',
          '-b:a',
          score ? '112k' : '80k',
          path.join(folder, key + '.mp3'),
        ],
        { input },
      );
      if (r.error || r.status) throw r.error || Error(r.stderr.toString());
      console.log(key, size);
    }
  } finally {
    await b.close();
  }
}
bake().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
