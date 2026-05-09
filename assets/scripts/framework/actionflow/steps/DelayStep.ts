import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

/** 延迟 Step 配置 */
export interface DelayStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'delay';
    /** 等待秒数 */
    readonly seconds: number;
    /** 是否受时间缩放影响 */
    readonly useTimeScale?: boolean;
}

/** 延迟 Step */
export class DelayStep implements IActionFlowStep<DelayStepConfig> {
    private _timerId: number | null = null;

    public constructor(public readonly config: DelayStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        if (this.config.seconds <= 0) {
            runtime.complete();
            return;
        }

        const timerManager = runtime.services.timerManager;
        if (!timerManager) {
            runtime.fail(new Error('[DelayStep] TimerManager 未设置'));
            return;
        }

        this._timerId = timerManager.addTimer(
            this.config.seconds,
            () => {
                this._timerId = null;
                runtime.complete();
            },
            {
                useTimeScale: this.config.useTimeScale ?? true,
                tag: 'ActionFlowManager',
            },
        );
    }

    public cancel(runtime: IActionStepRuntime): void {
        if (this._timerId !== null) {
            runtime.services.timerManager?.removeTimer(this._timerId);
            this._timerId = null;
        }
    }
}

/** 延迟 Step 工厂 */
export class DelayStepFactory implements IActionStepFactory<DelayStepConfig> {
    public create(config: DelayStepConfig, _services: IActionFlowStepServices): IActionFlowStep<DelayStepConfig> {
        return new DelayStep(config);
    }
}
