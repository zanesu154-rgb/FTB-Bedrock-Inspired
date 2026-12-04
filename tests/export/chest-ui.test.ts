import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { selfCheck } from "../../src/export/selfCheck";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("exports the native chest route and rejects a swapped fixed container slot", async () => {
  const { lang, skin } = context();
  const { files, built, uiStats } = await buildPackFiles({
    config: loadSampleConfig(), lang, skin, identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  expect(files.has("Quests_RP/ui/server_form.json")).toBe(false);
  expect(files.has("Quests_RP/ui/tzgq/layouts.json")).toBe(false);
  const rp = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/manifest.json")));
  expect(rp.capabilities).toEqual(["pbr"]);
  const entityPath = "Quests_BP/entities/quest_book_view.json";
  const entity = JSON.parse(new TextDecoder().decode(files.get(entityPath)));
  expect(entity["minecraft:entity"].description).toMatchObject({ is_summonable: true, is_spawnable: false });
  const clientEntity = "Quests_RP/entity/quest_book_view.entity.json";
  const definition = JSON.parse(new TextDecoder().decode(files.get(clientEntity)));
  expect(definition["minecraft:client_entity"].description).toMatchObject({
    identifier: "tzgq:quest_book_view", render_controllers: ["controller.render.default"], enable_attachables: false,
  });
  expect(entity["minecraft:entity"].components["minecraft:collision_box"]).toEqual({ width: 0.01, height: 0.01 });
  expect(entity["minecraft:entity"].components["minecraft:custom_hit_test"].hitboxes[0]).toMatchObject({ width: 1, height: 1 });
  expect(files.has("Quests_RP/models/entity/quest_book_view.geo.json")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq_entity/quest_book_view.png")).toBe(true);
  const path = "Quests_RP/ui/chest_screen.json";
  const ui = JSON.parse(new TextDecoder().decode(files.get(path)));
  const route = built.pages.find(page => page.pageId === "route")!;
  const pageKey = `tzgq_page_${route.layoutId}`;
  const container = ui.tzgq_quest_book.controls[0].tzgq_data;
  expect(container.size).toEqual(["100% - 16px", "100% - 16px"]);
  const controls = Object.assign({}, ...container.controls);
  const page = controls[pageKey];
  const routes = ui.small_chest_screen.modifications[0].value;
  expect(routes).toHaveLength(1);
  expect(routes[0].requires).toMatch(/^\(\$new_container_title = '(?:§[0-9a-fr])+'\)$/);
  expect(controls.shell.size).toEqual(["75%", "100%"]);
  expect(controls.sidebar.size).toEqual(["25% + 8px", "100%"]);
  expect(controls.canvas_shade).toMatchObject({ alpha: 0.8, texture: "textures/tzgq/chest_panel_shade" });
  expect(controls.sidebar_shade.alpha).toBe(controls.canvas_shade.alpha);
  expect(files.has("Quests_RP/textures/tzgq/chest_panel_shade.json")).toBe(true);
  expect(page.collection_index).toBe(0);
  expect(page.bindings.find((binding: { target_property_name: string }) => binding.target_property_name === "#visible").source_property_name).toContain(`page:${route.layoutId}`);
  expect(JSON.stringify(page)).not.toContain('"factory"');
  expect(uiStats.total).toBe(files.get(path)!.length);
  expect(uiStats.graph + uiStats.shared + uiStats.detail).toBe(uiStats.total);
  expect(uiStats.detail).toBeGreaterThan(0);
  const detailKey = `tzgq_detail_${route.details![0].id}`;
  expect(controls[detailKey].collection_index).toBe(0);
  const body = controls[detailKey].controls.find((group: Record<string, unknown>) => group.body).body;
  const inspect = body.controls.find((group: Record<string, unknown>) => group.inspect).inspect;
  const detailPress = inspect.controls.find((group: Record<string, unknown>) => group.press).press;
  detailPress.collection_index = 500;
  files.set(path, new TextEncoder().encode(JSON.stringify(ui)));
  expect(selfCheck(files, []).join("\n")).toMatch(/详情槽 500 无效/);
  detailPress.collection_index = route.detailStart! + 1;
  const first = page.controls.find((group: Record<string, unknown>) => group.sidebar_content)
    .sidebar_content.controls.find((group: Record<string, unknown>) => group.action_0).action_0;
  first.controls.find((group: Record<string, unknown>) => group.press).press.collection_index = 2;
  files.set(path, new TextEncoder().encode(JSON.stringify(ui)));
  const required = [...files.keys()].filter(name => name.startsWith("Quests_RP/textures/tzgq/") && name.endsWith(".png"))
    .map(name => name.slice("Quests_RP/".length));
  expect(selfCheck(files, required).join("\n")).toMatch(/chest_screen.json.*按钮槽 2 无效/);
  container.controls.push({ test_a: { collection_index: 0, bindings: [{
    target_property_name: "#visible", source_property_name: "(not ((#hover_text - '|detail:fixture|') = #hover_text))",
  }] } });
  container.controls.push({ test_b: { collection_index: 0, bindings: [{
    target_property_name: "#visible", source_property_name: "(not ((#hover_text - '|detail:fixture|panel:01|') = #hover_text))",
  }] } });
  files.set(path, new TextEncoder().encode(JSON.stringify(ui)));
  expect(selfCheck(files, required).join("\n")).toMatch(/页签标记存在子串冲突.*test_a.*test_b/);
  entity["minecraft:entity"].description.is_summonable = false;
  files.set(entityPath, new TextEncoder().encode(JSON.stringify(entity)));
  expect(selfCheck(files, required).join("\n")).toMatch(/quest_book_view.json.*必须允许脚本召唤/);
});
