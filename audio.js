// A short synthesized radio vocabulary. Only a user gesture opens the audio device.
const sfx = (() => {
  let ac,
    master,
    limit,
    noise,
    enabled = true,
    level = 30;
  const recent = Object.create(null),
    voices = [];
  // Starting frequency, time offset, length, optional ending frequency.
  const calls = {
    click: [[392, 0, 0.05, 294]],
    select: [[440, 0, 0.085, 494]],
    move: [[330, 0, 0.1, 440]],
    attack: [
      [294, 0, 0.08],
      [392, 0.056, 0.095],
    ],
    build: [
      [247, 0, 0.082, 330],
      [494, 0.066, 0.105],
    ],
    ready: [
      [392, 0, 0.13],
      [587, 0.093, 0.19],
    ],
    cancel: [
      [392, 0, 0.085],
      [294, 0.06, 0.094, 262],
    ],
    error: [
      [233, 0, 0.105, 185],
      [196, 0.115, 0.13, 147],
    ],
    money: [[523, 0, 0.12, 659]],
    alert: [
      [392, 0, 0.18, 494],
      [392, 0.2, 0.2, 494],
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
  // Real-time limits hold at all game speeds. Keep space for orders and alerts
  // even when many units fire together.
  const gap = { light: 0.18, heavy: 0.22, boom: 0.35, money: 1.2, ready: 0.65, alert: 3 };
  const output = () => (enabled ? (level / 100) * 0.2 : 0);
  function unlock() {
    try {
      if (!ac) {
        const Audio =
          typeof wxSoundContext === 'function'
            ? wxSoundContext
            : globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        ac = new Audio();
        limit = ac.createDynamicsCompressor();
        limit.threshold.value = -16;
        limit.knee.value = 8;
        limit.ratio.value = 8;
        limit.attack.value = 0.003;
        limit.release.value = 0.15;
        master = ac.createGain();
        master.gain.value = output();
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
    if (master) master.gain.setTargetAtTime(output(), ac.currentTime, 0.015);
  }
  function setVolume(percent) {
    level = Math.min(100, Math.max(0, Number(percent) || 0));
    if (master) master.gain.setTargetAtTime(output(), ac.currentTime, 0.015);
  }
  function play(name, volume = 1, pan = 0, distance = 0) {
    if (!enabled || !level || !master || ac.state === 'closed' || !(volume > 0)) return;
    const notes = calls[name],
      battle = !notes;
    if (battle && !['light', 'heavy', 'boom'].includes(name)) return;
    const now = ac.currentTime;
    if (now - recent[name] < (gap[name] || 0.13)) return;
    if (battle) {
      // Distance is screen-relative: 0 at the camera, 1 at an edge midpoint.
      if (distance >= 1.2 || now - recent.combat < 0.105) return;
      volume *= 1 - (distance / 1.2) ** 2;
      pan *= 0.7;
    }
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= now) voices.splice(i, 1);
    if (voices.length >= (battle ? 3 : 6) && name !== 'win' && name !== 'lose') return;
    recent[name] = now;
    if (battle) recent.combat = now;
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
      amp.gain.linearRampToValueAtTime(vol, at + (battle ? 0.005 : 0.009));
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
        sound('sine', hz, t, d, e, 0.26);
      }
    } else {
      const pitch = 0.91 + Math.random() * 0.18;
      if (name === 'light') {
        sound('noise', 2200, 0, 0.105, 420, 0.2);
        sound('triangle', 275 * pitch, 0, 0.105, 118, 0.32);
      } else if (name === 'heavy') {
        sound('noise', 1640, 0, 0.2, 240, 0.28);
        sound('sine', 181 * pitch, 0, 0.27, 58, 0.48);
      } else {
        sound('noise', 1450, 0, 0.33, 240, 0.36);
        sound('noise', 690, 0.05, 0.51, 115, 0.43);
        sound('sine', 128 * pitch, 0, 0.48, 41, 0.54);
      }
    }
    voices.push(until);
  }
  return { unlock, enable, setVolume, play };
})();
