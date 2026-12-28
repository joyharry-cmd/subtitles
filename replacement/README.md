# replacement · 原轨替换

公共编译器在 common/build.py。仓库根目录运行 `python tools/build.py`，保留旧命令与导入。逐片配置与脚本位于 [movies](movies/) 下的 iTunes-Movie-YYYY-Title/config.json 及同目录脚本，旧固定提交中的 URL 保持有效。请勿复制另一套源文件。

[正式模块](../shadowrocket/subtitles.module) 每条规则引用同仓库完整提交。新增电影须单独审核来源与分发权，先验证脚本再固定引用，检查模块差异。常规离线构建不表示允许分发，--publish 也仅为本地检查。跨版本分发另走[预检](../tools/layout/README.md)。
