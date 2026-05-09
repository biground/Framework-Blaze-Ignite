import { EventKey } from '../event/EventDefs';
import { IEventManager } from './IEventManager';
import { ISceneManager } from './ISceneManager';
import { ITimerManager } from './ITimerManager';
import { IUIManager } from './IUIManager';
import {
    ActionFlowCondition,
    ActionFlowContext,
    ActionFlowDefinition,
    ActionFlowRestoreResult,
    ActionFlowStartResult,
    ActionFlowState,
    ActionStepConfig,
    IActionFlowConditionEvaluator,
    IActionFlowStorage,
    IActionStepFactory,
} from '../actionflow/ActionFlowDefs';

/**
 * 行为流管理器接口
 * 提供通用行为编排、checkpoint 恢复、互斥队列和 Step 扩展能力
 */
export interface IActionFlowManager {
    /**
     * 设置事件管理器
     * @param eventManager 事件管理器
     */
    setEventManager(eventManager: IEventManager): void;

    /**
     * 设置定时器管理器
     * @param timerManager 定时器管理器
     */
    setTimerManager(timerManager: ITimerManager): void;

    /**
     * 设置 UI 管理器
     * @param uiManager UI 管理器
     */
    setUIManager(uiManager: IUIManager): void;

    /**
     * 设置场景管理器
     * @param sceneManager 场景管理器
     */
    setSceneManager(sceneManager: ISceneManager): void;

    /**
     * 设置 checkpoint 存储策略
     * @param storage 存储策略
     */
    setStorage(storage: IActionFlowStorage): void;

    /**
     * 注册行为流定义
     * @param definition 行为流定义
     */
    registerFlow(definition: ActionFlowDefinition): void;

    /**
     * 注册 Step 工厂
     * @param type Step 类型
     * @param factory Step 工厂
     */
    registerStepFactory<TConfig extends ActionStepConfig>(type: string, factory: IActionStepFactory<TConfig>): void;

    /**
     * 注册等待事件 Step 可使用的事件键
     * @param eventName 可配置事件名
     * @param key 类型化事件键
     */
    registerEventKey<T>(eventName: string, key: EventKey<T>): void;

    /**
     * 注册条件求值器
     * @param type 条件类型
     * @param evaluator 条件求值器
     */
    registerConditionEvaluator<TCondition extends ActionFlowCondition>(
        type: string,
        evaluator: IActionFlowConditionEvaluator<TCondition>,
    ): void;

    /**
     * 启动行为流
     * @param flowId 行为流 ID
     * @param context 初始上下文
     */
    startFlow(flowId: string, context?: ActionFlowContext): ActionFlowStartResult;

    /**
     * 取消行为流
     * @param flowId 行为流 ID
     */
    cancelFlow(flowId: string): boolean;

    /**
     * 暂停行为流
     * @param flowId 行为流 ID
     */
    pauseFlow(flowId: string): boolean;

    /**
     * 恢复已暂停行为流
     * @param flowId 行为流 ID
     */
    resumeFlow(flowId: string): boolean;

    /**
     * 从存储快照恢复行为流
     * @param flowId 行为流 ID
     */
    restoreFlow(flowId: string): ActionFlowRestoreResult;

    /**
     * 获取行为流运行状态
     * @param flowId 行为流 ID
     */
    getFlowState(flowId: string): ActionFlowState | null;
}
