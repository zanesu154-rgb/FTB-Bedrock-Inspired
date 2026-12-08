# 第二批游戏内 UI 规格（ui-batch2）

本文定义 BTB 第二批游戏内 UI 增强功能的规格，包含四项独立特性：**§1 详情描述竖向滚动**、**§2 图标轮播（通用图标序列）**、**§3 任务完成通知（HUD Toast）**、**§4 自定义背景图**，以及 **§5 实现顺序和验收**。

所有设计遵守 [v1 协议基线](v1-baseline.md) 中的 JSON UI 硬性规则（绑定禁止 ` or `、标签检测使用减法比较、不整文件覆盖原版屏幕、保持槽位预算与层级安全间隔）。草案中标注「待实机验证」的参数须在实现 PR 合并前通过基岩版实机确认。

---

## §1 详情描述竖向滚动

### 1.1 目标
任务详情页的描述区固定为现有位置 `[24, 111]`、尺寸 `[302, 72]`。当多行描述文字高度不超过 `72` GUI 单位时，表现与现状一致且不显示滚动条；当描述超出可视高度时，自动支持竖向滚动（电脑鼠标滚轮、手机触屏拖动），且不影响上方目标/奖励按钮和底部操作按钮的点击与悬浮提示。

### 1.2 数据和编辑器入口
- **数据结构**：无新增配置字段，继续使用 `Quest.descriptionKey` 对应的双语文本。
- **编辑器界面**：
  - 详情编辑表单不变。
  - 编辑器包内预览（`src/editor/PackagePreview.tsx`）中，描述区容器改为 `overflow-y: auto`（`overflow-x: hidden`），文字未超出时不出现滚动条，超出时可用滚轮/触控板竖向滚动预览。

### 1.3 导出产物
- 复用 `chest_screen.json` 顶部生成的 `graph_scroll_thumb`（BTB 皮肤用 `btn_default`，默认皮肤补齐轻量纯色滑块贴图或复用 `start_hover`）作为滚动条滑块，不新增额外图片资产。
- 每个含描述的任务（或统一通过模板）生成一个轻量的滚动内容面板 `detail_desc_content_<id>`（与图谱页 `graph_scroll_content_<layoutId>` 同模式），供 `common.scrolling_panel` 的 `$scrolling_content` 引用。
- 若需控制 `chest_screen.json` 体积，可借助现有 `factorChestDetails` 模板提取机制复用公共滚动容器定义，仅把 `$desc_text: quest.descriptionKey` 作为变量传入。

### 1.4 JSON UI 结构与层级
复用 `src/export/chestUi.ts` 中 `canvasScroll` 已验证的原版滚动模板 `common.scrolling_panel`：

```json
"description_scroll": {
  "type": "panel",
  "anchor_from": "top_left",
  "anchor_to": "top_left",
  "offset": [24, 111],
  "size": [302, 72],
  "layer": 2,
  "clips_children": true,
  "controls": [
    {
      "scroll@common.scrolling_panel": {
        "anchor_from": "top_left",
        "anchor_to": "top_left",
        "offset": [0, 0],
        "size": ["100%", "100%"],
        "$show_background": false,
        "$scrolling_content": "chest.detail_desc_content_<id>",
        "$scroll_size": [5, "100%"],
        "$scroll_size_touch": [5, "100%"],
        "$scroll_bar_left_padding_size": [2, 0],
        "$scroll_bar_right_padding_size": [0, 0],
        "$scroll_bar_left_padding_size_touch": [2, 0],
        "$scroll_bar_right_padding_size_touch": [0, 0],
        "$scroll_bar_contained_touch": false,
        "$view_port_size_touch": ["fill", "100%"],
        "$scroll_box_visible_touch": false,
        "$scroll_track_image_control": "common.empty_panel",
        "$scroll_box_mouse_image_control": "chest.graph_scroll_thumb",
        "$scroll_box_touch_image_control": "chest.graph_scroll_thumb",
        "$scrolling_pane_size": ["100%", "100%"],
        "$scrolling_pane_offset": [0, 0]
      }
    }
  ]
}
```

内容控件 `detail_desc_content_<id>`：
- 外层 `panel`：`size: ["100%", "100%c"]`。
- 内层 `label`：`size: ["100%", "default"]`，`text: quest.descriptionKey`，`localize: true`，`text_alignment: "center"`，`allow_clipping: false`。
- 当内容高度 `<= 72` 时，`common.scrolling_panel` 自动隐藏滚动条（`$scroll_box_visible_touch: false` 确保触屏下未超出也不常驻轨道；需实机确认超出时拖动出现滑块）。

**层级关系（相对详情 `body` 根，详情根累计层级为 `422`）**：

| 控件 | 相对 `body` 层级 | 从书本根累计层级 | 说明 |
| --- | --- | --- | --- |
| 分格线 `divider_*` | 1 | 423 | 背景线 |
| 描述滚动区 `description_scroll` | 2（模板内部估算 `+50` 时需确认不盖过提示框） | `424`（见下方注意事项） | 位于 `[24, 111]`～`[326, 183]`，与目标/奖励区（`y = 65..85`）和底栏按钮（`y = 201..217`）在几何上完全不重叠 |
| 目标/奖励交互按钮 `*_target_*` | 6 | 428 | 几何位于 `y = 65..85` |
| 确认弹窗 / 自选奖励弹窗 | 12 → **升至 80**（若原版滚动模板内部层 > 12） | 502 | 确保完全盖住描述滚动区与滑块 |
| 悬浮提示 `highlight` | 18 → **升至 90**（若原版滚动模板内部层 > 18） | 512 | 确保目标/奖励向下展开的提示框绝对盖在描述滚动区之上 |

> **待实机验证项**：原版 `common.scrolling_panel` 内部子控件带有自带 `layer`（`v1-baseline.md` 按 `+50` 保守估算）。实现时需实机核对滚动条/描述文本是否会盖住悬浮提示（当前相对 `body` 为 `6 + 18 = 24`）或确认/自选弹窗（当前相对 `body` 为 `12`）；若保守起见直接将 `confirmation` / `choice_dialog_<r>` 相对 `body` 提升至 `layer: 80`、`highlight` 提升至 `layer: 90`（累计 `502` / `512`），可彻底避免被原版滚动模板反超。

### 1.5 运行时脚本
无改动。描述滚动纯由客户端 JSON UI 驱动，不消耗箱子槽位（`DETAIL_SLOTS` 维持 38）。

### 1.6 兼容与降级
- 短描述（不超过 72px）不显示滚动条，视觉与旧版完全一致。
- 详情关闭再打开时由 `common.scrolling_panel` 随控件显隐重置位置。
- 不改变任何存档结构、配置 schema 或槽位协议。

### 1.7 测试与实机验收项
- **单元测试**：
  - 断言 `description_scroll` 位于 `[24, 111]`、尺寸 `[302, 72]`、`clips_children: true`，且 `scroll@common.scrolling_panel` 的 `$scrolling_content` 指向有效顶层模板。
  - 断言描述 `label` 的 `size: ["100%", "default"]`、`text_alignment: "center"`。
  - 断言使用 `cumulativeUiLayer`（含滚动模板 `+50` 估算）计算时：`description_scroll` 累计层级 `<` `confirmation` / `choice_dialog_<r>` 累计层级 `<` 悬浮提示 `highlight` 累计层级。
  - 断言 `DETAIL_SLOTS` 与 `chest_screen.json` 中不含 `" or "`。
- **实机验收清单**：
  - [ ] 短描述任务：居中显示，无滚动条，外观与改造前一致。
  - [ ] 长描述任务（10 行以上）：电脑端鼠标悬停描述区滚轮可上下滚动；手机端手指在描述区上下拖动可滚动，不误触外层关闭或上下目标/奖励按钮。
  - [ ] 悬停目标/奖励图标时，提示框（向下展开覆盖到描述区上沿时）完整显示在描述文字和滚动条上方，不被遮挡。
  - [ ] 打开确认弹窗或自选奖励面板时，遮罩与弹窗完整盖住描述区，无法透过弹窗滚动描述。
  - [ ] 编辑器包内预览中，长描述可滚动、短描述无滚动条。

---

## §2 图标轮播（通用图标序列）

### 2.1 目标
将「图标显示」抽象为统一的**图标序列（Icon Sequence）**：任何显示图标的位置（任务节点图标、详情页标题图标、条件目标格、奖励格、自选奖励选项格）都接收一组贴图路径 `string[]`。当序列长度为 `1` 时导出为普通静态 `image`；当长度 `≥ 2` 时，导出器将各帧横向拼接为一张精灵长图，并使用 JSON UI 的 `flip_book` 动画按统一帧时长轮播。

### 2.2 统一接口与序列来源

#### 2.2.1 统一抽象接口
```ts
/** 图标序列：至少 1 张贴图来源；len === 1 为静态单图，len >= 2 为横向精灵长图轮播 */
export type IconSequence = {
  /** 稳定键，用于去重与命名生成的长图（例如 seq_entity_villager_v2） */
  key: string;
  /** 帧源列表（Release PNG 字节或已解析贴图引用），按展示顺序排列 */
  frames: readonly IconFrameSource[];
};
```
所有渲染图标的入口（`chestUi.ts` 任务节点、`detailUi.ts` 详情标题图标/条件格/奖励格/自选选项格）统一调用 `resolveIconControl(sequence, boxSpec)`：
- `frames.length === 1`：输出普通 `image` 控件，不生成长图，不附带 `anims` / `uv` / `uv_size`。
- `frames.length >= 2`：输出指向 `textures/tzgq/strips/<key>` 的 `image` 控件，设置 `uv_size: [frameSize, frameSize]` 与 `uv: "@chest.tzgq_flip_<frameCount>_<frameSize>"`。

#### 2.2.2 三种序列来源（本批仅实现来源 1，来源 2、3 预留接口与数据结构）

1. **多变种实体（本批实现）**：
   - 来源：`src/editor/entityArtVariants.json`（当前包含 `villager_v2` 7 种群系与 `zombie_villager_v2` 7 种群系，后续扩展该表即可自动生效）。
   - 解析：`releaseEntityIcons(art, entityId)` 返回全部可用变种 PNG；当导出设置 `animateMultiVariantIcons` 开启且可用变种数 `≥ 2` 时构造 `IconSequence`。
   - 触发位置：任务节点图标（选了该实体时）、详情页标题图标、击杀/交互目标格、以及后续可能引用该实体的位置。
2. **同源方块和物品（预留，本批不实现，已确认采用方案 A 两层分离）**：
   - 场景：各种原木（`minecraft:logs`）、木板（`minecraft:planks`）、羊毛（`minecraft:wool`）等同家族方块/物品。
   - **两层分离设计**：
     - **进度判定层（运行时）**：按基岩版物品标签判定（`item.hasTag(tag)` 或对应方块/实体标签 API），天然兼容其他附加包新增的同标签物品。
     - **图标显示层（编辑器与导出）**：轮播成员列表与展示顺序优先以编辑器内置家族表 `src/skin/itemFamilies.json` 为准（避免标签成员过多或包含非展示方块）；若使用了表中未收录的标签，再按导出时的标签成员快照展开。
   - 预留字段：图标字段或选择器结果支持 `family:<familyId>`（如 `family:logs`），编辑器在物品选择器新增「同源家族」分组标签页供作者选取。
3. **同源任务要求（预留，本批不实现）**：
   - 场景：单个条件接受多种物品/方块/实体中的任意一种（如「收集任意木头」「击杀任意亡灵」）。
   - 对 `conditions-v2` 数据结构的预留影响：
     - `collect` / `use_item`：预留可选 `itemIds?: string[]` 或 `itemTag?: string`（与单数 `itemId` 互斥）。
     - `break_block` / `place_block`：预留可选 `blockIds?: string[]` 或 `blockTag?: string`（与 `blockId` 互斥）。
     - `kill` / `interact_entity`：已有 `kill.family`（实体家族），预留可选 `entityIds?: string[]`；当 `kill.family` 配置了常见家族（如 `undead`）时，可通过映射表展开代表实体列表用于目标格轮播。
   - 进度判定语义（预留）：匹配序列中**任意一种**（或命中 `item.hasTag`）即累计同一条件的 `count`。

### 2.3 数据和编辑器入口
- **导出设置新增开关**：
  - 在项目导出设置（`ExportSettings` / `projectMeta`）新增 `animateIconSequences?: boolean`（UI 文案：「多变种实体轮播」 / `"Animate multi-variant entity icons"`），**默认 `true`（开启）**。
  - 关闭时：多变种实体回退为固定单图（第 1 帧沙漠图），行为与当前版本完全一致。
- **移除旧提示**：
  - 删除 `src/App.tsx`（及 `src/ui/siteLanguage.ts`）导出弹窗中的「村民和僵尸村民导出时固定使用沙漠图。」提示语；当开关关闭时可仅在开关旁显示简短说明「关闭时固定使用首帧图标」。
- **编辑器预览同步**：
  - 将现有 `src/editor/entityArtMotion.ts` 的 `useAnimatedEntityIcon` 共享时钟间隔由 `1500ms` 统一改为 **`1000ms`**（参照 Java 版 JEI / FTB 的 1 秒轮播节奏，保留 `prefers-reduced-motion: reduce` 与页面隐藏暂停）。
  - 后续扩展为 `useAnimatedIconSequence(frames)`，保持 `1000ms`（与游戏内 `fps: 1` 一致），并在导出设置关闭「多变种实体轮播」时预览同步停在第 0 帧。
- **帧数上限与警告**：
  - 单个序列最多 **16 帧**（`MAX_SEQUENCE_FRAMES = 16`）。
  - 超出 16 帧时，导出自动截取前 16 帧，并在编辑器校验器中产生一条 `warning`（不阻断导出）：提示「图标序列超过 16 帧，导出时仅保留前 16 帧」。

### 2.4 导出产物与长图规格
- **输出路径**：`Quests_RP/textures/tzgq/strips/<key>.png`（例如 `strips/entity_villager_v2.png`）。
- **单帧规格与尺寸上限**：
  - 单帧统一缩放/对齐为正方形 `frameSize × frameSize`（默认 `64 × 64` 像素，若原始帧均为 `16×16` 或 `32×32` 则保留最大原尺寸但不超过 `64`）。
  - 横向拼接为 `(frameCount * frameSize) × frameSize` PNG。
  - **长图宽度上限**：`1024px`（即 `16 帧 × 64px = 1024px`，完全落入基岩版移动端 GPU 安全的 `2048px` 纹理边长上限以内，且单个 7 帧 64×64 PNG 压缩后仅约 8～15 KB）。
- **去重**：同一 `key` 在整个资源包只生成一张长图，供任务节点、详情标题、目标格、奖励格、自选选项共享引用。

### 2.5 JSON UI 结构与 `flip_book` 动画
参照 `Mojang/bedrock-samples` 的 `resource_pack/ui/hud_screen.json` 中 `auto_save_animation`（已核实 `frame_step` 按横向单帧宽度步进）：

```json
"tzgq_flip_7_64": {
  "anim_type": "flip_book",
  "initial_uv": [0, 0],
  "frame_count": 7,
  "frame_step": 64,
  "fps": 1,
  "reversible": false,
  "easing": "linear"
}
```

使用该动画的图标控件：
```json
"icon": {
  "type": "image",
  "texture": "textures/tzgq/strips/entity_villager_v2",
  "uv_size": [64, 64],
  "uv": "@chest.tzgq_flip_7_64",
  "disable_anim_fast_forward": true,
  "keep_ratio": true
}
```

- **帧率决定（已确认）**：
  - 实现前先顺手实机验证基岩版是否支持小数 `fps`（留作技术记录），但**无论小数是否可用，最终均统一采用整数 `fps: 1`（每帧 1 秒）**，参照 Java 版 JEI / FTB 的轮播节奏，不使用重复帧方案。
  - 编辑器 `entityArtMotion.ts` 同步改为 `1000ms`，保证预览与游戏内节奏完全一致。
- **同步说明**：
  - 所有轮播共用同一帧时长（`1 秒`，`fps: 1`），并按 `(frameCount, frameSize)` 复用同一个顶层 `tzgq_flip_*` 动画定义。
  - 在同一屏幕同时创建的控件（如同一图页的所有节点、同一详情页内的图标）会几乎同步启动。若控件因条件绑定（`#visible`）在不同时间点显示，基岩版客户端可能各自从第 0 帧起算，无法保证绝对相位一致；规格接受「同帧时长、同屏同时创建同步，延迟显隐控件允许独立相位」，不引入脚本轮询强行同步（避免额外槽位与带宽开销）。
- **层级**：轮播图标与静态图标占用完全相同的 `layer`（任务节点 `icon` 为 `layer: 5`；详情页目标/奖励/标题图标维持原层级不变）。

### 2.6 运行时脚本
无改动。轮播完全由资源包 JSON UI 与静态长图驱动。

### 2.7 兼容与降级
- **缺图/单帧降级**：若实体只有 1 个可用变种、或 Release 图集拉取失败、或玩家上传了自定义单张图标覆盖该实体，则退回单图导出（不生成长图，不使用 `flip_book`）。
- **开关关闭兼容**：`animateIconSequences: false` 时，不生成任何 `strips/*.png` 和 `tzgq_flip_*` 动画，导出的 `chest_screen.json` 与关闭前保持一致。
- **外部包兼容**：`strips/` 与 `tzgq_flip_*` 均为 BTB 专属命名空间，无冲突风险。

### 2.8 测试与实机验收项
- **单元测试**：
  - `IconSequence` 1 帧时输出普通 `image`（无 `uv` / `uv_size`）；`≥ 2` 帧时生成横向 PNG（宽度 `= frameCount * frameSize ≤ 1024`、高度 `= frameSize`）并生成对应的 `tzgq_flip_*` 动画定义。
  - 超过 16 帧时截取前 16 帧并发出校验警告。
  - 导出开关关闭时，不生成 `strips/` 且导出快照与单图基线一致。
  - 任务节点、详情标题、目标格、奖励格、自选选项格均接入同一 `resolveIconControl` 入口。
- **实机验收清单**：
  - [ ] 顺手验证基岩版是否支持小数 `fps` 并记录结论；最终包统一按 `fps: 1`（每帧 1 秒）运行，与编辑器预览 `1000ms` 一致。
  - [ ] 含村民/僵尸村民的任务节点、详情页目标格、奖励格、自选选项格均正常循环展示 7 种群系，无裁切错位或花屏。
  - [ ] 同一图页多个村民节点切换节奏基本同步。
  - [ ] 关闭「多变种实体轮播」后导出，村民与僵尸村民恢复固定单图。

---

## §3 任务完成通知（HUD Toast，参照 WUPO 实现）

### 3.1 目标
当玩家的一个任务从「未完成」首次变为「已完成」（包含可重复任务冷却后再次完成）时，在屏幕右上角弹出一个类似 Minecraft 原版「解锁配方」提示的 HUD 通知框，显示任务图标、「任务完成」字样与任务标题，并可播放一声音效。多个任务同时完成时按玩家排队依次弹出，避免叠压刷屏。

### 3.2 WUPO 现有 Toast 机制分析与 BTB 复用/改动说明

经阅读 `WUPOV1.8.81.mcaddon` 的 `MS_BP/scripts/core/toast.js`、`MS_BP/scripts/systems/quest/questNotifier.js`、`MS_RP/ui/hud_screen.json`（第 55～102 行、第 4287～4464 行）与 `MS_RP/ui/chat_screen.json`（共 11 行），WUPO 的完整实现如下：

1. **脚本触发（`MS_BP/scripts/core/toast.js`）**：
   - 通过聊天消息通道 `player.sendMessage({ rawtext: [...] })` 发送，**不占用** `/title`、`subtitle` 或 `actionbar`。
   - 消息格式为固定前缀 + 两个 `$` 右填充定长字段 + 正文：`toast.`（6 字符）+ `iconField`（150 字符，不足补 `$`）+ `bgField`（50 字符，不足补 `$`）+ `text`。
   - 按 `player.id` + `key` 做 `1500ms` 冷却防抖。
2. **HUD 监测与渲染（`MS_RP/ui/hud_screen.json`）**：
   - 在 `root_panel` 的 `modifications`（`insert_front`）挂载 `test_factory`（`stack_panel`），利用 `factory: { name: "chat_item_factory", control_ids: { chat_item: "test_panel@hud.test_panel" } }` 监听每条聊天消息。
   - 控件 `test` 绑定 `#text`：通过 `(('%.6s' * #text) = 'toast.')` 控制 `#visible`；用 `(#text - 'toast.')` 得余串；用 `('%.150s' * #text_remainder)` 与 `(#adv_icon_field - '$')` 提取图标路径；同理提取 50 字符背景路径与剩余正文。
   - **动画**：`offset` 滑入（`[200, 4] → [-4, 4]`，`1s`，`out_sine`）→ 停留（`wait`，`4s`）→ 滑出（`[-4, 4] → [200, 4]`，`1s`，`in_sine`，`destroy_at_end: "chat_grid_item"`），全程 `6s`。
   - **HUD 聊天栏隐藏**：在 `chat_grid_item` 内部给 `chat_text` 与 `chat_background` 绑定 `#visible`: `(('§␛' + #text + '§r') - ('§␛' + 'toast.') = ('§␛' + #text + '§r'))`，屏蔽 `toast.` 开头的原始编码消息。
3. **聊天历史界面隐藏（`MS_RP/ui/chat_screen.json`）**：
   - WUPO 同样处理了按 `T` 打开的聊天历史界面，直接给 `messages_text/text` 写入 `bindings`：
     ```json
     {
       "messages_text/text": {
         "bindings": [{
           "binding_type": "view",
           "source_property_name": "(('§␛' + #text + '§r') - ('§␛' + 'toast.') = ('§␛' + #text + '§r'))",
           "target_property_name": "#visible"
         }]
       }
     }
     ```
   - 原版 `chat_screen.json` 中 `messages_text` 为 `size: ["100%", "100%c"]`，隐藏 `messages_text/text` 后该条历史在聊天界面中不再显示。

#### BTB 照搬与改动对照

| 方面 | WUPO 做法 | BTB 做法 | 改动原因 |
| --- | --- | --- | --- |
| 通信通道 | `player.sendMessage` + `chat_item_factory` | **照搬** | 不占用 `/title` / `subtitle` / `actionbar`，天然与原版 `/title` 及 WUPO 的 `MSHUD:` / `MSCOLD:` 零冲突 |
| 定长字段解析 | `('%.Ns' * ...)` + `$` 填充 | **照搬并精简**：前缀 `tzgq.t.`（7 字符）+ 图标段 `150` 字符（`$` 填充）+ 标题正文；**去掉 50 字符 `bgField`**；正文用 `(#text_remainder - #tzgq_icon_field)` 提取 | BTB 固定用原版配方提示底图，无需动态传背景；正文不全局减 `'$'`，避免任务标题里含 `$` 时被误删 |
| 前缀与控件名 | `toast.` / `test_factory` / `test_panel` / `test` / `test_anim*` | **`tzgq.t.` / `tzgq_toast_factory` / `tzgq_toast_panel` / `tzgq_toast_box` / `tzgq_toast_in` / `tzgq_toast_wait` / `tzgq_toast_out`** | 与 WUPO 同时安装时完全隔离，互不抢占控件名或误触发 |
| 底图与布局 | 自定义 160×32 长条 `textures/ui/questbook/toast_*` | **改用原版配方解锁提示底图 `textures/ui/greyBorder`（九宫格 `nineslice_size: 4, base_size: [16, 16]`）**，左图标 + 右两行字 | 贴合原版进度/配方提示观感，无需额外维护多张底图 |
| 多语言标题 | 服务端直接拼中文字符串 | 脚本用 `rawtext` `{ translate: quest.titleKey }` 发送标题，第一行由 UI 固定本地化 `tzgq.ui.toast_complete` | 联机不同语言客户端各自看到本语言文本 |
| 触发与排队 | 40 tick 轮询状态差异，无跨任务排队（多条同时弹出） | **事件驱动**（任务 `complete` 从 `false → true` 时入队）+ **按玩家 FIFO 队列（每 60 tick / 约 3 秒发一条）** | BTB 已有准确的完成状态跃迁点，避免轮询开销；排队避免批量完成时右侧刷屏 |
| HUD 聊天栏 & 聊天历史隐藏 | 直接覆写 `hud_screen.json` 的 `chat_grid_item` 与 `chat_screen.json` 的 `messages_text/text` | **同时覆盖 HUD 聊天栏与按 `T` 聊天历史界面（`Quests_RP/ui/chat_screen.json`）**，并采用 `modifications` / 父子分层避免覆盖 WUPO（详见 §3.7） | 既保证两处均不漏出 `tzgq.t.` 原始消息，又避免覆盖 WUPO 对 `toast.` 的隐藏规则 |

### 3.3 数据和编辑器入口
- **书本级配置（`QuestConfig` / 导出设置）**：
  - `completionToast?: { enabled?: boolean; sound?: string | false }`
  - 默认：`enabled: true`，`sound: "random.toast"`（若实机无此音效则降级为 `"random.orb"` 或 `"ui.toast.challenge_complete"`，原型阶段实测确认）。
- **章节级覆盖（`Chapter`）**：
  - `completionToast?: boolean`（缺省继承书本设置；设为 `false` 可关闭整章的完成弹窗）。
- **编辑器界面**：
  - 书本设置（导出/全局属性）新增开关「任务完成右上角通知（HUD Toast）」（默认开）及「通知音效」开关（默认开）。
  - 章节属性区新增下拉「完成通知」：`跟随书本（默认）/ 开启 / 关闭`。

### 3.4 导出产物与原版底图参数
- **底图（经 `Mojang/bedrock-samples` 核实，不猜路径）**：
  - 文件来源：`resource_pack/ui/toast_screen.json`（`recipe_unlocked_popup`）与 `resource_pack/textures/ui/greyBorder.json`。
  - 真实贴图路径：`textures/ui/greyBorder`（原版内置，无需复制到 BTB 资源包）。
  - 九宫格参数：`nineslice_size: 4`，`base_size: [16, 16]`。
- **语言键**：
  - `tzgq.ui.toast_complete`：`zh_CN` = `任务完成`，`en_US` = `Quest Complete`。
- **导出配置**：
  - `Quests_BP/scripts/generated/quests_config.js` 为每个任务额外携带其静态图标贴图路径（`toastIcon`，多变种实体取首帧或已打包路径）与 `toastEnabled` 解析结果。
- **资源包新增**：
  - `Quests_RP/ui/hud_screen.json`（挂载 `tzgq_toast_factory` 并隐藏 HUD 聊天栏里的 `tzgq.t.` 消息）。
  - `Quests_RP/ui/chat_screen.json`（隐藏按 `T` 打开的聊天历史界面里的 `tzgq.t.` 消息）。

### 3.5 JSON UI 结构与层级
严格遵守 `v1-baseline.md` 硬规则：只用 `modifications`，不使用 `" or "`，标签/前缀判定采用定长截取或减法比较。

1. **挂载点（`hud_screen.json` `root_panel` `modifications`）**：
   - `array_name: "controls"`，`operation: "insert_front"`，插入 `{ "tzgq_toast_factory@hud.tzgq_toast_factory": {} }`。
2. **工厂与通知框（参照原版 `recipe_unlocked_popup` 布局）**：
   - `tzgq_toast_factory`：`stack_panel`，`size: ["100%", "100%"]`，`factory: { name: "chat_item_factory", control_ids: { chat_item: "tzgq_toast_panel@hud.tzgq_toast_panel" } }`。
   - `tzgq_toast_panel`：`panel`，`anchor_from: "top_right"`，`anchor_to: "top_right"`，`size: ["100%", "100%cm + 2px"]`。
   - `tzgq_toast_box`：`image`，`texture: "textures/ui/greyBorder"`（原版九宫格 `4px`），`size: [160, 32]`（或 `["100%c", 32]`，原型实测二选一），`anchor_from: "top_right"`，`anchor_to: "top_right"`，`offset: "@hud.tzgq_toast_in"`，`layer: 120`（高于原版 HUD 常规层 `31`，低于模态弹窗/聊天全屏层，不与 WUPO 的 `998` 争抢）。
   - **绑定解析**：
     - `#text`（来自 `chat_item_factory`）
     - `#visible`: `(('%.7s' * #text) = 'tzgq.t.')`
     - `#tzgq_rem`: `(#text - 'tzgq.t.')`
     - `#tzgq_icon_field`: `('%.150s' * #tzgq_rem)`
     - `#tzgq_icon`: `(#tzgq_icon_field - '$')`
     - `#tzgq_title`: `(#tzgq_rem - #tzgq_icon_field)`
   - **内部布局（参照 `toast_screen.json` 的 `recipe_unlocked_popup`）**：
     - 横向 `stack_panel`：左留白 `9px` → 左侧 `18×18` 图标（上留白 `7px`，`texture: "#texture"` 绑定 `#tzgq_icon`，`keep_ratio: true`）→ 间隔 `6px` → 右侧纵向 `stack_panel`（上留白 `5px`）：
       - 第一行 `label`：`text: "tzgq.ui.toast_complete"`，`localize: true`，颜色淡黄 `[1.0, 0.9, 0.3]`，`font_scale_factor: 0.85`。
       - 第二行 `label`：`text: "#text"`（绑定 `#tzgq_title`），`localize: false`，白色 `[1.0, 1.0, 1.0]`，`max_size: [118, 12]`，`font_scale_factor: 0.9`。
   - **动画链**：
     - `tzgq_toast_in`：`offset` `[180, 4] → [-4, 4]`，`0.6s`，`out_sine`，`next: "@hud.tzgq_toast_wait"`。
     - `tzgq_toast_wait`：`wait`，`3.5s`，`next: "@hud.tzgq_toast_out"`。
     - `tzgq_toast_out`：`offset` `[-4, 4] → [180, 4]`，`0.6s`，`in_sine`，`destroy_at_end: "tzgq_toast_panel"`（待原型实测确认销毁目标用 `tzgq_toast_panel` 还是 `chat_grid_item`）。
3. **隐藏 HUD 聊天栏中的原始 `tzgq.t.` 消息（`hud_screen.json`）**：
   - 通过 `hud_screen.json` 中对 `chat_label` / `chat_grid_item` 的 `modifications` 注入隐藏条件：`(not (('%.7s' * #text) = 'tzgq.t.'))`（或沿用 WUPO 经实机验证的 `(('§␛' + #text + '§r') - ('§␛' + 'tzgq.t.') = ('§␛' + #text + '§r'))`）。
4. **隐藏聊天历史界面中的原始 `tzgq.t.` 消息（`chat_screen.json`）**：
   - 核实自 `Mojang/bedrock-samples` 的 `resource_pack/ui/chat_screen.json`：历史消息列表由 `messages_stack_panel`（`factory.name: "messages_factory"`，`max_children_size: 100`）生成 `messages_text`（`size: ["100%", "100%c"]`，含子控件 `text` 绑定 `#text`）。
   - 为避免与 WUPO 直接改写 `messages_text/text` 的 `bindings` 冲突，BTB 优先在**父级 `messages_text`** 上通过 `modifications` 注入 `#visible` 过滤条件（结合原版 `#chat_visible` 与 `(not (('%.7s' * #text) = 'tzgq.t.'))`）：
     - 若原版 `messages_text` 作用域可直接读到 `#text`（原型 PR 3a 实机验证），父级隐藏 `tzgq.t.`、子级 `messages_text/text` 留给 WUPO 隐藏 `toast.`，父子两层天然形成**逻辑与**，无论加载顺序谁先谁后，两者的原始消息在聊天历史界面中均被隐藏。
     - 若 `messages_text` 作用域读不到 `#text`，则退回在 `messages_text/text` 上通过 `modifications`（`insert_back` 到 `bindings`）追加隐藏条件并在原型中实测与 WUPO 的兼容性。

### 3.6 运行时脚本
- **触发时机**：
  - 仅在进度写入把任务 `complete` 状态从 `false` 变为 `true` 时触发（在 `conditions/index.js` 完成判定处调用 `enqueueQuestToast(player, quest)`），**领奖时不触发**。
  - **组队模式（已确认）**：当队伍任务从未完成变为已完成时，默认通知**当前在线的所有同队成员**，每位队员各自进入自己的 3 秒 FIFO 队列。
  - **隐藏 / 保密任务**：按任务**完成后的可见性**决定是否弹窗——完成后可见（例如保密任务完成后已揭晓、普通隐藏依赖任务解锁并完成）则正常显示真实图标与标题；若该任务即便完成后仍处于不可见状态，则不弹窗。
- **每玩家队列（`scripts/ui/toast.js`）**：
  - `Map<playerId, ToastEntry[]>`：入队时按 `(campaignId, questId)` 去重（防止同 tick 重复触发）。
  - 定时器每 `60 tick`（约 `3 秒`）从每个在线玩家的队列头部弹出一条发送：
    ```js
    player.sendMessage({
      rawtext: [
        { text: `tzgq.t.${pad(iconPath, 150)}` },
        { translate: quest.titleKey },
      ],
    });
    ```
  - 若开启音效，同步调用 `player.playSound(soundId)`。
  - 玩家离服时清空其队列，防止内存泄漏。

### 3.7 兼容与降级（重点：与 WUPO 共存及聊天历史限制）
- **与 `/title`、`subtitle`、`actionbar` 兼容**：完全不触碰标题/副标题/动作栏通道，普通 `/title` 与 WUPO 的 `MSHUD:` / `MSCOLD:` 状态条不受任何影响。
- **与 WUPO 同时安装的风险与测试方法**：
  - **工厂隔离**：WUPO 使用 `test_factory` + `toast.`，BTB 使用 `tzgq_toast_factory` + `tzgq.t.`，两者各自只响应自己的前缀，不会互相误弹。
  - **HUD 聊天栏隐藏风险（关键待实测项）**：WUPO 在 `MS_RP/ui/hud_screen.json` 中直接重定义了 `chat_grid_item` 的 `controls`（只过滤 `toast.`）。BTB 优先在 `chat_grid_item` / `chat_label` 通过 `modifications` 增量追加 `#visible` 条件（或与 `chat_text_panel` 父子分层），不重写 `chat_grid_item.controls`。
  - **聊天历史界面隐藏风险（关键待实测项）**：WUPO 在 `MS_RP/ui/chat_screen.json` 中直接改写了 `messages_text/text` 的 `bindings`。BTB 优先在父控件 `messages_text` 上过滤 `tzgq.t.`（父子分层逻辑与），避免覆盖 WUPO。
  - **双向共存实测**：原型 PR 3a 必须同时测试 **BTB 在 WUPO 之上** 与 **WUPO 在 BTB 之上** 两种加载顺序，分别触发双方 toast，检查：(a) 两者右上角弹窗均正常显示；(b) HUD 聊天栏中既不漏出 `toast.` 也不漏出 `tzgq.t.`；(c) 按 `T` 打开聊天历史界面翻看，既看不到 `toast.` 也看不到 `tzgq.t.`；(d) 普通聊天消息正常显示。
- **聊天历史界面的已知限制**：
  1. **100 条历史槽位配额**：原版 `messages_stack_panel` 的 `max_children_size` 为 `100`，隐藏的 `tzgq.t.` 聊天消息仍计入该 100 条缓冲中（正常游玩完成任务影响极小，仅在短时间高频触发数十条通知时会提前顶掉最早的历史聊天）。
  2. **空行/焦点包裹边距**：`messages_text` 外层被 `message_tts_wrapper` 包裹，虽然 `size: ["100%", "100%c"]` 在子控件隐藏时会折叠为 0 高，但仍需在原型 PR 3a 实机确认是否会留下极细的 1～2px 空白或影响键盘/手柄在历史列表里的上下焦点移动；若完全隐藏存在视觉空隙，将在规格中补充记录。
  3. **服务端日志 / 外部聊天转发插件**：`player.sendMessage` 仅发往目标玩家客户端，不会进入服务器公共广播，但仍会作为客户端收到的聊天事件存在。
- **缺图标降级**：`toastIcon` 缺失时回退为 `textures/items/book_enchanted`（或原版书图标），保证定长字段仍有效。

### 3.8 测试与实机验收项
- **单元测试**：
  - 断言 `hud_screen.json` 与 `chat_screen.json` 仅使用 `modifications`（不覆盖原版根节点整体），不含 `" or "`，所有新增控件/动画均带 `tzgq_` 前缀。
  - 断言 `tzgq_toast_box` 使用 `textures/ui/greyBorder`，前缀长度为 `7`（`tzgq.t.`）且与 `'%.7s'` 一致。
  - 断言 `chat_screen.json` 包含对 `tzgq.t.` 的 `#visible` 过滤绑定。
  - 运行时单测：模拟 3 个任务同 tick 完成，验证队列按 `60 tick` 间隔依次调用 `sendMessage`，消息结构符合 `tzgq.t.` + `150` 字符定长图标段 + `{ translate }`；验证组队模式下通知所有在线同队成员并各自入队；验证章节级/书本级关闭时不发送；验证领奖时不重复触发；验证隐藏任务完成后若仍不可见则不发送。
- **实机验收清单（先由独立原型 PR 验证）**：
  - [ ] 任务从未完成变为完成时，右上角弹出原版配方提示风格（`greyBorder` 底图）弹窗，左侧显示任务图标，右侧两行显示「任务完成」与翻译后的任务标题，伴随音效；领奖时不再次弹出。
  - [ ] HUD 聊天栏不显示 `tzgq.t.xxx$$$...` 原始文本，普通玩家聊天与 `/title` 显示完全正常。
  - [ ] 按 `T` 打开聊天界面翻看历史记录，看不到 `tzgq.t.` 原始消息（也无明显多余空行）。
  - [ ] 一次同时完成 3 个任务时，每隔约 3 秒依次弹出，不重叠刷屏。
  - [ ] 组队模式下完成任务，所有在线的同队成员均各自收到通知。
  - [ ] 与 `WUPOV1.8.81.mcaddon` 同时加载（测试两种资源包先后顺序）：双方 toast 均正常弹出、互不干扰，HUD 聊天栏和按 `T` 聊天历史界面均不漏出 `toast.` 或 `tzgq.t.` 原始消息。
  - [ ] 关闭书本或章节的完成通知开关后，完成任务不再弹窗。

---

## §4 自定义背景图

### 4.1 目标
允许任务作者在书本设置中上传一张自定义 PNG 作为任务图谱画布的背景图，并支持章节级单独覆盖。提供缩放填充方式、透明度与滚动方式选项；同时支持 `prototype` 与 `btb` 两种皮肤，未设置时导出与视觉效果和现状完全一致。

### 4.2 数据和编辑器入口
- **数据结构**：
  - 新增背景配置对象 `BackgroundConfig`：
    ```ts
    export type BackgroundFit = "stretch" | "cover" | "tile";
    export type BackgroundScroll = "fixed" | "scroll";
    export type BackgroundConfig = {
      /** 资源 ID（对应上传的 PNG 资产，如 "book_bg" 或 "ch_nether"） */
      assetId: string;
      /** 填充方式：stretch 拉伸 | cover 铺满裁切 | tile 平铺，默认 "cover" */
      fit?: BackgroundFit;
      /** 不透明度 0.05 ~ 1.0，默认 0.6 */
      opacity?: number;
      /** 滚动方式：fixed 固定在视口 | scroll 跟随画布滚动，默认 "fixed" */
      scroll?: BackgroundScroll;
    };
    ```
  - 挂载位置：
    - 书本级：`QuestConfig`（或项目元数据 `exportSettings`）新增可选 `background?: BackgroundConfig`。
    - 章节级：`Chapter` 新增可选 `background?: BackgroundConfig | null`（`undefined` 继承书本设置，`null` 显式清除本章背景，对象则覆盖书本背景）。
  - 图像字节存储：存入项目备份资产表（与已有的自定义上传图标同机制，Base64 Data URL 持久化在项目 JSON/IndexedDB 中）。
- **尺寸与文件大小上限及超限提示**：
  - **格式**：仅接受 PNG（检查 PNG 文件头魔数）。
  - **分辨率上限**：`1024 × 1024` 像素（宽高均 `≤ 1024px`）。
  - **单文件大小上限**：`512 KB`（导出包内所有背景图总计上限 `2 MB`）。
  - **超限处理**：上传时立即拦截并弹出明确中文提示（例如「背景图尺寸不能超过 1024×1024，当前为 1920×1080」或「背景图文件大小不能超过 512 KB，当前为 820 KB」），不写入状态；导入外部旧备份若超限则在校验器报 `error` 并定位到对应书本/章节。
- **编辑器界面**：
  - 书本设置面板新增「任务图谱背景」卡片：上传 PNG、预览缩略图、清除按钮、填充方式（拉伸 / 铺满裁切 / 平铺）、透明度滑块（5%～100%）、滚动方式（固定 / 跟随画布）。
  - 章节属性面板新增「自定义背景」区：默认显示「继承书本背景」，可切换为「单独上传」或「本章不使用背景」。
  - 编辑器画布与包内预览（`PackagePreview.tsx`）实时同步显示背景图、填充方式、透明度与滚动方式。

### 4.3 导出产物
- 每个被引用的背景图导出至 `Quests_RP/textures/tzgq/bg/<id>.png`（`<id>` 为校验通过的小写字母/数字/下划线配置 ID，如 `book` 或 `ch_<chapterId>`）。
- 未设置背景（或某章节显式禁用）时，不生成 `textures/tzgq/bg/` 目录及任何背景控件。
- **填充方式在基岩版 JSON UI 中的实现**：
  - `stretch`（拉伸）：`keep_ratio: false`，`fill: false`，`size: ["100%", "100%"]`。
  - `cover`（铺满裁切）：`keep_ratio: true`，`fill: true`，`size: ["100%", "100%"]`，父容器 `clips_children: true`（超出部分自动裁切）。
  - `tile`（平铺）：`tiled: true`（基岩版 JSON UI `image` 原生属性，**待实机确认**在缩放画布下的瓦片尺寸；若 `tiled: true` 缩放行为异常，可在导出期按画布尺寸预平铺或降级提示）。

### 4.4 JSON UI 结构与层级
两种皮肤（`prototype` 与 `btb`）统一按滚动方式放在两个精确位置，均位于**书本底图之上、普通连线之下**：

1. **固定模式（`scroll: "fixed"`）**：
   - 放在 `graph` 面板内、与 `page_layer` / `graph_port` 同级，位于 `layer: 0`（`graph` 已有 `clips_children: true`）。
   - 累计层级（从书本根算起）：`tzgq_page (2) + graph (2) + custom_bg (0) = 4`。
   - 对比：书本画布底图 `canvas_shade` 为 `2 + 1 = 3`；普通连线 `edge_*` 为 `2 + 2 + 1 + 1 = 6`（滚动页内为 `57+`）。满足 `3 < 4 < 6`。
2. **跟随画布模式（`scroll: "scroll"`）**：
   - 放在 `page_layer` 内部最底层，位于 `layer: 0`（普通连线 `edge_*` 为 `layer: 1`）。
   - 非滚动页累计层级：`2 + 2 + 1 + 0 = 5`（满足 `3 < 5 < 6`）。
   - 滚动页累计层级：`2 + 2 + 1 + 50 + 0 + 1 + 0 = 56`（普通连线为 `57`，满足 `< 57 << 300`）。

**层级表更新（实现时同步写入 `docs/spec/v1-baseline.md`）**：

| 控件 | 从书本根起累计层级 | 说明 |
| --- | --- | --- |
| 书本画布底图 `canvas_shade` | `2 + 1 = 3` | 皮肤原底图 |
| 自定义背景（固定模式 `custom_bg`） | `2 + 2 + 0 = 4` | 在 `graph` 内，不随画布滚动 |
| 自定义背景（跟随模式 `custom_bg`） | 非滚动 `5` / 滚动估算 `56` | 在 `page_layer` 内，随画布滚动 |
| 普通连线 `edge_*` | 非滚动 `6` / 滚动估算 `57` | 在自定义背景之上 |
| 悬停彩线 `hover_edge_*` | 非滚动 `10` / 滚动估算 `61` | 在普通连线之上、节点图案之下 |
| 任务节点图案 / 悬停光圈 | 非滚动 `12~14` / `18`；滚动 `63~65` / `69` | 在背景与连线之上 |

### 4.5 运行时脚本
无改动。自定义背景纯为静态资源包贴图与 JSON UI 控件，不占用箱子槽位。

### 4.6 兼容与降级
- 未设置背景图时，生成结果与现行导出**逐字节一致**（`editor-ui-parity.test.ts` SHA-256 快照不变）。
- 若背景资产引用丢失（如手动编辑 JSON 删掉了资产），校验器报 `error` 阻止损坏导出；预览中安全降级为无背景。
- `custom_bg` 为纯 `type: "image"`，不设 `consume_hover_events`，不影响画布滚动、节点点击与悬停。

### 4.7 测试与实机验收项
- **单元测试**：
  - 未设置背景时，不生成 `textures/tzgq/bg/*`，不生成 `custom_bg` 控件，现有导出包 SHA-256 快照不变。
  - 设置书本背景与章节覆盖背景时，验证导出文件 `textures/tzgq/bg/<id>.png` 存在且未被引用的背景不打包。
  - 验证 `prototype` 与 `btb` 两种皮肤下 `canvas_shade (3) < custom_bg (4 或 5/56) < edge_* (6 或 57) < hover_edge_* < 节点图案`。
  - 验证分辨率 `> 1024px`、单图 `> 512 KB`、总大小 `> 2 MB`、非 PNG 文件均被校验拒绝并给出中文错误提示。
- **实机验收清单**：
  - [ ] 未设置背景的旧项目导出后，外观与之前完全一致。
  - [ ] `prototype` 与 `btb` 两种皮肤下，自定义背景显示在书本底图之上、连线与节点之下，透明度生效。
  - [ ] 分别验证「拉伸」「铺满裁切」「平铺」三种填充方式在桌面与手机屏幕下显示正常、无溢出画布边框。
  - [ ] 分别验证「固定」与「跟随画布滚动」在超高滚动页中的效果，滚动流畅且不挡住节点点击。
  - [ ] 章节覆盖背景和「本章不使用背景」生效；编辑器画布与包内预览与游戏内一致。

---

## §5 实现顺序和验收

### 5.1 PR 拆分与实现顺序

严格按以下顺序逐个推进，每项独立提 PR，未验证的假设先在实机确认后再合入主干：

1. **实现 PR 1（§1 详情描述竖向滚动）**：改动集中、风险最低，复用已验证的 `common.scrolling_panel`，顺带实机核对滚动区与悬浮提示/确认弹窗的相对层级。
2. **实现 PR 2（§2 图标轮播：通用图标序列 + 多变种实体）**：顺手实机记录 `flip_book` 小数 `fps` 行为，最终统一按 `fps: 1`（每帧 1 秒）落地统一 `IconSequence` 导出管线、长图拼接、导出开关，并同步将编辑器 `entityArtMotion.ts` 间隔改为 `1000ms`。
3. **实现 PR 3a（§3 HUD Toast 独立原型）**：仅验证最小闭环——`tzgq.t.` 聊天通道、`textures/ui/greyBorder` 原版配方底图布局、HUD 聊天栏与按 `T` 聊天历史界面（`chat_screen.json`）隐藏，以及**与 `WUPOV1.8.81.mcaddon` 两种加载顺序的共存实测**。
4. **实现 PR 3b（§3 任务完成通知完整实现）**：基于原型结论落地编辑器开关、脚本每玩家 3 秒队列、组队与隐藏/保密任务规则及全量测试。
5. **实现 PR 4（§4 自定义背景图）**：落地书本/章节背景上传与校验、两种皮肤导出、`v1-baseline.md` 层级表更新与画布/预览同步。

### 5.2 跨项通用单元测试要求
- 每个 PR 在对应功能关闭或未配置时，必须验证 `tests/export/editor-ui-parity.test.ts` 的既有基线包行为不受破坏；若因必要结构升级导致快照变化，须在 PR 描述中逐项说明原因。
- 所有新增 JSON UI 控件必须通过 `selfCheck` 与「不含 `" or "`」绑定检查。
- 每次改动涉及层级的 PR，必须用 `cumulativeUiLayer` 断言关键层级不等式并同步更新 `docs/spec/v1-baseline.md`。
