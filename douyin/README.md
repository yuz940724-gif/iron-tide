# 钢铁潮汐 · 松岭防线

这是抖音小站的竖屏 H5 源码，包含独立网页试玩入口。正式模板和 SDK 需要已获权限的账号。网页里的「进入战场」和「返回」模拟宿主切换，仅用于试玩。正式工程会去掉网页外框、预览按钮和本地存储适配器。

## 试玩

- [直接开完整对战](https://yuz940724-gif.github.io/iron-tide/douyin/?v=2&play=skirmish) 或 [先玩松岭防线](https://yuz940724-gif.github.io/iron-tide/douyin/?v=2)。直达参数仅用于浏览器试玩。
- 推荐页选重装坚守、两翼包抄或火力压制。可以随时换阵，镜头会跟着交火位置移动。进入战场会保留兵力、损伤和波次。顶部可直接选「完整对战」，有存档时可选「继续上局」。
- 点兵选中，点空地推进，点敌人集火。镜头默认跟随所选单位。拖动地图或点雷达可以自由观察，点「跟随」回到所选单位。双指缩放，长按单位打开指令轮盘，长按空地框选。
- 打完整对战时，点「推进」后可点全图指定地点，也能点对手名称向其基地推进。点「基地」处理生产，点「回前线」找回同一队和原来的缩放比例。「指令」里可选全军、编队、驻守或撤回。打开时战斗暂停。
- 从基地车开局，先建电站，再建矿厂和兵营。排队后点「自动选址」一次安排未选址的建筑，也可手动放置和调整。长按生产卡撤单。
- 遭遇战单独存档。推荐页防守只保留本次会话。浏览器存档只在当前设备的同一浏览器中有效。抖音端通过 dy 存读档，首次读取失败或内容损坏时锁定写入，回前台重试。

## 使用独立源码包

在解压后的目录运行以下命令，再访问 [本机预览](http://127.0.0.1:8088/)。请使用 HTTP 打开，双击 HTML 无法加载 ES 模块。无需安装 npm 依赖或另找游戏素材。

```sh
python3 -m http.server 8088 --bind 127.0.0.1 --directory h5
```

## 生成正式工程

具备小站资格、已登录官方工具后，在独立源码包根目录执行以下命令。脚本使用 Node.js 20 或更高版本，调用本机的 douyin-interact-bridge-cli 生成官方 Canvas 2D 模板，取出入口、配置、字体和 SDK，再把自有场景及素材放进独立的 station 目录。可通过 DOUYIN_CLI 指定工具位置。

```sh
node prepare.cjs --check
```

已有官方模板时可改用 `node prepare.cjs --template /path/to/canvas-template --check`。如需打包可在检查通过后运行 `douyin-interact-bridge-cli pack station --json`。所有命令均不上传、不发布。保留生成的 station 用于后续检查，脚本不会覆盖它。

提交前需在官方预览和真机中验证推荐与详情来回切换、详情冷启动、宿主边缘手势、云存档、音频、模型兼容性和包体。若设备不支持近景 WebGL，战场沿用预渲染单位图。浏览器测试无法代替这些验收。请勿将本源码压缩包直接投稿。

## 在完整仓库里开发

完整仓库根目录使用 `python3 -m http.server 18644 --bind 127.0.0.1`，访问 `/douyin/`。原网页版与微信项目分别保留在根目录和 `mini/`。网页版小站读取同仓库的静态图片及模型。导出时会复制这些文件，独立源码包不依赖外部游戏站点。

- `node tools/station/build.cjs` 从共享引擎和触屏控制生成场景及首屏图集，加 `--code` 只更新代码。生成器依赖 tools/wx 中的 npm 依赖。
- `node tools/station/audio.cjs` 在开发阶段用 Chrome 和 ffmpeg 烘焙 44.1 kHz MP3。音频已随源码提供。
- `node tests/station-sim.mjs` 检查波次和存档保护。安装 playwright-core 和 Chrome 后，`node tests/station.cjs` 在本地 HTTP 服务上验证跨场景和触控，`node tests/station-layout.cjs` 检查安全区、两种像素密度及前后台切换。`node tests/station-camera.cjs` 覆盖行军、手势接管、回基地、续战和自动选址。
- `node tools/station/export.cjs ../station-source` 导出到仓库外的新目录。导出的 h5 目录可独立运行，prepare.cjs 只在导出副本中执行。
