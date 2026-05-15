import {
    IInputSource,
    InputActionName,
    InputAxisName,
    InputButtonCode,
} from '../input/InputDefs';
import { IEventManager } from './IEventManager';

/**
 * 输入管理器接口
 *
 * 管理引擎无关的 button、action 和 axis 输入状态。
 * 业务层应依赖此接口而非 InputManager 实现类。
 */
export interface IInputManager {
    /**
     * 注入事件管理器，用于广播输入状态变化
     * @param eventManager 事件管理器接口
     */
    setEventManager(eventManager: IEventManager | null): void;

    /**
     * 注入输入源策略
     * @param source 输入源策略，传 null 表示清空输入源
     */
    setInputSource(source: IInputSource | null): void;

    /**
     * 注册 action 按钮绑定；同名 action 再次注册会覆盖旧绑定
     * @param action action 名称
     * @param buttons 触发该 action 的按钮列表
     */
    registerAction(action: InputActionName, buttons: readonly InputButtonCode[]): void;

    /**
     * 移除 action 绑定并清理该 action 状态
     * @param action action 名称
     * @returns 是否实际移除
     */
    removeAction(action: InputActionName): boolean;

    /**
     * 注册 axis 映射；同名 axis 再次注册会覆盖旧映射
     * @param axis 逻辑 axis 名称
     * @param sourceAxis 输入源中的原始 axis 名称
     * @param deadZone 死区阈值，默认 0
     */
    registerAxis(axis: InputAxisName, sourceAxis: InputAxisName, deadZone?: number): void;

    /**
     * 移除 axis 映射并清理该 axis 状态
     * @param axis 逻辑 axis 名称
     * @returns 是否实际移除
     */
    removeAxis(axis: InputAxisName): boolean;

    /**
     * 查询 button 当前帧是否刚按下
     * @param button 按钮标识
     * @returns 是否刚按下
     */
    isButtonPressed(button: InputButtonCode): boolean;

    /**
     * 查询 button 当前帧是否保持按下
     * @param button 按钮标识
     * @returns 是否保持按下
     */
    isButtonHeld(button: InputButtonCode): boolean;

    /**
     * 查询 button 当前帧是否刚释放
     * @param button 按钮标识
     * @returns 是否刚释放
     */
    isButtonReleased(button: InputButtonCode): boolean;

    /**
     * 查询 action 当前帧是否刚按下
     * @param action action 名称
     * @returns 是否刚按下
     */
    isActionPressed(action: InputActionName): boolean;

    /**
     * 查询 action 当前帧是否保持按下
     * @param action action 名称
     * @returns 是否保持按下
     */
    isActionHeld(action: InputActionName): boolean;

    /**
     * 查询 action 当前帧是否刚释放
     * @param action action 名称
     * @returns 是否刚释放
     */
    isActionReleased(action: InputActionName): boolean;

    /**
     * 查询归一化后的 axis 值
     * @param axis 逻辑 axis 名称
     * @returns axis 值，未注册或缺失输入时返回 0
     */
    getAxis(axis: InputAxisName): number;
}
