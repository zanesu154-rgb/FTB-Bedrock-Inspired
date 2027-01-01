# Make your first quest book

Create a project, add two quests, connect them, give a reward and export an add-on. It takes about 5 minutes.

Open [beatthebedrock.com](https://beatthebedrock.com/) and start. There is nothing to install and no account is needed. The steps are for a computer. Where a phone differs, it says so.

## 1. Create a project

1. Press ☰ at the top left and choose **{ui.new}**.
2. Enter a **{ui.projectName}**, set **{ui.projectTemplate}** to **{ui.blank}** and press **{ui.new}**.

![The window for a new project](../images/en_US/new-project.png)

Your project is saved in this browser by itself. Before you change devices or clear your browser, keep a copy with **{ui.exportJSONBackup}** in the ☰ menu.

> To look at a finished book first, choose the template **{ui.sampleTemplate}**.

## 2. Add quests

1. Right-click an empty spot inside the frame on the canvas. On a phone, press and hold.
2. Choose **{ui.newQuest}**, then **{ui.collect}**.
3. Search for "Oak Log" and press it, set the count to 4 and press **{ui.confirm}**.

![The conditions in the right-click menu](../images/en_US/new-quest.png)

![Choosing the item and the count](../images/en_US/collect.png)

Your first quest is on the canvas. Its icon is the item to collect. On the right, change the **{ui.title}** to "Gather wood" and use the **{ui.description}** to tell players what to do. On a phone, these settings are below the canvas, under **{ui.phoneDetails}**.

Add a second quest to the right of it in the same way: collect 1 crafting table.

> Double-clicking an empty spot adds a quest too. It comes with the condition **{ui.manualCheck}**: players press it themselves to complete the quest.

## 3. Connect them

A connection sets the order: the second quest opens when the first one is done.

1. Right-click "Gather wood" and choose **{ui.clickToConnectTasks}**. On a phone, tap the quest, then tap **{ui.connection}** below the canvas.
2. Press "Crafting table".

![Two connected quests](../images/en_US/linked.png)

You can also select a quest and press **+ {ui.successor}** below the canvas. That adds a new quest that is already connected.

## 4. Add a reward

1. Select "Gather wood".
2. Press the green plus next to **{ui.rewards}** at the top right and choose **{ui.item}**.
3. Choose an apple, set the count to 4 and press **{ui.confirm}**.

Conditions work the same way: press the green plus next to **{ui.conditions}**. If a quest has several conditions, players must meet all of them.

## 5. See how it looks in the game

Press **{ui.playerView}** above the canvas, then press a quest. This is what players see. Press **{ui.edit}** to go back.

![Quest details in the player view](../images/en_US/player.png)

With **{ui.simulateProgress}** you can switch the state of the quests and check how they look when locked, claimable or completed.

## 6. Export

1. Press **{ui.exportAddOn}** at the top right. On a phone it is called **{ui.exportShort}**.
2. For your first export you can leave all options as they are. Press **{ui.download}**.

![The export window](../images/en_US/export.png)

When the top bar says **{ui.noIssues}**, you can export right away. If there are warnings, press them to see what they are, then tick **{ui.confirmExportWithWarnings}** if they are fine. Errors must be fixed first.

You get an `.mcaddon` file. Next: [Put it in the game](install.md).
