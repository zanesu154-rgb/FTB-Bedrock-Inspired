# More options for conditions

Accept several items, limit the place, the time and the held item, or write your own text.

Press the icon of a condition, or open **{ui.conditions}** on the right, to see all its settings.

## Any of several

There are three ways to make a condition like "collect any logs":

- **Select several**: tick **{ui.multipleSelection}** in the window where you choose the item, then press each item.
- **{ui.addAlternative}**: add them one by one in the settings of the condition.
- **{ui.itemFamily}**: right-click the icon of the condition and choose **{ui.convertToItemFamily}** to add all items of a kind at once, such as every kind of planks.

The amounts are added up, and the quest icon shows the items in turn.

**{ui.collect}** also has the switch **{ui.sameItem.label}**. With it, the amounts are not added up, and one of the items must reach the count alone.

## Where and when

**{ui.whereAndWhen}** limits the place, the time and what players hold. It works for killing, taming, breeding, breaking blocks, placing blocks, interacting with entities and using items.

![The settings of a kill condition, limited to the night](../images/en_US/condition.png)

- **{ui.tool.held}**: for example, break something with an iron pickaxe. You can also ask for **{ui.tool.empty}**. Placing blocks and using items do not have this.
- **{ui.dimension}** and **{ui.biome}**: up to 8 biomes, and any of them counts.
- **{ui.height}** and an area of coordinates: only what happens inside counts.
- **{ui.time}**: sunset still counts as day. Night is from dark until sunrise.
- **{ui.useItem}** can require a block to use the item on, and sneaking.

If you set several of these, all of them must be true.

> **{ui.collect}** has no such settings. It looks at the inventory and cannot tell where an item came from. For "collect in the Nether", add the condition **{ui.reachDimension}** too.

## Your own text

Players see a description that is made by itself, such as "Defeat 5 × Zombie · Night". To say it differently, fill in **{ui.displayText}**.

Your text replaces the whole description, so include the place, the time and other limits yourself.

## Change the kind of condition

Press **{ui.change}** at the top right of a condition to change its kind without deleting it. Be careful in a book you have already published: progress on the old condition counts for the new one.
