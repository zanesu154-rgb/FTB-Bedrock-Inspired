import { expect, it } from "vitest";
import { buildLayouts, containerSlots } from "../../src/export/layout";
import { buildPackFiles, estimateBookControls } from "../../src/export/mcaddon";
import { bountyBoardSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

it.each([446, 430])("shares the list without overwriting the detail and modal slots at %i nodes", async limit => {
  const config = minimal();
  if (limit === 430) config.bounties = [bountyBoardSchema.parse({
    titleKey: "bounty.board", icon: "book", slots: 1, pools: [{ id: "pool", weight: 1, bounties: [{
      id: "hunt", titleKey: "bounty.hunt", descriptionKey: "bounty.description", icon: "book", weight: 1,
      conditions: [{ id: "check", type: "checkmark" }], rewards: [{ type: "xp", id: "xp", amount: 1, unit: "points" }],
    }] }],
  })];
  const book = config.campaigns[0];
  book.quests = Array.from({ length: limit }, (_, i) => node("q" + i, { y: 40 + i * 36 }));
  book.chapters[0].pages[0].height = 40 + limit * 36;
  const built = await buildLayouts(config, undefined, true);
  expect(built.pages[0].detailStart).toBe(limit + 1);
  expect(containerSlots(limit, !!config.bounties)).toBe(500);
  book.quests.push(node("extra"));
  const ctx = { ...withLang(config), skin: skinView("journal") };
  expect(validate(config, ctx).some(issue => issue.code === "budget.slots")).toBe(true);
  await expect(buildLayouts(config, undefined, true)).rejects.toThrow();
  config.journalFlowchart = false;
  expect((await buildLayouts(config, undefined, true)).pages[0].flow).toBeUndefined();
});

it("counts all journal flow pages and excludes them when disabled", async () => {
  const config = minimal();
  const campaign = config.campaigns[0];
  campaign.chapters[0].pages.push({ id: "second", width: 312, height: 420 });
  campaign.quests.push(node("extra", { pageId: "second" }));
  const { lang } = withLang(config);
  const skin = skinView("journal");
  const pack = { skin, lang, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
  const off = { ...config, journalFlowchart: false };
  const enabled = await buildPackFiles({ ...pack, config });
  const disabled = await buildPackFiles({ ...pack, config: off });
  expect(enabled.uiStats.controls).toBeGreaterThan(disabled.uiStats.controls);
  expect(await estimateBookControls(config, lang, skin.id)).toBe(enabled.uiStats.controls);
  expect(await estimateBookControls(off, lang, skin.id)).toBe(disabled.uiStats.controls);
});
