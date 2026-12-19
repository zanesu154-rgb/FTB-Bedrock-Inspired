# 驯服动物条件（v1.6.x）

> 2026-12-19。来源：社区建议，新增「驯服动物」任务条件。

## 1. 条件

```
{ id, type: "tame", entityId?: string, entityIds?: string[], family?: string, count: number, when?: EventWhen, textKey? }
```

- 目标写法与「击杀实体」一致：单个实体、备选实体（最多 8 个）或实体家族（如 `dog`、`cat` 以外的原版家族按导入数据列出）；三者都不填表示任意可驯服实体。
- `count`：驯服次数。同一个实体只计一次（按实体 ID 去重，存在进度记录里，最多保留最近 256 个）。
- 发生条件（`when`）：支持维度、群系、高度、区域、时间；手持物品取驯服时主手物品（如骨头、鱼）。
- 摘要：「驯服 {name} {count} 次」，8 语言；与其他条件一样可自定义显示文字。

## 2. 运行时检测（按实测修订）

> 依据：反重力 2026-12-19 核对与实机测试（基岩版 1.26.71，manifest 依赖 `@minecraft/server` 2.4.0）。要点：`entityTamed` 到 2.10.0（1.26.60+）才进入稳定版，`is_tamed.tamedToPlayer` 到 2.11.0（1.26.70+）；但在新客户端上，即使 manifest 依赖 2.4.0，运行时也能探测到并正常使用它们。原版 `on_tame` 会移除带 `tameable` / `tamemount` 的野生组件组。

不升级 manifest 依赖（保持兼容 1.26.0+），运行时按特性探测双轨运行，导出时只注入用到的部分：

1. **首选**：`world.afterEvents.entityTamed` 存在时订阅（1.26.60+ 自动生效），`tamingEntity` 为玩家才计数。此时不再启用第 2 项，避免重复计数。
2. **降级**（老客户端没有 `entityTamed`）：订阅 `world.afterEvents.dataDrivenEntityTrigger`，**只**匹配 `eventId === "minecraft:on_tame"`（宽泛匹配会误收 `/summon` 的 `minecraft:spawn_tame_adult`），按顺序确定驯服者：
   1. `minecraft:tamemount` 组件的 `tamedToPlayer`（马、驴、骡、羊驼）；
   2. `minecraft:rideable` 的 `getRiders()` 中的玩家（骑乘类兜底）；
   3. `minecraft:is_tamed` 的 `tamedToPlayer`（1.26.70+ 才有，探测使用）；
   4. 同一 tick 内 `world.beforeEvents.playerInteractWithEntity` 记录的、与该实体互动的玩家（喂食类：狼、猫、鹦鹉；实测 Δ = 0 tick）。**必须用 beforeEvents**：单次驯服成功时 afterEvents 排在 `on_tame` 之后，甚至不触发。缓存按实体 ID 保存，只保留当前 tick 的记录。
   - 四步都拿不到玩家时一律不计（实测流浪商人的行商羊驼生成时会误触发 `on_tame`，必须靠此排除）。
- 同一实体只计一次（实测已驯服的狼再喂食不会重复触发，仍保留按实体 ID 去重作保险）。
- **范围**：骆驼天生已驯服、不触发任何驯服事件；狐狸的「信任」来自繁殖；豹猫的「信任」走 `minecraft:on_trust`。三者都不属于驯服，从默认可驯服列表中移除。豹猫信任本期不支持，以后如有需求再加一条 `on_trust` 分支（同样用 beforeEvents Δ=0 取玩家）。
- **附加包实体**：驯服事件沿用 `minecraft:on_tame`，或在新客户端上触发 `entityTamed`，即可计数。

## 3. 编辑器

- 条件类型列表新增「驯服动物」（图标用骨头），放在「击杀实体」之后。
- 实体选择器默认只列出可驯服的原版实体（狼、猫、鹦鹉、马、驴、骡、羊驼，以导入的原版数据中带 `minecraft:tameable` / `minecraft:tamemount` 的实体为准；不含骆驼、狐狸、豹猫、行商羊驼），可切换显示全部。
- 详情卡与摘要同「击杀实体」的展示方式。

## 4. 测试

- 运行时（mock）：首选与降级路径各自计数且不重复；降级四步取玩家的优先顺序；只匹配 `minecraft:on_tame`（`spawn_tame_adult` 不计）；拿不到玩家不计（行商羊驼）；喂食类用同 tick beforeEvents 记录；同一实体不重复计；备选与家族匹配；发生条件过滤。
- 导出：未使用驯服条件时 parity 不变；使用时仅注入对应监听。
- 编辑器：不可驯服实体提示、摘要 8 语言、自定义文字。
- 游戏内（站长）：新客户端与 1.26.60 以下客户端（若有）各测一次：驯服 2 只狼、1 只猫、1 匹马分别计数；同一只狼重复喂骨头不重复计数；流浪商人出现时不计数；`/summon` 已驯服的狼不计数。
