# 双模式发布契约 v1

模式为 replacement 或 independent。slug 取四位年份与小写 ASCII 字母数字词，以单连字符连接，历史文件夹去掉 iTunes-Movie- 前缀与句点再小写。公共脚本与逐片脚本分开。每个资源只能对应一个 slug，规则引用同仓库的完整 40 位脚本提交。模块提交另行固定，不能使用浮动分支。

- replacement 使用 shadowrocket/subtitles.module 与 replacement/movies/iTunes-Movie-*/config.json。历史提交仍兼容 movies/；脚本固定旧路径只在迁移后的 blob 完全一致时复用。
- independent 使用 independent/<batch>/dist/independent-unified.module，脚本为同目录 master.js、playlist.js、<slug>.caption.js。配置取既有电影配置或批次目录中的 <slug>.config.json，两者必须唯一。预览目录不参与发布。主分支已有实验成品迁至 independent/common 与 independent/movies，入口为 shadowrocket/subtitles-independent.module；仍未审核，不能作为正式发布输入。
- 版本目录为 release/v1/<mode>/<完整模块提交>/，入口为 <mode>.module，逐片文件为 movies/<slug>/caption.js，独立轨另有 common/master.js 与 common/playlist.js。

在可信完整克隆执行。以下变量由维护者设置，OUT 指向仓库外新目录，MODULE 为上面的仓库相对路径。

    python -m tools.layout.preflight --mode "$MODE" --commit "$SHA" --module "$MODULE" --out "$OUT"

查看 OUT/模式/审计摘要/audit.json。未授权、空证据、占位或未审核会阻止生成候选。可重复使用 --exclude SLUG 做规划。候选仅是元数据，不能上传。按审核结果另建仅含获准资源的模块及脚本，重新运行不带排除项的预检。声明本身不能证明版权，需人工检查许可范围、期限与实际内容。

旧 129 对象包与两个旧分包均禁止上传。releases/ 仅存历史版本与哈希映射。新版本通过人工审核后才可离线装配：

    python -m tools.layout.publish --mode "$MODE" --commit "$SHA" --module "$MODULE" --origin "$ORIGIN" --out "$PACKAGE"

参见[复核与恢复](UPLOAD.md)。CI 不调用实际上传。若需阻止本次自动镜像，在 main 提交标题包含 [no-gitee]，后续自动镜像仍会带上祖先历史，因此未经审核的内容不能提交到 main。
