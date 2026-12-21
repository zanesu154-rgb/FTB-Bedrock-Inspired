import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { journalRewardLines, journalFilterRing, journalHighlightWidth, journalPreviewLines } from "../../src/editor/JournalPreview";
import {
  JOURNAL_BOOK, JOURNAL_FLOW, JOURNAL_LEFT_CONTENT, JOURNAL_RIGHT_CONTENT, JOURNAL_WRAP, journalLines,
} from "../../src/export/journal";

const names = [
  ["短名", JOURNAL_WRAP.quest],
  ["把十二块橡木木板运回营地", JOURNAL_WRAP.quest],
  ["一二三四五六七八一二三四五六七八一二三四五六七八一二三", JOURNAL_WRAP.quest],
  ["Gather a dozen planks and carry them back to the camp before night falls", JOURNAL_WRAP.quest],
  ["主世界的准备", JOURNAL_WRAP.chapter],
  ["Overworld Preparations", JOURNAL_WRAP.chapter],
] as const;

it("uses the export wrap widths and gives each name the same line count as journalLines", () => {
  expect(JOURNAL_WRAP).toEqual({ quest: 72, chapter: 80 });
  expect(JOURNAL_BOOK).toEqual([320, 208]);
  expect(JOURNAL_FLOW).toEqual({ width: 320, height: 210, inner: { x: 4, y: 22, width: 312, height: 184 } });
  expect(JOURNAL_LEFT_CONTENT).toEqual({ x: 14, y: 13, width: 102, height: 181 });
  expect(JOURNAL_RIGHT_CONTENT).toEqual({ x: 135, y: 12, width: 162, height: 183 });
  for (const [name, width] of names) {
    expect(journalPreviewLines(name, width)).toBe(journalLines(name, width).split("\n").length);
  }
  const source = readFileSync("src/editor/JournalPreview.tsx", "utf8");
  expect(source).toContain("JOURNAL_WRAP.quest");
  expect(source).toContain("JOURNAL_WRAP.chapter");
  expect(source).toContain("journalPreviewLines(secret ? \"???\" : primary(q.titleKey), JOURNAL_WRAP.quest)");
  const css = readFileSync("src/editor/journalPreview.css", "utf8");
  expect(css).not.toMatch(/font-size:\s*(5|7)px/);
  expect(css).toContain("image-rendering: pixelated");
  expect(css).not.toContain("outline: 1px solid");
  expect(journalFilterRing("all")).toBe(37);
  expect(journalFilterRing("done")).toBe(37);
  expect(journalFilterRing("active")).toBe(37);
  expect(journalHighlightWidth(["准备出发"], JOURNAL_WRAP.quest)).toBeGreaterThan(4);
});

it("uses only the current choice options and keeps the localized quantity together", () => {
  const rows: Record<string, string> = {
    pick: "Choose", "pick.option.0": "2 × §eEnchanted Golden Apple§r",
    "pick.option.1": "§eHorse Armor§r × 5", "pick.option.2": "Unused",
  };
  expect(journalRewardLines({ id: "pick", type: "choice", options: [
    { type: "item", itemId: "minecraft:enchanted_golden_apple", count: 2 },
    { type: "item", itemId: "minecraft:diamond_horse_armor", count: 5 },
  ] }, "pick", key => rows[key])).toEqual(["Choose", "- 2 × §eEnchanted Golden Apple§r", "- 5 × §eHorse Armor§r"]);
});
