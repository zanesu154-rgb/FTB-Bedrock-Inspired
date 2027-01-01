# Put it in the game

Import the exported `.mcaddon` into Minecraft Bedrock, turn it on in a world and get the quest book.

## Which version you need

| What the book uses | Oldest version |
| --- | --- |
| A normal quest book | 26.0 |
| The condition **{ui.structure.title}** | 26.10 |
| **{ui.game.option}** | 26.50 |

You do not need to turn on any experiments.

## 1. Import the add-on

- **Computer**: double-click the `.mcaddon` file. Minecraft opens and imports it.
- **Phone**: find the file in your file manager, tap it and choose Minecraft. This works the same on iPhone and Android.

Wait for the message that the import was successful.

## 2. Turn it on in a world

1. Create a world, or press the pencil next to an existing one to open its settings.
2. Under Behavior Packs, find your quest pack and activate it.
3. Under Resource Packs, check that the pack with the same name is active too. Without it, the quest book does not look right.
4. If your quests use other add-ons, activate those in the same world.

> Make a copy of a world that matters to you before you add packs to it.

## 3. Open the quest book

New players get a quest book when they join. Hold it and use it: right-click on a computer, or press and hold the screen on a phone.

If you did not get one or lost it, there are two ways:

- **Craft it**: one book and one compass.
- **Use a command**: this needs cheats.

```
/give @s tzgq:quest_book
```

You can change the name, texture and recipe of the book, and whether new players get one, under **{ui.bookItem.title}** in the ☰ menu. If you changed the recipe, yours is the one that counts.

## Update the pack

After changing your quests, export again and import the file in the same way. The version number goes up by itself and players keep their progress. Always export from the same project. A duplicated project counts as another pack.

If the game says the pack is a duplicate, that version is already installed. Enter a higher **{ui.version}** in the export window and export again.

## If it does not open

- **You are asked to leave a slot free**: the book borrows one inventory slot. Empty one.
- **A search window opens instead**: using the book while you sneak opens the quest search. Stop sneaking and use it again.
- **You see a plain chest**: the resource pack is not active. Go back to step 2. If it is active, another resource pack may change the chest screen too. Try with only the quest pack, then add the others back one at a time.
- **A chapter is locked and asks for an add-on**: activate that add-on in this world.
- **Vietnamese does not show**: activate the Vietnamese language pack in your global resources first, then choose it in the language settings.

Still stuck? Ask on [Discord](https://discord.gg/dN8xkz7Quu) and include your game version, your device and a screenshot.
