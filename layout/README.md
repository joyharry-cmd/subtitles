# Subtitle Factory · 双方案契约 v1

> **129 对象旧包及两份旧分包不可上传。** [授权预检、两份候选清单与复现步骤](../docs/release-review/README.md)。下文首批包与摘要只用于历史核对。两份冻结版本均无法通过当前发布预检，禁止据此再次公开。离线预演也会拒绝旧包。新版本须逐项人工核实分发权。


以完整 Git 历史、Python 3.11 和 Node 22 工作。一个资源对应一个 slug 和一个 P数字_A数字 标识，按资源匹配，禁止按标题合并。slug 复用 independent/v2/build.py 的 movie_slug，去 iTunes-Movie- 前缀、去点、转小写。新建使用 yyyy-kebab-case，同名不同版本追加 -p数字，必要时再加 -a数字，已有标识冻结。

* replacement 原轨替换。在 movies/iTunes-Movie-*/config.json 维护原配置，沿用 python tools/build.py → shadowrocket/subtitles.module。历史规则引用各自 Git 提交，不能按当前目录猜脚本。
* independent 新增独立简中轨。公共模板 independent/v2/master.in，编译器 independent/v2/build.py。三份基础输入 independent/v2/<slug>.json，增量 independent/single-62/inputs/<slug>.json，额外资源 independent/single-62/<slug>.config.json。python -X utf8 -B independent/single-62/verify.py 在临时目录复编对照 dist/independent-unified.module 和固定脚本。v2 默认三片包不能替代 62 配置包。CC 修复待真机。
* layout/catalog.json 是源文件索引，保留原路径为唯一可编辑来源。python layout/package.py 在独立输出目录装配已发布快照，不能直接发布工作树。后续工厂新批次应另存输入与产物，先锁定脚本提交再固定模块提交。
* COS 对象键 release/v1/<mode>/<模块提交完整40位>/，下设 <mode>.module、common/master.js、common/playlist.js、movies/<slug>/caption.js。公共脚本仅 independent 使用。版本对应冻结模块和依赖清单，任何变化必须新版本。仅替换 script-path，逐字节保留其他内容。各模式单独启用，切换时先停旧模块。回滚选用原订阅或前一已验版本，禁止改写旧键。历史实验继续保留。

## 历史装配和交接（当前快照禁止重新装配分发包）

在完整克隆的仓库根目录执行，COS_ORIGIN 由本机传入现有公开桶的 HTTPS 源站（无尾斜线、路径、签名或查询参数）。工具只接受已核对的原站。使用 Python UTF-8 和 Git 原始 blob，建议关闭 checkout 的自动换行转换。

```sh
python -X utf8 -B layout/package.py --origin "$COS_ORIGIN" --verify old --out ../dual-v1
python -m unittest discover -s tests -p test_dual_layout.py
# 仅在新对象上传后执行
python -X utf8 -B layout/package.py --origin "$COS_ORIGIN" --verify new
```

PowerShell 把 "$COS_ORIGIN" 改为 "$env:COS_ORIGIN"。可追加 --mode replacement 或 --mode independent 分开操作。省略 --verify old 即可离线装配。输出目录必须尚不存在，sources 是仅供本地查阅的完整源文件视图，无论选哪一模式都不上传。objects 是两个隔离版本，upload.json 逐项列出旧键、旧哈希、新键、新哈希和字节数。releases/*.json 固定 Git 脚本和旧 COS 映射，replacement 的 scripts 插入顺序对应原 COS 规则，禁止按键排序。测试用相对路径哈希，实际装配同时检查原始模块完整哈希。

本机发布程序仅遍历 upload.json，校验 objects/<key> 长度和 SHA-256，使用已有授权和服务端禁止覆盖的单对象 PUT。无法保证禁止覆盖时停止。已存在的对象仅在公开 GET 200 且字节一致时跳过，冲突即停。先传脚本并逐个公开 GET 对照，再传对应模块，最后执行 --verify new。失败后按同一清单重跑，禁止递归同步、删除、改 ACL 或改固定订阅。云端工具只有读和本地装配能力。清单不代表已上线。

## 兼容清点

* 固定 release/subtitles.module 现有 63 条原轨规则，脚本位于 release/movies/。GitHub 模块与 COS 规则顺序、换行和部分文件名不同，必须从对应旧订阅还原。实验 release/tests/independent-single-62-cc-4adf1037/independent-unified-cos.module 有 65 条引用，Master 复用两次，共 64 个脚本。两者旧脚本共 127 份均与固定 Git blob 相同。
* 64 个资源中 61 个两种模式共有，E.T. 和 Interstellar 仅原轨，Titanic 仅独立。按配置统计，不能推断实际订阅者、设备启用情况或桶内全部对象。其他实验、历史订阅与 Gitee 镜像保持原状。
* tests/test_dual_layout.py 纳入原 Validate subtitles 工作流，检查 catalog、两份发布清单及仓库非夹具模块的固定 Git 依赖。tests/fixtures/pre-toy.module 为历史测试输入，含外部和浮动引用，禁止纳入上传。完整回归步骤见 ../.github/workflows/validate.yml，建议在一次性工作树执行，原构建器会写本地文件。

## 工厂稳定入口（v1 增量）

从仓库根目录运行，传入已公开、授权、通过 CI 的完整模块提交。无需切换工作树，模块和配置从该提交读取。输出目录须为新目录。命令只装配，不上传。

```sh
python -m layout.publish --mode replacement --commit "$MODULE_SHA" --origin "$COS_ORIGIN" --out ../replacement-package
python -m layout.publish --mode independent --commit "$MODULE_SHA" --module "independent/${BATCH}/dist/independent-unified.module" --origin "$COS_ORIGIN" --out ../independent-package
```

第二条命令先将 BATCH 设为单层小写短横线批次名，缺省 single-62。固定快照的两个 SHA 走原清单，保证旧 COS 顺序和换行不变。新版本按 Git 模块原字节仅替换脚本路径。upload.json 结构不变，old 在快照中为 COS 旧键，在新批次中为同仓库 Git 的 40 位 SHA/路径。只有 objects/<key> 可以分发。

1. 新电影先在授权环境确认发行资源、字幕授权和既有 slug。使用 movies/iTunes-Movie-*/config.json 共享资源记录，避免重复。仅独立版资源也可使用批次目录下 <slug>.config.json，二者不可并存。冻结 catalog.json 仅索引首批，不要为新批次覆盖它。
2. replacement 沿用原构建器和测试，脚本使用原目录的 *_zh.js 或 subtitle.js，响应规则必须包含对应 P数字_A数字，脚本也须包含同一资源。构建器输出中的 main 必须在候选模块中改为实际脚本提交再提交模块。禁止发布漂移引用。
3. independent 使用原编译器和独立批次目录，保留 Master 双规则、Playlist 和逐片 Caption。先提交 dist 下 master.js、playlist.js、<slug>.caption.js，再以同一完整脚本提交固定模块引用，按原 verify.py 的临时复编流程对比。新批次另做测试，保留原 62 包和测试不动。
4. 每个脚本提交必须是模块提交的祖先且模块树中同路径文件字节、类型一致。模块版本须经审查，检查程序不会执行候选提交的脚本，也无法替代授权核查和真机测试。

## 目录检查与发布

* 源文件只在原构建目录维护。catalog.json 及 sources/common/inputs.json 定义首批源文件路径，releases/ 锁定分发依赖。运行 python -m layout.view --export ../sources 创建只供查看的规范视图，python -m layout.view --check ../sources 检查缺失、多余、链接及字节差异。不得编辑视图或把它上传。已装配的双模式目录可直接检查其 sources 子目录。
* tests/test_dual_layout.py 检查源视图及历史依赖，tests/test_publish.py 检查动态装配，tests/test_upload.py 检查上传保护与恢复。三者纳入现有 CI。
* [下载包校验值、本机供应器接口、预演及恢复](UPLOAD.md)。本目录的 upload.py 为可选本机入口，package.py 和 publish.py 始终只读远端。
