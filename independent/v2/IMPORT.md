# 一次导入多个独立简中轨候选

在实验分支的完整仓库副本中运行。只需要 Python 3.11+ 和 Node，导入和测试均离线。不要把缓存、日志、数据库或原始 M3U8 放到 Git 工作区。直接使用维护者已有的已授权、已去敏购买版导出。不要下载付费媒体、密钥或复制账户信息。请优先导出不带查询串的文件。

## Windows PowerShell

在仓库根目录执行。输入目录可任意命名，每个资源版本用独立子目录。使用新的输出目录，已有目录不会被覆盖。

```powershell
$src = "D:\SubtitleEvidence"
$out = Join-Path $env:TEMP ("itunes-v2-" + [guid]::NewGuid())
py -3 -X utf8 -B independent/v2/ingest.py "$src" "$out"
if ($LASTEXITCODE -ne 0) { throw "检查输入及输出目录" }
Import-Csv "$out\report.csv" | Format-Table 影片,状态,下一步
if (Test-Path "$out\preview") { node independent/v2/test.cjs "$out" }
```

其他系统可用 `python3 -X utf8 -B independent/v2/ingest.py /path/to/input /path/to/new-output`，随后用 `node independent/v2/test.cjs /path/to/new-output` 验证有候选时生成的预览。

## 准备材料

每个资源版本单独放一份购买版 Master 和一份原生字幕媒体清单。允许任意层级，按内容区分 UTF-8 .m3u8 和 .txt。不要将订阅版、预告、视频媒体清单和其他语言混入同一目录。已有工厂包可把 report.json 一并放入，用于核对身份、原始目录、映射、段数、尾段和每段字幕条数。它本身不包含完整的 EXTINF，不能替代清单。无需上传任何本机材料。

以下为虚构文件布局。例中 ID 不在目录内，无法启用。

```text
SubtitleEvidence/
  example/
    master.m3u8
    P123_A456_fr-FR_subtitles_V2_B1.m3u8
    report.json
```

- Master 保留 EXTM3U、唯一的 com.apple.hls.feature.adam-id、三条 ap/fa/ak 路径上的原始字幕组及对应 STREAM-INF 变体。保留字幕 URI 的 HTTPS 主机、原始 HLSVideo 目录和精确文件名，删除签名和账户查询串。视频变体的资源行可替换为 variant.m3u8。不要包含购买请求地址、密钥值、Cookie 或日志。只用已核实来源的购买版，离线工具不能认证材料出处。
- VOD 须保留原始 VERSION 7、TARGETDURATION、PLAYLIST-TYPE VOD、每个 EXTINF、每个编号文件名、尾段和 ENDLIST。可用同目录相对文件名或同目录完整字幕 URI。允许 MEDIA-SEQUENCE 0。仅支持连续 0 至 N−1、1 或 2 个各带 DISCONTINUITY 的 3.170 秒 empty.webvtt 尾段。未知结构保留待审。不能按字幕末句推算时长。工厂报告若存在必须对应同一个版本。
- Finding Dory 需 P1389739052_A1122228373、es-419、V2、编号 0–87，以及实际尾段。Interstellar 的旧配置未锁目录，另需原始清单文件名及同目录工厂报告。A.I. 两个 program 须分开放置。E.T. 保持隔离。
- 每个版本所需的精确文件前缀、目录、分段数和授权声明见 [import-checklist.csv](import-checklist.csv)。本表是空输入时的基准，运行后的 report.csv 会按实际证据更新。文件名和路径不进入报告，未分配的输入计入 unassigned。缺失文件、重复但不同的时间轴、冲突报告或不受支持格式不会启用。请按资源行解决后换一个空路径重跑。

## 输出与发布边界

inputs 只含从仓库身份和已验证标签构成的候选 JSON。preview 是候选和既有三片的独立构建，使用 LOCAL 占位引用，不能直接订阅。无候选不生成 preview。原模块、分支工作区和发布状态均不改变。已启用的三部仅核对，不覆盖。新候选须 enabled、publish_authorized 为 true 且 rights_evidence 非空。配置声明不代替权利核实。经人工复核授权、实际购买版样本、真机同步后再发布到新版本，不要上传原始证据。

## 本次核验

- 对 subtitles 16 个远端分支、2 个 PR 引用（与分支重合）和当时可达的 302 个提交核对清单历史。除先前已知的三部和隔离的 E.T. 外未发现可直接激活的同版证据。subtitle-factory 的探针分支仅有合成记录。独立 subtitle-factory 仓库 ffb9517 的 core、workflow、导出界面及历史显示，工厂按资源、语言、版本和目录分组，交付报告无完整逐段时长。复用本仓库 build.extract、timeline、build 和原有脚本，不导入私有工厂依赖。文件库未找到匹配的新导出。无法枚举其他 Work 的本机缓存。
- `python3 -X utf8 -B independent/v2/test_ingest.py` 通过 7 组测试。使用已有三部的真实标签及合成 Master、URI，覆盖混版、目录、重复属性、尾段、断点、异常时间轴、报告冲突、输出脱敏和隔离。在临时仓库撤下 Braveheart 输入，再批量导入重建，通过三部全部 312 个编号段及尾段。不是新增影片证据。
- `node independent/v2/regression.cjs` 对每片模拟详情与首页、6 个音视频变体、6 个音频组、3 个字幕组、已有简中、密钥保留、相对路径、单路径换版、重复和畸形参数、超时、上游拒绝及重复回调。有效请求只获取一次 Master；UTS、Playlist、Caption 和非法来源均不发上游请求。取回有效 Master 后身份不符保留原轨并解析相对 URI。无可信来源时返回 400，上游故障返回 502 或 504，不能保证继续播放。
- Node 24.22.3 云端 VM 一次 40 次运行的 684 字节合成首页，中位 0.964 ms，p95 4.152 ms，含 VM 上下文创建。Master 10,943 字节，Playlist 36,084 字节，单片 Caption 127,864–140,536 字节。模拟测量不能代表手机性能或真实播放。
