# Coco 购买版独立简中 D1

[导入模块的固定链接](https://raw.githubusercontent.com/joyharry-cmd/subtitles/bffb49a087daddbac3d5473657c8cfbf5cb10bc1/experiments/coco-store-dual-r1.module) · [主脚本](https://raw.githubusercontent.com/joyharry-cmd/subtitles/05745c6027d14b7bbdb2b9456b7ef5b8b8fda857/experiments/coco-store-dual-r1.js) · [字幕脚本](https://raw.githubusercontent.com/joyharry-cmd/subtitles/65dd40bde0a49224911fd068188239b861d49259/experiments/coco-store-dual-zh-r1.js) · [离线测试](test-coco-store-dual-r1.cjs)

启用即生效，无需在 Safari 开启实验。此版用于实测，暂未确认 iPhone Apple TV 会选用改写后的地址。现有西语替换版保留，不能与本版同时运行。

## 使用

1. 彻底退出 Apple TV。临时停用原来替换西语的 iTunes 中文字幕模块、原作者整包和其他 Apple TV 实验模块，尤其是首页 HD 透传 r1。其他无关模块不用动。
2. 在 Shadowrocket 中导入本模块，启用并更新脚本，重新连接。确保现有 HTTPS 解密功能正常。模块只追加 uts-api.itunes.apple.com 和 hls-amt.itunes.apple.com。请勿添加原始 play-edge、cma 或 Apple 全域解密。
3. 在 Apple TV 首页的继续观看卡片直接播放购买版《Coco》，优先使用在线串流。若无卡片，进入影片详情后播放。播放数秒，打开字幕菜单。选择简体中文并在有对白处切换至西班牙语（拉丁美洲），确认两种文本都正确。可到 00:01:09 附近观察。
4. 若播放失败，先停止播放并退出 Apple TV。若需清除 D1 保存的临时映射，在 D1 仍启用时于 Safari 打开[本机清除页面](https://hls-amt.itunes.apple.com/__apple_movie_master/2017-coco/clear)，点清除。停用 D1，恢复原模块，重连并重开 Apple TV。若页面不可访问，直接停用 D1 并恢复原模块。Apple TV 自己的缓存没有可验证的清理保证。

## 实现

参考 [rexchen1803 的 v261226a](https://github.com/rexchen1803/apple-video-subtitles/blob/097b7bf88801880b73ec0f3f97adb6f249302448/shadowrocket/apple-video-subtitles.module) 的商店电影机制。[购买版 UTS 路由](https://github.com/rexchen1803/apple-video-subtitles/blob/c0ba65cb684de5bc72894e1ff79035945bf9e96e/payloads/shadowrocket/f1/three-tracks/23-abu-dhabi-standard-uts-9f25a1eb5dad57af.js#L435-L500) 覆盖 UTS v1、v2、v3 返回的 hlsUrl，按主机、购买版路径和两个正片标识精确匹配。详情、首页和其他报价均可触发。其他影片、订阅路径及预告不改，不带作者的全局别名规则。

[独立字幕声明的参考实现](https://github.com/rexchen1803/apple-video-subtitles/blob/c0ba65cb684de5bc72894e1ff79035945bf9e96e/payloads/shadowrocket/movies/2004-spider-man-2/manifest-3ca83599e6cba6b1.js#L72-L124) 使用原字幕组和共享稳定标识。D1 通过三个 pathway 的声明指向同一份独立 V2 中文清单，原西语 V1 或 V2 的地址保持不变。95 段内容取自本仓库[已验证的中文字幕数据](https://github.com/joyharry-cmd/subtitles/blob/d28039bed90439159ada76ab93a217314832cdc4/movies/iTunes-Movie-2017-Coco/coco_zh.js)。最后 3.170 秒为无字幕占位，保留原 V2 的时间线分隔标记，未验证原厂空尾的时间映射。

为避免真实地址进入虚拟链接，src 仅携带本机随机代号。仅在本机脚本存储保留对应的播放地址，可能含账户查询参数。3 小时未刷新即失效，按后续访问清理，需要立即删除请用清除页面。不要分享原始网络记录。请求上游不复制 Cookie、Authorization 或设备标识类请求头。若播放依赖这些上下文，获取可能失败。与作者行为有差异，无法保证设备采取相同路径。

## 结果判定

日志前缀为 [Coco.Direct]。rewritten 为报价已改写，bridge_hit 为虚拟主清单被请求，upstream 为上游结果，master 的 added 为新增条数，zh_playlist 和 zh_vtt 分别为中文清单与分片请求。以正片可播放、菜单出现两种语言、实际能切换为准。仅有日志仍可能是预加载。若失败，只需记录起播时间、入口、屏幕现象和此前缀的日志。

本机已执行 21 项模拟检查，并用两份离线 Master 和本地字幕文件重放脚本，未对真实 Apple 账户发起播放请求。每份保留 276 个原变体，新增 3 条简中声明，V2 的全部播放列表标签和 95 个中文分片已与本地文件比对。未上传真实 Master、账户数据或私人日志。
