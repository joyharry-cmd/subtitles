# iTunes 独立简中无状态实验版

已有影片批量准备见 [批量迁移](BATCH.md)。工具只在电脑上运行，发布模块和运行时保持原样。

Shadowrocket 订阅使用 [independent-unified.module](dist/independent-unified.module)。测试时只启用这一份字幕模块。当前覆盖 Braveheart、Coco 和 The Menu，共 312 个编号段及 5 个尾段条目。播放修复版 d1e15bb 已由用户真机验证，本次无状态构建已通过离线回归，设备播放待验证。

## 运行方式

- UTS 一次扫描匹配购买地址，用构建生成的 Program/Asset 索引选片。只在命中时校验整份 JSON，保留其他字段和原有字节。
- Master 校验购买地址、Program/Asset 和请求版本后，请求一次原始 Master，禁用自动重定向。取回清单后校验资产 ID、变体和字幕组关联、重复简中。三个已关联的 pathway 字幕组有效时才注入。
- 所有影片使用同一份无目录配置规范。离线导入以当次 Master 发现的目录核对同份 VOD 和可选工厂报告。构建校验资源、编号、WebVTT 正文与时间轴。播放期间，同一 Asset 的新剪辑仍须用实际清单复核同步。
- 已有简中或 Master 身份、字幕组结构不符合时，返回取回的原轨，并把相对资源地址解析到原始 Master。原有音视频、字幕和绝对密钥 URI 随清单保留。无效请求为 400，上游失败为 502 或 504。
- Playlist 提供预生成的 VOD，Caption 按影片返回原有 WebVTT。两者都从本地脚本响应。公共 UTS、Master 和 Playlist 三条规则，每片一条 Caption 规则。MITM 限于 uts-api.itunes.apple.com 与 hls-amt.itunes.apple.com。
- 脚本全程无持久化读写和诊断日志。Master 的 src 参数携带可逆编码的原始购买地址，代理记录按敏感信息处理。

## 客户端参数与地址

沿用真机验证版的当前修订号 `itunes-zh-u2`。Master 按原字节使用购买地址，忽略客户端附带的其他扩展参数。仅当原地址缺少相应参数时，才补入 `supportsInterstitials` 和 `useInterstitialForFirstPlaySequenceItem` 的合法值（true、false、0 或 1）。重复参数、错误来源和身份冲突仍会被拒绝。

Playlist 和 Caption 共用本地响应逻辑。二者接受带额外参数的请求，要求唯一的当前 rev。脚本分别按影片标识和分段编号索引，尾段使用 empty。旧修订号、短代号和旧分段别名已停用。若播放器仍使用旧地址，退出 Apple TV App 后从影片详情页重新进入以获取当前播放地址。

## 构建与复验

在完整 Git 克隆中从仓库根目录运行。Windows 可用 py -3 替代 python3。

```sh
python3 -X utf8 -B independent/v2/build.py
node independent/v2/test.cjs
node independent/v2/regression.cjs
python3 -X utf8 -B independent/v2/test_ingest.py
python3 -X utf8 -B independent/v2/audit.py
python3 -X utf8 -B -m unittest discover -s tests
node tests/verify_et.cjs
node independent/v2/benchmark.cjs
python3 -X utf8 -B independent/v2/package.py
```

构建产物统一为 UTF‑8/LF。发布时先提交脚本，再用 `build.py <脚本提交 SHA>` 生成同批模块，使用 `package.py --refresh-checksums` 生成发布哈希。提交模块和 SHA256SUMS 后可用 `package.py --verify-github --output <新 ZIP 路径>` 下载比对固定脚本并打包。审计列出 63 项影片资源、62 个 Asset ID 和已有规范输入的 312 个编号段。批量候选及证据要求见 [IMPORT.md](IMPORT.md)，当前三片之外的发布范围依据实际证据复核。

## 与真机通过的修复版对比

基线为 d1e15bb 引用的脚本 345eb7a，当前脚本为 f7413e4。三片的完整清单、312 个编号段和 5 个尾段响应逐项一致。测试覆盖正常请求、额外参数、旧地址拒绝、原轨回退、无效来源、网络错误、超时和重复回调。两版在下表的正常请求中都只有 Master 发起一次上游请求，存储调用均为零。新版对失败路径也断言零存储调用和零诊断输出。

| 脚本（字节） | 播放修复版 | 无状态版 |
| --- | ---: | ---: |
| UTS / Master | 10,683 | 9,131 |
| Playlist | 36,486 | 36,443 |
| 三份 Caption | 402,780 | 374,692 |
| 合计 | 449,949 | 420,266 |

Windows，Node 22.15.1，Core i9‑13900HX。独立启动三次 `benchmark.cjs`，每次预热 150 次并交错测量 31 批，每批 60 至 2,000 次。每轮先计算批均耗时的中位数和 p95，再分别取三轮中位数。CPU 列为各轮进程 CPU 均值的中位数。单位均为微秒每次。脚本复用 VM 上下文并使用同步模拟回调，排除下载、VM 创建和实际网络延迟。

| 场景 | 修复版中位 / p95 | 无状态版中位 / p95 | 修复版 CPU | 无状态版 CPU |
| --- | ---: | ---: | ---: | ---: |
| UTS 三片命中，517 B | 30.21 / 32.64 | 30.15 / 32.38 | 28.26 | 32.52 |
| UTS 命中，97,047 B | 119.28 / 127.77 | 120.16 / 126.36 | 124.19 | 119.35 |
| UTS 未命中，96,564 B | 29.72 / 31.01 | 29.40 / 31.24 | 35.16 | 25.16 |
| Master，36 个变体、3,701 B | 123.12 / 131.99 | 120.82 / 131.97 | 127.02 | 112.90 |
| 同一 Master 带附加参数 | 129.20 / 143.50 | 128.65 / 137.00 | 131.05 | 127.42 |
| Playlist | 2.53 / 3.49 | 3.29 / 4.08 | 2.52 | 3.53 |
| Playlist 带附加参数 | 4.79 / 5.75 | 4.50 / 5.71 | 4.55 | 5.03 |
| Caption | 12.79 / 13.19 | 7.63 / 8.18 | 12.66 | 7.76 |
| Caption 带附加参数 | 15.45 / 16.47 | 8.75 / 9.73 | 15.71 | 9.00 |

Caption 使用 Braveheart 首个编号段。普通分段的中位耗时下降约 40%，普通 Playlist 增加 0.76 微秒。桌面脚本测试仅用于比较运行开销，实际起播速度和功耗需在设备上测量。

## 真机验收

1. 在 iPhone 14、Apple TV 4K（A15）分别测试。关闭旧替换模块及其他字幕实验模块，再启用无状态版。
2. 三片都从资料库、电影介绍页、继续观看打开。确认正常起播，字幕菜单可选简体中文，切换原有外语字幕和音轨仍有效。
3. 检查章节跳转、快进快退、暂停恢复与片尾断点。每片完成一次全片播放，确认对话及片尾字幕同步。
4. 按设备、系统、影片、入口与时间点记录结果。若需要复查失败，仅共享去除签名、账户字段和 src 的材料。
