# SaveProfileManager（存档槽位管理器）

## 职责

在 DataManager 的快照能力之上管理多个存档槽位、槽位元数据、当前激活槽位和存档事件。
**不负责**：schema 校验、版本迁移、云存档、账号系统、加密、压缩或真实平台存储。

DataManager 与 SaveProfileManager 的边界：

- **DataManager**：维护当前运行时数据，提供 path 读写、dirty 标记和快照导入导出。
- **SaveProfileManager**：围绕 DataManager 快照组织多个产品层存档槽位，例如继续游戏、选择存档、覆盖保存和删除槽位。

## 对外 API

```typescript
// SaveProfileManager（ModuleBase，priority=320）
setDataManager(dataManager: IDataManager | null): void
setStorage(storage: ISaveProfileStorage | null): void
setEventManager(eventManager: IEventManager | null): void
createProfile(id: SaveProfileId, metadata?: SaveProfileMetadataInput): Promise<SaveProfileMetadata>
saveProfile(id?: SaveProfileId): Promise<SaveProfileMetadata>
loadProfile(id: SaveProfileId): Promise<SaveProfileMetadata>
deleteProfile(id: SaveProfileId): Promise<SaveProfileMetadata>
listProfiles(): Promise<SaveProfileMetadata[]>
getActiveProfileId(): SaveProfileId | null
hasProfile(id: SaveProfileId): Promise<boolean>

// ISaveProfileStorage（Runtime / Game 层注入）
listProfiles(): Promise<readonly SaveProfileMetadata[]>
loadProfile(id: SaveProfileId): Promise<SaveProfileSnapshot | null>
saveProfile(snapshot: SaveProfileSnapshot): Promise<void>
deleteProfile(id: SaveProfileId): Promise<void>
```

## 最小用法

```typescript
const saveProfileManager = new SaveProfileManager();
saveProfileManager.setDataManager(dataManager);
saveProfileManager.setStorage(profileStorage);
saveProfileManager.setEventManager(eventManager);

await saveProfileManager.createProfile('slot1', { displayName: '第一槽位' });
await saveProfileManager.saveProfile();
await saveProfileManager.loadProfile('slot1');
```

## 事件

SaveProfileManager 通过 `SaveProfileEvents` 广播关键槽位操作：

| 事件 | 触发场景 |
| ---- | -------- |
| `Created` | `createProfile()` 创建槽位成功 |
| `Saved` | `saveProfile()` 覆盖保存槽位成功 |
| `Loaded` | `loadProfile()` 导入槽位成功 |
| `Deleted` | `deleteProfile()` 删除槽位成功 |
| `ActiveChanged` | 当前激活槽位发生变化 |

删除当前 active profile 后，active profile 会置为 `null` 并广播 `ActiveChanged`。

## 设计决策

| 决策 | 选择 | 原因 |
| ---- | ---- | ---- |
| 存储抽象 | `ISaveProfileStorage` 策略注入 | Framework 层保持引擎无关，不接入浏览器、文件系统或 Cocos API |
| 槽位数据 | `SaveProfileSnapshot` 包含 `metadata` 和 DataManager `data` | 保证列表展示信息与真实快照一同保存 |
| 保存不存在槽位 | 抛出 `[SaveProfileManager] 存档槽位不存在` | 避免误创建或误覆盖用户预期 |
| `saveProfile()` 无 id | 使用 active profile | 支持“继续游戏/快速保存”流程 |
| 删除 active | active 置空 | 避免继续指向已删除槽位 |
| 并发操作 | 拒绝第二个操作 | MVP 中避免 save/load/delete 静默竞态 |

## 依赖

- Core（`ModuleBase`）— 模块生命周期
- Data（`IDataManager`）— 导出和导入运行时数据快照
- Event（`IEventManager`）— 可选事件广播
- Logger — 生命周期和错误日志

## 被谁依赖

- Game 层的继续游戏、选择存档、覆盖保存和删除存档流程
- 后续综合 Demo 的存档列表 UI
- Runtime 层的真实存储适配实现

## 已知限制

- 不支持存档版本迁移。
- 不支持账号、多端同步、云存档、加密或压缩。
- 不实现真实存储；Runtime 或 Game 层必须注入 `ISaveProfileStorage`。
- 并发 save/load/delete 在 MVP 中直接拒绝，后续可升级为队列。

## 关联测试

- 测试文件路径：`tests/save/save-profile-manager.test.ts`
- 覆盖范围：创建、保存、读取、删除、列表、active profile、事件、依赖缺失、存储失败、损坏快照和并发拒绝

## 状态

✅ 已完成 MVP
