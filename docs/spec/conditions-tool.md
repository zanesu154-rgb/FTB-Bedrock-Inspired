# 条件修饰：手持物品与目标方块（v1.3.x）

> 第一版（2026-12-17）。来自 DC 社区建议：
> 1. 「使用物品」可以指定对哪种方块使用（例如对草方块使用骨粉）；
> 2. 「破坏方块」可以指定用什么工具破坏。
>
> 本规范在 [条件修饰：在哪里、什么时候](conditions-when.md) 的 `when` 上新增两个字段，规则、校验和导出方式与它一致。

## 1. 目标

| 字段 | 含义 | 适用条件 |
| --- | --- | --- |
| `when.held` | 发生这件事时，玩家主手拿着指定物品（或空手） | `break_block`、`kill`、`interact_entity` |
| `when.onBlock` | 物品是对着指定方块使用的 | 仅 `use_item` |

- 与 `when` 的其他字段同时满足才记数；不写就不检查。
- `place_block` 不加 `held`：放下的方块本身就是手上的物品。`use_item` 不加 `held`：被使用的物品本身就是手上的物品。
- 其他类型写这两个字段是校验错误，定位到该字段。

## 2. 数据结构

```ts
type When = {
  // ……conditions-when.md 已有字段
  /** 主手物品。itemIds 命中任意一个，或物品带 itemTag；empty 表示空手。三者至少一个 */
  held?: { itemIds?: string[]; itemTag?: string; empty?: true };
  /** 仅 use_item：被使用的目标方块，命中任意一个即可 */
  onBlock?: { blockIds: string[] };
};
```

- `held.itemIds`：1–8 项 `ResourceId`；`held.itemTag`：`ResourceId`（如 `minecraft:is_pickaxe`）。
- `held.empty` 与 `itemIds`/`itemTag` 可以同时出现，表示“空手或这些物品”。
- `onBlock.blockIds`：1–8 项 `ResourceId`。
- 序列化规则沿用 `when`：只写出有值的字段，没有修饰的条件导出逐字节不变。

## 3. 运行时取值

| 条件 | 事件 | 手持物品取自 | 目标方块取自 |
| --- | --- | --- | --- |
| `break_block` | `playerBreakBlock` | `itemStackBeforeBreak`（破坏前的工具，不受耐久耗尽影响） | — |
| `kill` | `entityDie` | 击杀者为玩家时，死亡那一刻其主手物品（`equippable` 主手槽） | — |
| `interact_entity` | `playerInteractWithEntity` | `beforeItemStack`（交互前的物品，例如被用掉的命名牌、拴绳） | — |
| `use_item` + `onBlock` | `playerInteractWithBlock` | — | `block.typeId` |

- **`use_item` 加了 `onBlock` 后改用 `playerInteractWithBlock` 记数**，不再走现有的 `itemUse` 路径；物品取 `beforeItemStack`。只在 `isFirstEvent` 为真时记数，按住不放只算一次。
- **`kill` 的局限**：远程击杀（弓、弩、三叉戟投掷）取的是死亡那一刻主手里的物品，玩家射完立刻换手会对不上；宠物、陷阱等非玩家直接击杀不记数（与现有 `kill` 一致）。编辑器在 `kill` 的 `held` 旁提示这一点。
- **`onBlock` 的局限**：基岩版里有些“使用”不算对方块交互，打开 `onBlock` 后不会记数，例如投掷物、食物、桶对液体使用。编辑器在选择这类物品时提示“此物品对方块使用可能不会被识别”，名单写在 `src/schema/useOnBlock.ts`，可按实测补充。
- 物品标签判断用 `ItemStack.hasTag`；附魔、命名、耐久不参与判断。

## 4. 编辑器

- 适用条件的「发生条件」区域新增：
  - **手持物品**：物品多选（最多 8 个）+ 物品标签输入 + “空手”复选框。
  - **对方块使用**（仅使用物品）：方块多选（最多 8 个）。
- 摘要文字追加：`用 {物品} 破坏 {方块}`、`对 {方块} 使用 {物品}`、`空手击杀 {实体}`。
- 依赖统计（引用检查、可选附属包的章节需求、导出主包依赖）计入 `held` 和 `onBlock` 中的物品和方块。

## 5. 校验

| 级别 | 规则 |
| --- | --- |
| 错误 | `held` 或 `onBlock` 写在不适用的条件类型上 |
| 错误 | `held` 三项都没填；`onBlock.blockIds` 为空 |
| 警告 | `use_item` 的物品在“对方块使用可能不会被识别”名单中且开启了 `onBlock` |
| 警告 | `break_block` 的 `held` 只有空手，而目标方块需要工具才会掉落（仅提示，不影响记数） |

## 6. 测试

- Schema：字段往返、边界、不适用类型报错；无修饰时导出不变。
- 运行时（mock 事件）：破坏时工具匹配 / 不匹配 / 空手；击杀时主手匹配；与实体交互时用交互前物品判断；`onBlock` 只在命中方块且 `isFirstEvent` 时记数，未命中不记数；物品标签匹配。
- 编辑器：表单、摘要、依赖统计。

## 7. 实机检查

1. 「用铁镐破坏 10 个石头」：用木镐破坏不计数，换铁镐计数。
2. 「对草方块使用骨粉 3 次」：对泥土使用不计数，对草方块计数；按住不放只算一次。
3. 「空手击杀 1 只僵尸」：拿剑击杀不计数，空手击杀计数。
4. 「用命名牌与狼交互」：命名牌用掉后仍正确计数。
