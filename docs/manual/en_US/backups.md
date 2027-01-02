# Backups and updates

Where your project is stored, how to back it up, and how to update a published quest pack without losing player progress.

Projects are saved by themselves in the browser you are using. **Clearing your browser data deletes them**, and they do not appear on other devices. So keep a backup.

## Three kinds of backup

| Way | How | Good for |
| --- | --- | --- |
| Cloud backup | Press **{account.menu}** in the ☰ menu. After that it is automatic | Every day, the least work |
| Add-on | Every exported `.mcaddon` contains one by default | Just keep the add-on |
| Backup file | Press **{ui.exportJSONBackup}** in the ☰ menu | Keeping your own copy, or sending it to a partner |

Imported [add-ons](addons.md) are not part of a backup. Import them again after restoring.

## Cloud backup

- It uploads one minute after you stop editing. The last 5 copies of each project are kept, plus one a day for the last 7 days.
- Press **{account.backups}** and then **{account.restore}**. This makes a new project and never replaces one.
- A project can be up to 10 MB, and an account has 200 MB.
- This is a backup, not a sync. Changes from two devices are not merged. When you switch devices, restore the newest copy first.

## Restore from a file

Press **{ui.restoreBackup}** in the ☰ menu and choose a `.json`, `.zip` or `.mcaddon` file.

For an `.mcaddon` there are two choices:

- **{ui.embed.continue}**: go on with the same pack. Players keep their progress.
- **{ui.embed.fresh}**: make it a separate pack that can be installed next to the old one.

Add-ons exported before version 1.17.6 have no backup inside and cannot be restored.

## Keep others from opening your project

Anyone who has your add-on can open the project with the backup inside. If you do not want that, turn off **{ui.embed.title}** in the export window and keep a backup file yourself.

![Options in the export window](../images/en_US/export-options.png)

## Update a published pack

Change the same project and export it again. The version goes up by itself, and the new pack replaces the old one when players import it.

These changes keep player progress:

- Changing texts, icons, positions, skins and rewards.
- Adding quests, pages and chapters.
- Changing the conditions of a quest. Players who completed it stay complete.

These lose progress:

- **Deleting a quest**, even if you make the same one again. Change the old one instead.
- **Deleting a bounty board**.
- **Changing the {ui.progressMode}** between solo and team. It is locked after the first export to prevent this.
- **Exporting a copy of the project**. **{ui.duplicateThisProject}** makes a different pack that does not continue the old progress.

> Copy an important world in the game before you update its packs.
