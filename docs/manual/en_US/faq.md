# Questions and problems

Find the cause by what you see. If the quest book does not open, see [Put it in the game](install.md#if-it-does-not-open).

## The editor

### My project is gone

Projects are stored in the browser. Check whether you are in another browser, on another device or in a private window. If you cleared your browser data, restore it from a [cloud backup, an add-on or a backup file](backups.md).

### I cannot export

There are errors under **{ui.validation}** on the right. Press one to go to the problem. With warnings only, you can still export: turn on **{ui.confirmExportWithWarnings}** in the export window.

### It says "Circular dependency"

Some quests are prerequisites of each other, so none of them can come first. Delete one of the connections.

### It says there are more than 500 slots

There is more in one chapter than a game screen can hold. Move quests of that page to another page or chapter. In a pack you publish, turning off **{ui.game.option}** also saves some.

### I cannot find an item of an add-on

See [Importing add-ons](addons.md#something-is-missing).

## The game

### Nothing changed after an update

- Check that the world uses the new version of both the behavior pack and the resource pack.
- Leave the world and enter it again.
- If it is still the old one, delete the old packs in the storage settings of the game and import again.

### I did it, but it does not count

- **Collect**: the item has to be in the inventory, and its kind and data value have to match. If the condition says Submit, press submit in the quest.
- **Kill, break, place**: only what you do yourself counts. A place or time in the condition has to match too.
- **The quest is locked**: check whether its **{ui.lockedProgress}** only counts after unlocking.
- **Machines and blocks**: stand within the range and wait a few seconds.

See [Conditions](conditions.md) for when each one counts.

### I cannot claim a reward

- **Choice**: pick one of the options first.
- **Team quests**: each reward is given once per team. Someone else may have claimed it.
- **Command**: check that it works in the chat.

### It says an error occurred in the quest system

Open the content log and send us the lines that start with `[TZGQ]`. Turn on the content log GUI under Creator in the game settings, then do the same thing again.

### Does it affect achievements?

Add-ons may turn off achievements in a world. Go by what the game says when you activate them. Commands need cheats, and a world with cheats can no longer earn achievements.

### Does it work on servers and Realms?

The server has to support behavior packs with scripts, and resource packs. The official dedicated server (BDS) and Realms support add-ons. Other server software may not.

## Publishing

### Can others change my quest book?

By default the exported pack has a project backup inside, and others can open it. To prevent this, see [Backups and updates](backups.md#keep-others-from-opening-your-project).

### Can I post it on other websites?

Yes, the quest book is your work. If it uses add-ons, say which ones it needs and do not include packs made by others.

### Still not solved

Tell us on [Discord](https://discord.gg/dN8xkz7Quu) or [GitHub](https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/issues). Your game version, device, a screenshot and what you did help us find the cause faster.
