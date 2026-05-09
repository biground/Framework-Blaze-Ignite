import { EventKey } from '../event/EventDefs';
import { IEventManager } from '../interfaces/IEventManager';
import { ITimerManager } from '../interfaces/ITimerManager';
import { IUIManager } from '../interfaces/IUIManager';
import { ISceneManager } from '../interfaces/ISceneManager';

/**
 * 行为流可持久化值
 * 仅允许 JSON 安全数据，禁止保存函数、节点、类实例或模块引用
 */
export type ActionFlowValue = string | number | boolean | null | readonly ActionFlowValue[] | { readonly [key: string]: ActionFlowValue };

/** 行为流可持久化上下文 */
export type ActionFlowContext = Record<string, ActionFlowValue>;

/** 行为流状态 */
export type ActionFlowStatus = 'queued' | 'running' | 'paused' | 'completed' | 'canceled' | 'failed';

/** 行为流冲突策略 */
export type ActionFlowConflictPolicy = 'enqueue' | 'reject';

/**
 * Step 描述式基础配置
 */
export interface ActionStepConfig {
    /** 自定义 Step 可扩展额外配置字段 */
    readonly [key: string]: unknown;
    /** Step 类型，用于匹配 StepFactory */
    readonly type: string;
    /** Step 在当前 flow 内的唯一 ID */
    readonly stepId: string;
}

/**
 * 行为流定义
 */
export interface ActionFlowDefinition {
    /** 行为流唯一 ID */
    readonly flowId: string;
    /** 定义版本，用于恢复时校验 */
    readonly version: number;
    /** 优先级，值越大越优先 */
    readonly priority: number;
    /** 互斥组，同组同一时间只允许一个 flow 运行 */
    readonly exclusiveGroup?: string;
    /** 同组冲突策略，默认 enqueue */
    readonly conflictPolicy?: ActionFlowConflictPolicy;
    /** 行为步骤列表 */
    readonly steps: readonly ActionStepConfig[];
}

/**
 * 行为流快照
 */
export interface ActionFlowSnapshot {
    /** 行为流 ID */
    readonly flowId: string;
    /** 定义版本 */
    readonly definitionVersion: number;
    /** 恢复时下一个要执行的 Step ID */
    readonly currentStepId: string | null;
    /** 快照状态 */
    readonly status: ActionFlowStatus;
    /** 可持久化上下文 */
    readonly context: ActionFlowContext;
    /** 更新时间戳 */
    readonly updatedAt: number;
}

/**
 * 行为流存储策略
 */
export interface IActionFlowStorage {
    /**
     * 读取行为流快照
     * @param flowId 行为流 ID
     */
    load(flowId: string): ActionFlowSnapshot | null;

    /**
     * 保存行为流快照
     * @param snapshot 行为流快照
     */
    save(snapshot: ActionFlowSnapshot): void;

    /**
     * 移除行为流快照
     * @param flowId 行为流 ID
     */
    remove(flowId: string): void;
}

/**
 * 行为流运行状态
 */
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

/**
 * 启动行为流结果
 */
export interface ActionFlowStartResult {
    /** 行为流 ID */
    readonly flowId: string;
    /** 启动结果 */
    readonly status: 'started' | 'queued' | 'rejected' | 'definitionNotFound';
}

/**
 * 恢复行为流结果
 */
export interface ActionFlowRestoreResult {
    /** 行为流 ID */
    readonly flowId: string;
    /** 恢复结果 */
    readonly status: 'restored' | 'queued' | 'notFound' | 'definitionNotFound' | 'versionMismatch' | 'completed' | 'canceled' | 'failed';
}

/**
 * 行为流条件基础配置
 */
export interface ActionFlowCondition {
    /** 条件类型 */
    readonly type: string;
}

/**
 * 行为流条件求值器
 */
export interface IActionFlowConditionEvaluator<TCondition extends ActionFlowCondition = ActionFlowCondition> {
    /**
     * 根据上下文判断条件是否成立
     * @param condition 条件配置
     * @param context 当前上下文
     */
    evaluate(condition: TCondition, context: ActionFlowContext): boolean;
}

/**
 * Step 运行所需服务
 */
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

/**
 * 子步骤运行器
 */
export interface IActionFlowChildRunner {
    /** 启动子步骤 */
    start(): void;
    /** 取消子步骤 */
    cancel(): void;
}

/**
 * 子步骤回调
 */
export interface IActionFlowChildCallbacks {
    /** 子步骤全部完成 */
    onComplete(): void;
    /** 子步骤要求完成整个 Flow */
    onCompleteFlow(): void;
    /**
     * 子步骤失败
     * @param error 错误对象
     */
    onFailure(error: Error): void;
}

/**
 * Step 运行时上下文
 */
export interface IActionStepRuntime {
    /** 当前 flow ID */
    readonly flowId: string;
    /** 当前 step ID */
    readonly stepId: string;
    /** 当前可持久化上下文 */
    readonly context: ActionFlowContext;
    /** Step 可用服务 */
    readonly services: IActionFlowStepServices;

    /**
     * 合并上下文补丁
     * @param patch 上下文补丁
     */
    patchContext(patch: ActionFlowContext): void;

    /** 标记当前 step 成功 */
    complete(): void;

    /** 标记整个 flow 成功 */
    completeFlow(): void;

    /**
     * 标记当前 step 失败
     * @param error 错误对象
     */
    fail(error: Error): void;

    /**
     * 运行串行子步骤
     * @param steps 子步骤配置列表
     * @param callbacks 子步骤回调
     */
    createChildSequence(steps: readonly ActionStepConfig[], callbacks: IActionFlowChildCallbacks): IActionFlowChildRunner;

    /**
     * 运行并行子步骤
     * @param steps 子步骤配置列表
     * @param callbacks 子步骤回调
     */
    createChildParallel(steps: readonly ActionStepConfig[], callbacks: IActionFlowChildCallbacks): IActionFlowChildRunner;

    /**
     * 求值行为流条件
     * @param condition 条件配置
     */
    evaluateCondition(condition: ActionFlowCondition): boolean;
}

/**
 * 可执行行为步骤
 */
export interface IActionFlowStep<TConfig extends ActionStepConfig = ActionStepConfig> {
    /** 步骤配置 */
    readonly config: TConfig;

    /**
     * 执行步骤
     * @param runtime Step 运行时上下文
     */
    execute(runtime: IActionStepRuntime): void;

    /**
     * 取消步骤
     * @param runtime Step 运行时上下文
     */
    cancel(runtime: IActionStepRuntime): void;
}

/**
 * Step 工厂
 */
export interface IActionStepFactory<TConfig extends ActionStepConfig = ActionStepConfig> {
    /**
     * 根据配置创建 Step
     * @param config Step 配置
     * @param services Step 可用服务
     */
    create(config: TConfig, services: IActionFlowStepServices): IActionFlowStep<TConfig>;
}

/** 行为流事件基础数据 */
export interface ActionFlowEventData {
    /** 行为流 ID */
    readonly flowId: string;
    /** 行为流状态 */
    readonly status: ActionFlowStatus;
}

/** 行为流 Step 事件数据 */
export interface ActionFlowStepEventData extends ActionFlowEventData {
    /** Step ID */
    readonly stepId: string;
}

/** 行为流错误事件数据 */
export interface ActionFlowErrorEventData extends ActionFlowEventData {
    /** 错误消息 */
    readonly message: string;
}

/** 行为流 checkpoint 事件数据 */
export interface ActionFlowCheckpointEventData extends ActionFlowEventData {
    /** 已保存的快照 */
    readonly snapshot: ActionFlowSnapshot;
}

/** 行为流事件键 */
export const ActionFlowEvents = {
    /** 行为流入队 */
    FLOW_QUEUED: new EventKey<ActionFlowEventData>('ActionFlow.Queued'),
    /** 行为流开始 */
    FLOW_STARTED: new EventKey<ActionFlowEventData>('ActionFlow.Started'),
    /** 行为流暂停 */
    FLOW_PAUSED: new EventKey<ActionFlowEventData>('ActionFlow.Paused'),
    /** 行为流恢复 */
    FLOW_RESUMED: new EventKey<ActionFlowEventData>('ActionFlow.Resumed'),
    /** 行为流取消 */
    FLOW_CANCELED: new EventKey<ActionFlowEventData>('ActionFlow.Canceled'),
    /** 行为流完成 */
    FLOW_COMPLETED: new EventKey<ActionFlowEventData>('ActionFlow.Completed'),
    /** 行为流失败 */
    FLOW_FAILED: new EventKey<ActionFlowErrorEventData>('ActionFlow.Failed'),
    /** Step 开始 */
    STEP_STARTED: new EventKey<ActionFlowStepEventData>('ActionFlow.StepStarted'),
    /** Step 完成 */
    STEP_COMPLETED: new EventKey<ActionFlowStepEventData>('ActionFlow.StepCompleted'),
    /** checkpoint 已保存 */
    CHECKPOINT_SAVED: new EventKey<ActionFlowCheckpointEventData>('ActionFlow.CheckpointSaved'),
} as const;
