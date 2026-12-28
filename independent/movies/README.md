# 独立轨逐片目录

现有成品目录沿用 replacement 相同命名：`iTunes-Movie-YYYY-Title/title_zh.js`。同年同片的不同资源使用与原轨一致的资源后缀，不合并内容。现有脚本仅迁移位置，逐字节保留。

用于编译新电影的原始输入仍放在仓库外工作区，避免把原始字幕、会话信息或未审查材料提交到仓库。每片按 `movies/YYYY-title/config.json` 与同目录 `input.json` 配对；配置包含 resource（P数字_A数字）、language、enabled、publish_authorized 与 rights_evidence。输入含 slug、program、asset、language、segment、timeline、captions，合成示例见 [test_modes.py](../../tests/test_modes.py)。仅在已获许可后走[批次审核](../../tools/layout/README.md)。正式发布仍须单独核实逐片授权与版本，现有成品为实验版。
