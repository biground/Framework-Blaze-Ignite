# 自动化进度

## 当前状态

- 初始化日期：2026-05-09
- 当前模式：受控开发者模式
- 当前方向：项目健康巡检、测试质量、文档一致性、综合 Demo 准备
- 自动合并：禁止
- 自动推送：禁止

## 最近一次运行

- 日期：2026-05-09
- 类型：初始化
- 目标：创建夜间自动化引导文件
- 结果：已建立 `docs/automation/` 运行契约
- 验证：检查文件结构即可，无代码测试

## 已完成

- 创建自动化方向文件 `direction.md`
- 创建自动化任务池 `backlog.md`
- 创建自动化验收标准 `acceptance.md`
- 创建夜间任务提示词 `nightly-prompt.md`
- 创建跨运行进度文件 `progress.md`

## 当前待办

- [x] 选择第一个夜间自动化试运行任务。
- [ ] 配置 Codex automation 的运行时间和 workspace。
- [ ] 第一次运行后复核 Codex 的任务选择质量。

## 下一次建议

建议首次自动化只做只读巡检：

1. 读取项目规则和自动化文件。
2. 检查 `docs/module-registry.md` 与 `training/progress.md` 的状态差异。
3. 扫描 `console.*`、`any`、缺少 public API 中文 JSDoc 的位置。
4. 只生成报告并更新本文件，不修改源码。

这样可以先验证 Codex 的判断能力，再开放代码修改权限。

## 运行日志

### 2026-05-17 daily 执行

- 执行“SaveProfileManager 存档槽位模块 MVP”：新增 `SaveProfileDefs`、`ISaveProfileManager`、`SaveProfileManager`、SaveProfile 单测和 README，并更新 ServiceKey、模块注册表与训练进度。
- 范围限制在 Framework 纯 TypeScript、DataManager 快照编排、`ISaveProfileStorage` 策略注入、active profile 和关键槽位事件；未引入真实 runtime 存储、schema 迁移、云存档、账号系统、加密压缩或 demo worktree 改动。
- 验证重点：`npm test -- tests/save`、`npm run lint` 和规则扫描；后续人工 review 重点检查 DataManager 边界、active profile 删除语义和并发拒绝策略是否符合预期。

### 2026-05-17 daily 规划

- 本次规划继续优先“拓展框架能力边界”，不选择已有单元测试拓展类任务。
- 自动化记忆显示 2026-05-15 已生成过 InputManager 输入抽象交接包，本次不重复选择该任务。
- 候选聚焦 InputManager 输入抽象、SaveProfileManager 存档槽位、RuntimeCapabilityRegistry 运行时能力登记。
- 推荐下一次执行“SaveProfileManager 存档槽位模块 MVP”：在 DataManager 之上提供存档槽位、元数据、保存/加载/删除/列表能力；范围限制在 Framework 纯 TypeScript、策略存储和 fake storage 单测，不做云存档、加密压缩、版本迁移、账号系统或 Demo 接入。

### 2026-05-13 daily 二次规划

- DataManager 已在当前 daily 分支完成，不再重复规划运行时数据模块。
- 本次候选聚焦“扩展框架能力边界”：InputManager 输入抽象、Save/Profile 存档槽位、ECS 插件 GameModule 桥接。
- 推荐下一次执行“InputManager 输入抽象模块 MVP”：保持 Framework 纯 TypeScript，通过运行时注入输入源，将键盘/手柄/触摸等引擎输入归一为 action state 与 EventManager 事件；范围限制在数字按键/轴、绑定注册、状态查询和帧更新，不做手势、UI 焦点、运行时平台适配或跨 Demo 接入。

### 2026-05-13 daily 执行

- 执行“实现 DataManager 运行时数据模块 MVP”：新增 `DataDefs`、`IDataManager`、`DataManager`、Data 单测和 README，并更新 ServiceKey、模块注册表与训练进度。
- 范围限制在运行时 path 读写、快照导入导出、`IDataStorage` 策略、dirty 标记和 `DataEvents.Changed` 事件；未引入 schema、迁移、云存档、Runtime 或 Demo 改动。
- 验证重点：`npm test -- tests/data` 已覆盖 DataManager 与相邻 DataTable；后续仍需执行 lint 与规则扫描。

### 2026-05-13 daily 规划

- 本次只做规划并生成交接包；`git fetch origin main` 因远端不可读失败，已基于本地 `main` 创建 `codex/daily/2026-05-13`。
- 下一次推荐执行“DataManager 运行时数据模块 MVP”，优先扩展框架能力边界；范围应限制在运行时数据、存储策略、dirty 标记和变更事件，避免扩展到云存档、schema 迁移或跨模块重构。
- 本次不选择已有单元测试拓展类任务；如实现 Data 模块，测试只服务于新模块验收，不做已有模块测试扩写。

### 2026-05-11 daily 二次规划

- 前次推荐的 Timer JSDoc 与 HotUpdate README `console.*` 示例清理已在当前 daily 分支完成，不再作为下一次任务。
- 当前剩余 `console.*` 命中主要位于 package README 示例和历史计划文档；不应把规则文档中的禁止性描述误判为待清理代码。
- 下一次推荐执行 P1 小测试任务：为 `TimerManager` 补充暂停/恢复边界测试，重点覆盖暂停期间 `timeScale` 变化、按 tag 暂停恢复、暂停后移除不触发回调等场景。

### 2026-05-11 daily 后续规划

- Entity 状态一致性已在当前基线完成，不再作为下一次自动化的优先任务。
- 下一次推荐执行 P0 规范一致性小修：清理 `TimerManager` JSDoc 与 HotUpdate README 示例中的 `console.*` 用法，验证目标文件不再命中 `console.`。

### 2026-05-11 daily 规划

- 固定分支/工作树契约切换为 `codex/daily/YYYY-MM-DD` 与 `.worktrees/codex-daily-YYYY-MM-DD`。
- 首个推荐执行任务选择 P0 文档一致性修正：对齐 `docs/module-registry.md` 中 Entity 模块状态与 `training/progress.md`。
- `Data` 模块仍应保持待开发；不要将 DataTable 完成状态误套到 Data 模块。

### 2026-05-09 初始化

- 建立夜间自动化引导文件。
- 暂不修改根级 `AGENTS.md`，避免覆盖现有项目规则。
- 工作区存在其他未提交改动，自动化后续运行必须先检查 `git status --short`。
