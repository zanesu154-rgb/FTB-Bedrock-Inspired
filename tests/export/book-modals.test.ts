import { selfCheck } from "../../src/export/selfCheck";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { MODAL_ROWS, NO_TEAM_MODAL } from "../../src/export/contract";
import { DETAIL_SLOTS } from "../../src/export/detailUi";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("allocates the global modal after detail slots and gates it with slot zero", async () => {
  const { lang, skin } = context();
  const { files, built } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  expect(built.modalStart).toBe(built.pages[0].detailStart! + DETAIL_SLOTS);
  const ui = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const modal = ui.tzgq_quest_book.controls[0].tzgq_data.controls.find((entry: Record<string, unknown>) => entry.tzgq_modal_0).tzgq_modal_0;
  expect(modal.collection_index).toBe(0);
  expect(JSON.stringify(modal.bindings)).toContain(NO_TEAM_MODAL);
  const body = modal.controls.find((entry: Record<string, unknown>) => entry.modal_body).modal_body;
  const button = body.controls.find((entry: Record<string, unknown>) => entry[`modal_button_${MODAL_ROWS}`])[`modal_button_${MODAL_ROWS}`];
  const press = button.controls.find((entry: Record<string, unknown>) => entry.press).press;
  expect(press.collection_index).toBe(built.modalStart + MODAL_ROWS);
  press.collection_index = built.modalStart - 1;
  files.set("Quests_RP/ui/chest_screen.json", new TextEncoder().encode(JSON.stringify(ui)));
  expect(selfCheck(files, []).join("\n")).toContain("弹窗槽");
});

it("builds campaign choices with static titles and selected and unavailable markers", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  const { files, built } = await buildPackFiles({
    config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const campaigns = built.modals.find(modal => modal.tag === "|modal:campaign|")!;
  expect(campaigns.rows.map(row => [row.action.id, row.label])).toEqual(config.campaigns.map(entry => [entry.id, entry.titleKey]));
  const ui = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(ui).toContain("|selected|");
  expect(ui).toContain("|unavailable|");
});

it("paginates chapter tasks at eight rows and reuses slots and existing artwork", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  const { files, built } = await buildPackFiles({
    config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const lists = built.modals.filter(modal => modal.tag.startsWith("|modal:list:trail:start"));
  expect(lists.map(modal => modal.rows.length)).toEqual([8, 8, 8, 2]);
  const index = built.modals.indexOf(lists[0]);
  const parsed = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const first = parsed.tzgq_quest_book.controls[0].tzgq_data.controls.find((row: Record<string, unknown>) => row[`tzgq_modal_${index}`]);
  expect(JSON.stringify(first)).toContain("start_badge_claimable");
  expect(lists[0].footer).toContainEqual(expect.objectContaining({ action: { kind: "modal_page", id: lists[1].tag } }));
  expect([...files.keys()].some(path => /textures\/tzgq\/modal_/.test(path))).toBe(false);
});

it("exports the chest-only runtime without a server-ui dependency", async () => {
  const { lang, skin } = context();
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  expect(new TextDecoder().decode(files.get("Quests_BP/manifest.json"))).not.toContain("@minecraft/server-ui");
  expect(files.has("Quests_BP/scripts/ui/index.js")).toBe(false);
  for (const [name, bytes] of files) {
    if (!name.startsWith("Quests_BP/scripts/") || !name.endsWith(".js")) continue;
    expect(new TextDecoder().decode(bytes)).not.toMatch(/ActionFormData|@minecraft\/server-ui/);
  }
});
