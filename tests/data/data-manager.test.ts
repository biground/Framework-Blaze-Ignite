import { DataManager } from '@framework/data/DataManager';
import { DataEvents, DataRecord, IDataStorage } from '@framework/data/DataDefs';
import { EventManager } from '@framework/event/EventManager';

jest.mock('@framework/debug/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    },
}));

class MemoryStorage implements IDataStorage {
    public readonly saved = new Map<string, DataRecord>();
    public loadError: Error | null = null;
    public saveError: Error | null = null;
    public removeError: Error | null = null;

    public async load(key: string): Promise<DataRecord | null> {
        if (this.loadError) {
            throw this.loadError;
        }
        return this.saved.get(key) ?? null;
    }

    public async save(key: string, snapshot: DataRecord): Promise<void> {
        if (this.saveError) {
            throw this.saveError;
        }
        this.saved.set(key, snapshot);
    }

    public async remove(key: string): Promise<void> {
        if (this.removeError) {
            throw this.removeError;
        }
        this.saved.delete(key);
    }
}

function createManager(): { manager: DataManager; eventManager: EventManager } {
    const eventManager = new EventManager();
    eventManager.onInit();

    const manager = new DataManager(eventManager);
    manager.onInit();
    return { manager, eventManager };
}

describe('DataManager', () => {
    describe('基础信息', () => {
        test('moduleName 和 priority 符合模块注册约定', () => {
            const { manager } = createManager();

            expect(manager.moduleName).toBe('DataManager');
            expect(manager.priority).toBe(300);
            expect(manager.isDirty()).toBe(false);
        });
    });

    describe('内存数据读写', () => {
        test('setValue 支持点分 path 写入并标记 dirty', () => {
            const { manager } = createManager();

            manager.setValue('player.gold', 100);
            manager.setValue('player.name', 'Alice');

            expect(manager.getValue<number>('player.gold')).toBe(100);
            expect(manager.getValue<string>('player.name')).toBe('Alice');
            expect(manager.isDirty()).toBe(true);
        });

        test('读取不存在的 path 返回默认值且不隐式创建数据', () => {
            const { manager } = createManager();

            expect(manager.getValue<number>('player.gold', 0)).toBe(0);
            expect(manager.hasValue('player')).toBe(false);
            expect(manager.isDirty()).toBe(false);
        });

        test('重复写入相同值不触发事件也不重新标记 dirty', () => {
            const { manager, eventManager } = createManager();
            const listener = jest.fn();
            eventManager.on(DataEvents.Changed, listener);

            manager.setValue('player.gold', 100);
            manager.markSaved();
            listener.mockClear();

            manager.setValue('player.gold', 100);

            expect(listener).not.toHaveBeenCalled();
            expect(manager.isDirty()).toBe(false);
        });

        test('setValue 通过 EventManager 广播变更事件', () => {
            const { manager, eventManager } = createManager();
            const listener = jest.fn();
            eventManager.on(DataEvents.Changed, listener);

            manager.setValue('player.gold', 100);
            manager.setValue('player.gold', 150);

            expect(listener).toHaveBeenCalledTimes(2);
            expect(listener).toHaveBeenLastCalledWith({
                path: 'player.gold',
                previousValue: 100,
                currentValue: 150,
                reason: 'set',
            });
        });

        test('非法 path 抛错且不污染当前数据', () => {
            const { manager } = createManager();
            manager.setValue('player.gold', 100);
            manager.markSaved();

            expect(() => manager.setValue('player..gold', 200)).toThrow(
                '[DataManager] 非法数据路径: player..gold',
            );
            expect(manager.getValue<number>('player.gold')).toBe(100);
            expect(manager.isDirty()).toBe(false);
        });

        test('中间节点不是对象时写入子 path 抛错且保留原值', () => {
            const { manager } = createManager();
            manager.setValue('player', 1);
            manager.markSaved();

            expect(() => manager.setValue('player.gold', 100)).toThrow(
                '[DataManager] 路径中间节点不是对象: player',
            );
            expect(manager.getValue<number>('player')).toBe(1);
            expect(manager.isDirty()).toBe(false);
        });
    });

    describe('快照与清理', () => {
        test('exportSnapshot 返回深拷贝，调用方修改不会绕过 DataManager', () => {
            const { manager } = createManager();
            manager.setValue('player.gold', 100);

            const snapshot = manager.exportSnapshot();
            const player = snapshot.player as DataRecord;
            player.gold = 999;

            expect(manager.getValue<number>('player.gold')).toBe(100);
        });

        test('importSnapshot 替换内存数据并触发 load 事件', () => {
            const { manager, eventManager } = createManager();
            const listener = jest.fn();
            eventManager.on(DataEvents.Changed, listener);

            manager.importSnapshot({ player: { gold: 200 } });

            expect(manager.getValue<number>('player.gold')).toBe(200);
            expect(manager.isDirty()).toBe(true);
            expect(listener).toHaveBeenCalledWith({
                path: '',
                previousValue: undefined,
                currentValue: { player: { gold: 200 } },
                reason: 'load',
            });
        });

        test('removeValue 删除存在的 path 并广播 remove 事件', () => {
            const { manager, eventManager } = createManager();
            const listener = jest.fn();
            manager.setValue('player.gold', 100);
            manager.markSaved();
            eventManager.on(DataEvents.Changed, listener);

            expect(manager.removeValue('player.gold')).toBe(true);

            expect(manager.hasValue('player.gold')).toBe(false);
            expect(manager.isDirty()).toBe(true);
            expect(listener).toHaveBeenCalledWith({
                path: 'player.gold',
                previousValue: 100,
                currentValue: undefined,
                reason: 'remove',
            });
        });

        test('clear 仅在存在数据时清空并广播 clear 事件', () => {
            const { manager, eventManager } = createManager();
            const listener = jest.fn();
            eventManager.on(DataEvents.Changed, listener);

            manager.clear();
            expect(listener).not.toHaveBeenCalled();

            manager.setValue('player.gold', 100);
            listener.mockClear();
            manager.clear();

            expect(manager.exportSnapshot()).toEqual({});
            expect(manager.isDirty()).toBe(true);
            expect(listener).toHaveBeenCalledWith({
                path: '',
                previousValue: { player: { gold: 100 } },
                currentValue: undefined,
                reason: 'clear',
            });
        });
    });

    describe('存储策略', () => {
        test('未设置存储策略时 save/load/remove 抛出明确错误', async () => {
            const { manager } = createManager();

            await expect(manager.save('slot1')).rejects.toThrow('[DataManager] 未设置存储策略');
            await expect(manager.load('slot1')).rejects.toThrow('[DataManager] 未设置存储策略');
            await expect(manager.remove('slot1')).rejects.toThrow('[DataManager] 未设置存储策略');
        });

        test('save 通过存储策略保存快照并清除 dirty', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);

            await manager.save('slot1');

            expect(storage.saved.get('slot1')).toEqual({ player: { gold: 100 } });
            expect(manager.isDirty()).toBe(false);
        });

        test('save 失败时保留 dirty 并抛出 DataManager 错误', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            storage.saveError = new Error('disk full');
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);

            await expect(manager.save('slot1')).rejects.toThrow(
                '[DataManager] 保存失败: disk full',
            );
            expect(manager.isDirty()).toBe(true);
        });

        test('load 成功时替换内存数据并清除 dirty', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            storage.saved.set('slot1', { player: { gold: 300 } });
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);

            await expect(manager.load('slot1')).resolves.toBe(true);

            expect(manager.getValue<number>('player.gold')).toBe(300);
            expect(manager.isDirty()).toBe(false);
        });

        test('load 返回空存档时不污染当前内存数据', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);

            await expect(manager.load('missing')).resolves.toBe(false);

            expect(manager.getValue<number>('player.gold')).toBe(100);
            expect(manager.isDirty()).toBe(true);
        });

        test('load 失败或返回非法快照时不破坏当前内存数据', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);
            manager.markSaved();

            storage.loadError = new Error('network down');
            await expect(manager.load('slot1')).rejects.toThrow(
                '[DataManager] 读取失败: network down',
            );
            expect(manager.getValue<number>('player.gold')).toBe(100);
            expect(manager.isDirty()).toBe(false);

            storage.loadError = null;
            storage.saved.set('slot1', 1 as unknown as DataRecord);
            await expect(manager.load('slot1')).rejects.toThrow('[DataManager] 读取失败:');
            expect(manager.getValue<number>('player.gold')).toBe(100);
            expect(manager.isDirty()).toBe(false);
        });

        test('remove 通过存储策略删除存档并清空当前内存状态', async () => {
            const { manager } = createManager();
            const storage = new MemoryStorage();
            storage.saved.set('slot1', { player: { gold: 300 } });
            manager.setStorage(storage);
            manager.setValue('player.gold', 100);

            await manager.remove('slot1');

            expect(storage.saved.has('slot1')).toBe(false);
            expect(manager.exportSnapshot()).toEqual({});
            expect(manager.isDirty()).toBe(false);
        });
    });
});
