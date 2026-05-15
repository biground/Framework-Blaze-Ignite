# Input 模块

## 职责

InputManager 提供 Framework 层纯 TypeScript 输入抽象，把 Runtime 注入的输入源快照归一为 button、action 和 axis 状态。

## 边界

- 只处理输入语义、绑定和帧级状态。
- Runtime 层负责监听 Cocos、浏览器、手柄或触摸事件，并实现 `IInputSource`。
- 不处理手势识别、文本输入法、UI 焦点导航、配置持久化或设备热插拔。

## 核心 API

```typescript
const input = new InputManager(eventManager);
input.setInputSource(runtimeInputSource);
input.registerAction('jump', ['Keyboard.Space', 'Gamepad.A']);
input.registerAxis('moveX', 'Gamepad.LeftStickX', 0.2);

input.onUpdate(deltaTime);

if (input.isActionPressed('jump')) {
    // 触发跳跃
}

const moveX = input.getAxis('moveX');
```

## 设计取舍

| 设计点 | 选择 | 原因 |
| ------ | ---- | ---- |
| 输入来源 | `IInputSource.getSnapshot()` 策略注入 | 保持 Framework 不依赖引擎、DOM 或真实设备类型 |
| action 重复注册 | 覆盖旧绑定 | 便于 Runtime/Game 层热更新绑定，语义简单可预测 |
| button 边沿 | 比较上一帧和当前帧快照 | `pressed` / `released` 只在状态变化帧为 true |
| axis 死区 | 注册 axis 时配置 | 保持查询 API 简单，避免业务层重复处理小漂移 |
| 事件广播 | 可选 `EventManager` | 有事件模块时广播状态变化；没有时仍可纯查询运行 |

## 常见坑

- 不要在 Framework 层引入 `cc`、`KeyboardEvent` 或 DOM 监听。
- 输入源抛错时 InputManager 会保留上一帧状态并记录错误，Runtime 应尽快恢复输入源。
- 未注册 action/axis 的查询返回稳定空状态：action 为 `false`，axis 为 `0`。
- `onUpdate(0)` 仍表示新一帧采样，只要输入快照没变化就不会重复触发边沿。
