# iTunes 独立简中单段 WebVTT 实验版

批量迁移和 61 个配置的离线验证见 [单段批处理](BATCH.md)。当前发布模块仍为原三片。

Shadowrocket 订阅使用 [independent-unified.module](dist/independent-unified.module)。测试时只启用这一份字幕模块。当前覆盖 Braveheart、Coco 和 The Menu，每片一个完整 WebVTT。保留[无状态分段版](https://github.com/joyharry-cmd/subtitles/tree/281936a87bea198f1ec7fc373b582c2b1a01c4dc/independent/v2)。

## 运行方式

- UTS 一次扫描匹配购买地址，用构建生成的 Program/Asset 索引选片。只在命中时校验整份 JSON，保留其他字段和原有字节。
- Master 校验购买地址、Program/Asset 和请求版本后，请求一次原始 Master，禁用自动重定向。取回清单后校验资产 ID、变体和字幕组关联、重复简中。三个已关联的 pathway 字幕组有效时才注入。
- 所有影片使用同一份无目录配置规范。离线导入以当次 Master 发现的目录核对同份 VOD 和可选工厂报告。构建校验资源、编号、WebVTT 正文与时间轴。播放期间，同一 Asset 的新剪辑仍须用实际清单复核同步。
- 已有简中或 Master 身份、字幕组结构不符合时，返回取回的原轨，并把相对资源地址解析到原始 Master。原有音视频、字幕和绝对密钥 URI 随清单保留。无效请求为 400，上游失败为 502 或 504。
- Playlist 提供预生成的 VOD，Caption 按影片返回完整 WebVTT。两者都从本地脚本响应。公共 UTS、Master 和 Playlist 三条规则，每片一条 Caption 规则。MITM 限于 uts-api.itunes.apple.com 与 hls-amt.itunes.apple.com。
- 脚本全程无持久化读写和诊断日志。Master 的 src 参数携带可逆编码的原始购买地址，代理记录按敏感信息处理。

## 客户端参数与地址

单段版使用独立修订号 `itunes-zh-full1`。Master 按原字节使用购买地址，忽略客户端附带的其他扩展参数。仅当原地址缺少相应参数时，才补入 `supportsInterstitials` 和 `useInterstitialForFirstPlaySequenceItem` 的合法值（true、false、0 或 1）。重复参数、错误来源和身份冲突仍会被拒绝。

Playlist 和 Caption 共用本地响应逻辑。二者接受带额外参数的请求，要求唯一的当前 rev。脚本按影片标识索引，唯一字幕路径为 `<slug>/full.webvtt`。旧修订号、短代号和旧分段别名已停用。若播放器仍使用旧地址，退出 Apple TV App 后从影片详情页重新进入以获取当前播放地址。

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

## 单段时间轴

参照[原作者 Coco 清单样本](https://github.com/joyharry-cmd/subtitles/blob/0d9336b/experiments/coco-author-playlist.js)，离线累加全部 EXTINF，包括 5 个片尾空白条目。每片输出一条 EXTINF，TARGETDURATION 向上取整。保留原始分段输入供复验。构建时核对各段时间映射与覆盖范围，只写一次 WEBVTT 头和 MPEGTS 900000 对应本地零点的映射。原始时间戳已经是全片时间，无需加段偏移。统一换行后按完整字幕块去重，按起始时间稳定排序，保留标识、显示设置、多行文本及 Coco 同时出现的两条不同字幕。

|影片|总秒数|原始条数|去重后|删除重复|Caption 调用|
|---|---:|---:|---:|---:|---:|
|Braveheart|10664.485|1359|1285|74|124 → 1|
|Coco|6304.648|1800|1736|64|96 → 1|
|The Menu|6433.903|1862|1781|81|97 → 1|

## 与分段版对比

基线为分段模块固定的 f7413e4。benchmark.cjs 逐片比对实际响应的总时长、去重后的每个完整字幕块和顺序。五个脚本共 420,266 → 348,371 字节（减少 17.1%），其中 Master 含 UTS 为 9,131 → 9,134，Playlist 为 36,443 → 1,687，三份 Caption 合计 374,692 → 337,550。三片各按清单请求一遍，忽略缓存、重试与重新建连，Caption 共 317 → 3 次，加上每片各一次 UTS、Master、Playlist 共 326 → 12 次。实际次数受播放器策略影响。

Windows，i9-13900HX，Node 22.15.1。每片每版独立子进程，脚本预编译并复用 VM，预热 10 轮后累计至少 10 万次调用。下表为三次运行的中位数，左侧分段，右侧单段。CPU 为一次 Playlist 加全片 Caption 的平均进程 CPU 时间。堆增量从主动 GC 后开始，单轮每次字幕返回后采样取最大值。RSS 为整个进程生命周期峰值，包含 Node 运行环境。

|影片|CPU（微秒）|堆增量（字节）|峰值 RSS（KiB）|单次最大字幕响应（字节）|
|---|---:|---:|---:|---:|
|Braveheart|1015 → 7.18|421320 → 6672|70268 → 65960|2190 → 93852|
|Coco|742 → 7.20|327464 → 6672|70540 → 65884|2203 → 109791|
|The Menu|689 → 7.50|330816 → 6672|70628 → 65608|1949 → 101475|

单段首次返回整片文本，播放器需一次解析更多数据。堆采样不含已加载的脚本常量、网络复制和播放器解码，不能据此推算 iOS 内存、耗电或首屏延迟。

## 播放验证

Chrome 159 与 hls.js 1.7.5 使用 4 fps 合成 HLS 视频，时长按各片清单生成，首帧 PTS 为 10 秒。加载实际 Playlist 和 Caption 脚本响应，逐条核对浏览器解析的 4,802 条字幕的起止毫秒与正文。首条、跳至约 88%、回退至 18%、55% 暂停并保存位置、重建播放器恢复、跳至 98%（按字幕序号选点）均命中预期活动字幕。跳至最后一秒可正常结束，无残留字幕或致命错误。每片首次播放只取一次完整字幕，重建后再取一次。

上述测试验证时间轴与跳转行为。Apple TV App 真机仍需使用对应版本正片核对对白口型、切换字幕、片尾及退出后继续播放。切换版本时仅保留一个模块，从详情页重新打开影片。
