import { EventKey } from '../event/EventDefs';

/**
 * 默认输入源名称
 *
 * Runtime 未指定 source 时统一归入 default，避免 Framework 层绑定到具体平台。
 */
export const DEFAULT_INPUT_SOURCE = 'default';

/**
 * 输入信号绑定
 *
 * code 由 Runtime 层定义，例如键盘按键、手柄按钮或触摸虚拟键；Framework 层只做字符串匹配。
 */
export interface InputBinding {
    /** 输入编码 */
    readonly code: string;
    /** 输入源名称，不填表示匹配任意输入源 */
    readonly source?: string;
}

/**
 * action 绑定定义
 */
export interface InputActionDefinition {
    /** action 名称 */
    readonly name: string;
    /** 可触发该 action 的输入绑定列表 */
    readonly bindings: readonly InputBinding[];
}

/**
 * axis 绑定定义
 *
 * scale 表示该输入激活后对轴值的贡献，常用 -1 或 1，也可用于手柄归一化权重。
 */
export interface InputAxisBinding extends InputBinding {
    /** 输入激活后贡献到轴上的数值 */
    readonly scale: number;
}

/**
 * axis 定义
 */
export interface InputAxisDefinition {
    /** axis 名称 */
    readonly name: string;
    /** 参与合成该 axis 的输入绑定列表 */
    readonly bindings: readonly InputAxisBinding[];
}

/**
 * Runtime 提交给 Framework 的单帧输入快照
 *
 * MVP 只消费每帧最终状态，不表达同一帧内先按下后释放的事件序列。
 */
export interface InputSnapshot {
    /** 当前帧处于激活状态的输入信号 */
    readonly activeInputs?: readonly InputBinding[];
    /** 本帧禁用的输入源，禁用后该 source 的输入不参与 action/axis 计算 */
    readonly disabledSources?: readonly string[];
}

/**
 * Runtime 输入源策略
 *
 * Runtime 层负责把 Cocos、DOM、手柄或触摸输入转换为 InputSnapshot。
 */
export interface IInputSource {
    /**
     * 获取当前帧输入快照
     * @returns 当前帧输入快照
     */
    getSnapshot(): InputSnapshot;
}

/**
 * action 查询状态
 */
export interface InputActionState {
    /** 当前帧是否刚按下 */
    readonly pressed: boolean;
    /** 当前帧是否处于按住状态 */
    readonly down: boolean;
    /** 当前帧是否刚释放 */
    readonly released: boolean;
}

/**
 * action 事件载荷
 */
export interface InputActionEvent {
    /** action 名称 */
    readonly action: string;
    /** 当前激活的绑定；释放事件为空数组 */
    readonly activeBindings: readonly InputBinding[];
}

/**
 * axis 事件载荷
 */
export interface InputAxisEvent {
    /** axis 名称 */
    readonly axis: string;
    /** 上一帧 axis 值 */
    readonly previousValue: number;
    /** 当前帧 axis 值 */
    readonly currentValue: number;
}

/**
 * Input 模块事件定义
 */
export const InputEvents = {
    /** action 从未激活变为激活 */
    ActionPressed: new EventKey<InputActionEvent>('input_action_pressed'),
    /** action 从激活变为未激活 */
    ActionReleased: new EventKey<InputActionEvent>('input_action_released'),
    /** axis 值发生变化 */
    AxisChanged: new EventKey<InputAxisEvent>('input_axis_changed'),
} as const;
