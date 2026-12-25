import { readdirSync, readFileSync } from "node:fs";
import { registered } from "../../src/i18n/registry";
import { journalLang } from "../../src/skin/journalLang";
import { textWidth } from "../../src/export/tooltipText";
import { journalUi } from "../../src/export/journalUi";
import { JOURNAL_WRAP, journalLines } from "../../src/export/journal";
import type { UiControl } from "../../src/export/jsonUi";
import type { LayoutIndex } from "../../src/export/checkJsonUi";
import { checkChestUi } from "../../src/export/checkChestUi";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { journalRelated, colorDescriptions } from "../../src/export/journalLinks";
import { JOURNAL_BAR, journalBars } from "../../src/export/journalBar";
import { JOURNAL_RIBBONS, JOURNAL_RIGHT_CONTENT } from "../../src/export/journal";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { journalAssets, journalBaseAssets, journalInputs, journalLicense, journalRoot } from "../../src/skin/journalAssets";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { minimal, warningCodes, context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const input = () => ({
  ...context(), config: loadSampleConfig(), template: loadTemplate(), skin: skinView("journal"),
  identity: newIdentity(), loadFrame: loadPublicFrame,
});
const bars = new Set([...journalBars().keys()].map(code => `Quests_RP/${JOURNAL_BAR}${code}.png`));
const read = (files: Map<string, Uint8Array>, path: string) => new TextDecoder().decode(files.get(path));

it("loads journal sprites and flowchart line pieces with alpha and matching nine-slices", () => {
  const template = loadTemplate();
  expect(template.get(journalRoot + "journal_book.png")?.[25]).toBe(6);
  for (const path of journalInputs) {
    const bytes = template.get(path)!;
    if (path.endsWith(".png")) {
      expect(bytes[25], path).toBe(6);
      continue;
    }
    const image = template.get(path.replace(/json$/, "png"))!;
    const view = new DataView(image.buffer, image.byteOffset);
    expect(JSON.parse(read(template, path))).toEqual({
      base_size: [view.getUint32(16), view.getUint32(20)],
      nineslice_size: path.includes("journal_node_") ? 2 : path.includes("bar_") ? [1, 1, 1, 1] : path.includes("filter_ring") ? [10, 4, 10, 4] : path.includes("sheet") ? 8 : 4,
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

it("ships the Porthole Quest license with journal packs only", async () => {
  const data = input();
  const { files } = await buildPackFiles(data);
  const text = read(files, journalLicense);
  expect(text).toContain("Copyright (c) 2026 Aurorisla");
  expect(text).toContain("The above copyright notice and this permission notice shall be included");
  const graph = await buildPackFiles({ ...data, skin: skinView("prototype") });
  expect(graph.files.has(journalLicense)).toBe(false);
  data.template.delete(journalLicense);
  await expect(buildPackFiles(data)).rejects.toThrow(/PORTHOLE_QUEST_LICENSE/);
});

it("does not require or export flowchart assets when the journal button is disabled", async () => {
  const data = input();
  const file = journalRoot + "journal_node_default.png";
  data.template.delete(file);
  await expect(buildPackFiles(data)).rejects.toThrow(/journal_node_default.png/);
  const { files, built } = await buildPackFiles({ ...data, config: { ...data.config, journalFlowchart: false } });
  expect(built.pages.every(page => !page.flow)).toBe(true);
  expect(read(files, "Quests_RP/ui/chest_screen.json")).not.toContain("tzgq.ui.journal_flowchart");
  expect([...files.keys()].filter(path => path.startsWith(journalRoot) && !bars.has(path)).sort()).toEqual([...journalBaseAssets].sort());
});

it.each(["desktop", "phone"] as const)("exports the responsive journal for %s without changing graph data", async kind => {
  const data = input();
  data.config.campaigns[0].chapters[0].color = "#642ade";
  const before = structuredClone(data.config);
  const { files, built } = await buildPackFiles({ ...data, bookTarget: { kind } });
  expect(data.config).toEqual(before);
  expect(built.pages[0].chapterColor).toBe("#642ade");
  expect(built.pages.every(p => !p.edges.length && !p.placed.length)).toBe(true);
  const flowImages = built.pages.flatMap(page => page.flow?.texture ? ["Quests_RP/" + page.flow.texture + ".png"] : []);
  expect([...files.keys()].filter(path => path.startsWith(journalRoot) && !bars.has(path)).sort()).toEqual([...journalAssets, ...flowImages].sort());
  expect([...files.keys()].some(path => path.startsWith("Quests_RP/textures/ui/book_"))).toBe(false);
  const ui = read(files, "Quests_RP/ui/chest_screen.json");
  expect(ui.includes("textures/tzgq/journal/journal_book")).toBe(true);
  for (const name of ["book_frame", "book_pageedge_left", "book_pageedge_right"]) expect(ui.includes("textures/ui/" + name)).toBe(false);
  expect(ui.includes('"size":[320,208]')).toBe(true);
  expect(ui.includes('"max_size":["100% - 16px","100% - 16px"]')).toBe(true);
  expect(ui.includes("tzgq_page_")).toBe(false);
  expect(ui.includes("journal_divider_gem")).toBe(false);
  expect(ui.includes('"size":[58,21]')).toBe(true);
  expect(ui.includes('"size":[28,28]')).toBe(true);
  expect(ui.includes("journal_line_")).toBe(false);
  expect(ui.includes('"offset":[189,-11]')).toBe(true);
  expect(ui.includes('"size":[35,3]')).toBe(true);
  // List branches use the drawn tree art rather than tinted line strips.
  expect(ui.includes("textures/tzgq/journal/journal_tree_t")).toBe(true);
  expect(read(files, "Quests_BP/scripts/ui/chest.js")).toContain("journalRows");
  expect(read(files, "Quests_BP/scripts/generated/settings.js")).toContain("JOURNAL_SLOT_DEBUG = false");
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
  const title = named(list).campaign;
  expect(title).toMatchObject({ type: "panel", collection_index: 12 });
  const gate = title.bindings!.at(-1)!.source_property_name!;
  expect(gate).toContain("= '|enabled|'");
  expect(gate).not.toContain("not ");
  expect(named(list).scope.collection_index).toBe(16);
  const parent = named(title).title_slot;
  expect(parent.type).toBe("collection_panel");
  expect(parent.collection_index).toBeUndefined();
  const button = named(parent).press;
  expect(button).toMatchObject({ collection_index: 16, hover_control: "hover", pressed_control: "pressed" });
  expect(Object.keys(named(button))).toEqual(["hover", "pressed"]);
  for (const state of Object.values(named(button))) expect(state.texture).toBe("textures/tzgq/journal/journal_highlight");
  expect(close).toMatchObject({ default_control: "default", hover_control: "hover", pressed_control: "pressed" });
  expect(Object.keys(named(close))).toEqual(["default", "hover", "pressed"]);
  for (const [index, key] of ["all", "done", "active"].entries()) {
    const panel = named(list)["filter_" + key];
    const { ring, caption } = named(panel);
    const width = Math.max(...registered.map(({ id }) => textWidth(journalLang(id)["tzgq.ui.journal_" + key])));
    expect(panel).toMatchObject({ type: "collection_panel", size: [37, 21] });
    expect(caption.controls).toBeUndefined();
    expect(caption).toMatchObject({ anchor_from: "center", size: [width, 10], font_scale_factor: 1 });
    expect(ring).toMatchObject({ anchor_from: "center", size: [Math.min(37, width + 8), 18], collection_index: index + 1 });
    expect(Math.min(37, width + 8)).toBeLessThanOrEqual(37);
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

it("uses the journal book image and rejects tiled empty centers or a mismatched base size", async () => {
  const { files, built } = await buildPackFiles(input());
  const path = "Quests_RP/ui/chest_screen.json";
  const doc = JSON.parse(read(files, path));
  const journal = doc.tzgq_quest_book.controls[0].tzgq_data.controls.find((group: Record<string, unknown>) => group.tzgq_journal).tzgq_journal;
  const parts = Object.assign({}, ...journal.controls);
  expect(parts.frame.texture).toBe("textures/tzgq/journal/journal_book");
  expect(parts.paper_left).toBeUndefined();
  expect(parts.spine).toBeUndefined();
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  for (const [name, slice] of [["flat", [1, 1, 1, 2]], ["safe", 1]] as const) {
    const texture = "textures/custom/" + name;
    doc[name] = { type: "image", texture, tiled: true };
    files.set("Quests_RP/" + texture + ".png", files.get(journalRoot + "journal_bar_bg.png")!);
    files.set("Quests_RP/" + texture + ".json", encode({ base_size: [6, 3], nineslice_size: slice }));
  }
  files.set(path, encode(doc));
  const errors = checkChestUi(files, built.tree as LayoutIndex).filter(e => e.includes("(tiled)"));
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("custom/flat");
  files.set(journalRoot + "journal_stamp.json", encode({ base_size: [15, 12], nineslice_size: [6, 4, 6, 4] }));
  expect(checkChestUi(files, built.tree as LayoutIndex).some(error => error.includes("journal_stamp.json"))).toBe(true);
});

it("references exported journal textures and leaves unused and raw line assets out of the pack", async () => {
  const pack = input();
  pack.config.campaigns[0].quests[0].rewards.push({
    id: "roll", type: "random", pool: [{ weight: 1, reward: { type: "item", itemId: "minecraft:apple", count: 1 } }],
  });
  const { files } = await buildPackFiles(pack);
  const ui = read(files, "Quests_RP/ui/chest_screen.json");
  const unused = new Set([
    "journal_badge_locked.png", "journal_divider_gem.png", "journal_hud_pin.png", "journal_icon_graph.png",
    "journal_node.png", "journal_node_selected.png", "pat_back.png", "pat_back_hover.png", "pat_back_pressed.png",
    // Editor canvas background only; the in-game flowchart draws straight onto the sheet.
    "journal_canvas.png",
    // The pack has one picture per length instead.
    "journal_bar_fill.png",
  ]);
  const folder = "public/template/" + journalRoot;
  const editor = ["JournalCanvas.tsx", "journalCanvas.css", "useJournalAssets.ts"]
    .map(name => readFileSync("src/editor/" + name, "utf8")).join("\n");
  for (const name of readdirSync(folder)) {
    const texture = name.replace(/\.json$/, ".png");
    // The tree line is only drawn beside names of two or more lines; page turns have no pressed face.
    if (texture === "journal_tree_v.png" || /_pressed\.png$/.test(texture) && texture.startsWith("pat_")) continue;
    if (unused.has(texture) || texture.startsWith("journal_line_") || ["journal_arrow_d.png", "journal_arrow_u.png"].includes(texture)) {
      expect(files.has(journalRoot + name), name).toBe(false);
      continue;
    }
    const id = texture.replace(/\.png$/, "");
    expect(ui.includes("textures/tzgq/journal/" + id) || editor.includes(id), name).toBe(true);
  }
  expect(ui.includes("textures/tzgq/journal/journal_badge_claimable")).toBe(true);
  expect(ui.includes('"text":"!"')).toBe(false);
  // Gate uses one inclusion check. Journal controls must not add any other "(not " expression.
  const doc = JSON.parse(ui) as { tzgq_quest_book: { controls: { tzgq_data: { controls: Record<string, unknown>[] } }[] } } & Record<string, unknown>;
  const data = doc.tzgq_quest_book.controls[0].tzgq_data.controls;
  const journalUi = JSON.stringify({
    journal: data.find(group => group.tzgq_journal),
    rows: doc.journal_rows,
    bodies: Object.fromEntries(Object.entries(doc).filter(([key]) => key.startsWith("journal_"))),
  }).replaceAll(/\(not \(\(#hover_text - '[^']+'\) = #hover_text\)\)/g, "");
  expect(journalUi.includes("(not ")).toBe(false);
  const shadowed: string[] = [];
  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((entry, index) => walk(entry, path + "[" + index + "]"));
      return;
    }
    const control = node as { type?: string; collection_index?: number; shadow?: boolean };
    if (control.type === "label" && control.collection_index !== undefined && control.shadow === true) shadowed.push(path);
    for (const [key, value] of Object.entries(node)) walk(value, path + "/" + key);
  };
  walk(JSON.parse(journalUi), "journal");
  expect(shadowed).toEqual([]);
  const pale: string[] = [];
  const modalWalk = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((entry, index) => modalWalk(entry, path + "[" + index + "]"));
      return;
    }
    const control = node as { type?: string; color?: number[] };
    if (control.type === "label" && (!control.color || control.color.every(channel => channel >= 0.9))) pale.push(path);
    for (const [key, value] of Object.entries(node)) modalWalk(value, path + "/" + key);
  };
  for (const [name, value] of Object.entries(doc)) {
    if (name.startsWith("tzgq_modal_")) modalWalk(value, name);
  }
  const shared = data.find(group => group.journal_shared)?.journal_shared as { controls?: Record<string, unknown>[] } | undefined;
  modalWalk(shared?.controls?.find(group => group.confirmation)?.confirmation, "confirmation");
  const dialogs = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((entry, index) => dialogs(entry, path + "[" + index + "]"));
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key.startsWith("choice_dialog_") || key.startsWith("lottery_dialog_")) modalWalk(value, path + "/" + key);
      else dialogs(value, path + "/" + key);
    }
  };
  for (const group of data) dialogs(group, "detail");
  expect(pale).toEqual([]);
  expect(read(files, "Quests_RP/ui/chest_screen.json")).toContain("journal_button_default");
  expect(read(files, "Quests_RP/texts/zh_CN.lang")).not.toContain("§a <");
});

it("keeps right-anchored offsets from pushing journal actions outside the right page", async () => {
  const { files } = await buildPackFiles(input());
  const doc = expandChestTemplates(JSON.parse(read(files, "Quests_RP/ui/chest_screen.json")));
  const length = (value: number | string | undefined, parent: number) => {
    if (typeof value === "number") return value;
    if (value === undefined || value === "default" || value === "fill") return 0;
    const match = /^(-?\d+(?:\.\d+)?)%$/.exec(value) ?? /^(-?\d+(?:\.\d+)?)% ([+-]) (\d+(?:\.\d+)?)px$/.exec(value);
    if (!match) return parent;
    const base = parent * Number(match[1]) / 100;
    return match[2] ? base + (match[2] === "+" ? 1 : -1) * Number(match[3]) : base;
  };
  const actions: { name: string; left: number; right: number }[] = [];
  const walk = (name: string, control: UiControl, parent: { x: number; y: number; w: number; h: number }) => {
    const anchor = control.anchor_from ?? "center";
    const offset = Array.isArray(control.offset) ? control.offset : [0, 0];
    if (anchor.includes("right") && typeof offset[0] === "string" && offset[0].includes("%") && !offset[0].trim().startsWith("-")) {
      throw Error(name + " right anchor uses a positive percentage offset " + offset[0]);
    }
    const w = length(control.size?.[0], parent.w);
    const h = length(control.size?.[1], parent.h);
    const ox = length(offset[0], parent.w);
    const oy = length(offset[1], parent.h);
    const x = anchor.includes("right") ? parent.x + parent.w - w + ox
      : anchor.includes("left") ? parent.x + ox
      : parent.x + (parent.w - w) / 2 + ox;
    const y = anchor.includes("bottom") ? parent.y + parent.h - h + oy
      : anchor.includes("top") ? parent.y + oy
      : parent.y + (parent.h - h) / 2 + oy;
    if (name.endsWith("/action") || /\/footer\/(pin|unpin|pin_limit|claim|claim_all_quest|inspect)$/.test(name)) {
      actions.push({ name, left: x, right: x + w });
    }
    const next = { x, y, w: w || parent.w, h: h || parent.h };
    for (const group of control.controls ?? []) {
      for (const [key, child] of Object.entries(group)) walk(name + "/" + key, child, next);
    }
  };
  const journal = doc.tzgq_quest_book.controls[0].tzgq_data.controls.find((group: Record<string, UiControl>) => group.tzgq_journal).tzgq_journal;
  const right = journal.controls.find((group: Record<string, UiControl>) => group.right).right;
  const page = { x: JOURNAL_RIGHT_CONTENT.x, y: JOURNAL_RIGHT_CONTENT.y, w: JOURNAL_RIGHT_CONTENT.width, h: JOURNAL_RIGHT_CONTENT.height };
  for (const group of right.controls ?? []) for (const [key, child] of Object.entries(group)) walk("right/" + key, child as UiControl, page);
  for (const [key, control] of Object.entries(doc)) {
    if (key.startsWith("journal_body_")) walk(key, control as UiControl, {
      x: JOURNAL_RIGHT_CONTENT.x, y: JOURNAL_RIGHT_CONTENT.y, w: JOURNAL_RIGHT_CONTENT.width, h: JOURNAL_RIGHT_CONTENT.height,
    });
  }
  expect(actions.length).toBeGreaterThan(0);
  for (const action of actions) {
    expect(action.left, action.name).toBeGreaterThanOrEqual(JOURNAL_RIGHT_CONTENT.x);
    expect(action.right, action.name).toBeLessThanOrEqual(JOURNAL_RIGHT_CONTENT.x + JOURNAL_RIGHT_CONTENT.width);
  }
});

it("keeps list heights independent of a clicked row's own item", () => {
  const { rows } = journalUi([], 20, []);
  const named = (parent: UiControl) => Object.assign({}, ...parent.controls!) as Record<string, UiControl>;
  const all = named(rows);
  const line = named(all.journal_row_1).line;
  expect(line.collection_index).toBe(18);
  // Visible unless |blank|: an empty (just clicked) slot keeps its row.
  expect(line.bindings!.at(-1)!.source_property_name).toBe("((#hover_text - '|blank|') = #hover_text)");
  expect(line.size).toEqual(["100%", 11]);
  const chapter = named(all.chapter_gap_1);
  expect(chapter.space_0).toMatchObject({ collection_index: 17, size: ["100%", 6] });
  expect(chapter.space_1).toMatchObject({ collection_index: 18, size: ["100%", 6] });
  const tree = named(all.tree_gap_1);
  expect(tree.space_0.collection_index).toBe(18);
  expect(tree.space_1.collection_index).toBe(19);
  expect(Object.keys(named(all.tree_gap_2))).toEqual(["space_0"]);
  // No line joins a chapter to its first quest.
  expect(tree.space_0.controls).toBeUndefined();
  expect(named(line).stem).toBeUndefined();
});

it("adds second and third lines for |l2| / |l3| rows, also requested by the next row", () => {
  const { rows } = journalUi([], 20, []);
  const named = (parent: UiControl) => Object.assign({}, ...parent.controls!) as Record<string, UiControl>;
  const all = named(rows);
  const row = named(all.journal_row_1);
  // Overlapping height requests take the largest child, not the sum.
  expect(all.journal_row_1.size).toEqual(["100% - 4px", "100%cm"]);
  expect(all.chapter_gap_1.size).toEqual(["100%", "100%cm"]);
  expect(row.tall_2).toMatchObject({ collection_index: 18, size: ["100%", 21] });
  expect(row.tall_2_next).toMatchObject({ collection_index: 19, size: ["100%", 21] });
  expect(row.tall_3).toMatchObject({ collection_index: 18, size: ["100%", 31] });
  expect(row.tall_3_next).toMatchObject({ collection_index: 19, size: ["100%", 31] });
  expect(named(all.journal_row_2).tall_2_next).toBeUndefined();
  const line = named(row.line);
  expect(line.branch_2).toMatchObject({ offset: [3, 11], size: [1, 10], texture: "textures/tzgq/journal/journal_tree_v" });
  expect(line.branch_3).toMatchObject({ offset: [3, 21], size: [1, 10] });
  expect(line.press_2).toMatchObject({ offset: [0, 11], size: ["100%", 10], collection_index: 18 });
  expect(line.press_3).toMatchObject({ offset: [0, 21], size: ["100%", 10] });
  // One caption per line count, each capped at that many lines.
  expect(named(line.leaf_1).name.max_size).toEqual(["100%", 10]);
  expect(named(line.leaf_2).name.max_size).toEqual(["100%", 20]);
  expect(named(line.leaf_3).name.max_size).toEqual(["100%", 30]);
  expect(named(line.leaf_3).selected_3).toMatchObject({ offset: [-2, 21] });
  expect(named(line.leaf_2).selected_3).toBeUndefined();
  expect(line.leaf_2.bindings!.at(-1)!.source_property_name).toContain("|n2|");
  expect(named(line.heading_1).caption.max_size).toEqual(["100% - 10px", 10]);
});

it("pre-wraps long list names into at most three lines without splitting words", () => {
  expect(journalLines("短名", JOURNAL_WRAP.quest)).toBe("短名");
  expect(journalLines("把十二块橡木木板运回营地", JOURNAL_WRAP.quest).split("\n")).toEqual(["把十二块橡木木板", "运回营地"]);
  const long = journalLines("一二三四五六七八一二三四五六七八一二三四五六七八一二三", JOURNAL_WRAP.quest).split("\n");
  expect(long).toHaveLength(3);
  expect(long[2]).toBe("一二三四五六七八一二三");
  const english = journalLines("Gather a dozen planks and carry them back to the camp before night falls", JOURNAL_WRAP.quest).split("\n");
  expect(english).toHaveLength(3);
  expect(english.join(" ").split(" ").every(word => /^[A-Za-z]+$/.test(word))).toBe(true);
});

it("exports pre-wrapped list keys and JOURNAL_WIDE only for long names", async () => {
  const data = { ...input(), siteLocale: "zh_CN" as const };
  const quest = data.config.campaigns[0].quests[0];
  data.lang.zh_CN[quest.titleKey] = "把十二块橡木木板运回营地作为远征补给的第一批";
  const { files } = await buildPackFiles(data);
  const settings = read(files, "Quests_BP/scripts/generated/settings.js");
  const wide = JSON.parse(/JOURNAL_WIDE = (\{.*\});/.exec(settings)![1]) as Record<string, number>;
  expect(wide[quest.titleKey]).toBe(3);
  expect(wide[data.config.campaigns[0].quests[1].titleKey]).toBeUndefined();
  // Only the main language decides; long English names alone do not add rows.
  expect(Object.keys(wide)).toHaveLength(1);
  expect(read(files, "Quests_RP/texts/zh_CN.lang")).toContain("tzgq.jl." + quest.titleKey + "=");
  expect(read(files, "Quests_RP/texts/en_US.lang")).toContain("tzgq.jl." + quest.titleKey + "=");
  const graph = await buildPackFiles({ ...data, skin: skinView("prototype") });
  expect(read(graph.files, "Quests_BP/scripts/generated/settings.js")).not.toContain("JOURNAL_WIDE = {\"");
});

it("limits journal width without limiting scrollable page height", () => {
  const config = minimal();
  const page = config.campaigns[0].chapters[0].pages[0];
  const warnings = () => warningCodes(config, { skin: skinView("journal") });
  page.width = 312;
  page.height = 5000;
  expect(warnings()).not.toContain("journal.page");
  page.width++;
  expect(warnings()).toContain("journal.page");
});

it("exports legible paper titles and results without changing dark hover text", async () => {
  const data = input();
  const item = { type: "item", itemId: "minecraft:diamond", count: 2 } as const;
  data.config.campaigns[0].quests[0].rewards = [{ id: "dice", type: "random", pool: [{ reward: item, weight: 1 }] }];
  const { files, built } = await buildPackFiles(data);
  const key = "tzgq.detail." + built.pages[0].details![0].id + ".reward.0";
  for (const [path] of files) {
    if (!path.startsWith("Quests_RP/texts/") || !path.endsWith(".lang")) continue;
    const lines = read(files, path).split("\n");
    for (const name of [key, key + ".pool.0"]) {
      const paper = lines.find(line => line.startsWith(name + ".paper="));
      expect(paper).toBeDefined();
      expect(paper).not.toMatch(/§[ef]/i);
    }
    expect(lines.find(line => line.startsWith(key + "="))).toContain("§e");
  }
});
