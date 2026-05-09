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

interface TestStepConfig extends ActionStepConfig {
    readonly type: 'test';
    readonly mode?: 'auto' | 'manual' | 'fail';
    readonly patch?: ActionFlowContext;
}

class MemoryStorage implements IActionFlowStorage {
    readonly saved: ActionFlowSnapshot[] = [];
    private readonly _snapshots = new Map<string, ActionFlowSnapshot>();

    load(flowId: string): ActionFlowSnapshot | null {
        return this._snapshots.get(flowId) ?? null;
    }

    save(snapshot: ActionFlowSnapshot): void {
        this.saved.push(snapshot);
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
    executions = 0;

    constructor(config: TestStepConfig) {
        this.config = config;
    }

    execute(runtime: IActionStepRuntime): void {
        this.executions++;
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

describe('ActionFlowManager', () => {
    let manager: ActionFlowManager;
    let storage: MemoryStorage;
    let factory: TestStepFactory;

    beforeEach(() => {
        manager = new ActionFlowManager();
        storage = new MemoryStorage();
        factory = new TestStepFactory();
        manager.onInit();
        manager.setStorage(storage);
        manager.registerStepFactory('test', factory);
    });

    afterEach(() => {
        manager.onShutdown();
    });

    test('模块名称和 priority 符合注册表约定', () => {
        expect(manager.moduleName).toBe('ActionFlowManager');
        expect(manager.priority).toBe(330);
    });

    test('未注册 flow 启动返回 definitionNotFound', () => {
        expect(manager.startFlow('missing')).toEqual({
            flowId: 'missing',
            status: 'definitionNotFound',
        });
    });

    test('重复注册 flow 抛出错误', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [],
        });

        expect(() => {
            manager.registerFlow({
                flowId: 'flow',
                version: 1,
                priority: 1,
                steps: [],
            });
        }).toThrow('[ActionFlowManager]');
    });

    test('顺序执行 step 并在完成后保存下一个 currentStepId', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'test', stepId: 'stepA', patch: { a: 1 } },
                { type: 'test', stepId: 'stepB', patch: { b: 2 } },
            ],
        });

        const result = manager.startFlow('flow', { start: true });

        expect(result.status).toBe('started');
        expect(storage.saved.map((s) => s.currentStepId)).toEqual(['stepA', 'stepB', null]);
        expect(storage.load('flow')).toMatchObject({
            flowId: 'flow',
            status: 'completed',
            currentStepId: null,
            context: { start: true, a: 1, b: 2 },
        });
    });

    test('manual step 完成后继续执行并保存 checkpoint', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'test', stepId: 'manual', mode: 'manual' },
                { type: 'test', stepId: 'after', patch: { done: true } },
            ],
        });

        manager.startFlow('flow');
        expect(manager.getFlowState('flow')).toMatchObject({
            status: 'running',
            currentStepId: 'manual',
        });

        factory.steps.get('manual')?.runtime?.complete();

        expect(storage.saved.map((s) => s.currentStepId)).toEqual(['manual', 'after', null]);
        expect(storage.load('flow')?.context).toEqual({ done: true });
    });

    test('restoreFlow 从 snapshot 的 currentStepId 继续执行', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [
                { type: 'test', stepId: 'skip', patch: { skip: true } },
                { type: 'test', stepId: 'resume', patch: { resumed: true } },
            ],
        });
        storage.save({
            flowId: 'flow',
            definitionVersion: 1,
            currentStepId: 'resume',
            status: 'running',
            context: { restored: true },
            updatedAt: 1,
        });

        expect(manager.restoreFlow('flow')).toEqual({
            flowId: 'flow',
            status: 'restored',
        });

        expect(factory.steps.has('skip')).toBe(false);
        expect(storage.load('flow')?.context).toEqual({ restored: true, resumed: true });
    });

    test('cancelFlow 会取消当前 step 并保存 canceled 终态', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [{ type: 'test', stepId: 'manual', mode: 'manual' }],
        });

        manager.startFlow('flow');
        expect(manager.cancelFlow('flow')).toBe(true);

        expect(factory.steps.get('manual')?.canceled).toBe(true);
        expect(storage.load('flow')).toMatchObject({
            status: 'canceled',
            currentStepId: null,
        });
    });

    test('pauseFlow 后 resumeFlow 会重新执行当前 step', () => {
        manager.registerFlow({
            flowId: 'flow',
            version: 1,
            priority: 1,
            steps: [{ type: 'test', stepId: 'manual', mode: 'manual' }],
        });

        manager.startFlow('flow');
        const firstStep = factory.steps.get('manual');

        expect(manager.pauseFlow('flow')).toBe(true);
        expect(firstStep?.canceled).toBe(true);
        expect(storage.load('flow')).toMatchObject({
            status: 'paused',
            currentStepId: 'manual',
        });

        expect(manager.resumeFlow('flow')).toBe(true);
        const secondStep = factory.steps.get('manual');
        expect(secondStep).not.toBe(firstStep);
        expect(secondStep?.executions).toBe(1);
        expect(manager.getFlowState('flow')?.status).toBe('running');
    });

    test('exclusiveGroup 默认排队并按 priority 执行', () => {
        manager.registerFlow({
            flowId: 'low',
            version: 1,
            priority: 1,
            exclusiveGroup: 'main-ui-flow',
            steps: [{ type: 'test', stepId: 'lowManual', mode: 'manual' }],
        });
        manager.registerFlow({
            flowId: 'mid',
            version: 1,
            priority: 5,
            exclusiveGroup: 'main-ui-flow',
            steps: [{ type: 'test', stepId: 'midStep', patch: { order: 'mid' } }],
        });
        manager.registerFlow({
            flowId: 'high',
            version: 1,
            priority: 10,
            exclusiveGroup: 'main-ui-flow',
            steps: [{ type: 'test', stepId: 'highStep', patch: { order: 'high' } }],
        });

        expect(manager.startFlow('low').status).toBe('started');
        expect(manager.startFlow('mid').status).toBe('queued');
        expect(manager.startFlow('high').status).toBe('queued');

        factory.steps.get('lowManual')?.runtime?.complete();

        expect(storage.load('high')?.status).toBe('completed');
        expect(storage.load('mid')?.status).toBe('completed');
        const highSnapshots = storage.saved.filter((s) => s.flowId === 'high');
        expect(highSnapshots[highSnapshots.length - 1]?.context).toEqual({ order: 'high' });
    });

    test('conflictPolicy 为 reject 时拒绝同组并发', () => {
        manager.registerFlow({
            flowId: 'running',
            version: 1,
            priority: 1,
            exclusiveGroup: 'main-ui-flow',
            steps: [{ type: 'test', stepId: 'manual', mode: 'manual' }],
        });
        manager.registerFlow({
            flowId: 'rejected',
            version: 1,
            priority: 10,
            exclusiveGroup: 'main-ui-flow',
            conflictPolicy: 'reject',
            steps: [{ type: 'test', stepId: 'step' }],
        });

        expect(manager.startFlow('running').status).toBe('started');
        expect(manager.startFlow('rejected')).toEqual({
            flowId: 'rejected',
            status: 'rejected',
        });
    });
});
