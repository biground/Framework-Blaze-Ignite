import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

/** 完成行为流 Step 配置 */
export interface CompleteFlowStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'completeFlow';
}

/** 完成行为流 Step */
export class CompleteFlowStep implements IActionFlowStep<CompleteFlowStepConfig> {
    public constructor(public readonly config: CompleteFlowStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        runtime.completeFlow();
    }

    public cancel(_runtime: IActionStepRuntime): void {
        // 同步 Step 无需清理
    }
}

/** 完成行为流 Step 工厂 */
export class CompleteFlowStepFactory implements IActionStepFactory<CompleteFlowStepConfig> {
    public create(config: CompleteFlowStepConfig, _services: IActionFlowStepServices): IActionFlowStep<CompleteFlowStepConfig> {
        return new CompleteFlowStep(config);
    }
}
