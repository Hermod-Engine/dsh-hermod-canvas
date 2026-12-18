<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-canvas —— Hermod 设计工作区

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [文档门户](https://hermod-engine.github.io/.github/)

> 预发布：`dsh-hermod@0.1.0` 已作为 Hermod Bundle 的一部分发布到 npm。

Hermod 画布是你的机电设计所在的单一工作区。它把产品、域、功能卡与交付物放在同一张工程图上，并把每个决策、风险、检查结果与下一步动作挂到对应节点上。

## 你可以用它做什么

- **在一张工程图上工作。** 四层结构——产品 → 域 → 功能卡 → 交付物——配合类型化边（依赖、提供、接口、机械、产出）、阶段镜头、域分组、平移/缩放/适配、缩略图、键盘导航，以及拖拽改父级与拖端口连线。
- **从需求走到真实产物。** 产品 Inspector 包含需求表单、契约编辑、设计规格与产物生成（原理图、PCB、STEP、外壳、固件），显示真实检查结果、布局指标、连接器开孔、通风槽、可选顶盖（含通风槽数）、固件模板、USB 描述符详情、I²C 设备表与引脚匹配情况。
- **以卡片查看检查与证据。** 六个检查点（提案、选型、电子、机械、跨域、调试）生成 PASS/FAIL、`library_version`、错误码与明细的证据卡。「定位」跳到违规的原理图引脚、几何标注或 PCB 点。
- **就地查看图纸。** 原理图抽屉支持网络/导线高亮与违规标记；3D 装配与 PCB 顶视由真实 STEP 网格渲染（WebGL，不可用时软件光栅），支持干涉盒、DRC 点、可点击标注与证据↔几何双向联动。
- **结构化地做决定。** 决策卡展示选项、带分档/置信度/依据/下游预览的推荐以及自由输入。风险热点按严重级排序。解答、升级（`apply`/`defer`）与选型复核（`keep`/`switch`/`defer`）都会写回契约并把画布打回 `Draft`。
- **管理选型、BOM 与采购。** 20 种选型类型、带不满足原因的候选抽屉、硬约束编辑器、锁定/解锁、替代料及设为主选型、BOM 汇总与 CSV 导出、完整性检查及模拟供应商报价。
- **推进到制造。** 制造包 Inspector 支持生成 Gerber/钻孔/坐标、复查就绪状态、DFM 结果、本地-only SHA-256 交付清单、模拟板厂报价与模拟下单回执。
- **调试与改进。** 调试面板支持症状定位、需实测证据的逐卡建议、确认与静默回流；升级提案窗口；选型复核队列支持批量保留/暂缓、撤销与跨画布对比/回放。
- **始终保持方向。** 顶栏含画布切换、新建画布、诊断包下载、知识飞轮面板与复核对比；`⌘K` / `Ctrl+K` / `/` 搜索标题、MPN、阶段、端口、检查、边与下一动作；历史抽屉；通过 SSE 实时同步其他会话的变更（长轮询回退），冲突时自动重载。

## 架构一览

[![Hermod 画布工作区数据流](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.zh.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.zh.svg)

*画布如何读取快照与工作区投影、发送 revision 安全的修改，并渲染节点、Inspector 标签、图纸与证据。*

## 打开方式

画布通过 DSH 客户端模块加载器注册 `main` 面板与 `sidebar.panellist` 入口。安装 Bundle 后运行 `dsh --profile hermod`，在左侧栏打开 **Hermod** 即可，运行时无需单独的服务器或构建步骤。

## 数据与同步

画布从不把设计事实保存在浏览器中：所有修改都带 revision CAS（`expectedRevision`）发往 Heimdall 的认证 `/hermod/*` 桥。冲突时画布重载权威快照并提示重试。实时更新经 `GET /hermod/events`（SSE）到达，自动回退到 `canvas.watch` 长轮询；断线 2 秒后重试。只有选中的画布 ID、折叠的域等界面便利项保存在本地存储中（带 try/catch）。

诊断包由浏览器从本地端点生成并由你下载，不会发送到远程服务。

## 边界

- 画布需要运行中的 DSH Web 会话与已挂载的 Hermod 插件，不是独立 Web 应用。
- 真实的原理图、PCB、3D 与制造预览依赖已生成的文件及已安装的 KiCad/CadQuery 工具链。
- 共享使用单一 DSH 认证身份，暂不支持按用户权限。
- 不内置调度/自动化：「下一步动作」是供你点击的建议，不是后台任务。

## 开发

```sh
cd dsh-hermod-canvas
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

客户端制品由 esbuild 打包为 DSH 模块加载器格式（`window.__ModuleLoader__.load`），React 作为外部模块提供。客户端测试运行在官方 DSH 客户端测试运行时与 jsdom 上。另见[状态与边界](https://github.com/Hermod-Engine/.github/blob/main/docs/status.zh.md)与[文档门户](https://hermod-engine.github.io/.github/)。
