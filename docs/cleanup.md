# 主分支整理清单

基线 807ad773b2dd4561adb071ed105a7cf8a04afb42，对照实验分支 e8c5a83e62f388b748722c759df5e1c7ce3b48f1。只移植公共实现、元数据与测试，不接入实验分支历史。基线正式模块 63 条引用与逐片配置均保留。

主分支无可确认的废弃订阅或孤立脚本可删除。tests/fixtures/pre-toy.module 改名为 tests/fixtures/pre-toy.module.txt，仍由 tests/toy_story_runtime.cjs 使用。旧远程部署说明移至 archive/et-deployment.md。

## 未引入的旧试验文件（8 个模块、14 个脚本）

下列文件仅在对照分支新增，正式模块和配置不依赖它们。未删除历史分支或远程对象。

~~~
experiments/coco-store-dual-r2.js
experiments/coco-store-dual-r2.module
experiments/coco-store-dual-r21.js
experiments/coco-store-dual-r21.module
experiments/coco_zh_track.js
experiments/coco_zh_track.module
movies/iTunes-Movie-1995-Braveheart/braveheart_zh_track.js
movies/iTunes-Movie-1995-Braveheart/braveheart_zh_track_v1.js
movies/iTunes-Movie-2016-Finding-Dory/finding-dory_zh_track.js
movies/iTunes-Movie-2016-Finding-Dory/finding-dory_zh_track_v1.js
movies/iTunes-Movie-2017-Coco/coco_zh_track.js
movies/iTunes-Movie-2022-The-Menu/the-menu_zh_track.js
movies/iTunes-Movie-2022-The-Menu/the-menu_zh_track_v1.js
movies/itunes_zh_playlist.js
movies/itunes_zh_track.js
movies/itunes_zh_tracks.js
movies/itunes_zh_tracks_v1.js
shadowrocket/subtitles-coco-track.module
shadowrocket/subtitles-independent-movies-v1.module
shadowrocket/subtitles-independent-movies.module
shadowrocket/subtitles-independent.module （旧试验版本；同名路径现用于 62 配置版本）
shadowrocket/subtitles-unified.module
~~~

## 两个实验批次的保留位置

- independent/v2/dist/independent-unified.module
- shadowrocket/subtitles-independent.module（main 模块入口；固定提交的原始路径保留）

逐片输入与原验证工具留在原分支，不作为废弃文件删除。按维护者后续要求，single-62 的既有 64 个脚本原样归档到 main 原目录，1 个模块入口移至 shadowrocket/subtitles-independent.module；v2 实验批次未引入。归档不改变授权审核和固定引用，不开启新的正式分发。旧正式订阅不切换。若需回退本次合并，在新分支对合并提交执行 git revert -m 1，复核工作树与镜像条件后普通合入，禁止强推。回退时保留镜像跳过保护，避免触发同步。

## 顶层目录归并

- movies/ → replacement/movies/；旧的固定提交路径继续有效，工作树中的原轨数据无损移动。
- layout/ → tools/layout/，命令更新为 python -m tools.layout.*。
- examples/ → docs/examples/。
- 两个 Shadowrocket 模块路径与内容保持不变。
- 已安装的字幕工厂旧版仍使用根目录 movies/，需后续适配后才能在新 main 上新增/识别原轨电影；无需改动现有订阅。

## 独立轨成品目录统一

- 主分支移除 independent/single-62/，62 个 Caption 放入 independent/movies/iTunes-Movie-YYYY-Title/title_zh.js，61 个完全沿用原轨资源对应目录与脚本名；Titanic 独立按同规范命名。
- Master 和 Playlist 迁至 independent/common/，所有 64 份脚本 blob 不变。模块入口和规则不变，仅更新固定脚本路径。
- 原实验固定提交 4adf1037、bc7c15ae 保留，旧固定链接继续可用。保持实验状态，不切换其他订阅或上传 COS。
