import {
    ActionFlowValue,
    ActionStepConfig,
    IActionFlowStep,
    IActionFlowStepServices,
    IActionStepFactory,
    IActionStepRuntime,
} from '../ActionFlowDefs';

/** 打开 UIForm Step 配置 */
export interface OpenFormStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'openForm';
    /** 表单名称 */
    readonly formName: string;
    /** 传给 UIForm.onOpen 的数据 */
    readonly data?: ActionFlowValue;
}

/** 打开 UIForm Step */
export class OpenFormStep implements IActionFlowStep<OpenFormStepConfig> {
    public constructor(public readonly config: OpenFormStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        const uiManager = runtime.services.uiManager;
        if (!uiManager) {
            runtime.fail(new Error('[OpenFormStep] UIManager 未设置'));
            return;
        }

        if (uiManager.hasForm(this.config.formName)) {
            runtime.complete();
            return;
        }

        try {
            uiManager.openForm(this.config.formName, this.config.data, {
                onSuccess: () => runtime.complete(),
                onFailure: (_formName, error) => runtime.fail(error),
            });
        } catch (error) {
            runtime.fail(error instanceof Error ? error : new Error(String(error)));
        }
    }

    public cancel(_runtime: IActionStepRuntime): void {
        // 打开请求由 UIManager/Runtime 持有，第一版不强制关闭已打开 UI
    }
}

/** 打开 UIForm Step 工厂 */
export class OpenFormStepFactory implements IActionStepFactory<OpenFormStepConfig> {
    public create(config: OpenFormStepConfig, _services: IActionFlowStepServices): IActionFlowStep<OpenFormStepConfig> {
        return new OpenFormStep(config);
    }
}
