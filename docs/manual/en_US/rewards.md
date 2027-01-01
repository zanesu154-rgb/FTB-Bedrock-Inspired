# Rewards

What you can give, how random and choice rewards work and how players claim them.

Press the green plus next to **{ui.rewards}** to add one. A quest can have up to 12 rewards, or none.

## Kinds of rewards

| Reward | What it does |
| --- | --- |
| {ui.item} | The count can be a range such as `2-6`, decided when the reward is claimed |
| {ui.experience} | Experience points or levels |
| {ui.scoreboard} | Adds to the player's score. A negative number takes away. A missing scoreboard is created |
| {ui.command} | Runs a command as the player who claims it. `@s` is that player |
| {ui.lootTable} | Drops the contents of a loot table at the player's feet, such as `chests/simple_dungeon` |
| {ui.randomReward} | Gives one of several rewards at random |
| {ui.choiceReward} | Lets the player pick one of several rewards |

If the inventory is full, the remaining items drop at the player's feet. Nothing is lost.

## Random rewards

![The settings of a random reward](../images/en_US/random.png)

- The pool holds up to 8 entries. Each can be an item, experience, a score, a command, a loot table or an item bundle.
- A higher **{ui.weight}** is drawn more often. The **{ui.chance}** is shown next to it.
- With **{ui.lotteryAnimation}**, claiming plays a draw.
- **{ui.rarity}** only changes the color of the frame and the name, not the odds.

## Choice rewards

Add 2 to 4 options. Players pick one in the quest details and cannot change it afterwards.

## Item bundles

To put several items into one random or choice entry, such as a full set of iron armor, change the type of that entry to **{ui.bundle.label}**. A bundle holds 2 to 8 kinds of items and has a name.

## How players claim

Normally players open the quest and press the icon of the reward. They can also claim everything in the details, or press Claim all at the bottom of the book.

- **{ui.autoClaim}**: gives the rewards at once when the quest is completed, without opening the book. Players still make their own pick for choice rewards.
- **{ui.excludeFromClaimAll}**: the rewards of this quest must be claimed in its details. Good for something players should not miss.

## Commands as rewards

A command can have up to 512 characters, and you can leave out the `/` at the start. **{ui.displayText}** is required. Players see that text, not the command.

```
effect @s strength 60 1
```

Try it yourself before you export. If you use a template from the community, have a look at what its command rewards do.
