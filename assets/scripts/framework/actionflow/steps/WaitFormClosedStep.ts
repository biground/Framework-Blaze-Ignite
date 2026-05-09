import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

const POLL_INTERVAL_SECONDS = 0.016;

/** 等待 UIForm 关闭 Step 配置 */
export interface WaitFormClosedStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'waitFormClosed';
    /** 表单名称 */
    readonly formName: string;
    /** 超时时间（秒） */
    readonly timeoutSeconds?: number;
}

/** 等待 UIForm 关闭 Step */
export class WaitFormClosedStep implements IActionFlowStep<WaitFormClosedStepConfig> {
    private _timerId: number | null = null;
    private _elapsed = 0;

    public constructor(public readonly config: WaitFormClosedStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        const uiManager = runtime.services.uiManager;
        const timerManager = runtime.services.timerManager;
        if (!uiManager) {
            runtime.fail(new Error('[WaitFormClosedStep] UIManager 未设置'));
            return;
        }
        if (!uiManager.hasForm(this.config.formName)) {
            runtime.complete();
            return;
        }
        if (!timerManager) {
            runtime.fail(new Error('[WaitFormClosedStep] TimerManager 未设置'));
            return;
        }

        this._timerId = timerManager.addTimer(
            POLL_INTERVAL_SECONDS,
            () => {
                this._elapsed += POLL_INTERVAL_SECONDS;
                if (!uiManager.hasForm(this.config.formName)) {
                    this._cleanup(runtime);
                    runtime.complete();
                    return;
                }
                if (this.config.timeoutSeconds !== undefined && this._elapsed >= this.config.timeoutSeconds) {
                    this._cleanup(runtime);
                    runtime.fail(new Error(`[WaitFormClosedStep] 等待表单关闭超时: ${this.config.formName}`));
                }
            },
            {
                repeat: -1,
                useTimeScale: false,
                tag: 'ActionFlowManager',
            },
        );
    }

    public cancel(runtime: IActionStepRuntime): void {
        this._cleanup(runtime);
    }

    private _cleanup(runtime: IActionStepRuntime): void {
        if (this._timerId !== null) {
            runtime.services.timerManager?.removeTimer(this._timerId);
            this._timerId = null;
        }
    }
}

/** 等待 UIForm 关闭 Step 工厂 */
export class WaitFormClosedStepFactory implements IActionStepFactory<WaitFormClosedStepConfig> {
    public create(config: WaitFormClosedStepConfig, _services: IActionFlowStepServices): IActionFlowStep<WaitFormClosedStepConfig> {
        return new WaitFormClosedStep(config);
    }
}
