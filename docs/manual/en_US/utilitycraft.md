# UtilityCraft

Make quests for UtilityCraft machines: check energy, liquids and gases, check multiblock machines, and show machine recipes.

[Import](addons.md#import) UtilityCraft first. Two conditions made for it then appear in the menu. Without the import you do not see them.

Both only check and never use anything up. Reaching the goal once is enough, and machines of other players count too.

## Nearby machine storage

Done when one machine near the player holds enough. Examples: "Charge a battery to 1M DE", "Store 32 buckets of diesel".

![Nearby machine storage](../images/en_US/storage.png)

1. Choose **{ui.storage.energy}**, **{ui.storage.liquid}** or **{ui.storage.gas}**.
2. Choose the liquid or gas by name, or allow any of them.
3. Choose which machines count, or use **{ui.energy.block}** for one kind of block.
4. Enter the amount. Energy is in DE, and you can write `64K` or `1.5M`. Liquids and gases are in buckets. 1 bucket is 1000 mB.

Keep in mind:

- Only one machine is checked at a time. Several are not added together.
- Stay within what the machine can hold, or the quest can never be done. A Crusher holds 64K DE and a Basic tank holds 8 buckets.
- The Creative Battery counts as a generator, not a battery.
- The range is 2 to 16 blocks, 8 at first.

## Start a multiblock machine

Done when a multiblock machine nearby is **running**. One that is built but not started does not count. UtilityCraft itself checks the size and the parts inside, so you do not have to draw them.

- **{ui.multiblock.any}**: any kind will do.
- **{ui.multiblock.controller}**: choose one controller, or the Primitive Forge.

Most controllers are in its add-on Heavy Machinery. To use them, import that pack too with **{ui.appendAddOns}**.

> To show players how to build it, add a [block picture](details.md#block-pictures) to the quest details.

## Show machine recipes

Machine recipes are written in code, so they are not in the recipe list. Fill them in yourself:

1. In the recipe window, press **{ui.station.new}** and then **{ui.station.source}**.
2. Search for the machine and choose it. The slots, energy bar and arrow are placed for you. Check them and save.
3. Back in the recipe window, choose this station and press the slots to add the ingredients and the result.

Do this once and all quests can use it. Things made in a crafting table or furnace do not need it. Use **{ui.recipe.fromList}** for those.

## When the condition does not complete

- It is checked every 3 seconds. Wait a moment next to the machine.
- Make sure you stand within the range. For large machines, it is measured from the controller.
- Check that UtilityCraft is installed in the world and not too old. Gases need a version that has them.
- If it stopped working after an update of UtilityCraft, its internal names may have changed. Please tell us on [Discord](https://discord.gg/dN8xkz7Quu).
