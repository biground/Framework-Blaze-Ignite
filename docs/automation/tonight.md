# 今晚任务：框架层代码健康巡检报告

## 任务背景

Framework Blaze Ignite 的长期目标是成为客户端游戏开发专用的商业化框架。最近两轮自动化已经修正 Entity 模块文档状态，并补齐 Entity 测试真实断言。下一步应继续优先保障项目健康，先用低风险只读巡检找出框架层是否仍存在违反硬性规范的隐患。

本任务只做扫描和报告，不直接修复源码。目标是为后续人工 review 或小步修复提供可复现证据，避免无人值守时误改 public API、测试辅助类型或模块边界。

## 明确范围

- 扫描 `assets/scripts/framework/` 中是否存在 `console.log`、`console.warn`、`console.error`、`console.info`、`console.debug` 等直接 console 调用。
- 扫描 `assets/scripts/framework/` 中显式 `any` 使用，区分生产代码、泛型约束、必要类型逃逸和可疑违规。
- 抽样或系统扫描 public API 中文 JSDoc 风险，重点关注：
  - `export class`
  - `export interface`
  - `export enum`
  - `public` 方法和属性
  - `export function`
- 生成或更新一份自动化巡检报告，建议路径：`docs/automation/health-scan-2026-05-10.md`。
- 更新 `docs/automation/progress.md`，记录扫描命令、发现项数量、最高风险、后续建议。

## 不做什么

- 不修改 `assets/scripts/framework/` 源码。
- 不修改测试、构建配置、`package.json` 或 lock 文件。
- 不跨 demo/runtime worktree 修改文件。
- 不为了消除扫描结果直接批量补 JSDoc 或改类型。
- 不把本任务扩展为 ActionFlow、IAP、存档、脚手架或综合 Demo 实现。
- 不运行需要网络、远端权限、发布权限或密钥的命令。

## 涉及文件或目录

- `assets/scripts/framework/`（只读扫描）
- `docs/automation/health-scan-2026-05-10.md`
- `docs/automation/progress.md`

## 验收标准

- 报告列出实际执行的扫描命令。
- 报告按 `console.*`、显式 `any`、public API 中文 JSDoc 风险分组。
- 每个发现项包含文件路径、行号、简短说明和建议优先级。
- 若没有发现某类问题，报告明确写“未发现”。
- `docs/automation/progress.md` 记录本次执行结果、最高风险和下一步建议。
- `git diff` 只包含自动化报告和自动化进度文档。

## 推荐验证命令

```bash
git status --short
rg -n "console\\.(log|warn|error|info|debug)" assets/scripts/framework
rg -n "\\bany\\b" assets/scripts/framework --glob "*.ts"
rg -n "^(export\\s+)?(abstract\\s+)?(class|interface|enum)\\s+|^export\\s+function\\s+|^\\s+public\\s+" assets/scripts/framework --glob "*.ts"
git diff -- docs/automation/health-scan-2026-05-10.md docs/automation/progress.md
```

如需更精确判断 JSDoc，优先结合上下文人工阅读，不要仅凭单条 `rg` 命令直接下结论。

## 风险和人工 review 重点

- `any` 可能出现在测试辅助、第三方边界或必要类型擦除场景；报告应先分级，不应直接判定全部违规。
- JSDoc 扫描容易误报，例如继承实现、内部类、类型别名附近已有说明；需要保留上下文摘录和人工 review 建议。
- 若发现框架层 `console.*`，这是硬性规范风险，应列为最高优先级后续修复候选。
- 如果扫描结果过多，不要自动修复；按模块聚类并建议拆分后续小任务。
