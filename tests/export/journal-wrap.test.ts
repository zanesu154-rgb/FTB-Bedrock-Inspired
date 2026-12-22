import { expect, it } from "vitest";
import { journalLines, JOURNAL_WRAP } from "../../src/export/journal";

const wrap = (text: string) => journalLines(text, JOURNAL_WRAP.quest).split("\n");

it("moves a short bracketed group to the next line whole", () => {
  expect(wrap("圆石生成器（等级1）")).toEqual(["圆石生成器", "（等级1）"]);
  expect(wrap("石头（一）")).toEqual(["石头（一）"]);
});

it("still breaks inside brackets that need more than a line, or when keeping them whole adds one", () => {
  expect(wrap("机器（非常非常非常长的说明）")[0]).toBe("机器（非常非常非");
  const text = "一二三四（五六七八）九十一二";
  expect(wrap(text).length).toBe(2);
});
