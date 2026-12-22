// Only the stand-alone web preview uses this host. Never included in the platform package.
export function webPreview() {
  const enter = document.querySelector('#enter'),
    back = document.querySelector('#back'),
    turn = document.querySelector('#turn'),
    label = document.querySelector('#host');
  const storageKey = 'iron-tide-station-preview-v1';
  const query = new URLSearchParams(location.search);
  const canvasTrial = query.get('view') === 'canvas';
  const skirmish = query.get('play') === 'skirmish';
  let scene = skirmish || query.get('scene') === 'detail' ? 'detail' : 'feed';
  let layout,
    life,
    ready = false;
  // The web shell alone can turn a portrait viewport into a landscape
  // play surface. Both this file and the CSS are left out of the SDK build.
  let battle = false,
    preferWide = null,
    turned = false;
  function size() {
    const { style, classList } = document.body;
    const portrait = innerHeight > innerWidth;
    const prefer = battle && (preferWide ?? query.get('view') !== 'portrait');
    turned = scene === 'detail' && portrait && prefer;
    const wide =
      turned ||
      (innerWidth > innerHeight &&
        (prefer ||
          query.get('view') === 'landscape' ||
          innerHeight <= 590 ||
          matchMedia('(pointer:coarse)').matches));
    classList.toggle('wide', wide);
    classList.toggle('turned', turned);
    const width = turned ? innerHeight : innerWidth,
      height = turned ? innerWidth : innerHeight;
    const scale = Math.min(1, height / 304, width / 568);
    style.setProperty('--fit', Math.min(1, innerHeight / 640, innerWidth / 360));
    style.setProperty('--wide-scale', scale);
    style.setProperty('--wide-width', width / scale + 'px');
    style.setProperty('--wide-height', height / scale + 'px');
    style.setProperty('--physical-width', innerWidth + 'px');
    turn.hidden = !battle || scene !== 'detail' || !portrait;
    turn.textContent = turned ? '竖屏' : '横屏';
  }
  function reflow() {
    size();
    layout?.(snapshot());
  }
  function setBattleView(on, direct = false) {
    if (on && !battle && direct) preferWide = query.get('view') === 'landscape';
    if (!on) preferWide = null;
    battle = on;
    reflow();
  }
  function controls() {
    size();
    document.body.dataset.scene = scene;
    enter.hidden = !ready || scene !== 'feed';
    back.hidden = !ready || scene !== 'detail';
    label.textContent =
      scene === 'feed' ? '抖音小站  /  网页试玩' : canvasTrial ? '小站竖屏模拟' : '详情页试玩';
  }
  function snapshot() {
    const screen = document.getElementById('surface');
    const w = screen.clientWidth,
      h = screen.clientHeight,
      compact = h < 620;
    const insets = getComputedStyle(document.querySelector('#insets'));
    const physical = turned ? { left: 'top', top: 'right', right: 'bottom', bottom: 'left' } : null;
    const pad = (e) => parseFloat(insets.getPropertyValue('padding-' + (physical?.[e] || e))) || 0;
    const wide = scene === 'detail' && w > h;
    const top = pad('top') + (wide ? 8 : scene === 'feed' ? 44 : 58);
    const left = wide ? pad('left') + 56 : Math.max(12, pad('left') + 6),
      right = w - Math.max(pad('right') + 6, wide ? 8 : scene === 'detail' ? 14 : 16);
    const bottom = h - pad('bottom') - (wide ? 8 : scene === 'feed' ? (compact ? 76 : 94) : 14);
    return {
      safeArea: { left, right, top, bottom, width: right - left, height: bottom - top },
      avoidAreas: [],
    };
  }
  function switchTo(next) {
    scene = next;
    controls();
    layout?.(snapshot());
    life?.({ type: 'scene', scene, visible: !document.hidden });
  }
  enter.onclick = () => switchTo('detail');
  back.onclick = () => switchTo('feed');
  turn.onclick = () => {
    preferWide = !turned;
    reflow();
  };
  addEventListener('resize', reflow);
  document.addEventListener('visibilitychange', () =>
    life?.({ type: document.hidden ? 'hide' : 'show', scene, visible: !document.hidden }),
  );
  addEventListener('pagehide', () => life?.({ type: 'hide', scene, visible: false }));
  addEventListener('pageshow', (e) => {
    if (e.persisted) life?.({ type: 'show', scene, visible: true });
  });
  controls();
  return {
    skirmish,
    canvasTrial,
    setBattleView,
    viewPoint(e, r) {
      const x = e.clientX - r.left,
        y = e.clientY - r.top;
      return turned ? { x: y / r.height, y: 1 - x / r.width } : { x: x / r.width, y: y / r.height };
    },
    assetRoot: '../mini/game/',
    deferFeedReady() {
      return () => {
        ready = true;
        controls();
      };
    },
    onLifecycleChange(fn) {
      life = fn;
      fn({ type: 'init', scene, visible: !document.hidden });
    },
    watchSafeArea(fn) {
      layout = fn;
      fn(snapshot());
      return {
        unsubscribe() {
          layout = null;
        },
      };
    },
    getSafeArea: snapshot,
    refreshSafeArea: () => layout?.(snapshot()),
    loadArchive: async () => {
      const text = localStorage.getItem(storageKey);
      return { ok: true, exist: !!text, text, data: text };
    },
    saveArchive: async (text) => {
      localStorage.setItem(storageKey, text);
      return { ok: true };
    },
  };
}
