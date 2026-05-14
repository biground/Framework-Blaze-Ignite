# DataManager（运行时数据管理器）

## 职责

管理游戏运行期动态数据、dirty 标记、存档快照和持久化策略。
**不负责**：静态配置表读取、schema 校验、版本迁移、云存档、加密或压缩。

Data 与 DataTable 的边界：

- **DataManager**：玩家金币、背包、关卡进度等运行时可变数据。
- **DataTableManager**：怪物表、道具表、关卡表等只读配置数据。

## 对外 API

```typescript
// DataManager（ModuleBase，priority=300）
setEventManager(eventManager: IEventManager | null): void
setStorage(storage: IDataStorage | null): void
setValue<T extends DataNode>(path: string, value: T): void
getValue<T extends DataNode>(path: string): T | undefined
getValue<T extends DataNode>(path: string, defaultValue: T): T
hasValue(path: string): boolean
removeValue(path: string): boolean
clear(): void
exportSnapshot(): DataRecord
importSnapshot(snapshot: DataRecord): void
save(key?: string): Promise<void>
load(key?: string): Promise<boolean>
remove(key?: string): Promise<void>
isDirty(): boolean
markSaved(): void

// IDataStorage（Runtime / Game 层注入）
load(key: string): Promise<DataRecord | null>
save(key: string, snapshot: DataRecord): Promise<void>
remove(key: string): Promise<void>
```

## 最小用法

```typescript
const dataManager = new DataManager(eventManager);
dataManager.setValue('player.gold', 100);
dataManager.setValue('player.name', 'Alice');

const gold = dataManager.getValue<number>('player.gold', 0);
const snapshot = dataManager.exportSnapshot();
```

## 事件

DataManager 通过 `DataEvents.Changed` 广播数据变更：

```typescript
eventManager.on(DataEvents.Changed, (event) => {
    // event.path / previousValue / currentValue / reason
});
```

事件原因：

| reason | 触发场景 |
| ------ | -------- |
| `set` | `setValue()` 写入不同值 |
| `remove` | `removeValue()` 或 `remove()` 删除数据 |
| `clear` | `clear()` 清空内存数据 |
| `load` | `importSnapshot()` 或 `load()` 导入快照 |

重复写入相同值不会触发事件，也不会重新标记 dirty。

## 设计决策

| 决策 | 选择 | 原因 |
| ---- | ---- | ---- |
| 路径格式 | 点分隔字符串，如 `player.gold` | 简洁，适合 MVP，避免引入复杂查询语法 |
| 中间节点 | 不存在时自动创建对象 | 常见运行时数据写入更顺手 |
| 非对象中间节点 | 抛出 `[DataManager] 路径中间节点不是对象` | 避免静默覆盖已有数据结构 |
| 快照导出 | 深拷贝 | 防止调用方绕过 DataManager 修改内部状态 |
| 持久化 | `IDataStorage` 策略注入 | Framework 层保持引擎无关，不依赖浏览器或文件系统 |
| 存储失败 | 包装为 `[DataManager] ...失败: 原因` | 保持框架错误消息格式一致 |

## 依赖

- Core（`ModuleBase`）— 模块生命周期
- Event（`IEventManager`）— 变更广播，可选注入
- Logger — 生命周期和错误日志

## 被谁依赖

- Game 层运行时状态
- 后续综合 Demo 的存档、背包、进度模块
- ActionFlow 的 checkpoint/restore 接入点

## 已知限制

- 不支持 schema 校验和版本迁移。
- 不支持云存档、账号系统、加密、压缩。
- path 只支持对象字段，不支持数组索引路径。
- 深拷贝适合 MVP；大型存档需要按业务拆分或引入增量策略。

## 后续拓展方向

- 存档版本号与迁移管线
- 分域 dirty 标记和局部保存
- 运行时数据 schema 校验
- 与 ActionFlow checkpoint 的示例接入

## 关联测试

- 测试文件路径：`tests/data/data-manager.test.ts`
- 覆盖范围：path 读写、默认值、dirty 状态、事件通知、快照拷贝、存储策略成功和失败路径

## 状态

✅ 已完成 MVP
