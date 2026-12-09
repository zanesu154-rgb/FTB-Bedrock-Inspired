import { expect, it } from "vitest";
import { validate } from "../../src/schema/validate";
import { minimal, withLang } from "../helpers";

it("allows content below the phone viewport and reports only a conflicting width", () => {
  const config = minimal();
  const { quests, chapters } = config.campaigns[0];
  const page = chapters[0].pages[0];
  Object.assign(page, { width: 360, height: 400 });
  Object.assign(quests[0], { x: 300, y: 360 });
  const context = { ...withLang(config), bookTarget: { kind: "phone" } as const };
  expect(validate(config, context).filter(issue => issue.code !== "chapter.title.too_long")).toEqual([]);
  Object.assign(page, { width: 380 });
  quests[0].x = 363;
  expect(validate(config, context).filter(issue => issue.code !== "chapter.title.too_long")).toMatchObject([{ code: "layout.phoneWidth", severity: "error" }]);
});
