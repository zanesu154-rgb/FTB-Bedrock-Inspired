# Backgrounds, sounds and toasts

Put something behind the quest map, choose the sounds for finished quests, and change the text and colors of the completion toast.

## Block backdrop

Tile a vanilla block behind the quests. Under **{ui.appearance}**, press **{ui.choose}** next to **{ui.backdrop.title}**. You can search by name.

![Stone bricks as the backdrop](../images/en_US/backdrop.png)

- **{ui.backdrop.brightness}** starts at 40%. Quests are hard to read on a bright block.
- The game's own texture is used, so your pack does not grow. If a player has a texture pack, the backdrop follows it.
- Only the default and Blueprint skins have it, and the whole book uses one block.

## Background pictures

To use your own picture, upload a PNG. There are three places for it:

| Place | Where to set it | Where it shows |
| --- | --- | --- |
| Whole book | **{ui.questGraphBackground}** under **{ui.appearance}** | All pages without their own picture |
| Chapter | **{ui.chapterBackground}** in the chapter properties | This chapter |
| Page | **{ui.pageBackground}** in the page properties | This page |

- The smaller one wins: a page over its chapter, a chapter over the book.
- Each place can hold several pictures. They are stacked in the order of the list, and the arrows change the order.
- Press a picture to change its **{ui.opacity}** and **{ui.fit2}**. After **{ui.unlockToAdjust}** you can drag and resize it on the canvas.
- **{ui.scrolling}**: **{ui.fixed}** keeps the picture still. **{ui.scrollWithTheCanvas}** moves it with the quests.
- **{ui.layers.aboveGraph}** draws the picture over the quests, for frames and decoration. Quests can still be pressed.

A picture can be up to 1024×1024 and 1 MB, and all pictures of a book up to 20 MB together. The Journal skin does not show background pictures.

## Sounds

**{sound.settings}** at the bottom of **{ui.appearance}** has three entries: **{sound.questComplete}**, **{sound.chapterComplete}** and **{sound.rewardClaimed}**. In a new project, only finished quests make a sound.

Press one of them and choose where the sound comes from:

- **{sound.vanilla}**: sounds of the game. You can play most of them here. For the others, press **{sound.copyCommand}** and listen in the game.
- **{sound.builtin}**: a piece of music for a finished challenge. It suits a finished chapter.
- **{sound.imported}**: your own OGG files, up to 500 KB each and 5 MB together. 1 to 3 seconds is best.

You can also change the volume and pitch. Only the player who finished the quest hears the sound.

For a different sound in one quest or chapter, set it in the properties there. When the last quest of a chapter is finished and the chapter has a sound, only the chapter sound plays.

## Completion toast

A notice pops up when a quest is finished. Select a quest and open **{ui.toast.title}** on the right:

![Changing the completion toast](../images/en_US/toast.png)

- Press a text in the preview to change it for this quest. Leave it empty for the default text.
- Press a text, the border or the background to change its color. **Colors change for the whole book.**
- To show no toasts in a chapter, set **{ui.completionNotice}** to **{ui.offForThisChapter}** in the chapter properties. Sounds of the chapter are not affected.

**{ui.completionToastStyle}** is **{ui.auto}** at first: if a player's world has WUPO or BedrockAdvancements, their toasts are used and your colors have no effect. Choose **{ui.btbBuiltIn}** to always use your own.
