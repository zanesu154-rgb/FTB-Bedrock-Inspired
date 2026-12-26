import { controlRect } from "../../src/editor/uiLayout";
import type { UiControl } from "../../src/export/jsonUi";
import { skinView } from "../../src/skin/vanilla-icons";
import { selfCheck } from "../../src/export/selfCheck";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { parseLang } from "../../src/schema/lang";
import { selectedSeriesKey } from "../../src/export/bookModals";
import { PIN_START, MODAL_ROWS, NO_TEAM_MODAL } from "../../src/export/contract";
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
  const panels = Object.assign({}, ...ui.tzgq_quest_book.controls[0].tzgq_data.controls);
  const pins = panels["tzgq_pins_" + built.pages[0].campaignId];
  const group = Object.assign({}, ...pins.controls);
  expect(group.modal_title.text).toBe("tzgq.ui.pinned");
  for (let i = 0; i < 3; i++) {
    const row = group["pin_row_" + i];
    expect(row.collection_index).toBe(built.modalStart + PIN_START + i);
    expect(Object.assign({}, ...row.controls).press.collection_index).toBe(row.collection_index);
  }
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

it("uses the normal series button and marks the selected localized title with a green arrow", async () => {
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
  expect(ui).not.toContain("current_campaign");
  expect(ui).toContain("selected_caption");
  for (const locale of ["en_US", "zh_CN"] as const) {
    const labels = parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${locale}.lang`)));
    for (const { label } of campaigns.rows) {
      expect(labels[selectedSeriesKey(label)]).toBe(`${labels[label]}§a <§r`);
    }
  }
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
  const content = Object.assign({}, ...Object.values(first as Record<string, UiControl>)[0].controls!);
  const modal = Object.assign({}, ...content.modal_body.controls);
  const questRow = Object.assign({}, ...Object.assign({}, ...modal.modal_button_0.controls).modal_row.controls);
  expect(questRow.row_status).toMatchObject({ type: "image", collection_index: built.modalStart });
  const [rowWidth, rowHeight] = modal.modal_button_0.size;
  const [badgeWidth, badgeHeight] = questRow.row_status.size;
  const [left, top] = questRow.row_status.offset;
  expect(top).toBe(rowHeight - top - badgeHeight);
  expect(rowWidth - left - badgeWidth).toBe(top);
  expect(questRow.row_status.bindings).toContainEqual(expect.objectContaining({ target_property_name: "#texture" }));
  expect(questRow.row_status.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible", source_property_name: "(not ((#hover_text - '|') = #hover_text))",
  }));
  expect(Object.keys(questRow).filter(name => /^(row_status|status_|badge_)/.test(name))).toEqual(["row_status"]);
  expect(files.get("Quests_RP/textures/tzgq/status_badge_q.png"))
    .toEqual(files.get("Quests_RP/textures/tzgq/start_badge_claimable.png"));
  const neutralBadge = files.get("Quests_RP/textures/tzgq/status_badge_n.png");
  expect(neutralBadge).toBeDefined();
  expect(files.get("Quests_RP/textures/tzgq/status_badge_.png")).toEqual(neutralBadge);
  expect(lists[0].footer).toContainEqual(expect.objectContaining({ action: { kind: "modal_page", id: lists[1].tag } }));
  expect([...files.keys()].some(path => /textures\/tzgq\/modal_/.test(path))).toBe(false);
});

it("uses vanilla forms for the administrator menu only", async () => {
  const { lang, skin } = context();
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  expect(new TextDecoder().decode(files.get("Quests_BP/manifest.json"))).toContain("@minecraft/server-ui");
  expect([...files.keys()].some(path => path.endsWith("server_form.json"))).toBe(false);
  expect(files.has("Quests_BP/scripts/ui/index.js")).toBe(false);
  for (const [name, bytes] of files) {
    if (!name.startsWith("Quests_BP/scripts/") || !name.endsWith(".js") || name === "Quests_BP/scripts/admin/form.js") continue;
    expect(new TextDecoder().decode(bytes)).not.toMatch(/ActionFormData|@minecraft\/server-ui/);
  }
});

it.each(["btb", "adrift", "prototype"] as const)("exports full-screen %s input shields and single-marker bindings", async skinId => {
  const { lang } = context();
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin: skinView(skinId), identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const doc = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const data = doc.tzgq_quest_book.controls[0].tzgq_data;
  const entries: [string, UiControl][] = data.controls.flatMap(Object.entries);
  const graphLayer = Math.max(...entries.filter(([name]) => !/^tzgq_(modal|pins|detail|shared_detail)_/.test(name)).map(([, control]) => control.layer ?? 0));
  const overlays = entries.filter(([name]) => name.startsWith("tzgq_modal_") || name === "tzgq_shared_detail_underlay");
  expect(overlays.length).toBeGreaterThan(4);
  for (const [name, overlay] of overlays) {
    const groups = Object.assign({}, ...overlay.controls!);
    const [first, body] = overlay.controls!.filter(group => !("close_outside" in group));
    const shield = Object.values(first)[0];
    expect(overlay.layer, name).toBeGreaterThan(graphLayer);
    expect(shield).toMatchObject({ type: "input_panel", size: ["100%", "100%"], consume_hover_events: true });
    expect(Object.values(body)[0].layer).toBeGreaterThan(shield.layer ?? 0);
    // Prerequisite / follow-up lists open over the detail without dimming it; a click outside closes them.
    const navList = JSON.stringify(overlay.bindings).includes("|modal:deps:") || JSON.stringify(overlay.bindings).includes("|modal:next:");
    if (navList) {
      expect(overlay.layer).toBe(600);
      expect(groups.close_outside).toMatchObject({ type: "button", size: ["100%", "100%"] });
      expect(groups.close_outside.layer).toBeLessThan(groups.modal_body.layer);
      expect(shield.controls!.map((group: Record<string, unknown>) => Object.keys(group)[0])).toEqual(["shield_scroll"]);
      continue;
    }
    expect(shield.controls).toEqual([
      { dim: expect.objectContaining({
        texture: "textures/ui/Black", size: ["100%", "100%"], alpha: skinId === "btb" ? 0.6 : 0.7,
      }) },
      { shield_scroll: expect.objectContaining({
        type: "scroll_view", layer: 0, size: ["100%", "100%"], touch_mode: "$touch",
      }) },
    ]);
    const screen = { x: 0, y: 0, width: 427, height: 240 };
    expect(controlRect(controlRect(controlRect(screen, data), overlay), shield)).toEqual(screen);
  }
  function checkBindings(value: unknown) {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "source_property_name" && typeof child === "string") expect(child).not.toContain(" or ");
      checkBindings(child);
    }
  }
  for (const [name, bytes] of files) {
    if (name.endsWith(".json")) checkBindings(JSON.parse(new TextDecoder().decode(bytes)));
  }
});
