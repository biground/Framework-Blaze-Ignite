# ActionFlowManager（行为流管理器）

## 职责

`ActionFlowManager` 提供框架通用的行为编排能力，用于登录弹窗队列、功能解锁演出、新手引导、跨场景流程等需要“按步骤等待外部事件”的业务。

它只负责调度和恢复，不负责具体 UI 表现、奖励发放、战斗逻辑或引导遮罩。

## 核心能力

- 描述式 `ActionFlowDefinition`
- `StepFactory` 扩展机制
- 顺序执行 Step
- Step 成功后自动保存 checkpoint
- `restoreFlow()` 从快照恢复
- `exclusiveGroup + priority` 互斥队列
- `cancelFlow()` / `pauseFlow()` / `resumeFlow()`
- 内置 Delay、WaitEvent、OpenForm、WaitFormClosed、LoadScene、Checkpoint、Branch、Parallel、CompleteFlow Step

## Checkpoint 语义

```text
Step 成功完成后自动保存 checkpoint
Step 是最小可恢复单元
复杂副作用必须拆成多个小 Step
```

`ActionFlowSnapshot.currentStepId` 表示恢复时下一个要执行的 Step。若某个 Step 内部包含领奖、扣道具、提交服务器状态等副作用，业务应拆成“请求副作用”和“确认副作用已完成”两个 Step，并通过存档或服务端状态保证幂等。

## 示例

```typescript
actionFlowManager.registerFlow({
    flowId: 'equip_unlock_guide',
    version: 1,
    priority: 1000,
    exclusiveGroup: 'main-ui-flow',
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

`WaitEventStep` 使用字符串 `eventName`，但实际监听的是通过 `registerEventKey()` 注册的 `EventKey<T>`。

## 对外 API

```typescript
interface IActionFlowManager {
    setEventManager(eventManager: IEventManager): void;
    setTimerManager(timerManager: ITimerManager): void;
    setUIManager(uiManager: IUIManager): void;
    setSceneManager(sceneManager: ISceneManager): void;
    setStorage(storage: IActionFlowStorage): void;
    registerFlow(definition: ActionFlowDefinition): void;
    registerStepFactory<TConfig extends ActionStepConfig>(
        type: string,
        factory: IActionStepFactory<TConfig>,
    ): void;
    registerEventKey<T>(eventName: string, key: EventKey<T>): void;
    registerConditionEvaluator<TCondition extends ActionFlowCondition>(
        type: string,
        evaluator: IActionFlowConditionEvaluator<TCondition>,
    ): void;
    startFlow(flowId: string, context?: ActionFlowContext): ActionFlowStartResult;
    cancelFlow(flowId: string): boolean;
    pauseFlow(flowId: string): boolean;
    resumeFlow(flowId: string): boolean;
    restoreFlow(flowId: string): ActionFlowRestoreResult;
    getFlowState(flowId: string): ActionFlowState | null;
}
```

## 内置 Step

| Step | 说明 |
| ---- | ---- |
| `delay` | 通过 `ITimerManager` 等待指定秒数 |
| `waitEvent` | 等待已注册的 `EventKey` 触发 |
| `openForm` | 调用 `IUIManager.openForm()` 并等待打开成功 |
| `waitFormClosed` | 轮询 `IUIManager.hasForm()` 等待 UI 关闭 |
| `loadScene` | 调用 `ISceneManager.loadScene()` 并轮询场景完成 |
| `checkpoint` | 显式合并上下文并推进 checkpoint |
| `branch` | 根据同步条件选择一个分支执行 |
| `parallel` | all 模式并行执行多个子 Step |
| `completeFlow` | 提前完成整个 Flow |

## 已知限制

1. `WaitFormClosedStep` 当前用轮询实现，因为 UIManager 尚未广播关闭事件。
2. `LoadSceneStep` 当前用轮询实现，因为 SceneManager 尚未启用 `SceneEvents`。
3. `ParallelStep` 不保存子 Step 半完成状态，恢复时会重跑整个并行 Step。
4. 第一版不内置 Retry、Transaction、GuideMask。相关能力可由业务自定义 Step 或后续框架模块补充。

## 关联测试

- `tests/actionflow/action-flow-manager.test.ts`
- `tests/actionflow/action-flow-steps.test.ts`
