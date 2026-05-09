import { ActionFlowManager } from '@framework/actionflow/ActionFlowManager';
import {
    ActionFlowContext,
    ActionFlowSnapshot,
    ActionStepConfig,
    IActionFlowStorage,
    IActionFlowStep,
    IActionStepFactory,
    IActionStepRuntime,
} from '@framework/actionflow/ActionFlowDefs';
import { EventKey } from '@framework/event/EventDefs';
import { EventManager } from '@framework/event/EventManager';
import { ISceneManager } from '@framework/interfaces/ISceneManager';
import { IUIManager } from '@framework/interfaces/IUIManager';
import { TimerManager } from '@framework/timer/TimerManager';
import { UIFormBase } from '@framework/ui/UIFormBase';
import { IUIFormFactory, OpenFormCallbacks, UIFormConfig, UILayer } from '@framework/ui/UIDefs';
import { ISceneLoader, LoadSceneOptions } from '@framework/scene/SceneDefs';

interface TestStepConfig extends ActionStepConfig {
    readonly type: 'test';
    readonly mode?: 'auto' | 'manual' | 'fail';
    readonly patch?: ActionFlowContext;
}

class MemoryStorage implements IActionFlowStorage {
    private readonly _snapshots = new Map<string, ActionFlowSnapshot>();

    load(flowId: string): ActionFlowSnapshot | null {
        return this._snapshots.get(flowId) ?? null;
    }

    save(snapshot: ActionFlowSnapshot): void {
        this._snapshots.set(snapshot.flowId, snapshot);
    }

    remove(flowId: string): void {
        this._snapshots.delete(flowId);
    }
}

class TestStep implements IActionFlowStep<TestStepConfig> {
    readonly config: TestStepConfig;
    runtime: IActionStepRuntime | null = null;
    canceled = false;

    constructor(config: TestStepConfig) {
        this.config = config;
    }

    execute(runtime: IActionStepRuntime): void {
        this.runtime = runtime;
        if (this.config.patch) {
            runtime.patchContext(this.config.patch);
        }
        if (this.config.mode === 'fail') {
            runtime.fail(new Error(`failed:${this.config.stepId}`));
            return;
        }
        if (this.config.mode !== 'manual') {
            runtime.complete();
        }
    }

    cancel(): void {
        this.canceled = true;
    }
}

class TestStepFactory implements IActionStepFactory<TestStepConfig> {
    readonly steps = new Map<string, TestStep>();

    create(config: TestStepConfig): IActionFlowStep<TestStepConfig> {
        const step = new TestStep(config);
        this.steps.set(config.stepId, step);
        return step;
    }
}

class MockUIManager implements IUIManager {
    readonly openedData = new Map<string, unknown>();
    readonly openFailures = new Set<string>();
    private readonly _openForms = new Set<string>();

    setUIFormFactory(_factory: IUIFormFactory): void {
        // Mock 不需要 factory
    }

    registerForm(_formName: string, _config: UIFormConfig): void {
        // Mock 不需要注册
    }

    openForm(formName: string, data?: unknown, callbacks?: OpenFormCallbacks): void {
        if (this.openFailures.has(formName)) {
            callbacks?.onFailure?.(formName, new Error(`open failed:${formName}`));
            return;
        }
        this._openForms.add(formName);
        this.openedData.set(formName, data);
        callbacks?.onSuccess?.(formName, new MockUIForm(formName));
    }

    closeForm(formName: string): void {
        this._openForms.delete(formName);
    }

    closeAllForms(_layer?: UILayer): void {
        this._openForms.clear();
    }

    getForm(formName: string): UIFormBase | undefined {
        return this._openForms.has(formName) ? new MockUIForm(formName) : undefined;
    }

    hasForm(formName: string): boolean {
        return this._openForms.has(formName);
    }
}

class MockUIForm extends UIFormBase {
    constructor(private readonly _name: string) {
        super();
    }

    get formName(): string {
        return this._name;
    }

    get layer(): UILayer {
        return UILayer.Popup;
    }
}

class MockSceneManager implements ISceneManager {
    private _currentScene: string | null = null;
    private _isLoading = false;

    setSceneLoader(_loader: ISceneLoader): void {
        // Mock 不需要 loader
    }

    loadScene(_sceneName: string, options?: LoadSceneOptions): void {
        this._isLoading = true;
        options?.onProgress?.(0.5);
    }

    complete(sceneName: string): void {
        this._currentScene = sceneName;
        this._isLoading = false;
    }

    fail(): void {
        this._isLoading = false;
    }

    get currentScene(): string | null {
        return this._currentScene;
    }

    get isLoading(): boolean {
        return this._isLoading;
    }
}

describe('ActionFlow 内置 Step', () => {
    let manager: ActionFlowManager;
    let storage: MemoryStorage;
    let factory: TestStepFactory;
    let timerManager: TimerManager;
    let eventManager: EventManager;
    let uiManager: MockUIManager;
    let sceneManager: MockSceneManager;

    beforeEach(() => {
        manager = new ActionFlowManager();
        storage = new MemoryStorage();
        factory = new TestStepFactory();
        timerManager = new TimerManager();
        eventManager = new EventManager();
        uiManager = new MockUIManager();
        sceneManager = new MockSceneManager();

        timerManager.onInit();
        eventManager.onInit();
        manager.onInit();
        manager.setStorage(storage);
        manager.setTimerManager(timerManager);
        manager.setEventManager(eventManager);
        manager.setUIManager(uiManager);
        manager.setSceneManager(sceneManager);
        manager.registerStepFactory('test', factory);
    });

    afterEach(() => {
        manager.onShutdown();
        eventManager.onShutdown();
        timerManager.onShutdown();
    });

    test('DelayStep 等待 TimerManager 推进后完成', () => {
        manager.registerFlow({
            flowId: 'delayFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'delay', stepId: 'delay', seconds: 1 },
                { type: 'test', stepId: 'after', patch: { done: true } },
            ],
        });

        manager.startFlow('delayFlow');
        timerManager.onUpdate(0.5);
        expect(storage.load('delayFlow')).toMatchObject({
            status: 'running',
            currentStepId: 'delay',
        });

        timerManager.onUpdate(0.5);
        expect(storage.load('delayFlow')).toMatchObject({
            status: 'completed',
            context: { done: true },
        });
    });

    test('WaitEventStep 等待注册事件触发', () => {
        const guideClicked = new EventKey<{ readonly target: string }>('guide.clicked');
        manager.registerEventKey('guide.clicked', guideClicked);
        manager.registerFlow({
            flowId: 'eventFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'waitEvent', stepId: 'waitClick', eventName: 'guide.clicked' },
                { type: 'test', stepId: 'after', patch: { clicked: true } },
            ],
        });

        manager.startFlow('eventFlow');
        expect(storage.load('eventFlow')?.currentStepId).toBe('waitClick');

        eventManager.emit(guideClicked, { target: 'equip' });

        expect(storage.load('eventFlow')).toMatchObject({
            status: 'completed',
            context: { clicked: true },
        });
    });

    test('OpenFormStep 打开 UI 后完成，WaitFormClosedStep 等待关闭', () => {
        manager.registerFlow({
            flowId: 'uiFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'openForm', stepId: 'openForm', formName: 'RewardForm', data: { source: 'login' } },
                { type: 'waitFormClosed', stepId: 'waitClosed', formName: 'RewardForm' },
                { type: 'test', stepId: 'after', patch: { closed: true } },
            ],
        });

        manager.startFlow('uiFlow');

        expect(uiManager.openedData.get('RewardForm')).toEqual({ source: 'login' });
        expect(storage.load('uiFlow')?.currentStepId).toBe('waitClosed');

        uiManager.closeForm('RewardForm');
        timerManager.onUpdate(0.016);

        expect(storage.load('uiFlow')).toMatchObject({
            status: 'completed',
            context: { closed: true },
        });
    });

    test('OpenFormStep 打开失败会使 flow failed', () => {
        uiManager.openFailures.add('BrokenForm');
        manager.registerFlow({
            flowId: 'uiFailFlow',
            version: 1,
            priority: 1,
            steps: [{ type: 'openForm', stepId: 'openBroken', formName: 'BrokenForm' }],
        });

        manager.startFlow('uiFailFlow');

        expect(storage.load('uiFailFlow')).toMatchObject({
            status: 'failed',
            currentStepId: null,
        });
    });

    test('LoadSceneStep 等待场景加载完成', () => {
        manager.registerFlow({
            flowId: 'sceneFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'loadScene', stepId: 'loadBattle', sceneName: 'BattleScene' },
                { type: 'test', stepId: 'after', patch: { loaded: true } },
            ],
        });

        manager.startFlow('sceneFlow');
        expect(storage.load('sceneFlow')?.currentStepId).toBe('loadBattle');

        sceneManager.complete('BattleScene');
        timerManager.onUpdate(0.016);

        expect(storage.load('sceneFlow')).toMatchObject({
            status: 'completed',
            context: { loaded: true },
        });
    });

    test('CheckpointStep 合并 context 并推进到下一步', () => {
        manager.registerFlow({
            flowId: 'checkpointFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'checkpoint', stepId: 'checkpoint', patch: { rewardClaimed: true } },
                { type: 'test', stepId: 'manual', mode: 'manual' },
            ],
        });

        manager.startFlow('checkpointFlow');

        expect(storage.load('checkpointFlow')).toMatchObject({
            status: 'running',
            currentStepId: 'manual',
            context: { rewardClaimed: true },
        });
    });

    test('BranchStep 按 context 条件选择分支', () => {
        manager.registerFlow({
            flowId: 'branchFlow',
            version: 1,
            priority: 1,
            steps: [
                {
                    type: 'branch',
                    stepId: 'branch',
                    branches: [
                        {
                            condition: { type: 'contextEquals', key: 'kind', value: 'equip' },
                            steps: [{ type: 'test', stepId: 'equipBranch', patch: { branch: 'equip' } }],
                        },
                    ],
                    defaultSteps: [{ type: 'test', stepId: 'defaultBranch', patch: { branch: 'default' } }],
                },
            ],
        });

        manager.startFlow('branchFlow', { kind: 'equip' });

        expect(storage.load('branchFlow')).toMatchObject({
            status: 'completed',
            context: { kind: 'equip', branch: 'equip' },
        });
        expect(factory.steps.has('defaultBranch')).toBe(false);
    });

    test('ParallelStep 等待所有子 step 成功', () => {
        manager.registerFlow({
            flowId: 'parallelFlow',
            version: 1,
            priority: 1,
            steps: [
                {
                    type: 'parallel',
                    stepId: 'parallel',
                    steps: [
                        { type: 'test', stepId: 'left', patch: { left: true } },
                        { type: 'test', stepId: 'right', patch: { right: true } },
                    ],
                },
                { type: 'test', stepId: 'after', patch: { after: true } },
            ],
        });

        manager.startFlow('parallelFlow');

        expect(storage.load('parallelFlow')).toMatchObject({
            status: 'completed',
            context: { left: true, right: true, after: true },
        });
    });

    test('ParallelStep 任一子 step 失败会使 flow failed 并取消其他子 step', () => {
        manager.registerFlow({
            flowId: 'parallelFailFlow',
            version: 1,
            priority: 1,
            steps: [
                {
                    type: 'parallel',
                    stepId: 'parallel',
                    steps: [
                        { type: 'test', stepId: 'manual', mode: 'manual' },
                        { type: 'test', stepId: 'fail', mode: 'fail' },
                    ],
                },
            ],
        });

        manager.startFlow('parallelFailFlow');

        expect(storage.load('parallelFailFlow')?.status).toBe('failed');
        expect(factory.steps.get('manual')?.canceled).toBe(true);
    });

    test('CompleteFlowStep 提前完成 flow', () => {
        manager.registerFlow({
            flowId: 'completeFlow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'completeFlow', stepId: 'complete' },
                { type: 'test', stepId: 'after', patch: { shouldNotRun: true } },
            ],
        });

        manager.startFlow('completeFlow');

        expect(storage.load('completeFlow')).toMatchObject({
            status: 'completed',
            context: {},
        });
        expect(factory.steps.has('after')).toBe(false);
    });
});
