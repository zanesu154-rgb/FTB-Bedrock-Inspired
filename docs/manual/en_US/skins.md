# Skins and layout

Change how the book looks: four skins, full screen, the colors of lines and text, and a see-through canvas.

All of this is under **{ui.appearance}** on the right and applies to the whole book. On a phone, press **{ui.phoneDetails}** below the canvas first.

You can change the skin at any time. Quests, connections and player progress stay the same. Just export again.

## Default

Chapters on the left and the quest map in the middle, close to the style of the vanilla screens.

![The default skin](../images/en_US/skin-default.png)

## BTB Minimal

Dark, with thin borders. Chapters are in a drawer on the left, so quests get the most room.

![The BTB Minimal skin](../images/en_US/skin-minimal.png)

## Blueprint

No title bar and no bottom bar. Chapters are on the left, a strip of buttons is on the right, and the map runs from the top of the screen to the bottom.

![The Blueprint skin](../images/en_US/skin-blueprint.png)

## Journal

An open book: the quest list on the left page and the details on the right page. Good for stories and quests done in order.

![The Journal skin](../images/en_US/skin-journal.png)

- Players mostly use the list. The quest map is behind the Flowchart button in the details. Turn it off with **{ui.journal.showFlowchart}**.
- The color of a chapter's bookmark is in the chapter properties.
- This skin has its own paper and size, so it has no target device, colors, block backdrop or background pictures. Your settings come back when you change to another skin.

## Target device

- **{ui.fullScreenBook}**: the choice for new projects. The book fills the screen, and one pack works on computers and phones.
- **{ui.desktop}**, **{ui.phone}**, **{ui.custom}**: a fixed size. You rarely need these, unless you build for one kind of device only.

In full screen, quests are never scaled. A larger screen simply shows more. The canvas has two pairs of guide lines:

- **Dotted**: the width a phone shows at its largest interface size. Keep important quests inside.
- **Dashed**: the width a computer shows.

> In the game, the quest map scrolls up and down only, not sideways. Split a page that is too wide.

## Colors of lines and text

**{ui.connectionWidth}** can be thin, medium or thick.

Open **{ui.colors.title}** to change 5 line colors and 8 text colors:

- Lines are colored by state: {ui.colors.locked}, {ui.colors.active} and {ui.colors.complete}, plus prerequisites and successors while the mouse is over a quest.
- You are warned when a color is too close to the background.
- `§` colors written in a text come first.
- Colors you changed stay the same when you change the skin. The others follow the skin.

## Canvas transparency

Raise **{ui.glass.title}** and players see the game behind the quest map. Only the background behind the quests becomes see-through. The frame, buttons and quest details do not change.

Use **{ui.day2}** and **{ui.night}** below it to check that the map is readable in both. Blueprint starts at 15%.
