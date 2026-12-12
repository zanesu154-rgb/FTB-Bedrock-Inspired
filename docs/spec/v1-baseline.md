# v1 协议基线

本文记录 PR #34 合并后的现行协议。配置以 Zod 和校验器为准，游戏行为以生成器和行为包模板为准。

## 配置结构和标识符

以下结构均为严格对象，额外字段会被 Zod 拒绝。可选字段的运行时或编辑器默认值与 Zod 本身的解析行为分开描述。[配置定义](../../src/schema/quest.ts)

| 层级 | 字段 |
| --- | --- |
| 根 | `schemaVersion: 1`，`campaigns` 至少一项 |
| 战役 | `id`、`titleKey`、`progressMode: "solo" \| "team"`、至少一项 `chapters`、`quests` 数组 |
| 章节 | `id`、`titleKey`、`icon`、正安全整数 `order`、至少一项 `pages`、可选 `branch: "main" \| "side"`。章节分组是编辑器信息，导出脚本省略 |
| 页面 | `id`、正安全整数 `width` / `height`、可选 `edges`。连线含 `from`、`to`、可选 `waypoints: {x,y}[]` 和 `route`（`tree`、`diagonal`、`angled`、`orthogonal`、`manual`） |
| 任务 | `id`、`chapterId`、`pageId`、数值 `x` / `y`、`titleKey`、`descriptionKey`、`icon`、`deps`、`conditions`、`rewards`。可选 `frameSize` 为 16～96 的整数，可选 `shape` 默认按圆形绘制，旧星形和里程碑映射到菱形。可选 `depMode: "all" \| "any"` 缺省为 `all`，无依赖时可解锁 |

配置 ID 为 1～32 个 ASCII 小写字母、数字或下划线。资源 ID 为带命名空间的 `^[a-z0-9_]+:[a-z0-9_./]+$`，最多 128 字符。语言键匹配 `^[a-z0-9_.]+$`。战役 ID 在项目内唯一，章节与任务 ID 各自在所属战役内唯一，页面 ID 在章节内唯一，条件与奖励 ID 各自在所属任务内唯一。同战役依赖须引用有效任务且无环。[配置定义](../../src/schema/quest.ts) · [限制常量](../../src/schema/limits.ts) · [校验器](../../src/schema/validate.ts)

导出的 `quests_config.js` 对章节按 `order` 排序，补齐有效的任务形状和依赖模式，省略 `branch`、`frameSize` 与连线 `route`；布局生成器直接从编辑器配置生成实际节点和连线外观。[配置脚本生成](../../src/export/configJs.ts) · [布局生成](../../src/export/layout.ts)

编辑器的图标选择器列出可加载的全部物品和方块贴图，合并内置素材和项目导入的图标。支持按物品 ID、中英文名称搜索。导出只打包项目实际引用且需要随包携带的图标。

导入主包时，使用自定义几何体的方块会按默认状态生成 64×64 缩略图。显式物品图标优先，其次使用 `minecraft:item_visual` 的几何体和材质，再尝试方块自身模型。缩略图按模型骨骼、立方体 UV 和材质采样，复杂状态表达式沿用基础外观。导入过的项目可重新导入同一主包以刷新静态缩略图。

## 条件和奖励

所有条目用 `type` 区分，带 `id` 和可选 `textKey`。数量、经验均为正安全整数。每项任务的详情区最多容纳 6 个条件和 6 个奖励。[配置定义](../../src/schema/quest.ts) · [详情生成器](../../src/export/detailUi.ts) · [条件运行时](../../public/template/Quests_BP/scripts/conditions/index.js)

| 类别 | 类型 | 字段与行为 |
| --- | --- | --- |
| 条件 | `collect` | `itemId,count,consume?`。缺省按不消耗处理，消耗型由玩家提交 |
| 条件 | `kill` | `entityId,count`，按被击杀的实体 ID 计数 |
| 条件 | `reach_dimension` | `dimensionId` |
| 条件 | `reach_biome` | `biomeId,dimensionId?`，可限定维度 |
| 条件 | `checkmark` | 由玩家在详情中手动勾选 |
| 奖励 | `item` | `itemId,count` |
| 奖励 | `xp` | `amount,unit`，单位为 `points` 或 `levels` |

## 动态属性和存档

| 记录 | 持有者 | 键 |
| --- | --- | --- |
| 单人任务进度 | 玩家 | `tzgq:v1:solo:<campaignId>:<questId>` |
| 队伍任务进度 | 世界 | `tzgq:v1:team:<campaignId>:<teamId>:<questId>` |
| 战役进度模式 | 世界 | `tzgq:v1:campaign:<campaignId>` |
| 玩家队伍归属 | 玩家 | `tzgq:v1:membership:<campaignId>` |
| 队伍资料及序号 | 世界 | `tzgq:v1:team_meta:<campaignId>:<teamId>` 和 `tzgq:v1:team_counter:<campaignId>` |

编辑器按 64 个字符预算校验任务进度键。单人键固定部分占 14 字符，战役 ID 与任务 ID 合计最多 50；组队按 `team_999999` 估算，固定部分占 26 字符，合计最多 38。每个 ID 还受 32 字符上限约束。64 是代码中的未实测预算；运行时的队伍序号可超过 6 位，估算不会自动反映这种增长。单条动态属性的 JSON 值有独立的 **8192 UTF-8 字节**上限。[键预算](../../src/schema/propertyKeys.ts) · [限制说明](../../src/schema/limits.ts) · [组队实现](../../public/template/Quests_BP/scripts/team/index.js)

任务记录最初为 `{version:1,revision:0,complete:false,conditions:{},rewards:{}}`。条件按 ID 存 `{count,done,intent?}`，缺项视为 `{count:0,done:false}`；消耗提交的待处理意图为 `{state:"pending",player,at}`。奖励按 ID 保存待处理意图或 `{state:"claimed",...}`。保存前递增 `revision`，同进度归属和任务键的同步事务互斥。已保存的单人和组队模式不匹配时要求迁移。无队伍的玩家没有组队战役进度归属。损坏、版本不兼容或超长的进度记录会报错。[进度记录](../../public/template/Quests_BP/scripts/progress/store.js) · [奖励事务](../../public/template/Quests_BP/scripts/rewards/index.js)

## 箱子界面协议

- 使用 `container_items`。槽 0 的 `nameTag` 经 `#hover_text` 传递当前 `page:<layoutId>`。详情追加 `|detail:<id>|panel:01||overlay|`。弹窗追加具体标签（`|modal:campaign|`、`|modal:claim_all|`、`|modal:list:<campaignId>:<chapterId>|`、`|modal:no_team|`）和 `|overlay|`，关闭时恢复下层标记。
- 图页从槽 1 排动作，同页连线槽随后。全局详情从最大图页占用末尾开始，保留 38 槽（含左右导航箭头槽 3 与 37），弹窗再保留 11 槽（列表 8 行和底栏 3 槽）。容器总预算 500 槽，图页、详情、弹窗共用。动作下标加 1 是图页 `collection_index`。
- 数据槽用 `tzgq:quest_book_button` 数量 1，动作槽用同物品数量 2。按钮把菜单选择映射到 `button.container_auto_place`。轮询发现动作槽为空、物品 ID 改变或数量不再等于 2 时，清理临时按钮并触发动作。详情和弹窗优先于图页处理。
- `QUEST_STATES` 为 `locked`、`active`、`claimable`、`complete`。图页任务槽当前传节点框贴图路径；`claimable` 和 `complete` 的贴图后缀同时驱动角标。依赖按记录 `complete` 判定，已完成但仍有奖励待领的任务也满足依赖。连线独立使用 `locked/active/complete` 贴图。

[槽位生成](../../src/export/layout.ts) · [契约常量](../../src/export/contract.ts) · [箱子运行时](../../public/template/Quests_BP/scripts/ui/chest.js) · [图页槽位](../../public/template/Quests_BP/scripts/ui/chestSlots.js) · [详情槽位](../../public/template/Quests_BP/scripts/ui/chestDetail.js)

## JSON UI 的硬性规则

- 绑定表达式禁止 ` or `。状态标签用减去字符串并比较的模式检测，例如 `(not ((#hover_text - '|overlay|') = #hover_text))`。需要组合时用经过实机验证的嵌套表达式或分层控件。`page_layer` 和滚动内容的任务集合祖先保留各任务原有格子绑定，避免继承别的 `collection_index`。
- 弹窗和详情使用 Adrift 式遮罩。全屏 `input_panel` 作为首个子控件，设置 `consume_hover_events: true`，内含 `textures/ui/Black`；BTB 透明度 0.6，其余 0.7。滚动视口四周另有用于拦截的透明 `input_panel`。
- `input_panel` 只能挡住点击和悬停，挡不住滚轮和拖动；盖在滚动区上的遮罩（详情/确认/自选/书本弹窗遮罩、BTB 抽屉拦截层、滚动视口四周拦截层）必须内置一个铺满全屏的空 `scroll_view`（`layer` 低于各自弹窗/面板内容，含 `touch_mode: "$touch"` 与 `button.scrollbar_touch` 映射）。
- 实机已确认两条多包 HUD 冲突硬规律：（1）**同一控件上只有一条 `#visible` 绑定生效**，多包对同一控件追加不同 `#visible` 规则不能逻辑与叠加；（2）**多包整段重写同一原版控件时，后加载的资源包会完整覆盖前者**。因此 BTB 自带弹窗不触碰 `chat_grid_item` / `chat_screen.json`，统一采用标题通道与 **`CUSTOMHUD:` 共享约定**：仅通过 `modifications`（`insert_back` 到 `bindings`）在 `hud_title_text/title_frame`、`title_frame/title`、`title_frame/title_background`、`subtitle_frame`、`subtitle_frame/subtitle`、`subtitle_frame/subtitle_background` 6 个控件上注入逐字一致的隐藏表达式 `(not (('%.10s' * #hud_title_text_string) = 'CUSTOMHUD:'))`；锁存必须使用全局绑定改名 `{ "binding_name": "#hud_title_text_string", "binding_name_override": "#tzgq_toast_title", "binding_condition": "visibility_changed" }`（`binding_type: "view"` + `visibility_changed` 实测无效）；发送标题前后遵守 `customhud:busy` 跨包约定。
- **【硬规则】JSON UI 表达式中，以数字开头的字符串会被当作数字处理，截取（`'%.Ns' *`）或相减（`-`）后的中间值必须以非数字字符开头。**否则转换失败变成空值，后续绑定全部为空（实测：旧协议槽位 `"0:0001textures/…"` 减去前缀后以数字开头，BODY/ID/ICON 全空）。BTB 协议因此使用字母槽位标记 `A`～`E`、任务编号 `q0001`（`q`+4 位数字）、语言键 `tzgq.toast.q0001`；图标路径以 `textures/` 开头不受影响。WUPO 适配器（`toast.` + 贴图路径 + 正文）与 BA 适配器（`CUSTOMHUD:ba_toast:` + 状态 + 类别 + 标题键 + 图标路径）发出的字段均以字母开头，不受此规则影响。
- **标题长度与槽位数上限**：原始标题实测 **800 字符可传输**（450/600/800 字符测试标题末尾均可读取，调试包 `/scriptevent tzgq:debug_title`），但标题内**第 6 个及以后的槽位（状态字母位置超过约 400～500 字符）实测出现解析和动画失效**（第 6 槽显示 `"tzgq.toast."` 占位不消失，第 7/8 槽位置与滑出异常），原因未验证（可能与 `'%.Ns'` 截取在长偏移下失效有关）。BTB 协议的槽位数上限定为 **5**（可配置 1～5，默认 5，总长 `24 + 5 × 71 = 379` 字符），超出并发数的任务依次排队。
- 游戏图页只支持纵向滚动，超高页用 `common.scrolling_panel`。手机画布扣除皮肤边框后，有效宽度在默认皮肤为 358、BTB 为 354 GUI 单位。电脑端书本宽度最多长到 `DESKTOP_MAX_CANVAS`（512×292）。依据是 2026-12-09 的实机标尺测试：每隔 50 GUI 单位放一个节点，2487×1451 像素的窗口里 50 单位约 194.5 像素（约 3.89 像素/单位），整屏约 639×373 GUI 单位；基岩版默认界面缩放下 16:9 屏幕约为 640×360 GUI 单位（1280/2、1920/3、2560/4）。扣掉默认皮肤外框（`BOOK_EXTRA_WIDTH` 111 + `SCREEN_PADDING` 16，高度为 `BOOK_EXTRA_HEIGHT` 52 + 16）后得到 640−127=513（取 512，与“横向宽页 512×200”预设一致）和 360−68=292。BTB 外框更窄（书本宽 + 26），默认皮肤是更紧的上限。调大界面缩放后可见范围会更小，这个上限以默认界面缩放为准。书本锚在屏幕中心，超出屏幕的部分左右对称地被裁掉（实测 1300 宽的页面只能看到 x≈330～970）。警戒线固定在该视口上（再扣皮肤边框），不随页面变大；页面可以画出警戒线，书本宽度到上限为止。超出部分导出给出 `layout.canvas` 警告。校验按节点框与手动拐点的内容边界计算，右边界超出手机可视画布时报错。只有页面声明宽度偏大、内容能放下时，导出可收紧有效页宽。编辑器双向滚动属于编辑操作。
- 任务书按钮依赖 `button.container_auto_place` 把物品放进背包，因此打开任务书时玩家背包必须至少有 1 个空格。「取到光标」的方案已实测排除：电脑端关闭界面会把光标物品退回背包或直接掉落，手机端不存在光标持有状态。
- 打开期间如果背包满了，先清理任务书按钮物品。如果仍无空格，关闭当前任务书并提示腾出空格后重新打开。如果最后一个空格被刚点击的按钮物品临时占用，清理后继续处理该次点击。

| 控件 | 从书本根起累计层级 |
| --- | --- |
| 书本画布底图 `canvas_shade` | `2 + 1 = 3` |
| 自定义背景（固定，`graph` 内 `custom_bg`） | `2 + 2 + 0 = 4`，不随画布滚动 |
| 自定义背景（跟随，`page_layer` 内 `custom_bg`） | 非滚动 `2+2+1+0 = 5`；滚动页估算 `56` |
| 普通连线 `edge_*` | 非滚动 `2+2+1+1 = 6`；滚动页估算 `57` |
| 普通任务按钮（含悬停彩线） | 按钮/悬停彩线 `2+2+1+3+2 = 10`（高于普通连线 `6`），节点框/图标/遮罩/锁与角标 `12~15`，悬停光圈 `18` |
| 滚动任务按钮（含悬停彩线） | 按钮/悬停彩线 `11 + 原版滚动模板内部层级`（估算 `61`），节点框/图标/遮罩/锁与角标 `63~66`，悬停光圈 `69` |
| BTB 滚动视口拦截层 | 300 |
| BTB 滚动外框区、关闭按钮、底栏按钮 | 外框根 320，关闭按钮 325，底栏按钮 328 |
| BTB 非滚动外框按钮 | 底栏按钮 10，关闭按钮 37 |
| 默认皮肤外框按钮 | 底栏按钮 13，关闭按钮 10 |
| BTB 抽屉 | 根 340，细栏 370，抽屉 371，把手 372 |
| 弹窗 | 遮罩 400，内容根 402 |
| 详情及内部确认 | 详情遮罩 420，内容根 422，描述滚动区 424（含滚动模板估算 477），内部确认/自选遮罩 502，内容根 503，悬浮提示 518～523 |

层级沿父链相加，表中内容根下的按钮和图像继续叠加自身层级。原版滚动模板的 +50 是测试保守估算。[JSON UI 生成器](../../src/export/chestUi.ts) · [遮罩与详情](../../src/export/detailUi.ts) · [累加计算](../../src/export/uiLayers.ts) · [滚动及层级测试](../../tests/export/mobile-book.test.ts) · [绑定表达式测试](../../tests/export/book-modals.test.ts) · [画布校验](../../src/schema/validate.ts)
