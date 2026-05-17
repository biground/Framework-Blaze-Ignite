import { DataNode, DataRecord } from '../data/DataDefs';
import { EventKey } from '../event/EventDefs';

/**
 * 存档槽位 ID
 */
export type SaveProfileId = string;

/**
 * 存档槽位元数据
 */
export interface SaveProfileMetadata {
    /** 存档槽位 ID */
    id: SaveProfileId;
    /** 展示名称 */
    displayName?: string;
    /** 创建时间戳（毫秒） */
    createdAt: number;
    /** 最近更新时间戳（毫秒） */
    updatedAt: number;
}

/**
 * 创建存档时可覆盖的元数据
 */
export interface SaveProfileMetadataInput {
    /** 展示名称 */
    readonly displayName?: string;
    /** 创建时间戳（毫秒），未传入时由管理器生成 */
    readonly createdAt?: number;
    /** 更新时间戳（毫秒），未传入时由管理器生成 */
    readonly updatedAt?: number;
}

/**
 * 单个存档槽位快照
 */
export interface SaveProfileSnapshot {
    /** 存档槽位 ID */
    readonly id: SaveProfileId;
    /** 存档槽位元数据 */
    readonly metadata: SaveProfileMetadata;
    /** DataManager 导出的运行时数据快照 */
    readonly data: DataRecord;
}

/**
 * 存档槽位存储策略
 *
 * Framework 层只定义槽位存储合约，Runtime 或 Game 层负责注入 LocalStorage、文件系统、平台 SDK 或云端实现。
 */
export interface ISaveProfileStorage {
    /**
     * 列出所有存档槽位元数据
     * @returns 存档槽位元数据列表
     */
    listProfiles(): Promise<readonly SaveProfileMetadata[]>;

    /**
     * 读取指定存档槽位快照
     * @param id 存档槽位 ID
     * @returns 存档快照，不存在时返回 null
     */
    loadProfile(id: SaveProfileId): Promise<SaveProfileSnapshot | null>;

    /**
     * 保存指定存档槽位快照
     * @param snapshot 存档槽位快照
     */
    saveProfile(snapshot: SaveProfileSnapshot): Promise<void>;

    /**
     * 删除指定存档槽位
     * @param id 存档槽位 ID
     */
    deleteProfile(id: SaveProfileId): Promise<void>;
}

/**
 * 存档槽位事件基础载荷
 */
export interface SaveProfileEventData {
    /** 存档槽位 ID */
    readonly id: SaveProfileId;
    /** 存档槽位元数据 */
    readonly metadata: SaveProfileMetadata;
}

/**
 * 激活存档变化事件载荷
 */
export interface SaveProfileActiveChangedEventData {
    /** 变更前的激活存档槽位 */
    readonly previousId: SaveProfileId | null;
    /** 变更后的激活存档槽位 */
    readonly currentId: SaveProfileId | null;
}

/**
 * SaveProfile 模块事件定义
 */
export const SaveProfileEvents = {
    /** 存档槽位已创建 */
    Created: new EventKey<SaveProfileEventData>('SaveProfile.Created'),
    /** 存档槽位已保存 */
    Saved: new EventKey<SaveProfileEventData>('SaveProfile.Saved'),
    /** 存档槽位已读取 */
    Loaded: new EventKey<SaveProfileEventData>('SaveProfile.Loaded'),
    /** 存档槽位已删除 */
    Deleted: new EventKey<SaveProfileEventData>('SaveProfile.Deleted'),
    /** 激活存档槽位发生变化 */
    ActiveChanged: new EventKey<SaveProfileActiveChangedEventData>('SaveProfile.ActiveChanged'),
} as const;

/**
 * 判断未知值是否为 DataNode
 * @param value 待校验值
 * @returns 是否为合法数据节点
 */
export function isSaveProfileDataNode(value: unknown): value is DataNode {
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return true;
    }

    if (Array.isArray(value)) {
        return value.every((item) => isSaveProfileDataNode(item));
    }

    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
        return false;
    }

    return Object.values(value as Record<string, unknown>).every((item) => isSaveProfileDataNode(item));
}
