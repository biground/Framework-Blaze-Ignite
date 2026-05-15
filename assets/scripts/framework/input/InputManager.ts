import { ModuleBase } from '../core/ModuleBase';
import { Logger } from '../debug/Logger';
import { IEventManager } from '../interfaces/IEventManager';
import { IInputManager } from '../interfaces/IInputManager';
import {
    IInputSource,
    InputActionName,
    InputActionState,
    InputAxisBinding,
    InputAxisName,
    InputButtonCode,
    InputEvents,
    InputSourceSnapshot,
} from './InputDefs';

/**
 * 输入管理器
 *
 * 提供 Framework 层纯 TypeScript 输入抽象，将 Runtime 输入源快照归一为 button、action 和 axis 状态。
 */
export class InputManager extends ModuleBase implements IInputManager {
    private static readonly TAG = 'InputManager';

    /** 可选事件管理器 */
    private _eventManager: IEventManager | null;
    /** 可选输入源策略 */
    private _inputSource: IInputSource | null = null;
    /** action 到 button 集合的绑定 */
    private readonly _actionBindings = new Map<InputActionName, Set<InputButtonCode>>();
    /** axis 逻辑名到输入源 axis 的映射 */
    private readonly _axisBindings = new Map<InputAxisName, InputAxisBinding>();
    /** 上一帧处于按下状态的原始 button */
    private _previousButtons = new Set<InputButtonCode>();
    /** 当前帧处于按下状态的原始 button */
    private _currentButtons = new Set<InputButtonCode>();
    /** action 当前帧状态 */
    private readonly _actionStates = new Map<InputActionName, InputActionState>();
    /** axis 当前归一化值 */
    private readonly _axisValues = new Map<InputAxisName, number>();

    constructor(eventManager?: IEventManager) {
        super();
        this._eventManager = eventManager ?? null;
    }

    /** 模块名称 */
    public get moduleName(): string {
        return 'InputManager';
    }

    /** 模块优先级（基础设施层，晚于 EventManager） */
    public get priority(): number {
        return 80;
    }

    /** 模块初始化 */
    public onInit(): void {
        Logger.info(InputManager.TAG, '输入管理器初始化');
    }

    /**
     * 每帧更新输入状态
     * @param _deltaTime 时间增量，输入快照按帧采集，不依赖时间缩放
     */
    public onUpdate(_deltaTime: number): void {
        const snapshot = this._readSnapshot();
        if (!snapshot) {
            this._clearEdges();
            return;
        }

        const nextButtons = this._normalizeButtons(snapshot);
        const nextAxes = this._normalizeAxes(snapshot);

        this._previousButtons = this._currentButtons;
        this._currentButtons = nextButtons;

        this._emitButtonChanges();
        this._updateActionStates();
        this._updateAxisStates(nextAxes);
    }

    /** 模块销毁 */
    public onShutdown(): void {
        this._eventManager = null;
        this._inputSource = null;
        this._actionBindings.clear();
        this._axisBindings.clear();
        this._previousButtons.clear();
        this._currentButtons.clear();
        this._actionStates.clear();
        this._axisValues.clear();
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
     * 注入输入源策略
     * @param source 输入源策略，传 null 表示清空输入源
     */
    public setInputSource(source: IInputSource | null): void {
        this._inputSource = source;
    }

    /**
     * 注册 action 按钮绑定；同名 action 再次注册会覆盖旧绑定
     * @param action action 名称
     * @param buttons 触发该 action 的按钮列表
     */
    public registerAction(action: InputActionName, buttons: readonly InputButtonCode[]): void {
        this._assertName(action, 'action');
        if (buttons.length === 0) {
            throw new Error('[InputManager] action 至少需要绑定一个 button');
        }

        const normalizedButtons = new Set<InputButtonCode>();
        for (const button of buttons) {
            this._assertName(button, 'button');
            normalizedButtons.add(button);
        }

        this._actionBindings.set(action, normalizedButtons);
        if (!this._actionStates.has(action)) {
            this._actionStates.set(action, this._createActionState(false, false, false));
        }
    }

    /**
     * 移除 action 绑定并清理该 action 状态
     * @param action action 名称
     * @returns 是否实际移除
     */
    public removeAction(action: InputActionName): boolean {
        const removed = this._actionBindings.delete(action);
        this._actionStates.delete(action);
        return removed;
    }

    /**
     * 注册 axis 映射；同名 axis 再次注册会覆盖旧映射
     * @param axis 逻辑 axis 名称
     * @param sourceAxis 输入源中的原始 axis 名称
     * @param deadZone 死区阈值，默认 0
     */
    public registerAxis(axis: InputAxisName, sourceAxis: InputAxisName, deadZone: number = 0): void {
        this._assertName(axis, 'axis');
        this._assertName(sourceAxis, 'sourceAxis');
        this._assertDeadZone(deadZone);

        this._axisBindings.set(axis, {
            axis,
            sourceAxis,
            deadZone,
        });
        if (!this._axisValues.has(axis)) {
            this._axisValues.set(axis, 0);
        }
    }

    /**
     * 移除 axis 映射并清理该 axis 状态
     * @param axis 逻辑 axis 名称
     * @returns 是否实际移除
     */
    public removeAxis(axis: InputAxisName): boolean {
        const removed = this._axisBindings.delete(axis);
        this._axisValues.delete(axis);
        return removed;
    }

    /**
     * 查询 button 当前帧是否刚按下
     * @param button 按钮标识
     * @returns 是否刚按下
     */
    public isButtonPressed(button: InputButtonCode): boolean {
        return this._currentButtons.has(button) && !this._previousButtons.has(button);
    }

    /**
     * 查询 button 当前帧是否保持按下
     * @param button 按钮标识
     * @returns 是否保持按下
     */
    public isButtonHeld(button: InputButtonCode): boolean {
        return this._currentButtons.has(button);
    }

    /**
     * 查询 button 当前帧是否刚释放
     * @param button 按钮标识
     * @returns 是否刚释放
     */
    public isButtonReleased(button: InputButtonCode): boolean {
        return !this._currentButtons.has(button) && this._previousButtons.has(button);
    }

    /**
     * 查询 action 当前帧是否刚按下
     * @param action action 名称
     * @returns 是否刚按下
     */
    public isActionPressed(action: InputActionName): boolean {
        return this._actionStates.get(action)?.pressed ?? false;
    }

    /**
     * 查询 action 当前帧是否保持按下
     * @param action action 名称
     * @returns 是否保持按下
     */
    public isActionHeld(action: InputActionName): boolean {
        return this._actionStates.get(action)?.held ?? false;
    }

    /**
     * 查询 action 当前帧是否刚释放
     * @param action action 名称
     * @returns 是否刚释放
     */
    public isActionReleased(action: InputActionName): boolean {
        return this._actionStates.get(action)?.released ?? false;
    }

    /**
     * 查询归一化后的 axis 值
     * @param axis 逻辑 axis 名称
     * @returns axis 值，未注册或缺失输入时返回 0
     */
    public getAxis(axis: InputAxisName): number {
        return this._axisValues.get(axis) ?? 0;
    }

    private _readSnapshot(): InputSourceSnapshot | null {
        if (!this._inputSource) {
            return null;
        }

        try {
            return this._inputSource.getSnapshot();
        } catch (error) {
            const message = this._getErrorMessage(error);
            Logger.error(InputManager.TAG, `[InputManager] 输入源快照读取失败: ${message}`);
            return null;
        }
    }

    private _normalizeButtons(snapshot: InputSourceSnapshot): Set<InputButtonCode> {
        const buttons = new Set<InputButtonCode>();
        if (!snapshot.buttons) {
            return buttons;
        }

        for (const button of snapshot.buttons) {
            buttons.add(button);
        }
        return buttons;
    }

    private _normalizeAxes(snapshot: InputSourceSnapshot): Map<InputAxisName, number> {
        const axes = new Map<InputAxisName, number>();
        if (!snapshot.axes) {
            return axes;
        }

        for (const [axis, value] of snapshot.axes.entries()) {
            axes.set(axis, value);
        }
        return axes;
    }

    private _emitButtonChanges(): void {
        const buttons = new Set<InputButtonCode>([...this._previousButtons, ...this._currentButtons]);
        for (const button of buttons) {
            const held = this._currentButtons.has(button);
            const previousHeld = this._previousButtons.has(button);
            if (held === previousHeld) {
                continue;
            }

            this._eventManager?.emit(InputEvents.ButtonChanged, {
                button,
                pressed: held && !previousHeld,
                held,
                released: !held && previousHeld,
            });
        }
    }

    private _updateActionStates(): void {
        for (const [action, buttons] of this._actionBindings.entries()) {
            const previousState = this._actionStates.get(action) ?? this._createActionState(false, false, false);
            const held = this._isAnyButtonHeld(buttons);
            const nextState = this._createActionState(held && !previousState.held, held, !held && previousState.held);

            this._actionStates.set(action, nextState);
            if (nextState.pressed || nextState.released) {
                this._eventManager?.emit(InputEvents.ActionChanged, {
                    action,
                    pressed: nextState.pressed,
                    held: nextState.held,
                    released: nextState.released,
                });
            }
        }
    }

    private _updateAxisStates(sourceAxes: Map<InputAxisName, number>): void {
        for (const [axis, binding] of this._axisBindings.entries()) {
            const previousValue = this._axisValues.get(axis) ?? 0;
            const rawValue = sourceAxes.get(binding.sourceAxis) ?? 0;
            const currentValue = this._applyDeadZone(rawValue, binding.deadZone);

            this._axisValues.set(axis, currentValue);
            if (previousValue !== currentValue) {
                this._eventManager?.emit(InputEvents.AxisChanged, {
                    axis,
                    previousValue,
                    currentValue,
                });
            }
        }
    }

    private _clearEdges(): void {
        for (const [action, state] of this._actionStates.entries()) {
            if (state.pressed || state.released) {
                this._actionStates.set(action, this._createActionState(false, state.held, false));
            }
        }
    }

    private _isAnyButtonHeld(buttons: ReadonlySet<InputButtonCode>): boolean {
        for (const button of buttons) {
            if (this._currentButtons.has(button)) {
                return true;
            }
        }
        return false;
    }

    private _applyDeadZone(value: number, deadZone: number): number {
        if (Math.abs(value) <= deadZone) {
            return 0;
        }
        return value;
    }

    private _assertName(name: string, label: string): void {
        if (name.trim().length === 0) {
            throw new Error(`[InputManager] ${label} 名称不能为空`);
        }
    }

    private _assertDeadZone(deadZone: number): void {
        if (deadZone < 0 || deadZone > 1) {
            throw new Error(`[InputManager] axis 死区必须在 0 到 1 之间: ${deadZone}`);
        }
    }

    private _createActionState(pressed: boolean, held: boolean, released: boolean): InputActionState {
        return { pressed, held, released };
    }

    private _getErrorMessage(error: unknown): string {
        if (error instanceof Error) {
            return error.message;
        }
        return String(error);
    }
}
