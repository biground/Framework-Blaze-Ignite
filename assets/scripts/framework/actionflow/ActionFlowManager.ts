import { ModuleBase } from '../core/ModuleBase';
import { Logger } from '../debug/Logger';
import { EventKey } from '../event/EventDefs';
import { IEventManager } from '../interfaces/IEventManager';
import { IActionFlowManager } from '../interfaces/IActionFlowManager';
import { ISceneManager } from '../interfaces/ISceneManager';
import { ITimerManager } from '../interfaces/ITimerManager';
import { IUIManager } from '../interfaces/IUIManager';
import {
    ActionFlowCondition,
    ActionFlowContext,
    ActionFlowDefinition,
    ActionFlowErrorEventData,
    ActionFlowEvents,
    ActionFlowRestoreResult,
    ActionFlowSnapshot,
    ActionFlowStartResult,
    ActionFlowState,
    ActionFlowStatus,
    ActionStepConfig,
    IActionFlowChildCallbacks,
    IActionFlowChildRunner,
    IActionFlowConditionEvaluator,
    IActionFlowStep,
    IActionFlowStepServices,
    IActionFlowStorage,
    IActionStepFactory,
    IActionStepRuntime,
} from './ActionFlowDefs';
import { BranchStepFactory } from './steps/BranchStep';
import { CheckpointStepFactory } from './steps/CheckpointStep';
import { CompleteFlowStepFactory } from './steps/CompleteFlowStep';
import { DelayStepFactory } from './steps/DelayStep';
import { LoadSceneStepFactory } from './steps/LoadSceneStep';
import { OpenFormStepFactory } from './steps/OpenFormStep';
import { ParallelStepFactory } from './steps/ParallelStep';
import { WaitEventStepFactory } from './steps/WaitEventStep';
import { WaitFormClosedStepFactory } from './steps/WaitFormClosedStep';

interface FlowRuntimeState {
    readonly definition: ActionFlowDefinition;
    status: ActionFlowStatus;
    currentIndex: number;
    currentStepId: string | null;
    context: ActionFlowContext;
    currentStep: IActionFlowStep | null;
    currentRuntime: IActionStepRuntime | null;
    readonly order: number;
}

interface StepCallbacks {
    readonly onComplete: () => void;
    readonly onCompleteFlow: () => void;
    readonly onFailure: (error: Error) => void;
    readonly onPatchContext: (patch: ActionFlowContext) => void;
}

interface ContextCondition extends ActionFlowCondition {
    readonly key: string;
    readonly value?: unknown;
}

class ContextEqualsEvaluator implements IActionFlowConditionEvaluator<ContextCondition> {
    public evaluate(condition: ContextCondition, context: ActionFlowContext): boolean {
        return context[condition.key] === condition.value;
    }
}

class ContextNotEqualsEvaluator implements IActionFlowConditionEvaluator<ContextCondition> {
    public evaluate(condition: ContextCondition, context: ActionFlowContext): boolean {
        return context[condition.key] !== condition.value;
    }
}

class ContextTruthyEvaluator implements IActionFlowConditionEvaluator<ContextCondition> {
    public evaluate(condition: ContextCondition, context: ActionFlowContext): boolean {
        return Boolean(context[condition.key]);
    }
}

class ContextFalsyEvaluator implements IActionFlowConditionEvaluator<ContextCondition> {
    public evaluate(condition: ContextCondition, context: ActionFlowContext): boolean {
        return !context[condition.key];
    }
}

class MemoryActionFlowStorage implements IActionFlowStorage {
    private readonly _snapshots = new Map<string, ActionFlowSnapshot>();

    public load(flowId: string): ActionFlowSnapshot | null {
        return this._snapshots.get(flowId) ?? null;
    }

    public save(snapshot: ActionFlowSnapshot): void {
        this._snapshots.set(snapshot.flowId, snapshot);
    }

    public remove(flowId: string): void {
        this._snapshots.delete(flowId);
    }
}

class StepRuntime implements IActionStepRuntime {
    private _settled = false;

    public constructor(
        public readonly flowId: string,
        public readonly stepId: string,
        private readonly _getContext: () => ActionFlowContext,
        public readonly services: IActionFlowStepServices,
        private readonly _callbacks: StepCallbacks,
        private readonly _createChildSequence: (
            steps: readonly ActionStepConfig[],
            callbacks: IActionFlowChildCallbacks,
        ) => IActionFlowChildRunner,
        private readonly _createChildParallel: (
            steps: readonly ActionStepConfig[],
            callbacks: IActionFlowChildCallbacks,
        ) => IActionFlowChildRunner,
        private readonly _evaluateCondition: (condition: ActionFlowCondition) => boolean,
    ) {}

    public get context(): ActionFlowContext {
        return this._getContext();
    }

    public patchContext(patch: ActionFlowContext): void {
        if (this._settled) return;
        this._callbacks.onPatchContext(patch);
    }

    public complete(): void {
        if (this._settled) return;
        this._settled = true;
        this._callbacks.onComplete();
    }

    public completeFlow(): void {
        if (this._settled) return;
        this._settled = true;
        this._callbacks.onCompleteFlow();
    }

    public fail(error: Error): void {
        if (this._settled) return;
        this._settled = true;
        this._callbacks.onFailure(error);
    }

    public createChildSequence(steps: readonly ActionStepConfig[], callbacks: IActionFlowChildCallbacks): IActionFlowChildRunner {
        return this._createChildSequence(steps, callbacks);
    }

    public createChildParallel(steps: readonly ActionStepConfig[], callbacks: IActionFlowChildCallbacks): IActionFlowChildRunner {
        return this._createChildParallel(steps, callbacks);
    }

    public evaluateCondition(condition: ActionFlowCondition): boolean {
        return this._evaluateCondition(condition);
    }
}

class ChildSequenceRunner implements IActionFlowChildRunner {
    private _currentStep: IActionFlowStep | null = null;
    private _currentRuntime: IActionStepRuntime | null = null;
    private _index = 0;
    private _canceled = false;
    private _completed = false;

    public constructor(
        private readonly _flowId: string,
        private readonly _steps: readonly ActionStepConfig[],
        private readonly _services: IActionFlowStepServices,
        private readonly _createStep: (config: ActionStepConfig) => IActionFlowStep,
        private readonly _getContext: () => ActionFlowContext,
        private readonly _patchContext: (patch: ActionFlowContext) => void,
        private readonly _callbacks: IActionFlowChildCallbacks,
        private readonly _createChildSequence: (
            steps: readonly ActionStepConfig[],
            callbacks: IActionFlowChildCallbacks,
        ) => IActionFlowChildRunner,
        private readonly _createChildParallel: (
            steps: readonly ActionStepConfig[],
            callbacks: IActionFlowChildCallbacks,
        ) => IActionFlowChildRunner,
        private readonly _evaluateCondition: (condition: ActionFlowCondition) => boolean,
    ) {}

    public start(): void {
        this._runNext();
    }

    public cancel(): void {
        if (this._canceled || this._completed) return;
        this._canceled = true;
        if (this._currentStep && this._currentRuntime) {
            this._currentStep.cancel(this._currentRuntime);
        }
    }

    private _runNext(): void {
        if (this._canceled || this._completed) return;
        if (this._index >= this._steps.length) {
            this._completed = true;
            this._callbacks.onComplete();
            return;
        }

        const config = this._steps[this._index];
        let step: IActionFlowStep;
        try {
            step = this._createStep(config);
        } catch (error) {
            this._completed = true;
            this._callbacks.onFailure(error instanceof Error ? error : new Error(String(error)));
            return;
        }

        const runtime = new StepRuntime(
            this._flowId,
            config.stepId,
            this._getContext,
            this._services,
            {
                onComplete: (): void => {
                    this._currentStep = null;
                    this._currentRuntime = null;
                    this._index++;
                    this._runNext();
                },
                onCompleteFlow: (): void => {
                    this._completed = true;
                    this._callbacks.onCompleteFlow();
                },
                onFailure: (error: Error): void => {
                    this._completed = true;
                    this._callbacks.onFailure(error);
                },
                onPatchContext: this._patchContext,
            },
            this._createChildSequence,
            this._createChildParallel,
            this._evaluateCondition,
        );

        this._currentStep = step;
        this._currentRuntime = runtime;

        try {
            step.execute(runtime);
        } catch (error) {
            runtime.fail(error instanceof Error ? error : new Error(String(error)));
        }
    }
}

class ChildParallelRunner implements IActionFlowChildRunner {
    private readonly _runners: IActionFlowChildRunner[] = [];
    private _remaining = 0;
    private _settled = false;

    public constructor(
        private readonly _steps: readonly ActionStepConfig[],
        private readonly _createRunner: (step: ActionStepConfig, callbacks: IActionFlowChildCallbacks) => IActionFlowChildRunner,
        private readonly _callbacks: IActionFlowChildCallbacks,
    ) {}

    public start(): void {
        if (this._steps.length === 0) {
            this._settled = true;
            this._callbacks.onComplete();
            return;
        }

        this._remaining = this._steps.length;
        for (const step of this._steps) {
            const runner = this._createRunner(step, {
                onComplete: () => this._onChildComplete(),
                onCompleteFlow: () => this._onChildCompleteFlow(),
                onFailure: (error: Error) => this._onChildFailure(error),
            });
            this._runners.push(runner);
        }

        for (const runner of this._runners) {
            if (this._settled) break;
            runner.start();
        }
    }

    public cancel(): void {
        if (this._settled) return;
        this._settled = true;
        for (const runner of this._runners) {
            runner.cancel();
        }
    }

    private _onChildComplete(): void {
        if (this._settled) return;
        this._remaining--;
        if (this._remaining === 0) {
            this._settled = true;
            this._callbacks.onComplete();
        }
    }

    private _onChildCompleteFlow(): void {
        if (this._settled) return;
        this._settled = true;
        for (const runner of this._runners) {
            runner.cancel();
        }
        this._callbacks.onCompleteFlow();
    }

    private _onChildFailure(error: Error): void {
        if (this._settled) return;
        this._settled = true;
        for (const runner of this._runners) {
            runner.cancel();
        }
        this._callbacks.onFailure(error);
    }
}

/**
 * 行为流管理器
 * 提供通用行为编排、checkpoint 恢复、互斥队列和 Step 扩展能力
 */
export class ActionFlowManager extends ModuleBase implements IActionFlowManager {
    private static readonly TAG = 'ActionFlowManager';

    private readonly _definitions = new Map<string, ActionFlowDefinition>();
    private readonly _states = new Map<string, FlowRuntimeState>();
    private readonly _queue: FlowRuntimeState[] = [];
    private readonly _runningGroups = new Map<string, string>();
    private readonly _stepFactories = new Map<string, IActionStepFactory<ActionStepConfig>>();
    private readonly _conditionEvaluators = new Map<string, IActionFlowConditionEvaluator<ActionFlowCondition>>();
    private readonly _eventKeys = new Map<string, EventKey<unknown>>();

    private _eventManager: IEventManager | null = null;
    private _timerManager: ITimerManager | null = null;
    private _uiManager: IUIManager | null = null;
    private _sceneManager: ISceneManager | null = null;
    private _storage: IActionFlowStorage = new MemoryActionFlowStorage();
    private _nextOrder = 1;

    public get moduleName(): string {
        return 'ActionFlowManager';
    }

    public get priority(): number {
        return 330;
    }

    public onInit(): void {
        this._registerDefaultStepFactories();
        this._registerDefaultConditionEvaluators();
        Logger.info(ActionFlowManager.TAG, '行为流管理器初始化');
    }

    public onShutdown(): void {
        Logger.info(ActionFlowManager.TAG, `行为流管理器关闭，清理 ${this._states.size} 个状态`);
        const flowIds = Array.from(this._states.keys());
        for (const flowId of flowIds) {
            this.cancelFlow(flowId);
        }
        this._definitions.clear();
        this._states.clear();
        this._queue.length = 0;
        this._runningGroups.clear();
        this._stepFactories.clear();
        this._conditionEvaluators.clear();
        this._eventKeys.clear();
    }

    public setEventManager(eventManager: IEventManager): void {
        if (!eventManager) {
            Logger.error(ActionFlowManager.TAG, 'eventManager 不能为空');
            throw new Error('[ActionFlowManager] eventManager 不能为空');
        }
        this._eventManager = eventManager;
    }

    public setTimerManager(timerManager: ITimerManager): void {
        if (!timerManager) {
            Logger.error(ActionFlowManager.TAG, 'timerManager 不能为空');
            throw new Error('[ActionFlowManager] timerManager 不能为空');
        }
        this._timerManager = timerManager;
    }

    public setUIManager(uiManager: IUIManager): void {
        if (!uiManager) {
            Logger.error(ActionFlowManager.TAG, 'uiManager 不能为空');
            throw new Error('[ActionFlowManager] uiManager 不能为空');
        }
        this._uiManager = uiManager;
    }

    public setSceneManager(sceneManager: ISceneManager): void {
        if (!sceneManager) {
            Logger.error(ActionFlowManager.TAG, 'sceneManager 不能为空');
            throw new Error('[ActionFlowManager] sceneManager 不能为空');
        }
        this._sceneManager = sceneManager;
    }

    public setStorage(storage: IActionFlowStorage): void {
        if (!storage) {
            Logger.error(ActionFlowManager.TAG, 'storage 不能为空');
            throw new Error('[ActionFlowManager] storage 不能为空');
        }
        this._storage = storage;
    }

    public registerFlow(definition: ActionFlowDefinition): void {
        if (!definition.flowId) {
            Logger.error(ActionFlowManager.TAG, 'flowId 不能为空');
            throw new Error('[ActionFlowManager] flowId 不能为空');
        }
        if (this._definitions.has(definition.flowId)) {
            Logger.error(ActionFlowManager.TAG, `行为流 "${definition.flowId}" 已注册`);
            throw new Error(`[ActionFlowManager] 行为流 "${definition.flowId}" 已注册`);
        }
        this._validateStepIds(definition);
        this._definitions.set(definition.flowId, definition);
    }

    public registerStepFactory<TConfig extends ActionStepConfig>(type: string, factory: IActionStepFactory<TConfig>): void {
        if (!type) {
            Logger.error(ActionFlowManager.TAG, 'Step 类型不能为空');
            throw new Error('[ActionFlowManager] Step 类型不能为空');
        }
        if (this._stepFactories.has(type)) {
            Logger.error(ActionFlowManager.TAG, `StepFactory "${type}" 已注册`);
            throw new Error(`[ActionFlowManager] StepFactory "${type}" 已注册`);
        }
        this._stepFactories.set(type, factory as unknown as IActionStepFactory<ActionStepConfig>);
    }

    public registerEventKey<T>(eventName: string, key: EventKey<T>): void {
        if (!eventName) {
            Logger.error(ActionFlowManager.TAG, 'eventName 不能为空');
            throw new Error('[ActionFlowManager] eventName 不能为空');
        }
        this._eventKeys.set(eventName, key as unknown as EventKey<unknown>);
    }

    public registerConditionEvaluator<TCondition extends ActionFlowCondition>(
        type: string,
        evaluator: IActionFlowConditionEvaluator<TCondition>,
    ): void {
        if (!type) {
            Logger.error(ActionFlowManager.TAG, '条件类型不能为空');
            throw new Error('[ActionFlowManager] 条件类型不能为空');
        }
        this._conditionEvaluators.set(type, evaluator as unknown as IActionFlowConditionEvaluator<ActionFlowCondition>);
    }

    public startFlow(flowId: string, context: ActionFlowContext = {}): ActionFlowStartResult {
        const definition = this._definitions.get(flowId);
        if (!definition) {
            return { flowId, status: 'definitionNotFound' };
        }
        if (this._states.has(flowId)) {
            return { flowId, status: 'rejected' };
        }

        const state = this._createState(definition, context, 0, 'queued');
        if (this._hasGroupConflict(definition)) {
            if (definition.conflictPolicy === 'reject') {
                this._saveSnapshot(state, 'canceled', null);
                return { flowId, status: 'rejected' };
            }
            this._enqueue(state);
            this._states.set(flowId, state);
            this._saveSnapshot(state, 'queued', state.currentStepId);
            this._emitFlowEvent(ActionFlowEvents.FLOW_QUEUED, state);
            return { flowId, status: 'queued' };
        }

        this._states.set(flowId, state);
        this._startState(state);
        return { flowId, status: 'started' };
    }

    public cancelFlow(flowId: string): boolean {
        const state = this._states.get(flowId);
        if (!state || this._isTerminal(state.status)) {
            return false;
        }

        this._removeFromQueue(flowId);
        if (state.currentStep && state.currentRuntime) {
            state.currentStep.cancel(state.currentRuntime);
        }
        state.currentStep = null;
        state.currentRuntime = null;
        this._finishState(state, 'canceled', null);
        this._emitFlowEvent(ActionFlowEvents.FLOW_CANCELED, state);
        return true;
    }

    public pauseFlow(flowId: string): boolean {
        const state = this._states.get(flowId);
        if (!state || state.status !== 'running') {
            return false;
        }

        if (state.currentStep && state.currentRuntime) {
            state.currentStep.cancel(state.currentRuntime);
        }
        state.currentStep = null;
        state.currentRuntime = null;
        state.status = 'paused';
        this._releaseGroup(state);
        this._saveSnapshot(state, 'paused', state.currentStepId);
        this._emitFlowEvent(ActionFlowEvents.FLOW_PAUSED, state);
        this._tryStartNextInGroup(state.definition.exclusiveGroup);
        return true;
    }

    public resumeFlow(flowId: string): boolean {
        const state = this._states.get(flowId);
        if (!state || state.status !== 'paused') {
            return false;
        }

        if (this._hasGroupConflict(state.definition)) {
            this._enqueue(state);
            state.status = 'queued';
            this._saveSnapshot(state, 'queued', state.currentStepId);
            return true;
        }

        this._emitFlowEvent(ActionFlowEvents.FLOW_RESUMED, state);
        this._startState(state);
        return true;
    }

    public restoreFlow(flowId: string): ActionFlowRestoreResult {
        const snapshot = this._storage.load(flowId);
        if (!snapshot) {
            return { flowId, status: 'notFound' };
        }

        const definition = this._definitions.get(flowId);
        if (!definition) {
            return { flowId, status: 'definitionNotFound' };
        }
        if (snapshot.definitionVersion !== definition.version) {
            return { flowId, status: 'versionMismatch' };
        }
        if (snapshot.status === 'completed' || snapshot.status === 'canceled' || snapshot.status === 'failed') {
            return { flowId, status: snapshot.status };
        }

        const index = this._findStepIndex(definition, snapshot.currentStepId);
        if (index < 0) {
            return { flowId, status: 'versionMismatch' };
        }

        const state = this._createState(definition, snapshot.context, index, snapshot.status);
        this._states.set(flowId, state);

        if (snapshot.status === 'paused') {
            this._saveSnapshot(state, 'paused', state.currentStepId);
            return { flowId, status: 'restored' };
        }

        if (snapshot.status === 'queued' || this._hasGroupConflict(definition)) {
            this._enqueue(state);
            state.status = 'queued';
            this._saveSnapshot(state, 'queued', state.currentStepId);
            return { flowId, status: 'queued' };
        }

        this._startState(state);
        return { flowId, status: 'restored' };
    }

    public getFlowState(flowId: string): ActionFlowState | null {
        const state = this._states.get(flowId);
        if (!state) return null;
        return {
            flowId,
            status: state.status,
            currentStepId: state.currentStepId,
            context: { ...state.context },
        };
    }

    private _validateStepIds(definition: ActionFlowDefinition): void {
        const ids = new Set<string>();
        for (const step of definition.steps) {
            if (!step.stepId) {
                Logger.error(ActionFlowManager.TAG, 'stepId 不能为空');
                throw new Error('[ActionFlowManager] stepId 不能为空');
            }
            if (ids.has(step.stepId)) {
                Logger.error(ActionFlowManager.TAG, `Step "${step.stepId}" 重复`);
                throw new Error(`[ActionFlowManager] Step "${step.stepId}" 重复`);
            }
            ids.add(step.stepId);
        }
    }

    private _registerDefaultStepFactories(): void {
        this._stepFactories.set('delay', new DelayStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('waitEvent', new WaitEventStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('openForm', new OpenFormStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('waitFormClosed', new WaitFormClosedStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('loadScene', new LoadSceneStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('checkpoint', new CheckpointStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('branch', new BranchStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('parallel', new ParallelStepFactory() as IActionStepFactory<ActionStepConfig>);
        this._stepFactories.set('completeFlow', new CompleteFlowStepFactory() as IActionStepFactory<ActionStepConfig>);
    }

    private _registerDefaultConditionEvaluators(): void {
        this._conditionEvaluators.set('contextEquals', new ContextEqualsEvaluator() as IActionFlowConditionEvaluator<ActionFlowCondition>);
        this._conditionEvaluators.set(
            'contextNotEquals',
            new ContextNotEqualsEvaluator() as IActionFlowConditionEvaluator<ActionFlowCondition>,
        );
        this._conditionEvaluators.set('contextTruthy', new ContextTruthyEvaluator() as IActionFlowConditionEvaluator<ActionFlowCondition>);
        this._conditionEvaluators.set('contextFalsy', new ContextFalsyEvaluator() as IActionFlowConditionEvaluator<ActionFlowCondition>);
    }

    private _createState(
        definition: ActionFlowDefinition,
        context: ActionFlowContext,
        index: number,
        status: ActionFlowStatus,
    ): FlowRuntimeState {
        const currentStepId = definition.steps[index]?.stepId ?? null;
        return {
            definition,
            status,
            currentIndex: index,
            currentStepId,
            context: { ...context },
            currentStep: null,
            currentRuntime: null,
            order: this._nextOrder++,
        };
    }

    private _startState(state: FlowRuntimeState): void {
        state.status = 'running';
        this._claimGroup(state);
        this._saveSnapshot(state, 'running', state.currentStepId);
        this._emitFlowEvent(ActionFlowEvents.FLOW_STARTED, state);
        this._executeCurrentStep(state);
    }

    private _executeCurrentStep(state: FlowRuntimeState): void {
        if (state.currentIndex >= state.definition.steps.length) {
            this._finishState(state, 'completed', null);
            this._emitFlowEvent(ActionFlowEvents.FLOW_COMPLETED, state);
            return;
        }

        const config = state.definition.steps[state.currentIndex];
        state.currentStepId = config.stepId;

        let step: IActionFlowStep;
        try {
            step = this._createStep(config);
        } catch (error) {
            this._failState(state, error instanceof Error ? error : new Error(String(error)));
            return;
        }

        const runtime = this._createRuntime(state, config, {
            onComplete: () => this._onStepComplete(state),
            onCompleteFlow: () => {
                this._finishState(state, 'completed', null);
                this._emitFlowEvent(ActionFlowEvents.FLOW_COMPLETED, state);
            },
            onFailure: (error: Error) => this._failState(state, error),
            onPatchContext: (patch: ActionFlowContext) => {
                state.context = { ...state.context, ...patch };
            },
        });

        state.currentStep = step;
        state.currentRuntime = runtime;
        this._emitStepEvent(ActionFlowEvents.STEP_STARTED, state, config.stepId);

        try {
            step.execute(runtime);
        } catch (error) {
            runtime.fail(error instanceof Error ? error : new Error(String(error)));
        }
    }

    private _onStepComplete(state: FlowRuntimeState): void {
        const completedStepId = state.currentStepId;
        state.currentStep = null;
        state.currentRuntime = null;
        if (completedStepId) {
            this._emitStepEvent(ActionFlowEvents.STEP_COMPLETED, state, completedStepId);
        }

        state.currentIndex++;
        state.currentStepId = state.definition.steps[state.currentIndex]?.stepId ?? null;

        if (state.currentStepId === null) {
            this._finishState(state, 'completed', null);
            this._emitFlowEvent(ActionFlowEvents.FLOW_COMPLETED, state);
            return;
        }

        this._saveSnapshot(state, 'running', state.currentStepId);
        this._executeCurrentStep(state);
    }

    private _finishState(state: FlowRuntimeState, status: 'completed' | 'canceled' | 'failed', currentStepId: string | null): void {
        state.status = status;
        state.currentStepId = currentStepId;
        state.currentStep = null;
        state.currentRuntime = null;
        this._saveSnapshot(state, status, currentStepId);
        this._releaseGroup(state);
        this._states.delete(state.definition.flowId);
        this._tryStartNextInGroup(state.definition.exclusiveGroup);
    }

    private _failState(state: FlowRuntimeState, error: Error): void {
        Logger.error(ActionFlowManager.TAG, `行为流失败: ${state.definition.flowId}, ${error.message}`);
        const eventData: ActionFlowErrorEventData = {
            flowId: state.definition.flowId,
            status: 'failed',
            message: error.message,
        };
        this._finishState(state, 'failed', null);
        this._eventManager?.emit(ActionFlowEvents.FLOW_FAILED, eventData);
    }

    private _createStep(config: ActionStepConfig): IActionFlowStep {
        const factory = this._stepFactories.get(config.type);
        if (!factory) {
            Logger.error(ActionFlowManager.TAG, `StepFactory "${config.type}" 未注册`);
            throw new Error(`[ActionFlowManager] StepFactory "${config.type}" 未注册`);
        }
        return factory.create(config, this._createServices());
    }

    private _createRuntime(state: FlowRuntimeState, config: ActionStepConfig, callbacks: StepCallbacks): IActionStepRuntime {
        return new StepRuntime(
            state.definition.flowId,
            config.stepId,
            () => state.context,
            this._createServices(),
            callbacks,
            (steps, childCallbacks) => this._createChildSequence(state, steps, childCallbacks),
            (steps, childCallbacks) => this._createChildParallel(state, steps, childCallbacks),
            (condition) => this._evaluateCondition(condition, state.context),
        );
    }

    private _createChildSequence(
        state: FlowRuntimeState,
        steps: readonly ActionStepConfig[],
        callbacks: IActionFlowChildCallbacks,
    ): IActionFlowChildRunner {
        return new ChildSequenceRunner(
            state.definition.flowId,
            steps,
            this._createServices(),
            (config) => this._createStep(config),
            () => state.context,
            (patch) => {
                state.context = { ...state.context, ...patch };
            },
            callbacks,
            (childSteps, childCallbacks) => this._createChildSequence(state, childSteps, childCallbacks),
            (childSteps, childCallbacks) => this._createChildParallel(state, childSteps, childCallbacks),
            (condition) => this._evaluateCondition(condition, state.context),
        );
    }

    private _createChildParallel(
        state: FlowRuntimeState,
        steps: readonly ActionStepConfig[],
        callbacks: IActionFlowChildCallbacks,
    ): IActionFlowChildRunner {
        return new ChildParallelRunner(
            steps,
            (step, childCallbacks) => this._createChildSequence(state, [step], childCallbacks),
            callbacks,
        );
    }

    private _createServices(): IActionFlowStepServices {
        return {
            eventManager: this._eventManager,
            timerManager: this._timerManager,
            uiManager: this._uiManager,
            sceneManager: this._sceneManager,
            eventKeys: this._eventKeys,
        };
    }

    private _evaluateCondition(condition: ActionFlowCondition, context: ActionFlowContext): boolean {
        const evaluator = this._conditionEvaluators.get(condition.type);
        if (!evaluator) {
            Logger.error(ActionFlowManager.TAG, `条件求值器 "${condition.type}" 未注册`);
            throw new Error(`[ActionFlowManager] 条件求值器 "${condition.type}" 未注册`);
        }
        return evaluator.evaluate(condition, context);
    }

    private _saveSnapshot(state: FlowRuntimeState, status: ActionFlowStatus, currentStepId: string | null): void {
        state.status = status;
        const snapshot: ActionFlowSnapshot = {
            flowId: state.definition.flowId,
            definitionVersion: state.definition.version,
            currentStepId,
            status,
            context: { ...state.context },
            updatedAt: Date.now(),
        };
        this._storage.save(snapshot);
        this._eventManager?.emit(ActionFlowEvents.CHECKPOINT_SAVED, {
            flowId: state.definition.flowId,
            status,
            snapshot,
        });
    }

    private _hasGroupConflict(definition: ActionFlowDefinition): boolean {
        return !!definition.exclusiveGroup && this._runningGroups.has(definition.exclusiveGroup);
    }

    private _claimGroup(state: FlowRuntimeState): void {
        const group = state.definition.exclusiveGroup;
        if (group) {
            this._runningGroups.set(group, state.definition.flowId);
        }
    }

    private _releaseGroup(state: FlowRuntimeState): void {
        const group = state.definition.exclusiveGroup;
        if (group && this._runningGroups.get(group) === state.definition.flowId) {
            this._runningGroups.delete(group);
        }
    }

    private _enqueue(state: FlowRuntimeState): void {
        if (!this._queue.includes(state)) {
            this._queue.push(state);
        }
        this._queue.sort((a, b) => {
            if (a.definition.priority !== b.definition.priority) {
                return b.definition.priority - a.definition.priority;
            }
            return a.order - b.order;
        });
    }

    private _removeFromQueue(flowId: string): void {
        for (let i = this._queue.length - 1; i >= 0; i--) {
            if (this._queue[i].definition.flowId === flowId) {
                this._queue.splice(i, 1);
            }
        }
    }

    private _tryStartNextInGroup(group: string | undefined): void {
        for (let i = 0; i < this._queue.length; i++) {
            const state = this._queue[i];
            if (state.status !== 'queued') continue;
            if (group && state.definition.exclusiveGroup !== group) continue;
            if (this._hasGroupConflict(state.definition)) continue;

            this._queue.splice(i, 1);
            this._startState(state);
            return;
        }
    }

    private _findStepIndex(definition: ActionFlowDefinition, stepId: string | null): number {
        if (stepId === null) {
            return definition.steps.length;
        }
        return definition.steps.findIndex((step) => step.stepId === stepId);
    }

    private _isTerminal(status: ActionFlowStatus): boolean {
        return status === 'completed' || status === 'canceled' || status === 'failed';
    }

    private _emitFlowEvent(key: EventKey<{ readonly flowId: string; readonly status: ActionFlowStatus }>, state: FlowRuntimeState): void {
        this._eventManager?.emit(key, {
            flowId: state.definition.flowId,
            status: state.status,
        });
    }

    private _emitStepEvent(
        key: EventKey<{
            readonly flowId: string;
            readonly status: ActionFlowStatus;
            readonly stepId: string;
        }>,
        state: FlowRuntimeState,
        stepId: string,
    ): void {
        this._eventManager?.emit(key, {
            flowId: state.definition.flowId,
            status: state.status,
            stepId,
        });
    }
}
