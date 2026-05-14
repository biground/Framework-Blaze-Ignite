import { EventKey } from '../event/EventDefs';

/**
 * Data 模块支持的基础数据类型
 */
export type DataScalar = string | number | boolean | null;

/**
 * Data 模块支持的数组数据
 */
export interface DataArray extends Array<DataNode> {}

/**
 * Data 模块支持的对象数据
 */
export interface DataRecord {
    [key: string]: DataNode;
}

/**
 * Data 模块支持的完整数据节点
 */
export type DataNode = DataScalar | DataArray | DataRecord;

/**
 * 数据变更原因
 */
export type DataChangeReason = 'set' | 'remove' | 'clear' | 'load';

/**
 * 数据变更事件载荷
 */
export interface DataChangedEvent {
    /** 发生变化的数据路径，根节点变化时为空字符串 */
    readonly path: string;
    /** 变更前的值 */
    readonly previousValue: DataNode | undefined;
    /** 变更后的值 */
    readonly currentValue: DataNode | undefined;
    /** 变更原因 */
    readonly reason: DataChangeReason;
}

/**
 * 运行时数据持久化策略
 *
 * Framework 层只定义存储合约，Runtime 或 Game 层负责注入 LocalStorage、文件系统或云端实现。
 */
export interface IDataStorage {
    /**
     * 读取指定存档
     * @param key 存档键
     * @returns 存档快照，不存在时返回 null
     */
    load(key: string): Promise<DataRecord | null>;

    /**
     * 保存指定存档
     * @param key 存档键
     * @param snapshot 当前运行时数据快照
     */
    save(key: string, snapshot: DataRecord): Promise<void>;

    /**
     * 删除指定存档
     * @param key 存档键
     */
    remove(key: string): Promise<void>;
}

/**
 * Data 模块事件定义
 */
export const DataEvents = {
    /** 运行时数据发生变化 */
    Changed: new EventKey<DataChangedEvent>('data_changed'),
} as const;
