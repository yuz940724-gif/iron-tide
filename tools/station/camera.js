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
    if (Number.isFinite(snap.zoom)) tracking.zoom = clamp(snap.zoom, 0.45, 10);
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
  // Taps, group selection, hangar slots and returning to the front all
  // arrive here. A manual expansion stays open until leaving production.
  if (!sessionDrill && drawer && t.watching.length) {
    closeProduction();
    focusBattle = true;
  }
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
  syncTracking();
  const t = tracking;
  let group = t.watching.filter(ownUnit);
  if (!group.length) {
    group = t.army.filter(ownUnit);
    if (!group.length) group = squadUnits(activeSlot);
    if (!group.length) group = run.a.filter((a) => ownUnit(a) && isArmy(a));
    if (!group.length) return announce('还没有部队，先在兵营训练步兵');
    cam.z = t.army.some(ownUnit) ? t.zoom : clamp(app.box.w / 465, 0.55, 0.98);
    choose(group);
    adding = false;
    syncTracking();
    drawer = false;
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
  const rows = group.map((a) => ({ a, x: a.x, y: groundY(a) - flightHeight(a) - (D[a.k].inf ? 14 : 10) }));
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
  if (cam.z > 2.4) return lead;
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
  const top = b.y + (inFocus() ? 0 : app.wide ? 53 : 68),
    usable = Math.max(90, b.h - (inFocus() ? 0 : app.wide ? 62 : 157));
  const defenseView = sessionDrill && !completed && living.length > 1;
  const cx = stationCenter().x,
    cy = top + usable * (defenseView && cam.z < 2 ? 0.59 : 0.52);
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
  const close = cam.z > 2.4;
  const k = snap ? 1 : 1 - Math.exp(-dt * (close ? 18 : 7.2));
  const damp = (delta, pad) => (snap ? delta : Math.sign(delta) * Math.max(0, Math.abs(delta) - pad) * k);
  // At maximum zoom the frame can be only a few aircraft lengths wide.
  // Cap the residual lag as well as smoothing so a turn never outruns it.
  const delta = (error, pad, offset, limit) => {
    const value = damp(error, close ? 3 : pad);
    return close ? clamp(value, error - offset - limit, error - offset + limit) : value;
  };
  cam.x += delta(ex, Math.min(12, b.w * 0.032), t.dx, Math.min(46, b.w * 0.09)) / cam.z;
  cam.y += (2 * delta(ey, Math.min(13, usable * 0.036), t.dy, Math.min(38, usable * 0.07))) / cam.z;
  bounded();
}
// Holding a compact map opens the overview without losing the squad.
// Only a tap or a deliberate drag changes the camera position.
function stationRadarTouch(press, p, end) {
  if (press.r.id === 'radar') {
    const compact = inFocus(),
      distance = dist(press.p, p);
    const still = compact ? !press.scanning && distance < 6 : distance < 12;
    if (end && still && nowMs() - press.at > 450) return panel('map');
    if (compact && !end && still) return;
  }
  press.scanning = true;
  radarTouch(press.r, p, end);
}
function trackGesture(pointerId, phase, p) {
  const press = presses.get(pointerId);
  // A tap in a gap between production cards must not select the unit behind
  // the drawer. Leave an existing map pinch and a drag out of a card alone.
  if (trayBox?.compact && !points.size && !commandRing) {
    if (phase === 'down' && p.x >= trayBox.x && p.y >= trayBox.top && !targetAt(p)) return;
    // Accept a small slip into the gutter, never onto a neighbouring card.
    if (phase === 'up' && !draft && press?.r?.id.startsWith('buy/') && dist(press.p, p) <= 8 && !targetAt(p))
      p = press.p;
  }
  if (dragBuilding(press, p, phase)) {
    if (phase === 'up') presses.delete(pointerId);
    return;
  }
  const radar = press?.r?.id === 'radar' || press?.r?.id === 'overview';
  const business = mode;
  touch({ identifier: pointerId, clientX: p.x, clientY: p.y }, phase);
  if (!run || !tracking) return;
  syncTracking();
  if (radar && press.scanning && (!business || business === 'bomb')) releaseCamera();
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

// The command deck floats on the right in landscape. Share its dimensions
// between the camera, player input and HUD, including on rotation.
function sideDeck(b) {
  // Use the actual safe width, not the phone model or canvas resolution.
  // Two 55-wide cards and their gutter fit even on the smallest battlefield.
  const compact = drawer && b.w < 660;
  const w = Math.round(compact ? Math.max(115, b.w / 4) : clamp(b.w * 0.245, 181, 224));
  return { ...b, w, x: b.x + b.w - w, compact };
}
function homeZoom() {
  const b = app.box;
  return app.wide
    ? clamp(Math.min((b.w - sideDeck(b).w) / 590, (b.h - 62) / 428), 0.45, 0.88)
    : clamp(b.w / 567, 0.53, 0.93);
}
function stationCenter() {
  const b = app.box;
  if (inFocus()) return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return app.wide
    ? { x: b.x + (b.w - sideDeck(b).w - 6) / 2, y: b.y + b.h * 0.56 }
    : { x: b.x + b.w / 2, y: b.y + b.h * 0.5 };
}
function centerStation(a) {
  const c = stationCenter();
  cam.x = a.x + (vw / 2 - c.x) / cam.z;
  cam.y = 2 * (groundY(a) + (vh / 2 - c.y) / cam.z);
}
function inspectUnit() {
  const a = picked().find(ownUnit);
  if (cam.z > 2.4) {
    cam.z = tracking.beforeInspect || 1;
    tracking.beforeInspect = null;
  } else if (a) {
    tracking.beforeInspect = cam.z;
    const d = D[a.k],
      b = app.box;
    const w = app.wide ? b.w - sideDeck(b).w : b.w,
      h = app.wide ? b.h - 70 : b.h - 202;
    const scale = d.inf ? 10 : d.water ? 4 : d.air ? 6.2 : a.k === 'mcv' ? 4.2 : 7.2;
    cam.z = clamp(
      Math.min(
        scale,
        w / (d.inf ? 34 : d.water ? 122 : d.air ? 86 : a.k === 'mcv' ? 106 : 66),
        h / (d.inf ? 36 : d.water ? 90 : d.air ? 65 : a.k === 'mcv' ? 77 : 52),
      ),
      2.6,
      10,
    );
  }
  if (a) returnToAction();
  else bounded();
  hud();
}
function nearSubject(a) {
  return cam.z > 2.4 && sel.has(a.id) && (sel.size === 1 || tracking?.lead === a);
}
function inspectHUD(a) {
  return cam.z > 2.4 && sel.size === 1 && sel.has(a.id) && ownUnit(a) && !mode && !drawer;
}
