# Quest Book item and pack icon

Change the name, texture and recipe of the Quest Book, and the icon your add-on shows in the game.

Press **{ui.bookItem.title}** in the ☰ menu. You can leave everything as it is.

![Settings of the Quest Book item](../images/en_US/book-item.png)

## Name and texture

- **{ui.name}**: up to 48 characters. It is also shown inside the book. Open **{ui.bookItem.names}** to write one for each language.
- **{ui.bookItem.texture}**: choose an item icon from vanilla or an add-on, or upload a square PNG of 16 to 64 pixels.
- **{ui.bookItem.glint}**: makes it shine like an enchanted item.

## How players get the book

- **{ui.giveAQuestBookOnFirstJoin}**: new players get one when they enter the world. This is on at first.
- **{ui.bookItem.recipe}**: a book and a compass at first. You can change it to **{ui.bookItem.shaped}**, **{ui.bookItem.shapeless}** or **{ui.bookItem.none}**. Press a slot to choose an item.
- **{ui.bookItem.unlock}**: when the recipe appears in the player's recipe book. At first, this is after they get a compass.

Keep the gift or the recipe. Without both, players can only get the book with a command:

```
/give @s tzgq:quest_book
```

> If the recipe uses an item from an add-on, players without that add-on cannot craft the book.

## Pack icon

**{ui.bookItem.packIcon}** is the small picture of your add-on in the world settings:

- **{ui.default}**: the BTB icon.
- **{ui.bookItem.fromBook}**: made from the texture of your Quest Book.
- **{ui.uploadPNG}**: square, 64 to 512 pixels, up to 256 KB.
