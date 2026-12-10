# 条件修饰：在哪里、什么时候

本文把 [条件扩展](conditions-v2.md) 第 5 节的第二阶段提案展开成可实现的规范。只借鉴 BedrockAdvancements 的设计思路（事件发生时再按地点和时刻过滤），字段、文案和实现独立编写。不复制其代码或文本。

合并本规范不会改变编辑器、导出包或游戏存档。实现 PR 再改代码。

## 1. 目标

任务作者可以给**事件型计数条件**加上可选的「发生条件」：这件事必须发生在指定的维度、群系、高度、区域，以及白天或夜晚，才计入进度。已经写上的限定要同时满足。没写的限定不检查。

适用类型只有这些，它们都是「发生了一次」：

| 类型 | 用哪个位置判断 |
| --- | --- |
| `kill`（含 `entityId` 和 `family`） | 被击杀实体的 `location` 和 `dimension` |
| `break_block` | 被破坏方块的 `location` 和 `dimension` |
| `place_block` | 刚放下方块的 `location` 和 `dimension` |
| `use_item` | 记数那一刻玩家的 `location` 和 `dimension` |
| `interact_entity` | 记数那一刻玩家的 `location` 和 `dimension`，不用被交互实体的位置 |

`use_item` 的记数时刻沿用现在的事件：即时使用在通过现有去重之后的那一 tick，蓄力物品在 `itemCompleteUse`（弓和三叉戟在松手后的现有路径）。不在开始蓄力时判断。

下面这些**不加** `when`：

| 类型 | 原因 |
| --- | --- |
| `collect` | 看的是背包里有没有物品，不是某一次发生的地点。若要「站在某处且持有物品」，应再加一条 `reach_*`，而不是给收集条件加地点。 |
| `reach_dimension` / `reach_biome` / `reach_height` / `reach_area` | 本身就是地点条件，轮询玩家当前位置。再套一层地点会和现有字段重复。 |
| `has_tag` / `scoreboard` | 看的是玩家状态，轮询时没有「这一次发生在哪」。若按当时站立位置过滤，语义会变成另一种条件。 |
| `script_event` | 现有信号只有事件 ID，协议里没有位置。外部包若需要地点，应自己判断后再发信号。 |
| `checkmark` | 玩家在任务书里手动确认，没有世界位置。 |

在这些类型上写 `when` 是校验错误，定位到该条件的 `when`。

## 2. 数据结构

在适用条件上增加可选对象 `when`。对象里每个字段都可选。全部已设置的字段同时满足才记数。省略 `when`，或对象里没有任何字段，都表示没有修饰。

```ts
type When = {
  /** 维度资源 ID，例如 minecraft:nether */
  dimension?: string;
  /** 群系资源 ID，至少一项；命中任意一个即可 */
  biome?: string[];
  /** 高度，含边界。min、max 至少填一个 */
  height?: { min?: number; max?: number };
  /** 与 reach_area 相同的闭区间，含边界 */
  area?: { dimensionId: string; min: [number, number, number]; max: [number, number, number] };
  time?: "day" | "night";
  /** 待确认后才加入。见第 2.1 节 */
  weather?: "clear" | "rain" | "thunder";
};
```

Zod：`when` 为 `.strict()` 可选对象。`dimension`、`area.dimensionId` 和 `biome` 的每一项都用现有 `ResourceId`。`height.min` / `height.max` 和区域坐标都是有限数。`biome` 数组至少 1 项、最多 8 项。`time` 只允许 `day` 和 `night`。

`dimension` 和 `area` 可以同时出现，但 `area.dimensionId` 必须等于 `dimension`。区域已经带了维度，单独的 `dimension` 是同一条限制的简写；两者不一致是错误，而不是「先过维度再过区域」的两道不同门。只写 `area` 时，维度以 `area.dimensionId` 为准。只写 `dimension` 时，不限制坐标。

序列化：`quests_config.js` 只在 `when` 至少有一个字段时写出该对象。空对象不写入。因此没有修饰的条件与现在的导出逐字节一致。

### 2.1 时间区间（已确认）

游戏日长 24000 刻。`world.getTimeOfDay()` 返回 0～23999。原版时钟里 13000 起可以睡觉，敌对生物开始刷新，23000 起是日出。

已确认：先对返回值取 `mod 24000`（结果为负时加 24000）。`day` 为 0～12999，`night` 为 13000～23999。两端都含边界。日落算白天，午夜和日出都算夜晚。

### 2.2 天气（后续可选项，第一版不做）

`@minecraft/server` 2.4.0 的 `Dimension.getWeather()` 返回 `Clear`、`Rain` 或 `Thunder`。一次事件最多调用一次，只在确实有条件写了 `weather` 时调用，开销是一次属性读取，低于群系查询。

第一版不实现天气，Zod 和编辑器都不接受该字段。以后若加入，需要处理这些限制：

- 下界和末地没有降雨，该 API 在这两个维度返回 `Clear`。写了「雨」或「雷暴」的条件在那里永远不会记数。
- 天气是维度级的，不是玩家身边的局部状态。
- 和群系、时间一样，只在事件记数前看一眼，不进入 20 tick 轮询。

## 3. 校验规则

错误都定位到该条件的 `when` 及具体子字段，严重级别为 `error`，阻止导出。

- `when` 出现在第 1 节列出的五种类型之外：报错。
- 空对象 `{}`，或每个字段都缺省：合法，视为未设置，导出时省略。
- `dimension`、`area.dimensionId`、`biome[]` 必须是合法资源 ID。
- `biome` 若出现，长度 1～8，且没有重复 ID。
- `height` 若出现，`min` 和 `max` 至少有一个，且都是有限数。两个都有时 `min ≤ max`。
- `area` 的坐标规则与 `reach_area` 相同：`min`、`max` 各是 3 个有限数，逐轴 `min ≤ max`，边界包含等号。
- `dimension` 与 `area.dimensionId` 同时存在且不相等：报错，文案说明两者必须一致。
- `time` 不是 `day` 或 `night`：报错。
- `weather` 第一版不实现。出现该字段时按未知字段拒绝。

不因 `when` 增加警告。不满足限定的游戏内事件不产生校验问题。

## 4. 编辑器界面

在适用条件的卡片里增加可折叠区域，标题为「发生条件」。默认折叠。有任一字段被设置时，标题旁显示已设置项的数量（`dimension`、`biome`、`height`、`area`、`time` 各算一项）。数量为 0 时不显示数字。

控件：

- 维度：现有资源选择器，与 `reach_dimension` 相同。留空表示不限。
- 群系：现有资源选择器，可多选，最多 8 个。空列表表示不限。
- 高度：两个数字输入，标签为最低、最高，都可以空着，但不能两个都空还留下 `height` 对象。
- 区域：维度选择器加两组 XYZ，交互与 `reach_area` 相同。填写区域时，若上面的维度为空，把区域维度同步上去；若两边都有值且不一致，在输入下显示第 3 节的错误。
- 时间：分段切换「不限 / 白天 / 夜晚」，默认不限。
- 触屏和键盘与现有条件卡片相同：折叠标题是按钮，展开后的输入可依次聚焦。

条件摘要和游戏内详情优先用图标，数字仍用文字。主图标保持条件目标（方块、物品、实体或家族的铁剑），不另占箱子槽。

| 限定 | 图标 | 中文 | English |
| --- | --- | --- | --- |
| 维度 | 现有 `dimensionItems`：主世界草方块、下界地狱岩、末地末地石；其他维度用指南针 | 在{维度名} | In the {dimension} |
| 群系，一个 | 现有 `biomeItem` | {群系名} | {biome} |
| 群系，多个 | 同上，摘要只显示第一项图标，文字列出全部 | {名}或{名} | {name} or {name} |
| 高度 | 现有高度图标（`minecraft:elytra`） | Y ≥ {min}、Y ≤ {max}，或 Y {min}～{max} | Y ≥ {min}, Y ≤ {max}, or Y {min}–{max} |
| 区域 | 区域维度的方块图标 | {维度名} {min} 至 {max} | {dimension} {min} to {max} |
| 白天 | 逻辑图标 `time:day` | 白天 | Day |
| 夜晚 | 逻辑图标 `time:night` | 夜晚 | Night |

白天和夜晚不用太阳和月亮。已核对当前发布的编辑器 Release 索引（`editor-art/index.json`）：

| 用途 | 索引 `items` 名称 | `sources` 键 | 编辑器路径 | 逻辑图标 | 导出路径 |
| --- | --- | --- | --- | --- | --- |
| 白天（正午，不带编号的 clock） | `clock` | `items/clock` = `release` | `editor-art/items/clock.png` | `time:day` | `textures/tzgq/time_day.png` |
| 夜晚（午夜，clock_32） | `clock_32` | `items/clock_32` = `release` | `editor-art/items/clock_32.png` | `time:night` | `textures/tzgq/time_night.png` |

这两张图来自 Release 的 `items.zip`，由 `scripts/prepare-editor-art.mjs` 按 `items/<id>.png` 写入索引。名称索引里的对应键是 `item/minecraft:clock` 和 `item/minecraft:clock_32`。

只在某个条件的 `when.time` 用到时才把对应 PNG 打进资源包，和其他 Release 图标一样。导出前若索引或文件缺失，校验报错并阻止导出，不回退到 `textures/items/clock_item` 或其他图。导出自检要求包内被引用的 `textures/tzgq/time_day.png` / `time_night.png` 必须存在，未引用时不得出现。

提示和游戏内详情的悬停文字把上表各段用「 · 」接起来，中文地点段保留「在」。示例：

- 中文：`在下界 · 夜晚`
- English：`In the Nether · Night`
- 中文组合：`在下界 · 地狱荒地或灵魂沙峡谷 · Y 60～80 · 夜晚`
- English：`In the Nether · Nether Wastes or Soul Sand Valley · Y 60–80 · Night`

找不到本地化名称时，该段显示资源 ID。作者写了自定义 `textKey` 时，主句仍用自定义文字，悬停在主句后追加同一串限定，不替换主句。

## 5. 导出（JSON UI 与脚本）

详情仍是被动目标，不新增按钮槽，不增加容器槽预算。限定图标使用该条件行上的图片，悬停文字用第 4 节的句子。昼夜闹钟读取同一条件的状态槽，条件完成后自动隐藏，完成勾、主图标、进度和悬停文字照常显示。没有 `when` 时不生成这些图片，也不改现有语言键。

`quests_config.js` 在条件对象上附加 `when`。空 `when` 省略。脚本不新增动态属性键，进度仍是 `conditions[id]={count,done}`。

## 6. 运行时与存档

记数前判断，不满足就不调用 `markCondition`。不给玩家发错误，不写日志（群系查询失败除外，见下）。存档格式不变。

### 6.1 接入点

现在 `creditEvent` 按 `type:target` 索引后直接加一。`creditKill` 解析家族后再调用 `creditEvent`。`main.js` 的 `entityDie`、`playerBreakBlock`、`playerPlaceBlock`、`itemUse` / `itemCompleteUse`、`playerInteractWithEntity` 只把类型和目标 ID 传进去。

实现时：

- 这些订阅只在候选条件里确实有 `when` 时才计算位置，统一调用 `conditions/index.js` 导出的 `eventPlace`。击杀用 `deadEntity.location` 与 `deadEntity.dimension.id`。破坏和放置用事件里方块的 `location` 与 `dimension.id`。使用物品和交互用玩家的 `location` 与 `dimension.id`。
- `creditKill` 把同一次死亡的位置传给后面的 `entityId` 和 `family` 两次记数，不读第二次位置。没有候选条件写了 `when` 时，不读死者的位置。
- `creditEvent` 增加一个可选的位置参数。参数可以是已经算好的位置，也可以是一个函数；函数只在仍可能记数的条件里存在 `when` 时调用。

读取死者位置前先看 `deadEntity.isValid`，并用 try 包住。实体已经失效，或新版 API 在访问已失效实体的 `location` / `dimension` 时抛错：改用击杀者（玩家）的位置判断 `when`，并在脚本注释里说明这个退路。读不到击杀者时，带 `when` 的击杀条件这次不记数。方块没有维度，或破坏、放置、使用、交互读位置抛错时：带 `when` 的条件这次不记数。以上任何失败都不影响没有 `when` 的条件，它们保持今天的行为。

比较规则：

- 维度：字符串全等。
- 群系：`dimension.getBiome(location).id` 属于 `biome` 数组。
- 高度：用位置的 `y`，含小数，含边界。不取整。方块位置是整数，落在边界上算在内。
- 区域：维度全等，且 `x`、`y`、`z` 各自落在闭区间内。同样不取整。
- 时间：第 2.1 节已确认的区间。
- 群系区块未加载：`getBiome` 抛错时，这次不给要求群系的条件记数，也不向玩家报错。同一次事件里不要求群系的条件仍可记数。
- 天气：第一版不读取。

### 6.2 性能

没有 `when` 的条件不调用 `getTimeOfDay`、`getBiome`、`getWeather`。候选列表上多读一个空字段，相对现在的索引查找可以忽略。

同一次事件内缓存：

- 时间：本事件最多读一次 `world.getTimeOfDay()`，仅当某个仍可能记数的条件写了 `time`。
- 群系：本事件最多读一次 `getBiome`，仅当某个仍可能记数的条件写了 `biome`。多个条件共用这次结果。
- 天气：本事件、本维度最多读一次 `getWeather()`，仅当写了 `weather`。

`getBiome` 在区块未加载时会抛错。抓住异常，这次不记那些要求群系的条件，不记其他错误，不重试。同一事件不再查询第二次。

预计开销：只有维度、高度、区域、时间时，是数次比较加至多一次时间读取，远小于 0.1 毫秒。群系是唯一可能明显的开销，和现在轮询里对 `reach_biome` 的一次 `getBiome` 相同；不设群系就不会发生。

API 版本保持行为包依赖的 `@minecraft/server` `2.4.0`。本规范用到的 `World.getTimeOfDay`、`Dimension.getBiome` 都在该版本中。`Dimension.getWeather` 也在该版本中，但只有确认天气字段之后才调用。

### 6.3 不改变的部分

单人仍写入该玩家的 DP，组队仍按事件发生时的成员关系写入队伍 DP。键名不变。未解锁、已完成、冷却中的条件仍先被排除，再谈 `when`。`when` 不通过时计数不变，`done` 不变。

## 7. 迁移与兼容

`when` 是新的可选字段。旧项目、旧备份和已有存档都没有这个字段，读取时视为未设置。不增加 `schemaVersion`。

没有 `when` 的导出与现在逐字节一致，包括 `quests_config.js`、语言文件和 JSON UI。已有世界的条件计数不因安装新包而清零或重算。

## 8. 测试与游戏内验收清单

单元测试：

- 五种事件条件可以保存合法 `when`；`collect`、`reach_*`、`has_tag`、`scoreboard`、`script_event`、`checkmark` 写上 `when` 被拒绝。
- 空对象视为未设置，导出配置里不出现 `when`。没有 `when` 的样例包 SHA-256 与更新本字段之前一致。
- `height` 只有 `min`、只有 `max`、两者相等均合法；`min > max` 报错。缺了两个数报错。
- `area` 逐轴 `min ≤ max`，违反时定位到 `max`。`dimension` 与 `area.dimensionId` 不一致报错。
- `biome` 空数组、重复 ID、超过 8 个报错。
- 运行时：维度不符不加计数；相符时加一。不抛错。
- 击杀使用受害实体坐标；破坏使用方块坐标；使用物品和交互使用玩家坐标。测试用桩对象摆出不同坐标。
- 同一事件两条件都写了 `biome` 时，`getBiome` 只调用一次。没有任何 `biome` 时零次调用。
- `getBiome` 抛错时，要求群系的条件不加计数，同一次事件里只要求维度的条件仍可加计数。
- 时间边界：12999 算白天，13000 算夜晚；0 算白天，23999 算夜晚。
- 未解锁或已完成的条件即使地点相符也不写 DP。

实机验收：

- [ ] 击杀：只在下界击杀僵尸才计数；主世界击杀同一僵尸不计数。
- [ ] 破坏：只在指定群系破坏目标方块才计数。
- [ ] 放置：只在 Y 闭区间内放置才计数，站在边界方块上放置算数，低一格不算。
- [ ] 使用物品：只在给定区域内使用才计数。蓄力弓在松手时所在区域为准。
- [ ] 交互：只在夜晚与指定生物交互才计数；白天交互不计数。
- [ ] 组合：下界、指定群系、高度和夜晚同时满足才计数；少一项不计数。
- [ ] 未设置发生条件的旧任务，计数和界面与升级前一致。
- [ ] 详情悬停显示第 4 节的中文或英文句子，且不出现新的箱子槽位。

尚未验证、留到实现 PR 的实机项：`getTimeOfDay` 在睡眠跳过夜晚后的取值、`getBiome` 在未加载区块上的具体异常、下界调用 `getWeather` 是否恒为 `Clear`。
