// Track a living selection, separately remembering the last fighting group.
// Coordinates below use projected ground height so ridge crossings and takeoff
// don't make a unit drift away from the center of the playable rectangle.
let tracking;
function resetTracking(saved) {
  tracking = {
    selection: null,
    watching: [],
    army: [],
    zoom: cam.z,
    locked: false,
    lead: null,
    last: null,
    dx: 0,
    dy: 0,
  };
  const snap = saved?.stationView;
  if (snap) {
    const ids = new Set(Array.isArray(snap.ids) ? snap.ids : []);
    tracking.army = run.a.filter((a) => ownUnit(a) && isArmy(a) && ids.has(a.id));
    if (Number.isFinite(snap.zoom)) tracking.zoom = clamp(snap.zoom, 0.45, 3.4);
  }
  syncTracking();
  if (snap?.free) releaseCamera();
}
function cameraSave() {
  return { ids: tracking.army.filter(ownUnit).map((a) => a.id), zoom: tracking.zoom, free: !tracking.locked };
}
function syncTracking() {
  const t = tracking;
  if (!t || t.selection === sel) return;
  t.selection = sel;
  t.watching = picked().filter(ownUnit);
  t.locked = !!t.watching.length;
  t.lead = t.last = null;
  t.dx = t.dy = 0;
  if (t.watching.some(isArmy)) {
    t.army = t.watching.slice();
    t.zoom = cam.z;
  }
}
function releaseCamera() {
  if (!tracking) return;
  tracking.locked = false;
  tracking.last = null;
  tracking.dx = tracking.dy = 0;
}
function recallable() {
  const t = tracking;
  return t.army.some(ownUnit) || run.a.some((a) => ownUnit(a) && isArmy(a));
}
function returnToAction() {
  const t = tracking;
  let group = t.watching.filter(ownUnit);
  if (!group.length) {
    group = t.army.filter(ownUnit);
    if (!group.length) group = squadUnits(activeSlot);
    if (!group.length) group = run.a.filter((a) => ownUnit(a) && isArmy(a));
    if (!group.length) return announce('还没有部队，先在兵营训练步兵');
    cam.z = t.army.some(ownUnit) ? t.zoom : clamp(app.box.w / 465, 0.55, 0.98);
    choose(group);
    drawer = false;
    adding = false;
    syncTracking();
  }
  t.locked = true;
  t.last = null;
  t.dx = t.dy = 0;
  moveCamera(0, true);
  lastFog = lastMini = -100;
  hud();
}
// Use a real unit as the anchor when a squad splits. A medoid keeps the
// camera off empty terrain between a convoy, stragglers and distant aircraft.
function focusOf(group, t) {
  const rows = group.map((a) => ({ a, x: a.x, y: groundY(a) - flightHeight(a) - 10 }));
  if (rows.length === 1) {
    t.lead = rows[0].a;
    return rows[0];
  }
  const middle = Math.floor(rows.length / 2);
  const x = rows.map((p) => p.x).sort((a, b) => a - b)[middle];
  const y = rows.map((p) => p.y).sort((a, b) => a - b)[middle];
  let lead = null,
    best = Infinity;
  for (const p of rows) {
    const d = Math.hypot(p.x - x, p.y - y) + (p.a === t.lead ? -45 : 0);
    if (d < best) {
      lead = p;
      best = d;
    }
  }
  t.lead = lead.a;
  const rx = (app.box.w * 0.68) / cam.z,
    ry = Math.max(100, (app.box.h - 186) * 0.7) / cam.z;
  let n = 0,
    sx = 0,
    sy = 0;
  for (const p of rows) {
    if (Math.abs(p.x - lead.x) > rx || Math.abs(p.y - lead.y) > ry) continue;
    n++;
    sx += p.x;
    sy += p.y;
  }
  return { x: sx / n, y: sy / n };
}
function moveCamera(dt, snap = false) {
  syncTracking();
  const t = tracking;
  if (!t.locked) return;
  if (
    !snap &&
    (sheet ||
      paused ||
      commandPause ||
      mode ||
      drawer ||
      commandRing ||
      points.size ||
      presses.size ||
      aimDrag ||
      !dt)
  ) {
    t.last = null;
    return;
  }
  const living = t.watching.filter(ownUnit);
  if (!living.length) {
    releaseCamera();
    return;
  }
  if (living.some(isArmy)) t.zoom = cam.z;
  const { x, y } = focusOf(living, t),
    b = app.box;
  const top = b.y + 80,
    usable = Math.max(90, b.h - 190);
  const defenseView = sessionDrill && !completed && living.length > 1;
  const cx = b.x + b.w / 2,
    cy = top + usable * (defenseView ? 0.59 : 0.52);
  // Look a little ahead along the actual route. A dead zone filters idle
  // motion; frame time controls damping rather than the phone's refresh rate.
  const smooth = 1 - Math.exp(-dt * 5);
  if (t.last && Math.hypot(x - t.last.x, y - t.last.y) < 55) {
    const look = (0.38 * cam.z) / Math.max(dt, 0.016);
    t.dx += (clamp((x - t.last.x) * look, -b.w * 0.11, b.w * 0.11) - t.dx) * smooth;
    t.dy += (clamp((y - t.last.y) * look, -usable * 0.1, usable * 0.1) - t.dy) * smooth;
  } else {
    t.dx = t.dy = 0;
  }
  t.last = { x, y };
  const ex = (x - cam.x) * cam.z + vw / 2 - cx + t.dx;
  const ey = (y - cam.y * 0.5) * cam.z + vh / 2 - cy + t.dy;
  const k = snap ? 1 : 1 - Math.exp(-dt * 7.2);
  const damp = (delta, pad) => (snap ? delta : Math.sign(delta) * Math.max(0, Math.abs(delta) - pad) * k);
  cam.x += damp(ex, Math.min(12, b.w * 0.032)) / cam.z;
  cam.y += (2 * damp(ey, Math.min(13, usable * 0.036))) / cam.z;
  bounded();
}
function trackGesture(pointerId, phase, p) {
  const press = presses.get(pointerId);
  const radar = press?.r?.id === 'radar' || press?.r?.id === 'overview';
  const business = mode;
  touch({ identifier: pointerId, clientX: p.x, clientY: p.y }, phase);
  if (!run || !tracking) return;
  syncTracking();
  if (radar && (!business || business === 'bomb')) releaseCamera();
  if (
    phase === 'move' &&
    held?.drag &&
    !held.path &&
    !held.select &&
    !held.placing &&
    !['attack', 'bomb', 'patrol'].includes(business)
  )
    releaseCamera();
  if (pinch && tracking.watching.some((a) => ownUnit(a) && isArmy(a))) tracking.zoom = cam.z;
  // Confirming a distant air strike should return to the aircraft. While
  // aiming or placing buildings the camera never interferes with the gesture.
  if (phase === 'up' && radar && ['march', 'patrol'].includes(business) && !mode) returnToAction();
}
