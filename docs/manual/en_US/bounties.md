# Bounty boards

A board whose offers change by themselves. Players take a bounty, finish it, collect the reward and earn reputation, which unlocks better bounties.

Bounties use the same [conditions](conditions.md) and [rewards](rewards.md) as quests. The difference is that they appear at random and never run out. Boards are for single players: in a team, everyone has their own.

## Add a board

1. Press **{ui.bountyBoard}** at the bottom of the chapter list on the left, then **{ui.enableBountyBoard}**. Later, **+ {ui.bountyBoard}** adds another.
2. Press a sign in the picture to change its title, description, conditions and rewards, just like a quest.
3. Press the **+** at the end to add a bounty. Right-click or long-press a sign to copy it, delete it or move it to another pool.

![Editing a bounty board](../images/en_US/bounty-board.png)

Players open the board with **Campaigns** in the quest book.

A project can have 8 boards, with 64 bounties on all boards together.

## Pools

Bounties are kept in pools. For a new offer, a pool is drawn by its **{ui.poolWeight}**, then a bounty by its **{ui.weight}**. A higher number is drawn more often.

A pool can have requirements:

- **{ui.minimumReputation}**: it is only drawn once the player has enough reputation.
- **{ui.prerequisiteQuests}**: it is only drawn after a certain quest.

For example, make an easy pool without requirements and a hard one that needs 20 reputation. Keep at least one pool without requirements, or the board is empty at the start.

## Settings of a bounty

Select a bounty and change it on the right:

- **{ui.rarity}**: decides the wood of the sign. For another wood, change **{ui.signMaterial}**.
- **{ui.reputationEarned}**: reputation given with the reward. You can also take some away for failing or abandoning.
- **{ui.timeLimitGameMinutes}**: counts from the moment the bounty is taken. When time runs out, it fails.
- **{ui.noDeaths}**: dying while it is active fails it.
- **{ui.toast.bountyTitle}**: the texts that pop up when it is completed or failed.

## Refreshing and refilling

These are in **{ui.boardSettings}**:

| Setting | What it does | Default |
| --- | --- | --- |
| {ui.startingSlots} | How many bounties hang on the board, 8 at most | 4 |
| {ui.maximumActiveBounties} | How many a player can have at once | 2 |
| {ui.bounty.refresh} | How often bounties nobody took are replaced | 5 minutes |
| {ui.bounty.turnIn} | How soon a slot fills after a reward is claimed | 5 minutes |
| {ui.bounty.failed} | How soon it fills after a failure | 3 minutes |
| {ui.bounty.abandoned} | How soon it fills after abandoning | 8 minutes |

- Time only passes while the world is running.
- Bounties a player has taken are never replaced.
- With a **{ui.bountyRefreshCost}**, players can pay items, experience or points to get new offers at once.

## Reputation

Reputation is kept on a scoreboard, so commands and other add-ons can read and change it. The first board uses `tzgq_rep` and each new board gets its own. Boards with the same scoreboard share their reputation.

In **{ui.configureReputationUnlocks}** you can give more slots or cheaper refreshes at a certain reputation.

## Players can set their own timers

Every player can change their own timers. No operator rights are needed:

```
/tzgq:bounty_settings
/tzgq:bounty_settings refresh 10
```

The first line shows the current settings. The second refreshes the board every 10 minutes. Instead of `refresh`, you can write `failed` or `abandon`.
