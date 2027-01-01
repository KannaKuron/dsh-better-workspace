# dsh-better-workspace

[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

简体中文 | [English](README_EN.md)

> 在 DeepSeek Harness 左侧栏整理工作区和会话。按项目分组，也可以跨项目查看哪些会话在等你回复。

## 安装

**桌面端**：在「插件」里安装 `dsh-better-workspace`。

**Web 端**：运行下面的命令，然后重启 DSH。

```bash
dsh plugin --profile web add dsh-better-workspace
```

## 分组标签与状态筛选

**只看需要你回应的会话**：点「全部」，切到「平铺」，再点「待处理」。等你批准、回答问题或审核计划的会话会集中列出来。想只看一个项目，点上方对应的标签就行。

<img src="docs/screenshots/8-workspace-status.png" width="290" alt="平铺视图中只显示四条待处理会话，未读和待处理都有提醒灯">

绿灯表示有未读的成功结果，橙灯表示有事等你处理。悬停看数量。想找报错的会话，选「失败」。

筛选按钮右上角会按对应会话显示状态灯（进行中是旋转圆环，失败是红灯）；工作区 / 分组标签右上角也会亮一盏最高优先级的状态灯（失败 > 待处理 > 进行中 > 未读）。这两组灯都可以在外观设置里单独关闭。

搜索沿用当前标签和状态。想扩大范围，点上方「全部」，不必重输关键词。

## 整理项目

1. 点「工作区」旁的**图层图标**，新建分组，比如「客户项目」。旁边的文件夹加号用来添加工作区。
2. 把工作区拖进组里，或右键选「移动到分组…」。工作区里的会话也可以分组，但不能跨工作区移动。
3. 点上方标签切换分组。还没分组时，标签直接显示顶层工作区的名字，改名后也会跟着变。点父工作区就能看到子工作区。

分组不会移动磁盘上的文件。删除分组时，里面的工作区和会话会保留。

## 新会话放在哪？

在同一个工作区里，新会话会优先跟着上一条会话进组。没有可沿用的组时，只有一个组就直接加入，多个组才会询问。按 `Esc` 可跳过。

在「插件 → 更好的工作区 → 树与列表」里，可以分别关闭「工作区分组标签」「布局与状态筛选条」和「新会话自动归组」。前两项默认开启；点选项旁的回转箭头会还原为 DSH 原生默认（关闭）。

## 跟随 DSH 默认值

设置项旁的回转箭头只还原该项。会话数量选 **DSH** 时，默认显示 5 条，按顺序展开至前 50 条中需关注或当前打开的会话。手动选「5」或「全部」是独立的偏好。

想直接用官方界面并跟随更新？在插件设置里打开「使用 DSH 原生工作区」。侧栏和新会话选择器交回 DSH，增强标签、分组和自动归组暂停。切回来时，分组和偏好都还在。

[查看树形列表](docs/screenshots/7-workspace-tabs.png) · [查看分组设置](docs/screenshots/9-tree-settings.png) · [自定义外观](docs/screenshots/3-appearance-dialog.png)

---

[更新记录](https://github.com/KannaKuron/dsh-better-workspace/releases) · [反馈问题](https://github.com/KannaKuron/dsh-better-workspace/issues) · [MIT](LICENSE)
