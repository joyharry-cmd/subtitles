# independent · 新增独立简中轨

[公共目录](common/) 中 master.in 保留 CC 兼容修复。build.py 仅生成指向 preview.invalid 的本地预览，test.cjs 在模拟环境验证。运行合成验收：

    python -m unittest discover -s tests -p test_modes.py

[逐片目录](movies/) 使用独立工作区。仅对已逐片核验的自有输入运行：

    python independent/common/build.py --inputs <工作区>/movies --out <新建预览目录>

实验批次 single-62 的模块提交为 4adf10378780e2fc981dddc2d545b0444a8d180e，脚本固定在 bc7c15ae6d726e1707a0bbb84947b9ce30245342。原实验分支与地址保留，未通过发布审核，不提供 main 正式入口。真机验收仍待完成。不可将预览当作订阅或直接上传。
