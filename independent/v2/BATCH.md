# 批量准备独立字幕

以无状态单段版 ad5ee44 为基线。旧电影包只由电脑端读取，所有电影共用同一套提取、校验和构建流程。手机无需读取工厂报告、原生字幕目录或任何本地缓存。

## 最少需要补什么

优先复用已准备好的工作目录。在同一目录集中保存已授权、已去敏的购买版 Master，可跨多次补齐。按内容匹配 Program 和 Asset，无需按片改名或手工配对。保留不同版本各自的原始证据，勿混入订阅版、预告片、日志或密钥。相同 Asset 的不同 Program 分开验证。已有清单缺少明确来源或怀疑换剪辑时，请补同版 VOD 再核对。

在实验分支仓库根目录使用 Python 3.11+ 和 Node 22。每轮输出到仓库外的新目录。

```powershell
$previous = "D:\Independent\prepared"
$masters = "D:\Independent\masters"
$out = Join-Path "D:\Independent" ([guid]::NewGuid())
py -3 -X utf8 -B independent/v2/prepare.py $out --reuse $previous --masters $masters
if ($LASTEXITCODE -ne 0) { throw "请检查输入和输出目录" }
Import-Csv "$out\report.csv" | Format-Table 影片,清单来源,下一步
if (Test-Path "$out\preview") { node independent/v2/test.cjs $out }
```

- 默认完全离线。只复用信任的本机输出。工具重新核对资源、原轨文件名、配置、每段正文和时间轴。历史验证结果不代替本轮购买版 Master，增量运行请保留全部有效 Master。
- 首次准备可省略 `--reuse`。用一个或多个 `--source 目录` 指向字幕工厂包和原生字幕清单所在目录。扫描 report.json、同级唯一 JS 和原文件名 P…_A…_…_subtitles…m3u8。保留原文件名以核对版本。通用文件名或只有 captions.json 的材料可走[完整证据离线导入](IMPORT.md)。
- `--masters 目录` 可重复，按内容识别 UTF-8 的 .txt 与 .m3u8。需保留购买版资产 ID、三组字幕与对应变体，细节见导入说明。工具无法认证来源。工厂仅有地址、报告或分段正文时，均无法证明购买版的实际字幕组。
- 可选 `--fetch-vod` 只在本地和缓存均缺清单时读取匹配工厂包或 Master 中明确记录的公开 HTTPS 字幕清单。不发送查询串、Cookie 或授权信息，不跟随重定向，不请求购买接口、密钥、视频、音频或字幕分段。没有可用地址时保留待补状态。
- 仓库已授权的简中分段作为基准。仅解码脚本内 JSON 字面量，不执行输入脚本。按编号连续性、资源、分段版本、时间戳映射、每段字幕条数及正文逐项匹配，正文比对仅统一 CRLF 与 LF。不同稿件不按日期自动覆盖。匹配报告还需与 VOD 段数和尾段一致。目录只用于当次证据比对，不写入电影配置。
- 同时提供的工厂包和 Master 若目录或版本冲突，先核对是否为同一剪辑。缓存无法识别同名同编号的上游重剪。此时使用当前原始清单重新准备，不能直接沿用旧时间轴。

## 唯一目录规范

每个资源恰有一个 `movies/<slug>/`，slug 沿用仓库的年份和英文片名，全部小写、短横线分隔。同名多 Program 沿用各自唯一标识。新工作区不保留源包的历史命名，也不为电影添加专属逻辑。

| 文件 | 固定内容 |
| --- | --- |
| config.json | slug、program、asset、language、segment |
| captions.json | 从 0 起排序的完整简中 WebVTT 数组 |
| timeline.json | filename 和 tags，保留原始清单文件名及验证过的 HLS 时间标签，缺失用 null |

禁用或缺授权的新增配置保留相同文件结构，正文为空。工作区内的正文、时间标签和报告均只在本机使用。report.csv 逐项标明缺口。无 Master 的条目不会进入 inputs。证据完整的新增候选使用 `inputs/<slug>.json`，字段与现有三片完全一致。统一由 build.py 生成公共脚本和 `<slug>.caption.js`。preview 仅用 LOCAL 占位，无法直接订阅。不得提交原始证据或批量工作区。

## 回归与容量验证

```powershell
py -3 -X utf8 -B independent/v2/test_prepare.py
py -3 -X utf8 -B independent/v2/test_ingest.py
py -3 -X utf8 -B independent/v2/convert.py $out "$out-single"
```

convert.py 读取准备目录。每个具备完整时间轴的配置均生成 movies/<slug>/config.json、index.m3u8 和 full.webvtt。该目录供离线核对，清单使用模块虚拟地址。缺证据或禁用的资源仅出现在 report.csv。合并时按完整字幕块去重，保留绝对时间、行尾空格、同时间不同内容和原片尾时长。所有格式统一生成一条 EXTINF。

工具在临时目录使用模拟 Master 和真实字幕验证每一条路由、时长和正文，退出后清理临时构建。新增影片仍需用真实购买版 Master 走 prepare.py 的候选流程，复核授权与真机播放后才能发布。

## 61 个配置的离线结果

58 个新增配置和 3 个既有配置，共 89,737 条原始字幕，去重后 86,559 条。相同目录的分段版与单段版对比如下。

| 项目 | 分段 | 单段 |
| --- | ---: | ---: |
| 公共 Playlist 脚本字节 | 755,435 | 17,673 |
| JS 总字节 | 7,054,650 | 6,199,603 |
| 每片完整顺播一次的理论 Caption 调用合计 | 6,256 | 61 |

调用次数不计缓存和重试。单段会一次载入全片字幕，实际设备首屏、内存和跳转表现仍需测试。
