import { expect, it } from "vitest";
import { buildPackFiles, countControls, estimateBookControls } from "../../src/export/mcaddon";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { bountyBoardSchema } from "../../src/schema/quest";
import { context, loadSampleConfig, loadTemplate, loadPublicFrame } from "../helpers";

it("keeps the eleven-offer journal within the pre-book board budget (6803d67)", async () => {
  const config = loadSampleConfig();
  const { titleKey, descriptionKey } = config.campaigns[0].quests[0];
  config.bounties = [bountyBoardSchema.parse({
    titleKey, icon: "book", slots: 3,
    pools: [{ id: "pool", weight: 1, bounties: Array.from({ length: 11 }, (_, i) => ({
      id: "hunt_" + i, titleKey, descriptionKey, icon: "book", weight: 1,
      conditions: [{ id: "check", type: "checkmark" }],
      rewards: [{ id: "apple", type: "item", itemId: "minecraft:apple", count: 1 }],
    })) }],
  })];
  const { lang } = context();
  const pack = await buildPackFiles({ ...context(), config, lang, skin: skinView("journal"),
    identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const ui = new TextDecoder().decode(pack.files.get("Quests_RP/ui/chest_screen.json"));
  expect(ui).not.toContain("tzgq_bounty_board");
  expect(ui).not.toContain("tzgq_bounty_detail_");
  const count = countControls(JSON.parse(ui));
  expect(count).toBeLessThanOrEqual(3648);
  expect(await estimateBookControls(config, lang, "journal")).toBe(count);
});
