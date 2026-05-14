import { ModuleBase } from '../core/ModuleBase';
import { Logger } from '../debug/Logger';
import { IEventManager } from '../interfaces/IEventManager';
import { IInputManager } from '../interfaces/IInputManager';
import {
    DEFAULT_INPUT_SOURCE,
    IInputSource,
    InputActionDefinition,
    InputActionState,
    InputAxisDefinition,
    InputBinding,
    InputEvents,
    InputSnapshot,
} from './InputDefs';

/**
 * 输入管理器
 *
 * 将 Runtime 提交的原始输入快照转换为引擎无关的 action/axis 查询状态和变化事件。
 */
export class InputManager extends ModuleBase implements IInputManager {
    private static readonly TAG = 'InputManager';

    /** action 定义表 */
    private readonly _actions: Map<string, InputActionDefinition> = new Map();
    /** axis 定义表 */
    private readonly _axes: Map<string, InputAxisDefinition> = new Map();
    /** action 当前查询状态 */
    private readonly _actionStates: Map<string, InputActionState> = new Map();
    /** axis 当前值 */
    private readonly _axisValues: Map<string, number> = new Map();
    /** 最近一次提交的输入快照 */
    private _snapshot: InputSnapshot = { activeInputs: [] };
    /** 可选 Runtime 输入源 */
    private _inputSource: IInputSource | null = null;
    /** 可选事件管理器 */
    private _eventManager: IEventManager | null;

    constructor(eventManager?: IEventManager) {
        super();
        this._eventManager = eventManager ?? null;
    }

    /** 模块名称 */
    public get moduleName(): string {
        return 'InputManager';
    }

    /** 模块优先级（核心服务层，低于 UI/Entity/Scene） */
    public get priority(): number {
        return 120;
    }

    /** 模块初始化 */
    public onInit(): void {
        Logger.info(InputManager.TAG, '输入管理器初始化');
    }

    /** 每帧更新输入状态 */
    public onUpdate(_deltaTime: number): void {
        const snapshot = this._inputSource?.getSnapshot() ?? this._snapshot;
        const normalizedSnapshot = this._normalizeSnapshot(snapshot);

        this._updateActions(normalizedSnapshot);
        this._updateAxes(normalizedSnapshot);
        this._snapshot = normalizedSnapshot;
    }

    /** 模块销毁 */
    public onShutdown(): void {
        this._actions.clear();
        this._axes.clear();
        this._actionStates.clear();
        this._axisValues.clear();
        this._snapshot = { activeInputs: [] };
        this._inputSource = null;
        this._eventManager = null;
        Logger.info(InputManager.TAG, '输入管理器关闭');
    }

    /**
     * 注入事件管理器
     * @param eventManager 事件管理器接口
     */
    public setEventManager(eventManager: IEventManager | null): void {
        this._eventManager = eventManager;
    }

    /**
     * 注入 Runtime 输入源策略
     * @param inputSource 输入源策略
     */
    public setInputSource(inputSource: IInputSource | null): void {
        this._inputSource = inputSource;
    }

    /**
     * 直接提交当前帧输入快照
     * @param snapshot 输入快照
     */
    public submitSnapshot(snapshot: InputSnapshot): void {
        this._snapshot = this._normalizeSnapshot(snapshot);
    }

    /**
     * 注册 action 绑定
     * @param definition action 定义
     */
    public registerAction(definition: InputActionDefinition): void {
        const name = this._normalizeName(definition.name, 'action');
        this._ensureUnique(this._actions, name, 'action');
        this._ensureBindings(definition.bindings, name, 'action');

        const actionDefinition: InputActionDefinition = {
            name,
            bindings: definition.bindings.map((binding) => this._normalizeBinding(binding)),
        };

        this._actions.set(name, actionDefinition);
        this._actionStates.set(name, this._createActionState(false, false, false));
    }

    /**
     * 移除 action 绑定
     * @param name action 名称
     * @returns 是否实际移除
     */
    public removeAction(name: string): boolean {
        const normalizedName = this._normalizeName(name, 'action');
        const removed = this._actions.delete(normalizedName);
        this._actionStates.delete(normalizedName);
        return removed;
    }

    /**
     * 注册 axis 绑定
     * @param definition axis 定义
     */
    public registerAxis(definition: InputAxisDefinition): void {
        const name = this._normalizeName(definition.name, 'axis');
        this._ensureUnique(this._axes, name, 'axis');
        this._ensureBindings(definition.bindings, name, 'axis');

        const axisDefinition: InputAxisDefinition = {
            name,
            bindings: definition.bindings.map((binding) => ({
                ...this._normalizeBinding(binding),
                scale: binding.scale,
            })),
        };

        this._axes.set(name, axisDefinition);
        this._axisValues.set(name, 0);
    }

    /**
     * 移除 axis 绑定
     * @param name axis 名称
     * @returns 是否实际移除
     */
    public removeAxis(name: string): boolean {
        const normalizedName = this._normalizeName(name, 'axis');
        const removed = this._axes.delete(normalizedName);
        this._axisValues.delete(normalizedName);
        return removed;
    }

    /**
     * 查询 action 是否在当前帧刚按下
     * @param name action 名称
     * @returns 是否刚按下
     */
    public isActionPressed(name: string): boolean {
        return this._actionStates.get(name)?.pressed ?? false;
    }

    /**
     * 查询 action 是否在当前帧处于按住状态
     * @param name action 名称
     * @returns 是否按住
     */
    public isActionDown(name: string): boolean {
        return this._actionStates.get(name)?.down ?? false;
    }

    /**
     * 查询 action 是否在当前帧刚释放
     * @param name action 名称
     * @returns 是否刚释放
     */
    public isActionReleased(name: string): boolean {
        return this._actionStates.get(name)?.released ?? false;
    }

    /**
     * 查询 axis 当前值
     * @param name axis 名称
     * @returns 归一化到 [-1, 1] 的 axis 值
     */
    public getAxis(name: string): number {
        return this._axisValues.get(name) ?? 0;
    }

    private _updateActions(snapshot: InputSnapshot): void {
        for (const [name, definition] of this._actions.entries()) {
            const previousState = this._actionStates.get(name) ?? this._createActionState(false, false, false);
            const activeBindings = definition.bindings.filter((binding) => this._isBindingActive(binding, snapshot));
            const down = activeBindings.length > 0;
            const pressed = down && !previousState.down;
            const released = !down && previousState.down;

            this._actionStates.set(name, this._createActionState(pressed, down, released));

            if (pressed) {
                this._eventManager?.emit(InputEvents.ActionPressed, {
                    action: name,
                    activeBindings,
                });
            }
            if (released) {
                this._eventManager?.emit(InputEvents.ActionReleased, {
                    action: name,
                    activeBindings: [],
                });
            }
        }
    }

    private _updateAxes(snapshot: InputSnapshot): void {
        for (const [name, definition] of this._axes.entries()) {
            const previousValue = this._axisValues.get(name) ?? 0;
            const rawValue = definition.bindings.reduce((total, binding) => {
                if (!this._isBindingActive(binding, snapshot)) {
                    return total;
                }
                return total + binding.scale;
            }, 0);
            const currentValue = this._clampAxis(rawValue);

            this._axisValues.set(name, currentValue);
            if (currentValue !== previousValue) {
                this._eventManager?.emit(InputEvents.AxisChanged, {
                    axis: name,
                    previousValue,
                    currentValue,
                });
            }
        }
    }

    private _normalizeSnapshot(snapshot: InputSnapshot): InputSnapshot {
        return {
            activeInputs: (snapshot.activeInputs ?? []).map((binding) => this._normalizeBinding(binding)),
            disabledSources: [...(snapshot.disabledSources ?? [])],
        };
    }

    private _normalizeBinding(binding: InputBinding): InputBinding {
        const code = binding.code.trim();
        if (code.length === 0) {
            throw new Error('[InputManager] 输入编码不能为空');
        }

        if (binding.source === undefined) {
            return { code };
        }

        const source = binding.source.trim();
        if (source.length === 0) {
            throw new Error('[InputManager] 输入源不能为空');
        }
        return { code, source };
    }

    private _isBindingActive(binding: InputBinding, snapshot: InputSnapshot): boolean {
        const disabledSources = new Set(snapshot.disabledSources ?? []);
        const activeInputs = snapshot.activeInputs ?? [];

        for (const input of activeInputs) {
            const inputSource = input.source ?? DEFAULT_INPUT_SOURCE;
            if (disabledSources.has(inputSource)) {
                continue;
            }

            if (input.code !== binding.code) {
                continue;
            }

            if (binding.source === undefined || binding.source === inputSource) {
                return true;
            }
        }
        return false;
    }

    private _normalizeName(name: string, kind: 'action' | 'axis'): string {
        const normalizedName = name.trim();
        if (normalizedName.length === 0) {
            throw new Error(`[InputManager] ${kind} 名称不能为空`);
        }
        return normalizedName;
    }

    private _ensureUnique<T>(map: Map<string, T>, name: string, kind: 'action' | 'axis'): void {
        if (map.has(name)) {
            throw new Error(`[InputManager] ${kind} 已存在: ${name}`);
        }
    }

    private _ensureBindings(bindings: readonly InputBinding[], name: string, kind: 'action' | 'axis'): void {
        if (bindings.length === 0) {
            throw new Error(`[InputManager] ${kind} 绑定不能为空: ${name}`);
        }
    }

    private _createActionState(pressed: boolean, down: boolean, released: boolean): InputActionState {
        return { pressed, down, released };
    }

    private _clampAxis(value: number): number {
        return Math.max(-1, Math.min(1, value));
    }
}
