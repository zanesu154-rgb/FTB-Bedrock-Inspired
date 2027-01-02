# BTB (Beat The Bedrock)

English · [简体中文](README.md)

BTB is a browser-based quest editor for Minecraft Bedrock Edition, inspired by FTB Quests on Java Edition. Build chapter-based quest trees, set up dependencies and rewards, check the quest book in a player view, and export an `.mcaddon` that contains the behavior pack, resource pack and runtime scripts. Nothing to install: open the page and start building.

**[Open the editor](https://beatthebedrock.com/)** · [Manual](https://beatthebedrock.com/manual/en/) · [Changelog](CHANGELOG.md)

Current version: **v2.3.0**.

## Features

- **Quest trees**: drag-and-drop layout, dependency links, "any N of" dependencies, chapter unlocks, and optional, hidden, repeatable and team quests. A link can be hidden (the dependency still applies) or made decorative (drawn, but not a requirement).
- **Tasks**: collect or submit items, kill entities, break or place blocks, use items, interact with entities, reach an area, biome, dimension or height, check tags or scoreboards, script events and manual checkmarks. Event tasks can be filtered by place, time of day and held item; Use item can target specific blocks and require sneaking. Any task can be "one of several", and Collect can require a single item type.
- **Rewards**: items, XP, commands, loot tables, random rewards (with a lottery animation) and choice rewards; choice and random rewards can hold item bundles (kits). Rewards can auto-claim, be excluded from Claim all, or be claimed all at once from the quest page.
- **Animated icons**: pick several icons in the picker, or enter comma-separated IDs, and the quest icon cycles through them in game.
- **Recipes and block pictures**: quest and bounty details can show recipes and 3D block pictures, with the blocks and their numbers listed below.
- **Build a structure**: a condition that is met when players build what a block picture shows, in any of the four directions. With UtilityCraft imported, a condition can also check for an active multiblock machine nearby.
- **Guides**: a project type of its own that exports a book with pages. Put in texts, recipes, images and 3D block pictures (also imported from `.mcstructure` files); the book remembers what each player has read.
- **Bounty board**: solo bounties with configurable pools and refresh rules.
- **In-game UI**: an FTB-style quest book built on the chest screen. Completion toasts adapt to WUPO, BedrockAdvancements or BTB's own HUD.
- **In-game editing**: an export option, off by default, for Minecraft 26.50 or newer. Administrators change quests in the game and players get them at once; bring the changes back to the website with an exported world or screenshots of QR codes.
- **Backgrounds and sounds**: layered backgrounds at book, chapter and page level, plus quest-complete, chapter-complete and reward-claim sounds (vanilla, built-in or your own OGG).
- **8 languages**: the editor and the exported pack support Simplified Chinese, English, Vietnamese, Japanese, Korean, Russian, French and Brazilian Portuguese. Quest content can be written in several languages and handed to translators as CSV.
- **Manual**: [22 articles](https://beatthebedrock.com/manual/en/) in English and Chinese with a search. It is the first entry of the menu.
- **Guided tour**: on desktop, the first visit offers a tour with a demo cursor and hands-on practice. You can replay it from the menu at any time.
- **Quest book item and pack icon**: customize the book's name (8 languages), texture, enchant glint, crafting recipe and unlock condition; upload a pack icon or generate one from the book texture.
- **Community**: browse and download quest books on the [community page](https://beatthebedrock.com/community/), or start from someone else's shared template. Submit your own work or template from **File → Submit to community**; it goes public after review.
- **Phone editing**: in portrait, the canvas sits on top with "Chapter overview / Chapter details" tabs below; in landscape, the canvas is on the left with a tabbed panel on the right. Pan with one finger, zoom with two, and use the floating toolbar on a selected quest to connect, add successors or delete.

## From editor to game

1. In **File**, start a blank project, start from the sample, or restore a JSON backup.
2. Double-click the canvas to add a quest and drag nodes to arrange them. Select a quest to set its title, description, tasks, rewards and appearance, either in the quest detail or in the side panel. Drag a node's connector to create a dependency, or edit it under **Dependencies**.
3. Switch to **Player view**, click quests to open their details, and use **Simulate progress** to see locked, in-progress, claimable and completed states. Resolution, GUI scale, control bounds and reference images are under **Parity tools**. The **View** menu switches between list layouts.
4. Click the validation status in the top bar to review issues. Errors block export; warnings can be confirmed and skipped. Export the `.mcaddon`, import it into Bedrock and enable both packs for your world. In a test world, run `/give @s tzgq:quest_book` and use the book to open the quest screen.

Node frames can be circles, squares or diamonds (stars from older backups are shown and exported as diamonds). Press `Tab` with a node selected to add a follow-up quest. See **File → Keyboard shortcuts** for more.

The language dropdown in the top bar only changes the website language, and defaults to your browser's language. **Preview language** in the canvas toolbar chooses which language of the project you are viewing and editing; switch it, then edit, to write text for that language. You can also export a CSV from the **Language** panel on the right, have a translator fill in the `translation` column, and import it back.

Vietnamese requires players to enable a Vietnamese resource pack in Global Resources and then pick vi_VN manually in the game's language settings.

## Backgrounds and sounds

- **Backgrounds**: the book, each chapter and each page can hold several layers; levels without their own layers inherit from the level above. Each layer can be **Fixed** or **Scroll with the canvas**, sit below or above the nodes, and be scaled proportionally; transparent PNGs are supported. Parts outside the page are marked in the editor and clipped on export. Limits: 1024×1024 and 1 MiB per image, 20 MiB per book.
- **Sounds**: under **Skin → Sound effects**, pick sounds for quest complete, chapter complete and reward claimed; chapters and individual quests can override or mute them. Choose a vanilla sound, the built-in WUPO `challenge.ogg`, or import Ogg Vorbis files (500 KiB each, 5 MiB total). Only the player who triggered it hears the sound.

## Main packs, assets and backups

- **Main pack items**: choose **File → Import main pack** and pick a `.mcaddon`, `.mcpack` or `.zip`. The item picker shows the detected item and block names, with the identifier below the selection. When testing in game, the main pack that provides those items must still be enabled.
- **Add-on dependencies**: at export, choose "All required" (declared in the manifest, so the quest pack can't be enabled without them) or "Optional per chapter" (default). With "Optional per chapter", the quest pack checks installed add-ons when the world loads; chapters that need a missing add-on show as locked with the add-on's name, and everything else keeps working.
- **Skins and assets**: use the **Default** skin, or import assets you have the right to use in the **Skin** panel. The editor uses mac's Minecraft for Latin text and Unifont 16.0.04 for everything else and for the in-browser player preview; both are licensed under the SIL OFL 1.1.
- **Local saving**: projects are stored in your browser. Use **File → Export JSON backup** for a portable copy and **Restore backup** to bring it back as a separate local project. Duplicating a project generates new add-on UUIDs.

## Sample downloads

| File | Purpose |
| --- | --- |
| [Quest tree sample backup](https://beatthebedrock.com/downloads/tzgq-tree-preview-backup.json) · [Sample add-on](https://beatthebedrock.com/downloads/tzgq-tree-preview.mcaddon) | Compare the quest tree in the editor and in game |
| [WUPO quest backup](https://beatthebedrock.com/downloads/tzgq-wupo-quest-backup.json) · [Test add-on 1.0.2](https://beatthebedrock.com/downloads/tzgq-wupo-quest-test.mcaddon) | Edit a seven-chapter quest book, or use it in a test world with the WUPO main pack |

## Local development

Requires Node.js 22.

```bash
npm ci
npm run dev
```

```bash
npm run typecheck
npm test
npm run build
npm run test:browser
```

Browser tests run against the production build and use `/usr/bin/chromium` by default. Set `CHROMIUM_PATH` to use another Chromium.

- The add-on template lives in `public/template/`. For the chest screen and its preview, see [docs/chest-screen.md](docs/chest-screen.md) and [docs/ui-parity.md](docs/ui-parity.md).
- Licensed local assets can go in `public/assets/quests/` or `public/assets/vanilla/`; build their indexes with `npm run assets` and `npm run vanilla-icons`. Production builds exclude `public/assets/` from `dist` unless `COPY_PUBLIC_ASSETS=1` is set.
- The site is built by [GitHub Actions](.github/workflows/pages.yml) and published to GitHub Pages under `/FTB-Bedrock-Inspired/`, with the repository's Pages source set to GitHub Actions.
- Translation review files for each language are in `docs/i18n/review/`. Apply them with `node scripts/i18n-apply.mjs <file>` (add `--write` to save), then run `node scripts/i18n-review.mjs`.

### Updating vanilla names

The generator reads the `resource_pack` folder of Mojang's Bedrock Samples, specifically `textures/item_texture.json`, `textures/terrain_texture.json`, `texts/en_US.lang` and `texts/zh_CN.lang`. Generate the Release icon index first, then run:

```sh
npm run vanilla-icons -- /path/to/bedrock-samples/resource_pack dist/editor-art/index.json
```

Villagers and zombie villagers cycle through biome variants in the editor; exported add-ons use the desert variant for each.

The coverage test lists known file IDs that lack official names in both languages. The Pages build re-validates them against the freshly downloaded Release index.

## Integrating other add-ons

To read or advance BTB quest progress from another Bedrock add-on, or to run alongside another quest system, see the [integration guide](docs/integration.md).

## License

The code is released under the [MIT License](LICENSE). Third-party materials (Minecraft textures and derived icons, the mac's Minecraft and Unifont fonts, WUPO sounds, Journal skin art from [Porthole Quest](https://github.com/HaooooZhang/Porthole-Quest) and more) are covered in [NOTICE.md](NOTICE.md).

This project is not an official Minecraft product and is not approved by or associated with Mojang Studios or Microsoft.
