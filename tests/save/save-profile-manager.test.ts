import { DataNode, DataRecord, IDataStorage } from '@framework/data/DataDefs';
import { EventManager } from '@framework/event/EventManager';
import { IDataManager } from '@framework/interfaces/IDataManager';
import { SaveProfileManager } from '@framework/save/SaveProfileManager';
import {
    ISaveProfileStorage,
    SaveProfileEvents,
    SaveProfileId,
    SaveProfileMetadata,
    SaveProfileSnapshot,
} from '@framework/save/SaveProfileDefs';

jest.mock('@framework/debug/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    },
}));

class FakeDataManager implements IDataManager {
    public snapshot: DataRecord = {};
    public imported: DataRecord | null = null;

    public setEventManager(_eventManager: EventManager | null): void {
        /* fake */
    }

    public setStorage(_storage: IDataStorage | null): void {
        /* fake */
    }

    public setValue<T extends DataNode>(_path: string, _value: T): void {
        /* fake */
    }

    public getValue<T extends DataNode>(_path: string, defaultValue?: T): T | undefined {
        return defaultValue;
    }

    public hasValue(_path: string): boolean {
        return false;
    }

    public removeValue(_path: string): boolean {
        return false;
    }

    public clear(): void {
        this.snapshot = {};
    }

    public exportSnapshot(): DataRecord {
        return this.snapshot;
    }

    public importSnapshot(snapshot: DataRecord): void {
        this.imported = snapshot;
        this.snapshot = snapshot;
    }

    public async save(_key?: string): Promise<void> {
        /* fake */
    }

    public async load(_key?: string): Promise<boolean> {
        return false;
    }

    public async remove(_key?: string): Promise<void> {
        /* fake */
    }

    public isDirty(): boolean {
        return false;
    }

    public markSaved(): void {
        /* fake */
    }
}

class MemoryProfileStorage implements ISaveProfileStorage {
    public readonly profiles = new Map<SaveProfileId, SaveProfileSnapshot>();
    public saveError: Error | null = null;
    public loadError: Error | null = null;
    public deleteError: Error | null = null;
    public listError: Error | null = null;
    public releaseSave: (() => void) | null = null;

    public async listProfiles(): Promise<readonly SaveProfileMetadata[]> {
        if (this.listError) {
            throw this.listError;
        }
        return Array.from(this.profiles.values()).map((profile) => profile.metadata);
    }

    public async loadProfile(id: SaveProfileId): Promise<SaveProfileSnapshot | null> {
        if (this.loadError) {
            throw this.loadError;
        }
        return this.profiles.get(id) ?? null;
    }

    public async saveProfile(snapshot: SaveProfileSnapshot): Promise<void> {
        if (this.saveError) {
            throw this.saveError;
        }
        if (this.releaseSave) {
            await new Promise<void>((resolve) => {
                this.releaseSave = resolve;
            });
        }
        this.profiles.set(snapshot.id, snapshot);
    }

    public async deleteProfile(id: SaveProfileId): Promise<void> {
        if (this.deleteError) {
            throw this.deleteError;
        }
        this.profiles.delete(id);
    }
}

function createManager(): {
    manager: SaveProfileManager;
    dataManager: FakeDataManager;
    storage: MemoryProfileStorage;
    eventManager: EventManager;
} {
    const eventManager = new EventManager();
    eventManager.onInit();

    const dataManager = new FakeDataManager();
    const storage = new MemoryProfileStorage();
    const manager = new SaveProfileManager();
    manager.setEventManager(eventManager);
    manager.setDataManager(dataManager);
    manager.setStorage(storage);
    manager.onInit();

    return { manager, dataManager, storage, eventManager };
}

describe('SaveProfileManager', () => {
    describe('基础信息', () => {
        test('moduleName 和 priority 符合上层逻辑模块约定', () => {
            const { manager } = createManager();

            expect(manager.moduleName).toBe('SaveProfileManager');
            expect(manager.priority).toBe(320);
            expect(manager.getActiveProfileId()).toBeNull();
        });
    });

    describe('存档槽位流程', () => {
        test('createProfile 保存当前 DataManager 快照并设置 active profile', async () => {
            const { manager, dataManager, storage, eventManager } = createManager();
            const createdListener = jest.fn();
            const activeListener = jest.fn();
            dataManager.snapshot = { player: { gold: 100 } };
            eventManager.on(SaveProfileEvents.Created, createdListener);
            eventManager.on(SaveProfileEvents.ActiveChanged, activeListener);

            const metadata = await manager.createProfile('slot1', { displayName: '第一槽位' });

            expect(metadata).toMatchObject({
                id: 'slot1',
                displayName: '第一槽位',
            });
            expect(storage.profiles.get('slot1')).toMatchObject({
                id: 'slot1',
                data: { player: { gold: 100 } },
            });
            expect(manager.getActiveProfileId()).toBe('slot1');
            expect(createdListener).toHaveBeenCalledWith({ id: 'slot1', metadata });
            expect(activeListener).toHaveBeenCalledWith({
                previousId: null,
                currentId: 'slot1',
            });
        });

        test('saveProfile 不传 id 时保存当前 active profile 并更新元数据', async () => {
            const { manager, dataManager, storage, eventManager } = createManager();
            const savedListener = jest.fn();
            await manager.createProfile('slot1', { displayName: '旧名称' });
            eventManager.on(SaveProfileEvents.Saved, savedListener);
            dataManager.snapshot = { player: { gold: 300 } };

            const saved = await manager.saveProfile();

            expect(saved.displayName).toBe('旧名称');
            expect(storage.profiles.get('slot1')?.data).toEqual({ player: { gold: 300 } });
            expect(storage.profiles.get('slot1')?.metadata.updatedAt).toBe(saved.updatedAt);
            expect(savedListener).toHaveBeenCalledWith({ id: 'slot1', metadata: saved });
        });

        test('loadProfile 导入快照、切换 active profile 并广播事件', async () => {
            const { manager, dataManager, eventManager } = createManager();
            const loadedListener = jest.fn();
            const activeListener = jest.fn();
            await manager.createProfile('slot1', { displayName: '第一槽位' });
            await manager.createProfile('slot2', { displayName: '第二槽位' });
            dataManager.snapshot = { player: { gold: 888 } };
            await manager.saveProfile('slot2');
            eventManager.on(SaveProfileEvents.Loaded, loadedListener);
            eventManager.on(SaveProfileEvents.ActiveChanged, activeListener);

            const loaded = await manager.loadProfile('slot2');

            expect(loaded.id).toBe('slot2');
            expect(dataManager.imported).toEqual({ player: { gold: 888 } });
            expect(manager.getActiveProfileId()).toBe('slot2');
            expect(loadedListener).toHaveBeenCalledWith({ id: 'slot2', metadata: loaded });
            expect(activeListener).not.toHaveBeenCalled();
        });

        test('deleteProfile 删除当前 active profile 后置空 active 并广播事件', async () => {
            const { manager, eventManager } = createManager();
            const deletedListener = jest.fn();
            const activeListener = jest.fn();
            const metadata = await manager.createProfile('slot1', { displayName: '第一槽位' });
            eventManager.on(SaveProfileEvents.Deleted, deletedListener);
            eventManager.on(SaveProfileEvents.ActiveChanged, activeListener);

            await manager.deleteProfile('slot1');

            expect(await manager.hasProfile('slot1')).toBe(false);
            expect(manager.getActiveProfileId()).toBeNull();
            expect(deletedListener).toHaveBeenCalledWith({ id: 'slot1', metadata });
            expect(activeListener).toHaveBeenCalledWith({
                previousId: 'slot1',
                currentId: null,
            });
        });

        test('listProfiles 返回拷贝，调用方不能污染内部存储', async () => {
            const { manager } = createManager();
            await manager.createProfile('slot1', { displayName: '第一槽位' });

            const profiles = await manager.listProfiles();
            const profile = profiles[0] as SaveProfileMetadata;
            profile.displayName = '外部修改';

            await expect(manager.listProfiles()).resolves.toMatchObject([
                { id: 'slot1', displayName: '第一槽位' },
            ]);
        });
    });

    describe('错误与边界', () => {
        test('缺少 DataManager 或 Storage 时抛出明确错误', async () => {
            const manager = new SaveProfileManager();

            await expect(manager.createProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 未设置 DataManager',
            );

            manager.setDataManager(new FakeDataManager());
            await expect(manager.createProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 未设置存档槽位存储策略',
            );
        });

        test('重复创建、保存不存在槽位、读取不存在槽位均抛出明确错误', async () => {
            const { manager } = createManager();
            await manager.createProfile('slot1');

            await expect(manager.createProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 存档槽位已存在: slot1',
            );
            await expect(manager.saveProfile('missing')).rejects.toThrow(
                '[SaveProfileManager] 存档槽位不存在: missing',
            );
            await expect(manager.loadProfile('missing')).rejects.toThrow(
                '[SaveProfileManager] 存档槽位不存在: missing',
            );
        });

        test('saveProfile 不传 id 且没有 active profile 时抛出明确错误', async () => {
            const { manager } = createManager();

            await expect(manager.saveProfile()).rejects.toThrow(
                '[SaveProfileManager] 当前没有激活的存档槽位',
            );
        });

        test('存储失败会包装为 SaveProfileManager 错误且不切换 active profile', async () => {
            const { manager, storage } = createManager();
            storage.saveError = new Error('disk full');

            await expect(manager.createProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 创建存档失败: disk full',
            );
            expect(manager.getActiveProfileId()).toBeNull();
        });

        test('读取存储失败会包装为 SaveProfileManager 错误', async () => {
            const { manager, storage } = createManager();
            storage.loadError = new Error('network down');

            await expect(manager.loadProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 读取存档失败: network down',
            );
        });

        test('读取损坏快照时拒绝导入 DataManager', async () => {
            const { manager, dataManager, storage } = createManager();
            storage.profiles.set('broken', {
                id: 'broken',
                metadata: { id: 'other', createdAt: 1, updatedAt: 1 },
                data: { player: { gold: 1 } },
            });

            await expect(manager.loadProfile('broken')).rejects.toThrow(
                '[SaveProfileManager] 存档快照不一致: broken',
            );
            expect(dataManager.imported).toBeNull();
        });

        test('并发操作会被拒绝，避免保存和加载静默竞态', async () => {
            const { manager, storage } = createManager();
            storage.releaseSave = () => undefined;
            const creating = manager.createProfile('slot1');

            await expect(manager.saveProfile('slot1')).rejects.toThrow(
                '[SaveProfileManager] 已有存档操作正在执行',
            );

            storage.releaseSave?.();
            await creating;
        });
    });
});
