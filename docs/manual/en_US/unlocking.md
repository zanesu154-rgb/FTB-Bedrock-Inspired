# Prerequisites and unlocking

Decide when players can see a quest, when they can do it and what happens afterwards.

## Prerequisites

The quest at the start of a connection is a prerequisite. By default, players must complete all of them before the next quest unlocks.

Select a quest and open **{ui.dependencies}** on the right to change the rule:

![The settings for prerequisites](../images/en_US/dependencies.png)

- **{ui.all}**: every prerequisite must be completed.
- **{ui.any}**: one of them is enough.
- **{ui.completeNPrerequisites}**: for example 3 out of 5.

Use the search box under **{ui.prerequisiteQuests}** to add quests from other pages and chapters. They are not on the same page, so there is no line on the canvas, but the rule works all the same.

## What if players are early

**By default, a locked quest also counts progress and completes as soon as its conditions are met.** If a player already has a diamond, "Collect a diamond" completes early, and the quests after it open.

If you do not want this, change **{ui.lockedProgress}**:

| Option | What happens |
| --- | --- |
| {ui.lockedProgressComplete} | The default. Locked quests can be completed and claimed |
| {ui.lockedProgressRemember} | Progress is counted, and the quest completes when it unlocks |
| {ui.lockedProgressAfterUnlock} | Nothing done before unlocking counts |

You can set it for a campaign, a chapter or a single quest. The more specific one wins. Story quests usually want one of the last two.

Handing in items and **{ui.manualCheck}** always have to wait until the quest is unlocked.

## What players can see

**{ui.visibility}** decides how a quest looks before it unlocks:

- **{ui.visible}**: players see its icon with a lock and can open the details.
- **{ui.secretQuestionMark}**: only a question mark.
- **{ui.hide}**: nothing at all, and no connections.

To show a quest first and unlock it later, make it secret or hidden. Then open **{ui.dependencies}** and tick **{ui.reveal.unlock}** and **{ui.reveal.display}** separately for each prerequisite.

There is a setting for a whole page too: with **{ui.pageVisibility}** set to **{ui.lookAhead}**, players see only two steps beyond what they have completed.

## Choose only one

To let players choose between several paths:

- Right-click a quest and choose **{ui.addFork}**. It adds two quests that exclude each other.
- Or select several quests you already have, right-click and choose **{ui.makeExclusive}**.

The first one a player completes is the choice. The others close for good, along with quests that only they lead to. Players cannot change their mind.

> Give the first quest of each path only the condition **{ui.manualCheck}**, so that players choose on purpose. With a condition like "Collect", a player who happens to carry the item chooses without knowing.

## Optional and repeatable

- **{ui.optionalQuest}**: the chapter can be completed without it. Good for side quests.
- **{ui.repeatable}**: after its rewards are claimed, the **{ui.cooldown}** starts, and then the quest can be done again. The cooldown runs in real time. Quests after it stay unlocked once it was completed the first time.

## Unlocking a chapter

Select a chapter and set **{ui.chapterUnlock}** on the right:

- **{ui.noRequirements}**: open from the start.
- **{ui.previousChapter}**: players must complete all required quests of the chapter before. Optional quests do not count.
- **{ui.specificQuests}**: players must complete the quests you choose.

With **{ui.hideChapterUntilUnlocked}**, players do not see the chapter before it unlocks.

## Solo and team

The **{ui.progressMode}** of a campaign is **{ui.solo}** by default, so everyone makes their own progress.

With **{ui.team}**, the members of a team share their progress, and each reward is given once per team. An administrator assigns the teams with commands:

```
/tzgq:team create <campaign ID> <team name>
/tzgq:team join <campaign ID> <team ID> <player>
/tzgq:team remove <campaign ID> none <player>
```

After you create a team, the game answers with its ID, such as `team_1`. To find the campaign ID, switch to **{ui.advanced}**, select the campaign and open **{ui.technical}**.

> Do not switch between solo and team after you have exported. Progress in existing worlds could no longer be read.
