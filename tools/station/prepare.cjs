'use strict';
// Run from the portable project. Requires an authorized Canvas 2D template.
// This command never logs in, installs anything, uploads or publishes.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { execFileSync } = require('node:child_process');
const h5 = path.join(__dirname, 'h5');
const cli = process.env.DOUYIN_CLI || 'douyin-interact-bridge-cli';
const args = process.argv.slice(2);
function execute(...params) {
  execFileSync(cli, [...params, '--json'], { stdio: 'inherit' });
}
const read = (p) => fs.readFileSync(p, 'utf8');
function prepare() {
  if (!fs.existsSync(path.join(h5, 'scenes/detail.js'))) throw Error('请在导出目录运行 prepare.cjs');
  const trial = args.includes('--rotation-test');
  const name = trial ? 'station-rotation-test' : 'station';
  const out = path.resolve(__dirname, name);
  if (fs.existsSync(out)) throw Error(name + ' 已存在。请保留原目录并使用新的导出副本。');
  let ref;
  const flag = args.indexOf('--template');
  if (flag >= 0) {
    if (!args[flag + 1]) throw Error('请提供官方 Canvas 2D 模板路径');
    ref = path.resolve(args[flag + 1]);
  } else {
    ref = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iron-tide-ref-')), 'canvas');
    execute('template', ref, '--engine', 'canvas', '--name', '钢铁潮汐');
  }
  const sdk = 'douyin-interact-bridge-sdk.js';
  const shell = read(path.join(ref, 'index.html'));
  const manifest = JSON.parse(read(path.join(ref, 'openplay.json')));
  if (
    !fs.existsSync(path.join(ref, sdk)) ||
    !shell.includes(sdk) ||
    shell.indexOf('main.js') < shell.indexOf(sdk) ||
    manifest.detailEntry?.replace(/^\.\//, '') !== 'scenes/detail.js'
  )
    throw Error('官方模板入口与当前版本不一致，请核对 SDK 和 detailEntry');
  const copy = (from, file) =>
    fs.cpSync(path.join(from, file), path.join(out, file), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  fs.mkdirSync(out);
  for (const f of [
    'index.html',
    'openplay.json',
    sdk,
    '.dy/dy.d.ts',
    'fonts',
    'pointer-coordinates.js',
    '.gitignore',
  ]) {
    if (fs.existsSync(path.join(ref, f))) copy(ref, f);
  }
  for (const f of fs.readdirSync(h5)) {
    if (['host.js', 'index.html', 'openplay.json'].includes(f)) continue;
    copy(h5, f);
  }
  if (trial) {
    fs.writeFileSync(
      path.join(out, 'view-options.js'),
      '// Local on-device test only.\nexport const testCanvasRotation = true;\n',
    );
    console.log('画面旋转测试工程，仅供预览，正式版仍按竖屏制作。');
  }
  console.log('已生成独立小站工程', out);
  if (args.includes('--check') || args.includes('--pack')) execute('check', out);
  if (args.includes('--pack')) execute('pack', out);
}
try {
  prepare();
} catch (e) {
  console.error(e.message);
  process.exitCode = e.status || 1;
}
