import { registered } from "../../src/i18n/registry";
import { journalLang } from "../../src/skin/journalLang";
import { textWidth } from "../../src/export/tooltipText";
import { journalUi } from "../../src/export/journalUi";
import type { UiControl } from "../../src/export/jsonUi";
import type { LayoutIndex } from "../../src/export/checkJsonUi";
import { checkChestUi } from "../../src/export/checkChestUi";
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
      nineslice_size: path.includes("bar_") ? [1, 1, 1, 1] : path.includes("filter_ring") ? [10, 4, 10, 4] : path.includes("sheet") ? 8 : 4,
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
  expect(ui.includes('"offset":[0,-19]')).toBe(true);
  expect(ui.includes('"size":[35,3]')).toBe(true);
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

it("sizes sibling filter rings for all locales and resolves only direct corner states", () => {
  const { book } = journalUi([], 17, []);
  const named = (parent: UiControl) => Object.assign({}, ...parent.controls!) as Record<string, UiControl>;
  const { list, close } = named(book);
  expect(close).toMatchObject({ default_control: "default", hover_control: "hover", pressed_control: "pressed" });
  expect(Object.keys(named(close))).toEqual(["default", "hover", "pressed"]);
  for (const [index, key] of ["all", "done", "active"].entries()) {
    const panel = named(list)["filter_" + key];
    const { ring, caption } = named(panel);
    const width = Math.max(...registered.map(({ id }) => textWidth(journalLang(id)["tzgq.ui.journal_" + key])));
    expect(panel).toMatchObject({ type: "collection_panel", size: [37, 21] });
    expect(caption.controls).toBeUndefined();
    expect(caption).toMatchObject({ anchor_from: "center", size: [width, 8] });
    expect(ring).toMatchObject({ anchor_from: "center", size: [width + 16, 18], collection_index: index + 1 });
  }
});

it("rejects circular dimensions and indirect state references in the exported chest tree", async () => {
  const { files, built } = await buildPackFiles(input());
  const path = "Quests_RP/ui/chest_screen.json";
  const doc = JSON.parse(read(files, path));
  const journal = doc.tzgq_quest_book.controls[0].tzgq_data.controls.find((group: Record<string, unknown>) => group.tzgq_journal).tzgq_journal;
  for (const [i, size] of ["100%c", "100%sm + 4px", "default"].entries()) {
    journal.controls.push({ ["cycle" + i]: { type: "panel", size: [32, size],
      controls: [{ child: { type: "image", size: [12, "100% + 1px"] } }] } });
  }
  const close = journal.controls.find((group: Record<string, unknown>) => group.close).close;
  close.controls.push({ nested: { type: "panel", controls: [{ highlight: { type: "panel" } }] } });
  const fields = ["hover_control", "default_control", "pressed_control"];
  for (const field of fields) close[field] = "highlight";
  files.set(path, new TextEncoder().encode(JSON.stringify(doc)));
  const errors = checkChestUi(files, built.tree as LayoutIndex).join("\n");
  for (const token of ["cycle0/child", "cycle1/child", "cycle2/child", ...fields]) expect(errors).toContain(token);
});

it("stretches vanilla paper over the spine and rejects tiled empty centers", async () => {
  const { files, built } = await buildPackFiles(input());
  const path = "Quests_RP/ui/chest_screen.json";
  const doc = JSON.parse(read(files, path));
  const journal = doc.tzgq_quest_book.controls[0].tzgq_data.controls.find((group: Record<string, unknown>) => group.tzgq_journal).tzgq_journal;
  const parts = Object.assign({}, ...journal.controls);
  expect(parts.spine).toMatchObject({ size: [8, "100%"], offset: ["40% - 4px", 0], color: [91/255, 53/255, 25/255] });
  expect(parts.frame.layer).toBeLessThan(parts.spine.layer);
  for (const side of ["left", "right"]) {
    const paper = parts["paper_" + side];
    expect(paper.texture).toBe("textures/ui/book_pageedge_" + side);
    expect(paper.tiled).toBeUndefined();
    expect(paper.layer).toBeGreaterThan(parts.spine.layer);
    paper.tiled = true;
  }
  parts.frame.tiled = true;
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  for (const [name, slice] of [["flat", [1, 1, 1, 2]], ["safe", 1]] as const) {
    const texture = "textures/custom/" + name;
    doc[name] = { type: "image", texture, tiled: true };
    files.set("Quests_RP/" + texture + ".png", files.get(journalRoot + "journal_bar_bg.png")!);
    files.set("Quests_RP/" + texture + ".json", encode({ base_size: [6, 3], nineslice_size: slice }));
  }
  files.set(path, encode(doc));
  const errors = checkChestUi(files, built.tree as LayoutIndex).filter(e => e.includes("(tiled)"));
  expect(errors).toHaveLength(4);
  for (const texture of ["book_pageedge_left", "book_pageedge_right", "book_frame", "custom/flat"]) {
    expect(errors.some(e => e.includes(texture))).toBe(true);
  }
});
