import { MODAL_SLOTS } from "../../src/export/contract";
import { describe, expect, it } from "vitest";
import { NODE_BUDGET } from "../../src/schema/limits";
import { bountyBoardSchema, type QuestConfig } from "../../src/schema/quest";
import { exportGate, validate } from "../../src/schema/validate";
import { buildPack } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { node, warningCodes, withLang, errorCodes } from "../helpers";

describe("page budget", () => {
  it("warns about density only above 64 nodes without making it an error", () => {
    const atLimit = wide(64);
    expect(warningCodes(atLimit, withLang(atLimit))).not.toContain("budget.nodes");
    const config = wide(65);
    expect(validate(config, withLang(config)).find(issue => issue.code === "budget.nodes"))
      .toMatchObject({ severity: "warning", message: expect.stringMatching(/route.*65.*64.*拥挤.*手机.*滚动.*拆页/) });
    const codes = warningCodes(config, withLang(config));
    expect(codes).toContain("budget.nodes");
    expect(validate(config, withLang(config)).some((issue) => issue.code === "budget.nodes" && issue.severity === "error")).toBe(false);
  });

  it("warns at 97 connections, not 96, independently of the node count", () => {
    const config: QuestConfig = wide(15);
    const { chapters, quests } = config.campaigns[0];
    const edges = chapters[0].pages[0].edges!;
    for (const [index, quest] of quests.entries()) {
      for (const source of quests.slice(0, index)) {
        if (edges.length === 96) break;
        quest.deps.push(source.id);
        edges.push({ from: source.id, to: quest.id });
      }
    }
    const ctx = { ...withLang(config), siteLocale: "en_US" as const };
    expect(edges).toHaveLength(96);
    expect(validate(config, ctx).filter(issue => issue.code.startsWith("budget."))).toEqual([]);
    quests[14].deps.push(quests[5].id);
    edges.push({ from: quests[5].id, to: quests[14].id });
    expect(validate(config, ctx).filter(issue => issue.code.startsWith("budget."))).toMatchObject([
      { code: "budget.edges", severity: "warning", message: expect.stringMatching(/route.*97.*96.*crowded.*scrolling.*phones.*splitting/) },
    ]);
  });

  it.each([
    { grouped: true, bounty: false, extra: 1 },
    { grouped: false, bounty: true, extra: 16 },
    { grouped: true, bounty: true, extra: 17 },
  ])("counts nonempty sidebar groups and bounty metadata at the slot cap ($grouped, $bounty)", ({ grouped, bounty, extra }) => {
    const inspect = (count: number) => {
      const config: QuestConfig = wide(count);
      const campaign = config.campaigns[0];
      campaign.chapterGroups = [{ id: "group", titleKey: "tzgq.campaign.trail.group", collapsed: true }];
      if (grouped) campaign.chapters[0].group = "group";
      if (bounty) {
        config.bounties = [bountyBoardSchema.parse({
          titleKey: "bounty.board", icon: "book", slots: 1, maxActive: 1,
          pools: [{ id: "pool", weight: 1, bounties: [{
            id: "hunt", titleKey: "bounty.hunt", descriptionKey: "bounty.desc", icon: "book", weight: 1,
            conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", amount: 1, unit: "levels" }],
          }] }],
        })];
      }
      return validate(config, withLang(config)).find(issue => issue.code === "budget.slots");
    };
    const capacity = 455 - MODAL_SLOTS - extra;
    expect(inspect(capacity)).toBeUndefined();
    expect(inspect(capacity + 1)).toMatchObject({ severity: "error", message: expect.stringMatching(/501/) });
  });

  it("checks the 500-slot hard cap including the shared detail and modal reserves", () => {
    const inspect = (count: number) => {
      const config = wide(count);
      return validate(config, withLang(config)).find(issue => issue.code === "budget.slots");
    };
    expect(inspect(455 - MODAL_SLOTS)).toBeUndefined();
    expect(inspect(456 - MODAL_SLOTS)).toMatchObject({ severity: "error", message: expect.stringMatching(/501/) });
  });

  it("names editing in the game when only its slots are too many", () => {
    const config = { ...wide(400), ingameEditing: true as const };
    expect(validate(config, withLang(config)).find(issue => issue.code === "budget.slots")?.message).toContain("打开「游戏内编辑」多占了");
    delete (config as { ingameEditing?: true }).ingameEditing;
    expect(errorCodes(config, withLang(config))).not.toContain("budget.slots");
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
    schemaVersion: 2 as const,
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
