import { expect, it } from "vitest";
import { addSidebarLanguage, sidebarKey, sidebarLabel, sidebarLines } from "../../src/export/sidebarText";

it("keeps Chinese on every wrapped line of a mixed title, and still wraps a pure English title", () => {
  const mixed = sidebarLabel("10 关闭通知的章节", "chapter");
  expect(mixed.join("").replace("...", "")).toContain("关闭");
  for (const line of mixed) if (line && line !== "\u00a0") expect(line).toMatch(/[\u3400-\u9fff]/);
  const numbered = sidebarLines("12 abc 中文标题还要再长一些才会换行", 20);
  for (const line of numbered) if (line) expect(line).toMatch(/[\u3400-\u9fff]/);
  const english = sidebarLines("12 abc", 16);
  expect(english.join(" ").replace(/\s+/g, " ").trim()).toContain("12");
  expect(english.every(line => !line || !/[\u3400-\u9fff]/.test(line))).toBe(true);
});

it("keeps an ordinary Chinese chapter name on one row and cuts longer names with an ellipsis", () => {
  expect(sidebarLabel("主世界的准备", "chapter")).toEqual(["主世界的准备", ""]);
  expect(sidebarLabel("12 多选一条件", "chapter")).toEqual(["12 多选一条件", ""]);
  expect(sidebarLabel("10 关闭通知的章节", "chapter")[0]).toBe("10 关闭通知的章节");
  expect(sidebarLabel("10 关闭通知的章节", "member")[0]).toMatch(/\.\.\.$/);
  expect(sidebarLabel("第肆章：踏破凌霄之巅九重天", "chapter")[0]).toMatch(/^第肆章.*\.\.\.$/);
  expect(sidebarLabel("Rebuild Town", "group")).toEqual(["Rebuild Town", ""]);
});

it("generates single-line translations for every chapter, group and campaign caption", () => {
  const lang = { en_US: { chapter: "Chapter Seven Long Name", campaign: "Adventure", group: "Rebuild" }, zh_CN: { chapter: "第柒章：征服基岩世界", campaign: "征服基岩世界", group: "重建文明" } };
  addSidebarLanguage(lang, [{ campaignTitleKey: "campaign", chapterTitles: { seven: "chapter" }, groupTitles: { rebuild: "group" } }]);
  expect(Object.entries(lang.zh_CN)).toContainEqual([sidebarKey("campaign", "campaign", 0), "征服基岩世界"]);
  expect(Object.entries(lang.en_US)).toContainEqual([sidebarKey("chapter", "chapter", 0), expect.stringMatching(/^Chapter .*\.\.\.$/)]);
  expect(Object.entries(lang.zh_CN)).toContainEqual([sidebarKey("group", "group", 0), "重建文明"]);
});
