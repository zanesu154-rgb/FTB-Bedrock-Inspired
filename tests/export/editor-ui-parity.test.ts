import { parseLang } from "../../src/schema/lang";
import { siteLanguages } from "../../src/i18n/registry";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { encodePNG } from "../../src/export/png";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { newIdentity } from "../../src/store/progressMode";

it("matches the current quest book export byte for byte", async () => {
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { bytes } = await buildPack({
    config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) },
  });
  // Sample config, language, and chest UI are unchanged. The hash moved because
  // conditions/index.js and main.js (copied into every pack) now filter when
  // and read a place only when a candidate has when.
  // Restoring those two scripts reproduces 964b4a22… / e8ab3831….
  // PR #74's follow-up (read a kill place only when a candidate has when) changed
  // those scripts again after its snapshot was taken; main has exported
  // cdf3258e… / 4dc09932… since that merge. Pack files are otherwise identical.
  // The arrow tooltip now localizes its label: one static localize: true label per
  // possible target or count, picked by a tag that chest.js writes on the arrow slot;
  // generated/layout.js no longer carries questTitles.
  // Any-of conditions changed only the copied scripts (conditions/index.js, poll.js,
  // config/index.js, main.js, ui/chest.js, ui/chestDetail.js); every other pack file
  // hashes the same as before.
  // Live collect counts and the ready-to-submit toast changed only conditions/index.js,
  // config/index.js, progress/store.js, ui/chest.js and ui/chestDetail.js.
  // Ready-to-submit nodes: chest_screen.json gains a ready_badge per quest node, the pack
  // gains start_badge_ready.png and start_frame_<shape>_active_ready.png, and chestSlots.js /
  // chest.js write the _ready suffix.
  // Chapter sidebar (docs/spec/chapter-sidebar.md): chest_screen.json, both .lang files (single-line
  // names), ui/chest.js and ui/chestSlots.js changed, and four sidebar_*.png textures were added;
  // layout.js and every other file hash the same as before. The detail time badge now has top-left anchors.
  // Sidebar sits 5 units further left in the BTB drawer, the claimable "!" shares the done-tick spot,
  // and default-skin detail dividers inset 8 (start_canvas side border): chest_screen.json only.
  // The book canvas grows by the canvas border so a page is fully visible; loot tables show their names.
  // ui/chestDetail.js shows progress of 1000 and up as k / m (compactCount).
  // Lottery panel for random rewards (docs/spec/lottery.md): new ui/lottery.js, chest.js / chestDetail.js,
  // four tzgq.ui.lottery keys in both .lang files, and the panel in chest_screen.json; BTB also lightens
  // the choice prompt text. The lottery slides (idle offset animation, quarter-cell roll), rarity frames
  // lottery_*.png ship only with a lottery, and secret_mark.png was redrawn.
  // Rolling cells read textures from slots 17-22 (generated/lottery.js), frames renamed lot_frame_<n>, gradient veils.
  // Cells show icons only; one middle frame (common, then the win's rarity), linear fades on one solid colour.
  // FTB parity (docs/spec/ftb-parity.md): grown hover frames, breathing hover edges, fixed arrow tooltips with dark
  // no-target arrows, compact lists beside the arrows for several targets (chest.js / chestDetail.js), count 1 badges,
  // reward names in rarity colours and choice tooltips listing options ("- option" lang lines).
  // Shared detail layers change only Quests_RP/ui/chest_screen.json in both fixtures.
  // Compact status badges change chest_screen.json and the two chest runtime scripts, and add seven status_badge PNGs.
  // Restore clicked graph markers in chest.js and guard the badge bindings with a transparent empty-suffix asset.
  // Bounty support updates the shared runtime and UI language. The board and generated data are optional.
  // Both fixtures now include the supplied pack_icon.png in each pack root.
  // The quest book inventory guard and refresh affordability update the runtime scripts and both .lang files.
  // ZIP entry dates use the same DOS epoch in all host time zones.
  // Item reward ranges change only Quests_BP/scripts/rewards/index.js in both fixed-count fixtures.
  // The ordinary node frame is a persistent control outside the button again. Only Quests_RP/ui/chest_screen.json changes in both fixtures.
  // The active series arrow updates chest_screen.json and adds localized captions to both .lang files.
  // #134, #135 and #137 updated Chinese counts and wording in zh_CN.lang. #141 centered row_status in chest_screen.json.
  // Bounty caching, detail invalidation and reroll refunds change only bounty/index.js and ui/chest.js in both packs.
  // Sharing snapshots by player ID and evicting them on leave changes only bounty/index.js in both fixtures.
  // Phase B: file-by-file ZIP comparison verified only six added RP .lang files and the RP languages.json update.
  // Compared both exports file by file: only 21 intended wording and punctuation fixes in six RP .lang files.
  // Six-language retranslation. File-by-file comparison confirmed only the six .lang templates and their generated detail text changed.
  // Sound dispatch and toast deduplication: byte comparison isolated conditions/index,
  // config/index, rewards/index, ui/chest and ui/toast scripts only. No audio in this fixture.
  // Locked progress (docs/spec/locked-progress.md). File-by-file comparison against the previous
  // snapshot changed only these entries in both fixtures. quests_config.js is unchanged because the
  // sample omits the optional field:
  // - Quests_BP/scripts/conditions/index.js: count or finish while locked, one settlement;
  //   a locked quest does not store or announce readyToast
  // - Quests_BP/scripts/conditions/poll.js: poll locked state conditions unless afterUnlock
  // - Quests_BP/scripts/config/index.js: mode tag on each event-index entry
  // - Quests_BP/scripts/ui/chest.js and ui/chestSlots.js: hourglass adornment
  // - Quests_RP/ui/chest_screen.json: hourglass hover line
  // - Quests_RP/texts/*.lang: tzgq.ui.hourglass and tzgq.ui.more_completed
  // - Quests_RP/textures/tzgq/status_badge_h.png: added
  // Compared all 232 ZIP entries: only chest_screen.json changed. All 211 hover normalizations
  // now strip §f, §o and §r left to right. This fixture has no optional chapter or bounty HUD.
  // Claim controls in both fixtures: chest.js, chestDetail.js, chestSlots.js, the shared detail
  // and disabled footer controls in chest_screen.json, and two UI keys in each exported locale.
  // Default quests_config.js and slot layout are unchanged.
  // Compared both ZIPs against 6cbd909. Personal pins add ui/pins.js, main.js wiring,
  // chest.js and chestDetail.js controls, five keys per locale and chest_screen.json
  // list headers/compact lists. The extra detail slot shifts generated/layout.js modalStart by one.
  // Neither fixture has page names, so their config and existing language entries stay identical.
  // Wider detail tooltips and concise reward labels change only chest_screen.json and en_US.lang in both packs.
  // Sidebar truncation now ends in ASCII "..." and uses textWidth, which moves the cut on two English chapter lines.
  // Refreshing bounties also fills cooling slots and restarts the passive period: only bounty/board.js and bounty/index.js change.
  // Pin rows are collection panels so their progress label may carry collection_index (content log); only chest_screen.json changes.
  // Scoreboard rewards share addScore: only bounty/index.js changes (reverting it restores both previous hashes).
  // "Choose only one" quests: scripts and UI of a book without them are byte-identical; only the .lang files gain four texts.
  // Twelve entries: only ui/chest.js and ui/chestDetail.js change (entry slots go through one function) for books without long quests.
  // Several bounty boards: only bounty/index.js, config/index.js, conditions/pollCore.js, main.js and ui/chest.js change in both packs.
  // Bounty signs (default skin): without a board only the .lang files gain seven texts. Scripts and UI are byte-identical.
  // Lines sharing a stretch gain edge_active_N / edge_complete_N controls in chest_screen.json; .lang files gain bounty_next and shorter bounty_price texts.
  // One sidebar per campaign instead of one per page (chest_screen.json), and pollModal restores a pressed disabled entry (chest.js).
  // Linked quests: only chest.js changes, where visibilityOn wraps questVisibility and showQuest checks the page first.
  // Only hud_screen.json changes: tzgq_toast_latch is gone and tzgq_toast_stack reads #hud_title_text_string itself.
  // Only bounty/index.js changes: its clock keeps going without the daylight cycle.
  expect(createHash("sha256").update(bytes).digest("hex")).toMatchInlineSnapshot(`"049ab31da7eb31e3713041926cf4f10c89a1fa7c6ca166a9223f7732dcc1874f"`);
});

it("matches the export with Release art and packs only referenced icons", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].icon = "minecraft:oak_log";
  config.campaigns[0].quests[0].conditions = [{ id: "hunt", type: "kill", entityId: "minecraft:zombie", count: 1 }];
  config.campaigns[0].chapters[0].icon = "minecraft:oak_log";
  const pixels = new Uint8Array(64 * 64 * 4).fill(255);
  const icon = encodePNG(pixels, 64, 64);
  const stem = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const input = {
    config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0] as [number, number, number],
      bpHeader: stem(1), bpData: stem(2), bpScript: stem(3), rpHeader: stem(4), rpModule: stem(5) },
    releaseIcons: new Map(["minecraft:oak_log", "minecraft:torch", "minecraft:oak_planks", "entity:minecraft:zombie", "minecraft:unused_test_icon"].map(key => [key, icon])),
  };
  const result = await buildPack(input);
  // Phase B: file-by-file ZIP comparison verified only six added RP .lang files and the RP languages.json update.
  // Compared both exports file by file: only 21 intended wording and punctuation fixes in six RP .lang files.
  // Six-language retranslation. File-by-file comparison confirmed only the six .lang templates and their generated detail text changed.
  // Sound dispatch and toast deduplication: byte comparison isolated conditions/index,
  // config/index, rewards/index, ui/chest and ui/toast scripts only. No audio in this fixture.
  // Locked progress changes the same pack files as the sample fixture above. The release-art
  // fixture adds no further entries.
  // Compared all 237 ZIP entries: only chest_screen.json changed. All 211 hover normalizations
  // now strip §f, §o and §r left to right. This fixture has no optional chapter or bounty HUD.
  // Compared both ZIPs against 6cbd909. Personal pins add ui/pins.js, main.js wiring,
  // chest.js and chestDetail.js controls, five keys per locale and chest_screen.json
  // list headers/compact lists. The extra detail slot shifts generated/layout.js modalStart by one.
  // Neither fixture has page names, so their config and existing language entries stay identical.
  // The same sidebar truncation change updates the English sidebar lines in this fixture too.
  // Per-bounty prerequisites: with bounty/board.js and bounty/index.js reverted, both exports match the previous hashes.
  // Bounty signs (default skin): without a board only the .lang files gain seven texts. Scripts and UI are byte-identical.
  // Lines sharing a stretch gain edge_active_N / edge_complete_N controls in chest_screen.json; .lang files gain bounty_next and shorter bounty_price texts.
  // One sidebar per campaign instead of one per page (chest_screen.json), and pollModal restores a pressed disabled entry (chest.js).
  // Linked quests: only chest.js changes, where visibilityOn wraps questVisibility and showQuest checks the page first.
  // Only hud_screen.json changes: tzgq_toast_latch is gone and tzgq_toast_stack reads #hud_title_text_string itself.
  // Only bounty/index.js changes: its clock keeps going without the daylight cycle.
  expect(createHash("sha256").update(result.bytes).digest("hex")).toMatchInlineSnapshot(`"9c47aa59fac4a138a6d3d6199911e1cf275c67f078414eb3dd253e82fd2d2c9e"`);
  expect(result.iconStats).toEqual({ count: 4, bytes: icon.byteLength * 4 });
  const { files, chestUi } = await buildPackFiles(input, true);
  const read = (name: string) => new TextDecoder().decode(files.get("Quests_RP/texts/" + name));
  const locales = JSON.parse(read("languages.json")) as string[];
  expect([...locales].sort()).toEqual(siteLanguages.map(row => row.id).sort());
  expect(files.has("Quests_RP/texts/language_names.json")).toBe(false);
  const english = parseLang(read("en_US.lang"));
  for (const id of locales) {
    const table = parseLang(read(id + ".lang"));
    expect(Object.keys(table).sort(), id).toEqual(Object.keys(english).sort());
    expect(Object.keys(english).filter(key => english[key].trim() && (!table[key]?.trim() || table[key] === key)), id).toEqual([]);
  }
  expect(read("ja_JP.lang")).toContain("オークの板材");
  const root = "Quests_RP/textures/tzgq/icons/";
  expect(files.get(root + "oak_log.png")).toEqual(icon);
  expect(files.get(root + "torch.png")).toEqual(icon);
  expect(files.get(root + "oak_planks.png")).toEqual(icon);
  expect(files.get(root + "entity_zombie.png")).toEqual(icon);
  expect(files.has(root + "unused_test_icon.png")).toBe(false);
  const controls = expandChestTemplates(JSON.parse(JSON.stringify(chestUi)));
  for (const [group, texture] of [["page", "oak_log"], ["detail", "torch"], ["detail", "oak_planks"], ["detail", "entity_zombie"], ["modal", "oak_log"]]) {
    const instances = controls.tzgq_quest_book.controls[0].tzgq_data.controls
      .filter((entry: object) => Object.keys(entry)[0].startsWith(`tzgq_${group}_`));
    expect(JSON.stringify(instances)).toContain(`textures/tzgq/icons/${texture}`);
  }
});

it("exports the selected Release-only icon without packing the rest of the catalog", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].icon = "minecraft:cherry_boat";
  const icon = encodePNG(new Uint8Array(64 * 64 * 4).fill(255), 64, 64);
  const { files, chestUi } = await buildPackFiles({
    config, lang, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
    releaseIcons: new Map([["minecraft:cherry_boat", icon], ["minecraft:copper_grate", icon]]),
  });
  expect(files.get("Quests_RP/textures/tzgq/icons/cherry_boat.png")).toEqual(icon);
  expect(files.has("Quests_RP/textures/tzgq/icons/copper_grate.png")).toBe(false);
  expect(JSON.stringify(chestUi)).toContain("textures/tzgq/icons/cherry_boat");
});

it("uses vanilla target textures or a generic check when Release art is absent", async () => {
  const { questDetailUi } = await import("../../src/export/detailUi");
  const quest = loadSampleConfig().campaigns[0].quests[0];
  quest.conditions = [
    { id: "wood", type: "collect", itemId: "minecraft:oak_log", count: 1 },
    { id: "hunt", type: "kill", entityId: "minecraft:zombie", count: 1 },
    { id: "custom", type: "kill", entityId: "demo:unknown", count: 1 },
    { id: "visit", type: "reach_dimension", dimensionId: "minecraft:the_end" },
  ];
  const body = questDetailUi(quest, "test", 40).controls?.[1].body.controls ?? [];
  for (const [index, texture] of ["blocks/log_oak", "items/spawn_eggs/spawn_egg_zombie", "tzgq/detail_check_incomplete", "blocks/end_stone"].entries()) {
    const icon = body.find(row => row[`condition_icon_${index}`])?.[`condition_icon_${index}`];
    expect(icon).toMatchObject({ texture: "textures/" + texture, alpha: 0.6 });
  }
  expect(body.find(row => row.condition_done_0)?.condition_done_0).toMatchObject({ size: [9, 9], collection_index: 45 });
});
