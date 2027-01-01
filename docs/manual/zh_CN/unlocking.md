# 依赖和解锁

控制玩家什么时候能看到任务、什么时候能做，以及做完以后怎么样。

## 前置任务

连线左边的任务叫前置任务。默认要全部完成，后面的任务才会解锁。

选中任务，在右边打开「{ui.dependencies}」，可以改规则：

![依赖设置](../images/zh_CN/dependencies.png)

- **{ui.all}**：所有前置都要完成。
- **{ui.any}**：完成任意一个就行。
- **{ui.completeNPrerequisites}**：例如 5 个前置里完成 3 个。

「{ui.prerequisiteQuests}」的搜索框可以添加其他页面、其他章节的任务。它们不在同一页，所以画布上没有连线，但规则一样有效。

## 提前做完了怎么办

**默认情况下，还没解锁的任务也会记录进度，满足条件就直接完成。** 例如玩家早就有了钻石，「收集钻石」就会提前完成，后面的任务也跟着打开。

不想这样，就改「{ui.lockedProgress}」：

| 选项 | 效果 |
| --- | --- |
| {ui.lockedProgressComplete} | 默认。锁着也能完成，可以领奖 |
| {ui.lockedProgressRemember} | 进度照记，等解锁时再完成 |
| {ui.lockedProgressAfterUnlock} | 解锁以前做的都不算 |

它可以设在系列、章节或单个任务上，小范围的优先。剧情任务通常选后两种。

需要提交物品的条件和「{ui.manualCheck}」，在任何设置下都要解锁后才能做。

## 看不看得见

「{ui.visibility}」决定任务解锁以前的样子：

- **{ui.visible}**：能看到图标和锁，也能打开详情。
- **{ui.secretQuestionMark}**：只显示一个问号框。
- **{ui.hide}**：完全看不到，连线也不显示。

想让任务先露面、晚点再解锁，把它设成保密或隐藏，然后在「{ui.dependencies}」里给每个前置分别勾选「{ui.reveal.unlock}」和「{ui.reveal.display}」。

整页也能设置：页面的「{ui.pageVisibility}」选「{ui.lookAhead}」，玩家只能看到已完成任务后面的两层。

## 只能选一个

让玩家在几条路线里选一条：

- 右键点任务，选「{ui.addFork}」，会加两个互斥的任务。
- 或者选中几个已有的任务，右键选「{ui.makeExclusive}」。

玩家先完成哪个，就选定哪个，其他的永久关闭，只通向它们的后续任务也一起关闭。选定后不能反悔。

> 最好给每条路线的第一个任务只放「{ui.manualCheck}」，让玩家自己点。如果条件是「收集」，玩家背包里碰巧有那个物品，就会在不知情时选定。

## 可选和可重复

- **{ui.optionalQuest}**：不做也不影响章节完成，适合支线。
- **{ui.repeatable}**：领完奖励后开始计算「{ui.cooldown}」，时间到了可以再做一次。冷却按现实时间计算。它第一次完成后，后面的任务就一直保持解锁。

## 章节解锁

选中章节，在右边设置「{ui.chapterUnlock}」：

- **{ui.noRequirements}**：一开始就能进。
- **{ui.previousChapter}**：做完上一章的全部必做任务。可选任务不用做。
- **{ui.specificQuests}**：完成你指定的任务。

打开「{ui.hideChapterUntilUnlocked}」，玩家在解锁以前看不到这一章。

## 单人和组队

系列的「{ui.progressMode}」默认是「{ui.solo}」，每个玩家各做各的。

选「{ui.team}」后，同队的人共用进度，每项奖励全队只发一份。队伍由管理员用指令分配：

```
/tzgq:team create <系列 ID> <队伍名称>
/tzgq:team join <系列 ID> <队伍 ID> <玩家>
/tzgq:team remove <系列 ID> none <玩家>
```

创建后，游戏会回复队伍 ID，例如 `team_1`。系列 ID 在「{ui.advanced}」模式下，选中系列后打开「{ui.technical}」就能看到。

> 导出以后不要再换单人和组队，已有世界的进度会读不出来。
