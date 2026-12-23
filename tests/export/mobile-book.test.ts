import { cumulativeUiLayer } from "../../src/export/uiLayers";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { controlRect } from "../../src/editor/uiLayout";
import { expect, it } from "vitest";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { PHONE_GUI, projectBook } from "../../src/editor/canvasFit";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("fits the BTB phone book in 427×240 and exposes tall pages through a native scroll viewport", async () => {
  const config = loadSampleConfig();
  const bookTarget = { kind: "phone" } as const;
  const skin = skinView("btb");
  const { lang } = context();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.pageId !== "layout_demo");
  page.height = 230;
  const node = config.campaigns[0].quests.find(quest => quest.pageId === page.id)!;
  node.y = 200;
  expect(validate(config, { lang, skin, bookTarget }).filter(issue => issue.code === "layout.target")).toEqual([]);
  const { files, built } = await buildPackFiles({
    config, lang, skin, bookTarget, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const chest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const checked: string[] = [];
  function visit(name: string, control: UiControl, collection?: UiControl) {
    const entries = (control.controls ?? []).flatMap(group => Object.entries(group));
    if (entries.some(([key]) => key === "frame") && /^action_/.test(name)) {
      const press = entries.find(([key]) => key === "press")?.[1];
      if (press) {
        expect(control.type === "collection_panel" ? control.collection_index : collection?.collection_index).toBeUndefined();
        expect(press.collection_index).toBeGreaterThan(0);
        checked.push(name);
      }
    }
    for (const [key, child] of entries) visit(key, child, control.type === "collection_panel" ? control : collection);
  }
  for (const [name, control] of Object.entries(chest)) {
    if (control && typeof control === "object") visit(name, control as UiControl);
  }
  expect(checked.length).toBeGreaterThan(0);
  const root = chest.tzgq_quest_book.controls[0].tzgq_data;
  const key = `tzgq_page_${built.pages[0].layoutId}`;
  const book = root.controls.find((item: Record<string, unknown>) => item[key])[key];
  const [width, height] = book.size;
  expect(width).toBeLessThanOrEqual(PHONE_GUI.width);
  expect(height).toBeLessThanOrEqual(PHONE_GUI.height);
  const controls = Object.assign({}, ...book.controls);
  expect(controls.graph.size).toEqual([354, 164]);
  const pageControls = Object.assign({}, ...root.controls);
  const chrome = pageControls[`scroll_chrome_${built.pages[0].layoutId}`];
  const shield = pageControls[`scroll_shield_${built.pages[0].layoutId}`];
  expect(Object.assign({}, ...chrome.controls).footer.size[1]).toBe(18);
  expect(book.layer).toBeLessThan(shield.layer);
  expect(shield.layer).toBeLessThan(chrome.layer);
  expect(shield.layer).toBeLessThan(pageControls.btb_drawer_chrome.layer);
  const screen = { x: 0, y: 0, ...PHONE_GUI };
  const viewport = controlRect(controlRect(screen, book), controls.graph);
  const { x, y, width: vw, height: vh } = viewport;
  expect(shield.controls.flatMap((group: Record<string, object>) => Object.values(group)).map((part: Parameters<typeof controlRect>[1]) => controlRect(screen, part))).toEqual([
    { x: 0, y: 0, width: screen.width, height: y },
    { x: 0, y: y + vh, width: screen.width, height: screen.height - y - vh },
    { x: 0, y, width: x, height: vh },
    { x: x + vw, y, width: screen.width - x - vw, height: vh },
  ]);
  for (const group of shield.controls) {
    const part = Object.assign({}, ...Object.values(group));
    expect(part).toMatchObject({ type: "input_panel", consume_hover_events: true });
    expect(part.button_mappings).toBeUndefined();
    expect(part.collection_index).toBeUndefined();
  }
  const port = Object.assign({}, ...controls.graph.controls).graph_port;
  const scroll = port.controls[0]["scroll@common.scrolling_panel"];
  expect(port.clips_children).toBe(true);
  expect(scroll.$scroll_box_visible_touch).toBe(true);
  const content = chest[scroll.$scrolling_content.replace("chest.", "")];
  expect(content).toMatchObject({ size: [354, "100%c"], collection_name: "container_items" });
  const pageLayer = content.controls[0].page_layer;
  expect(content.bindings).toBeUndefined();
  expect(controls.graph.bindings).toBeUndefined();
  expect(JSON.stringify(chest)).not.toContain("graph_gate");
  expect(content.collection_index).toBeUndefined();
  expect(pageLayer).toMatchObject({ size: [page.width, 230], collection_name: "container_items" });
  expect(pageLayer.collection_index).toBeUndefined();
  expect(pageLayer.bindings).toBeUndefined();
  const layer = Object.assign({}, ...pageLayer.controls);
  for (const action of built.pages[0].placed.filter(entry => entry.kind === "quest")) {
    const children = Object.assign({}, ...layer[`action_${action.index}`].controls);
    expect(children.press.collection_index).toBe(action.index + 1);
    expect(children.input_state).toBeUndefined();
    expect(children.press.bindings).toContainEqual(expect.objectContaining({ binding_type: "collection_details" }));
    expect(children.frame.collection_index).toBe(action.index + 1);
    expect(children.press.pressed_control).toBe("highlight");
  }
  const scrollPath = [chest.tzgq_quest_book, root, book, controls.graph, port, scroll, content, pageLayer];
  expect(cumulativeUiLayer(scrollPath, [{ layer: 2 }, { layer: 4 }])).toBe(cumulativeUiLayer(scrollPath) + 4);
  const shieldLayers = shield.controls.map((group: Record<string, UiControl>) =>
    cumulativeUiLayer([root, shield, Object.values(group)[0]]));
  const chromeLayers: number[] = [];
  function presses(control: UiControl, path: UiControl[]) {
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) {
      if (name === "press") chromeLayers.push(cumulativeUiLayer([...path, control, child]));
      else presses(child, [...path, control]);
    }
  }
  presses(chrome, [root]);
  const drawer = pageControls.btb_drawer_chrome;
  const drawerLayers = drawer.controls.flatMap((group: Record<string, UiControl>) => Object.values(group)
    .map(control => cumulativeUiLayer([root, drawer, control])));
  expect(chromeLayers.length).toBeGreaterThan(1);
  expect(Math.max(...shieldLayers)).toBeLessThan(Math.min(...chromeLayers));
  expect(Math.max(...chromeLayers)).toBeLessThan(Math.min(...drawerLayers));
  for (const [name, overlay] of Object.entries(pageControls) as [string, UiControl][]) {
    if (!name.startsWith("tzgq_modal_") && name !== "tzgq_shared_detail_underlay") continue;
    const [first, body] = overlay.controls!;
    const shadeLayer = cumulativeUiLayer([root, overlay, Object.values(first)[0]]);
    expect(Math.max(...drawerLayers)).toBeLessThan(shadeLayer);
    expect(shadeLayer).toBeLessThan(cumulativeUiLayer([root, overlay, Object.values(body)[0]]));
  }
  const expanded = expandChestTemplates(chest);
  const expandedRoot = Object.assign({}, ...expanded.tzgq_quest_book.controls[0].tzgq_data.controls);
  let counted = 0;
  for (const [name, candidate] of Object.entries(expandedRoot) as [string, UiControl][]) {
    if (!name.startsWith("tzgq_page_")) continue;
    const graph = Object.assign({}, ...candidate.controls!).graph;
    const viewport = Object.assign({}, ...graph.controls).graph_port;
    const layer = Object.assign({}, ...(viewport ?? graph).controls).page_layer;
    const outer = [root, candidate, graph];
    const native = viewport ? [viewport, scroll, content] : [];
    for (const group of layer.controls) for (const action of Object.values(group) as UiControl[]) {
      const { frame, press } = Object.assign({}, ...action.controls ?? []);
      if (!frame || !press) continue;
      counted++;
      expect(cumulativeUiLayer([...outer, ...native, layer, action, press])).toBeLessThan(Math.min(...shieldLayers));
    }
  }
  expect(counted).toBeGreaterThan(0);
  expect(built.pages[0].edges.length).toBeGreaterThan(0);
  for (const [index] of built.pages[0].edges.entries()) {
    expect(layer[`edge_${index}`].collection_index).toBe(built.pages[0].actions.length + index + 1);
  }

  expect(projectBook(config.campaigns, { kind: "custom", width: 395, height: 205 })).toMatchObject({ width: 395, height: 205 });
});

it("tightens wide phone exports to content without rewriting the authored page", async () => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.pageId !== "layout_demo");
  page.width = 512;
  const { lang } = context();
  const bookTarget = { kind: "phone" } as const;
  const skin = skinView("btb");
  const contextForPhone = { lang, skin, bookTarget };
  const input = { config, ...contextForPhone, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame };
  expect(validate(config, contextForPhone).filter(entry => entry.code === "layout.phoneWidth")).toEqual([]);
  const { built, files } = await buildPackFiles(input);
  expect(page.width).toBe(512);
  expect(built.pages.find(entry => entry.pageId === page.id)?.width).toBe(354);
  const chest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const entry = built.pages.find(item => item.pageId === page.id)!;
  const controls = Object.assign({}, ...chest.tzgq_quest_book.controls[0].tzgq_data.controls);
  const graph = Object.assign({}, ...controls[`tzgq_page_${entry.layoutId}`].controls).graph;
  expect(Object.assign({}, ...graph.controls).page_layer).toMatchObject({ size: [354, page.height], offset: [0, 22] });
  const last = config.campaigns[0].quests.find(quest => quest.pageId === page.id)!;
  last.x = 363;
  const issues = validate(config, contextForPhone).filter(entry => entry.code === "layout.phoneWidth");
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({ severity: "error", loc: { chapterId: chapter.id, pageId: page.id, field: "width" } });
  expect(issues[0].message).toContain("右边界超出手机画布宽度 26 GUI 单位");
  await expect(buildPackFiles(input)).rejects.toThrow("超出手机画布宽度 26 GUI 单位");
});

it("scrolls tall desktop pages vertically with a native scrolling_panel and viewport input shields", async () => {
  const config = loadSampleConfig();
  const bookTarget = { kind: "desktop" } as const;
  const skin = skinView("btb");
  const { lang } = context();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.pageId !== "layout_demo");
  page.height = 420;
  const node = config.campaigns[0].quests.find(quest => quest.pageId === page.id)!;
  node.y = 380;
  expect(validate(config, { lang, skin, bookTarget }).filter(issue => ["layout.canvasfit", "layout.target"].includes(issue.code))).toEqual([]);
  const { files, built } = await buildPackFiles({
    config, lang, skin, bookTarget, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const chest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const root = chest.tzgq_quest_book.controls[0].tzgq_data;
  const pageControls = Object.assign({}, ...root.controls);
  const layoutId = built.pages[0].layoutId;
  const book = pageControls[`tzgq_page_${layoutId}`];
  const controls = Object.assign({}, ...book.controls);
  expect(controls.graph.size[1]).toBeLessThan(page.height);
  const port = Object.assign({}, ...controls.graph.controls).graph_port;
  const scroll = port.controls[0]["scroll@common.scrolling_panel"];
  const content = chest[scroll.$scrolling_content.replace("chest.", "")];
  const pageLayer = content.controls[0].page_layer;
  expect(pageLayer.offset[1]).toBe(0);
  expect(pageLayer.size).toEqual([page.width, 420]);
  const shield = pageControls[`scroll_shield_${layoutId}`];
  const chrome = pageControls[`scroll_chrome_${layoutId}`];
  expect(shield.layer).toBe(300);
  expect(chrome.layer).toBe(320);
  const shieldMin = Math.min(...shield.controls.map((group: Record<string, UiControl>) =>
    cumulativeUiLayer([root, shield, Object.values(group)[0]])));
  const layer = Object.assign({}, ...pageLayer.controls);
  for (const action of built.pages[0].placed.filter(entry => entry.kind === "quest")) {
    const questControl = layer[`action_${action.index}`];
    expect(questControl.collection_index).toBeUndefined();
    const { press } = Object.assign({}, ...questControl.controls);
    expect(press.collection_index).toBe(action.index + 1);
    expect(cumulativeUiLayer([root, book, controls.graph, port, scroll, content, pageLayer, questControl, press])).toBeLessThan(shieldMin);
  }
});

it("adds scroll viewport shields and raises chrome layers for tall desktop pages on default skin", async () => {
  const config = loadSampleConfig();
  const bookTarget = { kind: "desktop" } as const;
  const skin = skinView("prototype");
  const { lang } = context();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.pageId !== "layout_demo");
  page.height = 420;
  const node = config.campaigns[0].quests.find(quest => quest.pageId === page.id)!;
  node.y = 380;
  const { files, built } = await buildPackFiles({
    config, lang, skin, bookTarget, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const chest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const root = chest.tzgq_quest_book.controls[0].tzgq_data;
  const pageControls = Object.assign({}, ...root.controls);
  const layoutId = built.pages[0].layoutId;
  const book = pageControls[`tzgq_page_${layoutId}`];
  const controls = Object.assign({}, ...book.controls);
  const port = Object.assign({}, ...controls.graph.controls).graph_port;
  const scroll = port.controls[0]["scroll@common.scrolling_panel"];
  const content = chest[scroll.$scrolling_content.replace("chest.", "")];
  const pageLayer = content.controls[0].page_layer;
  const shield = pageControls[`scroll_shield_${layoutId}`];
  const chrome = pageControls[`scroll_chrome_${layoutId}`];
  expect(shield).toBeDefined();
  expect(shield.layer).toBe(300);
  expect(shield.size).toEqual(["100% + 16px", "100% + 16px"]);
  expect(chrome).toBeDefined();
  expect(chrome.layer).toBe(320);
  const shieldLayers = shield.controls.map((group: Record<string, UiControl>) =>
    cumulativeUiLayer([root, shield, Object.values(group)[0]]));
  const shieldMin = Math.min(...shieldLayers);
  const shieldMax = Math.max(...shieldLayers);
  const layer = Object.assign({}, ...pageLayer.controls);
  for (const action of built.pages[0].placed.filter(entry => entry.kind === "quest")) {
    const questControl = layer[`action_${action.index}`];
    expect(questControl.collection_index).toBeUndefined();
    const { press } = Object.assign({}, ...questControl.controls);
    expect(cumulativeUiLayer([root, book, controls.graph, port, scroll, content, pageLayer, questControl, press])).toBeLessThan(shieldMin);
  }
  const chromeParts = Object.assign({}, ...chrome.controls);
  expect(chromeParts.footer).toBeDefined();
  // The sidebar is shared by every page of the campaign, above the shields as well.
  expect(chromeParts.sidebar_content).toBeUndefined();
  const sidebar = pageControls[`sidebar_campaign_${built.pages[0].campaignId}`];
  expect(sidebar.size).toEqual(chrome.size);
  expect(cumulativeUiLayer([root, sidebar])).toBeGreaterThan(shieldMax);
  const closeAction = built.pages[0].placed.find(entry => entry.kind === "close")!;
  const closeControl = chromeParts[`action_${closeAction.index}`];
  const closePress = Object.assign({}, ...closeControl.controls).press;
  expect(cumulativeUiLayer([root, chrome, closeControl, closePress])).toBeGreaterThan(shieldMax);
  for (const group of chromeParts.footer.controls) {
    const actionControl = Object.values(group)[0] as UiControl;
    const press = Object.assign({}, ...actionControl.controls!).press;
    expect(cumulativeUiLayer([root, chrome, chromeParts.footer, actionControl, press])).toBeGreaterThan(shieldMax);
  }
  const modalMin = Math.min(...Object.entries(pageControls)
    .filter(([name]) => name.startsWith("tzgq_modal_"))
    .map(([, modal]) => cumulativeUiLayer([root, modal as UiControl])));
  expect(cumulativeUiLayer([root, chrome, closeControl, closePress])).toBeLessThan(modalMin);
});
