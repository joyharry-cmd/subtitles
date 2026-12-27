# Subtitle Factory · 双方案契约 v1

以完整 Git 历史、Python 3.11 和 Node 22 工作。一个资源对应一个 slug 和一个 P数字_A数字 标识，按资源匹配，禁止按标题合并。slug 复用 independent/v2/build.py 的 movie_slug，去 iTunes-Movie- 前缀、去点、转小写。新建使用 yyyy-kebab-case，同名不同版本追加 -p数字，必要时再加 -a数字，已有标识冻结。

* replacement 原轨替换。在 movies/iTunes-Movie-*/config.json 维护原配置，沿用 python tools/build.py → shadowrocket/subtitles.module。历史规则引用各自 Git 提交，不能按当前目录猜脚本。
* independent 新增独立简中轨。公共模板 independent/v2/master.in，编译器 independent/v2/build.py。三份基础输入 independent/v2/<slug>.json，增量 independent/single-62/inputs/<slug>.json，额外资源 independent/single-62/<slug>.config.json。python -X utf8 -B independent/single-62/verify.py 在临时目录复编对照 dist/independent-unified.module 和固定脚本。v2 默认三片包不能替代 62 配置包。CC 修复待真机。
* layout/catalog.json 是源文件索引，保留原路径为唯一可编辑来源。python layout/package.py 在独立输出目录装配已发布快照，不能直接发布工作树。后续工厂新批次应另存输入与产物，先锁定脚本提交再固定模块提交。
* COS 对象键 release/v1/<mode>/<模块提交完整40位>/，下设 <mode>.module、common/master.js、common/playlist.js、movies/<slug>/caption.js。公共脚本仅 independent 使用。版本对应冻结模块和依赖清单，任何变化必须新版本。仅替换 script-path，逐字节保留其他内容。各模式单独启用，切换时先停旧模块。回滚选用原订阅或前一已验版本，禁止改写旧键。历史实验继续保留。
