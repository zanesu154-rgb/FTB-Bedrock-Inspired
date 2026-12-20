import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { journalRelated, colorDescriptions } from "../../src/export/journalLinks";
import { JOURNAL_RIBBONS } from "../../src/export/journal";
import { journalAssets, journalRoot } from "../../src/skin/journalAssets";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const input = () => ({
  ...context(), config: loadSampleConfig(), template: loadTemplate(), skin: skinView("journal"),
  identity: newIdentity(), loadFrame: loadPublicFrame,
});
const read = (files: Map<string, Uint8Array>, path: string) => new TextDecoder().decode(files.get(path));

it("includes only phase-one journal sprites, with alpha, original nine-slices and vanilla references", () => {
  const template = loadTemplate();
  expect([...template.keys()].some(key => key.endsWith("journal_book_bg.png"))).toBe(false);
  for (const path of journalAssets) {
    const bytes = template.get(path)!;
    if (path.endsWith(".png")) {
      expect(bytes[25], path).toBe(6);
      continue;
    }
    const image = template.get(path.replace(/json$/, "png"))!;
    const view = new DataView(image.buffer, image.byteOffset);
    expect(JSON.parse(read(template, path))).toEqual({
      base_size: [view.getUint32(16), view.getUint32(20)],
      nineslice_size: path.includes("bar_") ? [2, 1, 2, 1] : path.includes("filter_ring") ? [10, 4, 10, 4] : path.includes("sheet") ? 8 : 4,
    });
  }
  expect(JOURNAL_RIBBONS).toBe(8);
});

it("rejects missing journal sprites only for journal exports", async () => {
  const data = input();
  data.template.delete(journalRoot + "journal_stamp.png");
  await expect(buildPackFiles(data)).rejects.toThrow(/journal_stamp.png/);
  const graph = await buildPackFiles({ ...data, skin: skinView("prototype") });
  expect([...graph.files.keys()].some(path => path.startsWith(journalRoot))).toBe(false);
  expect(read(graph.files, "Quests_BP/scripts/ui/chest.js")).not.toContain("journalRows");
  expect(read(graph.files, "Quests_RP/texts/en_US.lang")).not.toContain("tzgq.ui.journal_");
});

it.each(["desktop", "phone"] as const)("exports the responsive journal for %s without changing graph data", async kind => {
  const data = input();
  data.config.campaigns[0].chapters[0].color = "#642ade";
  const before = structuredClone(data.config);
  const { files, built } = await buildPackFiles({ ...data, bookTarget: { kind } });
  expect(data.config).toEqual(before);
  expect(built.pages[0].chapterColor).toBe("#642ade");
  expect(built.pages.every(p => !p.edges.length && !p.placed.length)).toBe(true);
  expect([...files.keys()].filter(path => path.startsWith(journalRoot)).sort()).toEqual([...journalAssets].sort());
  expect([...files.keys()].some(path => path.startsWith("Quests_RP/textures/ui/book_"))).toBe(false);
  const ui = read(files, "Quests_RP/ui/chest_screen.json");
  for (const name of ["book_frame", "book_pageedge_left", "book_pageedge_right"]) expect(ui.includes("textures/ui/" + name)).toBe(true);
  expect(ui.includes('"size":[320,208]')).toBe(true);
  expect(ui.includes('"max_size":["100% - 16px","100% - 16px"]')).toBe(true);
  expect(ui.includes("tzgq_page_")).toBe(false);
  expect(ui.includes("journal_divider_gem")).toBe(false);
  expect(ui.includes('"size":[58,21]')).toBe(true);
  expect(ui.includes('"size":[28,28]')).toBe(true);
  expect(ui.includes("journal_line_")).toBe(false);
  expect(ui.includes('"offset":["76% - 32px",-11]')).toBe(true);
  expect(ui.includes('"size":[16.5,1]')).toBe(true);
  expect(ui.includes('"color":' + JSON.stringify([201 / 255, 180 / 255, 138 / 255]))).toBe(true);
  expect(read(files, "Quests_BP/scripts/ui/chest.js")).toContain("journalRows");
  for (const [path, bytes] of files) {
    if (path.startsWith("Quests_RP/texts/") && path.endsWith(".lang")) {
      expect(new TextDecoder().decode(bytes)).toMatch(/^tzgq\.ui\.journal_all_quests=.+/m);
    }
    if (path.endsWith(".js")) expect(new TextDecoder().decode(bytes).includes("@journal"), path).toBe(false);
  }
});

it("colors links in the generated language and scopes related targets to the campaign", async () => {
  const data = input();
  const campaign = data.config.campaigns[0];
  const [from, to] = campaign.quests;
  const source = `[Follow](quest:${to.id}) (chapter:${to.chapterId}) (page:${to.pageId}) (quest:missing)`;
  data.lang.en_US[from.descriptionKey] = source;
  const refs = journalRelated(campaign, data.lang);
  expect(refs[from.id]).toEqual(["quest:" + to.id, "chapter:" + to.chapterId, "page:" + to.pageId]);
  const strings = { ...data.lang.en_US };
  colorDescriptions(data.config, strings);
  expect(strings[from.descriptionKey]).toContain("§9Follow§r");
  expect(strings[from.descriptionKey]).toContain("(quest:missing)");
  const { files, built } = await buildPackFiles(data);
  expect(built.pages[0].related?.[from.id]).toEqual(refs[from.id]);
  expect(read(files, "Quests_RP/texts/en_US.lang")).toContain("§9Follow§r");
  expect(data.lang.en_US[from.descriptionKey]).toBe(source);
});
