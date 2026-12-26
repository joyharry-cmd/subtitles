# 独立简中 v2 实验版

批量导入、材料清单与第二轮测试见 [IMPORT.md](IMPORT.md)。
仅在独立分支使用 dist/independent-v2.module。不要同时开启旧替换模块或其他独立轨实验模块。未真机验证。

## 结构与证据

- 基线 5e1b095e1cc204ac3001f39fed57316769af44d1。三个公共规则分别处理 UTS、Master 和 Playlist。每部影片有自己的 Caption 规则。六处引用对应五份脚本。
- 参考 rexchen1803/apple-video-subtitles 097b7bf88801880b73ec0f3f97adb6f249302448 的购买版 manifest.js。仅在运行时通过 src 传递编码后的原地址。编码可逆，代理日志中的 Master 请求应视为敏感信息，勿分享。脚本不记录地址，不存储映射，不请求原生字幕清单。仅向购买版允许的地址请求一次 Master，禁用自动重定向。
- 使用购买链接中的 program 和 asset、Master 的 feature adam-id、原字幕资源名与版本判断。Braveheart 和 The Menu 还要求目录匹配。Coco 继承原配置的可变目录，要求 es-419 V2 文件名。若取回的有效 Master 不满足注入条件，保留原轨并解析相对 URI。独立轨不改密钥或授权。严格匹配可能让某些未观察到的 Master 只显示原轨。
- 三份 JSON 保存基线中的 Coco 预生成清单标签和另外两部的 timeline。原字幕均从原有脚本读取。构建校验分段重叠、时间戳映射、目标时长、尾段与编号。与 v1 固定的三部字幕逐段对比，312 段正文全部一致。
- audit.csv 每行一个配置。63 个配置、62 个不同 asset，A.I. 有两个 program。6455 个编号分段。三部纳入模块。Finding Dory 的 88 个分段不能推导 EXTINF，需同目录 P1389739052_A1122228373_es-419_subtitles_V2 的完整 VOD 清单、末段及 discontinuity 证据。
- 其余 59 个配置中，58 个缺同版清单及购买版 Master 对照。E.T. 在历史提交 5a0da90 的父版本中找到同版清单及验证记录，96 段仅在内存编译验证。缺 Master 对照且配置禁止发布。未复制其字幕或启用规则。仅凭字幕首末时间或 P/A 文件名无法确认分段时长和实际购买版身份。
- 新增版本需核实授权、购买版身份和同版完整清单，使用单独的 JSON 和已核实的目录、版本、标签。更新测试预期并将模块固定到新脚本提交。不要直接沿用旧提交发布新脚本。

## 复验

从仓库根目录运行，历史审计需完整 Git 历史。使用 Node 24.22.3 和 Python 3.12.14。

```sh
python3 -B independent/v2/build.py
node independent/v2/test.cjs
python3 -B independent/v2/audit.py
python3 -m unittest discover -s tests
node tests/verify_et.cjs
(cd independent/v2/dist && sha256sum -c ../SHA256SUMS)
```

本次构建通过。Braveheart 122 段，Coco 95 段，The Menu 95 段。模拟 UTS、Master、原轨与密钥保留、错误身份及版本、清单和全部请求路由通过。旧套件 10 项通过，含 CDN 2378 例及 Toy Story 115 例。E.T. 96 段旧适配器回归通过。未验证真实设备播放与全片同步。

## 分发

GitHub 固定版本模块和五个脚本均已下载比对，最终 HTTP 200，字节一致。下载过程中曾出现临时 503。SHA256SUMS 为对象清单。independent-v2.zip 保留 GitHub 引用，未上传 COS。云端没有已核实的桶、地域、版本前缀和可使用的凭据。取得已确认且全新的版本目录后，可在本目录运行下列命令生成单独的包。只替换 script-path，重新生成哈希，不执行上传。

```sh
python3 package.py --verify-github --cos-base "$CONFIRMED_PUBLIC_VERSION_DIRECTORY" --output /tmp/cos-v2.zip
```
