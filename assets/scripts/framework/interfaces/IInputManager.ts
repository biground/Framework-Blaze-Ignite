import {
    IInputSource,
    InputActionDefinition,
    InputAxisDefinition,
    InputSnapshot,
} from '../input/InputDefs';
import { IEventManager } from './IEventManager';

/**
 * 输入管理器接口
 *
 * 业务层依赖此接口查询 action/axis 状态，Runtime 层通过输入源策略或快照提交接入具体平台输入。
 */
export interface IInputManager {
    /**
     * 注入事件管理器，用于广播输入状态变化
     * @param eventManager 事件管理器接口
     */
    setEventManager(eventManager: IEventManager | null): void;

    /**
     * 注入 Runtime 输入源策略
     * @param inputSource 输入源策略
     */
    setInputSource(inputSource: IInputSource | null): void;

    /**
     * 直接提交当前帧输入快照
     * @param snapshot 输入快照
     */
    submitSnapshot(snapshot: InputSnapshot): void;

    /**
     * 注册 action 绑定
     * @param definition action 定义
     */
    registerAction(definition: InputActionDefinition): void;

    /**
     * 移除 action 绑定
     * @param name action 名称
     * @returns 是否实际移除
     */
    removeAction(name: string): boolean;

    /**
     * 注册 axis 绑定
     * @param definition axis 定义
     */
    registerAxis(definition: InputAxisDefinition): void;

    /**
     * 移除 axis 绑定
     * @param name axis 名称
     * @returns 是否实际移除
     */
    removeAxis(name: string): boolean;

    /**
     * 查询 action 是否在当前帧刚按下
     * @param name action 名称
     * @returns 是否刚按下
     */
    isActionPressed(name: string): boolean;

    /**
     * 查询 action 是否在当前帧处于按住状态
     * @param name action 名称
     * @returns 是否按住
     */
    isActionDown(name: string): boolean;

    /**
     * 查询 action 是否在当前帧刚释放
     * @param name action 名称
     * @returns 是否刚释放
     */
    isActionReleased(name: string): boolean;

    /**
     * 查询 axis 当前值
     * @param name axis 名称
     * @returns 归一化到 [-1, 1] 的 axis 值
     */
    getAxis(name: string): number;
}
