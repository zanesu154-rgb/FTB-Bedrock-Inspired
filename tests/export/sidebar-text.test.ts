import { expect, it } from "vitest";
import { addSidebarLanguage, sidebarKey, sidebarLabel } from "../../src/export/sidebarText";

it("preserves an ordinary Chinese chapter name across two rows and adds ellipsis to longer names", () => {
  const name = "第肆章：踏破凌霄";
  const lines = sidebarLabel(name, "chapter");
  expect(lines.join("")).toBe(name);
  expect(lines[1]).not.toBe("");
  expect(sidebarLabel(name.repeat(4), "chapter")[1]).toMatch(/…$/);
});

it("generates single-line translations for every chapter and campaign caption", () => {
  const lang = { en_US: { chapter: "Chapter Seven", campaign: "Adventure" }, zh_CN: { chapter: "第柒章：征服基岩世界", campaign: "征服基岩世界" } };
  addSidebarLanguage(lang, [{ campaignTitleKey: "campaign", chapterTitles: { seven: "chapter" } }]);
  expect(Object.entries(lang.zh_CN)).toContainEqual([sidebarKey("campaign", "campaign", 0), "征服基岩世界"]);
  expect(Object.entries(lang.en_US)).toContainEqual([sidebarKey("chapter", "chapter", 1), "Seven"]);
});
