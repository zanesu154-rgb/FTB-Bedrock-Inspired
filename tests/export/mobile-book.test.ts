import { expect, it } from "vitest";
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
  const warnings = validate(config, { lang, skin, bookTarget })
    .filter(issue => issue.code === "layout.target" && issue.loc?.pageId === page.id);
  expect(warnings).toHaveLength(1);
  const [warning] = warnings;
  expect(warning).toMatchObject({ severity: "warning", loc: { campaignId: "trail", chapterId: "start", pageId: page.id } });
  expect(warning?.message).toContain("下侧 47");
  const { files, built } = await buildPackFiles({
    config, lang, skin, bookTarget, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const chest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const root = chest.tzgq_quest_book.controls[0].tzgq_data;
  const key = `tzgq_page_${built.pages[0].layoutId}`;
  const book = root.controls.find((item: Record<string, unknown>) => item[key])[key];
  const [width, height] = book.size;
  expect(width).toBeLessThanOrEqual(PHONE_GUI.width);
  expect(height).toBeLessThanOrEqual(PHONE_GUI.height);
  const controls = Object.assign({}, ...book.controls);
  expect(controls.graph.size).toEqual([360, 170]);
  expect(controls.footer.size[1]).toBe(18);
  const port = Object.assign({}, ...controls.graph.controls).graph_port;
  const scroll = port.controls[0]["scroll@common.scrolling_panel"];
  expect(port.clips_children).toBe(true);
  expect(scroll.$scroll_box_visible_touch).toBe(true);
  const content = chest[scroll.$scrolling_content.replace("chest.", "")];
  expect(content).toMatchObject({ size: [360, "100%c"], collection_name: "container_items" });
  expect(content.controls[0].page_layer.size).toEqual([page.width, 230]);
  expect(content.controls[0].page_layer.collection_name).toBe("container_items");
  const layer = Object.assign({}, ...content.controls[0].page_layer.controls);
  for (const action of built.pages[0].placed.filter(entry => entry.kind === "quest")) {
    const children = Object.assign({}, ...layer[`action_${action.index}`].controls);
    expect(children.press.collection_index).toBe(action.index + 1);
    expect(children.frame.collection_index).toBe(action.index + 1);
  }
  expect(built.pages[0].edges.length).toBeGreaterThan(0);
  for (const [index] of built.pages[0].edges.entries()) {
    expect(layer[`edge_${index}`].collection_index).toBe(built.pages[0].actions.length + index + 1);
  }

  expect(projectBook(config.campaigns, { kind: "custom", width: 395, height: 205 })).toMatchObject({ width: 395, height: 205 });
});

it("rejects a phone page that is wider than the canvas even when its nodes fit", async () => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const page = chapter.pages[0];
  chapter.pages = [page];
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.pageId !== "layout_demo");
  page.width = 361;
  const { lang } = context();
  const bookTarget = { kind: "phone" } as const;
  const skin = skinView("btb");
  const issue = validate(config, { lang, skin, bookTarget }).find(entry => entry.code === "layout.phoneWidth");
  expect(issue).toMatchObject({ severity: "error", loc: { chapterId: chapter.id, pageId: page.id, field: "width" } });
  expect(issue?.message).toContain(`${chapter.id}/${page.id} 超出手机画布宽度 1 GUI 单位`);
  await expect(buildPackFiles({
    config, lang, skin, bookTarget, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  })).rejects.toThrow("超出手机画布宽度 1 GUI 单位");
});
