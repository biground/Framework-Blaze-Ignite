# ActionFlowManager 设计规格

## 背景

当前框架已经具备 UI、事件、场景、定时器、FSM、Procedure 等基础模块，但缺少一种通用的“行为编排”能力。业务可以用现有模块硬编码登录弹窗队列或新手引导，但在以下场景中会快速变复杂：

- 登录后按顺序弹出月卡、签到、活动等 UI，并支持取消队列。
- 玩家升级后触发功能解锁 UI，播放演出，再接一段强制引导。
- 引导中需要等待玩家点击、打开窗口、领取奖励、跳转场景、等待战斗结束、再回主界面。
- 流程中途崩溃或断线后，重登需要从某个步骤继续，而不是从头重播所有动作。

这个需求不应落成 `GuideManager`，因为新手引导只是其中一种用法。框架层需要一个更通用的 `ActionFlowManager`，负责把多个异步动作按顺序、分支或并行关系编排起来，并提供最小 checkpoint/resume 能力。

## 目标

第一版 `ActionFlowManager` 需要支持：

- 描述式 `ActionFlowDefinition` 注册行为流。
- 通过 `StepFactory` 把描述式 step config 转换为可执行 step。
- 顺序执行 step，并在每个 step 成功完成后自动写 checkpoint。
- 支持取消、暂停、恢复、重登后 restore。
- 支持 `exclusiveGroup` 和 `priority`，解决强制引导与登录弹窗队列的互斥和排序。
- 内置常用 step：延迟、等待事件、打开 UI、等待 UI 关闭、加载场景、显式 checkpoint、分支、并行、完成 flow。
- 持久化通过策略接口注入，Framework 层不依赖 Cocos 或浏览器 API。
- 所有 public API 提供中文 JSDoc，遵守 strict TypeScript、禁止 `any`、禁止 framework 层依赖 `cc`。

## 非目标

第一版不做：

- `RetryStep` 自动重试。
- `TransactionStep` 事务或回滚。
- `GuideMaskStep` 新手引导遮罩。
- 策划编辑器、可视化流程编辑器、完整 DSL。
- 服务端强一致事务恢复协议。
- 并行子 step 半完成状态的细粒度 checkpoint。

## 模块位置与依赖

建议新增文件结构：

```text
assets/scripts/framework/actionflow/
  ActionFlowManager.ts
  ActionFlowDefs.ts
  steps/
    DelayStep.ts
    WaitEventStep.ts
    OpenFormStep.ts
    WaitFormClosedStep.ts
    LoadSceneStep.ts
    CheckpointStep.ts
    BranchStep.ts
    ParallelStep.ts
    CompleteFlowStep.ts
  README.md

assets/scripts/framework/interfaces/
  IActionFlowManager.ts

tests/actionflow/
  action-flow-manager.test.ts
  action-flow-steps.test.ts
```

建议模块名和优先级：

```text
moduleName: ActionFlowManager
priority: 330
```

`ActionFlowManager` 属于上层逻辑模块。它依赖多个已存在的框架能力，但依赖方式以接口注入为主：

- `IEventManager`：`WaitEventStep`、流程事件广播。
- `ITimerManager`：`DelayStep`、轮询型 step 的 timeout。
- `IUIManager`：`OpenFormStep`、`WaitFormClosedStep`。
- `ISceneManager`：`LoadSceneStep`。
- `IActionFlowStorage`：checkpoint 持久化策略。
- `Logger`：日志输出。

## 核心接口

`IActionFlowManager` 提供面向业务层的稳定契约：

```typescript
export interface IActionFlowManager {
    /** 设置事件管理器 */
    setEventManager(eventManager: IEventManager): void;

    /** 设置定时器管理器 */
    setTimerManager(timerManager: ITimerManager): void;

    /** 设置 UI 管理器 */
    setUIManager(uiManager: IUIManager): void;

    /** 设置场景管理器 */
    setSceneManager(sceneManager: ISceneManager): void;

    /** 设置 checkpoint 存储策略 */
    setStorage(storage: IActionFlowStorage): void;

    /** 注册行为流定义 */
    registerFlow(definition: ActionFlowDefinition): void;

    /** 注册自定义 Step 工厂 */
    registerStepFactory<TConfig extends ActionStepConfig>(
        type: string,
        factory: IActionStepFactory<TConfig>,
    ): void;

    /** 注册等待事件 Step 可使用的事件键 */
    registerEventKey<T>(eventName: string, key: EventKey<T>): void;

    /** 注册自定义条件求值器 */
    registerConditionEvaluator<TCondition extends ActionFlowCondition>(
        type: string,
        evaluator: IActionFlowConditionEvaluator<TCondition>,
    ): void;

    /** 启动行为流 */
    startFlow(flowId: string, context?: ActionFlowContext): ActionFlowStartResult;

    /** 取消行为流 */
    cancelFlow(flowId: string): boolean;

    /** 暂停行为流 */
    pauseFlow(flowId: string): boolean;

    /** 恢复已暂停行为流 */
    resumeFlow(flowId: string): boolean;

    /** 从存储快照恢复行为流 */
    restoreFlow(flowId: string): ActionFlowRestoreResult;

    /** 获取行为流运行状态 */
    getFlowState(flowId: string): ActionFlowState | null;
}
```

## 描述式 FlowDefinition

第一版采用“描述式定义 + StepFactory”方案。业务层可以在 TypeScript 中注册定义，后续 DataTable 或 JSON loader 只要生成同样的数据结构即可接入。

```typescript
export interface ActionFlowDefinition {
    /** 行为流唯一 ID */
    readonly flowId: string;
    /** 定义版本，用于 restore 时校验 */
    readonly version: number;
    /** 优先级，值越大越优先 */
    readonly priority: number;
    /** 互斥组，同组同一时间只允许一个 flow 运行 */
    readonly exclusiveGroup?: string;
    /** 同组冲突时的处理策略，默认 enqueue */
    readonly conflictPolicy?: ActionFlowConflictPolicy;
    /** 行为步骤列表 */
    readonly steps: readonly ActionStepConfig[];
}

export type ActionFlowConflictPolicy = 'enqueue' | 'reject';
```

基础 step config：

```typescript
export interface ActionStepConfig {
    /** Step 类型，用于匹配 StepFactory */
    readonly type: string;
    /** Step 在当前 flow 内的唯一 ID */
    readonly stepId: string;
}
```

示例：

```typescript
actionFlowManager.registerFlow({
    flowId: 'equip_unlock_guide',
    version: 1,
    priority: 1000,
    exclusiveGroup: 'main-ui-flow',
    conflictPolicy: 'enqueue',
    steps: [
        { type: 'openForm', stepId: 'openUnlock', formName: 'FeatureUnlockForm' },
        { type: 'waitFormClosed', stepId: 'waitUnlockClosed', formName: 'FeatureUnlockForm' },
        { type: 'waitEvent', stepId: 'waitEquipClicked', eventName: 'equip.clicked' },
        { type: 'loadScene', stepId: 'loadBattleScene', sceneName: 'BattleScene' },
        { type: 'waitEvent', stepId: 'waitBattleEnd', eventName: 'battle.ended' },
        { type: 'loadScene', stepId: 'returnMainScene', sceneName: 'MainScene' },
        { type: 'completeFlow', stepId: 'complete' },
    ],
});
```

## Context 与持久化数据类型

持久化 context 必须是 JSON 安全数据，不能存函数、节点引用、类实例或模块实例。

```typescript
export type ActionFlowValue =
    | string
    | number
    | boolean
    | null
    | readonly ActionFlowValue[]
    | { readonly [key: string]: ActionFlowValue };

export type ActionFlowContext = Record<string, ActionFlowValue>;
```

Step 的运行时临时状态由 step 实例自己管理，不写入 checkpoint。需要恢复的业务进度必须写入 context。

## Step 执行模型

Step 是最小可恢复单元。Manager 启动某个 step 后，step 通过 runtime 回调通知完成、失败或更新上下文。

```typescript
export interface IActionStepFactory<TConfig extends ActionStepConfig = ActionStepConfig> {
    /** 根据配置创建可执行 Step */
    create(config: TConfig, services: IActionFlowStepServices): IActionFlowStep<TConfig>;
}

export interface IActionFlowStepServices {
    /** 事件管理器 */
    readonly eventManager: IEventManager | null;
    /** 定时器管理器 */
    readonly timerManager: ITimerManager | null;
    /** UI 管理器 */
    readonly uiManager: IUIManager | null;
    /** 场景管理器 */
    readonly sceneManager: ISceneManager | null;
    /** 事件名映射表 */
    readonly eventKeys: ReadonlyMap<string, EventKey<unknown>>;
}

export interface IActionFlowStep<TConfig extends ActionStepConfig = ActionStepConfig> {
    /** 步骤配置 */
    readonly config: TConfig;

    /** 执行步骤 */
    execute(runtime: IActionStepRuntime): void;

    /** 取消步骤，释放监听、定时器或临时状态 */
    cancel(runtime: IActionStepRuntime): void;
}

export interface IActionStepRuntime {
    /** 当前 flow ID */
    readonly flowId: string;
    /** 当前 step ID */
    readonly stepId: string;
    /** 当前可持久化上下文 */
    readonly context: ActionFlowContext;

    /** 合并上下文补丁 */
    patchContext(patch: ActionFlowContext): void;

    /** 标记当前 step 成功 */
    complete(): void;

    /** 标记当前 step 失败 */
    fail(error: Error): void;
}
```

Manager 负责：

1. 根据 `step.type` 找到 `IActionStepFactory`。
2. 创建 step 并调用 `execute(runtime)`。
3. step 调用 `runtime.complete()` 后，Manager 推进 cursor。
4. Manager 在推进到下一个 step 后自动保存 checkpoint。
5. step 调用 `runtime.fail(error)` 后，flow 进入 `failed` 状态并释放当前 step。

`cancel(runtime)` 必须可重复调用并保持幂等，避免取消 flow、模块关闭、异常失败多路径清理时出现重复释放问题。

## Checkpoint 语义

第一版采用如下规则：

```text
step 成功完成后自动保存 checkpoint
step 是最小可恢复单元
复杂副作用必须拆成多个小 step
```

`ActionFlowSnapshot.currentStepId` 表示“恢复时下一个要执行的 step”，不是“刚刚完成的 step”。

示例：

```text
当前 checkpoint: currentStepId = waitClaimReward
执行 waitClaimReward 成功
Manager 推进到 confirmRewardClaimed
保存 checkpoint: currentStepId = confirmRewardClaimed
```

如果在执行 `confirmRewardClaimed` 中途崩溃，重登后会重新执行 `confirmRewardClaimed`。因此会产生外部副作用的动作必须拆细，并通过业务状态做幂等检查。

最小 snapshot：

```typescript
export interface ActionFlowSnapshot {
    readonly flowId: string;
    readonly definitionVersion: number;
    readonly currentStepId: string | null;
    readonly status: ActionFlowStatus;
    readonly context: ActionFlowContext;
    readonly updatedAt: number;
}

export type ActionFlowStatus =
    | 'queued'
    | 'running'
    | 'paused'
    | 'completed'
    | 'canceled'
    | 'failed';
```

`currentStepId = null` 仅用于 `completed`、`canceled` 或 `failed` 的终态 snapshot。

运行状态和 API 结果：

```typescript
export interface ActionFlowState {
    /** 行为流 ID */
    readonly flowId: string;
    /** 当前状态 */
    readonly status: ActionFlowStatus;
    /** 当前或下一个要执行的 Step ID */
    readonly currentStepId: string | null;
    /** 当前上下文 */
    readonly context: ActionFlowContext;
}

export interface ActionFlowStartResult {
    /** 启动结果 */
    readonly status: 'started' | 'queued' | 'rejected' | 'definitionNotFound';
    /** 行为流 ID */
    readonly flowId: string;
}

export interface ActionFlowRestoreResult {
    /** 恢复结果 */
    readonly status:
        | 'restored'
        | 'queued'
        | 'notFound'
        | 'definitionNotFound'
        | 'versionMismatch'
        | 'completed'
        | 'canceled'
        | 'failed';
    /** 行为流 ID */
    readonly flowId: string;
}
```

## Storage 策略

Framework 层只定义存储接口，不依赖具体平台：

```typescript
export interface IActionFlowStorage {
    /** 读取行为流快照 */
    load(flowId: string): ActionFlowSnapshot | null;

    /** 保存行为流快照 */
    save(snapshot: ActionFlowSnapshot): void;

    /** 移除行为流快照 */
    remove(flowId: string): void;
}
```

测试使用 `MemoryActionFlowStorage`。Cocos runtime 或业务层可以接 `sys.localStorage`、服务器存档或其他存储。第一版不要求异步 storage；如果未来需要服务器存储，可新增异步适配器或在业务层先同步本地快照，再异步上报。

`restoreFlow(flowId)` 的版本策略：

- 找不到 snapshot：返回 `notFound`。
- 找不到 flow definition：返回 `definitionNotFound`。
- `snapshot.definitionVersion !== definition.version`：返回 `versionMismatch`，不自动清理 snapshot。
- snapshot 为 `completed`、`canceled`、`failed`：返回对应终态，不重新启动。
- snapshot 为 `queued`：恢复到等待队列，返回 `queued`。
- snapshot 为 `running` 或 `paused`：从 `currentStepId` 恢复。

## 并发、互斥与优先级

`exclusiveGroup` 用于约束同类 flow 的并发。例如：

```text
exclusiveGroup: main-ui-flow
```

当同组已有 running flow：

- `conflictPolicy = enqueue`：新 flow 进入队列。
- `conflictPolicy = reject`：`startFlow` 返回 rejected。

队列按 `priority` 降序排序；相同 priority 按入队顺序执行。默认策略为 `enqueue`，避免新手引导期间丢失登录弹窗队列。

`cancelFlow(flowId)` 的行为：

- 如果 flow 正在运行：调用当前 step 的 `cancel(runtime)`，状态变为 `canceled`，保存终态 snapshot。
- 如果 flow 在队列中：从队列移除，状态变为 `canceled`，保存终态 snapshot。
- 如果 flow 已完成或不存在：返回 `false`。

`pauseFlow(flowId)` 的行为：

- 正在运行的 flow 进入 `paused`，当前 step 暂停方式由 step 自己决定。
- 第一版内置 step 的暂停采用保守策略：取消当前 step 的监听或定时器，保存当前 `currentStepId`，`resumeFlow` 时重新执行该 step。
- 队列中的 flow 可以标记为 paused，但不会被调度执行，直到 resume。

## 内置 Step

### DelayStep

配置：

```typescript
export interface DelayStepConfig extends ActionStepConfig {
    readonly type: 'delay';
    readonly seconds: number;
    readonly useTimeScale?: boolean;
}
```

使用 `ITimerManager.addTimer` 等待指定秒数，完成后清理 timer。取消时移除 timer。

### WaitEventStep

配置：

```typescript
export interface WaitEventStepConfig extends ActionStepConfig {
    readonly type: 'waitEvent';
    readonly eventName: string;
    readonly timeoutSeconds?: number;
}
```

由于 `EventKey<T>` 是运行时对象而不是字符串枚举，`WaitEventStep` 通过 `ActionFlowManager.registerEventKey(eventName, key)` 建立字符串到 `EventKey<unknown>` 的映射。Step config 中只保存可配置的 `eventName`，实际监听时使用注册过的 `EventKey`，不直接构造匿名字符串事件。

等待事件触发后完成。`timeoutSeconds` 存在时，超时进入 failed。

### OpenFormStep

配置：

```typescript
export interface OpenFormStepConfig extends ActionStepConfig {
    readonly type: 'openForm';
    readonly formName: string;
    readonly data?: ActionFlowValue;
}
```

调用 `IUIManager.openForm`。打开成功后完成，打开失败后 flow failed。

### WaitFormClosedStep

配置：

```typescript
export interface WaitFormClosedStepConfig extends ActionStepConfig {
    readonly type: 'waitFormClosed';
    readonly formName: string;
    readonly timeoutSeconds?: number;
}
```

当前 `UIManager` 没有 close callback，也没有启用 `FORM_CLOSED` 事件。因此第一版用 `IUIManager.hasForm(formName)` 轮询判断：

- step 开始时如果 form 已关闭，立即完成。
- form 存在时，每帧或固定间隔检查，直到关闭。
- `timeoutSeconds` 存在时，超时进入 failed。

后续如果 UIManager 集成 EventManager，可以把实现替换为事件监听，外部 API 不变。

### LoadSceneStep

配置：

```typescript
export interface LoadSceneStepConfig extends ActionStepConfig {
    readonly type: 'loadScene';
    readonly sceneName: string;
    readonly timeoutSeconds?: number;
}
```

调用 `ISceneManager.loadScene(sceneName)`，然后等待：

```text
sceneManager.currentScene === sceneName && sceneManager.isLoading === false
```

当前 SceneManager 的 `LoadSceneOptions` 不暴露成功/失败回调，`SceneEvents` 也尚未启用，因此第一版通过轮询完成。加载失败无法被直接观察，建议业务配置 `timeoutSeconds`。后续 SceneManager 集成 EventManager 后可替换为 `SceneEvents.SCENE_LOADED` 监听。

### CheckpointStep

配置：

```typescript
export interface CheckpointStepConfig extends ActionStepConfig {
    readonly type: 'checkpoint';
    readonly patch?: ActionFlowContext;
}
```

用于显式合并上下文并保存 checkpoint。虽然每个 step 完成后都会自动保存，但这个 step 可以让业务在分支前后、关键副作用确认后更清楚地表达保存点。

### BranchStep

配置：

```typescript
export interface BranchStepConfig extends ActionStepConfig {
    readonly type: 'branch';
    readonly branches: readonly ActionFlowBranchConfig[];
    readonly defaultSteps?: readonly ActionStepConfig[];
}

export interface ActionFlowBranchConfig {
    readonly condition: ActionFlowCondition;
    readonly steps: readonly ActionStepConfig[];
}
```

第一版约束：

- 条件必须同步求值。
- 根据 context 选择第一个命中的分支。
- 被选中的分支全部执行成功后，`BranchStep` 才完成。
- 未命中任何分支时，执行 `defaultSteps`；没有 default 时直接完成。

条件采用描述式结构，并通过 evaluator 注册机制扩展：

```typescript
export interface ActionFlowCondition {
    readonly type: string;
}

export interface IActionFlowConditionEvaluator<
    TCondition extends ActionFlowCondition = ActionFlowCondition,
> {
    /** 根据当前上下文判断条件是否成立 */
    evaluate(condition: TCondition, context: ActionFlowContext): boolean;
}
```

第一版内置条件：

```text
contextEquals
contextNotEquals
contextTruthy
contextFalsy
```

### ParallelStep

配置：

```typescript
export interface ParallelStepConfig extends ActionStepConfig {
    readonly type: 'parallel';
    readonly steps: readonly ActionStepConfig[];
}
```

第一版只支持 all 模式：

- 所有子 step 成功，`ParallelStep` 成功。
- 任一子 step 失败，`ParallelStep` 失败，并取消仍在运行的子 step。
- Flow 取消时，取消所有仍在运行的子 step。
- 不保存子 step 的半完成状态；整个 `ParallelStep` 成功后才写 checkpoint。

因此有不可重复副作用的 step 不应放进 `ParallelStep`。例如领奖、扣道具、提交服务器状态应拆到串行步骤中，并通过业务幂等状态确认。

### CompleteFlowStep

配置：

```typescript
export interface CompleteFlowStepConfig extends ActionStepConfig {
    readonly type: 'completeFlow';
}
```

显式标记 flow 完成。没有该 step 时，执行到最后一个 step 后也会自动完成。该 step 主要用于分支中提前结束流程。

## Flow 事件

`ActionFlowManager` 通过 `IEventManager` 广播流程事件，便于 DebugPanel、业务层或测试监听：

```typescript
export const ActionFlowEvents = {
    FLOW_QUEUED: new EventKey<ActionFlowEventData>('ActionFlow.Queued'),
    FLOW_STARTED: new EventKey<ActionFlowEventData>('ActionFlow.Started'),
    FLOW_PAUSED: new EventKey<ActionFlowEventData>('ActionFlow.Paused'),
    FLOW_RESUMED: new EventKey<ActionFlowEventData>('ActionFlow.Resumed'),
    FLOW_CANCELED: new EventKey<ActionFlowEventData>('ActionFlow.Canceled'),
    FLOW_COMPLETED: new EventKey<ActionFlowEventData>('ActionFlow.Completed'),
    FLOW_FAILED: new EventKey<ActionFlowErrorEventData>('ActionFlow.Failed'),
    STEP_STARTED: new EventKey<ActionFlowStepEventData>('ActionFlow.StepStarted'),
    STEP_COMPLETED: new EventKey<ActionFlowStepEventData>('ActionFlow.StepCompleted'),
    CHECKPOINT_SAVED: new EventKey<ActionFlowCheckpointEventData>('ActionFlow.CheckpointSaved'),
} as const;
```

事件数据结构：

```typescript
export interface ActionFlowEventData {
    /** 行为流 ID */
    readonly flowId: string;
    /** 行为流状态 */
    readonly status: ActionFlowStatus;
}

export interface ActionFlowStepEventData extends ActionFlowEventData {
    /** Step ID */
    readonly stepId: string;
}

export interface ActionFlowErrorEventData extends ActionFlowEventData {
    /** 错误消息 */
    readonly message: string;
}

export interface ActionFlowCheckpointEventData extends ActionFlowEventData {
    /** 已保存的快照 */
    readonly snapshot: ActionFlowSnapshot;
}
```

如果未注入 `IEventManager`，核心执行能力仍可工作，但不会广播事件。缺少执行某个内置 step 必需的 manager 时，该 step 进入 failed，并记录 `Logger.error`。

## 示例流程

装备功能解锁和跨场景引导可以拆成：

```text
openFeatureUnlockForm
waitFeatureUnlockClosed
waitGuideDialogClosed
waitOpenEquipButtonClicked
openEquipForm
waitClaimRewardClicked
waitRewardClaimConfirmed
openSecondPopup
waitSecondPopupClosed
loadBattleScene
waitBattleStarted
waitBattleEnded
loadMainScene
waitFinalDialogClosed
completeFlow
```

领奖相关步骤拆细后，重登恢复可以依赖业务幂等状态：

```text
waitClaimRewardClicked      只负责等待点击
requestClaimReward          业务自定义 step，请求领取
waitRewardClaimConfirmed    等待 rewardClaimed=true 的事件或上下文确认
```

如果玩家在 `loadBattleScene` 后崩溃，最近 checkpoint 会指向 `waitBattleStarted` 或 `waitBattleEnded`，重登后可从相应等待步骤继续，而不是重放领奖。

## 错误处理

第一版错误处理规则：

- 注册重复 `flowId`：抛出 `[ActionFlowManager] 行为流 "xxx" 已注册`。
- 注册重复 step factory type：抛出错误。
- 启动未注册 flow：返回 `ActionFlowStartResult` 的 `definitionNotFound`，不抛错。
- 内置 step 缺少必要 manager：flow failed。
- step factory 创建失败：flow failed。
- step 执行中抛错：捕获并转为 flow failed。
- storage 保存失败：flow failed。原因是 checkpoint 是该模块的核心语义，不能静默跳过。
- restore 版本不匹配：返回 `versionMismatch`，不自动清理 snapshot。

终态 flow 不自动删除 snapshot。业务可根据需要调用 storage.remove 或未来新增 `clearFlowSnapshot(flowId)`。

## 与现有模块的关系

- 与 `ProcedureManager` 的区别：`ProcedureManager` 管游戏宏观阶段，`ActionFlowManager` 管可中断、可等待、可恢复的业务行为序列。
- 与 `FSM` 的关系：内部可以使用 FSM 思维实现运行状态，但对外不暴露状态类；flow definition 更适合配置和策划表。
- 与 `UIManager` 的关系：ActionFlow 不管理 UI 栈，只调用 UIManager 打开/查询 UI。
- 与 `SceneManager` 的关系：ActionFlow 不负责场景资源加载细节，只发起加载并等待结果。
- 与 `EventManager` 的关系：ActionFlow 通过事件等待业务节点，也广播自身运行事件。

## 文档和注册表更新

实现完成时需要更新：

- `docs/module-registry.md`：新增 ActionFlow 模块、依赖关系、priority。
- `assets/scripts/framework/actionflow/README.md`：说明设计决策、API、示例、已知限制。
- `assets/scripts/framework/interfaces/README.md`：补充 `IActionFlowManager`。
- `training/progress.md`：记录模块完成情况和训练要点。

## 测试策略

单元测试覆盖：

- 注册 flow、重复注册、未注册启动。
- 顺序执行多个 step。
- step 完成后保存 checkpoint，`currentStepId` 指向下一个 step。
- restore 从 `currentStepId` 恢复。
- 版本不匹配时拒绝 restore。
- cancel 正在运行的 flow 会调用当前 step cancel。
- cancel 队列中的 flow 会移出队列。
- pause/resume 会从当前 step 重新执行。
- `exclusiveGroup` 阻止同组并发。
- `priority` 决定等待队列顺序。
- `DelayStep` 使用 TimerManager 完成与取消。
- `WaitEventStep` 通过 EventManager 唤醒与超时失败。
- `OpenFormStep` 处理打开成功和失败。
- `WaitFormClosedStep` 通过 `hasForm` 轮询完成。
- `LoadSceneStep` 当前场景匹配后完成，超时失败。
- `CheckpointStep` 合并 context 并保存。
- `BranchStep` 选择正确分支、default 分支和无分支完成。
- `ParallelStep` all 成功、单个失败、取消所有子 step。
- `CompleteFlowStep` 提前结束 flow。
- 模块 shutdown 时取消运行中 flow 并清理队列、监听和 timer。

测试不依赖真实 Cocos runtime。UI、Scene、Timer、Event、Storage 均使用 mock 或内存实现。

## 第一版验收标准

- 新增 `ActionFlowManager` 继承 `ModuleBase`，可通过 `GameModule.register()` 注册。
- Framework 层没有 `cc` import，没有 `console.*`，没有 `any`。
- Public API 均有中文 JSDoc。
- 内置 step 均可通过描述式 config 注册和执行。
- 支持最小 checkpoint/resume，恢复语义与本 spec 一致。
- 支持 `exclusiveGroup + priority` 排队。
- 所有新增测试通过。
- 更新模块 README、模块注册表和训练进度。
