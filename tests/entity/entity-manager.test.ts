import { EntityManager } from '@framework/entity/EntityManager';
import { EntityBase } from '@framework/entity/EntityBase';
import { EntityGroup } from '@framework/entity/EntityGroup';
import { IEntityFactory } from '@framework/entity/EntityDefs';

// ─── Mock 工具 ──────────────────────────────────────

/**
 * Mock 实体类：可追踪所有生命周期调用
 */
class MockEntity extends EntityBase {
    readonly calls: string[] = [];
    lastShowData: unknown = undefined;

    onShow(data?: unknown): void {
        this.calls.push('onShow');
        this.lastShowData = data;
    }

    onHide(): void {
        this.calls.push('onHide');
    }

    onUpdate(_deltaTime: number): void {
        this.calls.push('onUpdate');
    }
}

/**
 * Mock 实体工厂：追踪创建/销毁次数
 */
class MockEntityFactory implements IEntityFactory {
    readonly created: MockEntity[] = [];
    readonly destroyed: EntityBase[] = [];

    createEntity(_groupName: string): EntityBase {
        const entity = new MockEntity();
        this.created.push(entity);
        return entity;
    }

    destroyEntity(entity: EntityBase): void {
        this.destroyed.push(entity);
    }
}

// ─── EntityGroup 单元测试 ────────────────────────────

describe('EntityGroup', () => {
    let factory: MockEntityFactory;
    let group: EntityGroup;

    beforeEach(() => {
        factory = new MockEntityFactory();
        group = new EntityGroup('Enemy', factory);
    });

    describe('showEntity - 显示实体', () => {
        it('首次 show 时通过 factory 创建实体', () => {
            const entity = group.showEntity(1);

            expect(entity).toBe(factory.created[0]);
            expect(factory.created).toHaveLength(1);
            expect(entity.groupName).toBe('Enemy');
            expect(entity.entityId).toBe(1);
        });

        it('show 后 activeCount 为 1', () => {
            group.showEntity(1);

            expect(group.activeCount).toBe(1);
            expect(group.waitingCount).toBe(0);
        });

        it('show 时调用 entity.onShow 并传递 data', () => {
            const data = { hp: 100, name: 'Slime' };
            const entity = group.showEntity(1, data) as MockEntity;

            expect(entity.calls).toEqual(['onShow']);
            expect(entity.lastShowData).toBe(data);
        });

        it('show 后 entity.isActive 为 true', () => {
            const entity = group.showEntity(1);

            expect(entity.isActive).toBe(true);
        });

        it('hide 后再次 show，复用等待池中的实体（不创建新实例）', () => {
            const first = group.showEntity(1);
            group.hideEntity(first);

            const second = group.showEntity(2);

            expect(second).toBe(first);
            expect(second.entityId).toBe(2);
            expect(second.isActive).toBe(true);
            expect(factory.created).toHaveLength(1);
            expect(group.activeCount).toBe(1);
            expect(group.waitingCount).toBe(0);
        });
    });

    describe('hideEntity - 隐藏实体', () => {
        it('hide 后 activeCount 减少，waitingCount 增加', () => {
            const entity = group.showEntity(1);

            group.hideEntity(entity);

            expect(group.activeCount).toBe(0);
            expect(group.waitingCount).toBe(1);
        });

        it('hide 时调用 entity.onHide', () => {
            const entity = group.showEntity(1) as MockEntity;

            group.hideEntity(entity);

            expect(entity.calls).toEqual(['onShow', 'onHide']);
        });

        it('hide 后 entity.isActive 为 false', () => {
            const entity = group.showEntity(1);

            group.hideEntity(entity);

            expect(entity.isActive).toBe(false);
        });
    });

    describe('update - 每帧更新', () => {
        it('update 时只有活跃实体收到 onUpdate', () => {
            const hidden = group.showEntity(1) as MockEntity;
            const active = group.showEntity(2) as MockEntity;
            group.hideEntity(hidden);

            group.update(0.016);

            expect(active.calls).toEqual(['onShow', 'onUpdate']);
            expect(hidden.calls).toEqual(['onShow', 'onHide']);
        });
    });

    describe('destroyAll - 销毁分组', () => {
        it('destroyAll 后 activeCount 和 waitingCount 均为 0', () => {
            const waiting = group.showEntity(1);
            group.showEntity(2);
            group.hideEntity(waiting);

            group.destroyAll();

            expect(group.activeCount).toBe(0);
            expect(group.waitingCount).toBe(0);
        });

        it('destroyAll 时 factory.destroyEntity 被调用对应次数', () => {
            const waiting = group.showEntity(1);
            const activeA = group.showEntity(2);
            const activeB = group.showEntity(3);
            group.hideEntity(waiting);

            group.destroyAll();

            expect(factory.destroyed).toHaveLength(3);
            expect(factory.destroyed).toEqual(expect.arrayContaining([waiting, activeA, activeB]));
        });
    });

    describe('getActiveEntities - 获取活跃实体', () => {
        it('返回活跃实体的只读副本', () => {
            const first = group.showEntity(1);
            const second = group.showEntity(2);
            const snapshot = group.getActiveEntities();

            (snapshot as EntityBase[]).pop();

            expect(snapshot).toEqual([first]);
            expect(group.getActiveEntities()).toEqual([first, second]);
            expect(group.activeCount).toBe(2);
        });
    });

    describe('hasEntity - 查询实体', () => {
        it('show 后 hasEntity 返回 true', () => {
            group.showEntity(1);

            expect(group.hasEntity(1)).toBe(true);
        });

        it('hide 后 hasEntity 返回 false', () => {
            const entity = group.showEntity(1);

            group.hideEntity(entity);

            expect(group.hasEntity(1)).toBe(false);
        });
    });
});

// ─── EntityManager 集成测试 ──────────────────────────

describe('EntityManager', () => {
    let manager: EntityManager;
    let factory: MockEntityFactory;

    beforeEach(() => {
        manager = new EntityManager();
        factory = new MockEntityFactory();
        manager.onInit();
    });

    afterEach(() => {
        manager.onShutdown();
    });

    describe('setEntityFactory - 工厂注入', () => {
        it('未设置 factory 时 registerGroup 应抛出错误', () => {
            expect(() => manager.registerGroup('Enemy')).toThrow('[EntityManager] 请先调用 setEntityFactory 设置工厂');
        });

        it('setEntityFactory 不接受 null', () => {
            expect(() => manager.setEntityFactory(null as unknown as IEntityFactory)).toThrow('[EntityManager] factory 不能为空');
        });
    });

    describe('registerGroup - 注册分组', () => {
        beforeEach(() => {
            manager.setEntityFactory(factory);
        });

        it('注册成功后可以 showEntity', () => {
            manager.registerGroup('Enemy');

            const entity = manager.showEntity('Enemy');

            expect(entity.groupName).toBe('Enemy');
            expect(entity.isActive).toBe(true);
            expect(factory.created).toHaveLength(1);
        });

        it('重复注册同名分组应抛出错误', () => {
            manager.registerGroup('Enemy');

            expect(() => manager.registerGroup('Enemy')).toThrow('[EntityManager] 分组 "Enemy" 已注册');
        });

        it('分组名为空时应抛出错误', () => {
            expect(() => manager.registerGroup('')).toThrow('[EntityManager] groupName 不能为空');
        });
    });

    describe('showEntity - 显示实体', () => {
        beforeEach(() => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
        });

        it('show 后 hasEntity 返回 true', () => {
            const entity = manager.showEntity('Enemy');

            expect(manager.hasEntity(entity.entityId)).toBe(true);
        });

        it('show 返回的实体 entityId 递增', () => {
            const first = manager.showEntity('Enemy');
            const second = manager.showEntity('Enemy');

            expect(first.entityId).toBe(1);
            expect(second.entityId).toBe(2);
        });

        it('show 时触发 onSuccess 回调', () => {
            const onSuccess = jest.fn();

            const entity = manager.showEntity('Enemy', { level: 3 }, { onSuccess });

            expect(onSuccess).toHaveBeenCalledTimes(1);
            expect(onSuccess).toHaveBeenCalledWith(entity.entityId, entity);
        });

        it('show 不存在的分组应抛出错误', () => {
            const onFailure = jest.fn();

            expect(() => manager.showEntity('Boss', undefined, { onFailure })).toThrow('[EntityManager] 分组 "Boss" 不存在');
            expect(onFailure).toHaveBeenCalledWith(-1, '[EntityManager] 分组 "Boss" 不存在');
        });
    });

    describe('hideEntity - 隐藏实体', () => {
        beforeEach(() => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
        });

        it('hide 后 hasEntity 返回 false', () => {
            const entity = manager.showEntity('Enemy');

            manager.hideEntity(entity);

            expect(manager.hasEntity(entity.entityId)).toBe(false);
            expect(entity.isActive).toBe(false);
        });

        it('hide 后再次 show 同分组，复用池中实体', () => {
            const first = manager.showEntity('Enemy');
            manager.hideEntity(first);

            const second = manager.showEntity('Enemy');

            expect(second).toBe(first);
            expect(second.entityId).toBe(2);
            expect(manager.hasEntity(1)).toBe(false);
            expect(manager.hasEntity(2)).toBe(true);
            expect(factory.created).toHaveLength(1);
        });
    });

    describe('hideAllEntities - 批量隐藏', () => {
        beforeEach(() => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
            manager.registerGroup('NPC');
        });

        it('不传 groupName 时隐藏所有实体', () => {
            const enemyA = manager.showEntity('Enemy');
            const enemyB = manager.showEntity('Enemy');
            const npc = manager.showEntity('NPC');

            manager.hideAllEntities();

            expect([enemyA, enemyB, npc].every((entity) => !entity.isActive)).toBe(true);
            expect(manager.hasEntity(enemyA.entityId)).toBe(false);
            expect(manager.hasEntity(enemyB.entityId)).toBe(false);
            expect(manager.hasEntity(npc.entityId)).toBe(false);
            expect(manager.getEntitiesByGroup('Enemy')).toHaveLength(0);
            expect(manager.getEntitiesByGroup('NPC')).toHaveLength(0);
        });

        it('传 groupName 时只隐藏指定分组', () => {
            const enemyA = manager.showEntity('Enemy');
            const enemyB = manager.showEntity('Enemy');
            const npc = manager.showEntity('NPC');

            manager.hideAllEntities('Enemy');

            expect(enemyA.isActive).toBe(false);
            expect(enemyB.isActive).toBe(false);
            expect(npc.isActive).toBe(true);
            expect(manager.hasEntity(enemyA.entityId)).toBe(false);
            expect(manager.hasEntity(enemyB.entityId)).toBe(false);
            expect(manager.hasEntity(npc.entityId)).toBe(true);
            expect(manager.getEntitiesByGroup('Enemy')).toHaveLength(0);
            expect(manager.getEntitiesByGroup('NPC')).toEqual([npc]);
        });
    });

    describe('getEntitiesByGroup - 按组获取', () => {
        beforeEach(() => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
        });

        it('返回分组内所有活跃实体', () => {
            const entities = [manager.showEntity('Enemy'), manager.showEntity('Enemy'), manager.showEntity('Enemy')];

            expect(manager.getEntitiesByGroup('Enemy')).toEqual(entities);
        });

        it('不存在的分组返回空数组', () => {
            expect(manager.getEntitiesByGroup('Unknown')).toEqual([]);
        });
    });

    describe('onUpdate - 每帧更新', () => {
        it('update 时所有活跃实体收到 onUpdate', () => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
            manager.registerGroup('NPC');
            const hidden = manager.showEntity('Enemy') as MockEntity;
            const enemy = manager.showEntity('Enemy') as MockEntity;
            const npc = manager.showEntity('NPC') as MockEntity;
            manager.hideEntity(hidden);

            manager.onUpdate(0.016);

            expect(hidden.calls).toEqual(['onShow', 'onHide']);
            expect(enemy.calls).toEqual(['onShow', 'onUpdate']);
            expect(npc.calls).toEqual(['onShow', 'onUpdate']);
        });
    });

    describe('onShutdown - 清理', () => {
        it('shutdown 后所有实体被销毁', () => {
            manager.setEntityFactory(factory);
            manager.registerGroup('Enemy');
            manager.registerGroup('NPC');
            const waiting = manager.showEntity('Enemy');
            const enemy = manager.showEntity('Enemy');
            const npc = manager.showEntity('NPC');
            manager.hideEntity(waiting);

            manager.onShutdown();

            expect(factory.destroyed).toHaveLength(3);
            expect(factory.destroyed).toEqual(expect.arrayContaining([waiting, enemy, npc]));
            expect(manager.hasEntity(waiting.entityId)).toBe(false);
            expect(manager.hasEntity(enemy.entityId)).toBe(false);
            expect(manager.hasEntity(npc.entityId)).toBe(false);
            expect(manager.getEntitiesByGroup('Enemy')).toEqual([]);
            expect(manager.getEntitiesByGroup('NPC')).toEqual([]);
        });
    });
});
