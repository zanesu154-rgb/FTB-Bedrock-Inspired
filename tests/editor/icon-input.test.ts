import { expect, it } from "vitest";
import { parseQuestIcons } from "../../src/editor/iconInput";
import { singleIconError } from "../../src/editor/forms/Appearance";

const known = new Set(["a", "b", "c"]);
it("normalizes icon order and clears alternatives on a single frame", () => {
  expect(parseQuestIcons(" a,b, a , c ", known).patch).toEqual({ icon: "a", iconIds: ["b", "c"] });
  expect(parseQuestIcons("a,a", known).patch).toStrictEqual({ icon: "a", iconIds: undefined });
  expect(singleIconError("a,b")).toBeTruthy();
});
it("validates even discarded frames and caps unique frames", () => {
  const ids = Array.from({ length: 17 }, (_, n) => "custom:item_" + n);
  expect(parseQuestIcons(ids.join(","), known)).toEqual({
    patch: { icon: ids[0], iconIds: ids.slice(1, 16) }, truncated: true,
  });
  for (const id of ["", "unknown", "minecraft:bad id"]) {
    expect(parseQuestIcons([...ids, id].join(","), known)).toEqual({ error: { index: 18, id } });
  }
});
