# Admin commands

Change the quest progress of players: help someone who is stuck, test a quest book, or run events with command blocks.

Every exported quest book has these commands. You need operator rights, and cheats must be on in the world.

## With a menu

```
/tzgq:admin
```

Choose a player, campaign, chapter, quest and action. There is nothing to type on a phone, so this is best for a quick fix. The last page shows the matching command, which you can copy into a command block.

## With a command

```
/tzgq:set_quest <action> <quest ID> [player] [campaign ID]
/tzgq:set_chapter <action> <chapter ID> [player] [campaign ID]
```

For example, complete a quest for the nearest player:

```
/tzgq:set_quest completed first_log @p
```

- Without a player, it changes your own progress. In a command block you must name a player.
- The player has to be online.
- The campaign ID is only needed when several campaigns share the same ID.

You do not have to write it yourself. Right-click a quest in the editor, choose **{ui.adminCommand}** and then an action. The ⋯ menu of a chapter has it too.

## The five actions

| Action | Result |
| --- | --- |
| `locked` | Stays locked, even when the prerequisites are done |
| `unlocked` | Opens at once, whatever the prerequisites |
| `claimable` | Counts as done. The player claims the rewards |
| `completed` | Counts as done. **No rewards are given** |
| `reset` | Clears the progress and starts over |

- After a reset, rewards can be claimed again. The same happens when you lock or unlock a completed quest.
- For a chapter, `locked` and `unlocked` only change whether it can be entered. The other three apply to every quest in it.
- For team quests, changing one player changes the whole team.

## Other commands

| Command | What it does | Who can use it |
| --- | --- | --- |
| `/tzgq:search` | Search for a quest and open it | Everyone |
| `/tzgq:open` | Explains how to open the book | Everyone |
| `/tzgq:bounty_settings` | Show or change your own [bounty timers](bounties.md#players-can-set-their-own-timers) | Everyone, if the pack has a bounty board |
| `/tzgq:edit` | [Edit quests in the game](ingame-editing.md) | Operators, if it was turned on for the export |
| `/tzgq:team` | [Manage teams](unlocking.md) | Operators |
| `/give @s tzgq:quest_book` | Get a quest book | Operators, with cheats on |
