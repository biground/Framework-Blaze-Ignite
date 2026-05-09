import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

/** 等待事件 Step 配置 */
export interface WaitEventStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'waitEvent';
    /** 通过 ActionFlowManager.registerEventKey 注册的事件名 */
    readonly eventName: string;
    /** 超时时间（秒） */
    readonly timeoutSeconds?: number;
}

/** 等待 EventManager 事件 Step */
export class WaitEventStep implements IActionFlowStep<WaitEventStepConfig> {
    private _timerId: number | null = null;
    private _listening = false;
    private readonly _caller = {};

    public constructor(public readonly config: WaitEventStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        const eventManager = runtime.services.eventManager;
        const eventKey = runtime.services.eventKeys.get(this.config.eventName);
        if (!eventManager || !eventKey) {
            runtime.fail(new Error(`[WaitEventStep] 事件未注册: ${this.config.eventName}`));
            return;
        }

        const callback = (): void => {
            this._cleanup(runtime);
            runtime.complete();
        };
        eventManager.on(eventKey, callback, this._caller);
        this._listening = true;

        if (this.config.timeoutSeconds !== undefined) {
            const timerManager = runtime.services.timerManager;
            if (!timerManager) {
                this._cleanup(runtime);
                runtime.fail(new Error('[WaitEventStep] TimerManager 未设置'));
                return;
            }
            this._timerId = timerManager.addTimer(
                this.config.timeoutSeconds,
                () => {
                    this._cleanup(runtime);
                    runtime.fail(new Error(`[WaitEventStep] 等待事件超时: ${this.config.eventName}`));
                },
                {
                    useTimeScale: false,
                    tag: 'ActionFlowManager',
                },
            );
        }
    }

    public cancel(runtime: IActionStepRuntime): void {
        this._cleanup(runtime);
    }

    private _cleanup(runtime: IActionStepRuntime): void {
        if (this._listening) {
            const eventKey = runtime.services.eventKeys.get(this.config.eventName);
            if (eventKey && runtime.services.eventManager) {
                runtime.services.eventManager.offByCaller(this._caller);
            }
            this._listening = false;
        }
        if (this._timerId !== null) {
            runtime.services.timerManager?.removeTimer(this._timerId);
            this._timerId = null;
        }
    }
}

/** 等待事件 Step 工厂 */
export class WaitEventStepFactory implements IActionStepFactory<WaitEventStepConfig> {
    public create(config: WaitEventStepConfig, _services: IActionFlowStepServices): IActionFlowStep<WaitEventStepConfig> {
        return new WaitEventStep(config);
    }
}
