import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

/** 并行 Step 配置 */
export interface ParallelStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'parallel';
    /** 并行执行的子步骤 */
    readonly steps: readonly ActionStepConfig[];
}

/** 并行 Step */
export class ParallelStep implements IActionFlowStep<ParallelStepConfig> {
    private _childRunner: ReturnType<IActionStepRuntime['createChildParallel']> | null = null;

    public constructor(public readonly config: ParallelStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        if (this.config.steps.length === 0) {
            runtime.complete();
            return;
        }

        this._childRunner = runtime.createChildParallel(this.config.steps, {
            onComplete: () => {
                this._childRunner = null;
                runtime.complete();
            },
            onCompleteFlow: () => {
                this._childRunner = null;
                runtime.completeFlow();
            },
            onFailure: (error: Error) => {
                this._childRunner = null;
                runtime.fail(error);
            },
        });
        this._childRunner.start();
    }

    public cancel(_runtime: IActionStepRuntime): void {
        this._childRunner?.cancel();
        this._childRunner = null;
    }
}

/** 并行 Step 工厂 */
export class ParallelStepFactory implements IActionStepFactory<ParallelStepConfig> {
    public create(config: ParallelStepConfig, _services: IActionFlowStepServices): IActionFlowStep<ParallelStepConfig> {
        return new ParallelStep(config);
    }
}
