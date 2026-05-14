import { ModuleBase } from '../core/ModuleBase';
import { Logger } from '../debug/Logger';
import { IEventManager } from '../interfaces/IEventManager';
import { IDataManager } from '../interfaces/IDataManager';
import { DataEvents, DataNode, DataRecord, DataScalar, DataChangedEvent, DataChangeReason, IDataStorage } from './DataDefs';

/**
 * 运行时数据管理器
 *
 * 提供游戏运行期动态数据的集中读写、快照导入导出、dirty 标记和持久化策略接入。
 * DataManager 只负责运行时状态，不负责静态配置表；静态配置请使用 DataTableManager。
 */
export class DataManager extends ModuleBase implements IDataManager {
    private static readonly TAG = 'DataManager';
    private static readonly DEFAULT_STORAGE_KEY = 'default';

    /** 内存数据根节点 */
    private _state: DataRecord = {};
    /** 数据是否存在未保存变更 */
    private _dirty: boolean = false;
    /** 可选事件管理器 */
    private _eventManager: IEventManager | null;
    /** 可选持久化策略 */
    private _storage: IDataStorage | null = null;

    constructor(eventManager?: IEventManager) {
        super();
        this._eventManager = eventManager ?? null;
    }

    /** 模块名称 */
    public get moduleName(): string {
        return 'DataManager';
    }

    /** 模块优先级（上层逻辑层，与 DataTable 同级） */
    public get priority(): number {
        return 300;
    }

    /** 模块初始化 */
    public onInit(): void {
        Logger.info(DataManager.TAG, '运行时数据管理器初始化');
    }

    /** 模块销毁 */
    public onShutdown(): void {
        this._state = {};
        this._dirty = false;
        this._storage = null;
        this._eventManager = null;
        Logger.info(DataManager.TAG, '运行时数据管理器关闭');
    }

    /**
     * 注入事件管理器
     * @param eventManager 事件管理器接口
     */
    public setEventManager(eventManager: IEventManager | null): void {
        this._eventManager = eventManager;
    }

    /**
     * 注入运行时数据存储策略
     * @param storage 存储策略
     */
    public setStorage(storage: IDataStorage | null): void {
        this._storage = storage;
    }

    /**
     * 设置指定 path 的数据
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @param value 数据值
     */
    public setValue<T extends DataNode>(path: string, value: T): void {
        const segments = this._parsePath(path);
        const nextValue = this._cloneDataNode(value);
        const parent = this._ensureParentRecord(segments);
        const key = segments[segments.length - 1];
        const previousValue = parent[key];

        if (this._dataEquals(previousValue, nextValue)) {
            return;
        }

        parent[key] = nextValue;
        this._dirty = true;
        this._emitChanged(path, previousValue, nextValue, 'set');
    }

    /**
     * 读取指定 path 的数据
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @returns 数据值，不存在时返回 undefined
     */
    public getValue<T extends DataNode>(path: string): T | undefined;

    /**
     * 读取指定 path 的数据，不存在时返回默认值
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @param defaultValue 默认值
     * @returns 数据值或默认值
     */
    public getValue<T extends DataNode>(path: string, defaultValue: T): T;

    public getValue<T extends DataNode>(path: string, defaultValue?: T): T | undefined {
        const value = this._getNode(path);
        if (value === undefined) {
            return defaultValue;
        }
        return this._cloneDataNode(value) as T;
    }

    /**
     * 判断指定 path 是否存在
     * @param path 点分隔数据路径
     * @returns 是否存在
     */
    public hasValue(path: string): boolean {
        return this._getNode(path) !== undefined;
    }

    /**
     * 删除指定 path 的数据
     * @param path 点分隔数据路径
     * @returns 是否实际删除
     */
    public removeValue(path: string): boolean {
        const segments = this._parsePath(path);
        const parent = this._getParentRecord(segments);
        if (!parent) {
            return false;
        }

        const key = segments[segments.length - 1];
        if (!Object.prototype.hasOwnProperty.call(parent, key)) {
            return false;
        }

        const previousValue = parent[key];
        delete parent[key];
        this._dirty = true;
        this._emitChanged(path, previousValue, undefined, 'remove');
        return true;
    }

    /**
     * 清空内存数据
     */
    public clear(): void {
        if (Object.keys(this._state).length === 0) {
            return;
        }

        const previousValue = this._cloneDataRecord(this._state);
        this._state = {};
        this._dirty = true;
        this._emitChanged('', previousValue, undefined, 'clear');
    }

    /**
     * 导出内存数据快照
     * @returns 深拷贝后的数据快照
     */
    public exportSnapshot(): DataRecord {
        return this._cloneDataRecord(this._state);
    }

    /**
     * 导入内存数据快照
     * @param snapshot 数据快照
     */
    public importSnapshot(snapshot: DataRecord): void {
        const nextState = this._cloneDataRecord(snapshot);
        if (this._dataEquals(this._state, nextState)) {
            return;
        }

        const previousValue = Object.keys(this._state).length > 0 ? this._cloneDataRecord(this._state) : undefined;
        this._state = nextState;
        this._dirty = true;
        this._emitChanged('', previousValue, this._cloneDataRecord(nextState), 'load');
    }

    /**
     * 保存当前快照
     * @param key 存档键
     */
    public async save(key: string = DataManager.DEFAULT_STORAGE_KEY): Promise<void> {
        const storage = this._requireStorage();

        try {
            await storage.save(key, this.exportSnapshot());
            this.markSaved();
        } catch (error) {
            const message = this._getErrorMessage(error);
            Logger.error(DataManager.TAG, `保存失败: ${message}`);
            throw new Error(`[DataManager] 保存失败: ${message}`);
        }
    }

    /**
     * 读取指定存档
     * @param key 存档键
     * @returns 是否读取到存档
     */
    public async load(key: string = DataManager.DEFAULT_STORAGE_KEY): Promise<boolean> {
        const storage = this._requireStorage();

        try {
            const snapshot = await storage.load(key);
            if (snapshot === null) {
                return false;
            }

            const nextState = this._cloneDataRecord(snapshot);
            const changed = !this._dataEquals(this._state, nextState);
            const previousValue = changed && Object.keys(this._state).length > 0 ? this._cloneDataRecord(this._state) : undefined;

            this._state = nextState;
            this._dirty = false;
            if (changed) {
                this._emitChanged('', previousValue, this._cloneDataRecord(nextState), 'load');
            }
            return true;
        } catch (error) {
            const message = this._getErrorMessage(error);
            Logger.error(DataManager.TAG, `读取失败: ${message}`);
            throw new Error(`[DataManager] 读取失败: ${message}`);
        }
    }

    /**
     * 删除指定存档并清空当前内存状态
     * @param key 存档键
     */
    public async remove(key: string = DataManager.DEFAULT_STORAGE_KEY): Promise<void> {
        const storage = this._requireStorage();

        try {
            await storage.remove(key);
            const previousValue = Object.keys(this._state).length > 0 ? this._cloneDataRecord(this._state) : undefined;
            this._state = {};
            this._dirty = false;
            if (previousValue !== undefined) {
                this._emitChanged('', previousValue, undefined, 'remove');
            }
        } catch (error) {
            const message = this._getErrorMessage(error);
            Logger.error(DataManager.TAG, `删除失败: ${message}`);
            throw new Error(`[DataManager] 删除失败: ${message}`);
        }
    }

    /**
     * 当前数据是否存在未保存变更
     * @returns 是否为 dirty
     */
    public isDirty(): boolean {
        return this._dirty;
    }

    /**
     * 将当前数据标记为已保存
     */
    public markSaved(): void {
        this._dirty = false;
    }

    /**
     * 解析点分隔路径
     * @throws 路径非法时抛出错误
     */
    private _parsePath(path: string): string[] {
        const segments = path.split('.');
        if (path.trim() !== path || path.length === 0 || segments.some((segment) => segment.length === 0 || segment.trim() !== segment)) {
            throw new Error(`[DataManager] 非法数据路径: ${path}`);
        }
        return segments;
    }

    /**
     * 读取节点，不存在时返回 undefined
     */
    private _getNode(path: string): DataNode | undefined {
        const segments = this._parsePath(path);
        let current: DataNode | undefined = this._state;

        for (const segment of segments) {
            if (!this._isDataRecord(current)) {
                return undefined;
            }
            if (!Object.prototype.hasOwnProperty.call(current, segment)) {
                return undefined;
            }
            current = current[segment];
        }

        return current;
    }

    /**
     * 取得写入用父节点，不存在的中间对象会自动创建
     * @throws 中间节点不是对象时抛出错误
     */
    private _ensureParentRecord(segments: string[]): DataRecord {
        let current: DataRecord = this._state;

        for (let index = 0; index < segments.length - 1; index++) {
            const segment = segments[index];
            const value: DataNode | undefined = current[segment];

            if (value === undefined) {
                const next: DataRecord = {};
                current[segment] = next;
                current = next;
                continue;
            }

            if (!this._isDataRecord(value)) {
                const currentPath = segments.slice(0, index + 1).join('.');
                throw new Error(`[DataManager] 路径中间节点不是对象: ${currentPath}`);
            }

            current = value;
        }

        return current;
    }

    /**
     * 取得删除用父节点，不存在时返回 null
     */
    private _getParentRecord(segments: string[]): DataRecord | null {
        let current: DataNode = this._state;

        for (let index = 0; index < segments.length - 1; index++) {
            const segment = segments[index];
            if (!this._isDataRecord(current)) {
                return null;
            }
            const value: DataNode | undefined = current[segment];
            if (!this._isDataRecord(value)) {
                return null;
            }
            current = value;
        }

        return this._isDataRecord(current) ? current : null;
    }

    /**
     * 校验并深拷贝数据对象
     */
    private _cloneDataRecord(value: DataRecord): DataRecord {
        const cloned = this._cloneUnknownNode(value);
        if (!this._isDataRecord(cloned)) {
            throw new Error('[DataManager] 快照根节点必须是对象');
        }
        return cloned;
    }

    /**
     * 深拷贝数据节点
     */
    private _cloneDataNode(value: DataNode): DataNode {
        return this._cloneUnknownNode(value);
    }

    /**
     * 校验并深拷贝未知输入
     */
    private _cloneUnknownNode(value: unknown): DataNode {
        if (this._isDataScalar(value)) {
            return value;
        }

        if (Array.isArray(value)) {
            return value.map((item) => this._cloneUnknownNode(item));
        }

        if (this._isPlainRecord(value)) {
            const cloned: DataRecord = {};
            for (const [key, child] of Object.entries(value)) {
                cloned[key] = this._cloneUnknownNode(child);
            }
            return cloned;
        }

        throw new Error(`[DataManager] 不支持的数据类型: ${typeof value}`);
    }

    /**
     * 判断是否为 DataScalar
     */
    private _isDataScalar(value: unknown): value is DataScalar {
        return value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
    }

    /**
     * 判断是否为普通对象
     */
    private _isPlainRecord(value: unknown): value is Record<string, unknown> {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            return false;
        }
        return Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null;
    }

    /**
     * 判断是否为 DataRecord
     */
    private _isDataRecord(value: unknown): value is DataRecord {
        return this._isPlainRecord(value);
    }

    /**
     * 深度比较数据节点
     */
    private _dataEquals(left: DataNode | undefined, right: DataNode | undefined): boolean {
        if (left === right) {
            return true;
        }

        if (left === undefined || right === undefined) {
            return false;
        }

        if (this._isDataScalar(left) || this._isDataScalar(right)) {
            return left === right;
        }

        if (Array.isArray(left) || Array.isArray(right)) {
            if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
                return false;
            }
            return left.every((item, index) => this._dataEquals(item, right[index]));
        }

        const leftKeys = Object.keys(left);
        const rightKeys = Object.keys(right);
        if (leftKeys.length !== rightKeys.length) {
            return false;
        }

        return leftKeys.every((key) =>
            Object.prototype.hasOwnProperty.call(right, key) ? this._dataEquals(left[key], right[key]) : false,
        );
    }

    /**
     * 要求存储策略存在
     */
    private _requireStorage(): IDataStorage {
        if (!this._storage) {
            throw new Error('[DataManager] 未设置存储策略');
        }
        return this._storage;
    }

    /**
     * 广播数据变更事件
     */
    private _emitChanged(
        path: string,
        previousValue: DataNode | undefined,
        currentValue: DataNode | undefined,
        reason: DataChangeReason,
    ): void {
        if (!this._eventManager) {
            return;
        }

        const eventData: DataChangedEvent = {
            path,
            previousValue: previousValue === undefined ? undefined : this._cloneDataNode(previousValue),
            currentValue: currentValue === undefined ? undefined : this._cloneDataNode(currentValue),
            reason,
        };
        this._eventManager.emit(DataEvents.Changed, eventData);
    }

    /**
     * 提取错误消息
     */
    private _getErrorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }
}
