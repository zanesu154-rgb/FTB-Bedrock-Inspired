# Guides

Make a book that is only for reading. It has a first page, categories and entries with text, recipes, pictures and block pictures. Use it to explain an add-on or the rules of a server.

A guide is its own kind of project. It is exported as its own add-on and can be used in the same world as a quest book. It has no quests, rewards or bounties.

## Create one

1. Press **{ui.newProject}** in the ☰ menu and choose **{ui.guide}** under **{ui.projectTemplate}**.
2. To see a finished book first, choose **{ui.guide.sample}**. Its texts explain the editor.

![Editing the sample guide](../images/en_US/guide.png)

The contents are on the left, the book is in the middle, and the settings of what you selected are on the right. Press a text in the book to change it.

## Categories and entries

- Add them with the green plus in the book, or with **{ui.guide.addCategory}** and **{ui.guide.addEntry}** in the contents.
- Drag in the contents to sort them. Right-click or long-press to rename, copy or delete.
- The contents on the first page and on category pages have two styles. **{ui.guide.style.icons}** shows icons only, and you set how many go in each row. **{ui.guide.style.list}** shows an icon and a name.
- With only one category, the first page lists its entries directly.

## What goes on a page

Press the green plus below the page to add:

- **{ui.guide.text}**: [color codes](details.md) work here. Align it left or in the middle.
- **{ui.recipes}**: the same as in quest details. The items are real items, and players see the name when they point at one.
- **{ui.guide.image}**: crop it after the upload, then set its width. You can add a line of text below.
- **{ui.guide.structure}**: lay blocks layer by layer on the right, or import an `.mcstructure` file. Up to 9 blocks on each side and 24 kinds of blocks.
- **{ui.guide.line}**: separates parts of a page.

A page can hold 4 recipes, pictures and block pictures together.

## Too much for one page

The book does not break pages by itself. When there is too much, the editor shows how many lines are over. Press **{ui.guide.moveOver}** to move the rest.

Texts differ in length between languages. Before you export, check the others with **{ui.previewLanguage}**.

## In the game

- Turn on **{ui.guide.starter}** in the export window to give new players a copy. Players can also craft it. Set the recipe in **{ui.bookItem.title}**.
- An entry counts as read once it was opened. Unread ones have a small dot. The first page shows the progress, and each player has their own.
- Reading progress is kept when you update the guide.

> Guides cannot be submitted to the community, and a guide cannot be turned into a quest book or back.
