import { parseLang } from "../../src/schema/lang";
import { sidebarKey } from "../../src/export/sidebarText";
import { readFileSync } from "node:fs";
import { parseConfig } from "../../src/schema/quest";
import { expect, it } from "vitest";
import { BTB_CHECK, BTB_CLOSE, BTB_ERROR, BTB_PARTS, btbFile, btbMetadata, btbTexture } from "../../src/skin/btb";
import { skinView } from "../../src/skin/vanilla-icons";
import { buildPackFiles } from "../../src/export/mcaddon";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import type { UiControl } from "../../src/export/jsonUi";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate } from "../helpers";

it("exports the full-screen BTB skin with a client-side drawer and nine-slice defaults", async () => {
  const backup = JSON.parse(readFileSync("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  const { files, built } = await buildPackFiles({
    config: parseConfig(backup.config), lang: backup.lang, skin: skinView("btb"),
    template: loadTemplate(), identity: newIdentity(),
    loadFrame: path => path.startsWith("skin/btb/") && path.endsWith(".json")
      ? Promise.reject(Error("metadata unavailable")) : loadPublicFrame(path),
  });
  const json = (path: string) => JSON.parse(new TextDecoder().decode(files.get(path)));
  const packed = json("Quests_RP/ui/chest_screen.json");
  const document = expandChestTemplates(packed);
  const root: UiControl = document.tzgq_quest_book.controls![0].tzgq_data;
  expect(root.size).toEqual(["100%", "100%"]);
  expect(document.tzgq_quest_book.size).toEqual(["100%", "100%"]);
  const trail = built.pages.find(page => page.campaignId === "trail")!;
  const page = root.controls!.find(group => group[`tzgq_page_${trail.layoutId}`])!;
  const controls = Object.values(page)[0].controls!;
  const find = (name: string): UiControl => controls.find(group => group[name])![name];
  const chrome = root.controls!.find(group => group.btb_drawer_chrome)!.btb_drawer_chrome;
  const drawerControl = (name: string): UiControl => chrome.controls!.find(group => group[name])![name];
  const toggle = drawerControl("btb_drawer_toggle");
  expect(toggle).toMatchObject({ type: "toggle", toggle_default_state: false, focus_enabled: true });
  expect(toggle.collection_index).toBeUndefined();
  expect(JSON.stringify(toggle)).not.toContain("button.container_auto_place");
  expect(drawerControl("btb_drawer").bindings).toContainEqual(expect.objectContaining({
    source_control_name: "btb_drawer_toggle", source_property_name: "#toggle_state", target_property_name: "#visible",
  }));
  expect(packed).not.toHaveProperty("btb_drawer_slide");
  // One sidebar per campaign (chapter-sidebar.md), shown by the campaign tag in slot 0.
  const drawerPages = drawerControl("btb_drawer").controls!.filter(group => Object.keys(group)[0].startsWith("drawer_campaign_"));
  expect(drawerPages).toHaveLength(new Set(built.pages.map(page => page.campaignId)).size);
  expect(drawerPages.find(group => group[`drawer_campaign_${trail.campaignId}`])?.[`drawer_campaign_${trail.campaignId}`].bindings)
    .toContainEqual(expect.objectContaining({ target_property_name: "#visible", source_property_name: expect.stringContaining(`'|camp:${trail.campaignId}|'`) }));
  for (const group of root.controls!.filter(entry => Object.keys(entry)[0].startsWith("tzgq_page_"))) {
    expect(Object.values(group)[0].controls?.some(entry => Object.keys(entry)[0].startsWith("btb_drawer"))).toBe(false);
  }
  const graph = find("graph");
  const footer = find("footer");
  const shade = find("canvas_shade");
  expect(shade.texture).toBe(btbTexture("panel_bg"));
  expect(find("shell").texture).toBe(btbTexture("panel_bg"));
  const drawer = drawerControl("btb_drawer");
  const rail = drawerControl("btb_drawer_rail");
  const height = Number(shade.size![1]);
  expect(rail.size).toEqual([12, height]);
  expect(rail.texture).toBe(btbTexture("drawer_bg"));
  expect(graph.offset).toEqual([Number(rail.offset![0]) + 15, Number(rail.offset![1]) + 3]);
  expect(graph.size).toEqual([Number(shade.size![0]) - 6, height - 6]);
  expect(footer.offset).toEqual([7, Number(shade.offset![1]) + height]);
  expect(footer.size![0]).toBe(Number(shade.size![0]) + 12);
  expect(footer.controls!.map(group => Object.values(group)[0].size![0])).toEqual(Array(4).fill("25%"));
  expect(drawer.offset).toEqual(rail.offset);
  expect(rail.bindings).toContainEqual(expect.objectContaining({
    source_control_name: "btb_drawer_toggle",
    source_property_name: "(not #toggle_state)", target_property_name: "#visible",
  }));
  expect(drawer.size![1]).toBe(height);
  const blocker = drawer.controls!.find(group => group.drawer_input_blocker)!.drawer_input_blocker;
  const drawerBackground = drawer.controls!.find(group => group.drawer_background)!.drawer_background;
  expect(drawer.controls![0].drawer_opaque).toMatchObject({ texture: btbTexture("drawer_opaque"), offset: [0, 0], size: ["100%", "100%"], alpha: 1 });
  expect(blocker).toMatchObject({ type: "button", size: ["100%", "100%"], consume_hover_events: true, focus_enabled: true });
  expect(blocker.collection_index).toBeUndefined();
  expect(blocker.layer).toBeGreaterThan(drawerBackground.layer!);
  expect(blocker.layer).toBeLessThan(Object.values(drawerPages[0])[0].layer!);
  expect(chrome.layer).toBeGreaterThan(Object.values(page)[0].layer!);
  expect(blocker.button_mappings).toEqual([
    expect.objectContaining({ from_button_id: "button.menu_select", consume_event: true }),
    expect.objectContaining({ from_button_id: "button.menu_ok", consume_event: true }),
  ]);
  expect(Number(Object.values(page)[0].size![0]) - Number(graph.offset![0]) - Number(graph.size![0])).toBe(10);
  expect(toggle.size).toEqual([8, 16]);
  const handle = drawerControl("btb_drawer_toggle_close");
  expect(handle).toMatchObject({ toggle_name: toggle.toggle_name, radio_toggle_group: true,
    toggle_group_default_selected: 0, toggle_group_forced_index: 0, size: [8, 16] });
  expect(toggle.toggle_group_forced_index).toBe(1);
  expect(handle.offset).toEqual([Number(drawer.offset![0]) + Number(drawer.size![0]), toggle.offset![1]]);
  expect(toggle.offset).toEqual([Number(rail.offset![0]) + 2, Number(rail.offset![1]) + (Number(rail.size![1]) - 16) / 2]);
  const close = find(`action_${trail.actions.findIndex(action => action.kind === "close")}`);
  expect(close).toMatchObject({ anchor_to: "top_right", anchor_from: "top_right", offset: [-4, 4] });
  expect(close.layer).toBeGreaterThan(toggle.layer!);
  expect(close.controls).toContainEqual({ close_icon: expect.objectContaining({ texture: BTB_CLOSE, size: [15, 15] }) });
  const press = close.controls!.find(group => group.press)!.press;
  expect(press.controls![0].highlight.texture).toBe(btbTexture("btn_hover"));
  expect(press.layer).toBeLessThan(close.controls![0].close_icon.layer!);
  expect(files.has(`Quests_RP/${BTB_CLOSE}.png`)).toBe(false);
  expect(JSON.stringify(packed)).toContain(BTB_CHECK);
  expect(JSON.stringify(packed)).toContain(BTB_ERROR);
  for (const part of BTB_PARTS) {
    const stem = `Quests_RP/${btbTexture(part)}`;
    expect(files.get(`${stem}.png`)).toEqual(await loadPublicFrame(`${btbFile(part)}.png`));
    expect(json(`${stem}.json`)).toEqual(btbMetadata(part));
    expect(JSON.stringify(packed)).toContain(`"${btbTexture(part)}"`);
  }
  expect(json(`Quests_RP/${btbTexture("drawer_bg")}.json`)).toEqual({ base_size: [16, 16], nineslice_size: [0, 2, 2, 2] });
});

it("resolves every sidebar caption in both languages of the Trail backup export", async () => {
  const backup = JSON.parse(readFileSync("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  const { files } = await buildPackFiles({
    config: parseConfig(backup.config), lang: backup.lang, skin: skinView("btb"),
    template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame,
  });
  const decode = (path: string) => new TextDecoder().decode(files.get(path));
  for (const part of BTB_PARTS) {
    const asset = `Quests_RP/${btbTexture(part)}.json`;
    const authored = await loadPublicFrame(`${btbFile(part)}.json`);
    expect(files.get(asset)).toEqual(authored);
    expect(JSON.parse(decode(asset))).toEqual(btbMetadata(part));
  }
  const keys = new Set(decode("Quests_RP/ui/chest_screen.json").match(/tzgq\.campaign\.[\w.]+\.sidebar_(?:chapter|campaign)_[01]/g));
  expect(keys.size).toBeGreaterThan(0);
  const text = (locale: string) => parseLang(decode(`Quests_RP/texts/${locale}.lang`));
  for (const strings of [text("en_US"), text("zh_CN")]) {
    for (const key of keys) {
      expect(strings).toHaveProperty([key]);
      expect(strings[key].length).toBeGreaterThan(0);
    }
  }
  const zh = text("zh_CN");
  const en = text("en_US");
  const chapter = "tzgq.campaign.trail.start";
  const campaign = "tzgq.campaign.trail.title";
  expect(zh[sidebarKey(chapter, "chapter", 0)]).toBe("主世界的准备");
  expect(zh[sidebarKey(chapter, "chapter", 1)]).toBe("\u00a0");
  expect(zh[sidebarKey(campaign, "campaign", 0)]).toBe("远征");
  expect(en[sidebarKey(campaign, "campaign", 0)]).toBe("The Expedition");
  expect(zh[sidebarKey(campaign, "campaign", 1)]).toBe("\u00a0");
  expect(en[sidebarKey(campaign, "campaign", 1)]).toBe("\u00a0");
});
