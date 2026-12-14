<p align="center"><img src="https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod.jpeg" alt="Hermod logo" width="96" height="96"></p>

# dsh-hermod-canvas

[English](README.md) · [中文](README.zh.md) · [Français](README.fr.md) · [Docs portal](https://hermod-engine.github.io/.github/)

> 预发布：Hermod 0.1.0 已发布到 npm（`dsh-hermod@0.1.0` 及七个插件包）；内测仍可通过本地 tarball 安装。

Hermod 的专属设计画布（DSH Web 客户端插件）。它把「提案 → 选型 → 电子 → 机械 → 跨域 → 回流」做成一个可拖拽的主面板：产品需求用表单填写，其余交互以模块拖拽、CCS 决策卡片和常驻的提案修订输入框为主。

## 架构

[![画布工作区数据流](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.zh.svg)](https://raw.githubusercontent.com/Hermod-Engine/dsh-hermod-canvas/main/docs/diagrams/workspace-flow.zh.svg)

*RPC 端点驱动快照与工作区投影；单一选择模型贯穿图、Inspector、图纸抽屉与证据联动。*

## 界面（M26）

[![Hermod M26 工作区](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/workspace.png)](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/workspace.png)

*精密仪器式工作区：组织徽标锚定页头，六阶段镜头带编号，卡片、产物、决策与风险都落在同一张工程图上。*

截图：[选型与候选](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/selection.png) · [图纸预览](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/drawing.png) · [深色模式](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/dark.png) · [390 px 手机布局](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/ui/mobile.png)。

界面导览：[六帧带说明的 GIF](https://raw.githubusercontent.com/Hermod-Engine/.github/main/docs/portal/assets/hermod-flow.gif)。

## 当前状态（M26：精密仪器式工作区 UI）

- 工作区 UI 重构（M26，已完成）：画布在应用页头、侧栏入口与空状态使用 GitHub 组织徽标，并采用由 `Canvas` / `CanvasText` 派生的精密仪器视觉系统，仅保留一种信号橙作为强调色。顶部重构为「品牌 + 画布选择/工具 + 编号六阶段镜头 + 遥测摘要」，导航、Inspector 标签、标题栏式图节点、图纸 Dock、搜索对话框与度量抽屉共享同一套 token。图首次打开为可读的 70%（手机 50%），「适配」仍可显示全图。已在安装态 DSH 的 1440 / 900 / 390 px 与深色模式下验证；真实设计生成原理图（r3）与图纸预览（r4），无控制台错误。

- 生成固件（M25-G，已完成）：设计标签新增「生成固件」，调用 `design.generate` 的 `artifact: "firmware"`，展示工程路径、目标/环境、入口与清单检查结果，并写入 `firmwareBuild` 让现有固件面板运行真实 PlatformIO 构建；设计物化后 workspace 提供 `generate-firmware` 下一动作。客户端测试按原理图 → PCB → STEP → 外壳 → 固件顺序串联。
- 生成外壳（M25-F，已完成）：设计标签新增「生成外壳」，在 `contract.stepPath` 存在后启用。它调用 `design.generate` 的 `artifact: "enclosure"`，展示外壳路径、壁厚/支撑数、包络适配、连接器开孔（「连接器开孔 J1 · front 12×4 mm」）与字节数；workspace 图新增固定 `enclosure` 产物与 `generate-enclosure` 下一动作。客户端测试串联原理图 → PCB → STEP → 外壳，并断言 `PASS · grid` 的板结果与 `2 mm / 4` 的外壳结果。
- 包络感知 PCB 布局（M25-E，已完成）：板卡生成读取设计规格的机械包络；板卡结果新增元件/网络、走线/过孔与包络适配（`PASS · grid`）事实。安装态流程在 120 × 80 × 30 mm 包络内生成 4 × 2 网格、板框 70.32 × 58.16 mm，DRC 0 error，机械容纳检查通过。包络过小时显示 `CANVAS_BOARD_ENVELOPE_TOO_SMALL` 且不改变 revision；客户端测试断言板卡结果中的包络事实。
- 连接感知 PCB 布局（M32，已完成）：板卡结果新增「布局布线」行，展示来自 `design.board.routingMetrics` / `laneOrder` 的 HPWL、总走线长度与总线通道顺序（如 `HPWL 220.16 mm · 走线 597.06 mm · 通道 +3V3 → GND → VIN → SCL → SDA`）；Thor 把去耦电容紧邻 MCU/稳压器放置并按焊盘数排序总线通道，原理图/板生成包含 `C1`/`C2`。
- 固件模板与引脚契约（M33，已完成）：设计规格展示「固件 target · language · N 引脚 · mcuRef」；固件生成结果展示模板/头文件（「模板 / 头文件」）与原理图引脚校验摘要（「引脚校验 U2: 4/4 匹配」）。生成工程包含 `include/hermod_board.h` 与按目标生成的 native / ESP-IDF / Arduino 模板；客户端测试断言规格固件字段、模板头文件与引脚匹配。
- STEP 生成（M25-D，已完成）：「设计生成」标签新增「生成 STEP」，在契约携带 `boardPath` 前保持禁用。点击后以 `artifact: "step"` 调用 `canvas.design.generate`，Thor 经 `kicad-cli pcb export step` 导出生成的板；通过后按新 `Draft` revision 重载画布，显示 STEP 路径、工具与字节数。安装包导出 42,634 B STEP，BRep 包围盒 230.54 × 72.16 × 1.52 mm；客户端测试以假 RPC 覆盖禁用/启用状态、step 载荷与结果面板。
- PCB 生成（M25-C，已完成）：「设计生成」标签在「生成原理图」旁新增「生成 PCB」，以 `artifact: "board"` 调用 `canvas.design.generate`，由 Thor 写出带脚手架布局与简化布线的真实双层 `.kicad_pcb` 并运行 DRC；DRC 通过后按新 `Draft` revision 重载画布，显示板文件路径、工具、元件/网络数与 DRC 警告数。两个生成按钮在运行中互相禁用，失败仅留在面板内，不改变权威 revision。测试中以假 RPC 覆盖，并已在真实 DSH 验证：7 元件 / 5 网络 / 27 条走线 / 22 个过孔，13,456 B，revision 2→3 且保持 `Draft`，真实 DRC 0 error / 0 未连接 / 7 条封装库 warning，无控制台错误。
- 设计生成（M25-B，已完成）：产品节点 Inspector 新增「设计生成」标签，经 `canvas.design.spec` 读取只读设计规格、列出功能块与必填缺口，并调用 `canvas.design.generate` 由 Thor 物化真实 KiCad 原理图。ERC 通过后按新 `Draft` revision 重载画布，显示原理图路径、工具与警告数；规格不完整时禁用生成，失败仅留在面板内，不改变权威 revision。测试中以假 RPC 覆盖，并已在真实 DSH 验证：以环境监测需求打开画布，规格返回 9 个功能块 / 3 个接口 / 2 条电源轨 / 0 缺口；生成写出 20,490 B 原理图，revision 1→2 且保持 `Draft`，`canvas.schematic` 加载出 7 元件 / 5 网络 / 23 条导线。DSH 重启后画布恢复，无控制台错误。

已实现：

- 实时变更推送（M23-E / M30，已完成）：画布订阅 SSE 流 `GET hermod/events?canvasId=<id>&since=<revision>`（`api.watchEvents`）；服务端在本地写入或检测到外部 revision 后推送 `revision` 事件；客户端拉取 `canvas.get`、刷新 workspace 与画布列表并提示「检测到其他会话更新，已同步到 rN」。当流端点返回 404/405/415/501（旧版 Heimdall）时回退到只读 `canvas.watch` 长轮询（`since` 为本地 revision）。断线时 2 秒重试，请求失败保留本地快照；卸载时中止流。真实 DSH 验证：页面只建立 1 条 `GET /hermod/events`、`canvas.watch` 调用 0 次，另一会话 `revise` r19→r20 后 29 ms 内页面更新并显示提示，无控制台错误。
- 多客户端同步（M23-B，已完成）：在 M23-E 之前以 5 秒轮询实现，随后由 `canvas.watch` 长轮询取代，现由 SSE 流（带长轮询回退）取代。

- 知识飞轮（M21-F，已完成）：顶部工作区栏新增「知识飞轮」按钮，打开只读面板，调用 `canvas.knowledge.metrics`（Heimdall → Mimir `recommendationStats`）展示推荐采纳率、采纳/偏离数、过期与分歧目标、按 S/A 分档统计、按目标（stage/field/code）统计与最近偏离列表；面板明确标注「只读，不参与推荐」，数据来自 Kvasir B 级留痕。Mimir 缺失时显示结构化错误。真实 DSH 验证：安装态打开面板显示 `100%` 采纳率、S 档 `1/1`、`sourcing · components` 目标；刷新重新拉取、收起隐藏面板，调用前后画布 revision 不变，无控制台错误。
- 固件构建（M22-B，已完成）：固件面板在清单/引脚检查之外新增「构建环境」输入（预填契约 `firmwareBuild.environment`）、`clean` 复选框与「运行固件构建」按钮，调用 `canvas.firmware.build`（可带内联构建配置与 `expectedRevision`）。构建结果显示 `BUILD PASS`/`BUILD FAIL`、完成时间、`library_version`、PlatformIO 产物（名称/字节/路径）、错误码与证据；构建配置与结果由 Heimdall 在一次 CAS 中写入契约 `firmwareBuild`/`firmwareBuildResult`。工作区固件产物按检查与构建结果派生 `ready`/`failed`，下一动作可直达「运行固件构建」。真实 DSH 验证：`/tmp/brokkr-native` 构建 `native` 环境通过（`program` 33,432 B），debug 门禁 `brokkr` 证据 `passed`；改为未声明的 `missing-env` 后返回 `ENVIRONMENT_NOT_FOUND`、门禁阻断并生成 Critical 热点，UI 显示 BUILD PASS/FAIL 与产物，无控制台错误。
- 跨画布回放（M20-D，已完成）：「复核对比」面板新增「预览回放」。选源画布后可看到逐卡计划（可回放 / 跳过及原因：目标锁定、类型不一致、硬约束不满足、已一致、目标缺卡），每张可回放卡提供「回放到此卡」，也可「回放全部」。应用前使用当前 revision 做 CAS；回放复制主选型与替代料并追加 `sync` 历史，对比结果自动刷新。真实 DSH 验证：目标画布主控单元 RP2040 → 源画布 ESP32-S3（revision 4→5、替代料 RP2040、历史显示「回放」），再次预览显示「已与源画布一致」且不写 revision；锁定返回「目标主选型已锁定，需先解锁」、约束不满足返回 `package 缺少属性值`；无控制台错误。
- 选型复核（M20-A，已完成）：升级 apply 后若卡片已有替代料，决策区自动出现「选型复核」卡片，选项为保留主选型、切换替代料（主选型锁定时不显示）与暂缓；切换由 Heimdall 复用硬约束校验，解答后显示「已保留现选型 / 已切换为 … / 已暂缓复核（记录 Warning 热点）」。复核节点作为最高优先级「下一动作」出现，点击直接打开卡片决策标签。真实 DSH 验证：主控单元 ESP32→RP2040 切换成功（revision 13，原主选型回到替代料）；另一画布点击「暂缓选型复核」后契约写入 `selectionReviews`、Warning 热点 +1，UI 显示结果与提示，无控制台错误。
- 复核批量、撤销与历史（M20-B，已完成）：Dock 新增「选型复核」队列，显示全部待处理复核并提供「全部保留 / 全部暂缓」；切换替代料必须逐卡处理。选型面板新增「选型复核历史」，按时间倒序显示保留、切换、暂缓、自由方案与撤销记录；最近一次仍对应当前主选型的切换提供「撤销切换」，主选型锁定时禁用并提示解锁。撤销成功后主选型与替代料互换，历史追加 undo 记录。真实 DSH 验证：两卡待复核点击「全部暂缓」后队列消失、契约写入 2 条 defer、Warning 热点 2 个；另一画布点击「撤销切换」后主选型恢复 ESP32-S3、历史显示「撤销切换：ESP32-S3-WROOM-1-N8R8」，无控制台错误。
- 批量撤销与跨画布对比（M20-C，已完成）：Dock 新增「可撤销切换」区块，列出各卡当前切换并提供「撤销全部切换」；Heimdall 在写入前统一校验，成功后全部恢复上一主选型。顶部工作区栏新增「复核对比」，可选择另一画布，按卡片标题对比主选型与最近复核结果，差异分为「选型不同 / 复核历史不同 / 仅部分画布存在」，只读不修改画布。真实 DSH 验证：两卡切到 RP2040 后点击「撤销全部切换」，两卡恢复 ESP32-S3、历史追加 undo；与另一画布对比得到 2 处差异（主控单元选型不同、通信接口仅部分存在），无控制台错误。
- 模拟板厂（M19-E，已完成）：制造包 Inspector 新增「模拟板厂」区块，提供 `normal`/`express`/`economy` 场景、数量输入、「模拟报价」与「模拟下单」按钮；报价显示数量、单价、合计、拼板数与交期，回执显示订单号、金额、包校验前缀。区块明确标注「不联网、不产生真实订单」，下单按钮仅在就绪且已报价时可用。订单与报价均写入契约并经统一 CAS 重载。真实 DSH 验证：20×20 mm 就绪包报价 100 片加急 ¥225.15/片、合计 ¥22569、2 天；下单返回 `SIM-700A6966` 且持久化；空画布报价与未报价下单分别返回 `CANVAS_MANUFACTURING_NOT_READY`；UI 经济场景报价 5 片 ¥661.6/11 天并成功下单 `SIM-4485C0D7`，无控制台错误。
- DFM 与交付清单（M19-D，已完成）：制造包 Inspector 新增「DFM 预检」区块（板框尺寸/闭合、拼板片数与利用率、阻抗规则通过数），并在就绪时提供「生成交付清单」按钮；生成后显示文件数/总字节/数量与「仅保存在本机，尚未上传板厂」。DFM 失败的错误会出现在就绪错误列表并阻止交付清单。真实 DSH 验证：20×20 mm 板框闭合、4×4=16 片/64%、53.52 Ω 规则通过；交付清单 7 个文件/4319 B/SHA-256；将目标改为 75 Ω 后 DFM 失败、节点 BLOCKED、交付清单接口返回 `CANVAS_MANUFACTURING_NOT_READY`，无控制台错误。
- 制造包（M19-C，已完成）：工程图固定产物新增「制造包」节点，Inspector 提供「制造包」标签：显示 Gerber/钻孔/坐标文件清单与体积，一键「生成制造包」调用 `canvas.manufacturing.generate`，「重新检查」调用 `canvas.manufacturing.check`；就绪检查以 `READY`/`BLOCKED` 徽标展示，错误与 BOM/DRC warning 分列。生成成功后自动重载工程图并聚焦制造包节点，`CANVAS_REVISION_CONFLICT` 仍走统一重载。真实 DSH 验证：夹具板生成 4 Gerber（含 Edge.Cuts）/1 钻孔/1 坐标行、共 3.3 KB，就绪 READY；删除一个 Gerber 后重新检查显示 `MANUFACTURING_FILE_MISSING`，无控制台错误。
- 模拟供应商报价（M19-B1，已完成）：BOM 明细工具栏新增「模拟报价」场景下拉（正常/缺货/涨价/长交期/无报价）与「刷新报价」按钮，调用 `canvas.quotes.refresh` 把确定性模拟报价写入主选型并重算 BOM 风险，随后重新加载汇总。每次刷新都会采用返回的快照 revision，连续切换场景不再触发 `CANVAS_REVISION_CONFLICT`；若其他会话抢先写入，仍会重载权威快照并提示重试。报价区改为独立一行，窄 Inspector 下标签不再逐字折行。真实 DSH 验证：ESP32-S3 数量 1000，缺货返回 SIMULATED ¥22.12、库存不足+交期过长；正常返回 ¥18.43、风险清空；无报价返回「无报价」；全程无控制台错误。
- 固件引脚一致性（M19-A2，已完成）：固件面板提示 `mcuRef` / `pins[]` 会与原理图交叉校验；manifest 区域显示 MCU 与引脚声明数，检查结果显示「引脚校验：x/y 匹配，n 网络不一致，m 缺失，u 个原理图引脚未声明」，错误码与逐条证据沿用现有错误/证据列表。真实 DSH 验证：`fw-pins-ok`（`mcuRef=R1`、`pin 1 → Net-(R1-Pad1)`）检查通过，`pinCheck` 1/1 匹配、1 个未声明引脚；切换到 `fw-pins-bad`（期望 `WRONG_NET`）返回 `FIRMWARE_PIN_NET_MISMATCH`，无控制台错误。
- 跨域一致性门禁（M19-A，已完成）：`cross_domain` 门禁在契约字段齐全后检查设计树连接的端口方向、类型、电源电压与数据协议，并把契约峰值电流与已绑定电源容量对照。冲突不会静默放行，而是在画布决策区生成「跨域一致性冲突：CODE」卡片（`interfaces.<edgeId>`，4 个选项，`Critical` 热点）和逐边检查证据；选择选项只记录决策，需修改对应卡片选型/连接后重新运行门禁。真实 DSH 验证：`电源分配` 绑定 5.5 V TPS22918、`主控单元` 绑定 3.0–3.6 V ESP32-S3，门禁检查 7 条连接、17/18 项通过，`5v-out → power-in` 报 `INTERFACE_VOLTAGE_MISMATCH`，画布保持 `Draft`，生成 1 个决策节点与 1 个 `Critical` 热点，无控制台错误。
- 采购闭环（M18-A，已完成）：BOM 明细新增「替代」列，展示每行主选型可用的替代料；「导出 CSV」调用只读 `canvas.bom.export`，在浏览器本地下载含 MPN/厂商/数量/引用卡片/报价/风险/约束问题/替代料的采购文件。选型面板的替代料新增「设为主选型」，调用 `selection.alternate.promote`：先由 Heimdall 通过 Mimir 重新校验硬约束，再替换主选型，被替换的原主选型自动回到替代料并标记「原主选型」；主选型锁定时按钮禁用。真实 DSH 验证：「主控单元」解锁后添加 RP2040 替代料并晋升（rev 29→32），主选型变为 RP2040、ESP32 回到替代料；BOM 导出 `hermod-bom-2026-12-07.csv`（2 行、409 B），包含 `ESP32-S3-WROOM-1-N8R8 (Espressif) [主控单元]`，无控制台错误。
- 诊断包（M17-D，已完成）：顶部工作区栏新增「诊断包」按钮，调用只读 `canvas.diagnostics`，在浏览器本地把 `{format,generatedAt,canvas,workspace,canvases,runtime,extras}` 下载为 JSON（文件名含画布 ID 与时间戳）。诊断包包含最近 200 条本地指标与 Kvasir 留痕；Hermod 不上传，UI 提示「仅保存在本机」。真实 DSH 验证：导出文件包含画布、工程图、指标与留痕，revision 不变，无控制台错误。

- 工程图工作区（M16-A）：顶部新增「工程图」视图，单一层级图把 `产品 → 域 → 功能卡 → 设计产物` 四列展开；阶段镜头只做客户端筛选/着色，不调用 `open`/`gate`。左栏是工程大纲与按稳定 ID 排序的「下一动作」，中栏是 SVG 边层 + HTML `<button>` 节点的可平移/缩放画布，右栏 Inspector 展示节点/连接、端口、就绪阻塞与证据引用。
- 图纸生成工作流（M16-B）：产物 Inspector 新增「图纸生成」标签，展示源字段与路径（`schematicPath` / `boardPath` / `stepPath|parts`）、最近生成记录、生成/重新生成、预览与检查按钮，并列出贡献卡片；底部 Dock 提供「图纸任务」队列，按 `原理图 → PCB → BOM → STEP → 机械图纸` 串行生成整套图纸，失败即停止并支持重试。预览只读（不写 revision），生成成功才把 `contract.drawings[artifact]` 写回并打回 `Draft`；机械图纸以隐藏线 SVG 内联渲染。
- 统一工程图工作区（M16-C，已完成）：画布只剩工程图一个视图，顶部「流程视图 / 设计树」切换与经典面板已删除；`HermodCanvas.tsx` 收敛为加载器 + `GraphWorkspace`，需求、契约、修订输入全部迁入图内。Inspector 按节点类型提供「需求」「契约」「选型」「BOM 明细」「调试」「证据」「决策」「图纸生成」标签——选型复用类型下拉/候选抽屉/主选型与替代料；BOM 展示汇总、缺选型与采购完整性检查；调试支持症状提交、候选卡跳转、逐项证据确认与升级提案；证据展示 Thor/Magni 检查并可一键运行门禁、定位原理图/几何；决策支持选项、Mimir 推荐、自由文本与 `fieldValue` 写回。图内新增「图纸视图」抽屉：原理图（内联 SVG、网络/违规定位）、3D 装配（真实 STEP 网格与干涉红框/DRC 红点）、PCB 顶视，证据定位直接打开对应抽屉并聚焦标注，不再切换视图；`SchematicView`/`GeometryView`/`PcbView` 与注记辅助函数已迁至 `src/client/features/visual/`。图内卡片可直接拖拽改父级，输出端口可在 Inspector 选择目标卡片建立类型化连接并断开，卡片支持接受/拒绝/撤回；修订输入预填到 Agent 会话。真实 DSH 验证：产品节点「需求」「契约」标签写回契约并运行机械门禁（revision 24→26，`OUT_OF_ENCLOSURE` 阻断）；接受主控单元建议（Accepted）；拖拽主控单元到电源输入下（revision 27→28，`parentId` 更新）；`电源分配` 的 `5v-out` 连接 `电源输入`（revision 28→29，新增 `provides` 边）；全程无画布控制台错误。
- 选型硬约束与锁定（M17-B，已完成）：选型标签新增「选型硬约束」编辑器（按类型的必需属性提供 min/max/equals/includes），候选卡显示 `不满足：…` 并禁用绑定，主选型支持锁定/解锁（锁定后需解锁才能替换）。真实 DSH 验证：本地候选池中 ESP32 与 RP2040 均满足 `compute.mcu` 必需属性/端口；设置 `package = QFN-56` 后 ESP32 被过滤且绑定被拒，RP2040 绑定成功并保存属性/端口快照；锁定阻止替换、解锁后可替换；`voltageMax ≤ 3` 时已绑定的 ESP32 在 BOM 中产生 `BOM_CONSTRAINT_VIOLATION` warning；UI 显示 3 个属性约束、锁定状态与不满足原因，无控制台错误。
- 固件产物（M17-C，已完成）：工程图固定产物新增「固件」节点，Inspector 新增「固件检查」标签：编辑并保存 `firmwarePath`、运行确定性清单检查、展示 PASS/FAIL、manifest（language/target/entry）与证据列表。检查读取 `hermod.firmware.json` 并验证入口/源文件存在与路径安全，不执行构建命令；失败时产物状态为 `failed` 并生成 Critical「运行固件检查」下一动作。真实 DSH 验证：`/tmp/dsh-test/fw-project` 检查通过（5 条证据、产物 `ready`、无固件下一动作）；缺少 manifest 的项目返回 `FIRMWARE_MANIFEST_MISSING`、产物 `failed` 且生成 Critical 动作；UI 显示 PASS 与 manifest，重跑提示「固件检查通过。」，无控制台错误。
- 升级决策执行（M17-A，已完成）：`upgrade.<cardId>` 决策卡显示结构化升级类型（供电余量/采样精度/接口保护/装配间隙/自检日志/验收项），解答后标注「已纳入本轮升级（写入卡片契约）」或「已暂缓（记录 Warning 热点）」；卡片契约由 Heimdall 确定性写入 `upgrades[]`/`acceptance[]` 或 `deferredUpgrades[]`，暂缓同时在卡片上生成 Warning 热点。真实 DSH 验证：调试通过后 apply 提升「电池与保护」供电余量（revision 4→5，Draft，`contract.upgrades` 与 `acceptance` 写入）；defer「供电与能源」验收项（`deferredUpgrades` + Warning 热点，工作区显示「1 风险」），UI 分别显示两种结果，无控制台错误。
- 驾驶舱交互（M16-D，已完成）：顶部工作区栏提供画布切换（`canvas.list` 的确定性 `title`）、新建空白画布、搜索（`⌘K` / `Ctrl+K` / `/`）与历史抽屉。搜索按节点标题、选型 MPN、阶段/端口/门禁检查、连接与下一动作匹配并稳定排序，↑↓ 选择、Enter 打开；方向键在节点间移动，Esc 清除选择。图右下角新增缩略图，点击可平移视图；窄屏（≤980px）收起左栏，Inspector 变为顶部描边的底部面板。写操作遇到 `CANVAS_REVISION_CONFLICT` 时自动重新读取权威快照并提示重试；布局支持卡片嵌套卡片（按深度缩进），修复了拖拽改父级后子卡从图上消失的问题。真实 DSH 验证：桌面 22 节点/22 缩略块；搜索「主控单元」命中节点、域与连接，Enter 选中并与 Inspector 同步，Esc 清除；历史抽屉显示 30 条记录；新建画布后下拉出现新 ID，切回原画布恢复 22 节点；820px 宽度下左栏隐藏、Inspector 变为底部面板；无控制台错误。

- `main` 主面板 `hermod-canvas` 与 `sidebar.panellist` 侧栏入口；
- 六阶段轨道（提案 / 选型 / 电子设计 / 机械设计 / 跨域校验 / 调试回流）；
- 产品需求表单（唯一的表单入口），提交即写入 Heimdall 画布契约；
- 模块库 → 槽位的 HTML5 拖拽，拖动时显示 Thor/Magni 下游影响预览（`canvas.impact`），拖放即持久化并打回 `Draft`；
- CCS 决策卡片：读取真实决策节点与 Mimir 推荐载荷（`optionId` / `tier` / `confidence` / `basis` / `downstream`），展示推荐依据与每个选项的成本/风险/下游检查；
- 风险热点列表读取真实 `riskHotspots`；
- 「修改提案」输入框：把自然语言请求交给 Agent（预填到新会话的 Composer），由 `hermod_revise_proposal` 应用结构化 patch；
- 「刷新画布」重新读取 Heimdall 的权威状态；
- 电子/机械/跨域/调试阶段画布：可编辑契约 JSON、运行真实门禁（`canvas.gate`），并按阶段展示持久化的 Thor/Magni 证据卡（PASS/FAIL、库版本、错误码、证据明细）；
- 证据联动（P3）：点击证据卡的「关联模块」会按 `canvas.impact` 的检查名映射高亮模块图、选型芯片与已放置槽位，并可一键跳到选型画布查看；
- 真实几何（P4）：机械阶段按契约 `stepPath` 调用 `canvas.mesh`，由 Magni 细分 STEP 的 BRep 三角网格；支持 WebGL（three.js）与 Canvas2D 软件光栅回退，可旋转/缩放并显示三角面、顶点、尺寸、容差与库版本；
- 装配体与证据定位（P5）：契约 `parts` 合并为多部件网格并按部件着色；机械门禁的 `interferenceRegions` 渲染为红色线框盒，电气 DRC 违规项位置渲染为红色标记点（两套渲染路径都支持）；
- 证据↔几何联动（P6）：几何视图提供标注列表（干涉区域/DRC 点），点击即聚焦并高亮为黄色；证据卡的「定位几何」按钮会跳转机械阶段并聚焦对应标注，支持清除定位。机械 `interferenceRegions` 与电气 DRC `violations[].items[].pos` 可直接聚焦——相机对准干涉区/DRC 点并在两套渲染路径中高亮，干涉体积来自门禁 `details.interferenceRegions[].volume`；
- 导线级网络高亮（P9）：Thor 解析 `.kicad_sch` 的导线/结点/标签/符号引脚连通性并映射到网表；画布在选中网络时不仅高亮参考位号，还按坐标匹配 KiCad SVG 的导线 `<path>` 并描边为橙色，网络列表显示每个网络的导线段数；
- 违规定位（P9）：Thor 的 ERC/DRC 违规归一化出 `refs`/`nets`；电子阶段证据卡新增「定位原理图」，点击后加载原理图、自动 250% 放大并滚动到首个违规元件，高亮全部违规参考位号与相连网络；原理图侧同时展示「违规定位」列表（严重级、检查名、元件/网络），点选即聚焦；
- 升级提案窗口（P15）：调试会话显示「已静默回流」后，自动读取 `debug.upgrades` 的确定性升级提案，按「推荐/可选」分组勾选；「生成升级提案」把选中项转换为 CCS 决策节点（`upgrade.<cardId>`，apply/defer），并提示「到流程视图处理」。真实 DSH 验证：5 条升级提案（3 条推荐）生成 3 个升级决策节点，画布保持 `Draft`，流程视图显示「升级提案：提升「电源输入」供电余量」，无控制台错误；
- 实机调试（P14）：设计树顶部新增「实机调试」面板。输入真实现象后调用 `debug.report`，画布高亮被定位的候选功能卡并列出每张卡的可执行建议；每条建议需填入实测证据才能「通过」，全部通过后会话自动 `confirmed` 并显示「已静默回流 B 级知识库」；也可用「整体确认通过」跳过逐条确认（同样要求证据）。真实 DSH 验证：症状「USB 供电不稳定」定位到 5 张卡（供电与能源、电源输入、电池与保护、通信接口、根卡），9 条建议全部带证据通过，Kvasir 落盘 `debug-confirmed` B 级记录，无控制台错误；
- 选型与 BOM（P13）：设计树 Inspector 增加选型类型下拉（支持多级类型）、「查找候选」抽屉、候选卡（MPN/厂商/库存/价格/等级/类型）与主选型/替代料绑定；主选型显示数量、来源、锁定状态与报价，替代料可移除。画布底部「BOM 汇总」按 MPN+厂商汇总数量、引用卡片、报价与风险，并运行采购完整性检查（缺选型 error，库存/MOQ/交期 warning）。真实 DSH 验证：主控卡检索到契约 BOM + ESP32 + RP2040 三个候选，绑定 ESP32 数量 2000，BOM 汇总 2 行/数量 2002/缺选型 9/风险 1，完整性检查返回 9 error + 1 warning；
- 设计树编辑（P12）：卡片可拖拽到另一张卡片上改父级；Inspector 中的输出端口可拖到目标卡片，按端口类型自动建立 `provides`/`interface`/`mechanical` 连接；连接可一键断开。卡片支持「接受建议 / 拒绝 / 撤回」，Inspector 实时显示 `cardReadiness` 的就绪状态与阻塞原因（父卡片、依赖卡片未接受）。真实 DSH 验证：主控卡拖到电源输入下、`power-out` 拖到主控卡新增连接、接受后状态与就绪度更新、断开连接恢复，均无控制台错误；
- 设计树（P11）：顶部新增「流程视图 / 设计树」切换。设计树把提案拆成「树形功能卡 + 类型化依赖边」：中心是可折叠层次的只读树，右侧 Inspector 展示选中卡片的 kind/status、端口、连接与卡片契约；空态提供「生成工程建议树」按钮（调用 `canvas.tree.propose`），生成 17 张功能卡/10 条连接的确定性建议，刷新后从 Heimdall 快照恢复；
- 焊盘映射与引脚级定位（P10）：Thor 把 DRC item 的 PCB 焊盘 UUID 映射为 `ref`/`pin`/`net`（无 UUID 时按位置+网络回退）；画布用 ERC item UUID 与 DRC `ref+pin` 对齐 `canvas.schematic.pins[]`，在原理图对应引脚位置叠加橙色标记，只有明确指向某引脚的 item 才会标记（封装级 item 只高亮元件，不再误标该位号的全部引脚）；真实 DSH 验证：短路板 DRC 定位精确标记 J1.1/J2.1，ERC 定位按 UUID 标记 4 个相关引脚，无控制台错误；
- 原理图视图（P8）：电子阶段通过 `canvas.schematic` 加载 Thor 导出的 KiCad SVG 与解析后的网表；SVG 先去除脚本/事件属性再内联，网络列表点选后按网表节点把对应参考位号的 `<desc>` 文本组高亮为橙色，元件列表点选反向标记相关网络，支持 1×–4× 缩放；KiCad SVG 不携带网络几何 id，导线级高亮需要额外解析 `.kicad_sch` 坐标；
- 客户端测试（P8）：接入官方 `@deepseek-ai/dsh-client-test-runtime`（`SlotTestRuntime` + jsdom），以真实 `apply` 注册路径挂载 `HermodCanvas`，覆盖实时画布/推荐/热点渲染、决策问答 RPC、阶段切换、原理图 SVG 加载与网络高亮；vitest 通过 alias 把 DSH `/client` 入口指向源码并补齐 UI 依赖闭包；
- 双向定位与多视图（P7）：几何场景内的干涉框与 DRC 标记可直接点选（three.js 射线拾取 / Canvas2D 最近标注拾取），反查并激活对应证据卡；标注列表点选同样联动证据卡与「标注来源」横幅，清除定位会同时清空证据卡高亮；新增「3D 装配 / PCB 顶视」视图切换，PCB 顶视基于真实 STEP 网格做俯视投影，同样支持标注点选与定位。

## 数据通道

画布状态由 Heimdall 持有，浏览器通过认证路由 `/hermod/canvas.*` 读写：

```json
{ "type": "client-request", "rpcId": "r1", "method": "canvas.list", "payload": {} }
```

客户端使用 `ctx.connection.rpc.call('/hermod', 'canvas.list', payload)`。鉴权复用 DSH 的连接 Cookie；未认证请求在路由层即被拒绝。所有写操作携带 `expectedRevision`，冲突返回 `CANVAS_REVISION_CONFLICT`。

## 架构

| 面 | 文件 | 说明 |
|---|---|---|
| Host | `src/index.ts` | 仅承载插件身份；画布服务在 Heimdall 侧 |
| Client | `src/client/index.tsx` | 注册 `main` 与 `sidebar.panellist` 槽位 |
| UI | `src/client/HermodCanvas.tsx` | 画布加载器与共享 mutation 处理器 |
| 工作区 | `src/client/workspace/*` | `GraphWorkspace`、Header、Navigator、Inspector、Dock、图纸任务、`DesignPanel` |
| 工程图 | `src/client/graph/*` | 纯函数分层布局、SVG 边层 + HTML `<button>` 节点、pan/zoom/fit、拖拽改父级 |
| 样式 | `src/client/styles.css` | 构建时内联进客户端模块，加载时注入 `<style data-hermod-canvas>` |
| 协议 | `src/client/api.ts` | JSON-RPC 端点类型、设计树类型与 `createCanvasApi` |
| 构建 | `scripts/build.mjs` | tsc 产出 Node 面；esbuild 产出 DSH 客户端制品 |
| 客户端测试 | `tests/client/*.tsx` + `vitest.config.ts` | 官方 SlotTestRuntime（jsdom），源码 alias 与假 RPC |

客户端制品必须调用 `window.__ModuleLoader__.load({ id, factory, meta })`，并通过注入的 `require` 解析 React 等共享模块。`scripts/build.mjs` 负责这层包装，并在构建时校验 React 没有被内联。

## 开发

```sh
cd dsh-hermod-canvas
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` 同时运行 manifest 校验与客户端组件测试：后者使用官方 `@deepseek-ai/dsh-client-test-runtime` 的 `SlotTestRuntime`，在 jsdom 中按真实 `apply` 路径挂载 `HermodCanvas`，并用假 RPC 断言工程图渲染、决策问答（含 `fieldValue`）、证据定位、调试、BOM 与模拟报价（连续刷新携带最新 revision）、制造包生成与重新检查、DFM 展示与交付清单、模拟板厂报价与下单、选型绑定、选型复核、批量复核、撤销切换、批量撤销、跨画布对比与回放、知识飞轮度量、固件构建、SSE 同步（含长轮询回退）、图纸生成、原理图/PCB/STEP 生成、卡片拖拽改父级与端口连线、状态迁移和契约门禁（共 44 个测试）。`vitest.config.ts` 把所有 `@deepseek-ai/*/client` 入口 alias 到对应源码模块（发布包的 `/client` 是 DSH 模块加载器制品），并将测试运行器只用作快照种子的 conversation/chat 入口替换为本地桩。

## 本地挂载

```yaml
# /tmp/hermod-canvas.cordis.yml
- insert:
    - id: hermod-canvas
      name: '/absolute/path/to/dsh-hermod-canvas/lib/index.js'
```

```sh
npx @deepseek-ai/dsh@0.2.2-rc.5 --patch /tmp/hermod-canvas.cordis.yml --profile web --no-open
```

浏览器打开后，左侧栏出现 Hermod 图标，点击进入设计画布。

## 交互约定

- 画布是结构化事实源，对话只是操作入口。
- `Accepted` / `Rejected` 状态下任何变更都打回 `Draft`，并重新校验受影响门禁。
- 决策选项必须携带证据与来源；Mimir 只推荐 S/A 级知识。
- 拖拽不是唯一路径：所有模块与决策都保留键盘/搜索替代入口（后续补齐）。

## 后续

1. 实时立创 API 同步与手工候选导入（需官方凭证）。
2. 固件烧录/调试入口（需真实设备与显式授权，构建已支持）。
3. 选型替代料策略：自动换料建议与缺货降级路径（手工晋升已支持）。
4. 固件选型类型接入本地候选池与 BOM 汇总。
