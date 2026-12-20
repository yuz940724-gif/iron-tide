'use strict';
// The same linework feeds the overview on both platforms. A route is a
// suggested approach, never a prescribed lane for the pathfinder.
let showGuide = true;
function paintGuide(g, index, x, y, width, height, players, preview = false) {
  const guide = atlasPlans[index];
  g.save();
  g.translate(x, y);
  g.scale(width / 1254, height / 1254);
  g.lineJoin = g.lineCap = 'round';
  function trace(d) {
    const tokens = d.match(/[MLCQT]|-?[0-9.]+/g);
    let j = 0,
      px,
      py,
      cx,
      cy;
    const number = () => Number(tokens[j++]);
    while (j < tokens.length) {
      const cmd = tokens[j++];
      switch (cmd) {
        case 'M':
          g.moveTo((px = number()), (py = number()));
          break;
        case 'L':
          g.lineTo((px = number()), (py = number()));
          break;
        case 'C':
          g.bezierCurveTo(number(), number(), number(), number(), (px = number()), (py = number()));
          break;
        case 'Q':
          g.quadraticCurveTo((cx = number()), (cy = number()), (px = number()), (py = number()));
          break;
        case 'T':
          g.quadraticCurveTo((cx = 2 * px - cx), (cy = 2 * py - cy), (px = number()), (py = number()));
          break;
        default:
          throw Error('Unknown route ' + cmd);
      }
    }
  }
  for (const [type, tint, dash] of [
    ['land', '#fff4cf', []],
    ['side', '#ffbe5b', [15, 16]],
    ['sea', '#6ff9ff', [28, 16]],
  ]) {
    if (!guide.paths[type]) continue;
    g.beginPath();
    for (const route of guide.paths[type]) trace(route);
    g.setLineDash(dash);
    g.strokeStyle = '#0a151bbb';
    g.lineWidth = 10;
    g.stroke();
    g.strokeStyle = tint;
    g.lineWidth = 5;
    g.stroke();
  }
  g.setLineDash([]);
  const pin = (p, tint, diamond) => {
    g.save();
    g.translate(p[0], p[1]);
    g.strokeStyle = '#0a161e';
    g.lineWidth = 7;
    g.fillStyle = tint;
    g.beginPath();
    if (diamond) {
      g.rotate(Math.PI / 4);
      g.rect(-14, -14, 28, 28);
    } else g.arc(0, 0, 16, 0, Math.PI * 2);
    g.stroke();
    g.fill();
    g.restore();
  };
  if (preview) {
    guide.local.slice(0, players).forEach((p) => pin(p, '#ffcf58', true));
    guide.wells.forEach((p) => pin(p, '#fff', true));
  }
  // Only static map features are public. Enemy tracking still goes through fog.
  for (const [j, p] of guide.crystal.entries()) {
    if (
      !preview &&
      !run.ores.some(
        (o) =>
          o.gem && o.q > 0 && Math.abs(o.x - (W * p[0]) / 1254) < 200 && Math.abs(o.y - (H * p[1]) / 1254) < 200
      )
    )
      continue;
    pin(p, '#36ceff', true);
  }
  guide.dock.forEach((p) => pin(p, '#54f9f1', false));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 40px sans-serif';
  for (const [u, v, label] of guide.labels) {
    const w = label.length * 41 + 24;
    g.fillStyle = '#091820da';
    g.fillRect(u - w / 2, v - 27, w, 54);
    g.fillStyle = '#fffceb';
    g.fillText(label, u, v + 1);
  }
  g.restore();
}
