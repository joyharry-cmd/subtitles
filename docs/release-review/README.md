# 发布前的元数据审查

**129 对象旧包及两份旧分包不可上传。** 旧订阅、固定提交和已保存的归档未改动。已公开、能下载、哈希相同、配置有声明，均不能单独证明拥有再分发权。

| 模式 | 原配置数 | 主动排除 | 待人工复核 | 候选文件 |
| --- | ---: | --- | ---: | --- |
| replacement | 63 | E.T.、Coco、The Menu | 60 | [清单](replacement/22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd/candidate.json) · [审计](replacement/22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd/audit.json) |
| independent | 62 | Coco、The Menu | 60 | [清单](independent/f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375/candidate.json) · [审计](independent/f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375/audit.json) |

E.T. 仅存在于原轨模式，publish_authorized 明确为 false，rights_evidence 为空。两个版本的 Coco 和 The Menu 同时缺失这两个字段。其余每份配置仅表示字段符合最低格式要求。审核人还须核查证据是否真实、适用当前版本、公开渠道和用途。两列 60 的成员不同，禁止跨模式复用授权。

## 离线复现

从完整克隆根目录运行 Python 3.11。仅查 Git 文件清单、模块规则、版本锁和资源配置，不读字幕脚本、字幕输入，不访问网络，不载入凭据。每个命令使用未占用的版本目录，已有报告拒绝覆盖。

```sh
# 默认返回非零，只保存审计报告
python -B -m layout.preflight --mode replacement --out ../initial-review
python -B -m layout.preflight --mode independent --out ../initial-review

# 显式排除。只写审计和候选元数据
python -B -m layout.preflight --mode replacement --exclude 1982-et-the-extra-terrestrial --exclude 2017-coco --exclude 2022-the-menu --out ../planned
python -B -m layout.preflight --mode independent --exclude 2017-coco --exclude 2022-the-menu --out ../planned

# 仅运行元数据及模拟传输测试
python -B -m unittest discover -s tests -p test_preflight.py
python -B -m unittest discover -s tests -p test_upload.py
python -B -m unittest discover -s tests -p test_public_copy.py
```

新批次可使用 --commit 指定完整模块提交，独立模式可用 --module 指定 independent/<batch>/dist/independent-unified.module。缺省版本分别取自 layout/releases 下的两份冻结清单。只接受 JSON 布尔值 true 和去除首尾空白后非空的字符串证据。声明缺失、非布尔值、空证据或停用均阻止纳入。未知或重复排除、资源冲突或配置歧义直接报错。剩余任何阻塞项或空集合只保留审计报告，退出非零。审计仅记录字段问题、配置摘要和资源标识，不复制证据原文。

## 版本和后续步骤

输出为 <模式>/<audit.json 的 SHA-256>/。candidate.json 仅列拟纳入的资源及相对文件名，明确标记 uploadable=false 和 rights_verified=false。原轨预期 61 个对象，独立轨预期 63 个。候选版本摘要仅用于审计，不能当作 Git 提交或上传清单。原始配置、模块与授权字段不变。

排除选项只适用于规划。完成独立人工审核后，应从获准资源创建新批次并重新构建模块。独立模式还须确保 Master 和 Playlist 不再路由已排除资源。不得仅从旧包移除文件。锁定新脚本与模块提交，重新检查授权、路由、文件哈希、CI 和真机结果。实际发布沿用 release/v1/<模式>/<新模块提交>/。未经明确授权不得上传。工厂生成的批次若缺失声明或证据，同样会被目录仓库拒绝。

## 维护者验收与回退

1. 在实验分支以 `metadata-only:` 开头的提交消息单独触发 Metadata preflight。也可在 Actions 中选择该次运行的 Re-run all jobs，或运行 `gh run rerun <运行编号>`。只有工作流已在默认分支注册时才可使用 workflow_dispatch。无需改动 main。普通提交及 PR 保留原验证流程。
2. 本地从仓库根目录运行 `PREFLIGHT_FROZEN_TREE=1 python -B -S -m layout.check_metadata`。标准库模式仅跳过两项可选 SDK 传输层测试，所有其他测试必须通过。使用已安装 SDK 的环境时去掉 -S。CI 比对 32865e7 的冻结目录 Git 对象 ID，不构建字幕，不加载云端凭据，不提交或上传产物。
3. 核对候选时使用下列独立保存的摘要、模式和排除列表。工作流成功仅代表元数据、禁令及模拟传输测试通过。候选清单没有上传权限，129 对象旧包不可上传。
4. 验收失败立即停止发布，保留报告、原订阅及旧对象。可用 `git worktree add --detach ../review-baseline 32865e7997a438b75d231922cc3782abaa298da4` 另开只读基线作差异排查。不得使用旧工具绕过审核。修复后在实验分支重新运行轻量验收，无需切换生产分支、回写旧键或改桶权限。

```sh
python -B -m layout.preflight --mode replacement --exclude 1982-et-the-extra-terrestrial --exclude 2017-coco --exclude 2022-the-menu --verify docs/release-review/replacement/22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd --sha256 c4e7405264116395f91b2e409a7e80f839d7461d98a9b4f582b866b00cc40585
python -B -m layout.preflight --mode independent --exclude 2017-coco --exclude 2022-the-menu --verify docs/release-review/independent/f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375 --sha256 5a72c5d402b2b2e7a2423f4a203659da0b13685e4e56c053182a5b37482ad12e
```
