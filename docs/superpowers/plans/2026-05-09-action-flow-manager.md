# ActionFlowManager 实施计划

> **给 AI 智能体工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实施此计划。步骤使用复选框（`- [ ]`）语法进行跟踪。

**目标：** 实现框架通用 `ActionFlowManager`，支持描述式行为流、内置 Step、互斥队列、最小 checkpoint/restore，并用 HTML 验证页模拟断线和网络场景。

**架构：** 在 `assets/scripts/framework/actionflow/` 新增纯 TypeScript 模块，以 `ActionFlowDefs.ts` 定义契约，`ActionFlowManager.ts` 负责调度和 checkpoint，`steps/` 放内置 Step。持久化、UI、场景、事件、定时器均通过接口注入，保持 Framework 层引擎无关。

**技术栈：** TypeScript strict、Jest、现有 `ModuleBase` / `Logger` / `EventManager` / `TimerManager` / `UIManager` / `SceneManager` 风格。

---

### 任务 1：接口与核心类型

**文件：**
- 创建：`assets/scripts/framework/actionflow/ActionFlowDefs.ts`
- 创建：`assets/scripts/framework/interfaces/IActionFlowManager.ts`
- 测试：`tests/actionflow/action-flow-manager.test.ts`

- [ ] **步骤 1：编写失败测试**

测试 `ActionFlowManager` 尚不存在时导入失败，随后补齐基础模块属性测试：

```typescript
import { ActionFlowManager } from '@framework/actionflow/ActionFlowManager';

test('模块名称和 priority 符合注册表约定', () => {
    const manager = new ActionFlowManager();
    expect(manager.moduleName).toBe('ActionFlowManager');
    expect(manager.priority).toBe(330);
});
```

- [ ] **步骤 2：运行测试验证失败**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：FAIL，报错找不到 `@framework/actionflow/ActionFlowManager`。

- [ ] **步骤 3：定义最小类型和接口**

创建 `ActionFlowDefs.ts`，包含 `ActionFlowContext`、`ActionFlowValue`、`ActionStepConfig`、`ActionFlowDefinition`、`IActionFlowStorage`、`IActionFlowStep`、`IActionStepFactory`、结果类型和事件类型。创建 `IActionFlowManager.ts`，声明 spec 中确认的 public API。

- [ ] **步骤 4：创建最小 Manager**

创建 `ActionFlowManager.ts`，继承 `ModuleBase`，实现 `moduleName = ActionFlowManager`、`priority = 330`、空生命周期。

- [ ] **步骤 5：运行测试验证通过**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：PASS。

### 任务 2：Manager 注册、顺序执行、checkpoint 和 restore

**文件：**
- 修改：`assets/scripts/framework/actionflow/ActionFlowManager.ts`
- 修改：`assets/scripts/framework/actionflow/ActionFlowDefs.ts`
- 测试：`tests/actionflow/action-flow-manager.test.ts`

- [ ] **步骤 1：编写失败测试**

覆盖：注册 flow、重复注册抛错、未注册启动返回 `definitionNotFound`、顺序执行两个测试 step、每个 step 完成后保存 `currentStepId` 为下一个 step、restore 从 snapshot 的 `currentStepId` 继续。

- [ ] **步骤 2：运行测试验证失败**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：FAIL，缺少注册和执行逻辑。

- [ ] **步骤 3：实现最小调度器**

在 Manager 中维护 definitions、running states、queue、step factories、storage、event keys、condition evaluators。实现 `registerFlow`、`registerStepFactory`、`startFlow`、`restoreFlow`、`getFlowState`，并在 step 完成后推进 cursor 和保存 checkpoint。

- [ ] **步骤 4：运行测试验证通过**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：PASS。

### 任务 3：取消、暂停、互斥组和优先级队列

**文件：**
- 修改：`assets/scripts/framework/actionflow/ActionFlowManager.ts`
- 测试：`tests/actionflow/action-flow-manager.test.ts`

- [ ] **步骤 1：编写失败测试**

覆盖：`cancelFlow` 会调用当前 step 的 `cancel`；取消队列中的 flow 会从队列移除；`pauseFlow` 保存当前 step 并停止当前 step；`resumeFlow` 重新执行当前 step；同 `exclusiveGroup` 的 flow 默认排队；priority 高的排在前面；`reject` 策略拒绝启动。

- [ ] **步骤 2：运行测试验证失败**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：FAIL，缺少取消、暂停和队列逻辑。

- [ ] **步骤 3：实现并发控制**

补 `_enqueueFlow`、`_tryStartNextInGroup`、`cancelFlow`、`pauseFlow`、`resumeFlow`，队列按 priority 降序和入队序升序排序。暂停采用“取消当前 step，恢复时重跑当前 step”的第一版策略。

- [ ] **步骤 4：运行测试验证通过**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts`

预期：PASS。

### 任务 4：内置 Step

**文件：**
- 创建：`assets/scripts/framework/actionflow/steps/DelayStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/WaitEventStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/OpenFormStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/WaitFormClosedStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/LoadSceneStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/CheckpointStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/BranchStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/ParallelStep.ts`
- 创建：`assets/scripts/framework/actionflow/steps/CompleteFlowStep.ts`
- 测试：`tests/actionflow/action-flow-steps.test.ts`

- [ ] **步骤 1：编写失败测试**

覆盖每个内置 Step：Timer 延迟完成、Event 唤醒、OpenForm 成功/失败、WaitFormClosed 轮询、LoadScene 轮询和超时、Checkpoint patch context、Branch 选择分支、Parallel all 成功/失败/取消、CompleteFlow 提前完成。

- [ ] **步骤 2：运行测试验证失败**

运行：`npm test -- tests/actionflow/action-flow-steps.test.ts`

预期：FAIL，内置 Step 不存在。

- [ ] **步骤 3：实现内置 Step 和默认 factory 注册**

每个 Step 实现 `IActionFlowStep`。Manager `onInit` 注册默认 factory 和默认条件 evaluator。轮询型 Step 使用 `IActionStepRuntime.waitNextFrame` 或 `TimerManager.addTimer(0.016, ...)` 模拟下一帧，取消时清理 timer / event listener。

- [ ] **步骤 4：运行测试验证通过**

运行：`npm test -- tests/actionflow/action-flow-steps.test.ts`

预期：PASS。

### 任务 5：文档、注册表和 HTML 验证页

**文件：**
- 创建：`assets/scripts/framework/actionflow/README.md`
- 修改：`docs/module-registry.md`
- 修改：`training/progress.md`
- 创建：`docs/superpowers/verification/action-flow-manager.html`
- 测试：`tests/actionflow/action-flow-manager.test.ts`、`tests/actionflow/action-flow-steps.test.ts`

- [ ] **步骤 1：补文档**

README 描述职责、API、Step、checkpoint 语义和限制。模块注册表新增 ActionFlow。训练进度记录模块训练点。

- [ ] **步骤 2：创建 HTML 验证页**

验证页用浏览器端纯 JS 模拟 Flow 执行结果，不向框架倒灌额外逻辑。它覆盖登录弹窗队列、引导压住弹窗队列、断线后从 snapshot 恢复、模拟网络中断后业务自定义 step 失败或等待事件。

- [ ] **步骤 3：运行目标测试**

运行：`npm test -- tests/actionflow/action-flow-manager.test.ts tests/actionflow/action-flow-steps.test.ts`

预期：PASS。

- [ ] **步骤 4：运行全量验证**

运行：`npm test`

预期：PASS。

运行：`npm run lint`

预期：PASS。
