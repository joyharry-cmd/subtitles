# v1 分发与恢复

从可信的完整克隆根目录运行，使用 Python 3.11。包目录应含 upload.json 和 objects/，也可含 SHA256SUMS。解压至仓库外的空目录，勿从分发包加载可执行代码。仅发布已获授权且公开的版本。未通过真机验收的实验版本继续标记为实验，不切换订阅。

## 首批交付

| 项目 | SHA |
| --- | --- |
| replacement | 807ad773b2dd4561adb071ed105a7cf8a04afb42 |
| independent | 4adf10378780e2fc981dddc2d545b0444a8d180e |
| 双模式 upload.json | c61d8cdfa1d0314b67b62fe07da7a52cee4c66dc1cd3bc7816bb8e8fb2912506 |
| subtitles-v1-807ad773-4adf1037.zip | dbe7196355e4589ee1c4a70855a9c7088f7f2c21da7f16ceee74f29c7a12baa6 |

## 本机操作

默认预演完全离线，不载入 SDK 或凭据。工具按发布版本从 Git 重新装配，对比清单顺序、键、哈希、大小与对象字节。包里的额外文件不参与上传。动态批次需先独立审核并保存该批次清单的 SHA-256。禁止从待上传的未知包直接取值作为审批依据。

```powershell
Get-FileHash -Algorithm SHA256 $BundleZip
Get-FileHash -Algorithm SHA256 (Join-Path $Package 'upload.json')
python -m layout.upload --package "$Package" --origin "$env:COS_ORIGIN" --sha256 "$ReviewedHash"
```

本机受信任的 Python 供应器文件必须在仓库及包目录外，使用绝对路径。实现无参数 get_client()，返回本机已有授权的 qcloud_cos.CosS3Client，使用原桶所在区域、HTTPS 和官方端点。不得打印密钥、签名或 SDK 调试日志。供应器是本机可执行代码，必须由操作者自行信任，不能取自上传包。仅当已有授权支持读取桶版本状态、服务端禁止覆盖、指定前缀的 PutObject 和匿名公开读取时执行。无需改变任何权限或桶配置。版本状态未知、已开启或暂停时停止。

```powershell
python -m layout.upload --package "$Package" --origin "$env:COS_ORIGIN" --sha256 "$ReviewedHash" --provider "$TrustedProvider" --execute
```

1. 只读检查全部公开来源和目标。快照核对原 COS，新增批次核对固定 GitHub Raw。匿名 GET 拒绝重定向和非 200，只有目标 404 可考虑新建，403 不代表不存在。
2. 再次读取目标。相同即跳过，不同即停。缺失时使用单对象 PUT、EnableMD5 和 ForbidOverwrite='true'。无覆盖降级、无 ACL 设置。先脚本，后模块。
3. 每次成功均以匿名 GET 200 与字节相符为准。超时、并发冲突、内容不符或权限异常中止，不记录未验证成功。保留已写入对象，检查原因后以同一清单重跑。永久冲突改用新模块提交，禁止清理旧键。固定双快照还可执行 layout/package.py --verify new 复查（需同时提供 --origin）。
4. 只在全部成功后使用 release/v1/<mode>/<commit>/<mode>.module，保留并可切回旧订阅。离线回归运行 python -m unittest discover -s tests。安装 cos-python-sdk-v5 的环境会额外模拟 SDK 传输层检查禁止覆盖请求头，已离线测试 1.9.47。
