import { ModuleBase } from '../core/ModuleBase';
import { DataNode, DataRecord } from '../data/DataDefs';
import { Logger } from '../debug/Logger';
import { IEventManager } from '../interfaces/IEventManager';
import { IDataManager } from '../interfaces/IDataManager';
import { ISaveProfileManager } from '../interfaces/ISaveProfileManager';
import {
    ISaveProfileStorage,
    SaveProfileEvents,
    SaveProfileId,
    SaveProfileMetadata,
    SaveProfileMetadataInput,
    SaveProfileSnapshot,
    isSaveProfileDataNode,
} from './SaveProfileDefs';

/**
 * 存档槽位管理器
 *
 * 在 DataManager 的快照能力之上提供多槽位、元数据、当前激活槽位和事件通知。
 * SaveProfileManager 不实现真实平台存储，Runtime 或 Game 层需要注入 ISaveProfileStorage。
 */
export class SaveProfileManager extends ModuleBase implements ISaveProfileManager {
    private static readonly TAG = 'SaveProfileManager';

    private _dataManager: IDataManager | null = null;
    private _storage: ISaveProfileStorage | null = null;
    private _eventManager: IEventManager | null = null;
    private _activeProfileId: SaveProfileId | null = null;
    private _operationRunning: boolean = false;

    /** 模块名称 */
    public get moduleName(): string {
        return 'SaveProfileManager';
    }

    /** 模块优先级（上层逻辑层，位于 DataManager 之后） */
    public get priority(): number {
        return 320;
    }

    /** 模块初始化 */
    public onInit(): void {
        Logger.info(SaveProfileManager.TAG, '存档槽位管理器初始化');
    }

    /** 模块销毁 */
    public onShutdown(): void {
        this._dataManager = null;
        this._storage = null;
        this._eventManager = null;
        this._activeProfileId = null;
        this._operationRunning = false;
        Logger.info(SaveProfileManager.TAG, '存档槽位管理器关闭');
    }

    /**
     * 注入运行时数据管理器
     * @param dataManager 运行时数据管理器
     */
    public setDataManager(dataManager: IDataManager | null): void {
        this._dataManager = dataManager;
    }

    /**
     * 注入存档槽位存储策略
     * @param storage 存储策略
     */
    public setStorage(storage: ISaveProfileStorage | null): void {
        this._storage = storage;
    }

    /**
     * 注入事件管理器
     * @param eventManager 事件管理器接口
     */
    public setEventManager(eventManager: IEventManager | null): void {
        this._eventManager = eventManager;
    }

    /**
     * 创建存档槽位并保存当前 DataManager 快照
     * @param id 存档槽位 ID
     * @param metadata 存档槽位元数据覆盖项
     * @returns 创建后的元数据拷贝
     */
    public async createProfile(id: SaveProfileId, metadata?: SaveProfileMetadataInput): Promise<SaveProfileMetadata> {
        return this._runExclusive(async () => {
            const dataManager = this._requireDataManager();
            const storage = this._requireStorage();
            const profileId = this._normalizeProfileId(id);

            if (await this._loadProfileSnapshot(storage, profileId)) {
                throw new Error(`[SaveProfileManager] 存档槽位已存在: ${profileId}`);
            }

            const now = Date.now();
            const nextMetadata = this._cloneMetadata({
                id: profileId,
                displayName: metadata?.displayName,
                createdAt: metadata?.createdAt ?? now,
                updatedAt: metadata?.updatedAt ?? now,
            });
            const snapshot = this._createSnapshot(profileId, nextMetadata, dataManager.exportSnapshot());

            try {
                await storage.saveProfile(snapshot);
            } catch (error) {
                this._logStorageError('创建存档失败', error);
                throw new Error(`[SaveProfileManager] 创建存档失败: ${this._getErrorMessage(error)}`);
            }

            const previousId = this._activeProfileId;
            this._activeProfileId = profileId;
            this._emitProfileEvent(SaveProfileEvents.Created, profileId, nextMetadata);
            this._emitActiveChanged(previousId, profileId);
            return this._cloneMetadata(nextMetadata);
        });
    }

    /**
     * 保存当前 DataManager 快照到指定或当前激活槽位
     * @param id 存档槽位 ID，未传入时使用当前激活槽位
     * @returns 保存后的元数据拷贝
     */
    public async saveProfile(id?: SaveProfileId): Promise<SaveProfileMetadata> {
        return this._runExclusive(async () => {
            const dataManager = this._requireDataManager();
            const storage = this._requireStorage();
            const profileId = this._resolveProfileId(id);
            const currentSnapshot = await this._requireProfileSnapshot(storage, profileId);
            const metadata = this._cloneMetadata({
                ...currentSnapshot.metadata,
                id: profileId,
                updatedAt: Date.now(),
            });
            const snapshot = this._createSnapshot(profileId, metadata, dataManager.exportSnapshot());

            try {
                await storage.saveProfile(snapshot);
            } catch (error) {
                this._logStorageError('保存存档失败', error);
                throw new Error(`[SaveProfileManager] 保存存档失败: ${this._getErrorMessage(error)}`);
            }

            this._emitProfileEvent(SaveProfileEvents.Saved, profileId, metadata);
            return this._cloneMetadata(metadata);
        });
    }

    /**
     * 读取指定存档槽位并导入 DataManager
     * @param id 存档槽位 ID
     * @returns 读取后的元数据拷贝
     */
    public async loadProfile(id: SaveProfileId): Promise<SaveProfileMetadata> {
        return this._runExclusive(async () => {
            const dataManager = this._requireDataManager();
            const storage = this._requireStorage();
            const profileId = this._normalizeProfileId(id);
            const snapshot = await this._requireProfileSnapshot(storage, profileId);

            dataManager.importSnapshot(this._cloneDataRecord(snapshot.data));

            const previousId = this._activeProfileId;
            this._activeProfileId = profileId;
            this._emitProfileEvent(SaveProfileEvents.Loaded, profileId, snapshot.metadata);
            this._emitActiveChanged(previousId, profileId);
            return this._cloneMetadata(snapshot.metadata);
        });
    }

    /**
     * 删除指定存档槽位
     * @param id 存档槽位 ID
     * @returns 被删除的元数据拷贝
     */
    public async deleteProfile(id: SaveProfileId): Promise<SaveProfileMetadata> {
        return this._runExclusive(async () => {
            const storage = this._requireStorage();
            const profileId = this._normalizeProfileId(id);
            const snapshot = await this._requireProfileSnapshot(storage, profileId);

            try {
                await storage.deleteProfile(profileId);
            } catch (error) {
                this._logStorageError('删除存档失败', error);
                throw new Error(`[SaveProfileManager] 删除存档失败: ${this._getErrorMessage(error)}`);
            }

            const previousId = this._activeProfileId;
            if (this._activeProfileId === profileId) {
                this._activeProfileId = null;
            }

            this._emitProfileEvent(SaveProfileEvents.Deleted, profileId, snapshot.metadata);
            this._emitActiveChanged(previousId, this._activeProfileId);
            return this._cloneMetadata(snapshot.metadata);
        });
    }

    /**
     * 列出所有存档槽位元数据
     * @returns 元数据拷贝列表
     */
    public async listProfiles(): Promise<SaveProfileMetadata[]> {
        const storage = this._requireStorage();

        try {
            const profiles = await storage.listProfiles();
            return profiles.map((profile) => this._cloneMetadata(this._validateMetadata(profile, profile.id)));
        } catch (error) {
            this._logStorageError('列出存档失败', error);
            throw new Error(`[SaveProfileManager] 列出存档失败: ${this._getErrorMessage(error)}`);
        }
    }

    /**
     * 获取当前激活的存档槽位 ID
     * @returns 当前激活槽位，不存在时返回 null
     */
    public getActiveProfileId(): SaveProfileId | null {
        return this._activeProfileId;
    }

    /**
     * 判断指定存档槽位是否存在
     * @param id 存档槽位 ID
     * @returns 是否存在
     */
    public async hasProfile(id: SaveProfileId): Promise<boolean> {
        const storage = this._requireStorage();
        const profileId = this._normalizeProfileId(id);
        return (await this._loadProfileSnapshot(storage, profileId)) !== null;
    }

    /**
     * 以互斥方式执行存档操作
     */
    private async _runExclusive<T>(operation: () => Promise<T>): Promise<T> {
        if (this._operationRunning) {
            throw new Error('[SaveProfileManager] 已有存档操作正在执行');
        }

        this._operationRunning = true;
        try {
            return await operation();
        } finally {
            this._operationRunning = false;
        }
    }

    /**
     * 解析目标存档槽位 ID
     */
    private _resolveProfileId(id: SaveProfileId | undefined): SaveProfileId {
        if (id !== undefined) {
            return this._normalizeProfileId(id);
        }

        if (!this._activeProfileId) {
            throw new Error('[SaveProfileManager] 当前没有激活的存档槽位');
        }

        return this._activeProfileId;
    }

    /**
     * 校验并归一化存档槽位 ID
     */
    private _normalizeProfileId(id: SaveProfileId): SaveProfileId {
        if (id.length === 0 || id.trim() !== id) {
            throw new Error(`[SaveProfileManager] 非法存档槽位 ID: ${id}`);
        }
        return id;
    }

    /**
     * 要求 DataManager 存在
     */
    private _requireDataManager(): IDataManager {
        if (!this._dataManager) {
            throw new Error('[SaveProfileManager] 未设置 DataManager');
        }
        return this._dataManager;
    }

    /**
     * 要求存储策略存在
     */
    private _requireStorage(): ISaveProfileStorage {
        if (!this._storage) {
            throw new Error('[SaveProfileManager] 未设置存档槽位存储策略');
        }
        return this._storage;
    }

    /**
     * 读取并校验指定存档槽位
     */
    private async _loadProfileSnapshot(storage: ISaveProfileStorage, id: SaveProfileId): Promise<SaveProfileSnapshot | null> {
        let snapshot: SaveProfileSnapshot | null;
        try {
            snapshot = await storage.loadProfile(id);
        } catch (error) {
            this._logStorageError('读取存档失败', error);
            throw new Error(`[SaveProfileManager] 读取存档失败: ${this._getErrorMessage(error)}`);
        }

        if (snapshot === null) {
            return null;
        }
        return this._validateSnapshot(snapshot, id);
    }

    /**
     * 要求存档槽位存在
     */
    private async _requireProfileSnapshot(storage: ISaveProfileStorage, id: SaveProfileId): Promise<SaveProfileSnapshot> {
        const snapshot = await this._loadProfileSnapshot(storage, id);
        if (!snapshot) {
            throw new Error(`[SaveProfileManager] 存档槽位不存在: ${id}`);
        }
        return snapshot;
    }

    /**
     * 创建并拷贝存档快照
     */
    private _createSnapshot(id: SaveProfileId, metadata: SaveProfileMetadata, data: DataRecord): SaveProfileSnapshot {
        return {
            id,
            metadata: this._cloneMetadata(metadata),
            data: this._cloneDataRecord(data),
        };
    }

    /**
     * 校验存档快照结构
     */
    private _validateSnapshot(snapshot: SaveProfileSnapshot, expectedId: SaveProfileId): SaveProfileSnapshot {
        if (snapshot.id !== expectedId || snapshot.metadata.id !== expectedId) {
            throw new Error(`[SaveProfileManager] 存档快照不一致: ${expectedId}`);
        }

        return {
            id: expectedId,
            metadata: this._cloneMetadata(this._validateMetadata(snapshot.metadata, expectedId)),
            data: this._cloneDataRecord(snapshot.data),
        };
    }

    /**
     * 校验元数据
     */
    private _validateMetadata(metadata: SaveProfileMetadata, expectedId: SaveProfileId): SaveProfileMetadata {
        if (metadata.id !== expectedId || !Number.isFinite(metadata.createdAt) || !Number.isFinite(metadata.updatedAt)) {
            throw new Error(`[SaveProfileManager] 存档元数据不合法: ${expectedId}`);
        }
        return metadata;
    }

    /**
     * 拷贝元数据
     */
    private _cloneMetadata(metadata: SaveProfileMetadata): SaveProfileMetadata {
        this._validateMetadata(metadata, metadata.id);
        return {
            id: metadata.id,
            displayName: metadata.displayName,
            createdAt: metadata.createdAt,
            updatedAt: metadata.updatedAt,
        };
    }

    /**
     * 校验并深拷贝数据快照
     */
    private _cloneDataRecord(value: DataRecord): DataRecord {
        if (!this._isPlainRecord(value)) {
            throw new Error('[SaveProfileManager] 存档数据根节点必须是对象');
        }

        const cloned: DataRecord = {};
        for (const [key, child] of Object.entries(value)) {
            cloned[key] = this._cloneDataNode(child);
        }
        return cloned;
    }

    /**
     * 深拷贝数据节点
     */
    private _cloneDataNode(value: DataNode): DataNode {
        if (!isSaveProfileDataNode(value)) {
            throw new Error(`[SaveProfileManager] 不支持的存档数据类型: ${typeof value}`);
        }

        if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            return value;
        }

        if (Array.isArray(value)) {
            return value.map((item) => this._cloneDataNode(item));
        }

        const cloned: DataRecord = {};
        for (const [key, child] of Object.entries(value)) {
            cloned[key] = this._cloneDataNode(child);
        }
        return cloned;
    }

    /**
     * 判断是否为普通对象
     */
    private _isPlainRecord(value: unknown): value is Record<string, DataNode> {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            return false;
        }

        const prototype: unknown = Object.getPrototypeOf(value);
        return prototype === Object.prototype || prototype === null;
    }

    /**
     * 广播存档槽位事件
     */
    private _emitProfileEvent(
        key: typeof SaveProfileEvents.Created,
        id: SaveProfileId,
        metadata: SaveProfileMetadata,
    ): void {
        this._eventManager?.emit(key, {
            id,
            metadata: this._cloneMetadata(metadata),
        });
    }

    /**
     * 广播 active profile 变化
     */
    private _emitActiveChanged(previousId: SaveProfileId | null, currentId: SaveProfileId | null): void {
        if (previousId === currentId) {
            return;
        }

        this._eventManager?.emit(SaveProfileEvents.ActiveChanged, {
            previousId,
            currentId,
        });
    }

    /**
     * 记录存储错误
     */
    private _logStorageError(action: string, error: unknown): void {
        Logger.error(SaveProfileManager.TAG, `${action}: ${this._getErrorMessage(error)}`);
    }

    /**
     * 提取错误消息
     */
    private _getErrorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}
