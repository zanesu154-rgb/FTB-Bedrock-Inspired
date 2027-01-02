# Importing add-ons

Use items, blocks and mobs from other add-ons in your quests, and decide what happens for players without them.

## Import

1. Press **{ui.importMainPack}** in the ☰ menu and choose an `.mcaddon`, `.mcpack` or `.zip` file.
2. For more packs, press **{ui.appendAddOns}**. You can choose several at once.

![The menu after an import](../images/en_US/import-packs.png)

The first one is called the main pack and the others are add-ons. They work the same way. Start with the pack your world is built around.

Files are read in your browser. The pack itself is not uploaded. Choose a file that has both the behavior pack and the resource pack. Without the resource pack, names and icons are missing.

## What you can do with it

- The windows for choosing items, blocks and mobs show what the pack adds.
- The conditions **{ui.reachBiome}** and **{ui.reachDimension}** offer the biomes and dimensions of the pack.
- The condition **{ui.structure.title}** offers its randomly placed structures.
- **{ui.recipe.fromList}** in the recipe window finds its crafting table, furnace and similar recipes.
- You can build [custom stations](details.md#custom-stations) from the screens of its machines.

## Something is missing

- Turn on **{ui.showTechnicalResources}** in the window. Some packs do not give their items a category. Those look like internal items and are hidden at first.
- Search for the full ID, such as `minecraft:apple`.
- Dimensions that are created by code while the game runs cannot be found. Type their ID yourself.
- If you imported the pack long ago, import it again. An old import may lack what newer features need.

## Players without the add-on

**{ui.addons.mode}** in the export window has two choices:

| Choice | Without the add-on |
| --- | --- |
| {ui.addons.optional} | The default. Only chapters that use it are locked, and they name the add-on. Other chapters work |
| {ui.addons.required} | The game reports a missing dependency and the whole quest pack does not work |

- Put quests that use an add-on in a chapter of their own, so they do not hold back others.
- Quest icons do not count. They are copied into your pack and always show.
- If players install the add-on later and enter the world again, the chapter opens with their old progress.
- When another chapter depends on a locked one, that counts as done by default. To change it, select the campaign and set **{ui.addons.policy}** on the right.

## Updating and removing

When an add-on has a new version:

1. Import the new version with **{ui.appendAddOns}**.
2. Press the arrow next to the number to open the list, and remove the old version with ✕.

This way your quests keep everything they use. If quests still use something from a pack you remove, they are listed first and you decide. You can undo a removal.

> Replacing or removing the main pack also removes the add-ons. Your quests stay, but you need to import the add-ons again.

When you share your quest pack, say which add-ons and versions it needs. Do not include packs made by others.
