// Iron Tide — "Breakwater". Original 48-bar electronic rock score, 116 BPM.
// Each one-shot is generated here. The clock and compressor are independent of the SFX bus.
const music = (() => {
  'use strict';
  const beat = 60 / 116,
    tick = beat / 4,
    measure = beat * 4,
    sr = 24000;
  const tau = 2 * Math.PI,
    wave = (p) => Math.sin(tau * p),
    tune = (n) => 2 ** (n / 12);
  let ctx,
    bank,
    master,
    channels,
    playing = false,
    clock,
    rest,
    barNo = 0,
    at = 0,
    level = 0;

  function instruments() {
    let seed = 0x239c41;
    function noise() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    }
    // A single, fixed-rate sample bank avoids audio work in the render loop.
    function voice(seconds, body, lp = 9000, hp = 24) {
      const len = Math.round(seconds * sr),
        buf = ctx.createBuffer(1, len, sr),
        a = buf.getChannelData(0);
      const hi = 1 - Math.exp((-tau * hp) / sr),
        lo = 1 - Math.exp((-tau * lp) / sr);
      let l = 0,
        h = 0,
        p = 0,
        peak = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        l += lo * (body(t, noise()) - l);
        p += lo * (l - p);
        h += hi * (p - h);
        const value = (p - h) * Math.min(1, i / 14, (len - i) / 170);
        a[i] = value;
        peak = Math.max(peak, Math.abs(value));
      }
      for (let i = 0; i < len; i++) a[i] /= peak || 1;
      return buf;
    }
    const kick = voice(
      0.48,
      (t, r) => {
        const f = 48 * t + 1.86 * (1 - Math.exp(-t * 58)) + 0.32 * (1 - Math.exp(-t * 270));
        return Math.tanh(1.7 * wave(f) * Math.exp(-t * 10)) + 0.22 * r * Math.exp(-t * 180);
      },
      4400,
      15
    );
    const snare = voice(
      0.4,
      (t, r) => {
        const f = 177 * t + 0.61 * (1 - Math.exp(-t * 86));
        return (
          (wave(f) + 0.23 * wave(f * 1.69)) * Math.exp(-t * 25) +
          r * (1.3 * Math.exp(-t * 13) + 0.77 * Math.exp(-t * 140)) +
          r * 0.36 * Math.exp(-Math.abs(t - 0.014) * 87)
        );
      },
      5900,
      110
    );
    const tom = voice(
      0.63,
      (t, r) =>
        Math.tanh(
          1.23 * wave(102 * t + 0.99 * (1 - Math.exp(-t * 47))) +
            0.32 * wave(159 * t) +
            r * 0.46 * Math.exp(-t * 82)
        ) * Math.exp(-t * 7.83),
      2800,
      45
    );
    const hat = voice(
      0.41,
      (t, r) => (r + 0.24 * wave(5261 * t) + 0.23 * wave(3640 * t) + 0.14 * wave(7129 * t)) * Math.exp(-t * 11),
      7500,
      4900
    );
    const metal = voice(
      0.59,
      (t, r) =>
        (wave(458 * t) +
          0.64 * wave(1134 * t) +
          0.78 * wave(1451 * t) +
          0.41 * wave(1706 * t) +
          r * 0.67 * Math.exp(-t * 39)) *
        Math.exp(-t * 11),
      3600,
      390
    );
    const crash = voice(
      1.94,
      (t, r) =>
        r * (1 + 0.14 * wave(19 * t)) * Math.exp(-t * 2.85) +
        0.11 * wave(4857 * t + 1.66 * wave(117 * t)) * Math.exp(-t * 4),
      6900,
      3100
    );
    const swell = voice(measure, (t, r) => r * (t / measure) ** 3 * (0.75 + 0.25 * wave(6 * t)), 4400, 1300);

    // Bass and rhythm guitars are tuned from E. The two string pairs on the
    // guitar have independent phase, attack, and drift before soft saturation.
    const bass = voice(
      2.1,
      (t, r) => {
        const u = 41.2034 * t + 0.034 * (1 - Math.exp(-88 * t));
        const pick = Math.exp(-t * 11);
        return (
          (wave(u) +
            0.61 * wave(2 * u) +
            0.29 * wave(3 * u) +
            0.18 * wave(4 * u) +
            pick * (0.22 * wave(6 * u) + 0.16 * wave(7 * u) + 0.15 * r * Math.exp(-49 * t))) *
          Math.exp(-t * 1.15)
        );
      },
      1500,
      17
    );
    function guitar(detune) {
      return voice(
        2.85,
        (t, r) => {
          const u = 82.407 * detune * t + 0.058 * (1 - Math.exp(-74 * t));
          const v = 1.4997 * u + 0.14 + 0.021 * wave(t * 3.8);
          const ring = 0.71 * Math.exp(-t * 6) + 0.32;
          const pair =
            wave(u) +
            0.55 * wave(v) +
            0.33 * wave(2 * u + 0.06) +
            0.16 * wave(2 * v) +
            ring * (0.3 * wave(3 * u + 0.02) + 0.19 * wave(4 * u) + 0.1 * wave(5 * v) + 0.077 * wave(8 * u));
          return (
            Math.tanh((pair + r * 0.52 * Math.exp(-43 * t)) * (2.1 + 2.25 * ring)) *
            Math.exp(-t * 0.62) *
            Math.min(1, t * 336)
          );
        },
        3010,
        214
      );
    }
    const scrape = voice(
      0.5,
      (t, r) =>
        Math.tanh(
          1.13 * wave(t * 96 + 1.19 * wave(t * 156) + 0.53 * wave(t * 224)) + r * 0.5 * Math.exp(-t * 24)
        ) * Math.exp(-t * 10),
      1900,
      137
    );
    const glass = voice(
      2.94,
      (t, r) => {
        const u = 329.63 * t + 0.022 * wave(4.92 * t) * Math.min(1, t * 3);
        return (
          (wave(u + 0.29 * wave(2.003 * u) * Math.exp(-6 * t)) +
            0.32 * wave(1.997 * u) +
            0.15 * wave(3 * u + 0.28) +
            0.06 * r * Math.exp(-60 * t)) *
          Math.exp(-t * 2.19) *
          Math.min(t * 118, 1)
        );
      },
      3400,
      105
    );
    const string = voice(
      5.5,
      (t) => {
        const u = t * 164.814;
        const vibrato = 0.025 * wave(t * 4.62) + 0.014 * wave(t * 2.83);
        return (
          (wave(u + vibrato) +
            0.66 * wave(u * 0.9941) +
            0.54 * wave(u * 1.0047 + 0.1) +
            0.39 * wave(2 * u + vibrato) +
            0.26 * wave(3 * u * 0.9992) +
            0.2 * wave(4 * u) +
            0.15 * wave(5 * u)) *
          (1 + 0.17 * wave(t * 2.37)) *
          Math.exp(-0.27 * t) *
          Math.min(1, t * 5.2)
        );
      },
      1600,
      58
    );
    return {
      scrape,
      kick,
      snare,
      tom,
      hat,
      metal,
      crash,
      swell,
      bass,
      low: guitar(0.995),
      high: guitar(1.006),
      glass,
      string,
    };
  }

  // Channels 0..4 are dry from left to right. Channel 5 feeds a filtered
  // dotted-eighth echo; its repeats cross the last-to-first bar boundary.
  function init() {
    const Audio =
      typeof wxSoundContext === 'function'
        ? wxSoundContext
        : globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    ctx = new Audio();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.knee.value = 12;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.15;
    master = ctx.createGain();
    master.gain.value = 0;
    limiter.connect(master);
    master.connect(ctx.destination);
    channels = [-0.65, -0.29, 0, 0.29, 0.65, 0.1].map((pan) => {
      const line = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      if (line.pan) line.pan.value = pan;
      line.connect(limiter);
      return line;
    });
    const delay = ctx.createDelay(1),
      cut = ctx.createBiquadFilter(),
      echo = ctx.createGain();
    delay.delayTime.value = tick * 3;
    cut.type = 'lowpass';
    cut.frequency.value = 2190;
    echo.gain.value = 0.29;
    channels[5].connect(delay);
    delay.connect(cut);
    cut.connect(echo);
    echo.connect(channels[0]);
    echo.connect(delay);
    bank = instruments();
  }

  // Keep the melody and strings over the rhythm section. Leave headroom for
  // combat and command cues on small speakers.
  const trim = {
    kick: 0.64,
    snare: 0.48,
    tom: 0.65,
    hat: 0.3,
    metal: 0.28,
    crash: 0.26,
    swell: 0.45,
    bass: 0.78,
    scrape: 0.28,
    low: 0.55,
    high: 0.55,
  };
  function hit(sound, time, volume, pan = 2, pitch = 0, span = 10, tail = 0.025) {
    volume *= trim[sound] ?? 1;
    const src = ctx.createBufferSource(),
      gain = ctx.createGain(),
      rate = tune(pitch);
    src.buffer = bank[sound];
    src.playbackRate.value = rate;
    const len = Math.min(src.buffer.duration / rate, span),
      end = time + len;
    gain.gain.setValueAtTime(volume, time);
    gain.gain.setValueAtTime(volume, end - Math.min(len * 0.53, tail));
    gain.gain.linearRampToValueAtTime(0, end);
    src.connect(gain);
    gain.connect(channels[pan]);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    src.start(time);
    src.stop(end);
  }

  // E minor. The closing dominant leads back into the opening pedal tone.
  const advance = [0, 0, 8, 10, 0, 3, 8, 7],
    crest = [3, 10, 5, 8, 3, 10, 8, 7];
  const pulse = [
    [0, 3, 6, 8, 11, 14],
    [0, 2, 6, 7, 10, 14],
    [0, 3, 6, 10, 11, 14],
    [0, 3, 7, 8, 10, 13, 15],
  ];
  const call = [
    [
      [0, 7, 3],
      [3, 3, 2],
      [6, 2, 2],
      [10, 0, 4],
    ],
    [
      [2, 2, 2],
      [6, 3, 3],
      [12, 7, 2],
      [14, 5, 2],
    ],
    [
      [0, 3, 5],
      [7, 7, 3],
      [11, 3, 3],
    ],
    [
      [0, 5, 4],
      [6, 2, 5],
      [14, -2, 2],
    ],
    [
      [0, 0, 6],
      [7, 3, 2],
      [10, 7, 4],
    ],
    [
      [0, 10, 4],
      [5, 7, 3],
      [12, 3, 3],
    ],
    [
      [0, 8, 4],
      [6, 7, 2],
      [10, 3, 3],
      [14, 2, 2],
    ],
    [
      [0, 2, 6],
      [10, -1, 3],
      [14, 2, 2],
    ],
  ];
  const answer = [
    [
      [0, 7, 4],
      [6, 10, 3],
      [10, 12, 5],
    ],
    [
      [0, 10, 4],
      [4, 5, 2],
      [7, 7, 4],
      [13, 2, 3],
    ],
    [
      [0, 5, 4],
      [6, 3, 2],
      [8, 0, 5],
    ],
    [
      [0, 3, 2],
      [3, 7, 3],
      [7, 8, 5],
      [14, 7, 2],
    ],
    [
      [0, 10, 5],
      [7, 7, 2],
      [10, 3, 3],
      [14, 2, 2],
    ],
    [
      [0, 5, 5],
      [6, 2, 2],
      [9, 5, 5],
    ],
    [
      [0, 8, 4],
      [6, 7, 3],
      [10, 3, 4],
    ],
    [
      [0, 2, 4],
      [6, 3, 2],
      [8, 2, 3],
      [12, -1, 3],
    ],
  ];

  function playBar(n, t) {
    const intro = n < 4,
      drop = n >= 28 && n < 32,
      ending = n >= 44;
    const broad = (n >= 20 && n < 28) || (n >= 32 && n < 40);
    const k = (n < 28 ? n + 4 : n) % 8,
      part = n % 4;
    const root = intro
      ? [0, 0, 8, 10][n]
      : drop
      ? [5, 8, 0, 7][part]
      : ending
      ? [0, 10, 8, 7][part]
      : (broad ? crest : advance)[k];
    const a = (i) => t + tick * i;
    const last = n === 3 || n === 11 || n === 19 || n === 27 || n === 31 || n === 39 || n === 47;
    const third = root === 0 || root === 5 ? 3 : 4;
    const airy = intro || drop || ending;
    const accent = (i) => 1 + 0.048 * Math.sin(i * 4.12 + n * 13.74);

    // A broad kick, rim-heavy backbeat and alternately damped hi-hats.
    const kicks = airy ? [0, 7, 10] : broad ? [0, 3, 6, 8, 10, 14] : pulse[part];
    for (const i of kicks) if (!(last && i > 10)) hit('kick', a(i), i === 0 ? 0.48 : 0.359 * accent(i));
    for (const i of airy ? [8] : [4, 12]) {
      if (last && i === 12) continue;
      hit('snare', a(i) + 0.006, 0.37 * accent(i));
      hit('snare', a(i) + 0.021, 0.105, 1, -4);
    }
    if (!airy && part === 2) hit('snare', a(15), 0.121, 3, -1);
    for (let i = 0; i < 16; i += 2) {
      if ((intro || drop) && i % 4 === 0) continue;
      const open = i % 8 === 6 && !airy;
      hit(
        'hat',
        a(i) + (i % 4 ? 0.005 : 0),
        accent(i) * (i % 4 ? 0.113 : 0.066),
        3,
        ((i + n) % 3) - 1,
        open ? 0.29 : 0.076
      );
      if ((broad || (n >= 12 && !airy)) && i % 8 === 6) hit('hat', a(i + 1), 0.056, 1, 2.1, 0.056);
    }
    if (!part || part === 2) hit('metal', a(3), 0.097, 0, -5);
    if (n >= 4 && !airy && part !== 1) hit('metal', a(14), 0.119, 4, -12);
    if (drop || intro || part === 3) hit('metal', a(11), 0.081, 4, part === 1 ? -7 : 0);
    if ([0, 4, 12, 20, 32, 40].includes(n)) hit('crash', t, 0.138, 0, -2);
    if (last) {
      for (const [i, p] of [
        [11, 4],
        [12, 2],
        [14, -2],
        [15, -5],
      ])
        hit(i === 12 ? 'snare' : 'tom', a(i), i === 12 ? 0.32 : 0.218, p > 0 ? 1 : 3, p);
      if (n !== 47) hit('swell', t, 0.107, 3);
    }

    // Bass pulse and palm-muted fifths. A pair of independent takes sit
    // either side of centre while the guitar sustains open up at the crest.
    const notes = airy ? [0, 6, 10] : broad ? [0, 3, 6, 8, 10, 12, 14] : pulse[part];
    notes.forEach((i, j) => {
      if (last && i > 10) return;
      const gap = (notes[j + 1] ?? 16) - i;
      const tone = i >= 14 && part === 3 ? root - 5 : i === 11 && part === 2 ? root + 7 : root;
      hit('bass', a(i) + 0.011, 0.265 * accent(i), 2, tone, tick * gap * (airy ? 0.96 : 0.85), 0.055);
    });
    const power = (i, pitch, duration, amp) => {
      hit('low', a(i) + 0.007, amp, 0, pitch, tick * duration, 0.084);
      hit('high', a(i) + 0.019, amp * 0.9, 4, pitch, tick * duration, 0.072);
      if (i === 0 || i === 6 || i === 10) hit('scrape', a(i) + 0.002, 0.122, 3, (pitch % 5) - 2);
      if (duration > 1.8)
        hit('low', a(i) + 0.003, amp * 0.57, 1, pitch + 12, tick * Math.min(2.25, duration), 0.09);
    };
    if (broad) {
      power(0, root, 5.3, 0.143);
      power(6, root, 1.5, 0.117);
      power(8, root, 4.6, 0.126);
      if (!last) power(14, root, 1.52, 0.101);
    } else if (!airy) {
      const riff = n >= 12 ? [0, 3, 6, 10, 14] : [0, 6, 10];
      for (const i of riff) {
        if (last && i > 10) continue;
        power(i, root, i === 0 ? 2.6 : i === 10 ? 2 : 1.4, n >= 12 ? 0.135 : 0.109);
      }
    } else if (n === 2 || n === 3 || ending) {
      power(0, root, ending ? 6 : 3.2, 0.092);
    }

    // Keep the strings in two close inversions so that the bass stays clear.
    const chord = [root, root + third, root + 7].map((v) => (v > 9 ? v - 12 : v));
    chord.forEach((v, j) =>
      hit('string', a(0) + j * 0.015, airy ? 0.074 : 0.05, [0, 3, 4][j], v, measure + 0.12, 0.38)
    );
    if (broad || (n >= 12 && n < 20) || (n >= 40 && !ending)) {
      for (const [i, tone, len] of (broad ? answer : call)[k])
        hit('glass', a(i), broad ? 0.126 : 0.099, 5, tone, tick * len, 0.17);
    } else {
      const sparse = drop ? [0, 3, 6, 11, 14] : [2, 6, 11];
      for (let j = 0; j < sparse.length; j++)
        hit(
          'glass',
          a(sparse[j]),
          drop ? 0.094 : 0.067,
          5,
          chord[(j + part) % 3] - (j % 2 ? 0 : 12),
          tick * 3,
          0.18
        );
    }
  }

  // Schedule on the audio clock. Pausing suspends the music's own context
  // so a resumed game keeps the beat without instantiating a second track.
  function schedule() {
    if (!playing || !ctx) return;
    const now = ctx.currentTime;
    if (at < now) at = now + 0.025;
    while (at < now + 0.68) {
      playBar(barNo, at);
      at += measure;
      barNo = (barNo + 1) % 48;
    }
  }
  function setVolume(percent) {
    level = Math.max(0, Math.min(100, Number(percent) || 0)) * 0.00095;
    if (!level) stop();
    else if (playing) master.gain.setTargetAtTime(level, ctx.currentTime, 0.04);
  }
  function play() {
    if (!level) return;
    try {
      if (!ctx || ctx.state === 'closed') {
        playing = false;
        clearInterval(clock);
        at = 0;
        init();
        if (!ctx || !master || ctx.state === 'closed') return;
      }
      if (!master || !bank) return;
      clearTimeout(rest);
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (playing) return;
      playing = true;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(level, ctx.currentTime, 0.16);
      schedule();
      clock = setInterval(schedule, 165);
    } catch (_) {
      stop();
    }
  }
  function stop() {
    if (!playing) return;
    playing = false;
    clearInterval(clock);
    if (!ctx || !master || ctx.state === 'closed') return;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    rest = setTimeout(() => {
      if (!playing && ctx.state === 'running') ctx.suspend().catch(() => {});
    }, 150);
  }
  return { setVolume, play, stop };
})();
