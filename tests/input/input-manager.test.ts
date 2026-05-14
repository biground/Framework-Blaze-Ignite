import { InputManager } from '@framework/input/InputManager';
import { InputEvents, InputSnapshot, IInputSource } from '@framework/input/InputDefs';
import { EventManager } from '@framework/event/EventManager';

jest.mock('@framework/debug/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    },
}));

class SnapshotSource implements IInputSource {
    public snapshot: InputSnapshot = { activeInputs: [] };

    public getSnapshot(): InputSnapshot {
        return this.snapshot;
    }
}

function createManager(withEventManager: boolean = true): {
    manager: InputManager;
    eventManager: EventManager | null;
} {
    const eventManager = withEventManager ? new EventManager() : null;
    eventManager?.onInit();

    const manager = new InputManager(eventManager ?? undefined);
    manager.onInit();
    return { manager, eventManager };
}

describe('InputManager', () => {
    describe('基础信息', () => {
        test('moduleName 和 priority 符合模块注册约定', () => {
            const { manager } = createManager(false);

            expect(manager.moduleName).toBe('InputManager');
            expect(manager.priority).toBe(120);
        });
    });

    describe('action 状态', () => {
        test('未注入 EventManager 时仍能维护 pressed/down/released 查询状态', () => {
            const { manager } = createManager(false);
            manager.registerAction({
                name: 'jump',
                bindings: [{ code: 'Space', source: 'keyboard' }],
            });

            manager.submitSnapshot({
                activeInputs: [{ code: 'Space', source: 'keyboard' }],
            });
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(true);
            expect(manager.isActionDown('jump')).toBe(true);
            expect(manager.isActionReleased('jump')).toBe(false);

            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(false);
            expect(manager.isActionDown('jump')).toBe(true);
            expect(manager.isActionReleased('jump')).toBe(false);

            manager.submitSnapshot({ activeInputs: [] });
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('jump')).toBe(false);
            expect(manager.isActionDown('jump')).toBe(false);
            expect(manager.isActionReleased('jump')).toBe(true);
        });

        test('同一 action 支持多个 binding，任一 binding 激活即为 down', () => {
            const { manager } = createManager(false);
            manager.registerAction({
                name: 'confirm',
                bindings: [
                    { code: 'Enter', source: 'keyboard' },
                    { code: 'ButtonSouth', source: 'gamepad' },
                ],
            });

            manager.submitSnapshot({
                activeInputs: [{ code: 'ButtonSouth', source: 'gamepad' }],
            });
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('confirm')).toBe(true);
            expect(manager.isActionDown('confirm')).toBe(true);
        });

        test('重复注册同名 action 抛出明确错误', () => {
            const { manager } = createManager(false);
            manager.registerAction({
                name: 'jump',
                bindings: [{ code: 'Space' }],
            });

            expect(() =>
                manager.registerAction({
                    name: 'jump',
                    bindings: [{ code: 'KeyW' }],
                }),
            ).toThrow('[InputManager] action 已存在: jump');
        });

        test('action 绑定为空时拒绝注册', () => {
            const { manager } = createManager(false);

            expect(() =>
                manager.registerAction({
                    name: 'jump',
                    bindings: [],
                }),
            ).toThrow('[InputManager] action 绑定不能为空: jump');
        });
    });

    describe('axis 状态', () => {
        test('axis 支持正反向输入合成并钳制到 [-1, 1]', () => {
            const { manager } = createManager(false);
            manager.registerAxis({
                name: 'moveX',
                bindings: [
                    { code: 'KeyA', source: 'keyboard', scale: -1 },
                    { code: 'KeyD', source: 'keyboard', scale: 1 },
                    { code: 'StickX', source: 'gamepad', scale: 0.8 },
                ],
            });

            manager.submitSnapshot({
                activeInputs: [
                    { code: 'KeyD', source: 'keyboard' },
                    { code: 'StickX', source: 'gamepad' },
                ],
            });
            manager.onUpdate(0.016);
            expect(manager.getAxis('moveX')).toBe(1);

            manager.submitSnapshot({
                activeInputs: [
                    { code: 'KeyA', source: 'keyboard' },
                    { code: 'KeyD', source: 'keyboard' },
                ],
            });
            manager.onUpdate(0.016);
            expect(manager.getAxis('moveX')).toBe(0);
        });

        test('禁用输入源后忽略该 source 的 action 和 axis 输入', () => {
            const { manager } = createManager(false);
            manager.registerAction({
                name: 'fire',
                bindings: [{ code: 'ButtonSouth', source: 'gamepad' }],
            });
            manager.registerAxis({
                name: 'moveX',
                bindings: [{ code: 'StickX', source: 'gamepad', scale: 1 }],
            });

            manager.submitSnapshot({
                activeInputs: [{ code: 'ButtonSouth', source: 'gamepad' }],
                disabledSources: ['gamepad'],
            });
            manager.onUpdate(0.016);

            expect(manager.isActionDown('fire')).toBe(false);
            expect(manager.getAxis('moveX')).toBe(0);
        });
    });

    describe('事件广播', () => {
        test('只在 action pressed/released 和 axis 变化时广播事件', () => {
            const { manager, eventManager } = createManager();
            const pressedListener = jest.fn();
            const releasedListener = jest.fn();
            const axisListener = jest.fn();
            eventManager?.on(InputEvents.ActionPressed, pressedListener);
            eventManager?.on(InputEvents.ActionReleased, releasedListener);
            eventManager?.on(InputEvents.AxisChanged, axisListener);
            manager.registerAction({
                name: 'jump',
                bindings: [{ code: 'Space', source: 'keyboard' }],
            });
            manager.registerAxis({
                name: 'moveX',
                bindings: [{ code: 'KeyD', source: 'keyboard', scale: 1 }],
            });

            manager.submitSnapshot({
                activeInputs: [
                    { code: 'Space', source: 'keyboard' },
                    { code: 'KeyD', source: 'keyboard' },
                ],
            });
            manager.onUpdate(0.016);
            manager.onUpdate(0.016);

            expect(pressedListener).toHaveBeenCalledTimes(1);
            expect(pressedListener).toHaveBeenCalledWith({
                action: 'jump',
                activeBindings: [{ code: 'Space', source: 'keyboard' }],
            });
            expect(axisListener).toHaveBeenCalledTimes(1);
            expect(axisListener).toHaveBeenCalledWith({
                axis: 'moveX',
                previousValue: 0,
                currentValue: 1,
            });

            manager.submitSnapshot({ activeInputs: [] });
            manager.onUpdate(0.016);
            manager.onUpdate(0.016);

            expect(releasedListener).toHaveBeenCalledTimes(1);
            expect(releasedListener).toHaveBeenCalledWith({
                action: 'jump',
                activeBindings: [],
            });
            expect(axisListener).toHaveBeenCalledTimes(2);
        });
    });

    describe('输入源和生命周期', () => {
        test('onUpdate 可从注入的输入源读取最新 snapshot', () => {
            const { manager } = createManager(false);
            const source = new SnapshotSource();
            manager.registerAction({
                name: 'pause',
                bindings: [{ code: 'Escape', source: 'keyboard' }],
            });
            manager.setInputSource(source);

            source.snapshot = {
                activeInputs: [{ code: 'Escape', source: 'keyboard' }],
            };
            manager.onUpdate(0.016);

            expect(manager.isActionPressed('pause')).toBe(true);
            expect(manager.isActionDown('pause')).toBe(true);
        });

        test('onShutdown 清空绑定、状态和输入源引用', () => {
            const { manager } = createManager(false);
            const source = new SnapshotSource();
            manager.registerAction({
                name: 'pause',
                bindings: [{ code: 'Escape', source: 'keyboard' }],
            });
            manager.setInputSource(source);
            source.snapshot = {
                activeInputs: [{ code: 'Escape', source: 'keyboard' }],
            };
            manager.onUpdate(0.016);

            manager.onShutdown();
            source.snapshot = {
                activeInputs: [{ code: 'Escape', source: 'keyboard' }],
            };
            manager.onUpdate(0.016);

            expect(manager.isActionDown('pause')).toBe(false);
            expect(manager.isActionPressed('pause')).toBe(false);
        });
    });
});
