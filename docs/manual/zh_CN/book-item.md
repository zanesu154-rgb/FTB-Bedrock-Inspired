# 任务书道具和包图标

改任务书的名称、贴图和合成配方，还有附加包在游戏里显示的图标。

点「☰」里的「{ui.bookItem.title}」打开。全部都可以不改。

![任务书道具的设置](../images/zh_CN/book-item.png)

## 名称和贴图

- **{ui.name}**：最多 48 个字符，也会显示在任务书里面。展开「{ui.bookItem.names}」可以给每种语言单独写。
- **{ui.bookItem.texture}**：选原版或附属包的物品图标，或者上传 16 到 64 像素的正方形 PNG。
- **{ui.bookItem.glint}**：像附魔物品一样发光。

## 怎么拿到任务书

- **{ui.giveAQuestBookOnFirstJoin}**：新玩家进入世界时自动得到一本。默认打开。
- **{ui.bookItem.recipe}**：默认是一本书加一个指南针。可以改成「{ui.bookItem.shaped}」、「{ui.bookItem.shapeless}」或「{ui.bookItem.none}」。点格子选物品。
- **{ui.bookItem.unlock}**：配方什么时候出现在玩家的配方书里。默认是拿到指南针以后。

赠送和配方至少留一个，否则玩家只能用指令拿到任务书：

```
/give @s tzgq:quest_book
```

> 配方用了附属包的物品时，没装那个附属包的玩家合成不了任务书。

## 包图标

「{ui.bookItem.packIcon}」是附加包在世界设置里显示的小图：

- **{ui.default}**：BTB 的图标。
- **{ui.bookItem.fromBook}**：用你选的任务书贴图做一张。
- **{ui.uploadPNG}**：正方形，64 到 512 像素，最大 256 KB。
