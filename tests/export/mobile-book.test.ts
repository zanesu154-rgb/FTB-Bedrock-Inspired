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
    expect(part.consume_event).toBe(true);
    expect(part.collection_index).toBeUndefined();
  }
  const port = Object.assign({}, ...controls.graph.controls).graph_port;
  const scroll = port.controls[0]["scroll@common.scrolling_panel"];
  expect(port.clips_children).toBe(true);
  expect(scroll.$scroll_box_visible_touch).toBe(true);
  const content = chest[scroll.$scrolling_content.replace("chest.", "")];
  expect(content).toMatchObject({ size: [354, "100%c"], collection_name: "container_items" });
  const gate = content.controls[0].graph_gate;
  const pageLayer = gate.controls[0].page_layer;
  expect(content.collection_index).toBeUndefined();
  expect(pageLayer).toMatchObject({ size: [page.width, 230], collection_name: "container_items" });
  expect(pageLayer.collection_index).toBeUndefined();
  expect(pageLayer.bindings).toBeUndefined();
  expect(gate).toMatchObject({ type: "panel", collection_index: 0, bindings: expect.arrayContaining([
    expect.objectContaining({ binding_type: "collection_details" }),
    expect.objectContaining({ binding_name: "#hover_text" }),
    expect.objectContaining({ target_property_name: "#enabled", source_property_name: expect.stringMatching(/\|overlay\|.*\|detail:/) }),
    expect.objectContaining({ target_property_name: "#visible", source_property_name: expect.stringMatching(/\|overlay\|.*\|detail:/) }),
  ]) });
  const layer = Object.assign({}, ...pageLayer.controls);
  for (const action of built.pages[0].placed.filter(entry => entry.kind === "quest")) {
    const children = Object.assign({}, ...layer[`action_${action.index}`].controls);
    expect(children.press.collection_index).toBe(action.index + 1);
    expect(children.input_state).toBeUndefined();
    expect(children.press.bindings).toEqual([expect.objectContaining({ binding_type: "collection_details" })]);
    expect(children.frame.collection_index).toBe(action.index + 1);
  }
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
  expect(Object.assign({}, ...graph.controls).graph_gate.controls[0].page_layer).toMatchObject({ size: [354, page.height], offset: [0, 22] });
  const last = config.campaigns[0].quests.find(quest => quest.pageId === page.id)!;
  last.x = 363;
  const issues = validate(config, contextForPhone).filter(entry => entry.code === "layout.phoneWidth");
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({ severity: "error", loc: { chapterId: chapter.id, pageId: page.id, field: "width" } });
  expect(issues[0].message).toContain("右边界超出手机画布宽度 26 GUI 单位");
  await expect(buildPackFiles(input)).rejects.toThrow("超出手机画布宽度 26 GUI 单位");
});
