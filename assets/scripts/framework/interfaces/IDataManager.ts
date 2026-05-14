import { DataNode, DataRecord, IDataStorage } from '../data/DataDefs';
import { IEventManager } from './IEventManager';

/**
 * 运行时数据管理器接口
 *
 * 管理游戏运行期动态数据、脏标记、快照导入导出和持久化策略。
 * 业务层应依赖此接口而非 DataManager 实现类。
 */
export interface IDataManager {
    /**
     * 注入事件管理器，用于广播数据变更
     * @param eventManager 事件管理器接口
     */
    setEventManager(eventManager: IEventManager | null): void;

    /**
     * 注入运行时数据存储策略
     * @param storage 存储策略
     */
    setStorage(storage: IDataStorage | null): void;

    /**
     * 设置指定 path 的数据
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @param value 数据值
     */
    setValue<T extends DataNode>(path: string, value: T): void;

    /**
     * 读取指定 path 的数据
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @returns 数据值，不存在时返回 undefined
     */
    getValue<T extends DataNode>(path: string): T | undefined;

    /**
     * 读取指定 path 的数据，不存在时返回默认值
     * @template T 数据节点类型
     * @param path 点分隔数据路径
     * @param defaultValue 默认值
     * @returns 数据值或默认值
     */
    getValue<T extends DataNode>(path: string, defaultValue: T): T;

    /**
     * 判断指定 path 是否存在
     * @param path 点分隔数据路径
     * @returns 是否存在
     */
    hasValue(path: string): boolean;

    /**
     * 删除指定 path 的数据
     * @param path 点分隔数据路径
     * @returns 是否实际删除
     */
    removeValue(path: string): boolean;

    /**
     * 清空内存数据
     */
    clear(): void;

    /**
     * 导出内存数据快照
     * @returns 深拷贝后的数据快照
     */
    exportSnapshot(): DataRecord;

    /**
     * 导入内存数据快照
     * @param snapshot 数据快照
     */
    importSnapshot(snapshot: DataRecord): void;

    /**
     * 保存当前快照
     * @param key 存档键
     */
    save(key?: string): Promise<void>;

    /**
     * 读取指定存档
     * @param key 存档键
     * @returns 是否读取到存档
     */
    load(key?: string): Promise<boolean>;

    /**
     * 删除指定存档并清空当前内存状态
     * @param key 存档键
     */
    remove(key?: string): Promise<void>;

    /**
     * 当前数据是否存在未保存变更
     * @returns 是否为 dirty
     */
    isDirty(): boolean;

    /**
     * 将当前数据标记为已保存
     */
    markSaved(): void;
}
