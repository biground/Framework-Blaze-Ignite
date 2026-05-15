import { EventManager } from '@framework/event/EventManager';
import { InputManager } from '@framework/input/InputManager';
import { IInputSource, InputEvents, InputSourceSnapshot } from '@framework/input/InputDefs';

jest.mock('@framework/debug/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    },
}));

class MutableInputSource implements IInputSource {
    public readonly buttons = new Set<string>();
    public readonly axes = new Map<string, number>();
    public error: Error | null = null;

    public getSnapshot(): InputSourceSnapshot {
        if (this.error) {
            throw this.error;
        }

        return {
            buttons: new Set(this.buttons),
            axes: new Map(this.axes),
        };
    }
}

function createManager(): {
    manager: InputManager;
    eventManager: EventManager;
    source: MutableInputSource;
} {
    const eventManager = new EventManager();
    eventManager.onInit();

    const source = new MutableInputSource();
    const manager = new InputManager(eventManager);
    manager.setInputSource(source);
    manager.onInit();
    return { manager, eventManager, source };
}

describe('InputManager', () => {
    describe('基础信息', () => {
        test('moduleName 和 priority 符合模块注册约定', () => {
            const { manager } = createManager();

            expect(manager.moduleName).toBe('InputManager');
            expect(manager.priority).toBe(80);
            expect(manager.isButtonHeld('Space')).toBe(false);
        });

        test('未设置输入源时 update 不抛错且保持空状态', () => {
            const manager = new InputManager();
            manager.onInit();
            manager.registerAction('jump', ['Space']);
            manager.registerAxis('moveX', 'stickX', 0.2);

            expect(() => manager.onUpdate(0.016)).not.toThrow();

            expect(manager.isActionHeld('jump')).toBe(false);
            expect(manager.isActionPressed('jump')).toBe(false);
            expect(manager.isActionReleased('jump')).toBe(false);
            expect(manager.getAxis('moveX')).toBe(0);
        });
    });

    describe('按键与 action 状态', () => {
        test('同一 action 支持多个 button 绑定并按帧区分 pressed held released', () => {
            const { manager, source } = createManager();
            manager.registerAction('jump', ['Space', 'GamepadA']);

            source.buttons.add('Space');
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(true);
            expect(manager.isActionHeld('jump')).toBe(true);
            expect(manager.isActionReleased('jump')).toBe(false);
            expect(manager.isButtonPressed('Space')).toBe(true);
            expect(manager.isButtonHeld('Space')).toBe(true);

            manager.onUpdate(0);

            expect(manager.isActionPressed('jump')).toBe(false);
            expect(manager.isActionHeld('jump')).toBe(true);
            expect(manager.isActionReleased('jump')).toBe(false);

            source.buttons.delete('Space');
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(false);
            expect(manager.isActionHeld('jump')).toBe(false);
            expect(manager.isActionReleased('jump')).toBe(true);
            expect(manager.isButtonReleased('Space')).toBe(true);
        });

        test('重复注册同名 action 会覆盖旧绑定', () => {
            const { manager, source } = createManager();
            manager.registerAction('confirm', ['Enter']);

            source.buttons.add('Enter');
            manager.onUpdate(0.016);
            expect(manager.isActionHeld('confirm')).toBe(true);

            manager.registerAction('confirm', ['Space']);
            manager.onUpdate(0.016);

            expect(manager.isActionHeld('confirm')).toBe(false);
            expect(manager.isActionReleased('confirm')).toBe(true);

            source.buttons.add('Space');
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('confirm')).toBe(true);
            expect(manager.isActionHeld('confirm')).toBe(true);
        });

        test('removeAction 移除绑定并清理 action 状态', () => {
            const { manager, source } = createManager();
            manager.registerAction('fire', ['MouseLeft']);

            source.buttons.add('MouseLeft');
            manager.onUpdate(0.016);
            expect(manager.isActionHeld('fire')).toBe(true);

            expect(manager.removeAction('fire')).toBe(true);

            expect(manager.isActionHeld('fire')).toBe(false);
            expect(manager.isActionPressed('fire')).toBe(false);
            expect(manager.isActionReleased('fire')).toBe(false);
            expect(manager.removeAction('fire')).toBe(false);
        });
    });

    describe('axis 状态', () => {
        test('registerAxis 支持源轴映射和死区处理', () => {
            const { manager, source } = createManager();
            manager.registerAxis('moveX', 'stickX', 0.2);

            source.axes.set('stickX', 0.19);
            manager.onUpdate(0.016);
            expect(manager.getAxis('moveX')).toBe(0);

            source.axes.set('stickX', 0.5);
            manager.onUpdate(0.016);
            expect(manager.getAxis('moveX')).toBe(0.5);

            source.axes.set('stickX', -0.75);
            manager.onUpdate(0.016);
            expect(manager.getAxis('moveX')).toBe(-0.75);
            expect(manager.getAxis('unknown')).toBe(0);
        });

        test('非法 axis 死区抛出 InputManager 错误', () => {
            const { manager } = createManager();

            expect(() => manager.registerAxis('moveX', 'stickX', -0.1)).toThrow(
                '[InputManager] axis 死区必须在 0 到 1 之间: -0.1',
            );
            expect(() => manager.registerAxis('moveX', 'stickX', 1.1)).toThrow(
                '[InputManager] axis 死区必须在 0 到 1 之间: 1.1',
            );
        });
    });

    describe('事件广播与异常隔离', () => {
        test('action 和 axis 变化通过 EventManager 广播', () => {
            const { manager, eventManager, source } = createManager();
            const actionListener = jest.fn();
            const axisListener = jest.fn();
            manager.registerAction('jump', ['Space']);
            manager.registerAxis('moveX', 'stickX', 0.1);
            eventManager.on(InputEvents.ActionChanged, actionListener);
            eventManager.on(InputEvents.AxisChanged, axisListener);

            source.buttons.add('Space');
            source.axes.set('stickX', 0.5);
            manager.onUpdate(0.016);

            expect(actionListener).toHaveBeenCalledWith({
                action: 'jump',
                pressed: true,
                held: true,
                released: false,
            });
            expect(axisListener).toHaveBeenCalledWith({
                axis: 'moveX',
                previousValue: 0,
                currentValue: 0.5,
            });

            actionListener.mockClear();
            axisListener.mockClear();
            manager.onUpdate(0);

            expect(actionListener).not.toHaveBeenCalled();
            expect(axisListener).not.toHaveBeenCalled();
        });

        test('输入源抛错时保留上一帧状态并记录错误', () => {
            const { manager, source } = createManager();
            manager.registerAction('jump', ['Space']);

            source.buttons.add('Space');
            manager.onUpdate(0.016);
            source.buttons.clear();
            source.error = new Error('device lost');

            expect(() => manager.onUpdate(0.016)).not.toThrow();

            expect(manager.isActionHeld('jump')).toBe(true);
            expect(manager.isActionReleased('jump')).toBe(false);
        });

        test('无事件管理器时查询 API 仍可用', () => {
            const source = new MutableInputSource();
            const manager = new InputManager();
            manager.setInputSource(source);
            manager.registerAction('jump', ['Space']);

            source.buttons.add('Space');
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(true);
            expect(manager.isActionHeld('jump')).toBe(true);
        });
    });

    describe('生命周期清理', () => {
        test('shutdown 清理绑定、状态和输入源引用', () => {
            const { manager, source } = createManager();
            manager.registerAction('jump', ['Space']);
            manager.registerAxis('moveX', 'stickX');

            source.buttons.add('Space');
            source.axes.set('stickX', 1);
            manager.onUpdate(0.016);
            manager.onShutdown();

            expect(manager.isActionHeld('jump')).toBe(false);
            expect(manager.isButtonHeld('Space')).toBe(false);
            expect(manager.getAxis('moveX')).toBe(0);
            expect(() => manager.onUpdate(0.016)).not.toThrow();
        });
    });
});
