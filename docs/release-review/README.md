# 发布前的元数据审查

**129 对象旧包及两份旧分包不可上传。** 旧订阅、固定提交和已保存的归档未改动。已公开、能下载、哈希相同、配置有声明，均不能单独证明拥有再分发权。

| 模式 | 原配置数 | 阻塞数 | 仅通过格式检查 | 历史文件（已失效） |
| --- | ---: | --- | ---: | --- |
| replacement | 63 | 59 | 4 | [清单](replacement/22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd/candidate.json) · [审计](replacement/22c2dde56ae7e09b2dd62b27656e5cb29960f7c2e76c9e277eb5b2290e593dfd/audit.json) |
| independent | 62 | 58 | 4 | [清单](independent/f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375/candidate.json) · [审计](independent/f9b03502f15b97d879708c1e3446a92fe1972cae75d40c46af3c14bb5e8f2375/audit.json) |

E.T. 仅存在于原轨模式，publish_authorized 明确为 false，rights_evidence 为空。两个版本的 Coco 和 The Menu 同时缺失这两个字段。两种模式各有相同的 [56 份占位记录](placeholder-exclusions.json)。原先各 60 项的候选均已失效，保留原摘要供审计。审核人还须核查证据是否真实、适用当前版本、公开渠道和用途。两组 4 的成员不同，禁止跨模式复用授权。

## 离线复现

从完整克隆根目录运行 Python 3.11。仅查 Git 文件清单、模块规则、版本锁和资源配置，不读字幕脚本、字幕输入，不访问网络，不载入凭据。每个命令使用未占用的版本目录，已有报告拒绝覆盖。

```sh
# 默认返回非零，只保存审计报告
python -B -m layout.preflight --mode replacement --out ../initial-review
python -B -m layout.preflight --mode independent --out ../initial-review

# 仅重现审计计划。显式排除占位记录及缺失或拒绝项
python -B - <<'PYTHON'
from layout import preflight as p
from pathlib import Path
common = ['2017-coco', '2022-the-menu', *p.pkg.load('../docs/release-review/placeholder-exclusions.json')]
for mode in ('replacement', 'independent'):
    exclude = common + (['1982-et-the-extra-terrestrial'] if mode == 'replacement' else [])
    report, records = p.review(mode, p.pub.DEFAULTS[mode]['version'], exclude=exclude)
    print(p.save(Path('../planned'), report, records))
PYTHON

# 仅运行元数据及模拟传输测试
python -B -m unittest discover -s tests -p test_preflight.py
python -B -m unittest discover -s tests -p test_upload.py
python -B -m unittest discover -s tests -p test_public_copy.py
```

新批次可使用 --commit 指定完整模块提交，独立模式可用 --module 指定 independent/<batch>/dist/independent-unified.module。缺省版本分别取自 layout/releases 下的两份冻结清单。只接受 JSON 布尔值 true 和含文字或数字的字符串证据。拒绝 TBD 等常见占位符及“许可由发布者自行核实”开头的旧提示。声明缺失、非布尔值、空证据或停用均阻止纳入。未知或重复排除、资源冲突或配置歧义直接报错。剩余任何阻塞项或空集合只保留审计报告，退出非零。审计仅记录字段问题、配置摘要和资源标识，不复制证据原文。

## 版本和后续步骤

输出为 <模式>/<audit.json 的 SHA-256>/。candidate.json 仅列拟纳入的资源及相对文件名，明确标记 uploadable=false 和 rights_verified=false。原轨计划 5 个对象，独立轨计划 7 个。候选版本摘要仅用于审计，不能当作 Git 提交或上传清单。原始配置、模块与授权字段不变。

排除选项只适用于规划。完成独立人工审核后，应从获准资源创建新批次并重新构建模块。独立模式还须确保 Master 和 Playlist 不再路由已排除资源。不得仅从旧包移除文件。锁定新脚本与模块提交，重新检查授权、路由、文件哈希、CI 和真机结果。实际发布沿用 release/v1/<模式>/<新模块提交>/。未经明确授权不得上传。工厂生成的批次若缺失声明或证据，同样会被目录仓库拒绝。

## 维护者验收与回退

1. 在实验分支以 `metadata-only:` 开头的提交消息单独触发 Metadata preflight。也可在 Actions 中选择该次运行的 Re-run all jobs，或运行 `gh run rerun <运行编号>`。只有工作流已在默认分支注册时才可使用 workflow_dispatch。无需改动 main。普通提交及 PR 保留原验证流程。
2. 本地从仓库根目录运行 `PREFLIGHT_FROZEN_TREE=1 python -B -S -m layout.check_metadata`。标准库模式仅跳过两项可选 SDK 传输层测试，所有其他测试必须通过。使用已安装 SDK 的环境时去掉 -S。CI 比对 32865e7 的冻结目录 Git 对象 ID，不构建字幕，不加载云端凭据，不提交或上传产物。
3. 核对候选时使用tests/test_metadata_ci.py 中独立保存的摘要、模式和排除列表。工作流成功仅代表元数据、禁令及模拟传输测试通过。候选清单没有上传权限，129 对象旧包不可上传。
4. 验收失败立即停止发布，保留报告、原订阅及旧对象。可用 `git worktree add --detach ../review-baseline 32865e7997a438b75d231922cc3782abaa298da4` 另开只读基线作差异排查。不得使用旧工具绕过审核。修复后在实验分支重新运行轻量验收，无需切换生产分支、回写旧键或改桶权限。

## 跨仓离线验收

在本仓库根目录运行 `python -B -S tests/verify_factory_contract.py <可信工厂本地克隆>`。仅从本地读取工厂 656914b8 的程序、模板、索引与合成测试助手。Git 限本地协议，COS 使用内存模拟。独立运行，不要求轻量 CI 拥有另一仓库的访问权限。

原轨检查 13 种共享证据、文件名、清单和模拟重放。独立轨检查 15 种证据、重复资源、未审核预览阻断和已审核合成批次的 4 个对象。目录两种模式均拒绝 pending 和 placeholder，固定工厂的原轨校验未单独拒绝这两项。
