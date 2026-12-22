// Build a portrait client without modifying either of the two original targets.
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const fromWX = require('node:module').createRequire(path.resolve(__dirname, '../wx/package.json'));
const { transformSync } = fromWX('esbuild');
const { createCanvas, loadImage } = fromWX('@napi-rs/canvas');
const root = path.resolve(__dirname, '../..'),
  out = path.join(root, 'douyin'),
  game = path.join(root, 'mini/game');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
function put(name, content) {
  const file = path.join(out, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(content)))
    fs.writeFileSync(file, content);
}
function cut(name, from, to) {
  const s = read(name),
    i = from ? s.indexOf(from) : 0,
    j = to ? s.indexOf(to, i + 1) : s.length;
  if (i < 0 || j < i) throw Error(name + ' section not found ' + from + ' .. ' + to);
  return s.slice(i, j);
}
const meta = require(path.join(game, 'manifest.js'));
const maps = meta['art/land/atlas.json'];
// Keep the shared targets unchanged. Fail loudly if their extension points move.
function customize(source, changes) {
  for (const [from, to] of changes) {
    if (source.split(from).length !== 2) throw Error('Station hook needs review: ' + from);
    source = source.replace(from, to);
  }
  return source;
}
const core =
  customize(
    ['rules.js', 'world.js', 'match.js']
      .map(read)
      .join('\n')
      .replaceAll('中国', '苍原')
      .replaceAll('美国', '赤湾')
      .replaceAll('德国', '霜岭')
      .replaceAll('英国', '海隼')
      .replaceAll('国家', '阵营'),
    [
      ['class Match {', 'class SharedMatch {'],
      ['const statPower = (p) => p.out >= p.use;', 'const statPower = (p) => p.out > 0 && p.out >= p.use;'],
      ['step = dt * (ok ? 1 : 0.36);', 'step = dt;'],
      ['if (p.study && p.owned.lab && (p.study.left', 'if (ok && p.study && p.owned.lab && (p.study.left'],
      [
        'if (d.b && this.prerequisite(s, j.k)) continue;',
        `if (needsCapacity(p,j.k)) continue;
      if (!ok && j.k !== 'power') continue;
      if (d.b && this.prerequisite(s, j.k)) continue;`,
      ],
      ['amount = Math.round(a.cargo);', 'amount = Math.round(a.cargo); if (!statPower(p)) return;'],
      [
        'if (d.b && a.repair && p.money',
        "if (d.b && (statPower(p) || a.k === 'power' || a.k === 'hq') && a.repair && p.money",
      ],
      [
        'if (v.turned) a.turned = true;',
        "if (v.turned) a.turned = true; if (k==='power') a.buildCost = completed.cost;",
      ],
      ['(costs(this.p[0].c, a.k) * 0.55', '((a.buildCost ?? costs(this.p[0].c, a.k)) * 0.55'],
      [
        'const owned = { ...p.owned };',
        'const owned = { ...p.owned }; if (!p.out && p.hadPower) owned.power = 1;',
      ],
    ],
  ) +
  '\n' +
  read('tools/station/grid.js');
const exportsList = Array.from(
  new Set([...core.matchAll(/^(?:(?:const|class|function) (\w+)|  (\w+) = )/gm)].map((m) => m[1] || m[2])),
);
const api = vm.runInNewContext(core + '\n;({' + exportsList.join(',') + '})');
const { Match } = api;
const compile = (src) =>
  transformSync(src, {
    format: 'esm',
    target: 'es2019',
    charset: 'utf8',
    legalComments: 'none',
    minifyWhitespace: true,
    treeShaking: true,
  }).code;
function bundle() {
  put(
    'engine.js',
    '// Generated from the shared simulation by tools/station/build.cjs\n' +
      compile(core + '\nexport {' + exportsList.join(',') + '};'),
  );
  put('field.js', 'export const firstField=' + JSON.stringify(maps[0]) + ';\n');
  const icons = Object.keys(vm.runInNewContext(read('icons.js') + '\n;paths'));
  const metadata = {
    ...meta,
    'art/land/manifest.json': [null, null, null],
    'art/land/atlas.json': [null, ...maps.slice(1)],
  };
  put('scenes/metadata.js', 'export default ' + JSON.stringify(metadata) + ';\n');
  const sources = customize(
    [
      'import {' + exportsList.join(',') + '} from "../engine.js";',
      'import {firstField} from "../field.js"; import assetMetadata from "./metadata.js"; assetMetadata["art/land/atlas.json"][0]=firstField;',
      'const iconNames=' + JSON.stringify(icons) + ';',
      'import {canvas as display} from "../surface.js";',
      cut('wechat/platform.js', 'function context(', 'const storage ='),
      cut('wechat/platform.js', 'function drawWrench()', 'const packages ='),
      cut('wechat/platform.js', 'function bitmap(p)', 'function resize()'),
      cut('wechat/platform.js', 'const floatingHud'),
      read('tools/station/platform.js'),
      ...[
        'render.js',
        'models.js',
        'art/land/plans.js',
        'mapguide.js',
        'relief.js',
        'surface.js',
        'tracks.js',
        'orders.js',
        'tactics.js',
        'gestures.js',
        'teams.js',
      ].map(read),
      cut('wechat/hud.js', null, 'function toast()'),
      cut('wechat/mobile.js', null, 'function button('),
      read('tools/station/focus.js'),
      cut('wechat/mobile.js', 'function reopenFacility()', 'function statusStrip('),
      cut('wechat/mobile.js', 'function touchControl('),
      cut('wechat/game.js', 'function inside(', 'function onTouch('),
      read('tools/station/build-touch.js'),
      read('tools/station/camera.js'),
      read('tools/station/portrait.js'),
      read('tools/station/detail.js'),
    ]
      .join('\n')
      .replace(
        'run = new Match(opts, scenes[assetIndex(opts.map, saved)], saved?.match);',
        'run = opts.drill && defense ? defense.match : new Match(opts, scenes[assetIndex(opts.map, saved)], saved?.match);',
      ),
    [
      ['cam.x = a.x;\n    cam.y = 2 * groundY(a);', 'centerStation(a);'],
      // Open on deploy before framing the HQ, so it clears the side panel.
      [
        cut('orders.js', '    zoomTo(typeof floatingHud', '    hud();'),
        '    drawer=true; cam.z=homeZoom(); panTo(m);\n',
      ],
      // In a full match the HQ always opens construction. Completed jobs
      // stay in the queue with manual / automatic site controls available.
      [
        'if (finished) return openPlan(finished);',
        'if (sessionDrill && finished) return openPlan(finished);',
      ],
      [
        cut('wechat/game.js', "    if(id==='radar' && end", '  }\n  if (touchControl('),
        '    return stationRadarTouch(press,p,end);\n',
      ],
      ['bad = previewError(),', 'bad = plan.dragging ? plan.error : previewError(),'],
      ["plan.batch ? '点此定址'", "plan.dragging ? '松手搭建' : plan.batch ? '点此定址'"],
      ['(vh * 2) / H), 3.4);', '(vh * 2) / H), 10);'],
      // Near view keeps the original GPU area ceiling. Spend pixels first
      // on the tracked pose. Peripheral units and shadows share the rest.
      ['modelEconomy ? 3.25 : 6.5', 'modelEconomy ? 6 : 15'],
      ['actors.push({ a, rank });', 'actors.push({ a, rank: rank + (nearSubject(a)?200:0) });'],
      ['tileRef = tile;', 'tileRef = tile; tile.sharp = nearSubject(a);'],
      ['(a, b) => b.h0 - a.h0', '(a,b) => Number(b.sharp)-Number(a.sharp) || b.h0 - a.h0'],
      [
        't.px = t.silhouette ? px * 0.45 : px;',
        't.px = px * (tiles[0].sharp ? t.silhouette ? .21 : t.sharp ? 1 : .34 : t.silhouette ? .45 : 1);',
      ],
      ['if (selected) {', 'if (selected && !inspectHUD(a)) {'],
      [
        "if (selected || a.hp < a.max * 0.99 || (a.s !== 0 && a.k !== 'oil')) {",
        "if (!inspectHUD(a) && (selected || a.hp < a.max * .99 || (a.s !== 0 && a.k !== 'oil'))) {",
      ],
      [
        'if (portable && !detail && repeat',
        'if(inspectHUD(a)||(inFocus() && a.s===0 && !a.mineIssue))continue; if (portable && !detail && repeat',
      ],
    ],
  );
  if (!sources.includes('opts.drill && defense ? defense.match'))
    throw Error('Shared restoreBattle has changed. Check scene handoff.');
  put(
    'scenes/detail.js',
    '// Generated by tools/station/build.cjs — portrait controls, shared battle engine\n' + compile(sources),
  );
}
async function assets() {
  // Atlas only the rotating units needed on the first field. The full fleet,
  // structures, high resolution map and 3D models stay in the detail package.
  const info = meta['art/units/manifest.json'],
    items = {},
    images = {};
  const sides = [
    ['tank', 'heavy', 'rifle', 'flakcar', 'repairvan', 'volley'],
    ['tank', 'heavy', 'rifle', 'rocket'],
  ];
  let y = 0,
    width = 0;
  for (const [s, kinds] of sides.entries())
    for (const k of kinds) {
      const key = k + s,
        m = info[key];
      if (!m) throw Error('Missing sprite ' + key);
      items[key] = { ...m, x: 0, y };
      y += m.h + 2;
      width = Math.max(width, m.n * m.w);
    }
  const sheet = createCanvas(width, y),
    p = sheet.getContext('2d');
  for (const [k, m] of Object.entries(items)) {
    const src = info[k],
      f = src.file;
    const image = (images[f] ||= await loadImage(path.join(game, f)));
    p.drawImage(image, src.x, src.y, src.w * src.n, src.h, 0, m.y, src.w * src.n, src.h);
    delete m.file;
  }
  put('assets/column.png', sheet.toBuffer('image/png'));
  put('sprites.js', 'export const atlas=' + JSON.stringify(items) + ';\n');
  const matrix = new Match({ map: 0, country: 0, enemy: 1, enemies: [1], diff: 0 }, maps[0]);
  const bg = createCanvas(960, 1920),
    g = bg.getContext('2d'),
    x = 1957,
    cy = 6776;
  const tex = await loadImage(path.join(game, 'map3/2.jpg'));
  g.scale(1.25, 1.25);
  g.translate(384 - x, 768 - cy / 2);
  g.drawImage(tex, 0, 2160, 3600, 2160);
  const prop = meta['art/land/props.json'],
    trees = await loadImage(path.join(game, 'scenery/props.png'));
  for (const a of matrix.trees
    .filter((a) => a.prop && Math.abs(a.x - x) < 510 && Math.abs(a.y - cy) < 1940)
    .sort((a, b) => a.y - b.y)) {
    const list = prop[a.prop],
      m = list[Math.floor(a.seed * list.length)],
      z = a.scale / m.scale;
    g.drawImage(trees, m.x, m.y, m.w, m.h, a.x - m.ax * z, a.y / 2 - m.ay * z, m.w * z, m.h * z);
  }
  put('assets/pass.jpg', bg.toBuffer('image/jpeg', 91));
}
(async () => {
  if (!process.argv.includes('--code')) await assets();
  bundle();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
