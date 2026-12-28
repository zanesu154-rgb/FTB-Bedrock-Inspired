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

## §3 任务完成通知（HUD Toast 适配器）

### 3.1 目标
当玩家的一个任务从「未完成」首次变为「已完成」（包含可重复任务冷却后再次完成）时，在屏幕右上角弹出任务完成通知，显示任务图标、「任务完成」字样与本地化任务标题，并播放提示音。

由于基岩版 JSON UI 存在两条实机确认的冲突规律——**同一控件上只有一条 `#visible` 规则生效**，且**整段重写同一原版控件时后加载者赢**——BTB 采用**弹窗适配器**模式：运行时优先检测并复用世界内已安装的外部弹窗系统（WUPO > BedrockAdvancements），仅在没有外部弹窗时使用 BTB 自带的 `CUSTOMHUD:` 标题通道弹窗。

### 3.2 适配器架构与检测优先级

1. **统一入口（`Quests_BP/scripts/ui/toast.js`）**：
   - `notify(player, { icon, titleKey, toastId })` 按当前适配器把一条通知送进该玩家自己的队列。
   - `enqueueQuestToast(player, campaign, quest, snapshot)` 先看章节开关，再看完成后的可见性，然后发给应收的玩家。同一玩家同一任务仍有 `1500ms` 冷却。
2. **启动检测与缓存**：
   - 脚本启动时调用 `initToastAdapter()`，通过 `ItemTypes.get` / `ItemTypes.getAll` / `EntityTypes.getAll` 探测各包特有标识并缓存结果，不在每次弹窗时重复检测：
     - **WUPO（`wupo`）**：检测 `ms:book_of_knowledge` / `ms:gongfa_scroll` / `ms:elixir_chenlusui`。
     - **BedrockAdvancements（`ba`）**：检测 `ba:advancement_book` / `ba:book_of_advancements` / `ba:advancements_book` / `ba:book` 或 `ba:` 命名空间标识。
     - **BTB 自带（`btb`）**：兜底。
   - 选中外部适配器发送失败时，自动退回 BTB 自带弹窗。
3. **三套适配器协议**：
   - **WUPO 适配器**：按 WUPO `MS_BP/scripts/core/toast.js` 协议发送 `player.sendMessage({ rawtext: [{ text: "toast." + icon(150, "$") }, { text: bg(50, "$") }, { translate: titleKey }] })`（默认底图 `textures/ui/questbook/toast_task`）。叠放、上移、聊天隐藏全部由 WUPO 自身处理。
   - **BedrockAdvancements 适配器**：按标题协议发送 `"CUSTOMHUD:ba_toast:" + 状态("[i]"/"[o]"/"[h]") + 类别(20) + 标题键(200) + 图标(200)`，按玩家排队依次发送 `[i]` → `[o]` → `[h]`；类别固定为 `tzgq_quest`，BTB 语言包提供 `ba.toast.tzgq_quest = 任务完成 / Quest Complete`。只按协议对接，不复制第三方代码或资源。
   - **BTB 自带适配器**：使用标题通道 + `CUSTOMHUD:` 共享约定（前缀 `CUSTOMHUD:tzgq_toast:`）。一条展示标题为 `"CUSTOMHUD:tzgq_toast:[s]"` 加最多 5 个槽位，每槽 71 字符：标记字母 `A`～`E` + 状态字母 `i`/`h`/`o`/`u` + 编号 `q0001` + 图标路径（64，`$` 补齐）。语言键为 `tzgq.toast.q0001`。同时显示数可配置 1～5（默认 5），超出进入每玩家队列。空槽不显示。`i` 滑入、`h` 停留、`o` 滑出、`u` 上移（各 0.5 秒）。锁存使用全局 `binding_name_override` + `visibility_changed`。发送标题前后遵守 `customhud:busy`，避免其他包的 `/title` 冲掉当前弹窗，也不冲掉别人的标题。

### 3.3 数据和编辑器入口
> v1.17.4 起，样式和同时显示数跟项目一起保存，文字和颜色可以修改，见 [toast-editing.md](toast-editing.md)。

- **导出设置（书本开关）**：
  - `completionToastEnabled`（默认 `true`）与 `toastStyle`（「弹窗样式」，v1.17.4 起在任务属性里设置：`auto` 自动（默认）/ `btb` BTB 自带 / `wupo` 主包 / `ba` BedrockAdvancements）、`toastMaxVisible`（1～5，默认 5），写入 `Quests_BP/scripts/generated/settings.js`。
- **章节属性**：
  - `completionToast?: "on" | "off"`。缺省为跟随书本。编辑器选项为「跟随书本 / 开启 / 关闭」。导出到 `quests_config.js` 的章节对象；跟随书本时省略该字段。
  - 运行时先看章节：`off` 不通知，`on` 通知，缺省再看书本开关 `completionToastEnabled`。
  - `Quests_RP/ui/hud_screen.json` 在书本开关开启，或任一章节为 `on` 时导出。书本关闭且没有任何章节开启时不导出该文件，脚本也不发送通知。这样章节强制开启时，BTB 自带弹窗仍有界面接收 `CUSTOMHUD:tzgq_toast:`，不会把协议标题画在屏幕中央。

### 3.4 导出产物与语言键
- **底图**：原版内置 `textures/ui/greyBorder`（`nineslice_size: 4`），无需复制到 BTB 资源包。
- **语言键**（`zh_CN.lang` & `en_US.lang`）：
  - `tzgq.ui.toast_complete`：`任务完成` / `Quest Complete`
  - `ba.toast.tzgq_quest`：`任务完成` / `Quest Complete`
- **资源包**：
  - 仅导出 `Quests_RP/ui/hud_screen.json`（**不导出 `chat_screen.json`**，不触碰 `chat_grid_item`）。
- **行为包**：
  - `Quests_BP/scripts/generated/toastIcons.js`、`Quests_BP/scripts/generated/settings.js`、`Quests_BP/scripts/ui/toast.js`。

### 3.5 JSON UI 结构与层级（BTB 自带）
严格遵守 `v1-baseline.md` 硬规则：只用 `modifications`（`insert_front` / `insert_back`），不整段重写任何原版控件，不使用 `" or "`。

1. **原版标题隐藏（6 个控件 `modifications` `insert_back`）**：
   - 在 `hud_title_text/title_frame`、`hud_title_text/title_frame/title`、`hud_title_text/title_frame/title_background`、`hud_title_text/subtitle_frame`、`hud_title_text/subtitle_frame/subtitle`、`hud_title_text/subtitle_frame/subtitle_background` 上追加 `{ binding_name: "#hud_title_text_string", binding_type: "global" }` 与 `#visible = (not (('%.10s' * #hud_title_text_string) = 'CUSTOMHUD:'))`，与 `CUSTOMHUD:` 共享约定逐字一致。
2. **最多 5 个槽位（`root_panel` `modifications` `insert_front` 挂载 `tzgq_toast_root`）**：
   - `hud_title_text_factory` 为每个标题新建一份 `tzgq_toast_stack`，它直接读取这个标题。旧版中间有一个锁存控件 `tzgq_toast_latch`，用自己的 `#visible` 触发保存标题，`#visible` 又取决于保存的标题；游戏会报「binding loop detected」，因此移除。代价：弹窗显示期间，其他包的 `/title` 会让弹窗提前消失，到下一次更新时恢复。
   - `tzgq_toast_stack` 按导出的同时显示数（1～5，默认 5）生成 `tzgq_toast_slot_0`…，`size: [160, 32]`，`layer: 120`，纵向间距 34。每个槽位自行解析 71 字符（标记字母 + 状态字母 + `q0001` + 64 字符图标），标题行用 `('tzgq.toast.' + #tzgq_id)` 且 `localize: true`。显示条件为 `(#tzgq_show and (('%.1s' * #tzgq_id) = 'q'))`，空槽不出现。状态字母通过 `offset: "$slot_offset"` 选择 0.5 秒位移动画：默认值是该槽静止坐标，`i` 从右侧滑入、`o` 滑出后停在屏外、`u` 从下一格上移、`h` 保持默认坐标。不使用 `anims` 数组，也不引用 `wait` 动画。三种适配器播放 `random.orb`。全部结束后脚本发送 `CUSTOMHUD:tzgq_toast:[h]`。

### 3.6 谁会收到通知
- **章节开关**：见 §3.3。关闭的章节不弹窗，其他章节照常。
- **组队**：队伍任务从未完成变为已完成时，通知所有在线的同队成员。每人走自己的队列（适配器按世界检测结果，队列按玩家）。同一战役、同一队伍、同一任务、同一次完成（进度 `revision`）只发一轮；可重复任务下一次完成会再次通知。不在该队的在线玩家不收到。去重集合最多保留 512 条，再写入时删掉最早的一半。
- **隐藏与保密**：按完成后该玩家在任务书里能否看到这个任务。保密任务完成后揭晓，弹窗使用真实图标和真实标题（`tzgq.toast.q0001`），不用问号占位。隐藏任务若完成后书本仍不显示（依赖未满足或前瞻路径仍被挡住），不通知；解锁后能看见的隐藏任务照常通知。判断隐藏任务时不使用「已完成即可见」这条书本捷径，避免完成后仍藏着的任务被弹出来。
- **收集类即时检测**：`main.js` 订阅 `world.afterEvents.playerInventoryItemChange`（`@minecraft/server` 2.4.0），同 tick 内多次变化合并到下一 tick 执行一次 `inspectCollect`（只查非消耗 `collect` 条件）。`conditions/poll.js` 纳入非消耗 `collect` 条件作为 20 tick 轮询兜底，沿用现有每 tick 预算。

### 3.7 测试与实机验收项
- **单元测试**：
  - 断言 `hud_screen.json` 仅使用 `modifications`（`root_panel` + `hud_title_text`），不含 `chat_grid_item`、不导出 `chat_screen.json`、不含 `" or "`，且包含 `CUSTOMHUD:` 逐字隐藏表达式与按配置生成的 1～5 槽绑定。
  - 断言 `zh_CN.lang` / `en_US.lang` 同时包含 `tzgq.ui.toast_complete`、`ba.toast.tzgq_quest` 与任务键 `tzgq.toast.q0001`。
  - 运行时单测：验证自动检测优先级（WUPO > BA > BTB）、缓存、强制样式覆盖、失败回退 BTB、WUPO 载荷、BA `[i]/[o]/[h]` 队列与节奏、BTB 每槽 71 字符（标记字母 + `i`/`h`/`o`/`u` + `q0001` + 64 字符图标）、最多 5 槽、超出排队、`playerInventoryItemChange` 同 tick 合并与 20 tick 轮询兜底。
  - 章节 `off` 不通知；跟随书本时随书本开关；章节 `on` 在书本关闭时仍通知。组队时在线队员各收到一次，队外玩家收不到，同一完成不重复。隐藏任务完成后仍不可见时不通知；保密任务完成后用真实图标和 `q0001` 编号通知。
  - 书本关闭且某章为 `on` 时导出包含 `hud_screen.json`；书本关闭且没有章节开启时不包含该文件，脚本不发送任何通知。组队去重超过 512 条时丢掉最早的一半，被丢掉的完成可以再次通知，留下的不重复。
- **实机验收清单**：
  - [ ] 只装 BTB：自带弹窗即时出现、最多同时 5 个，滑入/滑出/上移正常，超出的依次排队；聊天栏与聊天历史无多余消息；普通 `/title` 正常显示；内容日志没有 binding loop。
  - [ ] BTB + WUPO：自动选用 WUPO 弹窗，与 WUPO 自身弹窗一起叠放上移。
  - [ ] BTB + BedrockAdvancements：自动选用 BA 弹窗，第一行显示「任务完成」。
  - [ ] 三包同装：按优先级选用 WUPO 弹窗，且不影响另外两个包自身功能。
  - [ ] 收集类目标（捡掉落物/合成/熔炉/`/give`/中键拿取）1～2 tick 内即时检测并弹窗。
  - [ ] 关闭某一章的完成通知后，该章任务完成不弹窗，其他章节照常。
  - [ ] 两人同队，一人完成队伍任务，两人都收到通知。
  - [ ] 保密任务完成后弹窗显示真实图标和标题；隐藏任务在完成后仍不可见时不弹窗。

---

## §4 自定义背景图

### 4.1 目标
允许任务作者上传一张自定义 PNG 作为任务图谱画布的背景图。书本、章节、页面都可以设置，生效顺序是页面、章节、书本。提供填充方式、透明度、滚动方式，以及可选的放置区域。同时支持 `prototype` 与 `btb` 两种皮肤。没有设置背景的项目，导出与现在逐字节一致。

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
      /**
       * 放置区域，GUI 单位。固定模式相对于视口，跟随模式相对于页面。
       * 省略时使用第 4.3 节的默认区域。
       */
      placement?: { x: number; y: number; width: number; height: number };
    };
    ```
  - `placement` 的 `x`、`y`、`width`、`height` 都是有限数，`width` 和 `height` 必须大于 0。填充方式作用在这块矩形里，不作用在整页或整个视口上。
  - 挂载位置：
    - 书本级：`QuestConfig` 新增可选 `background?: BackgroundConfig`。
    - 章节级：`Chapter` 新增可选 `background?: BackgroundConfig | null`（`undefined` 继承书本，`null` 表示本章不使用背景，对象则覆盖书本）。
    - 页面级：`Page` 新增可选 `background?: BackgroundConfig | null`（`undefined` 继承章节，`null` 表示本页不使用背景，对象则覆盖章节）。
  - 生效顺序是页面、章节、书本。页面是 `null` 时本页没有背景，即使章节或书本有图。页面未设置时看章节：章节是 `null` 则本章所有未单独设置的页面都没有背景；章节未设置时用书本。书本也没有时，这一页没有背景。
  - 图像字节存储：存入项目备份资产表（与已有的自定义上传图标同机制，Base64 Data URL 持久化在项目 JSON/IndexedDB 中）。
- **尺寸与文件大小上限及超限提示**：
  - **格式**：仅接受 PNG（检查 PNG 文件头魔数）。
  - **分辨率上限**：`1024 × 1024` 像素（宽高均 `≤ 1024px`）。
  - **单文件大小上限**：`1 MB`（导出包内所有背景图总计上限 `20 MB`）。
  - **超限处理**：上传时立即拦截并弹出明确中文提示（例如「背景图尺寸不能超过 1024×1024，当前为 1920×1080」或「背景图文件大小不能超过 1 MB，当前为 1200 KB」），不写入状态；导入外部旧备份若超限则在校验器报 `error` 并定位到对应书本、章节或页面。
- **编辑器界面**：
  - 「皮肤」页的「任务图谱背景」卡片：上传 PNG、预览缩略图、清除按钮、填充方式（拉伸 / 铺满裁切 / 平铺）、透明度滑块（5%～100%）、滚动方式（固定 / 跟随画布）。卡片下方有一行说明：「章节和页面可在各自属性里单独设置背景」。
  - 章节属性里的「自定义背景」：跟随书本（默认）/ 单独上传 / 本章不使用背景。
  - 页面属性里同样有「自定义背景」：跟随章节（默认）/ 单独上传 / 本页不使用背景。选中页面时就能看到，不必先在树里点章节本身。
  - 页面属性和章节属性都显示「当前生效的背景来自：书本 / 章节 / 本页」，并给出跳到那一处设置的链接。章节属性只可能来自书本或本章。来源按上面的生效顺序判断：某一级写了对象或显式不用背景，来源就是这一级。
  - 背景默认锁定。背景设置里有「解锁调整」开关，只存在于当前编辑会话，不写入配置。解锁后，画布上画出当前页生效背景的边框，以及拖动和缩放手柄；按住 Shift 缩放时保持宽高比。解锁期间节点不能拖动，避免和背景手柄抢操作。重新锁定后恢复节点编辑。
  - 「重置位置」清除 `placement`，回到第 4.3 节的默认区域。
  - 编辑状态和玩家视角的差别见第 4.5 节。上传后的图片地址和尺寸只生成一次，画布、缩略图和包内预览共用；换图或删除时才重新生成并释放旧地址。尺寸只读 PNG 文件头。平铺用重复图案，不按格子逐块生成元素。

### 4.3 导出产物
- 每个被引用的背景图导出至 `Quests_RP/textures/tzgq/bg/<id>.png`（`<id>` 为校验通过的小写字母/数字/下划线配置 ID，如 `book`、`ch_<chapterId>` 或 `pg_<pageId>`）。
- 某一页最终没有生效背景时，不为这一页生成背景控件。全书都没有背景时，不生成 `textures/tzgq/bg/` 目录。
- 放置区域写成背景图片控件的 `offset` 和 `size`。父控件已经 `clips_children: true`，超出放置区域的部分由填充方式自己裁切，不另加一层裁切。
- **没有设置 `placement` 时的默认区域**：
  - 固定模式：等于整个视口，`offset: [0, 0]`，`size: ["100%", "100%"]`，与现在的导出一致。
  - 跟随模式：宽度等于视口宽度，高度按图片宽高比算出（`视口宽度 × 图高 / 图宽`），放在页面顶部，`offset: [0, 0]`。超高页面里图片保持原比例，不再被拉满整页再裁切。
- **设置了 `placement` 时**：`offset` 为 `[x, y]`，`size` 为 `[width, height]`，单位是 GUI。固定模式的坐标相对视口，跟随模式的坐标相对页面。
- **填充方式作用在这块放置区域上**：
  - `stretch`（拉伸）：`keep_ratio: false`，`size` 等于放置区域。
  - `cover`（铺满裁切）：`size` 等于放置区域，按图片与放置区域的宽高比计算居中 `uv` / `uv_size`。
  - `tile`（平铺）：`tiled: true`，`size` 等于放置区域（基岩版 JSON UI `image` 原生属性，**待实机确认**在缩放画布下的瓦片尺寸；若 `tiled: true` 缩放行为异常，可在导出期按放置区域预平铺或降级提示）。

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

### 4.5 编辑状态与玩家视角
编辑状态下，背景始终画在页面坐标里，位置等于游戏中把这一页滚动到顶部时背景所在的位置。画布平移和缩放时，背景和节点一起动。固定模式「不随滚动」不在编辑画布里模拟。

玩家视角预览才体现滚动差异：预览内容滚动时，固定背景留在视口里不动，跟随背景随页面内容一起移动，与游戏内 JSON UI 一致。

### 4.6 运行时脚本
无改动。自定义背景纯为静态资源包贴图与 JSON UI 控件，不占用箱子槽位。

### 4.7 兼容与降级
- 未设置背景图时，生成结果与现行导出**逐字节一致**（`editor-ui-parity.test.ts` SHA-256 快照不变）。
- 若背景资产引用丢失（如手动编辑 JSON 删掉了资产），校验器报 `error` 阻止损坏导出；预览中安全降级为无背景。
- `custom_bg` 为纯 `type: "image"`，不设 `consume_hover_events`，不影响画布滚动、节点点击与悬停。

### 4.8 测试与实机验收项
- **单元测试**：
  - 未设置背景时，不生成 `textures/tzgq/bg/*`，不生成 `custom_bg` 控件，现有导出包 SHA-256 快照不变。设置了 `placement` 的项目才会写出 `offset` / `size` 数字；没写 `placement` 的固定背景仍是 `["100%", "100%"]`。
  - 书本、章节、页面三级覆盖的组合（继承、单独上传、显式不用）在编辑器的生效结果和导出控件上一致。未被引用的背景不打包。
  - 跟随模式未设置 `placement` 时，导出高度等于视口宽度乘以图片宽高比，贴在页面顶部，不是整页 `100%`。
  - 验证 `prototype` 与 `btb` 两种皮肤下 `canvas_shade (3) < custom_bg (4 或 5/56) < edge_* (6 或 57) < hover_edge_* < 节点图案`。
  - 验证分辨率 `> 1024px`、单图 `> 1 MB`、总大小 `> 20 MB`、非 PNG 文件均被校验拒绝并给出中文错误提示。
- **实机验收清单**：
  - [ ] 未设置背景的旧项目导出后，外观与之前完全一致。
  - [ ] `prototype` 与 `btb` 两种皮肤下，自定义背景显示在书本底图之上、连线与节点之下，透明度生效。
  - [ ] 分别验证「拉伸」「铺满裁切」「平铺」三种填充方式在放置区域内显示正常。
  - [ ] 书本、章节、页面各上传一次，编辑器、玩家视角和游戏内都生效；页面覆盖章节，章节覆盖书本。
  - [ ] 编辑状态下背景按「滚动到顶部」的位置摆放，并随画布平移和缩放移动。
  - [ ] 玩家视角里，固定背景不随滚动移动，跟随背景随内容移走。超高页的跟随背景保持原比例贴在页面顶部，不再被放大裁切。
  - [ ] 解锁后可以拖动和缩放背景，Shift 保持比例；锁定后又能拖节点。重置位置回到默认区域。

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

### 玩家视角滚动条同步

预览将 common.scrolling_panel 展开为原生可滚动内容和不占布局的控件。图谱按实际溢出展示水平和垂直滑块，电脑目标允许双向滚动。手机目标只允许纵向滚动，导出校验不变。描述和章节只纵向滚动。隐藏浏览器轨道，使用导出 graph_scroll_thumb 的贴图和透明度。滑块长度按视口占内容的比例，拖动按预览缩放换算，箭头每次移动 15 GUI 单位（原版 ui_common.json 的 scroll_view_control.scroll_speed）。不改导出或编辑画布。

预览图谱的视口尺寸直接使用导出的 graph 或 graph_port 内框，滚动面板填满内框，两侧滚动条内边距均为零。滚动内容只取页面宽高，手机目标的内容宽度最多为视口宽度，不能计入编辑区留白、侧栏、抽屉或诊断提示。较小的页保留导出的居中位置，超宽页从左端开始。手机超宽时，虚线、斜纹及“手机可视宽度 N”标签在图谱右侧的独立提示层绘制，不参与滚动或鼠标命中。只有实际超出的方向可滚动，滑动范围为该方向页面尺寸减去内框尺寸。

黄色侧线表示宽度上限。编辑器没有底部警戒线，竖向贴边以导出内框实际高度为准。宽度贴线时电脑书框为 512×280，手机为 360×170，两边各扣除默认皮肤 1 或 BTB 皮肤 3 个 GUI 单位的边框。四种组合均验证贴边时无滚动条和滚动距离，加宽 50 时电脑可横移 50 个 GUI 单位，手机仅显示超宽提示，横向滚动范围仍为零。
