import { EventKey } from '../event/EventDefs';

/**
 * 输入按钮标识
 *
 * Framework 层只保存语义化字符串，Runtime 层负责把真实设备按键映射成该标识。
 */
export type InputButtonCode = string;

/**
 * 输入 action 名称
 */
export type InputActionName = string;

/**
 * 输入 axis 名称
 */
export type InputAxisName = string;

/**
 * 输入源快照
 *
 * 表示某一帧 Runtime 输入源采集到的原始状态。
 */
export interface InputSourceSnapshot {
    /** 当前帧处于按下状态的按钮集合 */
    readonly buttons?: ReadonlySet<InputButtonCode> | readonly InputButtonCode[];
    /** 当前帧轴值映射，未出现的轴按 0 处理 */
    readonly axes?: ReadonlyMap<InputAxisName, number>;
}

/**
 * 输入源策略接口
 *
 * Runtime 层实现该接口，将 Cocos、浏览器、手柄或测试输入转换为纯 TypeScript 快照。
 */
export interface IInputSource {
    /**
     * 获取当前帧输入快照
     * @returns 当前帧输入源状态
     */
    getSnapshot(): InputSourceSnapshot;
}

/**
 * action 绑定配置
 */
export interface InputActionBinding {
    /** action 名称 */
    readonly action: InputActionName;
    /** 触发该 action 的按钮列表，任一按钮按下即视为 held */
    readonly buttons: readonly InputButtonCode[];
}

/**
 * axis 绑定配置
 */
export interface InputAxisBinding {
    /** 逻辑 axis 名称 */
    readonly axis: InputAxisName;
    /** 输入源中的原始 axis 名称 */
    readonly sourceAxis: InputAxisName;
    /** 死区阈值，绝对值小于等于该值时归零 */
    readonly deadZone: number;
}

/**
 * action 帧状态
 */
export interface InputActionState {
    /** 当前帧是否刚按下 */
    readonly pressed: boolean;
    /** 当前帧是否保持按下 */
    readonly held: boolean;
    /** 当前帧是否刚释放 */
    readonly released: boolean;
}

/**
 * action 状态变化事件载荷
 */
export interface InputActionChangedEvent extends InputActionState {
    /** 发生变化的 action 名称 */
    readonly action: InputActionName;
}

/**
 * axis 状态变化事件载荷
 */
export interface InputAxisChangedEvent {
    /** 发生变化的 axis 名称 */
    readonly axis: InputAxisName;
    /** 上一帧归一化后的 axis 值 */
    readonly previousValue: number;
    /** 当前帧归一化后的 axis 值 */
    readonly currentValue: number;
}

/**
 * button 状态变化事件载荷
 */
export interface InputButtonChangedEvent {
    /** 发生变化的按钮标识 */
    readonly button: InputButtonCode;
    /** 当前帧是否刚按下 */
    readonly pressed: boolean;
    /** 当前帧是否保持按下 */
    readonly held: boolean;
    /** 当前帧是否刚释放 */
    readonly released: boolean;
}

/**
 * Input 模块事件定义
 */
export const InputEvents = {
    /** action 按下或释放时触发 */
    ActionChanged: new EventKey<InputActionChangedEvent>('input_action_changed'),
    /** axis 归一化值发生变化时触发 */
    AxisChanged: new EventKey<InputAxisChangedEvent>('input_axis_changed'),
    /** button 按下或释放时触发 */
    ButtonChanged: new EventKey<InputButtonChangedEvent>('input_button_changed'),
} as const;
