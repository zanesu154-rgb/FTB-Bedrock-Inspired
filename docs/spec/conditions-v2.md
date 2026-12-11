# 条件扩展（v2 草案）

## 1. 目标

增加方块、实体交互、物品使用和位置类条件，并给同时安装的其他附加包提供三个进度入口。以下字段和预算用于规范审核，实现依赖基岩版 API 和实机验证。位置轮询参考 WUPO 的 `fly_to_y`，实体家族计数参考 WUPO 的 `kill_any`。

## 2. 数据结构（Zod 字段与默认值）

根配置使用 `schemaVersion: 2`。延续按 `type` 区分的严格对象，每条仍有必填 `id` 与可选 `textKey`。下表新增字段在各自分支内必填，除非明确标记可选。

| 类型 | 字段 |
| --- | --- |
| `break_block` / `place_block` | `blockId: ResourceId`，`count: 正安全整数` |
| `interact_entity` | `entityId: ResourceId`，`count: 正安全整数` |
| `use_item` | `itemId: ResourceId`，`count: 正安全整数` |
| `reach_height` | 有限数值 `y`，`direction: "above" \| "below"` |
| `reach_area` | `dimensionId: ResourceId`，`min` 与 `max` 各为 3 个有限数值组成的 `[x,y,z]` 元组 |
| `kill` | 保留 `count`，在 `entityId: ResourceId` 和 `family: string` 中二选一，例如 `monster` |
| `script_event` | `eventId: ResourceId`，收到一次有效信号即满足，存档目标计数为 1 |
| `has_tag` | `tag: string`，匹配玩家的标签 |
| `scoreboard` | `objective: string`，`min: 安全整数`，允许 0 和负数 |

编辑器新建计数型条件时数量预填 1。高度默认方向为 `above`，计分板最小值预填 1，目标由作者选择后写入。

## 3. 校验规则

- ID 沿用 v1 资源规则；`family` 接受 1～64 个 ASCII 小写字母、数字、下划线或连字符。实体 ID 与家族同时填或都未填报错，定位到对应的条件字段。
- 高度和区域坐标必须有限。区域逐轴要求 `min ≤ max`，边界包含等号。区域位置只在指定维度判断；高度条件可在当前所在维度满足。
- `tag`、`objective` 去掉首尾空白后须非空，拒绝控制字符，草案暂定最长分别为 64 与 32 字符，最终与目标基岩版 API 核对。计分板目标运行时找不到或玩家无分数时条件未满足。
- `eventId` 精确匹配，建议其他包使用自己的命名空间。运行时拒绝缺失、非法或含多段文字的载荷。配置仍受每任务 6 条条件和 v1 动态属性预算约束。

## 4. 编辑器界面

支持备选目标的资源选择器提供「多选」，新建时默认关闭。第一个选中的资源是主目标，其余写入备选目标，沿用任一匹配和目标轮播规则。详情的编辑菜单可选择任务图标，首个图标为主图标，其余保存在项目备份的 `iconIds` 并用于任务节点轮播，最多 16 帧。已有备选时自动开启多选，关闭前提示仅保留首项，确认选择器后才保存。

沿用条件类型图标、目标选择器、默认摘要和可选自定义显示文字。 已有条件改成不同目标时，编辑器提示作者继续使用原条件 ID 会沿用原进度。表里给出默认详情模板，语言表分别提供中文与英文，找不到目标名时显示 ID。

| 类型 | 选择器与图标 | 详情模板与游戏显示 |
| --- | --- | --- |
| `break_block` | 方块选择器与数量，显示目标方块贴图 | 「破坏 {count} 个 {block}」，目标图标和 `已计数/目标数` |
| `place_block` | 方块选择器与数量，显示目标方块贴图 | 「放置 {count} 个 {block}」，目标图标和计数 |
| `interact_entity` | 实体选择器与数量，优先实体图，回退刷怪蛋或通用图 | 「与 {entity} 交互 {count} 次」，图标和计数 |
| `use_item` | 物品选择器与数量，显示目标物品图 | 「使用 {item} {count} 次」，目标图标和计数 |
| `reach_height` | 数值、高于或低于，使用高度箭头 | 「到达 Y ≥ {y}」或「到达 Y ≤ {y}」，未达成/达成 |
| `reach_area` | 维度、两组坐标，可填写示例值，显示维度代表方块 | 「到达 {dimension} 的 {min} 至 {max}」，显示区域提示和达成状态 |
| `kill` 家族 | ID/家族切换，家族可选常用项或输入合法值，使用铁剑作为家族图 | 「击杀 {count} 个 {family} 家族的实体」，家族名和计数 |
| `script_event` | 事件 ID 输入框，显示信号图标，可复制示例命令 | 「接收信号 {eventId}」，显示等待/已收到 |
| `has_tag` | 标签输入框，显示标签图标 | 「拥有标签 {tag}」，未达成/达成 |
| `scoreboard` | 目标名与最低分数，显示计分板图标 | 「{objective} 分数达到 {min}」，显示最近读取的分数或「暂无分数」，达成后保留勾选 |

红石粉的收集、放置和破坏目标统一用物品栏里的红石粉图标。放置和破坏仍按方块 ID `minecraft:redstone_wire` 计数。
岩浆块使用 `magma_block.png` 的静态立体图，Release 素材不可用时使用随模板附带的同一张图。条件和奖励继续识别基岩版 ID `minecraft:magma`。

## 5. 导出（JSON UI 与脚本）

详情沿用目标图标、计数、状态及提示槽，以上新增类型都是被动目标，不占新增按钮槽。计分板当前值若需要实时刷新，复用详情的进度文字槽；缺分数用本地化提示。导出配置负责写入字段和静态文本，脚本按类型注册所需的事件和索引。模板契约与预览同步，避免多占容器槽。

事件型条件的地点和时间修饰见 [条件修饰：在哪里、什么时候](conditions-when.md)。该文替换本段原先的字段名提案。

## 6. 运行时与存档（DP 键、记录格式）

- 破坏、放置分别监听 `world.afterEvents.playerBreakBlock`、`playerPlaceBlock`，从事件给出的破坏前/放置后方块类型计数。实体交互监听 `playerInteractWithEntity`，排除任务书自己的容器实体。杀敌家族从受害实体的类型家族组件读取；不能读取时该事件的家族条件不记数。
- 即时使用走 `itemUse`，需要完成持续使用的物品走 `itemCompleteUse`。同一次持续使用只计完成事件，取消时不计。实现前核对目标版本的事件顺序与物品分类。
- 外部包以玩家为命令执行来源，脚本内用 `player.runCommand("scriptevent tzgq:signal <eventId>")`；命令中用 `/execute as <玩家> run scriptevent tzgq:signal <eventId>`。例如事件 ID 可以是 `wupo:realm_reached`。订阅脚本事件，只有消息 ID 为 `tzgq:signal` 且执行来源能确认是在线玩家时才记数。`system.sendScriptEvent`、服务器或命令方块等调用如果没有玩家来源会被忽略；外部包须以明确玩家身份执行，不能在消息里指定任意领取者。每个有效信号令匹配且已解锁的任务条件加一，上限 1；达成后重复信号不重复完成。接口面向同世界的可信附加包和命令操作者。
- 高度、区域、玩家标签、计分板按每位在线玩家约每 20 tick 检查一次，轮转摊到各 tick。初始预算每 tick 最多 8 位玩家、64 次条件判断，超过时把剩余检查顺延，避免为了追上计划而作整表扫描。同一玩家在一次检查中复用位置、维度、标签集合和同一计分板目标的查询。只检查已解锁且未完成的相关条件，事件型条件按目标预建索引。超预算、服务低 TPS 或玩家短暂进入区域时允许延迟或漏采样，实机测量后再调整。
- 单人按事件玩家写玩家 DP，组队按事件发生时的有效成员关系写队伍 DP。队伍内任何成员满足条件都可贡献，离队后的事件不记入原队伍；标签和计分板始终读贡献玩家自己的状态，再把达成结果记到所属进度。延用 `tzgq:v1:solo:<campaignId>:<questId>` 和 `tzgq:v1:team:<campaignId>:<teamId>:<questId>`，使用原有的 `conditions[id]={count,done,intent?}`。轮询不变时不写 DP，完成后锁存，计数不超过目标。

## 7. 迁移与兼容

共用流程见 [v2 迁移与兼容](migration-v2.md)。本阶段增加第 2 节的条件分支及其字段，`kill` 新增互斥的 `family` 分支。

## 8. 测试与游戏内验收清单

- [ ] 覆盖 Zod 分支、家族互斥、区域边界、外部载荷拒绝、双语详情与 500 槽预算。
- [ ] 实机分别破坏/放置方块、交互实体、使用即时物品和带蓄力物品，确认只计有效事件。
- [ ] 测试区间边界、跨维度和低 TPS，采样耗时与积压在预算内；用普通玩家和同队不同玩家验证进度归属。
- [ ] 外部包以玩家来源发信号、增减标签、设置正负分数，检查无玩家来源、未解锁和无队伍场景。
- [ ] 用含部分进度的 v1 存档安装升级包，确认条件计数与奖励状态保留。

## 附录：WUPO 对照表

根据 `WUPOV1.8.81.mcaddon` 的 `MS_BP/scripts/config/quest/chapters.js` 中实际出现的 `check.type` 列表，以及 `MS_BP/scripts/systems/quest/questChecker.js` 的判定语义整理。信号由 WUPO 侧以实际达成条件的玩家为来源发送。

| WUPO 的 `check.type` | v2 映射 | 验收行为或 WUPO 发信号时机 |
| --- | --- | --- |
| `kill_any` | `script_event` | 总击杀数达到任务的 `count` 后发送。只有作者明确将任务限为一个实体家族时才改用 `kill{family,count}`；`monster` 与 WUPO 的任意击杀口径不同 |
| `kill_count` | `script_event` | 总击杀计数达到指定阈值时发送 |
| `gongfa_level` | `script_event` | 保存任意功法的历史等级后，满足指定等级时发送 |
| `gongfa_rarity_level` | `script_event` | 保存指定品阶任一功法的历史等级后，满足该品阶和等级时发送；后续升阶仍认可历史达成 |
| `gongfa_all_rarity` | `script_event` | 第八种武器功法达到要求的品阶并记入历史后发送 |
| `gongfa_all_rarity_level` | `script_event` | 第八种武器功法达到要求的品阶和等级并记入历史后发送 |
| `gongfa_breakthrough_naturally` | `script_event` | 自然突破成功且 WUPO 已记下该成功标记后发送 |
| `realm_up` | `script_event` | 写入新境界后达到该任务要求的境界时发送 |
| `survive_night` | `script_event` | WUPO 判断玩家已度过指定夜晚并写入存活标记时发送 |
| `have_elixir` | `script_event` | 写入曾经获得丹药的标记后发送。后来消耗丹药不影响历史条件 |
| `over_kill_diff` | `script_event` | 对符合境界差要求的击杀写入完成标记后发送 |
| `over_kill_with_pressure` | `script_event` | 同时满足威压和指定境界差的击杀被 WUPO 认定后发送 |
| `kill_with_pressure` | `script_event` | 威压击杀专用计数达到要求后发送 |
| `craft_scroll` | `script_event` | 真正合成卷轴且写入合成标记后发送 |
| `use_thove_exp` | `script_event` | 物品实际结算的经验累计达到 `total` 后发送 |
| `fly_to_y` | `reach_height{y,direction:"above"}` | 测试低于 Y 阈值和恰好达到阈值；现有样例为 319 |
| `die_to_boss` | `script_event` | WUPO 确认死亡由首领导致并保存标记后发送；死亡回调若无法作为玩家执行，复活后用其在线玩家对象补发 |
| `goto_dimension` | `reach_dimension{dimensionId}` | 对新进度验证进入下界或末地；若须继承 WUPO 已访问过的历史，改用 `script_event`，在读取或写入对应历史标记后发送 |
| `kill_boss_type` | `kill{entityId,count:1}` | 对新进度验证击杀样例中的监守者。须继承 WUPO 历史击杀标记时改用 `script_event`，在读取或写入对应实体的历史标记后发送 |
| `kill_with_domain` | `script_event` | WUPO 领域击杀计数达到目标后发送 |
| `kill_with_sword_domain` | `script_event` | WUPO 确认剑域击杀指定实体并写标记后发送；样例实体为凋灵 |
| `have_item` | `collect{itemId,count:1,consume:false}` | 玩家背包里有目标物品即可，验证不会被消耗 |
| `kill_elite` | `script_event` | WUPO 计入精英击杀且专用计数达到目标后发送 |
| `kill_void_body` | `script_event` | WUPO 确认指定特殊目标被击杀并写入完成标记后发送 |
| `quiz_done` | `script_event` | 答题任务成功结算并保存完成标记后发送 |
| `enter_upper` | `script_event` | WUPO 确认进入上界并写入访问历史后发送 |
| `enter_inner` | `script_event` | WUPO 确认进入内世界并写入访问历史后发送 |
| `custom` | `script_event` | 样例 `ch7_dialog` 由 WUPO 完成第七章剧情对话并保存标记后发送 |

验收时按任务或「类型＋参数」分配独立的事件 ID，例如 `wupo:realm_up_4`。对仍然成立的 WUPO 历史条件，在收到任务解锁通知或下一次主动检查时以玩家为来源补发。验证未解锁时先发的信号会被忽略、解锁后的补发可达成、重复发送不再次完成、不同阈值不串进度。
