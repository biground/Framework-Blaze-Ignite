import {
    ActionFlowCondition,
    ActionStepConfig,
    IActionFlowStep,
    IActionFlowStepServices,
    IActionStepFactory,
    IActionStepRuntime,
} from '../ActionFlowDefs';

/** 分支配置 */
export interface ActionFlowBranchConfig {
    /** 分支条件 */
    readonly condition: ActionFlowCondition;
    /** 命中后执行的步骤 */
    readonly steps: readonly ActionStepConfig[];
}

/** 分支 Step 配置 */
export interface BranchStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'branch';
    /** 分支列表 */
    readonly branches: readonly ActionFlowBranchConfig[];
    /** 默认步骤 */
    readonly defaultSteps?: readonly ActionStepConfig[];
}

/** 分支 Step */
export class BranchStep implements IActionFlowStep<BranchStepConfig> {
    private _childRunner: ReturnType<IActionStepRuntime['createChildSequence']> | null = null;

    public constructor(public readonly config: BranchStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        const selectedSteps = this._selectSteps(runtime);
        if (selectedSteps.length === 0) {
            runtime.complete();
            return;
        }

        this._childRunner = runtime.createChildSequence(selectedSteps, {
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

    private _selectSteps(runtime: IActionStepRuntime): readonly ActionStepConfig[] {
        for (const branch of this.config.branches) {
            if (runtime.evaluateCondition(branch.condition)) {
                return branch.steps;
            }
        }
        return this.config.defaultSteps ?? [];
    }
}

/** 分支 Step 工厂 */
export class BranchStepFactory implements IActionStepFactory<BranchStepConfig> {
    public create(config: BranchStepConfig, _services: IActionFlowStepServices): IActionFlowStep<BranchStepConfig> {
        return new BranchStep(config);
    }
}
