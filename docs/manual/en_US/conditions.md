# Conditions

What each condition does, when it is met and what to watch out for.

Press the green plus next to **{ui.conditions}** to add one. A quest can have up to 12 conditions, and players must meet all of them. To accept any of several targets, or to limit the place or the time, see [More options for conditions](condition-options.md).

## Items

| Condition | When it is met |
| --- | --- |
| {ui.collect} | The player carries enough of the item. By default nothing is taken |
| {ui.enchanted.title} | The player has an item with the enchantments you choose, in the inventory, worn or in the off hand |
| {ui.useItem} | The item was used often enough, such as eating food or throwing an ender pearl |

- With **{ui.consume}** turned on, **{ui.collect}** asks players to hand the items in from the quest details, and they are taken.
- **{ui.enchanted.title}** can ask for a level, or accept any weapon, armor or tool. If you choose no enchantment, any enchantment counts.
- Swords, pickaxes and the like do nothing when used in the air, so **{ui.useItem}** does not count them. If players should dig with a certain tool, use **{ui.breakBlock}** and limit the held item.

## Mobs

| Condition | When it is met |
| --- | --- |
| {ui.defeat} | The player killed enough of them in person |
| {ui.tame.label} | Enough animals were tamed. Each animal counts once |
| {ui.breed.label} | Animals were bred often enough |
| {ui.interactWithEntity} | The player used an entity often enough, such as trading with a villager |

- For **{ui.defeat}**, set **{ui.matchBy}** to **{ui.entityFamily}** to count a whole group. The family `monster` has all monsters. Kills by pets and traps do not count.
- Villagers breed by themselves. Nobody can be credited, so it does not count.

## Blocks

| Condition | When it is met |
| --- | --- |
| {ui.breakBlock} | The player broke enough of the block |
| {ui.placeBlock} | The player placed enough of the block |
| {ui.nearbyBlock} | There are enough of the blocks within 2 to 8 blocks of the player |
| {ui.build.title} | The structure in the block picture was built, in any of the four directions |

- **{ui.nearbyBlock}** can tell that a player reached a place, for example one with a spawner. Blocks that players place count too, so choose one that is hard to get in survival.
- **{ui.build.title}** allows up to 9×9×9 and can import an `.mcstructure` file. Only the kinds of blocks are compared, not the way they face, and empty places are not checked. Structures built by others or built earlier count.

## Places

| Condition | When it is met |
| --- | --- |
| {ui.reachDimension} | The player enters the Overworld, the Nether, the End or a dimension of an add-on |
| {ui.reachBiome} | The player walks into the biome |
| {ui.reachHeight} | The player is above or below a Y coordinate |
| {ui.reachArea} | The player walks into the box between two coordinates |
| {ui.structure.title} | The player comes close to a custom structure of an add-on |

**{ui.structure.title}** works only with structures that an add-on scatters at random. Import the add-on to choose one. Vanilla structures such as villages and strongholds are not available. Use **{ui.nearbyBlock}** instead, or a mob that lives only there.

## Others

| Condition | When it is met |
| --- | --- |
| {ui.manualCheck} | The player presses it in the quest details. Good for explanations and story |
| {ui.hasTag} | The player has the tag, given with `/tag` |
| {ui.scoreboard2} | The player's score is high enough |
| {ui.scriptEvent} | Another add-on or a command block sent a signal |

Command blocks, NPCs and other add-ons can work with your book through the last three. For example, give **{ui.scriptEvent}** the event ID `my:boss_done`, then send the signal as the player nearest to a command block:

```
/execute as @p run scriptevent tzgq:signal my:boss_done
```

Authors of add-ons find the details in the [integration guide](https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/blob/main/docs/integration.md).

## Conditions for UtilityCraft

After you import UtilityCraft or one of its add-ons, the menu has two more conditions:

- **{ui.energy.title}**: a machine or tank nearby holds enough energy, liquid or gas.
- **{ui.multiblock.title}**: a multiblock machine nearby is active.
