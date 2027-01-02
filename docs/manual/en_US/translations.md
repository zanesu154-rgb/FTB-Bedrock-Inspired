# Languages and translation

Make your quest book readable for players of other languages. Translate it in the editor, or export a table for someone else.

## Two language settings

- **{ui.siteLanguage}**: the language of the editor itself. It does not change your quest book.
- **{ui.previewLanguage}**: the language of the quest texts you are writing now.

For example, use the site in English and set the preview language to 日本語. When you change a quest title, you change its Japanese title.

There are 8 languages: 简体中文, English, 日本語, 한국어, Tiếng Việt, Русский, Français and Português (Brasil).

## When a translation is missing

Players see the language of their game. A text that is missing in it is shown in English, and if there is no English either, in Chinese.

So one language is enough to publish. To reach more players, add English first.

Some things are translated already: the names of vanilla items, blocks and mobs, the default texts of conditions, and the buttons of the quest book.

## Translate one by one

1. Set **{ui.previewLanguage}** to the language you want to write.
2. Open **{ui.language}** on the right. It lists all texts of the book. Fill them in.

![The language panel](../images/en_US/languages.png)

Check a language under **{project.checkMissing}**, and **{ui.validation}** tells you when a translation is missing in it.

## Translate with a table

For many texts, or when someone helps you, use a CSV table:

1. In **{ui.language}**, press **{csv.export}** and choose the source and target language.
2. Open it in a spreadsheet and **change only the `translation` column**. Leave a cell empty to skip it.
3. Press **{csv.import}**, look at the preview and confirm.

Keep in mind:

- Save it as CSV UTF-8, or the letters get garbled.
- `%1` and `%2` are filled in by the game. Keep them. You may change their order.
- `§` starts a color code. Keep those too.
- If you changed a source text after the export, its row is marked **{csv.stale}** and is not imported by default.
- You can undo the whole import at once.

> Vietnamese players need to turn on the Vietnamese language pack in the game's global resources before they can choose the language.
