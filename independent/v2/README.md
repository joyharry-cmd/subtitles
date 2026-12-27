# iTunes 独立简中轻量实验版

Shadowrocket 订阅使用 [independent-unified.module](dist/independent-unified.module)。仅启用这一份字幕模块测试。当前覆盖 Braveheart、Coco 和 The Menu，共 312 个编号段及 5 个尾段条目。设备播放待验证。

## 运行方式

- UTS 一次扫描匹配购买地址，用构建生成的 Program/Asset 索引选片。只在命中时校验整份 JSON，保留其他字段和原有字节。
- Master 校验购买地址、Program/Asset、请求版本及 Master 资产 ID，然后只请求一次原始 Master，禁用自动重定向。运行时读取与身份、变体和字幕组关联、重复简中有关的属性。三个已关联的 pathway 字幕组有效时才注入。
- 所有影片使用同一份无目录配置规范。离线导入以当次 Master 发现的目录核对同份 VOD 和可选工厂报告。构建校验资源、编号、WebVTT 正文与时间轴。播放期间，同一 Asset 的新剪辑仍须用实际清单复核同步。
- 已有简中或 Master 身份、字幕组结构不符合时，返回取回的原轨，并把相对资源地址解析到原始 Master。原有音视频、字幕和绝对密钥 URI 随清单保留。无效请求为 400，上游失败为 502 或 504。
- Playlist 提供预生成的 VOD，Caption 按影片返回原有 WebVTT。两者都从本地脚本响应。公共 UTS、Master 和 Playlist 三条规则，每片一条 Caption 规则。MITM 限于 uts-api.itunes.apple.com 与 hls-amt.itunes.apple.com。
- 运行时无持久化、原字幕清单预检或逐段日志。Master 的 src 参数携带可逆编码的原始购买地址，代理记录按敏感信息处理。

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

## 轻量版性能基线

下表记录轻量版运行时的对比结果。本次输入规范统一后，生成的脚本、模块和发布哈希与轻量版逐字节一致。

Node 22.15.1，Windows，Core i9‑13900HX。每个脚本复用 VM 上下文，预热 150 次后交错测量 31 批。每批 60 至 2,000 次，取决于场景。测试包括脚本执行及同步模拟回调，排除 VM 创建、脚本下载和真实网络延迟。

| 场景 | 原融合版中位 / p95 | 轻量版中位 / p95 |
| --- | ---: | ---: |
| UTS 三片命中，517 B | 34.70 / 38.47 | 34.38 / 38.55 |
| UTS 大响应命中，97,047 B | 131.79 / 146.41 | 130.63 / 145.98 |
| UTS 大响应未命中，96,564 B | 31.66 / 32.55 | 30.89 / 32.54 |
| Master，36 个变体、3,869 B | 164.56 / 182.20 | 136.46 / 156.59 |
| Playlist，本地预生成 | 2.49 / 3.42 | 2.50 / 2.96 |

单位均为微秒每次，分位数按每批平均耗时计算。Master 的进程 CPU 均值从 182.26 降至 120.16 微秒每次。UTS/Master 公共脚本从 9,797 降到 8,992 字节（约 8.2%），Playlist 仍为 36,084 字节。两个版本都只在正常 Master 路径发起一次上游请求，持久化调用为零。UTS 和 Playlist 的中位耗时接近。

回归使用不含真实签名的合成样本。目录、版本、CDN URI 或附带属性变化时，仍按关键结构决定是否注入；同类异常在离线导入校验中被拒绝。三片的全部时间轴、312 个编号 WebVTT 和 5 个尾段与原融合版逐项一致，仅更新路由版本号。桌面模拟数据用于比较脚本执行，设备播放待验收。

## 真机验收

1. 在 iPhone 14、Apple TV 4K（A15）分别测试。关闭旧替换模块及其他字幕实验模块，再启用融合版。
2. 三片都从资料库、电影介绍页、继续观看打开。确认正常起播，字幕菜单可选简体中文，切换原有外语字幕和音轨仍有效。
3. 检查章节跳转、快进快退、暂停恢复与片尾断点。每片完成一次全片播放，确认对话及片尾字幕同步。
4. 按设备、系统、影片、入口与时间点记录结果。若需要复查失败，仅共享去除签名、账户字段和 src 的材料。
