# 悬赏榜

一块会自己换内容的公告榜。玩家从榜上接悬赏，做完领奖，赚取声望，再用声望解锁更好的悬赏。

悬赏和任务用同样的[条件](conditions.md)和[奖励](rewards.md)，区别是悬赏随机出现，可以一直做下去。悬赏榜只有单人玩法，队伍里的每个人各做各的。

## 新建悬赏榜

1. 点左边章节列表最下面的「{ui.bountyBoard}」，再点「{ui.enableBountyBoard}」。以后点「+ {ui.bountyBoard}」可以再加一个。
2. 点画面里的牌子，直接改标题、说明、条件和奖励，和改任务一样。
3. 点最后的「+」添加悬赏。右键或长按牌子，可以复制、删除或移到别的池。

![编辑悬赏榜](../images/zh_CN/bounty-board.png)

玩家在任务书里点「切换系列」进入悬赏榜。

一个项目最多 8 个榜，所有榜合计最多 64 条悬赏。

## 悬赏池

悬赏放在悬赏池里。补一条新悬赏时，先按「{ui.poolWeight}」抽一个池，再按悬赏的「{ui.weight}」抽一条。数字越大，越容易抽到。

池可以设置要求：

- **{ui.minimumReputation}**：声望够了，才会抽到这个池。
- **{ui.prerequisiteQuests}**：完成某个任务后，才会抽到这个池。

例如建两个池，简单的没有要求，困难的要 20 声望。至少留一个没有要求的池，否则开局时榜是空的。

## 悬赏的设置

选中一条悬赏，在右边可以改：

- **{ui.rarity}**：决定告示牌的木材。想用别的木材，改「{ui.signMaterial}」。
- **{ui.reputationEarned}**：领奖时得到多少声望。还可以设置失败和放弃时扣多少。
- **{ui.timeLimitGameMinutes}**：从接取开始计时，超时就失败。
- **{ui.noDeaths}**：做的过程中死亡就失败。
- **{ui.toast.bountyTitle}**：完成和失败时弹窗里的文字。

## 刷新和补位

在「{ui.boardSettings}」里设置：

| 设置 | 作用 | 默认 |
| --- | --- | --- |
| {ui.startingSlots} | 榜上同时挂几条，最多 8 条 | 4 |
| {ui.maximumActiveBounties} | 玩家同时能接几条 | 2 |
| {ui.bounty.refresh} | 每隔多久换掉没人接的悬赏 | 5 分钟 |
| {ui.bounty.turnIn} | 领奖后，空位多久补上 | 5 分钟 |
| {ui.bounty.failed} | 失败后，空位多久补上 | 3 分钟 |
| {ui.bounty.abandoned} | 放弃后，空位多久补上 | 8 分钟 |

- 时间按世界运行的时间算，世界关着时不走。
- 已经接取的悬赏不会被换掉。
- 设置「{ui.bountyRefreshCost}」后，玩家可以花物品、经验或分数，马上换一批。

## 声望

声望存在记分板里，所以指令和别的附加包也能读写。第一个榜用 `tzgq_rep`，新加的榜各用各的。几个榜填同一个记分板，就共用声望。

在「{ui.configureReputationUnlocks}」里，可以设置声望到多少时多一个槽位，或者刷新打几折。

## 玩家自己调时间

每个玩家都可以改自己的计时，不需要管理员权限：

```
/tzgq:bounty_settings
/tzgq:bounty_settings refresh 10
```

第一条查看现在的设置。第二条改成每 10 分钟刷新。`refresh` 可以换成 `failed` 或 `abandon`。
