// A short synthesized radio vocabulary. Only a user gesture opens the audio device.
const sfx = (() => {
  let ac,
    master,
    limit,
    noise,
    enabled = true;
  const recent = Object.create(null),
    voices = [];
  // Starting frequency, time offset, length, optional ending frequency.
  const calls = {
    click: [[880, 0, 0.042, 1108]],
    select: [
      [554, 0, 0.055],
      [831, 0.045, 0.07],
    ],
    move: [
      [660, 0, 0.05, 740],
      [988, 0.055, 0.077, 880],
    ],
    attack: [
      [440, 0, 0.05],
      [660, 0.058, 0.05],
      [880, 0.116, 0.088],
    ],
    build: [
      [247, 0, 0.082, 330],
      [494, 0.066, 0.105],
    ],
    ready: [
      [659, 0, 0.1],
      [831, 0.085, 0.1],
      [1175, 0.175, 0.24],
    ],
    cancel: [
      [659, 0, 0.062],
      [440, 0.054, 0.078, 392],
    ],
    error: [
      [233, 0, 0.105, 185],
      [196, 0.115, 0.13, 147],
    ],
    money: [
      [988, 0, 0.057],
      [1319, 0.046, 0.11],
      [1976, 0.105, 0.125],
    ],
    alert: [
      [554, 0, 0.15, 831],
      [554, 0.21, 0.15, 831],
      [554, 0.42, 0.15, 831],
    ],
    win: [
      [392, 0, 0.14],
      [523, 0.135, 0.14],
      [659, 0.27, 0.14],
      [784, 0.405, 0.22],
      [1047, 0.635, 0.55],
      [523, 0.635, 0.55],
      [659, 0.635, 0.48],
    ],
    lose: [
      [392, 0, 0.22],
      [349, 0.2, 0.22],
      [294, 0.4, 0.25],
      [220, 0.63, 0.52],
      [147, 0.63, 0.65],
    ],
  };
  const gap = { light: 0.05, heavy: 0.09, boom: 0.115, money: 0.23, ready: 0.2, alert: 1.6 };
  function unlock() {
    try {
      if (!ac) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ac = new Audio();
        limit = ac.createDynamicsCompressor();
        limit.threshold.value = -14;
        limit.ratio.value = 6;
        limit.attack.value = 0.003;
        limit.release.value = 0.15;
        master = ac.createGain();
        master.gain.value = enabled ? 0.23 : 0;
        limit.connect(master);
        master.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ac.state !== 'running') ac.resume().catch(() => {});
    } catch (_) {
      enabled = false;
    }
  }
  function enable(on) {
    enabled = !!on;
    if (master) master.gain.setTargetAtTime(enabled ? 0.23 : 0, ac.currentTime, 0.009);
  }
  function play(name, volume = 1, pan = 0) {
    if (!enabled || !master || ac.state === 'closed' || !(volume > 0)) return;
    const notes = calls[name],
      battle = !notes;
    if (battle && !['light', 'heavy', 'boom'].includes(name)) return;
    const now = ac.currentTime;
    if (now - recent[name] < (gap[name] || 0.037)) return;
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= now) voices.splice(i, 1);
    if (voices.length >= (battle ? 9 : 15) && name !== 'win' && name !== 'lose') return;
    recent[name] = now;
    let bus = ac.createGain(),
      until = now;
    bus.gain.value = Math.min(volume, 1.5);
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      bus.connect(p);
      p.connect(limit);
    } else bus.connect(limit);
    function sound(kind, freq, delay, len, end, vol) {
      const at = now + delay,
        stop = at + len,
        amp = ac.createGain(),
        hiss = kind === 'noise';
      const src = hiss ? ac.createBufferSource() : ac.createOscillator();
      if (hiss) {
        const filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(freq, at);
        filter.frequency.exponentialRampToValueAtTime(end, stop);
        src.buffer = noise;
        src.connect(filter);
        filter.connect(amp);
      } else {
        src.type = kind;
        src.frequency.setValueAtTime(freq, at);
        if (end !== freq) src.frequency.exponentialRampToValueAtTime(end, at + len * 0.8);
        src.connect(amp);
      }
      amp.gain.setValueAtTime(0, at);
      amp.gain.linearRampToValueAtTime(vol, at + 0.003);
      if (!battle && !hiss) amp.gain.linearRampToValueAtTime(vol * 0.66, at + len * 0.42);
      else amp.gain.exponentialRampToValueAtTime(vol * 0.14, at + len * 0.48);
      amp.gain.exponentialRampToValueAtTime(0.0001, stop);
      amp.connect(bus);
      src.start(at);
      src.stop(stop + 0.005);
      until = Math.max(until, stop);
    }
    if (notes) {
      for (let [hz, t, d, e = hz] of notes) {
        sound('triangle', hz, t, d, e, 0.36);
        sound('sine', hz * 2, t, d * 0.65, e * 2, 0.055);
      }
      if (['move', 'select', 'attack', 'build'].includes(name)) sound('noise', 3800, 0, 0.065, 780, 0.15);
    } else {
      const pitch = 0.91 + Math.random() * 0.18;
      if (name === 'light') {
        sound('noise', 6200, 0, 0.125, 620, 0.45);
        sound('triangle', 360 * pitch, 0, 0.088, 83, 0.35);
      } else if (name === 'heavy') {
        sound('noise', 4200, 0, 0.28, 240, 0.63);
        sound('sine', 176 * pitch, 0, 0.32, 44, 0.72);
      } else {
        sound('noise', 3600, 0, 0.4, 380, 0.68);
        sound('noise', 970, 0.05, 0.86, 115, 0.87);
        sound('sine', 121 * pitch, 0, 0.71, 31, 0.8);
      }
    }
    voices.push(until);
  }
  return { unlock, enable, play };
})();
