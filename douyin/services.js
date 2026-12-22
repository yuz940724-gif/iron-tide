// One player-scoped cloud document. A bad/missing response never authorizes writes.
function validArchive(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const validSettings = (s) =>
    s &&
    [0, 1, 2, 3].includes(s.country) &&
    [0, 1, 2].includes(s.map) &&
    [0, 1, 2].includes(s.diff) &&
    [2, 3, 4].includes(s.size);
  if (data.settings && !validSettings(data.settings)) return false;
  if (data.battle == null) return true;
  const m = data.battle.match;
  return (
    validSettings(m?.opt) &&
    !m.opt.drill &&
    Array.isArray(m.p) &&
    m.p.length >= 2 &&
    Array.isArray(m.a) &&
    m.a.some((a) => a.s === 0 && a.hp > 0) &&
    Number.isFinite(m.time)
  );
}
export function createArchive(host) {
  let state = {},
    full = false,
    pending = null,
    timer = 0,
    writing = false,
    last = -Infinity,
    read = null,
    status = 'loading';
  const queue = () => {
    if (!pending || status !== 'ok' || writing || timer) return;
    const delay = host.assetRoot ? 0 : last + 3100 - Date.now();
    if (delay > 0) {
      timer = setTimeout(() => {
        timer = 0;
        queue();
      }, delay);
      return;
    }
    const next = pending;
    pending = null;
    writing = true;
    last = Date.now();
    Promise.resolve()
      .then(() => host.saveArchive(next))
      .then((r) => {
        if (!r?.ok) {
          console.warn('存档未同步', r?.code, r?.logid);
          throw Error('存档未同步');
        }
      })
      .catch(() => {
        pending = pending || next;
        status = 'retry';
      })
      .finally(() => {
        writing = false;
        queue();
      });
  };
  function load() {
    if (read) return read;
    let deadline;
    const timeout = new Promise((_, reject) => {
      deadline = setTimeout(() => reject(Error('读档超时')), 5000);
    });
    return (read = Promise.race([Promise.resolve().then(() => host.loadArchive()), timeout])
      .then((result) => {
        if (!result?.ok) {
          console.warn('存档不可用', result?.code, result?.logid);
          throw Error('存档不可用');
        }
        const raw = result.text ?? result.data ?? result.archive;
        const incoming = result.exist === false ? {} : typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!validArchive(incoming)) throw Error('存档损坏');
        state = { ...incoming, ...state };
        status = 'ok';
        queue();
      })
      .catch(() => {
        status = 'offline';
      })
      .finally(() => {
        clearTimeout(deadline);
        read = null;
      }));
  }
  const initial = load();
  return {
    initial,
    get full() {
      return full;
    },
    get status() {
      return status;
    },
    get: (k, f) => state[k] ?? f,
    put(k, v) {
      // Never overwrite a previous campaign when the original read has failed.
      if (status === 'loading' || status === 'offline') return false;
      const next = { ...state, [k]: v },
        json = JSON.stringify(next);
      if (encodeURIComponent(json).replace(/%[0-9a-f]{2}/gi, '_').length > 495000) {
        full = true;
        return false;
      }
      if (k === 'battle') full = false;
      state = JSON.parse(json);
      pending = json;
      Promise.resolve().then(queue);
      return true;
    },
    retry() {
      if (status === 'offline') return load();
      if (status === 'retry') {
        status = 'ok';
        queue();
      }
    },
    flush: queue,
  };
}
export function makeAudio() {
  const pool = new Map(),
    last = {};
  let enabled = false,
    score = null,
    music = false;
  function clip(k) {
    const a = new Audio();
    a.src = (k === 'breakwater' ? 'detail/' : '') + 'assets/sound/' + k + '.mp3';
    return a;
  }
  function start(a) {
    try {
      a.play()?.catch?.(() => {});
    } catch (_) {}
  }
  function background(on) {
    music = on;
    if (!on) {
      score?.pause();
      return;
    }
    if (!enabled) return;
    if (!score) {
      score = clip('breakwater');
      score.loop = true;
      score.volume = 0.19;
    }
    start(score);
  }
  return {
    unlock() {
      if (!enabled) {
        enabled = true;
        if (music) background(true);
      }
    },
    play(k, v = 1) {
      if (!enabled || !v) return;
      const time = Date.now(),
        key = ['light', 'heavy', 'boom'].includes(k) ? 'combat' : k;
      if (time - last[key] < (key === 'combat' ? 195 : k === 'money' ? 950 : 130)) return;
      last[key] = time;
      const a = pool.get(k) || clip(k);
      pool.set(k, a);
      a.volume = Math.min(1, Math.max(0, v * (key === 'combat' ? 0.5 : 0.7)));
      try {
        a.currentTime = 0;
      } catch (_) {}
      start(a);
    },
    background,
    stop() {
      for (const a of pool.values()) a.pause();
      background(false);
      enabled = false;
    },
  };
}
