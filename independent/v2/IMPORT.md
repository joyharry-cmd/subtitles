# 一次导入多个独立简中轨候选

复用现有仓库字幕和字幕工厂包时，优先使用[批量准备工具](BATCH.md)。本页适用于手中已有规范字幕、Master 和 VOD 的离线导入。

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
    captions.json
    report.json
```

- Master 保留 EXTM3U、唯一的 com.apple.hls.feature.adam-id、三条 ap/fa/ak 路径上的原始字幕组及对应 STREAM-INF 变体。保留字幕 URI 的 HTTPS 主机、原始 HLSVideo 目录和精确文件名，删除签名和账户查询串。视频变体的资源行可替换为 variant.m3u8。不要包含购买请求地址、密钥值、Cookie 或日志。只用已核实来源的购买版，离线工具不能认证材料出处。
- VOD 须保留原始头部、每个 EXTINF、编号文件名和 ENDLIST。可用同目录相对文件名或同目录完整字幕 URI。编号连续 0 至 N−1。支持两种已核实的布局。V3 按 TARGETDURATION、VERSION、MEDIA-SEQUENCE 0、PLAYLIST-TYPE VOD 排列，无空白尾段。V7 按 VERSION、TARGETDURATION、PLAYLIST-TYPE VOD 排列，可带 MEDIA-SEQUENCE 0，末尾有 1 或 2 个各带 DISCONTINUITY 的 3.170 秒 empty.webvtt。未知结构保留待审。不能按字幕末句推算时长。工厂报告若存在必须对应同一个版本。
- 每份证据从 Master 读取当次目录。完整 VOD URI 和工厂报告如有提供，须与该 Master 对应。同一电影再次导入时可以使用另一目录，资源版本、编号和时间轴仍须逐项核对。不同 Program/Asset 组合各自提交。
- 尚未启用的影片须提供 captions.json。内容为按编号从 0 起排序的 UTF-8 JSON 数组，每项是一段完整、已授权的简中 WebVTT，含文件头和时间戳映射。空白尾段由构建器生成。已启用影片复核时使用仓库的规范字幕。

- 资源、现有规范段数和授权状态见 [import-checklist.csv](import-checklist.csv)。本表是空输入时的基准，运行后的 report.csv 会按实际证据更新。文件名和路径不进入报告，未分配的输入计入 unassigned。缺失文件、重复但不同的时间轴、冲突报告或不受支持格式不会启用。请按资源行解决后换一个空路径重跑。

## 输出与发布边界

inputs 中每片一份规范 JSON，字段为 slug、program、asset、language、segment、timeline、captions。segment 是原生文件名前缀，captions 按编号保存完整简中 WebVTT。目录和原始 URL 只用于当次证据校验。构建直接读取同一格式。preview 是候选和既有三片的独立构建，使用 LOCAL 占位引用，不能直接订阅。无候选不生成 preview。原模块、分支工作区和发布状态均不改变。已启用的三部仅核对，不覆盖。新候选须 enabled、publish_authorized 为 true 且 rights_evidence 非空。配置声明不代替权利核实。经人工复核授权、实际购买版样本、真机同步后再发布到新版本，不要上传原始证据。
