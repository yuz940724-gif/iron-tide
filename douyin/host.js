// Only the stand-alone web preview uses this host. Never included in the platform package.
export function webPreview() {
  const enter = document.querySelector('#enter'),
    back = document.querySelector('#back'),
    label = document.querySelector('#host');
  const storageKey = 'iron-tide-station-preview-v1';
  const query = new URLSearchParams(location.search);
  const skirmish = query.get('play') === 'skirmish';
  let scene = skirmish || query.get('scene') === 'detail' ? 'detail' : 'feed';
  let layout,
    life,
    ready = false;
  function controls() {
    document.body.dataset.scene = scene;
    enter.hidden = !ready || scene !== 'feed';
    back.hidden = !ready || scene !== 'detail';
    label.textContent = scene === 'feed' ? '抖音小站  /  网页试玩' : '详情页试玩';
  }
  function snapshot() {
    const screen = document.getElementById('surface');
    const w = screen.clientWidth,
      h = screen.clientHeight,
      compact = h < 620;
    const insets = getComputedStyle(document.querySelector('#insets'));
    const pad = (e) => parseFloat(insets.getPropertyValue('padding-' + e)) || 0;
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
  addEventListener('resize', () => layout?.(snapshot()));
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
