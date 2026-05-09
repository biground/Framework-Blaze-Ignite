# 夜间自动化验收标准

## 每次运行前

Codex 必须读取：

1. `AGENTS.md`
2. `.codex/AGENTS.md`
3. `docs/module-registry.md`
4. `training/progress.md`
5. `docs/automation/direction.md`
6. `docs/automation/backlog.md`
7. `docs/automation/progress.md`

## 允许的工作

- 读取项目文档、测试、源码和最近改动。
- 在任务边界清晰时修改代码、测试或文档。
- 创建小范围分支或本地补丁。
- 运行本地测试、lint、类型检查和只读 git 命令。
- 更新 `docs/automation/progress.md`。

## 禁止的工作

- 自动合并、推送、发布或写入远端服务。
- 覆盖用户已有未提交改动。
- 修改密钥、token、凭据、私有 URL 或发布配置。
- 在 Framework 层引入 Cocos `cc` 依赖。
- 在模块代码中新增 `console.*`。
- 新增 `any` 类型。
- 未经明确任务要求引入新依赖。
- 在无人值守时做跨模块大重构。

## 完成定义

一次夜间任务只有同时满足以下条件，才算完成：

- 任务范围来自 `backlog.md`，或明确服务于 `direction.md`。
- 改动保持小步可 review。
- 相关测试或检查已经运行，并记录命令和结果。
- 未运行的检查有明确原因。
- `docs/automation/progress.md` 已更新。
- 输出包含：本次目标、改动摘要、验证结果、风险、下一步建议。

## 测试选择

- 文档-only 改动：不强制运行单元测试，但必须检查 Markdown 内容和链接路径。
- 单模块测试改动：优先运行对应模块测试。
- 公共 API 或跨模块改动：运行目标测试后，再运行 `npm test` 和必要的 `npm run lint`。
- Demo worktree 改动：在对应 worktree 执行该 demo 的测试或 serve 验证命令。

## 失败处理

如果无法完成，应停止在安全状态，并在 `progress.md` 记录：

- 阻塞点
- 已尝试的命令
- 失败输出摘要
- 建议用户做的决定
- 下一次可继续的最小任务
