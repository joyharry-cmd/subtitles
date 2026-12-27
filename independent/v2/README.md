# iTunes 独立简中融合实验版

Shadowrocket 订阅使用 [independent-unified.module](dist/independent-unified.module)。仅启用这一份字幕模块测试。当前覆盖 Braveheart、Coco 和 The Menu，共 312 个编号段及 5 个尾段条目。设备播放待验证。

## 运行方式

- UTS 一次扫描匹配购买地址，用构建生成的 Program/Asset 索引选片。只在命中时校验整份 JSON，保留其他字段和原有字节。
- Master 先校验来源、影片和版本参数，再请求一次原始 Master，禁用自动重定向。字幕组、三条 CDN pathway、Master 资产和字幕资源版本匹配后才注入。Coco 的字幕资源目录可变，仍校验文件名版本。
- 已有简中或版本、身份、字幕组等条件不符合时，返回取回的原轨，并把相对资源地址解析到原始 Master。原有音视频、字幕和绝对密钥 URI 随清单保留。无效请求为 400，上游失败为 502 或 504。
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

构建产物统一为 UTF‑8/LF。发布时先提交脚本，再用 `build.py <脚本提交 SHA>` 生成同批模块，使用 `package.py --refresh-checksums` 生成发布哈希。提交模块和 SHA256SUMS 后可用 `package.py --verify-github --output <新 ZIP 路径>` 下载比对固定脚本并打包。历史素材审计是 63 个配置、62 个 Asset ID、6,455 个编号段。批量候选及证据要求见 [IMPORT.md](IMPORT.md)，当前三片之外的发布范围依据实际证据复核。

## 同环境性能对比

Node 22.15.1，Windows，Core i9‑13900HX。每个脚本复用 VM 上下文，预热 150 次后交错测量 31 批。每批 60 至 2,000 次，取决于场景。测试包括脚本执行及同步模拟回调，排除 VM 创建、脚本下载和真实网络延迟。

| 场景 | 无状态版中位 / p95 | V2 中位 / p95 | 融合版中位 / p95 |
| --- | ---: | ---: | ---: |
| UTS 三片命中，517 B | 21.72 / 28.54 | 59.54 / 63.12 | 30.80 / 32.58 |
| UTS 大响应命中，97,047 B | 267.52 / 279.57 | 789.83 / 802.95 | 121.03 / 130.97 |
| UTS 大响应未命中，96,564 B | 60.35 / 66.85 | 59.26 / 65.75 | 29.75 / 31.95 |
| Master，36 个变体、3,869 B | 86.30 / 96.76 | 157.46 / 163.47 | 147.93 / 157.24 |
| Playlist，本地预生成 | 3.94 / 4.51 | 2.29 / 2.69 | 2.30 / 2.40 |

单位均为微秒每次，分位数按每批平均耗时计算。同轮融合版五个场景的进程 CPU 均值分别为 30.45、134.95、35.16、144.76、2.52 微秒每次。无状态版、V2、融合版的 UTS/Master 分别为 6,809、10,943、9,797 字节，Playlist 分别为 36,250、36,084、36,084 字节。三个版本各场景的持久化调用均为零。只有正常 Master 路径发起一次上游请求，其余场景为零。

融合版在大 UTS 样本中比两个基线快，在小样本和 Master 中仍慢于校验较少的无状态版。这些数据只反映合成样本下的桌面脚本执行。所有三片的时间轴、312 个编号 WebVTT 及 5 个尾段响应均与固定 V2 逐项比较一致，路由版本号已更新。

## 真机验收

1. 在 iPhone 14、Apple TV 4K（A15）分别测试。关闭旧替换模块及其他字幕实验模块，再启用融合版。
2. 三片都从资料库、电影介绍页、继续观看打开。确认正常起播，字幕菜单可选简体中文，切换原有外语字幕和音轨仍有效。
3. 检查章节跳转、快进快退、暂停恢复与片尾断点。每片完成一次全片播放，确认对话及片尾字幕同步。
4. 按设备、系统、影片、入口与时间点记录结果。若需要复查失败，仅共享去除签名、账户字段和 src 的材料。
