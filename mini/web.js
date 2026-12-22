// Browser-only preview. Run the exact packaged WeChat entry and assets.
(() => {
  const screen = document.querySelector('canvas'),
    insets = document.querySelector('#insets');
  const events = {},
    fingers = new Map();
  let first = true,
    rotated = false;
  function getWindowInfo() {
    const w = innerWidth,
      h = innerHeight;
    rotated = h > w;
    const width = Math.max(w, h),
      height = Math.min(w, h);
    Object.assign(screen.style, {
      width: width + 'px',
      height: height + 'px',
      left: rotated ? w + 'px' : '0px',
      top: '0px',
      transform: rotated ? 'rotate(90deg)' : 'none',
    });
    const s = getComputedStyle(insets);
    const [l, r, t, b] = ['Left', 'Right', 'Top', 'Bottom'].map((edge) => parseFloat(s['padding' + edge]) || 0);
    return {
      windowWidth: width,
      windowHeight: height,
      pixelRatio: devicePixelRatio,
      safeArea: {
        left: rotated ? t : l,
        right: width - (rotated ? b : r),
        bottom: height - (rotated ? l : b),
        top: rotated ? r : t,
      },
    };
  }
  function forward(e) {
    e.preventDefault();
    const name = e.type.slice(7);
    const p = {
      identifier: e.pointerId,
      clientX: rotated ? e.clientY : e.clientX,
      clientY: rotated ? innerWidth - e.clientX : e.clientY,
    };
    if (name === 'down') {
      if (e.button !== 0) return;
      screen.setPointerCapture(e.pointerId);
    } else if (!fingers.has(e.pointerId)) return;
    if (name === 'cancel' || name === 'up') fingers.delete(e.pointerId);
    else fingers.set(e.pointerId, p);
    events[name]?.({ changedTouches: [p], touches: [...fingers.values()] });
  }
  for (const e of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
    screen.addEventListener(e, forward);
  screen.oncontextmenu = (e) => e.preventDefault();
  addEventListener('resize', () => {
    fingers.clear();
    events.resize?.();
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? events.hide?.() : events.show?.()));
  addEventListener('pagehide', () => events.hide?.());
  addEventListener('pageshow', (e) => {
    if (e.persisted) events.show?.();
  });
  window.module = { exports: {} };
  window.require = (name) => {
    if (name !== './manifest.js') throw Error(name);
    return window.module.exports;
  };
  // Keep the preview tiles in sync with the packaged collision map.
  class PreviewImage extends Image {
    set src(url) {
      super.src = url + '?v=19';
    }
    get src() {
      return super.src;
    }
  }
  const unified = new URLSearchParams(location.search).get('web') === '1';
  const storeKey = (key) => (unified ? key : 'wx-preview-' + key);
  window.wx = {
    getLaunchOptionsSync: () => ({ query: { drill: new URLSearchParams(location.search).get('drill') } }),
    toggleFullScreen: document.fullscreenEnabled
      ? () => {
          const action = document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen();
          action.catch(() => {});
        }
      : null,
    getWindowInfo,
    createCanvas() {
      if (!first) return document.createElement('canvas');
      first = false;
      return screen;
    },
    createImage: () => new PreviewImage(),
    getFileSystemManager: () => ({
      readFile: ({ filePath, success, fail }) =>
        fetch(filePath + '?v=19')
          .then((r) => {
            if (!r.ok) throw Error(filePath);
            return r.arrayBuffer();
          })
          .then((data) => success({ data }), fail),
    }),
    createWebAudioContext: () => new (window.AudioContext || window.webkitAudioContext)(),
    getStorageSync: (key) => localStorage.getItem(storeKey(key)),
    setStorageSync: (key, value) => localStorage.setItem(storeKey(key), value),
    removeStorageSync: (key) => localStorage.removeItem(storeKey(key)),
    // The browser fetches each referenced image itself, via the same relative paths.
    loadSubpackage: ({ success }) => queueMicrotask(success),
    onWindowResize: (fn) => (events.resize = fn),
    onTouchStart: (fn) => (events.down = fn),
    onTouchMove: (fn) => (events.move = fn),
    onTouchEnd: (fn) => (events.up = fn),
    onTouchCancel: (fn) => (events.cancel = fn),
    onHide: (fn) => (events.hide = fn),
    onShow: (fn) => (events.show = fn),
  };
})();
