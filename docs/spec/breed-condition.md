# 繁殖动物条件（v1.7.x）

> 2026-12-20。来源：DC 社区提问（Iraqimustafa）：做一个「繁殖动物」任务。依据：反重力 2026-12-20 调研与实机测试（基岩版 1.26.71，manifest 依赖 `@minecraft/server` 2.4.0）。

## 1. 条件

```
{ id, type: "breed", entityId?: string, entityIds?: string[], family?: string, count: number, when?: EventWhen, textKey? }
```

- 目标写法与「驯服动物」一致：单个实体、备选实体（最多 8 个）、实体家族，或不填表示任意可繁殖动物。
- `count`：繁殖次数。一次繁殖（一只幼崽出生 / 一次海龟怀孕）计 1。
- 发生条件（`when`）：维度、群系、高度、区域、时间；手持物品取喂食时的物品（如小麦）。
- 摘要：「繁殖 {name} {count} 次」，8 语言；可自定义显示文字。
- 选择器默认列出导入数据中带 `minecraft:breedable` 组件的实体；**村民**（自发繁殖，无法归属玩家）不列出，手填时校验警告。

## 2. 运行时检测（按实测）

API 中没有繁殖事件，出生事件也拿不到父母或玩家，因此用「最近喂食」做时空关联。全部为 2.4.0 稳定 API，不升级 manifest，按需注入。

1. **喂食记录**：`world.beforeEvents.playerInteractWithEntity`，目标不是幼崽（无 `minecraft:is_baby`）、手持物品非空且不以 `_spawn_egg` 结尾时，记 `{ tick, playerId, targetId, typeId, location, item }`。缓存只保留最近 300 tick。
2. **触发**：
   - 胎生动物：`world.afterEvents.entitySpawn` 且 `cause === "Born"`（`/summon`、海龟蛋孵化为 `Event`，区块重载不触发，自然排除）。
   - 海龟、青蛙：`world.afterEvents.dataDrivenEntityTrigger` 且 `eventId === "minecraft:become_pregnant"`，以怀孕实体为准（蛋孵化跨天且为 `Event`，不用）。
3. **匹配**：在缓存中找同 `typeId`（骡：马或驴）、`Δtick ∈ [10, 300]`、喂食时位置距幼崽出生点（或怀孕实体）≤ 16 格的记录，按父母 `targetId` 去重。
   - 下限 10 tick 用于排除刷怪蛋点成年动物生出的幼崽（实测 Δ = 0，且 `cause` 同为 `Born`）。
   - 实测参考：陆地动物 40–75 tick、0.6–3.8 格；蜜蜂 81–109 tick、6.3 格；海龟怀孕 59–63 tick。
4. **归属**：两只父母分别由不同玩家喂食时，**两人各计 1**；同一玩家喂两只只计 1。没有匹配记录时不计（村民、史莱姆分裂等自然排除）。命中后移除这两条喂食记录，防止复用。
5. 团队模式按现有条件的团队结算规则。

## 3. 编辑器

- 条件类型列表加「繁殖动物」，放在「驯服动物」旁边；图标、摘要、发生条件面板复用驯服条件的写法。
- 选择器默认只列可繁殖实体，「显示全部」可选其他。
- 玩家视角模拟：「立即检查」照常可用。

## 4. 测试

- 单元（mock）：匹配窗口上下限、距离、同种 / 骡、双人各计、同人去重、刷怪蛋 Δ=0 排除、`Event` 排除、海龟 `become_pregnant`、无记录不计、记录被消费后不复用。
- 导出：未使用繁殖条件时 parity 不变。
- 游戏内（站长）：牛、羊、鸡、蜜蜂、狼、海龟各一次；双人各喂一只；刷怪蛋点成年鸡不计；村民繁殖不计。
