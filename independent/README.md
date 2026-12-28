# independent · 新增独立简中轨

与 replacement 使用相同的电影目录和脚本命名规范：

- `common/master.js`、`common/playlist.js`：已有 CC 兼容版的公共运行脚本；`master.in` 与 build.py 为本地预览生成器。
- `movies/iTunes-Movie-YYYY-Title/title_zh.js`：每部电影的字幕脚本。与原轨有相同资源的 61 份脚本精确沿用原轨版文件夹及文件名；《泰坦尼克号》按同一规范命名为 iTunes-Movie-1997-Titanic/titanic_zh.js。A.I. 不同购买资源单独保存。
- [订阅模块](../shadowrocket/subtitles-independent.module) 固定引用本次目录迁移提交。所有脚本字节保持与原公开实验版本一致，历史固定链接仍可使用。

历史实验成品原版：4adf10378780e2fc981dddc2d545b0444a8d180e（旧 single-62 目录只存于历史提交）。未通过逐片发布审核，仍为实验版本。购买版和真机播放待验收，不切换原轨订阅。

本地输入按 [movies/README.md](movies/README.md) 说明存放于仓库外工作区，使用合成测试及本地预览：

    python -m unittest discover -s tests -p test_modes.py
    python independent/common/build.py --inputs <工作区>/movies --out <新建预览目录>
