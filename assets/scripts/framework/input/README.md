# InputManager 输入抽象模块

InputManager 负责把 Runtime 层提交的原始输入快照转换为 Framework 层可查询的 action / axis 状态。它不监听 Cocos、DOM、Node 或任何具体平台事件，Runtime 只需要实现 `IInputSource` 或每帧调用 `submitSnapshot()`。

## 设计边界

- Framework 层只处理字符串形式的 `code` 和 `source`，不关心它来自键盘、手柄、触摸还是虚拟摇杆。
- MVP 只消费每帧最终 `InputSnapshot`，不表达同一帧内“先按下再释放”的事件序列。
- 事件只在 action `pressed` / `released` 或 axis 值变化时广播，避免每帧噪音。
- UI 焦点、输入屏蔽层、快捷键冲突、手势识别和重映射 UI 由后续策略或业务层处理。

## 最小用法

```typescript
const input = new InputManager(eventManager);

input.registerAction({
    name: 'jump',
    bindings: [
        { code: 'Space', source: 'keyboard' },
        { code: 'ButtonSouth', source: 'gamepad' },
    ],
});

input.registerAxis({
    name: 'moveX',
    bindings: [
        { code: 'KeyA', source: 'keyboard', scale: -1 },
        { code: 'KeyD', source: 'keyboard', scale: 1 },
    ],
});

input.submitSnapshot({
    activeInputs: [{ code: 'Space', source: 'keyboard' }],
});
input.onUpdate(0.016);

if (input.isActionPressed('jump')) {
    // 业务层处理跳跃
}
```

## Runtime 接入

Runtime 可注入输入源策略，由主循环驱动 `onUpdate()`：

```typescript
class RuntimeInputSource implements IInputSource {
    public getSnapshot(): InputSnapshot {
        return {
            activeInputs: [
                // Runtime 层填充当前帧最终状态
            ],
        };
    }
}

input.setInputSource(new RuntimeInputSource());
```

如果某个输入源暂时不可用，可在快照中加入 `disabledSources`：

```typescript
input.submitSnapshot({
    activeInputs: [{ code: 'ButtonSouth', source: 'gamepad' }],
    disabledSources: ['gamepad'],
});
```

## 帧语义

- `isActionPressed(name)`：上一帧未激活，本帧激活。
- `isActionDown(name)`：本帧处于激活状态。
- `isActionReleased(name)`：上一帧激活，本帧未激活。
- `getAxis(name)`：所有激活 binding 的 `scale` 求和后钳制到 `[-1, 1]`。

重复注册同名 action / axis 会抛出 `[InputManager] ...` 错误；如需替换绑定，应先调用 `removeAction()` 或 `removeAxis()`。
