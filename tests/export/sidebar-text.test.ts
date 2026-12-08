import { expect, it } from "vitest";
import { addSidebarLanguage, sidebarKey, sidebarLabel, sidebarLines } from "../../src/export/sidebarText";

it("keeps Chinese on every wrapped line of a mixed title, and still wraps a pure English title", () => {
  const mixed = sidebarLabel("10 关闭通知的章节", "chapter");
  expect(mixed.join("").replace("…", "")).toContain("关闭");
  for (const line of mixed) if (line && line !== "\u00a0") expect(line).toMatch(/[\u3400-\u9fff]/);
  const numbered = sidebarLines("12 abc 中文标题还要再长一些才会换行", 20);
  for (const line of numbered) if (line) expect(line).toMatch(/[\u3400-\u9fff]/);
  const english = sidebarLines("12 abc", 16);
  expect(english.join(" ").replace(/\s+/g, " ").trim()).toContain("12");
  expect(english.every(line => !line || !/[\u3400-\u9fff]/.test(line))).toBe(true);
});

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
