# 任务书道具与包图标

> 2026-12-18。来源：DC 社区建议（¿Blatant：书本身应可编辑——名称、合成配方、贴图）；作者追加：可自选导出包的 pack_icon。

## 1. 现状

- 物品 `tzgq:quest_book`（`public/template/Quests_BP/items/quest_book.json`），贴图固定为原版 `textures/items/book_written`，名称为语言键 `tzgq.ui.book`。
- 配方固定为无序合成「书 + 指南针」，拿到指南针后解锁（`Quests_BP/recipes/quest_book.json`）。
- 编辑器只有“新玩家自动获得任务书”开关（`grantStarterBook`）。
- BP / RP 的 `pack_icon.png` 固定用模板自带图标。

## 2. 目标

在编辑器新增「任务书道具」面板（项目设置内，与导出设置同级），可设置名称、贴图、配方、开局赠送与包图标。全部可选，未设置时导出结果与现在**逐字节相同**（沿用可选注入的做法，parity 快照不变）。

物品 ID `tzgq:quest_book` 不开放修改：脚本、界面与已有存档都依赖它。

## 3. 数据

项目配置新增可选字段 `bookItem`（随备份、社区模板一起保存；schema 迁移为纯新增）：

```
bookItem?: {
  name?: { [locale]: string }          // 8 种语言，各 ≤ 48 字符；缺省语言回退到默认翻译
  icon?: IconRef                       // 复用任务图标的引用：原版物品 / 导入附属包图标 / 上传图片
  glint?: boolean                      // 附魔光效
  recipe?: { kind: "none" }
         | { kind: "shapeless", ingredients: ItemRef[] }            // 1–9 个
         | { kind: "shaped", pattern: (ItemRef | null)[] }          // 长度 9，按 3×3 行优先；至少一个非空
  unlock?: { kind: "always" } | { kind: "items", items: ItemRef[] } // 1–8 个，拥有任一即解锁
  packIcon?: { kind: "upload", asset: AssetId } | { kind: "book" }  // 缺省：模板默认图标
}
```

- `grantStarterBook` 保持原位置与默认值，只把开关移到新面板显示。
- `ItemRef` 复用条件工具里的物品选择（原版 + 已导入附属包物品，可带数据值）。

## 4. 编辑器

面板分四块，顶部有一个实时预览：道具图标 + 名称 + 光效，旁边是配方网格。

1. **名称**：默认语言一个输入框，展开后可分别填 8 种语言。
2. **贴图**：沿用任务图标选择器（原版 / 附属包 / 上传）。上传限 PNG、正方形、16–64 px、≤ 64 KiB；其他尺寸给出提示并拒绝。「附魔光效」开关。
3. **配方**：三个选项——无配方 / 无序合成 / 有序合成（3×3 网格，点格子选物品，可清空）。默认显示当前配方「书 + 指南针」。解锁：始终解锁 / 拥有以下任一物品时解锁（默认：指南针）。选“无配方”且关闭开局赠送时提示“玩家将无法获得任务书，只能用命令给予”。
4. **开局赠送**：原 `grantStarterBook` 开关。
5. **包图标**：默认 / 用任务书贴图生成 / 上传。上传限 PNG、正方形、64–512 px、≤ 256 KiB。“用任务书贴图生成”：把贴图按最近邻放大到 128×128，居中放在 `#2B2A27` 底上，四周留 16 px。

引用了未导入的附属包物品时，按现有附属包依赖规则提示（可选附属包下给出与章节依赖相同的警告）。

## 5. 导出

| 设置 | 导出改动 |
| --- | --- |
| `name` | 各语言 `.lang` 中 `tzgq.ui.book` 改为自定义值（同时用于书内标题，保持一致） |
| `icon` 原版 | `item_texture.json` 中 `tzgq_quest_book.textures` 指向该原版贴图路径 |
| `icon` 附属包 / 上传 | 与任务图标相同的复制方式写入 RP（上传图片放 `textures/items/tzgq_quest_book.png`），`item_texture.json` 指向它 |
| `glint` | 物品 JSON 加 `"minecraft:glint": true` |
| `recipe.kind = none` | 不输出 `recipes/quest_book.json` |
| `shapeless` / `shaped` | 输出对应 `minecraft:recipe_shapeless` / `minecraft:recipe_shaped`（`pattern` 按实际用到的行列裁剪，`key` 用单字符 A–I） |
| `unlock` | `always` → `"unlock": { "context": "AlwaysUnlocked" }`；`items` → `[{ "item": … }]` 列表 |
| `packIcon` | BP 与 RP 的 `pack_icon.png` 同时替换 |

- 导出自检（`selfCheck`）增加：配方物品 ID 均存在于原版或已导入附属包；配方 `key` 与 `pattern` 一致；贴图文件存在。
- 社区投稿：包图标作为卡片缩略图的候选（第二期再接入，本期只保证随备份保存）。

## 6. 测试

- 未设置 `bookItem` 时导出与当前快照逐字节一致。
- 每个字段单独设置时只改动表中对应文件；各配方类型、解锁方式的 JSON 快照。
- 上传校验（尺寸、格式、大小）；包图标生成像素对比。
- 名称 8 语言写入 `.lang`；缺省语言回退。
- 备份往返、旧备份迁移、社区模板导入保留 `bookItem`。
- 浏览器测试：面板编辑、预览、3×3 网格操作、手机布局可用。
- 游戏内（站长）：自定义名称 / 贴图 / 光效显示；三种配方可合成；解锁条件；包图标在资源包列表显示。
