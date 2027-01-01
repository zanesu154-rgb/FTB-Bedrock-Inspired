# 条件

每种条件怎么用、怎样算完成、要注意什么。

点任务「{ui.conditions}」旁边的绿色加号来添加。一个任务最多 12 个条件，全部达成才算完成。想改成「任意一种都行」，或者限定地点和时间，见[条件的更多选项](condition-options.md)。

## 物品

| 条件 | 怎样算完成 |
| --- | --- |
| {ui.collect} | 背包里有足够的物品。默认不收走，玩家可以留着 |
| {ui.enchanted.title} | 有一件带指定附魔的物品。放在背包、穿在身上、拿在副手都算 |
| {ui.useItem} | 使用指定物品的次数，例如吃东西、扔末影珍珠 |

- 「{ui.collect}」打开「{ui.consume}」后，玩家要在任务详情里点提交，物品会被收走。
- 「{ui.enchanted.title}」可以指定等级，也可以只要求任意武器、护甲或工具。没有选附魔时，带任意附魔就算。
- 剑、镐子这类物品对着空中右键没有反应，「{ui.useItem}」不会计数。要用工具挖东西，请改用「{ui.breakBlock}」，再限定手持物品。

## 生物

| 条件 | 怎样算完成 |
| --- | --- |
| {ui.defeat} | 玩家亲手击杀的次数 |
| {ui.tame.label} | 驯服的只数，同一只只算一次 |
| {ui.breed.label} | 繁殖的次数 |
| {ui.interactWithEntity} | 对着实体点右键的次数，例如和村民交易 |

- 「{ui.defeat}」的「{ui.matchBy}」可以换成「{ui.entityFamily}」，例如家族 `monster` 包含所有怪物。宠物和陷阱杀死的不算。
- 村民自己繁殖不知道是谁促成的，所以不算。

## 方块

| 条件 | 怎样算完成 |
| --- | --- |
| {ui.breakBlock} | 破坏指定方块的次数 |
| {ui.placeBlock} | 放置指定方块的次数 |
| {ui.nearbyBlock} | 玩家周围 2 到 8 格内有足够的指定方块 |
| {ui.build.title} | 照着方块图搭好，四个方向都算 |

- 「{ui.nearbyBlock}」可以用来判断玩家走到了某个地方，例如附近有刷怪笼。玩家自己放的也算，所以要选生存模式里很难拿到的方块。
- 「{ui.build.title}」最大 9×9×9，可以导入 `.mcstructure` 文件。只比较方块种类，不看朝向；图里空着的位置不检查。别人搭的、以前搭好的也算。

## 地点

| 条件 | 怎样算完成 |
| --- | --- |
| {ui.reachDimension} | 进入主世界、下界、末地或附属包的维度 |
| {ui.reachBiome} | 走进指定群系 |
| {ui.reachHeight} | 高于或低于某个 Y 坐标 |
| {ui.reachArea} | 走进两个坐标围成的范围 |
| {ui.structure.title} | 走近附属包的自定义结构 |

「{ui.structure.title}」只支持附属包里随机分布的结构，导入附属包后才能选。村庄、要塞这类原版结构选不了，可以改用「{ui.nearbyBlock}」或击杀那里特有的生物。

## 其他

| 条件 | 怎样算完成 |
| --- | --- |
| {ui.manualCheck} | 玩家在详情里自己点一下。适合说明和剧情 |
| {ui.hasTag} | 玩家有指定标签，用 `/tag` 添加 |
| {ui.scoreboard2} | 玩家的分数达到要求 |
| {ui.scriptEvent} | 收到别的附加包或命令方块发来的信号 |

命令方块、NPC 和别的附加包都能用后三种和任务书配合。例如给「{ui.scriptEvent}」填事件 ID `my:boss_done`，再让离命令方块最近的玩家发出信号：

```
/execute as @p run scriptevent tzgq:signal my:boss_done
```

给附加包作者的详细说明在[接入文档](https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/blob/main/docs/integration.md)。

## UtilityCraft 的条件

导入 UtilityCraft 或它的附属包后，菜单里会多出两种条件：

- **{ui.energy.title}**：附近有一台机器或罐子，里面的能量、液体或气体够多。
- **{ui.multiblock.title}**：附近有一台已经启动的多方块机器。
