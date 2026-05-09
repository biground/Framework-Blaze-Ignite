# Framework Blaze Ignite — Codex Workflow Addendum

> 本文件参考 Everything Claude Code 的 Codex 专用说明进行轻量适配。
> 根目录 `AGENTS.md` 始终是本仓库最高优先级项目规则；本文件只补充 Codex 工作流。

---

## 使用原则

1. **项目规则优先**：任何 ECC 风格流程都不得违反本仓库的 TypeScript strict、禁止 `any`、禁止模块代码使用 `console`、Framework 层禁止依赖 `cc` 等硬性规则。
2. **小步验证**：代码变更后优先运行最贴近变更范围的测试；跨模块或公共 API 变更再运行 `npm test`、`npm run lint` 或覆盖率命令。
3. **TDD 倾向**：新增功能或修复缺陷时，先补能暴露目标行为的测试，再实现，再重构。
4. **安全边界**：涉及网络、发布、推送、合并、凭据、第三方资源写入时，默认只读分析；执行外部写操作前必须获得用户明确授权。
5. **保留本地状态**：不得覆盖用户未提交改动；修改前后用 `git status` / `git diff` 理解工作区状态。

---

## 需求澄清与方案分歧

- 默认认为用户的 prompt 可能不是完整专业需求；不要把模糊点当成已经确定。
- 当需求存在歧义、范围不清、验收标准不明确、实现路径有多种合理选择，或可能影响架构、数据结构、模块边界、用户体验时，先使用 brainstorming 与用户讨论。
- brainstorming 阶段必须逐一澄清关键问题，并提出 2-3 种可选方案，说明取舍、风险和推荐方案。
- 在本仓库中触发 brainstorming 时，先读 `training/progress.md`、`docs/module-registry.md` 和相关模块文档，再结合培训目标提出方案。
- 只有当需求、成功标准、约束和推荐方案清晰后，才开始执行代码、配置或文档修改。
- 若需求已经明确且风险低，可以直接执行，但执行前要简短说明理解和即将采取的动作。

---

## Codex 执行流程

### 普通代码任务

1. 读取 `training/progress.md`、`docs/module-registry.md` 和相关模块 `README.md`。
2. 明确变更范围、模块 priority、接口依赖和测试位置。
3. 先写或更新测试。
4. 实现最小满足需求的代码。
5. 运行目标测试，必要时运行 lint / 全量测试。
6. 总结变更、验证结果和剩余风险。

### Bug 修复

1. 先复现或定位失败路径。
2. 写一个会失败的回归测试。
3. 修复实现，避免只改测试掩盖问题。
4. 验证回归测试和相邻测试。

### Review 任务

1. 按严重程度列出问题，优先指出正确性、架构、类型安全和性能风险。
2. 每条问题必须包含文件和行号。
3. 没有发现问题时，说明已检查范围和仍未覆盖的风险。

---

## 多 Agent / MCP 约束

- 只有当用户明确要求并行 agent、委派或多 agent 工作时，才使用子 agent。
- MCP、GitHub、Playwright、搜索类工具默认用于读取、检查和验证；会改变远端状态的操作必须先征得用户同意。
- 不自动修改全局 `~/.codex/config.toml`。如需引入 ECC 推荐的 MCP 配置，先给出本地方案和影响范围。

## Obsidian 笔记约定

- 本工作目录相关笔记默认写入 `/Volumes/Extreme SSD/BigroundObsidianVault/开发相关/GameFramework-Cocos`。
- 已配置 Codex MCP server `obsidian-vault` 指向 `/Volumes/Extreme SSD/BigroundObsidianVault`；需要通过 MCP 读写笔记时优先使用该服务。
- 写 Obsidian 学习笔记、复盘、决策记录或技术总结时，必须先使用 `$narrative-writer` skill；笔记应按真实问题、错误直觉、失败原因、最终方案、证据和迁移规则组织。

---

## 提交前检查

提交或推送前至少确认：

- `git diff` 中没有无关改动。
- 没有硬编码密钥、token、密码或私有 URL。
- 模块代码没有 `console.*` 调用。
- Framework 层没有引入 `cc`。
- Public API 有中文 JSDoc。
- 相关测试、lint 或类型检查已运行；若未运行，必须说明原因。

## Git 提交规范

- Commit message 使用中文，必须具体描述本次提交做了什么。
- 使用 Conventional Commits 前缀，可带中文 scope，例如 `feat(行为编排): 新增可恢复 ActionFlow 管理器`。
- 常用前缀：`feat` / `fix` / `chore` / `docs` / `refactor` / `test` / `perf`。
- 避免 `update`、`misc`、`调整代码` 这类无法用于 review 和追溯的提交信息。
