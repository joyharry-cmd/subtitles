# 独立简中单段测试版 · 62 个配置

[订阅模块](dist/independent-unified.module) 使用固定提交。与 62 片 COS 测试版共用相同的 64 个脚本，分发地址不同。请单独启用一份。

编译器和原三片输入沿用 ../v2，其余 59 份规范输入位于 inputs。额外资源的目录记录使用 <slug>.config.json。1997 年《泰坦尼克号》按用户提供的 03:14:00 构建，保留 2,103 条字幕的原始时间戳。und 表示原轨语言未知。输入时间轴由给定时长生成，未核实原片清单。

在完整仓库执行 python -X utf8 -B independent/single-62/verify.py 可重新编译并对比提交、订阅和字幕正文。离线验证使用模拟 Master，新增影片尚待真机测试。

## CC-only compatibility

The shared Master script now accepts validated purchase Masters without ordinary subtitle associations. It reuses a valid linked (or unique unlinked) native SUBTITLES group, otherwise creates a deterministic, collision-free group for the affected pathway and associates its regular variants. Masters with no PATHWAY-ID use one common group. Existing CLOSED-CAPTIONS declarations/references (including NONE), audio/video URLs and key tags are retained. Invalid or conflicting associations and unmatched identities still return the native Master. The new path is stateless and performs no extra network requests.

The 62-configuration release is tested with synthetic CC-only, mixed-group, group collision, single/no-path and malformed reference cases, preserving all previously published Playlist and Caption bytes. Titanic's actual purchased Master and device playback are still unverified. The base release remains unchanged.
