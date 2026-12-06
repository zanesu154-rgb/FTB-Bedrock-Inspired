import { describe, expect, it } from "vitest";
import { DP_KEY_MAX } from "../../src/schema/limits";
import { soloPropertyKey, teamPropertyKey } from "../../src/schema/validate";
import { errorCodes, loadSampleConfig, minimal, withLang } from "../helpers";

describe("id.keylength", () => {
  it("accepts short sample ids", () => {
    expect(errorCodes(minimal())).not.toContain("id.keylength");
  });
  it("errors when the team dynamic-property key exceeds DP_KEY_MAX", () => {
    const config = minimal();
    config.campaigns[0].progressMode = "team";
    config.campaigns[0].id = "c".repeat(20);
    config.campaigns[0].titleKey = `tzgq.campaign.${config.campaigns[0].id}.title`;
    config.campaigns[0].chapters[0].titleKey = `tzgq.campaign.${config.campaigns[0].id}.start`;
    const quest = config.campaigns[0].quests[0];
    quest.id = "q".repeat(20);
    quest.titleKey = `tzgq.campaign.${config.campaigns[0].id}.titleq`;
    quest.descriptionKey = `tzgq.campaign.${config.campaigns[0].id}.descq`;
    expect(teamPropertyKey(config.campaigns[0].id, quest.id).length).toBeGreaterThan(DP_KEY_MAX);
    expect(errorCodes(config, withLang(config))).toContain("id.keylength");
    expect(teamPropertyKey("trail", "ready")).toBe("tzgq:v1:team:trail:team_999999:ready");
    expect(soloPropertyKey("trail", "ready")).toBe("tzgq:v1:solo:trail:ready");
    config.campaigns[0].progressMode = "solo";
    expect(errorCodes(config, withLang(config))).not.toContain("id.keylength");
    config.campaigns[0].id = "c".repeat(32);
    config.campaigns[0].quests[0].id = "q".repeat(32);
    expect(errorCodes(config, withLang(config))).toContain("id.keylength");
  });
});

it("accepts the oak-plank slug in the sample campaign in both progress modes", () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  campaign.quests[0].id = "xiang_mu_mu_ban";
  for (const mode of ["solo", "team"] as const) {
    campaign.progressMode = mode;
    expect(errorCodes(config, withLang(config))).not.toContain("id.keylength");
  }
});
