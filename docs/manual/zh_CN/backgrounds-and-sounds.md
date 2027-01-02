# 底图、音效和弹窗

给任务图换底图，设置完成任务时的声音，改完成弹窗的文字和颜色。

## 方块底图

选一种原版方块，铺在任务后面。在「{ui.appearance}」的「{ui.backdrop.title}」里点「{ui.choose}」，可以按名字搜索。

![用石砖当底图](../images/zh_CN/backdrop.png)

- 「{ui.backdrop.brightness}」默认 40%。太亮时任务会看不清。
- 贴图用的是游戏自带的，不会让附加包变大。玩家装了材质包，底图会跟着变。
- 只有默认和蓝图两种皮肤能用，整本书用同一种方块。

## 背景图

想用自己的图片，就上传 PNG。有三个地方可以放：

| 位置 | 在哪里设置 | 用在哪里 |
| --- | --- | --- |
| 整本书 | 「{ui.appearance}」的「{ui.questGraphBackground}」 | 没有单独设置的所有页面 |
| 章节 | 章节属性的「{ui.chapterBackground}」 | 这一章 |
| 页面 | 页面属性的「{ui.pageBackground}」 | 这一页 |

- 范围小的优先：页面盖过章节，章节盖过整本书。
- 一处可以放几张图，按列表的顺序叠起来，用箭头调整顺序。
- 点一张图，可以改「{ui.opacity}」和「{ui.fit2}」。点「{ui.unlockToAdjust}」后，可以在画布上拖动它、改大小。
- 「{ui.scrolling}」选「{ui.fixed}」时图片不动，选「{ui.scrollWithTheCanvas}」时和任务一起滚动。
- 勾选「{ui.layers.aboveGraph}」，图片会盖在任务上面，适合做边框和装饰。它不影响点任务。

每张图最大 1024×1024、1 MB，整本书合计最多 20 MB。日志皮肤不显示背景图。

## 音效

「{ui.appearance}」最下面的「{sound.settings}」有三项：「{sound.questComplete}」、「{sound.chapterComplete}」和「{sound.rewardClaimed}」。新项目只有完成任务时有声音。

点其中一项，选声音的来源：

- **{sound.vanilla}**：游戏里的声音，大部分可以直接试听。不能试听的，点「{sound.copyCommand}」，到游戏里听。
- **{sound.builtin}**：一段挑战完成的音乐，适合章节完成。
- **{sound.imported}**：上传自己的 OGG 文件。单个最大 500 KB，合计最多 5 MB，建议 1 到 3 秒。

还可以调音量和音高。声音只有完成的玩家自己听得到。

想让某个任务或某一章用不同的声音，就在它的属性里单独设置。完成一章的最后一个任务时，有章节音效就只放章节音效。

## 完成弹窗

完成任务时，屏幕上会弹出提示。选中一个任务，在右边打开「{ui.toast.title}」：

![修改完成弹窗](../images/zh_CN/toast.png)

- 点预览图里的文字，就能改这个任务的文字。留空就用默认的。
- 点文字、边框或底色，都可以改颜色。**颜色整本书一起变。**
- 某一章不想弹窗，就在章节属性里把「{ui.completionNotice}」设成「{ui.offForThisChapter}」。这一章的音效不受影响。

「{ui.completionToastStyle}」默认是「{ui.auto}」：玩家的世界里装了 WUPO 或 BedrockAdvancements 时，会用它们的弹窗，你改的颜色不会生效。想固定用自己的，就选「{ui.btbBuiltIn}」。
