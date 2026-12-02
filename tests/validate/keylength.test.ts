import { describe, expect, it } from "vitest";
import { DP_KEY_MAX } from "../../src/schema/limits";
import { teamPropertyKey } from "../../src/schema/validate";
import { errorCodes, minimal, withLang } from "../helpers";

describe("id.keylength", () => {
  it("accepts short sample ids", () => {
    expect(errorCodes(minimal())).not.toContain("id.keylength");
  });
  it("errors when the team dynamic-property key exceeds DP_KEY_MAX", () => {
    const config = minimal();
    config.campaigns[0].id = "c".repeat(20);
    config.campaigns[0].titleKey = `tzgq.campaign.${config.campaigns[0].id}.title`;
    config.campaigns[0].chapters[0].titleKey = `tzgq.campaign.${config.campaigns[0].id}.start`;
    const quest = config.campaigns[0].quests[0];
    quest.id = "q".repeat(20);
    quest.titleKey = `tzgq.campaign.${config.campaigns[0].id}.titleq`;
    quest.descriptionKey = `tzgq.campaign.${config.campaigns[0].id}.descq`;
    expect(teamPropertyKey(config.campaigns[0].id, quest.id).length).toBeGreaterThan(DP_KEY_MAX);
    expect(errorCodes(config, withLang(config))).toContain("id.keylength");
  });
});
