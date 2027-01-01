# The quest map and chapters

How to divide a growing book into chapters, keep it tidy and find a quest quickly.

## Campaigns, chapters and pages

A quest book has three levels:

- **Campaign**: a whole line of quests, such as the main story. Players look at one campaign at a time, and most books need only one.
- **Chapter**: an entry in the list on the left of the game screen, with a name and an icon.
- **Page**: one quest map in a chapter. A chapter can have several pages, and players turn between them.

The sidebar lists all chapters and pages. Press a page to show it on the canvas. On a phone, look under **{ui.phoneOverview}**.

![Chapters and pages on the left, the quest map in the middle](../images/en_US/map.png)

- **Add**: press **+ {ui.newChapter}** or **+ {ui.newPage}** above the list.
- **Rename**: select a chapter, then change **{ui.chapterName}** and **{ui.chapterIcon}** on the right.
- **Group**: with many chapters, press **+ {ui.newGroup}** to keep some together. Players can fold the group.

> Keep a page to 64 quests at most. More than that looks crowded, and the validation tells you so. Split the page instead.

## Arrange quests

- Drag a quest. It lines up with the quests around it by itself.
- Hold Shift and press several quests, or drag a box from an empty spot, to select and move them together.
- Hold Ctrl or the space bar and drag to move the whole canvas.
- With several quests selected, the right side offers **{ui.alignHorizontally}**, **{ui.alignVertically}** and even spacing.
- If there is no room, drag the small squares on the frame to make the page larger. **{ui.fitPageToContent}** removes unused space.

To add many quests at once, press **{ui.generateRow}** in the sidebar. Enter the count, direction and spacing to get a whole row of connected quests.

## The menu of a quest

Right-click a quest, or press and hold it on a phone.

![The menu of a quest](../images/en_US/quest-menu.png)

- **{ui.addSuccessor}**: adds a connected quest to the right. Tab does the same.
- **{ui.addBranch}**: also connected, but placed below. Good for side paths.
- **{ui.addFork}**: adds two quests of which players can choose only one. See [Prerequisites and unlocking](unlocking.md#choose-only-one).
- **{ui.copy}**: copy, then right-click an empty spot and choose **{ui.paste}**.

## Connections

A connection sets the order. The rules are in [Prerequisites and unlocking](unlocking.md). This is about how it looks. Double-click a connection to add a waypoint, then drag that point around other quests. Right-click it for more:

- **{ui.connectionStyle}**: tree, diagonal, orthogonal and others.
- **{ui.edges.hide}**: the line is gone, the order stays.
- **{ui.edges.decorate}**: only a line, without any effect on unlocking.

## One quest on two pages

Should "Make an iron pickaxe" appear under both Mining and Tools? You do not need a copy. Right-click the quest, choose **{ui.link.addTo}** and pick a page.

This is a linked quest. It shares its content and progress with the original. Completing it in one place completes it everywhere, and its rewards can be claimed once. A copy, on the other hand, is a separate quest.

## Find a quest

Press the magnifying glass below the canvas, or Ctrl+F, to search by title, ID, item or entity.

Players can search in the game too, by using the quest book while sneaking.
