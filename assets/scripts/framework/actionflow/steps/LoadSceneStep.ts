import { ActionStepConfig, IActionFlowStep, IActionFlowStepServices, IActionStepFactory, IActionStepRuntime } from '../ActionFlowDefs';

const POLL_INTERVAL_SECONDS = 0.016;

/** 加载场景 Step 配置 */
export interface LoadSceneStepConfig extends ActionStepConfig {
    /** Step 类型 */
    readonly type: 'loadScene';
    /** 场景名称 */
    readonly sceneName: string;
    /** 超时时间（秒） */
    readonly timeoutSeconds?: number;
}

/** 加载场景 Step */
export class LoadSceneStep implements IActionFlowStep<LoadSceneStepConfig> {
    private _timerId: number | null = null;
    private _elapsed = 0;

    public constructor(public readonly config: LoadSceneStepConfig) {}

    public execute(runtime: IActionStepRuntime): void {
        const sceneManager = runtime.services.sceneManager;
        const timerManager = runtime.services.timerManager;
        if (!sceneManager) {
            runtime.fail(new Error('[LoadSceneStep] SceneManager 未设置'));
            return;
        }
        if (sceneManager.currentScene === this.config.sceneName && !sceneManager.isLoading) {
            runtime.complete();
            return;
        }
        if (!timerManager) {
            runtime.fail(new Error('[LoadSceneStep] TimerManager 未设置'));
            return;
        }

        sceneManager.loadScene(this.config.sceneName);
        this._timerId = timerManager.addTimer(
            POLL_INTERVAL_SECONDS,
            () => {
                this._elapsed += POLL_INTERVAL_SECONDS;
                if (sceneManager.currentScene === this.config.sceneName && !sceneManager.isLoading) {
                    this._cleanup(runtime);
                    runtime.complete();
                    return;
                }
                if (this.config.timeoutSeconds !== undefined && this._elapsed >= this.config.timeoutSeconds) {
                    this._cleanup(runtime);
                    runtime.fail(new Error(`[LoadSceneStep] 加载场景超时: ${this.config.sceneName}`));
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

/** 加载场景 Step 工厂 */
export class LoadSceneStepFactory implements IActionStepFactory<LoadSceneStepConfig> {
    public create(config: LoadSceneStepConfig, _services: IActionFlowStepServices): IActionFlowStep<LoadSceneStepConfig> {
        return new LoadSceneStep(config);
    }
}
