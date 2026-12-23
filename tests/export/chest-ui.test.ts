import { skinView } from "../../src/skin/vanilla-icons";
import { contrastRatio } from "../../src/ui/contrast";
import type { UiControl } from "../../src/export/jsonUi";
import { factorChestDetails } from "../../src/export/chestTemplates";
import { DETAIL_SHARED_OVERLAY, DETAIL_SHARED_UNDERLAY, questDetailUi, tooltipBounds } from "../../src/export/detailUi";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { parseLang } from "../../src/schema/lang";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { selfCheck } from "../../src/export/selfCheck";
import { NODE_FRAME_TEXTURE, STATUS_BADGE_TEXTURE } from "../../src/export/statusBadge";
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
  const rawUi = JSON.parse(new TextDecoder().decode(files.get(path)));
  expect(Object.keys(rawUi).some(key => key.startsWith("tzgq_tpl_tooltip_"))).toBe(true);
  const ui = expandChestTemplates(rawUi);
  const route = built.pages.find(page => page.pageId === "route")!;
  const pageKey = `tzgq_page_${route.layoutId}`;
  const container = ui.tzgq_quest_book.controls[0].tzgq_data;
  expect(container.size).toEqual(["100% - 16px", "100% - 16px"]);
  const controls = Object.assign({}, ...container.controls);
  const page = controls[pageKey];
  const routes = ui.small_chest_screen.modifications[0].value;
  expect(routes).toHaveLength(1);
  expect(routes[0].requires).toMatch(/^\(\$new_container_title = '(?:§[0-9a-fr])+'\)$/);
  const surfaces = Object.assign({}, ...page.controls);
  expect(page).toMatchObject({ size: [623, 332], anchor_from: "center", anchor_to: "center" });
  expect(surfaces.shell.size).toEqual(["100% - 96px", 332]);
  expect(surfaces.sidebar.size).toEqual([104, "100%"]);
  expect(surfaces.sidebar_shade.alpha).toBe(0.8);
  const backIndex = route.actions.findIndex(({ kind }) => kind === "back");
  expect(backIndex).toBeGreaterThanOrEqual(0);
  const footerActions = Object.assign({}, ...surfaces.footer.controls);
  const back = Object.assign({}, ...footerActions[`action_${backIndex}`].controls);
  expect(back.caption).toMatchObject({ text: "tzgq.ui.switch_campaign", localize: true });
  expect(back.press.collection_index).toBe(backIndex + 1);
  for (const [locale, campaigns, cancel] of [["en_US", "Campaigns", "Back"], ["zh_CN", "切换系列", "返回"]]) {
    const strings = parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${locale}.lang`)));
    expect(strings["tzgq.ui.switch_campaign"]).toBe(campaigns);
    expect(strings["tzgq.ui.back"]).toBe(cancel);
  }
  const graph = page.controls.find((control: { graph?: unknown }) => control.graph).graph;
  const layer = Object.assign({}, ...graph.controls).page_layer;
  const shade = surfaces.canvas_shade;
  expect(layer.size).toEqual([route.width, route.height]);
  const collectionBindings = [...JSON.stringify(page).matchAll(/"binding_name":"([^"]+)"/g)].map(match => match[1]);
  expect(new Set(collectionBindings)).toEqual(new Set(["#hover_text"]));
  expect(shade).toMatchObject({
    alpha: 0.8, size: [512, 280], texture: "textures/tzgq/chest_panel_shade",
  });
  expect(files.has("Quests_RP/textures/tzgq/chest_panel_shade.json")).toBe(true);
  expect(page.collection_index).toBe(0);
  expect(page.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#enabled",
    source_property_name: "(not (not ((#hover_text - '|overlay|') = #hover_text)))",
  }));
  expect(page.bindings.find((binding: { target_property_name: string }) => binding.target_property_name === "#visible").source_property_name).toContain(`page:${route.layoutId}`);
  expect(JSON.stringify(page)).not.toContain('"factory"');
  expect(uiStats.total).toBe(files.get(path)!.length);
  expect(uiStats.graph + uiStats.shared + uiStats.detail).toBe(uiStats.total);
  expect(uiStats.detail).toBeGreaterThan(0);
  expect(Object.values(uiStats.components).reduce((sum, value) => sum + value, 0)).toBe(uiStats.total);
  const definitions = built.pages.flatMap(page => (page.details ?? []).map(({ id, quest }) => ({
    [`tzgq_detail_${id}`]: questDetailUi(quest, id, page.detailStart!),
  })));
  const instances = structuredClone(definitions);
  const templates = factorChestDetails(instances);
  const document = { ...templates, instances };
  expect(expandChestTemplates(document).instances).toEqual(definitions);
  expect(JSON.stringify(document).length).toBeLessThan(JSON.stringify(definitions).length);
  expect(() => expandChestTemplates({ root: { "x@chest.tzgq_tpl_missing": {} } })).toThrow(/缺少模板/);
  const detailKey = `tzgq_detail_${route.details![0].id}`;
  expect(controls[detailKey].collection_index).toBe(0);
  const body = controls[detailKey].controls.find((group: Record<string, unknown>) => group.body).body;
  const childMap = (control: UiControl) => Object.assign({}, ...(control.controls ?? [])) as Record<string, UiControl>;
  const controlCount = (control: UiControl): number => 1 + (control.controls ?? [])
    .flatMap(group => Object.values(group)).reduce((sum, child) => sum + controlCount(child), 0);
  const underlay = controls[DETAIL_SHARED_UNDERLAY];
  const overlay = controls[DETAIL_SHARED_OVERLAY];
  const detailInstances = Object.entries(controls).filter(([key]) => key.startsWith("tzgq_detail_"));
  expect(detailInstances.length).toBeGreaterThan(1);
  const backBody = childMap(childMap(underlay).body);
  const frontBody = childMap(childMap(overlay).body);
  for (const layer of [underlay, overlay]) {
    expect(container.controls.filter((group: Record<string, unknown>) => Object.values(group).includes(layer))).toHaveLength(1);
    expect(layer).toMatchObject({ type: "collection_panel", collection_name: "container_items", collection_index: 0 });
    expect(layer.bindings.filter(({ target_property_name }: { target_property_name: string }) => target_property_name === "#visible"))
      .toEqual([expect.objectContaining({ source_property_name: "(not ((#hover_text - '|panel:01|') = #hover_text))" })]);
  }
  for (const [, instance] of detailInstances) {
    const detail = childMap(instance as UiControl);
    const questBody = childMap(detail.body);
    expect(detail.shield).toBeUndefined();
    expect(questBody.heading).toBeDefined();
    for (const name of [...Object.keys(backBody), ...Object.keys(frontBody)]) {
      expect(questBody[name]).toBeUndefined();
    }
  }
  const uniqueCount = detailInstances.reduce((sum, [, instance]) => sum + controlCount(instance as UiControl), 0);
  const sharedCount = controlCount(underlay) + controlCount(overlay);
  // Each shared layer adds its own root and body around the controls formerly in each quest.
  const replicatedCount = uniqueCount + detailInstances.length * (sharedCount - 4);
  expect(replicatedCount - (uniqueCount + sharedCount)).toBeGreaterThan(70);
  const detailPress = childMap(frontBody.inspect).press;
  expect(childMap(frontBody.claim_all_quest).press.collection_index).toBe(route.detailStart! + 1);
  expect(JSON.stringify(frontBody.claim_all_quest.bindings)).toContain("|claim_all_quest|");
  expect(JSON.stringify(frontBody.inspect.bindings)).toContain("|inspect|");
  expect(JSON.stringify(frontBody.confirmation)).toContain("tzgq.ui.claim_all_quest_prompt");
  detailPress.collection_index = 500;
  files.set(path, new TextEncoder().encode(JSON.stringify(ui)));
  expect(selfCheck(files, []).join("\n")).toMatch(/详情槽 500 无效/);
  detailPress.collection_index = route.detailStart! + 1;
  expect(childMap(frontBody.close).close_icon.texture).toBe("textures/tzgq/start_close");
  expect(Number(childMap(body).description_scroll.offset![1]))
    .toBeGreaterThan(Number(backBody.goals.offset![1]));
  // One sidebar per campaign, not one per page.
  const sidebars = ui.tzgq_quest_book.controls[0].tzgq_data.controls.flatMap((group: Record<string, UiControl>) =>
    Object.entries(group).filter(([name]) => name.startsWith("sidebar_campaign_")).map(([, control]) => control));
  expect(sidebars).toHaveLength(new Set(built.pages.map(entry => entry.campaignId)).size);
  const list = Object.assign({}, ...sidebars[0].controls).sidebar_content.controls.find((group: Record<string, unknown>) => group.chapter_list).chapter_list;
  const first = list.controls.find((group: Record<string, unknown>) => group.entry_0_0).entry_0_0.controls[0].chapter_row;
  expect(first.controls.find((group: Record<string, unknown>) => group.claim_badge).claim_badge.texture)
    .toBe("textures/tzgq/start_badge_claimable");
  expect(files.has("Quests_RP/textures/tzgq/start_badge_alert.png")).toBe(false);
  expect(first.controls.find((group: Record<string, unknown>) => group.claim_badge).claim_badge
    .bindings.map((binding: { source_property_name?: string }) => binding.source_property_name).join(" ")).toContain("|chapter_claimable|");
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

it("omits both shared detail layers when the book has no quests", async () => {
  const config = loadSampleConfig();
  config.campaigns.forEach(campaign => { campaign.quests = []; });
  const { lang, skin } = context();
  const { chestUi } = await buildPackFiles({
    config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const entries = chestUi.tzgq_quest_book.controls[0].tzgq_data.controls;
  expect(entries.some(group => DETAIL_SHARED_UNDERLAY in group || DETAIL_SHARED_OVERLAY in group)).toBe(false);
});

it("sizes bilingual tooltips and flips them inside the outer viewport", () => {
  const short = tooltipBounds(85, 65, ["Reward", "奖励"]);
  const rightReward = tooltipBounds(285, 65, ["自选奖励（2 选 1）", "Choice Reward (2 choose 1)"]);
  const nearRightEdge = tooltipBounds(390, 65, ["一段更长的奖励说明。".repeat(4), "A long reward"]);
  const nearTopEdge = tooltipBounds(16, -46, ["可重复 · 冷却 5m", "Repeatable"]);
  expect(short.flipLeft).toBe(false);
  expect(short.anchor).toBe("top_left");
  expect(short.offsetX).toBe(22);
  expect(short.offsetY).toBe(-8);
  expect(rightReward.flipLeft).toBe(false);
  expect(rightReward.anchor).toBe("top_left");
  expect(rightReward.offsetX).toBe(22);
  expect(nearRightEdge.width).toBeGreaterThan(short.width);
  expect(nearRightEdge.height).toBeGreaterThan(short.height);
  expect(nearRightEdge.flipLeft).toBe(true);
  expect(nearRightEdge.anchor).toBe("top_right");
  expect(nearRightEdge.offsetX).toBe(-2);
  expect(-46 + nearTopEdge.offsetY).toBeGreaterThanOrEqual(-50);
});


it("keeps default-skin footer captions readable over bright and dark backgrounds", async () => {
  const { files, built } = await buildPackFiles({
    config: loadSampleConfig(), lang: context().lang, skin: skinView("adrift"), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const rawUi = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const ui = expandChestTemplates(rawUi);
  const page = ui.tzgq_quest_book.controls[0].tzgq_data.controls
    .find((group: Record<string, unknown>) => group[`tzgq_page_${built.pages[0].layoutId}`])[`tzgq_page_${built.pages[0].layoutId}`];
  const footer = Object.assign({}, ...page.controls).footer;
  const { footer_contrast: backing, ...actions } = Object.assign({}, ...footer.controls);
  expect(backing.texture).toBe("textures/tzgq/chest_panel_shade");
  for (const action of Object.values(actions) as UiControl[]) {
    const { background, press } = Object.assign({}, ...action.controls!);
    const hover = press.controls[0].highlight.alpha;
    for (const world of [0, 255]) {
      // White is the brightest possible button/hover texture.
      const shade = Math.ceil(((world * (1 - backing.alpha) * (1 - background.alpha) + 255 * background.alpha) *
        (1 - hover) + 255 * hover)).toString(16).padStart(2, "0");
      expect(contrastRatio("#ffffff", "#" + shade.repeat(3))).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it("exports a locked node shade and one shared badge above the node art", async () => {
  const config = loadSampleConfig();
  const { files, built } = await buildPackFiles({
    config, lang: context().lang, skin: skinView("btb"), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  expect(files.has("Quests_RP/textures/tzgq/icon_lock.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/chapter_lock.png")).toBe(false);
  const raw = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(raw).not.toContain(" or ");
  const ui = expandChestTemplates(JSON.parse(raw));
  const root = ui.tzgq_quest_book.controls[0].tzgq_data;
  const route = built.pages.find(page => page.pageId === "route")!;
  const page = Object.assign({}, ...root.controls)[`tzgq_page_${route.layoutId}`];
  const graph = Object.assign({}, ...page.controls).graph;
  const pageLayer = Object.assign({}, ...graph.controls).page_layer;
  const layerControls = Object.assign({}, ...pageLayer.controls);
  const expectedExpr = "(not ((#hover_text - '_locked') = #hover_text))";
  for (const action of route.placed.filter(entry => entry.kind === "quest")) {
    const node = layerControls[`action_${action.index}`];
    expect(node.type).toBe("collection_panel");
    expect(node.collection_index).toBeUndefined();
    const children = Object.assign({}, ...node.controls);
    const ratio = action.size[0] / 34;
    expect(children.locked_shade).toMatchObject({
      type: "image", texture: `textures/tzgq/start_hover_${action.shape}`,
      color: [0, 0, 0], alpha: 0.4,
      offset: [0, 0], size: action.size,
      collection_index: action.index + 1,
    });
    expect(children.node_status).toMatchObject({
      type: "image", texture: "textures/tzgq/status_badge_n",
      offset: [21 * ratio, 3 * ratio], size: [10 * ratio, 10 * ratio],
      collection_index: action.index + 1,
    });
    expect(children.node_status.bindings).toContainEqual(expect.objectContaining({
      target_property_name: "#texture", source_property_name: STATUS_BADGE_TEXTURE,
    }));
    expect(children.node_status.bindings).toContainEqual(expect.objectContaining({
      target_property_name: "#visible", source_property_name: "(not ((#hover_text - '|') = #hover_text))",
    }));
    expect(children.frame.bindings).toContainEqual(expect.objectContaining({
      target_property_name: "#texture", source_property_name: NODE_FRAME_TEXTURE,
    }));
    expect(children.frame.bindings.some((binding: { target_property_name?: string }) => binding.target_property_name === "#visible")).toBe(false);
    expect(children.frame.layer).toBe(3);
    const press = children.press;
    expect(press).toMatchObject({ hover_control: "highlight", pressed_control: "highlight" });
    expect(press.default_control).toBeUndefined();
    expect(press.controls.map((group: Record<string, unknown>) => Object.keys(group)[0])).toEqual(["highlight"]);
    const grown = press.controls[0].highlight.controls[0].grown_frame.controls[0].frame;
    for (const frame of [children.frame, grown]) {
      expect(frame.collection_index).toBe(action.index + 1);
      expect(frame.bindings).toContainEqual(expect.objectContaining({
        target_property_name: "#texture", source_property_name: NODE_FRAME_TEXTURE,
      }));
    }
    expect(Object.keys(children).filter(name => /^(locked_icon|cooldown_icon|ready_badge|claimable|complete)$/.test(name))).toEqual([]);
    expect(children.press.layer).toBeLessThan(children.frame.layer);
    for (const part of [children.locked_shade, children.node_status]) {
      expect(part.layer).toBeGreaterThan(children.icon.layer);
      expect(part.layer).toBeGreaterThan(children.press.layer);
    }
    const visible = children.locked_shade.bindings.find((binding: { target_property_name?: string }) => binding.target_property_name === "#visible");
    expect(visible.source_property_name).toBe(expectedExpr);
    expect(children.press.collection_index).toBe(action.index + 1);
  }
  const drawer = Object.assign({}, ...root.controls).btb_drawer_chrome;
  const drawerText = JSON.stringify(drawer);
  expect(drawerText).toContain("textures/tzgq/icon_lock");
  expect(drawerText).not.toContain("textures/tzgq/chapter_lock");
});

it("exports blue incoming and yellow outgoing hover edge copies on quest buttons without changing input bindings", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const chapter = campaign.chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  campaign.quests = campaign.quests.filter(quest => quest.pageId === page.id);
  const [first, second, third] = campaign.quests;
  first.deps = [];
  second.deps = [first.id];
  third.deps = [second.id];
  const fourth = structuredClone(third);
  fourth.id = "fourth_branch";
  fourth.x = third.x;
  fourth.y = third.y + 44;
  fourth.deps = [second.id];
  campaign.quests.push(fourth);
  page.height = Math.max(page.height, fourth.y + 30);
  page.edges = undefined;
  const { files, built } = await buildPackFiles({
    config, lang: context().lang, skin: skinView("btb"), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const builtPage = built.pages[0];
  expect(files.has("Quests_RP/textures/tzgq/start_concealed_hidden.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/edge_hidden.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/start_concealed_secret_circle.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/secret_mark.png")).toBe(true);
  for (const edge of builtPage.edges) {
    expect(files.has(`Quests_RP/textures/tzgq/${edge.texture}_hover.png`)).toBe(true);
  }
  const rawJson = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(rawJson).not.toContain(" or ");
  const ui = expandChestTemplates(JSON.parse(rawJson));
  const root = ui.tzgq_quest_book.controls[0].tzgq_data;
  const pageControl = Object.assign({}, ...root.controls)[`tzgq_page_${builtPage.layoutId}`];
  const graph = Object.assign({}, ...pageControl.controls).graph;
  const pageLayer = Object.assign({}, ...graph.controls).page_layer;
  const layerControls = Object.assign({}, ...pageLayer.controls);
  const targetAction = builtPage.placed.find(entry => entry.kind === "quest" && entry.id === second.id)!;
  const node = layerControls[`action_${targetAction.index}`];
  expect(node.collection_index).toBeUndefined();
  const nodeChildren = Object.assign({}, ...node.controls);
  expect(nodeChildren.secret_mark).toMatchObject({
    type: "image",
    texture: "textures/tzgq/secret_mark",
    anchor_from: "center",
    anchor_to: "center",
    offset: [0, 0],
    collection_index: targetAction.index + 1,
  });
  expect(nodeChildren.secret_mark.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not ((#hover_text - '_concealed_secret') = #hover_text))",
  }));
  const press = nodeChildren.press;
  expect(press.collection_index).toBe(targetAction.index + 1);
  expect(press.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not (not ((#hover_text - '_concealed') = #hover_text)))",
  }));
  expect(press.button_mappings).toEqual([
    { from_button_id: "button.menu_select", to_button_id: "button.container_auto_place", mapping_type: "pressed" },
    { from_button_id: "button.menu_ok", to_button_id: "button.container_auto_place", mapping_type: "pressed" },
  ]);
  const highlight = press.controls[0].highlight;
  expect(highlight.type).toBe("panel");
  const hoverCopies = highlight.controls
    .flatMap((group: Record<string, UiControl>) => Object.entries(group))
    .filter(([name]: [string, UiControl]) => name.startsWith("hover_edge_"));
  expect(hoverCopies).toHaveLength(3);
  const nodeX = Number(node.offset[0]);
  const nodeY = Number(node.offset[1]);
  const incoming = builtPage.edges.findIndex(edge => edge.to === second.id);
  const outgoing = builtPage.edges.map((edge, idx) => edge.from === second.id ? idx : -1).filter(idx => idx >= 0);
  expect(incoming).toBeGreaterThanOrEqual(0);
  expect(outgoing).toHaveLength(2);
  const normalEdge = Object.assign({}, ...pageLayer.controls)[`edge_${incoming}`] as UiControl;
  const pageBaseLayer = (pageControl.layer ?? 0) + (graph.layer ?? 0) + (pageLayer.layer ?? 0);
  const normalEdgeLayer = pageBaseLayer + (normalEdge.layer ?? 0);
  const nodeBaseLayer = pageBaseLayer + (node.layer ?? 0);
  const pressLayer = nodeBaseLayer + (press.layer ?? 0);
  expect(press.default_control).toBeUndefined();
  expect(JSON.stringify(press)).not.toContain("normal_frame");
  const grownFrame = Object.assign({}, ...highlight.controls).grown_frame as UiControl;
  const frameLayer = nodeBaseLayer + (nodeChildren.frame.layer ?? 0);
  const iconLayer = nodeBaseLayer + (nodeChildren.icon.layer ?? 0);
  const glow = Object.assign({}, ...highlight.controls).glow as UiControl;
  const glowLayer = pressLayer + (highlight.layer ?? 0) + (glow.layer ?? 0);
  const grownLayer = pressLayer + (highlight.layer ?? 0) + (grownFrame.layer ?? 0);
  expect(grownLayer).toBeGreaterThan(frameLayer);
  expect(grownLayer).toBeLessThan(iconLayer);

  expect(press.collection_index).toBe(targetAction.index + 1);
  expect(press.button_mappings).toHaveLength(2);
  let maxNodeArtLayer = -Infinity;
  for (const imageKey of ["frame", "icon", "secret_mark", "locked_shade", "node_status"]) {
    const ctrl = nodeChildren[imageKey] as UiControl;
    const artLayer = nodeBaseLayer + (ctrl.layer ?? 0);
    maxNodeArtLayer = Math.max(maxNodeArtLayer, artLayer);
    expect(ctrl.type).toBe("image");
    expect(ctrl.consume_hover_events).toBeUndefined();
    expect(ctrl.button_mappings).toBeUndefined();
    expect(artLayer).toBeGreaterThan(pressLayer);
    expect(artLayer).toBeLessThan(300);
  }
  const shadeLayer = nodeBaseLayer + (nodeChildren.locked_shade.layer ?? 0);
  const statusLayer = nodeBaseLayer + (nodeChildren.node_status.layer ?? 0);
  expect(shadeLayer).toBeLessThan(statusLayer);
  expect(statusLayer).toBeLessThan(glowLayer);
  expect(glowLayer).toBeGreaterThan(maxNodeArtLayer);
  expect(glowLayer).toBeLessThan(300);

  for (const [name, copy] of hoverCopies as [string, UiControl][]) {
    const edgeIndex = Number(name.replace("hover_edge_", ""));
    const edge = builtPage.edges[edgeIndex];
    const hoverEdgeLayer = pressLayer + (highlight.layer ?? 0) + (copy.layer ?? 0);
    expect(hoverEdgeLayer).toBeGreaterThan(normalEdgeLayer);
    expect(hoverEdgeLayer).toBeLessThan(frameLayer);
    expect(hoverEdgeLayer).toBeLessThan(iconLayer);
    expect(glowLayer).toBeGreaterThan(maxNodeArtLayer);
    expect(maxNodeArtLayer).toBeGreaterThan(hoverEdgeLayer);
    expect(copy.texture).toBe(`textures/tzgq/${edge.texture}_hover`);
    expect(copy.offset).toEqual([edge.rect!.x - nodeX, edge.rect!.y - nodeY]);
    expect(copy.size).toEqual([edge.rect!.width, edge.rect!.height]);
    expect(copy.color).toEqual(edgeIndex === incoming ? [0.35, 0.65, 1.0] : [1.0, 0.85, 0.25]);
    expect(copy.collection_index).toBeUndefined();
    expect(copy.bindings).toBeUndefined();
  }
});

it("statically excludes hover edge copies for hidden endpoints and lookahead pages, while keeping secret endpoints", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const chapter = campaign.chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  campaign.quests = campaign.quests.filter(quest => quest.pageId === page.id);
  const [first, second, third] = campaign.quests;
  first.deps = [];
  second.deps = [first.id];
  third.deps = [second.id];
  third.visibility = "secret";
  const hiddenQuest = structuredClone(third);
  hiddenQuest.id = "hidden_branch";
  hiddenQuest.x = third.x;
  hiddenQuest.y = third.y + 44;
  hiddenQuest.deps = [second.id];
  hiddenQuest.visibility = "hidden";
  campaign.quests.push(hiddenQuest);
  page.height = Math.max(page.height, hiddenQuest.y + 30);
  page.edges = undefined;

  const hoverEdgesFor = (uiJson: string, layoutId: string, actionIndex: number) => {
    const ui = expandChestTemplates(JSON.parse(uiJson));
    const root = ui.tzgq_quest_book.controls[0].tzgq_data;
    const pageControl = Object.assign({}, ...root.controls)[`tzgq_page_${layoutId}`];
    const pageLayer = Object.assign({}, ...Object.assign({}, ...pageControl.controls).graph.controls).page_layer;
    const node = Object.assign({}, ...pageLayer.controls)[`action_${actionIndex}`];
    const press = Object.assign({}, ...node.controls).press;
    const highlight = press.controls[0].highlight;
    return (highlight.controls ?? [])
      .flatMap((group: Record<string, UiControl>) => Object.entries(group))
      .filter(([name]: [string, UiControl]) => name.startsWith("hover_edge_"));
  };

  // Visibility mode "all": second has incoming from first (visible), outgoing to third (secret),
  // and outgoing to hidden_branch (hidden — must be skipped).
  const allResult = await buildPackFiles({
    config, lang: context().lang, skin: skinView("btb"), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const allPage = allResult.built.pages[0];
  const allUi = new TextDecoder().decode(allResult.files.get("Quests_RP/ui/chest_screen.json"));
  const secondAction = allPage.placed.find(entry => entry.kind === "quest" && entry.id === second.id)!;
  const hiddenAction = allPage.placed.find(entry => entry.kind === "quest" && entry.id === hiddenQuest.id)!;
  const secondHover = hoverEdgesFor(allUi, allPage.layoutId, secondAction.index);
  expect(secondHover).toHaveLength(2);
  const hiddenEdgeIndex = allPage.edges.findIndex(edge => edge.to === hiddenQuest.id);
  const secretEdgeIndex = allPage.edges.findIndex(edge => edge.to === third.id);
  expect(secondHover.map(([name]: [string, UiControl]) => name)).not.toContain(`hover_edge_${hiddenEdgeIndex}`);
  expect(secondHover.map(([name]: [string, UiControl]) => name)).toContain(`hover_edge_${secretEdgeIndex}`);
  for (const [, copy] of secondHover as [string, UiControl][]) {
    expect(copy.collection_index).toBeUndefined();
    expect(copy.bindings).toBeUndefined();
  }
  expect(hoverEdgesFor(allUi, allPage.layoutId, hiddenAction.index)).toHaveLength(0);

  // Visibility mode "lookahead": all edges on the page skip hover copies.
  const lookaheadConfig = structuredClone(config);
  lookaheadConfig.campaigns[0].chapters[0].pages[0].visibilityMode = "lookahead";
  const lookaheadResult = await buildPackFiles({
    config: lookaheadConfig, lang: context().lang, skin: skinView("btb"), identity: newIdentity(),
    loadFrame: loadPublicFrame, template: loadTemplate(),
  });
  const lookaheadPage = lookaheadResult.built.pages[0];
  const lookaheadUi = new TextDecoder().decode(lookaheadResult.files.get("Quests_RP/ui/chest_screen.json"));
  for (const action of lookaheadPage.placed.filter(entry => entry.kind === "quest")) {
    expect(hoverEdgesFor(lookaheadUi, lookaheadPage.layoutId, action.index)).toHaveLength(0);
  }
});

