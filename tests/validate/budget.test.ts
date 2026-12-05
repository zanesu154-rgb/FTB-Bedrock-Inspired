import { MODAL_SLOTS } from "../../src/export/contract";
import { describe, expect, it } from "vitest";
import { NODE_BUDGET } from "../../src/schema/limits";
import { exportGate, validate } from "../../src/schema/validate";
import { buildPack } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { node, warningCodes, withLang } from "../helpers";

describe("page budget", () => {
  it("warns above 24 nodes and 32 edges but does not make them errors", () => {
    const config = wide(NODE_BUDGET + 1);
    const codes = warningCodes(config, withLang(config));
    expect(codes).toContain("budget.nodes");
    expect(validate(config, withLang(config)).some((issue) => issue.code === "budget.nodes" && issue.severity === "error")).toBe(false);
  });

  it("checks the 500-slot hard cap including the shared detail and modal reserves", () => {
    const inspect = (count: number) => {
      const config = wide(count);
      return validate(config, withLang(config)).find(issue => issue.code === "budget.slots");
    };
    expect(inspect(457 - MODAL_SLOTS)).toBeUndefined();
    expect(inspect(458 - MODAL_SLOTS)).toMatchObject({ severity: "error", message: expect.stringMatching(/501/) });
  });

  it("refuses to pack an over-limit page until the user confirms", async () => {
    const config = wide(NODE_BUDGET + 1);
    const issues = validate(config, withLang(config));
    expect(exportGate(issues, false).ok).toBe(false);
    expect(exportGate(issues, false).reason).toBe("confirm");
    expect(exportGate(issues, true).ok).toBe(true);
    await expect(buildPack({
      config,
      lang: withLang(config).lang,
      identity: newIdentity(),
      skin: withLang(config).skin,
      template: new Map(),
      confirmOverLimit: false,
    })).rejects.toThrow(/超限/);
  });
});

function wide(count: number) {
  const config = {
    schemaVersion: 1 as const,
    campaigns: [{
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo" as const,
      chapters: [{ id: "start", titleKey: "tzgq.campaign.trail.start", icon: "book", order: 1, pages: [{ id: "route", width: 2000, height: 2000, edges: [] as [] }] }],
      quests: [] as ReturnType<typeof node>[],
    }],
  };
  for (let index = 0; index < count; index++) {
    config.campaigns[0].quests.push(node(`q${index}`, { x: 40 + (index % 20) * 40, y: 40 + Math.floor(index / 20) * 40 }));
  }
  return config;
}
