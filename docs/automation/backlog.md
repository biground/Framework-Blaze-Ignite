# 自动化任务池

## P0：先保持项目健康

- 检查 `npm test`、`npm run lint` 是否可稳定通过；失败时只修复与当前失败直接相关的问题。
- 扫描并记录框架层 `console.*`、`any`、缺少中文 JSDoc 的 public API。
- 检查 `docs/module-registry.md` 与 `training/progress.md` 的模块状态是否一致，提出或完成低风险修正。
- 检查近期新增模块的导出、接口 README、测试命名和路径别名是否一致。

## 已入池候选任务

- [x] 优先级：P0
  任务：补齐 `tests/entity/entity-manager.test.ts` 中的 TODO/空测试，将已有 31 个占位用例改为真实断言，证明 EntityGroup 复用、EntityManager 分组、批量隐藏、回调、错误路径和 shutdown 行为。
  验证：`npm test -- tests/entity`
  风险：中低，主要是空测试变为真实断言后可能暴露实现缺陷；若涉及公共 API 语义分歧，应停止并记录方案，不扩大重构。
  备注：2026-05-09 夜间执行已完成；31 个测试标题均已改为真实行为断言，`npm test -- tests/entity` 通过。

- [ ] 优先级：P0
  任务：执行框架层代码健康巡检，扫描 `assets/scripts/framework/` 中的 `console.*`、显式 `any`、public API 中文 JSDoc 风险，并生成自动化巡检报告。
  验证：`rg` 扫描命令可复现；报告列出命令、发现项、风险等级和后续建议。
  风险：低；今晚以只读扫描和报告为主，不直接做大范围源码修复，避免误改 public API 或测试辅助类型。
  备注：2026-05-10 方向规划选择为下一次 22:00 小任务；项目健康优先级高于继续扩展新能力。

- [x] 优先级：P0
  任务：核对并修正模块状态文档一致性，重点检查 `Entity`、`Data`、`DataTable`、`ActionFlow` 在 `docs/module-registry.md`、`training/progress.md`、模块 README 与实际文件中的状态是否一致。
  验证：`git diff -- docs/module-registry.md training/progress.md docs/automation/progress.md`，必要时运行 `npm test -- tests/entity tests/datatable tests/actionflow`
  风险：低，主要是文档一致性；若发现代码实际状态与文档冲突，不改源码，只记录并停止。
  备注：2026-05-09 夜间执行已完成；`Entity` 注册表状态、API 和依赖摘要已对齐。

- [ ] 优先级：P1
  任务：为 `ActionFlowManager` 补充商业项目常见中断恢复边界测试，例如暂停后恢复、互斥队列恢复、缺失 StepFactory 的错误路径。
  验证：`npm test -- tests/actionflow`
  风险：中，可能暴露恢复语义歧义；若需要改公共 API，应停止并输出方案。
  备注：ActionFlow 是商业化框架的高价值能力，但首个夜间任务不宜直接改行为。

- [ ] 优先级：P2
  任务：整理最小综合 Demo 接入清单，明确 Resource、UI、Entity、Timer、ActionFlow、Debug 的演示路径和验证命令。
  验证：检查生成的清单覆盖模块、入口、验证方式和不做范围。
  风险：低到中，容易扩大为 Demo 实现；无人值守时只做清单，不跨 worktree 大量改动。
  备注：服务 Week 7 综合 Demo 与面试展示，但优先级低于项目健康巡检。

## P1：提升框架可维护性

- 为核心模块补充边界测试：Event、ObjectPool、Timer、Resource、UI、ActionFlow。
- 为错误路径补充回归测试，确保错误消息符合 `[模块名] 描述性消息` 格式。
- 补充模块 README 的最小用法、设计取舍和常见坑。
- 为培训材料补充面试问答：模块设计、生命周期、事件系统、对象池、DI、FSM、热更新。
- 整理综合 Demo 接入清单，明确哪些模块需要被实际演示。

## P2：准备综合 Demo 和面试冲刺

- 设计一个最小综合 Demo 骨架，展示 Resource、UI、Entity、Timer、ActionFlow、Debug 的协作。
- 为 Demo worktree 生成接入检查清单，但不在无人值守时跨 worktree 大量改动。
- 为 Code Review 训练生成待审查样例或 review checklist。
- 将已有模块的关键设计总结成可复述的面试答案。

## 任务记录格式

新增任务时使用以下格式：

```md
- [ ] 优先级：P1
  任务：为 TimerManager 补充暂停/恢复边界测试
  验证：npm test -- tests/timer
  风险：低，只涉及测试文件
  备注：覆盖 pause 后 timeScale 变化的场景
```

## 已知注意点

- `docs/module-registry.md` 中的模块状态可能与 `training/progress.md` 存在历史不一致，自动化需要先核对再修改。
- Demo 相关开发应优先在对应 `.worktrees/demo*` 中进行，main 分支保持框架仓库定位。
- 若任务会影响公共 API，应停止并输出方案，而不是直接改。
