# 自动化任务池

## P0：先保持项目健康

- 检查 `npm test`、`npm run lint` 是否可稳定通过；失败时只修复与当前失败直接相关的问题。
- 扫描并记录框架层 `console.*`、`any`、缺少中文 JSDoc 的 public API。
- 检查 `docs/module-registry.md` 与 `training/progress.md` 的模块状态是否一致，提出或完成低风险修正。
- 检查近期新增模块的导出、接口 README、测试命名和路径别名是否一致。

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
