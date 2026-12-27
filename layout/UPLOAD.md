# v1 分发与恢复

> **129 对象旧包及两份旧分包不可上传。** [授权预检、两份候选清单与复现步骤](../docs/release-review/README.md)。下文首批包与摘要只用于历史核对。两份冻结版本均无法通过当前发布预检，禁止据此再次公开。离线预演也会拒绝旧包。新版本须逐项人工核实分发权。


从可信的完整克隆根目录运行，使用 Python 3.11。包目录应含 upload.json 和 objects/，也可含 SHA256SUMS。解压至仓库外的空目录，勿从分发包加载可执行代码。仅发布已获授权且公开的版本。未通过真机验收的实验版本继续标记为实验，不切换订阅。

## 历史归档（不可上传）

| 项目 | SHA |
| --- | --- |
| replacement | 807ad773b2dd4561adb071ed105a7cf8a04afb42 |
| independent | 4adf10378780e2fc981dddc2d545b0444a8d180e |
| 双模式 upload.json | c61d8cdfa1d0314b67b62fe07da7a52cee4c66dc1cd3bc7816bb8e8fb2912506 |
| subtitles-v1-807ad773-4adf1037.zip | dbe7196355e4589ee1c4a70855a9c7088f7f2c21da7f16ceee74f29c7a12baa6 |

## 仅适用于通过审核的新版本

--confirm-rights-review 表示操作者已按当前清单逐项人工核实实际分发权。程序只检查确认和声明是否齐全，无法验证法律权利。缺少确认时在载入供应器前拒绝执行。此选项不能覆盖配置拒绝、空证据、未声明、摘要不匹配或旧包禁令。公开只读副本仍需额外的 --allow-public-read-copy。

默认预演完全离线，不载入 SDK 或凭据。工具按发布版本从 Git 重新装配，对比清单顺序、键、哈希、大小与对象字节。包里的额外文件不参与上传。动态批次需先独立审核并保存该批次清单的 SHA-256。禁止从待上传的未知包直接取值作为审批依据。

```powershell
Get-FileHash -Algorithm SHA256 $BundleZip
Get-FileHash -Algorithm SHA256 (Join-Path $Package 'upload.json')
python -m layout.upload --package "$Package" --origin "$env:COS_ORIGIN" --sha256 "$ReviewedHash"
```

本机受信任的 Python 供应器文件必须在仓库及包目录外，使用绝对路径。实现无参数 get_client()，返回本机已有授权的 qcloud_cos.CosS3Client，使用原桶所在区域、HTTPS 和官方端点。不得打印密钥、签名或 SDK 调试日志。供应器是本机可执行代码，必须由操作者自行信任，不能取自上传包。仅当已有授权支持读取桶版本状态、服务端禁止覆盖、指定前缀的 PutObject 和匿名公开读取时执行。默认不设置对象 ACL，任何模式均不修改桶配置、桶权限或已有对象。版本状态未知、已开启或暂停时停止。

```powershell
python -m layout.upload --package "$Package" --origin "$env:COS_ORIGIN" --sha256 "$ReviewedHash" --provider "$TrustedProvider" --confirm-rights-review --execute
```

默认执行流程如下。

1. 只读检查全部公开来源和目标。快照核对原 COS，新增批次核对固定 GitHub Raw。匿名 GET 拒绝重定向和非 200，只有目标 404 可考虑新建，403 不代表不存在。
2. 再次读取目标。相同即跳过，不同即停。缺失时使用单对象 PUT、EnableMD5 和 ForbidOverwrite='true'。无覆盖降级、无 ACL 设置。先脚本，后模块。
3. 每次成功均以匿名 GET 200 与字节相符为准。超时、并发冲突、内容不符或权限异常中止，不记录未验证成功。保留已写入对象，检查原因后以同一清单重跑。永久冲突改用新模块提交，禁止清理旧键。固定双快照还可执行 layout/package.py --verify new 复查（需同时提供 --origin）。
4. 只在全部成功后使用 release/v1/<mode>/<commit>/<mode>.module，保留并可切回旧订阅。离线回归运行 python -m unittest discover -s tests。安装 cos-python-sdk-v5 的环境会额外模拟 SDK 传输层检查禁止覆盖请求头，已离线测试 1.9.47。

## 私有桶中的逐对象公开只读副本（可选）

只有在操作者已逐字节审核清单、拥有发布授权、明确同意将本次清单内的新版本对象对所有人开放读取时，才可同时使用以下两个开关。每次执行均需本次授权。保持原始 upload.json 格式和对象顺序，使用独立核对过的 SHA-256。仅希望发布一种模式时先按模式单独装配并重新审核对应清单。不得用双模式清单授权单个文件。

```powershell
python -m layout.upload --package "$Package" --origin "$env:COS_ORIGIN" --sha256 "$ReviewedHash" --provider "$TrustedProvider" --confirm-rights-review --execute --allow-public-read-copy
```

* 单独添加 --allow-public-read-copy 仍为离线预演。仅 --execute 保持默认行为，匿名目标 403 即停，PUT 不指定 ACL。没有自动切换。
* 先校验清单、本地文件、固定 Git 依赖及全部匿名公开来源。任何来源未返回 200 或内容不符均在加载凭据之前停止。只有脚本原样复用和模块 script-path 替换通过核验的精确对象才可进入后续步骤。
* 兼容模式下，匿名目标 403 触发同桶同键授权 HEAD。要求本机已有读取对象元数据及版本状态的权限。仅 SDK 明确给出 404 和 NoSuchResource 或 NoSuchKey 时认定缺失。授权 403、未知错误、版本状态无法确认、对象已存在但不可公开读取均停止。即使已有私有对象内容相同，也不会补设 ACL、覆盖或删除。
* 所有目标预检通过后，逐项复查。仅缺失对象的创建请求附加 ACL='public-read' 和 ForbidOverwrite='true'，不调用独立 ACL 写接口，不修改桶策略。写后必须匿名 GET 200 且内容完全一致。未公开则停止，禁止借授权读取判定成功。再次执行时已公开且一致的对象跳过，仍为私有的对象保留并阻止继续。模块始终在脚本之后。
