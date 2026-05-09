import {
    ActionFlowContext,
    ActionStepConfig,
    IActionFlowStep,
    IActionFlowStepServices,
    IActionStepFactory,
    IActionStepRuntime,
} from '../ActionFlowDefs';

/** 显式 checkpoint Step 配置 */
export interface CheckpointStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'checkpoint';
    /** 上下文补丁 */
    readonly patch?: ActionFlowContext;
}

/** 显式 checkpoint Step */
export class CheckpointStep implements IActionFlowStep<CheckpointStepConfig> {
    public constructor(public readonly config: CheckpointStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        if (this.config.patch) {
            runtime.patchContext(this.config.patch);
        }
        runtime.complete();
    }

    public cancel(_runtime: IActionStepRuntime): void {
        // 同步 Step 无需清理
    }
}

/** 显式 checkpoint Step 工厂 */
export class CheckpointStepFactory implements IActionStepFactory<CheckpointStepConfig> {
    public create(config: CheckpointStepConfig, _services: IActionFlowStepServices): IActionFlowStep<CheckpointStepConfig> {
        return new CheckpointStep(config);
    }
}
