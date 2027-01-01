# Quest details

Explain a quest well: text and colors, recipes, block pictures and links to other quests.

Double-click a quest to open its details and edit them in place. Press the title, the description, a condition or a reward to change it. The small buttons at the bottom right add related quests, recipes and block pictures.

![Quest details with a recipe on the right](../images/en_US/details.png)

## Description

- If the text is long, players can scroll down.
- **Colors**: **{ui.codes.title}** in the ☰ menu lists all of them. Press one to copy it and paste it in front of your text. `§r` goes back to normal.
- **New lines**: press Enter.

## Recipes

Show players how to make something without leaving the book. Open **{ui.recipes}** on the right and press **{ui.recipe.add}**:

![Editing a recipe](../images/en_US/recipe.png)

- **{ui.recipe.fromList}**: search for the result and take a recipe that vanilla or an add-on already has. This is the fastest way.
- **Fill it in yourself**: choose a station and press the slots. There are the crafting table, furnace, smithing table, anvil, grindstone and brewing stand.
- **{ui.recipe.addWay}**: if something can be made in several ways, they are shown in turn.

The ingredients are listed below the picture, or you can write your own text.

> A recipe here is only a picture. It does not make anything craftable.

## Custom stations

If a machine of an add-on has no page yet, you can make one. Press **{ui.station.new}** in the recipe window, or open **{ui.station.manage}** in the ☰ menu.

- **{ui.station.source}**: import the add-on, choose the machine, and the slots are placed for you.
- **Build it yourself**: use parts such as slots, arrows and tanks, or upload a screenshot of the machine.

Make it once, and all your quests can use it.

## Block pictures

**{ui.structures.add}** puts a 3D picture into the details that shows what to build. Place blocks layer by layer or import an `.mcstructure` file, up to 9×9×9. The blocks and their numbers are listed below it.

The picture does not check whether players built it. For that, use the condition **{ui.build.title}**, which shows the same picture by itself.

A quest can have up to 4 recipes and block pictures together.

## Related quests and links

- **Related quests**: open **{ui.related}** on the right and turn on **{ui.related.show}**. The details then list the prerequisites and the quests you choose, up to 4. Players press one to go there.
- **In the description**: press **{ui.related.insert}** below the description. The text gets a color, and its quest is listed under the related quests too. The game cannot make text clickable, so players press the line in the list.

For quests that players cannot see yet, **{ui.related.hidden}** lets you leave them out, show ??? or say which quest to finish first.

## Icon and frame

The icon of a quest follows its first condition. To change it, press the pencil at the top left of the details, or use **{ui.appearance}** on the right. If you choose several icons, they are shown in turn.

**{ui.shape}** can be a circle, a square or a diamond. A larger frame suits the most important quest of a chapter.
