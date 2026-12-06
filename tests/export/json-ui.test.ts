import { describe, expect, it } from "vitest";
import { CLAIMABLE, FRAME_PREFIX } from "../../src/export/contract";
import { buildJsonUi, slotVisibility, type UiControl } from "../../src/export/jsonUi";
import { buildLayouts } from "../../src/export/layout";
import { newIdentity } from "../../src/store/progressMode";
import { buildPackFiles } from "../../src/export/mcaddon";
import { checkJsonUi, type LayoutIndex } from "../../src/export/checkJsonUi";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, minimal } from "../helpers";

describe("json ui", () => {
  it("binds each factory instance to one slot and keeps edges under frames", async () => {
    const built = await buildLayouts(loadSampleConfig());
    const ui = buildJsonUi(built.pages);
    const route = built.pages.find((page) => page.pageId === "route")!;
    const panel = ui.layouts[`tzgq_layout_${route.layoutId}`] as UiControl;
    const factory = panel.controls!.find((group) => group.tzgq_slots)!.tzgq_slots;
    expect(factory.type).toBe("collection_panel");
    expect(factory.collection_name).toBe("form_buttons");
    const items = ui.layouts[factory.factory!.control_ids.button.split(".").at(-1)!] as UiControl;
    const rows = items.controls!.flatMap((group) => Object.values(group));
    const count = route.actions.length + route.edges.length;
    expect(rows).toHaveLength(count);
    for (let index = 0; index < count; index++) {
      expect(rows.filter((row) => row.bindings?.some((binding) => binding.source_property_name === slotVisibility(index)))).toHaveLength(1);
    }
    expect(JSON.stringify(ui)).not.toContain('"collection_index"');
    const edge = items.controls!.find((group) => group.tzgq_edge_0)!.tzgq_edge_0;
    const ready = items.controls!.find((group) => group.tzgq_action_2)!.tzgq_action_2;
    expect(ready.clips_children).toBe(true);
    const node = ready.controls![0].tzgq_node_content;
    const frame = node.controls!.find((group) => group.tzgq_frame)!.tzgq_frame;
    expect(panel.controls!.find((group) => group.tzgq_canvas)!.tzgq_canvas.texture).toBeUndefined();
    expect(JSON.stringify(panel)).not.toContain("quests_background");
    expect(edge.layer!).toBeLessThan(ready.layer! + frame.layer!);
    expect(JSON.stringify(ready.controls)).toContain(`${FRAME_PREFIX}circle_${CLAIMABLE}`);
  });

  it("clips overflow in the preview artifact but rejects exporting the unsafe page", async () => {
    const config = minimal();
    config.campaigns[0].quests[0].x = 10;
    const settings = context();
    const input = { config, lang: settings.lang, skin: settings.skin, identity: newIdentity(),
      template: loadTemplate(), loadFrame: loadPublicFrame };
    await expect(buildPackFiles(input)).rejects.toThrow(/ready.*页面.*边界/);
    const { built, files } = await buildPackFiles(input, true);
    const layouts = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
    const key = `tzgq_page_${built.pages[0].layoutId}`;
    const page = layouts.tzgq_quest_book.controls[0].tzgq_data.controls.find((group: Record<string, UiControl>) => group[key])[key];
    const layer = page.controls.find((group: Record<string, UiControl>) => group.graph).graph.controls.find((group: Record<string, UiControl>) => group.graph_gate).graph_gate.controls.find((group: Record<string, UiControl>) => group.page_layer).page_layer;
    expect(layer).toMatchObject({ clips_children: true, size: [220, 220] });
    expect(layer.controls.find((group: Record<string, UiControl>) => group.action_1).action_1.offset[0]).toBe(-7);
  });

  it("blocks an undefined control, a circular control, legacy slots and invalid nine-slice metadata", async () => {
    const settings = context();
    const { files, built } = await buildPackFiles({
      config: loadSampleConfig(), lang: settings.lang, skin: settings.skin, identity: newIdentity(),
      template: loadTemplate(), loadFrame: loadPublicFrame,
    }, true);
    const root = `tzgq_layout_${built.pages[0].layoutId}`;
    const path = "Quests_RP/ui/tzgq/layouts.json";
    const legacy = buildJsonUi(built.pages);
    const ui = legacy.layouts as Record<string, UiControl>;
    files.set("Quests_RP/ui/_ui_defs.json", new TextEncoder().encode(JSON.stringify(legacy.uiDefs)));
    files.set("Quests_RP/ui/server_form.json", new TextEncoder().encode(JSON.stringify(legacy.serverForm)));
    ui[root].controls!.push({ "broken@tzgq_ui.missing_control": { collection_index: 2 } });
    ui[root].controls!.push({ [`recursive@tzgq_ui.${root}`]: {} });
    files.set(path, new TextEncoder().encode(JSON.stringify(ui)));
    const hover = "Quests_RP/textures/tzgq/start_hover.json";
    files.set(hover, new TextEncoder().encode(JSON.stringify({ nineslice_size: 9, base_size: [16, 16] })));
    const errors = checkJsonUi(files, built.tree as LayoutIndex).join("\n");
    expect(errors).toContain(`${path} / tzgq_ui.${root}/broken@tzgq_ui.missing_control：未定义的控件引用`);
    expect(errors).toContain("不支持控件属性 collection_index");
    expect(errors).toContain("循环引用");
    expect(errors).toContain(`${hover}：九宫格边缘超出 base_size`);
  });
});
