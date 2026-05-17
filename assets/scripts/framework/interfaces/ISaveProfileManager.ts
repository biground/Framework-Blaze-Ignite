import { IEventManager } from './IEventManager';
import { IDataManager } from './IDataManager';
import {
    ISaveProfileStorage,
    SaveProfileId,
    SaveProfileMetadata,
    SaveProfileMetadataInput,
} from '../save/SaveProfileDefs';

/**
 * 存档槽位管理器接口
 *
 * 管理多个存档槽位、槽位元数据、当前激活槽位和 DataManager 快照保存/读取流程。
 * 业务层应依赖此接口而非 SaveProfileManager 实现类。
 */
export interface ISaveProfileManager {
    /**
     * 注入运行时数据管理器
     * @param dataManager 运行时数据管理器
     */
    setDataManager(dataManager: IDataManager | null): void;

    /**
     * 注入存档槽位存储策略
     * @param storage 存储策略
     */
    setStorage(storage: ISaveProfileStorage | null): void;

    /**
     * 注入事件管理器，用于广播存档槽位事件
     * @param eventManager 事件管理器接口
     */
    setEventManager(eventManager: IEventManager | null): void;

    /**
     * 创建存档槽位并保存当前 DataManager 快照
     * @param id 存档槽位 ID
     * @param metadata 存档槽位元数据覆盖项
     * @returns 创建后的元数据拷贝
     */
    createProfile(id: SaveProfileId, metadata?: SaveProfileMetadataInput): Promise<SaveProfileMetadata>;

    /**
     * 保存当前 DataManager 快照到指定或当前激活槽位
     * @param id 存档槽位 ID，未传入时使用当前激活槽位
     * @returns 保存后的元数据拷贝
     */
    saveProfile(id?: SaveProfileId): Promise<SaveProfileMetadata>;

    /**
     * 读取指定存档槽位并导入 DataManager
     * @param id 存档槽位 ID
     * @returns 读取后的元数据拷贝
     */
    loadProfile(id: SaveProfileId): Promise<SaveProfileMetadata>;

    /**
     * 删除指定存档槽位
     * @param id 存档槽位 ID
     * @returns 被删除的元数据拷贝
     */
    deleteProfile(id: SaveProfileId): Promise<SaveProfileMetadata>;

    /**
     * 列出所有存档槽位元数据
     * @returns 元数据拷贝列表
     */
    listProfiles(): Promise<SaveProfileMetadata[]>;

    /**
     * 获取当前激活的存档槽位 ID
     * @returns 当前激活槽位，不存在时返回 null
     */
    getActiveProfileId(): SaveProfileId | null;

    /**
     * 判断指定存档槽位是否存在
     * @param id 存档槽位 ID
     * @returns 是否存在
     */
    hasProfile(id: SaveProfileId): Promise<boolean>;
}
