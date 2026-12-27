# 发布前的元数据审查

**冻结的 129 对象整包及两份原始分包均暂停分发。** 旧订阅、固定提交和已保存的归档未改动。已公开、能下载、哈希相同、配置有声明，均不能单独证明拥有再分发权。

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
