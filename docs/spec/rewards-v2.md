# 奖励扩展（v2 草案）

## 1. 目标

在现有 `item`、`xp` 奖励的基础上，新增四种高常用奖励类型，满足整合包与大型冒险地图对指令发放、战利品表、随机抽奖池与多选一奖励的需求：

- **`command`**：以领取玩家为执行者运行一条指令（`@s` 指代领取者）。
- **`loot_table`**：向领取玩家发放行为包内指定战利品表的掉落物。
- **`random`**：按权重从候选池中随机抽取 1 项发放，并保证失败重试时不重抽。
- **`choice`**：让玩家在 2～4 项奖励中手动任选 1 项领取，选定后不可更改。

本规范沿用 `schemaVersion: 2` 与现有 v1 动态属性存储格式，仅新增可选奖励分支，不破坏已有配置和存档。

---

## 2. 数据结构（Zod 字段与默认值）

根配置保持 `schemaVersion: 2`。奖励分为**基础叶子奖励**（`leafReward`）与**复合奖励**（`random`、`choice`）。复合奖励内部只允许包含基础叶子奖励，**禁止嵌套 `random` 或 `choice`**。

每条顶层奖励仍有必填 `id: ConfigId`；子奖励（`pool[i].reward`、`options[i]`）不需要独立的 `id`，由父奖励的序号定位。

### 2.1 基础叶子奖励（`leafReward`）

| 类型 | 字段 | 说明与默认值 |
| --- | --- | --- |
| `item`（已有） | `itemId: ResourceId`，`count: 正安全整数或 "a-b"`，`textKey?: LangKey` | 发放固定数量或区间内的随机数量 |
| `xp`（已有） | `amount: 正安全整数`，`unit: "points" \| "levels"`，`textKey?: LangKey` | 发放经验点数或等级 |
| `command`（新增） | `command: string`，`textKey: LangKey`（**必填**），`icon?: string` | 命令正文不适合直接展示给玩家，因此 `textKey` 必填；`icon` 缺省时使用 `minecraft:command_block` |
| `loot_table`（新增） | `table: string`，`textKey?: LangKey`，`icon?: string` | 战利品表路径（实测确认基岩版 `/loot` 路径为相对 `loot_tables/` 目录、不带 `.json` 的形式，如 `chests/simple_dungeon`；带前缀或 `.json` 无效）；`icon` 缺省时使用 `minecraft:chest` |

### 2.2 复合奖励（顶层专属）

| 类型 | 字段 | 说明与默认值 |
| --- | --- | --- |
| `random`（新增） | `pool: Array<{ reward: LeafReward, weight: 正安全整数 }>`（1～8 项），`textKey?: LangKey`，`icon?: string` | 按 `weight` 加权抽取 1 项；`icon` 缺省时使用原版 `textures/ui/random_dice`，右下角角标固定显示 `"?"` |
| `choice`（新增） | `options: Array<LeafReward>`（2～4 项），`textKey?: LangKey`，`icon?: string` | 玩家手动选择 1 项领取；`icon` 缺省时使用原版 `textures/ui/icon_blackfriday`（魔法箱子，可自定义图标） |

### 2.3 编辑器新建默认值

- `command`：`command: ""`（需作者填写），自动生成或提示填写 `textKey`，默认图标 `minecraft:command_block`。
- `loot_table`：`table: "chests/simple_dungeon"`。
- `random`：`pool` 预填 2 项（权重均为 `1`，默认 `item`）。
- `choice`：`options` 预填 2 项（默认 `item`）。

### 2.4 序列化形式（`quests_config.js`）

`canonReward` 按各分支严格输出上述字段；省略未设置的 `textKey` 与 `icon`。
- `command`：导出时去掉首尾空白（若以 `/` 开头则规范去掉前导 `/` 以匹配 `player.runCommand` 约定）。
- `loot_table`：实测确认基岩版 `/loot` 路径必须为相对 `loot_tables/` 且不带 `.json` 的形式（如 `chests/simple_dungeon`，带 `loot_tables/` 前缀或 `.json` 后缀均无效）。编辑器接受 `"loot_tables/chests/x"`、`"chests/x"`、`"chests/x.json"` 三种输入，导出时统一规范化为 `"chests/x"`。

---

## 3. 校验规则

- **每任务上限**：仍受每任务最多 12 条顶层奖励（`DETAIL_LIMIT = 12`，见 [twelve-entries.md](twelve-entries.md)）与 v1 动态属性 8 KiB 预算约束。
- **物品数量**：直接奖励、自选选项和随机池中的物品共用「数量」一栏。支持固定数量（如 `3`）或闭区间（如 `2-6`）。两端必须为正安全整数，且下限不大于上限。编辑器将区间规范化为无空格的 `a-b` 字符串，固定数量仍保存为数字。错误定位到对应奖励的 `count`。
- **`command`**：
  - `command` 去掉首尾空白后不能为空，拒绝控制字符（`[\u0000-\u001f\u007f]`），长度上限 **512 字符**；错误定位到 `rewards.<index>.command`（子奖励定位到对应 `pool.<j>` / `options.<j>`）。
  - `textKey` 必填且非空（且在 `en_US` 中有非空文案）；缺失时报错定位到 `rewards.<index>.textKey`。
  - 编辑器发出**信息/警告提示**（不阻断导出）：提示作者指令将以领取玩家身份执行，请确认命令安全无副作用。
- **`loot_table`**：
  - 去掉首尾空白后，允许可选的 `loot_tables/` 前缀和 `.json` 后缀；剥离规范化后长度须为 1～128 且符合字符集 `^[a-z0-9_./-]+$`，禁止 `..`、禁止前导 `/`、禁止引号与控制字符。错误定位到 `rewards.<index>.table`。
- **`random`**：
  - `pool` 长度必须为 **1～8**（超过 8 或为空报错，定位到 `rewards.<index>.pool`）。
  - 每项 `weight` 必须是有限正安全整数（`≥ 1`），且总权重不超过 `Number.MAX_SAFE_INTEGER`。
  - 子项 `reward.type` 只能为 `item`、`xp`、`command`、`loot_table`，嵌套 `random` 或 `choice` 直接报错。
- **`choice`**：
  - `options` 长度必须为 **2～4**（少于 2 或超过 4 报错，定位到 `rewards.<index>.options`）。
  - 子项 `type` 只能为 `item`、`xp`、`command`、`loot_table`，禁止嵌套。
- **自定义图标 `icon`**：若填写，沿用任务节点图标校验规则（内置图标、上传 PNG 或 `VANILLA_ICONS`）。

---

## 4. 编辑器界面

### 4.1 奖励类型选择器与图标

| 类型 | 默认图标 | 详情右下角角标 | 默认摘要（中 / 英） |
| --- | --- | --- | --- |
| `command` | `minecraft:command_block`（可自定义） | 无 | 使用必填 `textKey` 文案（编辑器卡片副标题预览命令原文） |
| `loot_table` | `minecraft:chest`（原版箱子物品图，可自定义） | 无 | 「战利品表 {table}」 / `Loot table {table}` |
| `random` | 原版 `textures/ui/random_dice`（骰子，可自定义） | `"?"` | 「随机奖励（{n} 选 1）」 / `Random reward (1 of {n})` |
| `choice` | 原版 `textures/ui/icon_blackfriday`（魔法箱子，可自定义） | 无（可选显示选项数或省略） | 「自选奖励（{n} 选 1）」 / `Choose 1 of {n}` |

> 注：`textures/ui/icon_blackfriday` 与 `textures/ui/random_dice` 已在 `Mojang/bedrock-samples/resource_pack/textures/ui/` 核对存在；`minecraft:chest` 已在 `VANILLA_ICONS` 中（`textures/blocks/chest_front`）。原版 `textures/ui/` 图标导出时不复制进 `Quests_RP`，直接引用原版路径；编辑器预览副本放 `public/skin/vanilla/` 并登记在 `NOTICE.md`（若引入）。

### 4.2 表单控件

- **`command`**：
  - 文本输入框（命令正文，提示“使用 `@s` 指代领取玩家，无需前导 `/`”）。
  - 醒目安全提示条：“指令由任务包作者编写，将以领取者身份执行，请勿填入破坏性或不可信命令。”
  - 必填「显示文字」输入框（对应 `textKey`）与可选自定义图标选择器。
- **`loot_table`**：
  - 战利品表路径输入框（placeholder：`chests/simple_dungeon`，提示支持 `chests/x`、`loot_tables/chests/x`、`chests/x.json` 并在导出时自动规范化），可选「显示文字」与自定义图标。
- **`random`**：
  - 候选池子列表（支持新增、删除、上移/下移，上限 8 项）：每项内嵌基础奖励编辑器（仅限 `item`/`xp`/`command`/`loot_table`）+ 整数「权重」输入框，旁边实时显示归一化概率百分比（如 `25%`）。
- **`choice`**：
  - 选项子列表（2～4 项，支持新增、删除、排序）：每项内嵌基础奖励编辑器（同上）。
- **详情提示框与预览**：
  - `random` 悬停提示第一行显示标题（自定义文案或默认「随机奖励」），可在提示文案中概括或注明抽取池项数；`choice` 悬停提示标明「点击选择一项奖励」 / `Click to choose a reward`。
  - 编辑器包内预览同步渲染对应图标、`random` 右下角 `"?"` 角标以及双语提示文案。

---

## 5. 导出（JSON UI 与脚本）

物品角标和默认描述显示配置的区间。随机奖励的骰子继续显示问号，播放抽奖动画后在中奖物品上显示对应区间。

### 5.1 详情面板与 `choice` 选项面板（槽位预算零增长）

现有详情面板固定占用 **`DETAIL_SLOTS = 37`** 格（`d + 0`～`d + 36`），其中：
- `d + 4`：状态/确认对话框门控槽（当前支持 `|locked|`、`|active|`、`|claimable|`、`|complete|`、`|cooldown|`、`|confirm|claim|`、`|confirm|consume|`）。
- `d + 23..28`：6 个奖励点击按钮槽。
- `d + 29`：确认弹窗「确认」按钮槽；`d + 30`：确认弹窗「取消/返回」按钮槽。

**`choice` 选项面板复用现有详情静态槽位，不增加 `DETAIL_SLOTS`（仍为 37 格），对 500 槽上限零额外开销：**

- 玩家在详情页点击第 `r` 个（`choice` 类型）奖励按钮后，运行时在 `d + 4` 写入门控标记 `|choice:${r}|`（替代普通奖励的 `|confirm|claim|`），并复用以下已有槽位：
  - **2～4 个选项点击按钮**：复用 `d + 23`～`d + 26`（打开选项面板时，底层奖励面板被 `choice_overlay` 遮罩覆盖，这 4 个按钮槽专供选项 0～3 使用）。
  - **返回按钮**：复用 `d + 30`（与现有取消/返回一致）。
- 导出阶段在 `questDetailUi` 中，仅为**实际包含 `choice` 奖励的任务**生成 `choice_dialog_${r}` 控件（门控 `hasTag("|choice:" + r + "|")` 绑 `d + 4`，不含 `" or "` 表达式）：
  - 居中模态弹窗（图层 `layer: 12`，同 `confirmation` 弹窗，符合 `v1-baseline.md` 图层表）：遮罩 + 背景框 + 标题「选择一项奖励」+ 2～4 个选项图标与 `tooltipButton`（绑定 `d + 23 + k`，显示对应子奖励图标、数量角标与悬停名称）+ 返回按钮（`d + 30`）。
  - 槽位预算分析：每页仍严格占用 `actions + edges + DETAIL_SLOTS(37)` 槽；500 槽容器预算与 `CHEST_UI_WARNING_BYTES` 校验规则完全不变，仅增加含 `choice` 任务的 JSON UI 控件体积（每个选项面板约 3～5 KB，受现有 1 MiB 体积告警监控）。

### 5.2 导出语言键（中英双语）

新增内置语言键（写入 `en_US.lang` / `zh_CN.lang`）：
- `tzgq.ui.loot_table`：`Loot table: %1` / `战利品表：%1`
- `tzgq.ui.random_reward`：`Random reward (1 of %1)` / `随机奖励（%1 选 1）`
- `tzgq.ui.choice_reward`：`Choose 1 of %1 rewards` / `自选奖励（%1 选 1）`
- `tzgq.ui.choice_prompt`：`Choose one reward` / `请选择一项奖励`
- `tzgq.ui.detail_click_choose`：`Click to choose` / `点击选择`
- `tzgq.ui.reward_got`：`Received: %1` / `获得：%1`

### 5.3 脚本与原版贴图

- 原版 UI 贴图 `textures/ui/icon_blackfriday` 和 `textures/ui/random_dice` 直接由 JSON UI 引用，**不打包进 `Quests_RP`**（与 PR #45 原版图标约定一致）。
- `rewards/index.js` 扩展 `claimReward`、`autoClaim`、`claimChapter` 以支持 4 种新奖励类型与 `pick` / `choice` 事务状态。

---

## 6. 运行时与存档（DP 键、记录格式与安全）

确定要发放的物品后，在领取事务内从闭区间等概率抽取一个整数。此规则也适用于自动领奖、章节批量领取和悬赏。背包存放与溢出掉落使用抽出的数量，自选和随机奖励的领取提示也显示实际数量。沿用现有领取记录和防重复发放机制。

### 6.1 DP 键与记录格式

沿用现有键名 `tzgq:v1:solo:<campaignId>:<questId>` 与 `tzgq:v1:team:<campaignId>:<teamId>:<questId>`。

`record.rewards[rewardId]` 扩展可选整数下标字段 `pick`（用于 `random`）和 `choice`（用于 `choice`）：

```json
{
  "state": "pending",
  "player": "-1234567890",
  "at": 1733560000000,
  "pick": 2
}
```

领取完成后写入：

```json
{
  "state": "claimed",
  "pick": 2
}
```

（`choice` 奖励对应记录 `choice: 0..3`；普通 `item`/`xp`/`command`/`loot_table` 维持原有 `{ state: "claimed" }`。）`recordValid` 允许 `pick` 与 `choice` 为可选非负安全整数。

### 6.2 各类型领取事务与幂等语义

1. **`item` / `xp`（物品溢出掉落）**：
   - `item` 奖励先尽量放进玩家背包（补满同类堆叠、填入空位）；放不下的剩余部分通过 `player.dimension.spawnItem` 生成在玩家脚下（`y + 0.5`），并发送 `tzgq.ui.overflow_dropped` 提示（`背包已满，%1 个物品已掉落在脚下` / `Inventory full: %1 item(s) dropped at your feet`）。
   - 因此 `item` 奖励不再返回 `"full"`；`pending` 表示发放过程中出错、结果不明，不自动重试。
   - `xp` 奖励沿用 `pending → 发放 → claimed`。
2. **`command` 与 `loot_table`（不可回读型——先写后发，不重试）**：
   - 实测确认背包满时 `/loot give` 会直接丢失多余物品，因此 `loot_table` 改用 `loot spawn ~ ~ ~ loot "<table>"` 在玩家脚下生成掉落物（有空位时自动拾取，背包满时留在地面不丢失），不使用 `/loot give`。实测确认 `loot spawn ~ ~ ~` 生成的战利品掉落物具有归属保护，其他玩家无法捡走。
   - `player.runCommand(...)` 和 `loot spawn` 的执行结果无法可靠回读。
   - 事务顺序：**先在同一事务内将 `record.rewards[id]` 写入 `{ state: "claimed" }`（并视需要写入 `claimedAt`）并落盘 DP，再执行命令**：
     - `command`：`player.runCommand(reward.command)`
     - `loot_table`：`player.runCommand(\`loot spawn ~ ~ ~ loot "${reward.table}"\`)`
   - 若执行抛错或返回失败，**仅记录服务端 `console.warn` 日志，不回滚状态、不自动重试**，从根源上避免任何重复发放风险。
3. **`random`（先抽签落盘，再按子奖励发放）**：
   - 在领取事务内，若 `record.rewards[id]` 已存在（`claimed` 或 `pending`），直接返回其状态、不重试；否则按 `pool[i].weight` 加权随机抽出下标 `pick`（`0 <= pick < pool.length`），先写 `pending` 和 `pick`（`{ state: "pending", player: player.id, at: Date.now(), pick }`）并落盘 DP，再发放子奖励：
     - 若抽中 `item`/`xp`：发放子奖励，成功后写 `{ state: "claimed", pick }`；发放出错时保持 `pending`，不重试。
     - 若抽中 `command`/`loot_table`：先改为 `{ state: "claimed", pick }` 落盘，再执行命令（不重试）。
   - **领取成功反馈**：发放成功后，向领取玩家本人发送一条聊天提示（`tzgq.ui.reward_got`，即「获得：%1」 / `Received: %1`），`%1` 为实际发放子奖励的本地化名称与数量；**组队模式下只提示领取者本人**。
   - **可重复任务**：冷却结束进入下一轮（`rollRepeatable` 清空 `record.rewards`）后，新的一轮会重新抽签。
4. **`choice`（玩家选定后锁定，不可更改）**：
   - 玩家点击详情页的 `choice` 奖励按钮 → 打开 `choice_dialog` 选项面板（此时不写存档）。
   - 玩家点击选项 `k`（`0 <= k < options.length`）→ 事务检查若已存在 `claimed` 或 `pending` 则直接返回其状态、不重试；否则写入 `{ state: "pending", player: player.id, at: Date.now(), choice: k }` 并落盘，**选定后不可再改选其他项**。
   - 随后按 `options[k]` 执行与 `random` 相同的子奖励发放逻辑（`item`/`xp` 发放成功后写 `claimed`，出错保持 `pending` 不重试；`command`/`loot_table` 先落盘 `claimed` 再执行）。
   - **领取成功反馈**：发放成功后，同样向领取玩家本人发送一条 `tzgq.ui.reward_got` 聊天提示，内容为所选子奖励的名称与数量；**组队模式下只提示领取者本人**。
   - 若玩家点击选项面板的「返回」，关闭面板不写存档，保留未领取状态。

### 6.3 组队、自动领奖与批量领取交互

| 场景 | `item` / `xp` | `command` / `loot_table` | `random` | `choice` |
| --- | --- | --- | --- | --- |
| **单人手动领取** | 正常发放 | 先落盘后以玩家执行 | 先抽签落盘再发放，聊天提示结果 | 打开选项面板手动选 1 项，聊天提示结果 |
| **组队手动领取** | 首位领取者获得，全队记已领 | 首位领取者为 `@s` 执行，全队记已领 | 首位领取者抽签并获得（仅提示本人），全队记已领 | 首位选定的队员选定并获得（仅提示本人），全队记已领；并发点击受 `transact` 锁与 `revision` 保护 |
| **自动领奖（`autoClaim`）** | 完成瞬间自动发放 | 完成瞬间以触发玩家为 `@s` 自动执行 | 完成瞬间自动抽签发放并提示触发者 | **跳过**（不自动帮玩家选，留待玩家打开详情手动选择；任务保持 `claimable` 状态） |
| **章节批量领取（`claimChapter`）** | 自动领取 | 自动执行 | 自动抽签领取并提示领取者 | **跳过**（保留在对应任务详情中由玩家手动选择；批量提示可说明仍有需手动选择的奖励） |

### 6.4 安全说明

- `command` 由任务包作者编写并打包进 `.mcaddon`，与行为包脚本同属可信作者内容，不开放给普通玩家运行时输入。
- 编辑器在 `command` 表单显示明确风险提示；校验层禁止空命令、控制字符与超长命令（> 512 字符）。
- `loot_table` 路径校验禁止引号与路径穿越字符，规范化后拼接进 `loot spawn ~ ~ ~ loot "..."` 保证安全。

---

## 7. 迁移与兼容

- **编辑器项目与备份**：`schemaVersion` 保持 `2`，仅在 `reward` 联合类型中新增 4 个可选分支；旧项目和旧备份无需迁移即可直接打开和导出。
- **新导出包与已有游戏存档**：
  - 旧存档中的 `record.rewards[id]`（仅含 `{ state: "claimed" }` 或 `{ state: "pending", player, at }`）完全符合扩展后的 `recordValid`。
  - 仅使用 `item`/`xp` 的任务不会生成 `choice_dialog` 控件，也不改变其现有槽位与行为。

---

## 8. 测试与游戏内验收清单

### 8.1 自动化测试

- [ ] **Zod 与校验**：覆盖 `command`（缺 `textKey`、空命令、超 512 字符、控制字符）、`loot_table`（`loot_tables/chests/x`、`chests/x`、`chests/x.json` 三种合法输入与规范化导出，以及非法字符、`..` 反例）、`random`（空池、>8 项、非正权重、嵌套 `random`/`choice`）、`choice`（<2 项、>4 项、嵌套）的正反例。
- [ ] **导出与槽位预算**：`loot_table` 默认图标为 `minecraft:chest`，`random` 为 `textures/ui/random_dice` 且右下角显示 `"?"`，`choice` 为 `textures/ui/icon_blackfriday`；`choice` 复用详情已有槽位，`DETAIL_SLOTS` 保持 37；生成的 JSON UI 不含 `" or "`；原版图标 `textures/ui/icon_blackfriday` 和 `textures/ui/random_dice` 不被复制进 `Quests_RP`。
- [ ] **运行时事务**：
  - `item` 背包满时剩余物品掉落脚下（`y + 0.5`）并发送 `tzgq.ui.overflow_dropped`，永不返回 `"full"`；`pending` 状态的 `item` 奖励再次 `claim` 返回 `"pending"`、不重新发放，详情不生成领取按钮。
  - `random` 先写 `pending + pick` 再发放子奖励，成功后写 `claimed`；发放出错时保持 `pending`，再次 `claim` 返回 `"pending"` 且不重新发放、详情不生成领取按钮；可重复任务下一轮重置后重新抽；领取成功向领取者发送 `tzgq.ui.reward_got` 聊天提示（组队只提示本人）。
  - `choice` 选定后锁定 `choice` 下标不可更改；发放出错时保持 `pending` 不重试；领取成功向领取者发送 `tzgq.ui.reward_got` 聊天提示（组队只提示本人）；在 `autoClaim` 与 `claimChapter` 中自动跳过。
  - `command` 与 `loot_table` 先写入 `claimed` 再调用 `player.runCommand`；模拟命令抛错时记录日志且不回滚、不重复执行。
  - 组队模式下首位领取者生效，其余队员看到已领取。

### 8.2 基岩版实机验收清单

- [ ] `item` 奖励：填满背包后领取，剩余物品掉落在玩家脚下（`y + 0.5`）并收到溢出掉落提示，奖励标记已领取。
- [ ] `command` 奖励：`/give @s diamond 1` 或 `/effect @s speed 30 1` 正确作用于领取玩家自身，详情显示自定义 `textKey` 文本而非命令原文。
- [ ] `loot_table` 奖励：配置 `chests/simple_dungeon`（或带 `loot_tables/`、`.json` 的输入），详情图标显示原版箱子（`minecraft:chest`），点击领取后在脚下生成战利品掉落物（背包满也不丢物品）。
- [ ] `random` 奖励：详情图标显示原版骰子（`random_dice`）与右下角 `"?"`；领取后聊天栏收到「获得：<子奖励名与数量>」提示；可重复任务冷却后下一轮可重新抽取。
- [ ] `choice` 奖励：详情图标显示原版魔法箱子（`icon_blackfriday`）；点击打开选项面板（2～4 项 + 返回），点返回不领奖，选定一项后发放对应奖励、聊天栏收到「获得：<子奖励名与数量>」提示且不能再改；测试自动领奖与章节一键领取时会跳过 `choice` 奖励。
- [ ] 组队模式下一人领取 `command` / `loot_table` / `random` / `choice` 后，队友界面同步变为已领取且无法二次领取；`random` / `choice` 的获得提示仅发给领取者本人。
