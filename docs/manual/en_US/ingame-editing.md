# Editing in the game

Change quests while you play. Changes work at once, and you can take them back to the website. This is handy for tuning counts and rewards during a test.

You need Minecraft 26.50 or newer. No experiments are needed.

## Turn it on

1. Turn on **{ui.game.option}** in the export window, export, and update the quest pack in your world.
2. Open a quest in the game and press **Edit**. Only operators see this button.

You can also type `/tzgq:edit` to return to the quest you edited last.

> This is made for your own tests. Turn it off and export again before you publish, so players do not need 26.50.

## What you can change

- The name and description of a quest.
- Conditions: collect, kill, break blocks, place blocks, interact with mobs, and check by hand.
- Rewards: items and experience.
- Prerequisites, and whether a quest is optional, repeatable or claims its rewards by itself.

Other kinds of conditions and rewards stay as they are. Change those on the website, along with new quests, positions and connections.

There are three ways to choose an item, block or mob: from your inventory, by name, or by pointing at it in the world. Sneak to cancel pointing.

## After saving

- Press **Save** and all players have the new quest at once.
- Players who completed it stay complete. Rewards are not given again.
- Players who did not finish keep their count. If you lower the number, those who already have enough complete it at once.
- **Go back to the add-on's version** drops the changes to this quest.

## Take it back to the website

Press **Back to the editor** in the edit window and choose a way for your device:

| Device | What to do |
| --- | --- |
| Computer | Leave the world and press Export World in its settings. You get an `.mcworld` file |
| Phone | Press **Show QR codes** and use the quest book once more. Take a screenshot of every code |

Then on the website:

1. Open the same project and press **{ui.game.title}** in the ☰ menu.
2. Choose the world file, or all screenshots at once. Do not crop them.
3. Look at what changed, uncheck what you do not want, and merge.

![Importing in-game changes](../images/en_US/game-edits.png)

Files and screenshots are only read in your browser and are not uploaded. You can undo the merge.

Positions and connections are not affected. Changed texts are written in one language only, so other translations may need an update.

## After you install the new pack

Export again after merging and update the world. Changes that are already in the new pack are cleared by themselves.

If some are left, an operator is asked the next time the edit window opens:

- **Use the new pack for everything**: choose this if the changes were merged on the website.
- **Keep the changes made in the game**: choose this if they were not.
